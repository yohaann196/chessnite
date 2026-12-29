import * as THREE from 'three';
import { fetchBin, loadLeaves, loadPack, picture } from '../core/assets';
import type { Quality } from '../core/quality';
import { inTurns } from '../core/turns';
import { findRim } from '../data/world';
import { FarShadow } from './farshadow';
import { Lamps } from './lamps';
import { installFog } from './fog';
import { Grass, Mown } from './grass';
import { decoding, type Valley } from './valley';
import { leafDepthMaterial, leafMaterial, worldU } from './materials';
import { PackEntry } from './meshpack';
import { noiseTexture } from './noise';
import { Physics } from './physics';
import { Range } from './range';
import { Scenery } from './scenery';
import { Sky, SKY_IDS, type SkyId } from './sky';
import { loadSurfaces, surfaceMaterial } from './surfaces';
import { Terrain, terrainTextures, type TerrainTextures } from './terrain';
import { Mirror } from './mirror';
import { makeWater } from './water';

export interface WorldAssets {
  valley: Valley;
  range: ArrayBuffer;
  packs: Map<string, PackEntry>;
  /** places for chests, by building */ spots: Record<string, number[][]>;
  leaves: THREE.DataArrayTexture;
  skies: Record<SkyId, THREE.Texture>;
}
export const WORLD_STEPS = 6 + SKY_IDS.length;
export async function loadWorldAssets(onStep: () => void): Promise<WorldAssets> {
  const s = <T>(p: Promise<T>) =>
    p.then((v) => {
      onStep();
      return v;
    });
  const [valley, range, st, na, leaves, , ...skies] = await Promise.all([
    s(fetchBin('world/valley.bin').then((b) => inTurns(decoding(b)))),
    s(fetchBin('world/range.bin')),
    s(loadPack('world/structures.bin')),
    s(loadPack('world/nature.bin')),
    s(loadLeaves()),
    s(loadSurfaces()),
    ...SKY_IDS.map((id) => s(picture(`sky/${id}.webp`, false))),
  ]);
  const packs = new Map([...st.entries, ...na.entries]);
  // hedges are built in one pack and grow their leaves in the other
  for (const [n, e] of na.entries) {
    const base = st.entries.get(n);
    if (base) packs.set(n, Object.assign(new PackEntry(n, { ...base.from, leaves: e.from.leaves }), { later: base.later }));
  }
  return {
    valley,
    range,
    packs,
    spots: st.spots,
    leaves,
    skies: Object.fromEntries(SKY_IDS.map((id, i) => [id, skies[i]])) as Record<SkyId, THREE.Texture>,
  };
}

