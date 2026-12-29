/** Things made of cloth and padding: rounded outlines, cushions that swell towards the middle, straps that follow a curve. */
import * as THREE from 'three';
import { type Kit, type Paint, type V3 } from './kit.ts';

export type Flat = [number, number][];

/** An outline with its corners rounded off: `r` metres before and after each one, in `n` steps. */
export const soften = (out: Flat, r: number | number[], n = 3): Flat =>
  out.flatMap((p, i): Flat => {
    const a = out[(i + out.length - 1) % out.length],
      b = out[(i + 1) % out.length],
      la = Math.hypot(a[0] - p[0], a[1] - p[1]),
      lb = Math.hypot(b[0] - p[0], b[1] - p[1]),
      q = Math.min(typeof r === 'number' ? r : r[i], la * 0.49, lb * 0.49);
    if (q < 1e-4) return [p];
    const s: [number, number] = [p[0] + ((a[0] - p[0]) / la) * q, p[1] + ((a[1] - p[1]) / la) * q],
      e: [number, number] = [p[0] + ((b[0] - p[0]) / lb) * q, p[1] + ((b[1] - p[1]) / lb) * q];
    return Array.from({ length: n + 1 }, (_, k): [number, number] => {
      const t = k / n,
        u = 1 - t;
      return [u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]];
    });
  });
export const oblong = (w: number, h: number, r: number, n = 3, x = 0, y = 0): Flat =>
  soften(
    [
      [x - w / 2, y - h / 2],
      [x + w / 2, y - h / 2],
      [x + w / 2, y + h / 2],
      [x - w / 2, y + h / 2],
    ],
    r,
    n,
  );

/**
 * Padding inside an outline (counter-clockwise, seen from the front, which is +z). `front` and `back` are lists of how far
 * from the middle (1 is the edge) and how far in front of or behind z = 0; `bend` moves every point forwards or back, for
 * what lies on a body.
 */
export function cushion(
  k: Kit,
  out: Flat,
  front: [number, number][],
  back: [number, number][],
  paint: Paint,
  bend: (x: number, y: number) => number = () => 0,
) {
  const mx = (Math.min(...out.map((q) => q[0])) + Math.max(...out.map((q) => q[0]))) / 2,
    my = (Math.min(...out.map((q) => q[1])) + Math.max(...out.map((q) => q[1]))) / 2,
    m = out.length,
    // from the middle of the front over the edge to the middle of the back
    rings = [...[...front].reverse(), [1, 0] as [number, number], ...back.map(([s, d]): [number, number] => [s, -d])],
    P: THREE.Vector3[] = [],
    N: THREE.Vector3[] = [],
    tri: number[] = [];
  for (const [s, d] of rings)
    for (const [x, y] of out) {
      const u = mx + (x - mx) * s,
        v = my + (y - my) * s;
      P.push(new THREE.Vector3(u, v, d + bend(u, v)));
      N.push(new THREE.Vector3());
    }
  for (let r = 0; r < rings.length - 1; r++)
    for (let i = 0; i < m; i++) {
      const a = r * m + i,
        b = r * m + ((i + 1) % m),
        c = a + m,
        d = b + m;
      if (rings[r][0] > 1e-4) tri.push(a, c, b);
      if (rings[r + 1][0] > 1e-4) tri.push(b, c, d);
    }
  const e = new THREE.Vector3(),
    f = new THREE.Vector3();
  for (let i = 0; i < tri.length; i += 3) {
    const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]];
    e.subVectors(P[b], P[a]).cross(f.subVectors(P[c], P[a]));
    for (const q of [a, b, c]) N[q].add(e);
  }
  // all corners of a ring that has shrunk to a point are one
  rings.forEach(([s], r) => {
    if (s > 1e-4) return;
    e.set(0, 0, 0);
    for (let i = 0; i < m; i++) e.add(N[r * m + i]);
    for (let i = 0; i < m; i++) N[r * m + i].copy(e);
  });
  // the pattern lies on it from the side each face looks to
  const v: Parameters<Kit['mesh']>[0] = [];
  for (let i = 0; i < tri.length; i += 3) {
    const three = [tri[i], tri[i + 1], tri[i + 2]],
      [a, b, c] = three.map((q) => P[q]);
    e.subVectors(b, a).cross(f.subVectors(c, a));
    const [x, y, z] = [Math.abs(e.x), Math.abs(e.y), Math.abs(e.z)];
    for (const q of three) {
      const p = P[q],
        n = N[q].lengthSq() ? N[q].normalize() : N[q].copy(e).normalize(),
        [s, t] = z > Math.max(x, y) * 0.9 ? [p.x, e.z > 0 ? p.y : p.y + 0.37] : x > y ? [p.z, p.y] : [p.x, p.z];
      v.push({ p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], u: s, v: t });
    }
  }
  k.whole(() =>
    k.mesh(
      v,
      v.map((_, i) => i),
      paint,
    ),
  );
}
/** A field stone, `r` from the middle to the side: no two alike. */
export function stone(k: Kit, at: V3, r: V3, paint: Paint, rough = 0.16) {
  const around = [10, 7, 5][k.lod],
    up = [7, 5, 4][k.lod],
    a = Array.from({ length: 6 }, () => k.rnd() * 6.283),
    w = (x: number, y: number, z: number) =>
      1 +
      rough *
        (Math.sin(x * 2.1 + a[0]) * Math.cos(z * 1.7 + a[1]) +
          0.7 * Math.sin(y * 2.9 + a[2]) * Math.cos(x * 2.3 + a[3]) +
          0.45 * Math.sin(z * 4.7 + a[4]) * Math.sin(y * 4.1 + x * 3.7 + a[5])),
    P = (i: number, j: number) => {
      const t = (j / up) * Math.PI,
        f = (i / around) * 2 * Math.PI,
        // squarer than a ball
        q = (v: number) => Math.sign(v) * Math.abs(v) ** 0.8,
        [x, y, z] = [Math.sin(t) * q(Math.sin(f)), q(-Math.cos(t)), Math.sin(t) * q(Math.cos(f))],
        m = w(x, y, z);
      return new THREE.Vector3(x * m * r[0], y * m * r[1], z * m * r[2]);
    },
    v: Parameters<Kit['mesh']>[0] = [],
    tris: number[] = [],
    n = new THREE.Vector3(),
    o = k.rnd() * 3;
  k.at(...at, k.rnd() * 360, () => {
    for (let j = 0; j <= up; j++)
      for (let i = 0; i <= around; i++) {
        const p = P(i, j);
        if (j === 0 || j === up) n.set(0, j ? 1 : -1, 0);
        else n.crossVectors(P(i + 0.5, j).sub(P(i - 0.5, j)), P(i, j + 0.5).sub(P(i, j - 0.5))).normalize();
        v.push({ p: [p.x, p.y, p.z], n: [n.x, n.y, n.z], u: o + (i / around) * 5 * Math.max(r[0], r[2]), v: o + p.y });
        if (i === around || j === up) continue;
        const c = j * (around + 1) + i,
          d = c + around + 1;
        if (j) tris.push(c, c + 1, d + 1);
        if (j < up - 1) tris.push(c, d + 1, d);
      }
    k.whole(() => k.mesh(v, tris, paint));
  });
}
/** The usual way to round an edge of `t` metres in front of the middle. */
export const plump = (t: number, k: Kit, flat = 0.7): [number, number][] =>
  k.lod
    ? [
        [0.9, t * 0.8],
        [0, t],
      ]
    : [
        [0.985, t * 0.42],
        [0.94, t * 0.76],
        [Math.min(0.9, flat + 0.12), t * 0.94],
        [flat * 0.6, t],
        [0, t],
      ];

