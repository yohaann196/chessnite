/** Turns pictures and heights into lines: for the map sheet and for the icons. */
export type P = [number, number];

/** Lines of one height through a grid of samples, joined up. Shapes close on themselves. */
export function trace(v: Float32Array, nx: number, nz: number, level: number, keep?: (k: number) => boolean) {
  const next = new Map<number, number[]>(),
    at = new Map<number, P>();
  const edge = (i: number, j: number, down: boolean) => {
    const id = (j * nx + i) * 2 + (down ? 1 : 0);
    if (!at.has(id)) {
      const a = v[j * nx + i],
        b = down ? v[(j + 1) * nx + i] : v[j * nx + i + 1],
        t = (level - a) / (b - a);
      at.set(id, down ? [i, j + t] : [i + t, j]);
    }
    return id;
  };
  const join = (a: number, b: number) => {
    for (const [p, q] of [
      [a, b],
      [b, a],
    ])
      next.set(p, [...(next.get(p) ?? []), q]);
  };
  for (let j = 0; j < nz - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const k = j * nx + i,
        a = v[k] >= level,
        b = v[k + 1] >= level,
        c = v[k + nx + 1] >= level,
        d = v[k + nx] >= level,
        s = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
      if (s === 0 || s === 15 || (keep && !keep(k))) continue;
      const top = () => edge(i, j, false),
        low = () => edge(i, j + 1, false),
        left = () => edge(i, j, true),
        right = () => edge(i + 1, j, true);
      if (s === 1 || s === 14) join(top(), left());
      else if (s === 2 || s === 13) join(top(), right());
      else if (s === 4 || s === 11) join(right(), low());
      else if (s === 8 || s === 7) join(left(), low());
      else if (s === 3 || s === 12) join(left(), right());
      else if (s === 6 || s === 9) join(top(), low());
      else if (s === 5) (join(top(), right()), join(left(), low()));
      else (join(top(), left()), join(right(), low()));
    }
  const lines: P[][] = [];
  const walk = (from: number) => {
    const l = [at.get(from)!];
    let p = from;
    for (;;) {
      const n = next.get(p);
      if (!n?.length) break;
      const q = n.pop()!,
        back = next.get(q)!;
      back.splice(back.indexOf(p), 1);
      l.push(at.get(q)!);
      p = q;
      if (q === from) break;
    }
    return l;
  };
  // open ends first, then the rings
  for (const [p, n] of next) if (n.length === 1) lines.push(walk(p));
  for (const [p, n] of next) if (n.length) lines.push(walk(p));
  return lines;
}
/** Leaves out points that lie on the way anyway. */
export function thin(l: P[], e: number): P[] {
  if (l.length < 3) return l;
  const keep = new Uint8Array(l.length),
    st: [number, number][] = [[0, l.length - 1]];
  keep[0] = keep[l.length - 1] = 1;
  // a ring is cut in two, or everything lies on its one point
  if (Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 1e-6) {
    const h = l.length >> 1;
    keep[h] = 1;
    st.splice(0, 1, [0, h], [h, l.length - 1]);
  }
  while (st.length) {
    const [a, b] = st.pop()!;
    let best = e,
      at = -1;
    const dx = l[b][0] - l[a][0],
      dy = l[b][1] - l[a][1],
      n = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((l[i][0] - l[a][0]) * dy - (l[i][1] - l[a][1]) * dx) / n;
      if (d > best) {
        best = d;
        at = i;
      }
    }
    if (at > 0) {
      keep[at] = 1;
      st.push([a, at], [at, b]);
    }
  }
  return l.filter((_, i) => keep[i]);
}
