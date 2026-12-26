import * as THREE from 'three';
import { fetchBin, loadLayers, loadLeafLayers, loadPack } from '../core/assets';
import type { Quality } from '../core/quality';
import { installFog } from './fog';
import { Grass, Mown } from './grass';
import { decodeIsland, type Island } from './island';
import { layerMaterial, leafDepthMaterial, leafMaterial, worldU } from './materials';
import type { PackEntry } from './meshpack';
import { noiseTexture } from './noise';
import { Physics } from './physics';
import { Scenery } from './scenery';
import { Sky } from './sky';
import { SunMask } from './sunmask';
import { Terrain, terrainTextures, type TerrainTextures } from './terrain';
import { makeWater } from './water';

export interface WorldAssets {
  island: Island;
  packs: Map<string, PackEntry>;
  layers: THREE.DataArrayTexture;
  layersNR: THREE.DataArrayTexture;
  leaves: THREE.DataArrayTexture;
  ground: THREE.DataArrayTexture;
  groundNH: THREE.DataArrayTexture;
}
export async function loadWorldAssets(onStep: () => void): Promise<WorldAssets> {
  const s = <T>(p: Promise<T>) =>
    p.then((v) => {
      onStep();
      return v;
    });
  const [island, st, na, layers, layersNR, leaves, ground, groundNH] = await Promise.all([
    s(fetchBin('world/island.bin').then(decodeIsland)),
    s(loadPack('world/structures.bin')),
    s(loadPack('world/nature.bin')),
    s(loadLayers('world/layers_color.webp', true)),
    s(loadLayers('world/layers_nr.webp', false)),
    s(loadLeafLayers('world/leaves.webp')),
    s(loadLayers('world/ground_color.webp', true)),
    s(loadLayers('world/ground_nh.webp', false)),
  ]);
  return { island, packs: new Map([...st.entries, ...na.entries]), layers, layersNR, leaves, ground, groundNH };
}

/** Everything that makes up the island: visuals, colliders and light. */
export class World {
  readonly scene = new THREE.Scene();
  readonly island: Island;
  readonly physics: Physics;
  readonly sky: Sky;
  readonly terrain: Terrain;
  readonly scenery: Scenery;
  readonly noise: THREE.DataTexture;
  readonly solidMat: THREE.MeshStandardMaterial;
  readonly leafMat: THREE.MeshStandardMaterial;
  readonly water: ReturnType<typeof makeWater>;
  readonly tx: TerrainTextures;
  grass: Grass;
  readonly mown = new Mown();
  readonly sunMask: SunMask;
  private grassKey = '';
  constructor(
    readonly assets: WorldAssets,
    q: Quality,
  ) {
    installFog();
    this.island = assets.island;
    this.noise = noiseTexture();
    this.sky = new Sky(this.noise, q.shadow);
    this.scene.fog = this.sky.fog;
    this.physics = new Physics(this.island.field);
    this.tx = terrainTextures(this.island);
    this.sunMask = new SunMask(this.island.field);
    worldU.uSunMask.value = this.sunMask.texture;
    this.solidMat = layerMaterial(assets.layers, assets.layersNR);
    this.leafMat = leafMaterial(assets.leaves);
    this.terrain = new Terrain(this.island, this.tx, assets.ground, assets.groundNH);
    this.scenery = new Scenery(this.island, assets.packs, this.solidMat, this.leafMat, leafDepthMaterial(assets.leaves), this.physics);
    this.water = makeWater(this.tx.height, this.noise, { zenith: this.sky.u.uZenith, horizon: this.sky.u.uHorizon });
    this.grass = new Grass(this.tx, this.noise, this.mown, 0, 0);
    this.scene.add(
      this.sky.dome,
      this.sky.sun,
      this.sky.sun.target,
      this.sky.hemi,
      this.terrain.mesh,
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
    const s = this.sky.sun;
    s.castShadow = q.shadow > 0;
    if (q.shadow && s.shadow.mapSize.x !== q.shadow) {
      s.shadow.mapSize.set(q.shadow, q.shadow);
      s.shadow.map?.dispose();
      s.shadow.map = null;
    }
    const k = `${q.grass}|${q.grassReach}`;
    if (k !== this.grassKey) {
      this.grassKey = k;
      this.grass.dispose();
      this.scene.remove(this.grass.group);
      const old = this.grass.pushers;
      this.grass = new Grass(this.tx, this.noise, this.mown, q.grass, q.grassReach);
      old.forEach((p, i) => this.grass.pushers[i].copy(p));
      this.scene.add(this.grass.group);
    }
  }
  /** Per-frame visuals. `focus` is what the shadows centre on. */
  update(dt: number, cam: THREE.PerspectiveCamera, focus: THREE.Vector3, all = false) {
    worldU.uTime.value += dt;
    this.terrain.update(cam);
    this.scenery.update(cam.position, all);
    this.grass.update(cam.position);
    this.sky.follow(focus);
    this.sunMask.update(worldU.uSunDir.value, all ? 9999 : 10);
  }
}
