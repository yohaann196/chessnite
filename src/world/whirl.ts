import * as THREE from 'three';
import { withFog } from './fog';

/**
 * Blades that turn too fast for the eye, blurred the way a camera shows them: radius of the disc and of the hub in it,
 * how wide a blade is, how far it turns while the shutter is open, in radians.
 */
const KIND = {
  /** the big one on a helicopter */ rotor: { r: 8.15, hub: 0.42, wide: 0.55, sweep: 0.24, px: 512, tip: true },
  /** on its tail */ tail: { r: 1.66, hub: 0.3, wide: 0.25, sweep: 0.63, px: 128, tip: false },
  /** in front of an engine */ prop: { r: 2.1, hub: 0.32, wide: 0.28, sweep: 0.52, px: 128, tip: false },
};
type Kind = keyof typeof KIND;
const looks = new Map<Kind, THREE.MeshBasicMaterial>();
const discs = new Map<Kind, THREE.PlaneGeometry>();

function look(kind: Kind) {
  let m = looks.get(kind);
  if (m) return m;
  const { r: R, hub, wide, sweep, px: N, tip } = KIND[kind],
    px = new Uint8Array(N * N * 4),
    q = Math.PI / 2;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = ((x + 0.5) / N) * 2 - 1,
        w = ((y + 0.5) / N) * 2 - 1,
        r = Math.hypot(u, w),
        i = (y * N + x) * 4,
        paint = tip && r > 0.955 && r < 0.985;
      px[i] = paint ? 108 : 30;
      px[i + 1] = paint ? 93 : 31;
      px[i + 2] = paint ? 38 : 28;
      if (r * R < hub || r > 1) continue;
      const a = Math.atan2(u, w) + Math.PI - 0.2,
        f = a - Math.floor(a / q) * q,
        over = wide / (r * R),
        // for how much of that time a blade was here
        on = Math.max(0, Math.min(over, sweep, f, over + sweep - f)) / sweep;
      px[i + 3] = 255 * (0.05 + 0.92 * on) * Math.min(1, (r * R - hub) * 6) * Math.min(1, (1 - r) * N * 0.12);
    }
  const t = new THREE.DataTexture(px, N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  m = new THREE.MeshBasicMaterial({
    map: t,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    name: 'whirl',
  });
  m.onBeforeCompile = withFog;
  looks.set(kind, m);
  return m;
}
/** A disc of blades. The axis is up for a rotor, across for the tail, ahead for a propeller; it turns by its `spin`. */
export class Whirl extends THREE.Mesh {
  constructor(
    readonly kind: Kind,
    at: [number, number, number],
  ) {
    const { r } = KIND[kind];
    if (!discs.has(kind)) discs.set(kind, new THREE.PlaneGeometry(r * 2, r * 2));
    super(discs.get(kind), look(kind));
    if (kind === 'rotor') this.rotation.set(-Math.PI / 2, 0, 0);
    else if (kind === 'tail') this.rotation.set(0, Math.PI / 2, 0);
    this.position.set(...at);
    this.renderOrder = 3;
  }
  /** angle in radians */
  set spin(a: number) {
    this.rotation.z = a;
  }
}
/** They have no light of their own. */
export function dim(sun: number) {
  for (const m of looks.values()) m.color.setScalar(Math.min(1, 0.06 + sun * 0.24));
}

/** where blades stand still in a model: the axis they turn about, and its middle */
const STILL = {
  heli: { axis: 'x', at: [[-0.42, 3.62, -10.5]], r: 1.75 },
  airlifter: { axis: 'z', at: [-10.4, -5.2, 5.2, 10.4].map((x) => [x, 5.45 + Math.abs(x) * 0.027, 6.45]), r: 2.2 },
} as const;
const bare = new Map<string, THREE.BufferGeometry>();
/** The same shape without them. */
export function bladeless(name: keyof typeof STILL, g: THREE.BufferGeometry) {
  let out = bare.get(name);
  if (out) return out;
  const { axis, at, r } = STILL[name],
    p = g.getAttribute('position'),
    ix = g.index!,
    keep: number[] = [],
    v = new THREE.Vector3(),
    // how far a corner lies from the disc, and from its axis
    flat = (i: number, c: readonly number[]) => (v.fromBufferAttribute(p, i), Math.abs(axis === 'x' ? v.x - c[0] : v.z - c[2])),
    out2 = (i: number, c: readonly number[]) => (
      v.fromBufferAttribute(p, i),
      Math.hypot(v.y - c[1], axis === 'x' ? v.z - c[2] : v.x - c[0])
    );
  for (let i = 0; i < ix.count; i += 3) {
    const t = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
    if (!at.some((c) => t.every((k) => flat(k, c) < 0.1 && out2(k, c) < r) && t.some((k) => out2(k, c) > 0.36))) keep.push(...t);
  }
  out = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(g.attributes)) out.setAttribute(n, a);
  out.setIndex(new THREE.BufferAttribute(ix.array instanceof Uint32Array ? new Uint32Array(keep) : new Uint16Array(keep), 1));
  out.boundingSphere = g.boundingSphere?.clone() ?? null;
  out.boundingBox = g.boundingBox?.clone() ?? null;
  bare.set(name, out);
  return out;
}