/** Webbing or belt along a way. `across` is the direction of its width, at every point the same. */
export function strap(k: Kit, pts: V3[], across: V3, wide: number, thick: number, paint: Paint, soft = 1) {
  const steps = Math.max(1, Math.round(soft * [1, 0.5, 0.34][k.lod])),
    given = pts.map((q) => new THREE.Vector3(...q)),
    way = steps > 1 ? new THREE.CatmullRomCurve3(given, false, 'centripetal').getPoints((given.length - 1) * steps) : given,
    A = new THREE.Vector3(...across).normalize(),
    up = way.map((_, i) => {
      const t = way[Math.min(way.length - 1, i + 1)].clone().sub(way[Math.max(0, i - 1)]);
      return t.cross(A).normalize();
    }),
    side = (at: (i: number, e: number) => THREE.Vector3, nor: (i: number) => THREE.Vector3, w: number) => {
      let long = 0;
      const vs = way.flatMap((p, i) => {
          if (i) long += p.distanceTo(way[i - 1]);
          return [0, 1].map((e) => {
            const q = at(i, e),
              n = nor(i);
            return { p: [q.x, q.y, q.z] as V3, n: [n.x, n.y, n.z] as V3, u: e * w, v: long };
          });
        }),
        tri: number[] = [];
      for (let i = 0; i < way.length - 1; i++) {
        const a = i * 2;
        tri.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
      k.mesh(vs, tri, paint);
    },
    P = (i: number, x: number, y: number) => way[i].clone().addScaledVector(A, x).addScaledVector(up[i], y),
    w = wide / 2,
    t = thick / 2;
  side(
    (i, e) => P(i, e ? -w : w, t),
    (i) => up[i],
    wide,
  );
  side(
    (i, e) => P(i, e ? w : -w, -t),
    (i) => up[i].clone().negate(),
    wide,
  );
  if (k.lod > 1) return;
  side(
    (i, e) => P(i, w, e ? t : -t),
    () => A,
    thick,
  );
  side(
    (i, e) => P(i, -w, e ? -t : t),
    () => A.clone().negate(),
    thick,
  );
  for (const i of [0, way.length - 1])
    k.poly(
      (i ? [P(i, -w, t), P(i, -w, -t), P(i, w, -t), P(i, w, t)] : [P(i, w, t), P(i, w, -t), P(i, -w, -t), P(i, -w, t)]).map((q): V3 => [
        q.x,
        q.y,
        q.z,
      ]),
      paint,
      { cut: false },
    );
}
