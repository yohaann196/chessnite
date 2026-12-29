import * as THREE from 'three';
import type { Game } from '../core/game';
import { DAM, FALLS, GORGE, RIVERS } from '../data/world';
import { newHit } from '../world/physics';

/** things that can be heard without anybody touching them: loop, loudness, metres */
const LOUD: Record<string, [id: string, volume: number, far: number]> = {
    generator: ['generator', 0.42, 34],
    dish: ['transformer', 0.2, 18],
    radome: ['transformer', 0.4, 40],
    radioset: ['static', 0.12, 9],
    firepit: ['fire', 0.4, 16],
    campfire: ['fire', 0.4, 16],
    intake: ['generator', 0.3, 40],
  },
  UP = new THREE.Vector3(0, 1, 0),
  hit = newHit(),
  o = new THREE.Vector3();
interface Source {
  key: string;
  id: string;
  p: THREE.Vector3;
  v: number;
  far: number;
}

/** What the valley sounds like from where one stands: water, machines, a roof overhead, and the front far away. */
export class Places {
  private all: Source[] = [];
  private now: Source[] = [];
  private water: Source = { key: 'river', id: 'river', p: new THREE.Vector3(), v: 0.5, far: 38 };
  private falls: Source = { key: 'falls', id: 'falls', p: new THREE.Vector3(FALLS.x, 14, FALLS.z), v: 0.9, far: 130 };
  private spill: Source = { key: 'spill', id: 'falls', p: new THREE.Vector3(DAM.x + 14, -12, DAM.z), v: 0.6, far: 90 };
  private t = 0;
  private front = 9;
  private roof = 0;
  private seg: [number, number, number, number][] = [];
  constructor(private g: Game) {
    g.world.scenery.items.forEach((it, i) => {
      const s = LOUD[it.name];
      if (s) this.all.push({ key: `place${i}`, id: s[0], p: new THREE.Vector3(it.x, it.y + 1, it.z), v: s[1], far: s[2] });
    });
    for (const r of [...RIVERS, GORGE])
      for (let i = 1; i < r.length; i++) this.seg.push([...r[i - 1], ...r[i]] as [number, number, number, number]);
  }
  clear() {
    this.now = [];
    this.roof = 0;
    this.g.audio.room(0);
  }
  private look(at: THREE.Vector3) {
    const { world, audio } = this.g;
    this.now = this.all
      .map((s) => [s, s.p.distanceTo(at)] as const)
      .filter(([s, d]) => d < s.far)
      .sort((a, b) => a[1] / a[0].far - b[1] / b[0].far)
      .slice(0, 4)
      .map(([s]) => s);
    let d = 1e9;
    for (const [ax, az, bx, bz] of this.seg) {
      const dx = bx - ax,
        dz = bz - az,
        k = Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.z - az) * dz) / (dx * dx + dz * dz || 1))),
        x = ax + dx * k,
        z = az + dz * k,
        l = Math.hypot(x - at.x, z - at.z);
      if (l < d) {
        d = l;
        this.water.p.set(x, world.valley.field.at(x, z) + 0.4, z);
      }
    }
    if (d < this.water.far) this.now.push(this.water);
    for (const s of [this.falls, this.spill]) if (s.p.distanceTo(at) < s.far) this.now.push(s);
    const h = world.physics.raycast(o.copy(at).setY(at.y + 0.2), UP, 13, hit, undefined, true);
    this.roof += ((h ? (h.dist < 3.4 ? 0.55 : 1) : 0) - this.roof) * 0.4;
    audio.room(this.roof);
    const hour = world.sky.hour,
      wind = Math.max(0, Math.min(1, (at.y - 45) / 40));
    audio.ambience(wind > 0.6 ? 'wind' : hour < 5.4 || hour > 20.6 ? 'night' : 'day', (0.5 + wind * 0.2) * (1 - this.roof * 0.7));
  }
  update(dt: number) {
    const at = this.g.rig.cam.position,
      { audio } = this.g;
    if (!dt) return;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.2;
      this.look(at);
    }
    for (const s of this.now) audio.loop(s.key, s.id, s.p, s.v);
    if (this.g.sim.player?.has('lost')) audio.loop('jammed', 'static', null, 0.16);
    this.front -= dt;
    if (this.front <= 0) {
      this.front = 16 + Math.random() * 34;
      const a = Math.random() * 6.283;
      audio.play('guns_far', o.set(at.x + Math.sin(a) * 60, at.y + 10, at.z + Math.cos(a) * 60), 0.32, 0.9 + Math.random() * 0.2);
    }
  }
}
