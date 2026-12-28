import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { keyLabel, type Action } from '../core/input';
import { app, click, save } from './control';
import { ui } from './state';

/** The save file, read so that whoever asks is drawn again when it changes. */
export const saved = () => (ui.save.value, save.data);

/** What to press, as it is written on the key. */
export function Key({ k }: { k: string }) {
  return <kbd>{k}</kbd>;
}
export function ActionKey({ a }: { a: Action }) {
  const k = keyLabel(ui.device.value, a);
  return k ? <kbd>{k}</kbd> : null;
}
/** A line that fills from the left. */
export function Bar({ k, tone = '' }: { k: number; tone?: string }) {
  return (
    <i class={`bar ${tone}`}>
      <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, k))})` }} />
    </i>
  );
}
/** So many out of so many. */
export function Pips({ n, of, label }: { n: number; of: number; label?: string }) {
  return (
    <span class="pips" role="img" aria-label={label ?? `${n} of ${of}`}>
      {Array.from({ length: of }, (_, i) => (
        <i key={i} class={i < n ? 'on' : ''} />
      ))}
    </span>
  );
}
/** Head and shoulders. Whoever is only a voice has none. */
export function Face({ look, class: c = '' }: { look: string; class?: string }) {
  return look ? <img class={`face ${c}`} src={`./assets/ui/people/${look}.webp`} alt="" draggable={false} /> : null;
}
/** A part of a page that can be longer than its place. While there is more below, its last lines fade. */
export function Scroll({
  as: As = 'div',
  class: c = '',
  children,
}: {
  as?: 'div' | 'ul' | 'main';
  class?: string;
  children: ComponentChildren;
}) {
  const el = useRef<HTMLElement>(null),
    look = () => {
      // the last scroll event can arrive after the page has gone
      const e = el.current;
      e?.toggleAttribute('data-more', e.scrollHeight - e.clientHeight - e.scrollTop > 6);
    };
  useLayoutEffect(look);
  useEffect(() => {
    const o = new ResizeObserver(look);
    o.observe(el.current!);
    return () => o.disconnect();
  }, []);
  return (
    <As ref={el as never} class={`scroll ${c}`} onScroll={look}>
      {children}
    </As>
  );
}
/** One out of a few, side by side. */
export function Choice<T extends string | number>({
  value,
  options,
  onPick,
  label,
}: {
  value: T;
  options: readonly (readonly [T, string])[];
  onPick: (v: T) => void;
  label: string;
}) {
  return (
    <div class="choice" role="radiogroup" aria-label={label}>
      {options.map(([v, name]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={v === value}
          class={v === value ? 'on' : ''}
          onClick={() => {
            if (v === value) return;
            click('ui_ok', 0.4);
            onPick(v);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
export function Slide({
  value,
  min = 0,
  max = 1,
  step = 0.05,
  text,
  onChange,
  label,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  text: (v: number) => string;
  onChange: (v: number) => void;
  label: string;
}) {
  return (
    <span class="slide">
      <input
        type="range"
        aria-label={label}
        aria-valuetext={text(value)}
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--k': (value - min) / (max - min) }}
        onInput={(e) => onChange(Number(e.currentTarget.value))}
      />
      <output>{text(value)}</output>
    </span>
  );
}
/** Something on top of the game that wants an answer before it goes on. */
export function Page({
  title,
  sub,
  class: c = '',
  children,
}: {
  title?: string;
  sub?: string;
  class?: string;
  children: ComponentChildren;
}) {
  return (
    <section class={`sheet ${c}`} role="dialog" aria-label={title}>
      {title && (
        <header>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </header>
      )}
      {children}
    </section>
  );
}
export const closeOverlay = () => app.game?.closeOverlay();
