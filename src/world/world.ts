import * as THREE from 'three';
import { fetchBin, loadLeaves, loadPack, picture } from '../core/assets';
import type { Quality } from '../core/quality';
import { FarShadow } from './farshadow';
import { Lamps } from './lamps';
import { installFog } from './fog';
import { Grass, Mown } from './grass';
import { decodeIsland, type Island } from './island';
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
  island: Island;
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
  const [island, range, st, na, leaves, , ...skies] = await Promise.all([
    s(fetchBin('world/island.bin').then(decodeIsland)),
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
    if (base) packs.set(n, new PackEntry(n, { ...base.from, leaves: e.from.leaves }));
  }
  return {
    island,
    range,
    packs,
    spots: st.spots,
    leaves,
    skies: Object.fromEntries(SKY_IDS.map((id, i) => [id, skies[i]])) as Record<SkyId, THREE.Texture>,
  };
}

/** Everything that makes up the island: visuals, colliders and light. */
export class World {
  readonly scene = new THREE.Scene();
  readonly island: Island;
  readonly physics: Physics;
  readonly sky: Sky;
  readonly terrain: Terrain;
  readonly range: Range;
  readonly lamps: Lamps | null;
  readonly scenery: Scenery;
  readonly noise: THREE.DataTexture;
  readonly solidMat: THREE.MeshStandardMaterial;
  readonly leafMat: THREE.MeshStandardMaterial;
  readonly water: ReturnType<typeof makeWater>;
  readonly tx: TerrainTextures;
  grass: Grass;
  readonly mown = new Mown();
  private far: FarShadow | null = null;
  private farSize = 0;
  private grassKey = '';
  constructor(
    readonly assets: WorldAssets,
    q: Quality,
  ) {
    installFog();
    this.island = assets.island;
    this.noise = noiseTexture();
    this.sky = new Sky(assets.skies, this.noise, q.shadow);
    this.scene.fog = this.sky.fog;
    this.physics = new Physics(this.island.field);
    this.tx = terrainTextures(this.island);
    this.solidMat = surfaceMaterial(this.noise);
    this.leafMat = leafMaterial(assets.leaves);
    this.terrain = new Terrain(this.island, this.tx, this.noise);
    this.range = new Range(assets.range, this.island.field, this.noise);
    const distant = leafDepthMaterial(assets.leaves);
    distant.colorWrite = false;
    this.scenery = new Scenery(
      this.island,
      assets.packs,
      this.solidMat,
      this.leafMat,
      leafDepthMaterial(assets.leaves),
      distant,
      this.physics,
    );
    for (const e of assets.packs.values()) e.rest();
    this.lamps = this.island.lamps ? new Lamps(this.island.lamps, this.island.head.lamps ?? 0) : null;
    this.scenery.onToggle = (it, on) => it.layout >= 0 && this.lamps?.set(it.layout, on);
    this.water = makeWater(
      this.tx.height,
      this.island.field,
      this.noise,
      this.sky,
      new Mirror(this.island, this.scenery.items, this.physics, this.range),
    );
    this.grass = new Grass(this.tx, this.noise, assets.leaves, this.mown, 0, 0);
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
  setQuality(q: Quality) {
    this.scenery.lodScale = q.lod;
    this.terrain.detail = q.terrain;
    this.sky.shadowRadius = q.shadowR;
    this.water.mirror(q.mirror);
    const s = this.sky.sun;
    s.castShadow = q.shadow > 0;
    if (q.shadow && s.shadow.mapSize.x !== q.shadow) {
      s.shadow.mapSize.set(q.shadow, q.shadow);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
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
    }
  }
  /** Light that is drawn rather than worked out: far shadows, and what shines from the sky. Costs only when the sun moves on. */
  prepare(gl: THREE.WebGLRenderer, eye: THREE.Vector3) {
    if (this.far?.size !== this.farSize) {
      this.far?.dispose();
      this.far = new FarShadow(this.island.field, this.farSize);
    }
    if (this.far.update(gl, worldU.uSunDir.value, this.scenery)) this.scenery.update(eye, true);
    this.range.light(worldU.uSunDir.value);
    const s = this.sky;
    this.far.finer(s.sun.target.position, s.sun.castShadow ? s.shadowRadius : 0);
    s.environment(gl, this.scene);
  }
  /** Per-frame visuals. `focus` is what the shadows centre on. */
  update(dt: number, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, all = false) {
    worldU.uTime.value += dt;
    this.terrain.update(cam);
    this.scenery.update(cam.position, all);
    this.grass.update(cam.position);
    this.sky.follow(focus);
  }
}
