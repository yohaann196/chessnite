import { signal } from '@preact/signals';
import signs from '../data/signs.json';

type Shape = [w: number, h: number, path: string];
/** Drawn signs, and once they have arrived the outlines of everything one can carry (tools/ui/icons.mjs). */
const all = signal(signs as unknown as Record<string, Shape | string>);
export async function loadIcons() {
  try {
    const d = (await (await fetch('./assets/ui/icons.json')).json()) as Record<string, Shape | string>;
    all.value = { ...d, ...all.value };
  } catch {
    // the names stand beside them anyway
  }
}
function shape(id: string): Shape | null {
  let s = all.value[id];
  while (typeof s === 'string') s = all.value[s];
  return s ?? null;
}
export function Icon({ id, class: c = '', label }: { id: string; class?: string; label?: string }) {
  const s = shape(id);
  return (
    <svg
      class={`icon ${c}`}
      viewBox={s ? `0 0 ${s[0]} ${s[1]}` : '0 0 1000 1000'}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : 'true'}
    >
      {s && <path d={s[2]} fill-rule="evenodd" />}
    </svg>
  );
}
/** A weapon at the scale of all the others: `m` metres of it are as wide as the box. A bow stands, so it has to be smaller. */
export function Outline({ id, m = 1.25 }: { id: string; m?: number }) {
  const s = shape(id),
    wide = s ? (s[1] > s[0] ? (30 * s[0]) / s[1] : Math.min(100, (s[0] / 4200 / m) * 100)) : 0;
  return (
    <svg
      class="outline"
      viewBox={s ? `0 0 ${s[0]} ${s[1]}` : '0 0 1 1'}
      preserveAspectRatio="xMinYMid"
      style={{ width: `${wide}%` }}
      aria-hidden="true"
    >
      {s && <path d={s[2]} fill-rule="evenodd" />}
    </svg>
  );
}
const paths = new Map<string, Path2D>();
/** The same shape for a canvas, in a square of 1000 by 1000. */
export function path(id: string) {
  let p = paths.get(id);
  if (!p) {
    const s = shape(id);
    if (!s) return null;
    paths.set(id, (p = new Path2D(s[2])));
  }
  return p;
}
