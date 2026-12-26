// Fire any skin or ability at dummies and film it: /dev/arena.html?do=pawn:recruit:fire|rook:bulwark:x&t=0.1,0.3&view=side
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GearLibrary } from '../src/actors/gear';
import { PieceLibrary } from '../src/actors/rig';
import { Sim } from '../src/combat/sim';
import { BASE } from '../src/core/assets';
import { QUALITY, type QualityId } from '../src/core/quality';
import { Renderer } from '../src/core/renderer';
import { EBONY, look } from '../src/data/skins';
import type { PieceId } from '../src/data/types';
import { Fx } from '../src/fx/fx';
import { loadWorldAssets, World } from '../src/world/world';

const q = new URLSearchParams(location.search);
async function main() {
  const Q = { ...QUALITY[(q.get('q') as QualityId) ?? 'low'], bloom: q.get('bloom') !== '0' };
  const pieces = new PieceLibrary(),
    gear = new GearLibrary(),
    gl = new GLTFLoader();
  const [wa] = await Promise.all([loadWorldAssets(() => {}), pieces.load(BASE, gl, new THREE.TextureLoader()), gear.load(BASE, gl)]);
  const w = new World(wa, Q),
    fx = new Fx();
  await fx.load(w.water.height16, w.noise);
  w.scene.add(fx.group);
  const sim = new Sim(w, fx, { pieces, gear });
  w.scene.add(sim.root);
  const r = new Renderer(document.getElementById('c') as HTMLCanvasElement, true);
  w.sky.setHour(Number(q.get('hour') ?? 10));
  w.sky.environment(r.gl, w.scene, true);
  const jobs = (q.get('do') ?? 'pawn:recruit:fire').split('|'),
    times = (q.get('t') ?? '0.1,0.25,0.5').split(',').map(Number),
    cols = times.length,
    W = Math.floor(innerWidth / cols),
    H = Math.floor(innerHeight / jobs.length);
  const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), W / H, 0.15, 2200);
  r.configure(Q, w.scene, cam, W, H);
  r.exposure = w.sky.exposure;
  const out = document.createElement('canvas');
  out.width = W * cols;
  out.height = H * jobs.length;
  const g = out.getContext('2d')!;
  const log: string[] = [];
  sim.on.on('damage', (e) => log.push(`${sim.time.toFixed(2)} ${e.src?.name}→${e.target.name} ${e.amount}${e.crit ? '!' : ''} ${e.kind}`));
  const [X, Z] = (q.get('at') ?? '-40,230').split(',').map(Number);
  for (let j = 0; j < jobs.length; j++) {
    const [piece, skin, act, flag] = jobs[j].split(':');
    sim.clear();
    const a = sim.spawn({ kind: 'player', name: piece, piece: piece as PieceId, skin, team: 1, level: 1 }, X, Z);
    sim.player = a;
    a.yaw = Math.PI / 2;
    const D = Number(q.get('d') ?? 15);
    const ebony = look(
      {
        head: EBONY,
        clothA: { color: '#3a2c4e' },
        clothB: { color: '#1c1726' },
        skin: { color: '#2a2433' },
        cape: { color: '#3a2c4e' },
        accent: { color: '#c77dff', glow: 2 },
      },
      '#ff6b8a',
      'angry',
    );
    const foes = [
      [D, 0],
      [D + 2.5, 3.5],
      [D + 3, -3.5],
      [D + 8, 0.5],
    ].map(([dx, dz], i) => {
      const e = sim.spawn(
        { kind: 'enemy', name: `e${i}`, piece: (['pawn', 'pawn', 'bishop', 'knight'] as PieceId[])[i], team: 2, look: ebony, hp: 6 },
        X + dx,
        Z + dz,
      );
      e.yaw = -Math.PI / 2;
      return e;
    });
    const I = a.intent;
    I.aim.copy(foes[0].centre());
    I.target = foes[0];
    I.ads = flag === 'ads';
    a.ult = 9999;
    const view = q.get('view') ?? 'side',
      mid = new THREE.Vector3(X + D * 0.5, a.pos.y + 1.4, Z);
    const cp =
      view === 'top'
        ? new THREE.Vector3(mid.x, mid.y + D * 1.35, mid.z + 0.1)
        : view === 'back'
          ? new THREE.Vector3(X - 2.9, a.pos.y + 2.05, Z + 0.85)
          : view === 'close'
            ? new THREE.Vector3(X + 3.2, a.pos.y + 1.7, Z + 2.6)
            : new THREE.Vector3(mid.x - D * 0.3, mid.y + D * 0.42, mid.z + D * 0.8);
    cam.position.copy(cp);
    cam.lookAt(view === 'back' ? foes[0].centre() : view === 'close' ? a.centre() : mid);
    cam.updateMatrixWorld();
    w.update(0.016, cam, mid, true);
    const step = (dt: number) => {
      w.update(dt, cam, mid, false);
      sim.update(dt, cam);
      fx.update(dt);
    };
    for (let k = 0; k < 8; k++) step(1 / 30);
    let t = 0;
    const hold = act === 'hold';
    if (act === 'fire' || hold) I.fire = true;
    else (I as unknown as Record<string, boolean>)[act] = true;
    for (let c = 0; c < cols; c++) {
      while (t < times[c]) {
        step(1 / 60);
        t += 1 / 60;
        if (act === 'fire' && t > 0.05 && a.skin.id !== 'neoncitadel') I.fire = false;
        if (a.skin.id === 'neoncitadel' && t > 0.8) I.fire = false;
      }
      r.render(0.016);
      g.drawImage(r.gl.domElement, c * W, j * H, W, H);
      g.fillStyle = '#fff';
      g.font = '13px sans-serif';
      if (!c) g.fillText(jobs[j], 8, j * H + 16);
      g.fillText(`${times[c]}s`, c * W + W - 44, j * H + 16);
    }
  }
  r.gl.domElement.remove();
  document.body.append(out);
  (window as any).sim = sim;
  (window as any).done = { log: log.slice(0, 60), err: r.gl.getContext().getError(), calls: r.gl.info.render.calls };
}
main().catch((e) => {
  console.error(e);
  (window as any).done = { error: String(e?.stack ?? e) };
});
