import { useEffect, useRef } from 'preact/hooks';
import nipplejs from 'nipplejs';
import type { Action } from '../core/input';
import { ITEM_IDS } from '../combat/items';
import { Icon } from './bits';
import { app } from './control';
import type { IconId } from './icons';
import { ui } from './state';

/** On-screen stick and buttons for phones and tablets. */
export function Touch() {
  const zone = useRef<HTMLDivElement>(null),
    covered = !!ui.overlay.value;
  useEffect(() => {
    const el = zone.current,
      i = app.game?.input;
    if (!el || !i) return;
    const m = nipplejs.create({
      zone: el,
      mode: 'dynamic',
      color: '#f7f0df',
      size: 116,
      fadeTime: 120,
      restOpacity: 0,
    } as never) as unknown as { on(e: string, f: (evt: unknown, d: { vector?: { x: number; y: number } }) => void): void; destroy(): void };
    m.on('move', (e, d) => {
      const v = d?.vector ?? (e as { data?: { vector?: { x: number; y: number } } }).data?.vector;
      if (!v) return;
      i.stick.on = true;
      i.stick.x = v.x;
      i.stick.y = v.y;
    });
    m.on('end', () => {
      i.stick.on = false;
      i.stick.x = i.stick.y = 0;
    });
    return () => {
      m.destroy();
      i.stick.on = false;
      i.stick.x = i.stick.y = 0;
    };
    // a menu takes the stick off the page, so it has to be set up again afterwards
  }, [covered]);
  if (covered) return null;
  // nothing to steer while watching someone else: just the system buttons, and dragging to look around
  const watching = !!ui.spectate.value || !!ui.dead.value;
  const air = !!ui.dropping.value,
    build = ui.tool.value === 'build',
    inv = ui.inv.value;
  return (
    <div class="touch">
      <div class={watching ? 'stick off' : 'stick'} ref={zone} />
      <div class="sys">
        <Tap a="pause" icon="pause" label="Pause" />
        <Tap a="map" icon="map" label="Map" />
        {ui.mode.value === 'adventure' && <Tap a="quests" icon="book" label="Quests" />}
      </div>
      {!watching && ui.prompt.value && <Tap a="interact" icon="hand" label={ui.prompt.value.label} text={ui.prompt.value.label} c="use" />}
      <div class={watching ? 'thumbs off' : 'thumbs'}>
        <Tap a="jump" icon="jump" label="Jump or glide" c="jump" />
        {!air && (
          <>
            <Tap a="fire" icon={build ? 'hammer' : ui.tool.value === 'pickaxe' ? 'pickaxe' : 'aim'} label="Fire" c="fire" look />
            <Tap a="aim" icon={build ? ui.mat.value : 'aim'} label={build ? 'Material' : 'Aim'} c="ads" hold={!build} />
            <Tap a="crouch" icon="roll" label="Roll" c="roll" />
            <Tap a="q" icon={`${ui.piece.value}_q`} label="First ability" c="q" cd={ui.qCharges.value > 0 ? 0 : ui.q.value} />
            <Tap a="f" icon={`${ui.piece.value}_f`} label="Second ability" c="f" cd={ui.f.value} />
            <Tap a="x" icon={`${ui.piece.value}_x`} label="Ultimate" c="x" off={ui.x.value < 1} />
            <Tap a="reload" icon="reload" label={build ? 'Rotate' : 'Reload'} c="reload" />
            <Tap a="build" icon="wall" label="Build" c="build" on={build} />
            <Tap a="pickaxe" icon="pickaxe" label="Pickaxe" c="pick" on={ui.tool.value === 'pickaxe'} />
          </>
        )}
      </div>
      {!air && !watching && (
        <div class="belt">
          {build
            ? (['wall', 'floor', 'ramp'] as const).map((b, i) => (
                <Tap key={b} a={`i${i + 1}` as Action} icon={b} label={b} on={ui.kind.value === b} />
              ))
            : ITEM_IDS.map((id, i) => <Tap key={id} a={`i${i + 1}` as Action} icon={id} label={id} off={!inv?.[id]} n={inv?.[id]} />)}
        </div>
      )}
    </div>
  );
}
/** A button that presses an action while held. `look` lets a drag on it turn the camera; `hold` makes it a toggle. */
function Tap({
  a,
  icon,
  label,
  text,
  c = '',
  look,
  hold,
  on,
  off,
  cd,
  n,
}: {
  a: Action;
  icon: IconId;
  label: string;
  text?: string;
  c?: string;
  look?: boolean;
  hold?: boolean;
  on?: boolean;
  off?: boolean;
  cd?: number;
  n?: number;
}) {
  const last = useRef<{ x: number; y: number } | null>(null),
    tog = useRef(false),
    i = app.game?.input;
  const up = () => {
    last.current = null;
    if (!hold) i?.press(a, false);
  };
  return (
    <button
      type="button"
      aria-label={label}
      class={`tap ${c}${on ? ' on' : ''}${off || (cd ?? 0) > 0 ? ' off' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        last.current = { x: e.clientX, y: e.clientY };
        if (hold) {
          tog.current = !tog.current;
          i?.press(a, tog.current);
          (e.currentTarget as HTMLElement).classList.toggle('on', tog.current);
        } else i?.press(a, true);
      }}
      onPointerMove={(e) => {
        if (!look || !last.current) return;
        i?.look((e.clientX - last.current.x) * 2.1, (e.clientY - last.current.y) * 1.9);
        last.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <Icon id={icon} />
      {text && <span>{text}</span>}
      {(cd ?? 0) > 0 && <b>{Math.ceil(cd!)}</b>}
      {n ? <em>{n}</em> : null}
    </button>
  );
}