/** Everything that makes up the valley: visuals, colliders and light. */
export class World {
  readonly scene = new THREE.Scene();
  readonly valley: Valley;
  grass: Grass;
  readonly mown = new Mown();
  private far: FarShadow | null = null;
  private farSize = 0;
  private grassKey = '';
  private constructor(
    readonly assets: WorldAssets,
    readonly noise: THREE.DataTexture,
    readonly sky: Sky,
    readonly physics: Physics,
    readonly tx: TerrainTextures,
    readonly solidMat: THREE.MeshStandardMaterial,
    readonly leafMat: THREE.MeshStandardMaterial,
    readonly terrain: Terrain,
    readonly range: Range,
    readonly scenery: Scenery,
    readonly lamps: Lamps | null,
    readonly water: ReturnType<typeof makeWater>,
    q: Quality,
  ) {
    this.valley = assets.valley;
    this.scene.fog = sky.fog;
    scenery.onToggle = (it, on) => it.layout >= 0 && lamps?.set(it.layout, on);
    sky.shadow.still = [scenery.solid, scenery.leaf];
    this.grass = new Grass(tx, noise, assets.leaves, this.mown, 0, 0);
    this.scene.add(
      this.sky.dome,
      this.sky.sun,
      this.sky.sun.target,
      this.terrain.mesh,
      this.range.group,
      this.scenery.solid,
      this.scenery.leaf,
      this.scenery.blades,
      this.water.mesh,
      this.grass.group,
    );
    this.setQuality(q);
  }
  /** What is near and small is drawn first, then all that hides much of the rest, what has holes in it, and the sky. */
  private queue() {
    const { scenery: s } = this;
    [s.solid, this.terrain.mesh, this.range.group, s.leaf, this.grass.group, this.sky.dome].forEach((o, i) =>
      o.traverse((c) => (c.renderOrder = 1 + i)),
    );
  }
  /** Puts the valley together. That takes a while, so it can be done in turns. */
  static *make(assets: WorldAssets, q: Quality) {
    installFog();
    const { valley, leaves } = assets,
      noise = noiseTexture();
    yield;
    const sky = new Sky(assets.skies, noise, q.shadow);
    yield;
    const physics = new Physics(valley.field),
      tx = terrainTextures(valley);
    yield;
    const solid = surfaceMaterial(noise),
      leaf = leafMaterial(leaves),
      terrain = new Terrain(valley, tx, noise);
    yield;
    const range = yield* Range.make(assets.range, valley.field, noise);
    yield* findRim();
    const distant = leafDepthMaterial(leaves);
    const scenery = yield* Scenery.make(valley, assets.packs, solid, leaf, leafDepthMaterial(leaves), distant, physics);
    for (const e of assets.packs.values()) e.rest();
    yield;
    const lamps = valley.lamps ? yield* Lamps.make(valley.lamps, valley.head.lamps ?? 0) : null;
    const mirror = yield* Mirror.make(valley, scenery.items, physics, range);
    const water = makeWater(tx.height, valley.field, noise, sky, mirror);
    yield;
    return new World(assets, noise, sky, physics, tx, solid, leaf, terrain, range, scenery, lamps, water, q);
  }
  setQuality(q: Quality) {
    this.scenery.lodScale = q.lod;
    this.terrain.detail = q.terrain;
    this.sky.shadowRadius = this.scenery.near = q.shadowR;
    this.sky.shadow.soft = q.ao;
    this.water.mirror(q.mirror);
    worldU.uEase.value = +q.ease;
    const s = this.sky.sun;
    s.castShadow = q.shadow > 0;
    if (q.shadow) s.shadow.mapSize.set(q.shadow, q.shadow);
    this.sky.shadow.fine = q.fine;
    this.farSize = q.far;
    const k = `${q.grass}|${q.grassReach}`;
    if (k !== this.grassKey) {
      this.grassKey = k;
      this.grass.dispose();
      this.scene.remove(this.grass.group);
      const old = this.grass.pushers;
      this.grass = new Grass(this.tx, this.noise, this.assets.leaves, this.mown, q.grass, q.grassReach);
      old.forEach((p, i) => this.grass.pushers[i].copy(p));
      this.scene.add(this.grass.group);
      this.queue();
    }
  }
  /** Light that is drawn rather than worked out: far shadows, and what shines from the sky. Costs only when the sun moves on. */
  prepare(gl: THREE.WebGLRenderer, eye: THREE.Vector3) {
    this.sky.shadow.attach(gl);
    if (this.far?.size !== this.farSize) {
      this.far?.dispose();
      this.far = new FarShadow(this.valley.field, this.farSize);
    }
    if (this.far.update(gl, worldU.uSunDir.value, this.scenery)) this.scenery.update(eye, true);
    this.range.light(worldU.uSunDir.value);
    const s = this.sky;
    this.far.finer(s.shadow.middle, s.sun.castShadow ? s.shadowRadius : 0);
    s.environment(gl, this.scene);
  }
  /** Per-frame visuals. `focus` is what the shadows centre on. */
  update(dt: number, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, all = false) {
    worldU.uTime.value += dt;
    this.terrain.update(cam);
    // compared to the usual 70 degrees from top to bottom; more than three times as fine is not worth its triangles
    this.scenery.update(cam.position, all, Math.min(3, 0.7 / Math.tan((cam.fov * Math.PI) / 360)));
    if (this.scenery.changed) {
      this.scenery.changed = false;
      this.sky.shadow.touch();
    }
    this.grass.update(cam.position);
    this.sky.follow(focus, cam);
  }
}
