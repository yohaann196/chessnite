import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { PieceId } from '../data/types';
import type { PieceAsset } from './rig';

export type GearId = PieceId | 'pickaxe' | 'glider';

/** Where each weapon sits in the hand, and which animation set it uses. */
export interface Hold {
  kind: 'gun' | 'caster' | 'mace';
  /** pose the weapon is aligned to: it points forward (guns) or stands upright (staffs) there */
  pose: string;
  tilt: [number, number, number];
  offset: [number, number, number];
  scale: number;
  /** muzzle in weapon space */
  muzzle: [number, number, number];
  /** weapon stowed on the back while the pickaxe or glider is out */
  aim: string;
  fire: string;
  reload: string;
  fireSpeed: number;
}

export const HOLDS: Record<PieceId, Hold> = {
  pawn: {
    kind: 'gun',
    pose: 'aim',
    tilt: [0, 0, 0],
    offset: [0, -0.01, 0],
    scale: 1.15,
    muzzle: [0, 0.07, 0.44],
    aim: 'aim',
    fire: 'shoot',
    reload: 'reload',
    fireSpeed: 1.9,
  },
  knight: {
    kind: 'gun',
    pose: 'aim',
    tilt: [0, 0, 0],
    offset: [0, -0.01, 0],
    scale: 1,
    muzzle: [0, 0.055, 0.98],
    aim: 'aim',
    fire: 'shoot',
    reload: 'reload',
    fireSpeed: 1.5,
  },
  bishop: {
    kind: 'caster',
    pose: 'castidle',
    tilt: [0.18, 0, 0],
    offset: [0, 0, 0],
    scale: 1,
    muzzle: [0, 1.1, 0.1],
    aim: 'castidle',
    fire: 'cast',
    reload: 'call',
    fireSpeed: 1.7,
  },
  rook: {
    kind: 'gun',
    pose: 'aim',
    tilt: [0, 0, 0],
    offset: [0, -0.02, 0],
    scale: 1.2,
    muzzle: [0, 0.1, 0.6],
    aim: 'aim',
    fire: 'shoot',
    reload: 'reload',
    fireSpeed: 1.1,
  },
  queen: {
    kind: 'caster',
    pose: 'castidle',
    tilt: [0.35, 0, 0],
    offset: [0, 0, 0],
    scale: 1.1,
    muzzle: [0, 0.56, 0],
    aim: 'castidle',
    fire: 'cast',
    reload: 'call',
    fireSpeed: 1.9,
  },
  king: {
    kind: 'mace',
    pose: 'guard',
    tilt: [0.5, 0, 0],
    offset: [0, 0, 0],
    scale: 1.1,
    muzzle: [0, 0.6, 0.1],
    aim: 'guard',
    fire: 'swinga',
    reload: 'call',
    fireSpeed: 1.6,
  },
};

export class GearLibrary {
  weapons = {} as Record<GearId, THREE.BufferGeometry>;
  chessmen = {} as Record<PieceId | `${PieceId}_low`, THREE.BufferGeometry>;

  async load(base: string, loader: GLTFLoader) {
    const [w, c] = await Promise.all([
      loader.loadAsync(`${base}characters/weapons.glb`),
      loader.loadAsync(`${base}characters/chessmen.glb`),
    ]);
    for (const [scene, into] of [
      [w.scene, this.weapons],
      [c.scene, this.chessmen],
    ] as const)
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) (into as Record<string, THREE.BufferGeometry>)[m.name] = m.geometry;
      });
  }
}

/** Local transform that puts a weapon in the right hand so it lines up in its aiming pose. */
export function gripMatrix(
  asset: PieceAsset,
  pose: string,
  tilt: [number, number, number],
  offset: [number, number, number],
  scale: number,
): THREE.Matrix4 {
  const { q } = asset.handPose(pose, 0.1);
  const rot = q
    .clone()
    .invert()
    .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(...tilt)));
  const middle = asset.template.getObjectByName('middle_01_r')!.position.clone(),
    index = asset.template.getObjectByName('index_01_r')!.position.clone(),
    pinky = asset.template.getObjectByName('pinky_01_r')!.position.clone();
  const palm = index.clone().sub(pinky).cross(middle).normalize(); // out of the back of the hand or the palm, sign fixed per rig
  const p = middle
    .clone()
    .multiplyScalar(0.82)
    .addScaledVector(palm, 0.028)
    .add(new THREE.Vector3(...offset).applyQuaternion(rot));
  return new THREE.Matrix4().compose(p, rot, new THREE.Vector3(scale, scale, scale));
}
