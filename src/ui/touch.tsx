import nipplejs from 'nipplejs';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Action } from '../core/input';
import { HERO } from '../data/heroes';
import { app, save } from './control';
import { Icon } from './icons';
import { ui } from './state';

/** Stick and buttons for phones and tablets. */
export function Touch() {
  const zone = useRef<HTMLDivElement>(null),
    film = !!ui.film.value,
    covered = !!ui.overlay.value || film,
    { seen } = save.data,
    [, draw] = useState(0),
    // somebody new cannot see that the left side is a stick and the rest turns the head, so it says so until they do it
    done = (hint: string) => {
      if (seen.includes(hint)) return;
      seen.push(hint);
      save.touch();
      draw((n) => n + 1);
    };
  useEffect(() => {
    const el = app.game?.canvas,
      f = () => done('thumb_look');
    el?.addEventListener('touchmove', f, { once: true });
    return () => el?.removeEventListener('touchmove', f);
  }, []);
  useEffect(() => {
    const el = zone.current,
      i = app.game?.input;
    if (!el || !i) return;
    const m = nipplejs.create({
      zone: el,
      mode: 'dynamic',
      color: { front: '#e8e8e3', back: 'rgba(12,14,13,.45)' },
      size: 116,
      fadeTime: 120,
      restOpacity: 0,
    } as never) as unknown as {
      on(e: string, f: (evt: unknown, d: { vector?: { x: number; y: number } }) => void): void;
      destroy(): void;
    };
    m.on('move', (e, d) => {
      const v = d?.vector ?? (e as { data?: { vector?: { x: number; y: number } } }).data?.vector;
      if (!v) return;
      done('thumb_move');
      i.stick.on = true;
      i.stick.x = v.x;
      i.stick.y = v.y;
    });
    const still = () => {
      i.stick.on = false;
      i.stick.x = i.stick.y = 0;
    };
    m.on('end', still);
    return () => {
      m.destroy();
      still();
    };
    // a page on top or a film takes the stick away, so it has to be set up again afterwards
  }, [covered]);
  if (covered) return film && !ui.overlay.value ? <Tap a="jump" label="Skip" text="Skip" c="skip" /> : null;
  // nothing to steer while watching somebody else, except the camera
  const out = !!ui.spectate.value || !!ui.dead.value,
    air = !!ui.dropping.value,
    build = ui.tool.value === 'build',
    inv = ui.inv.value,
    h = HERO[ui.hero.value],
    p = ui.prompt.value;
  return (
    <div class="touch">
      <div class={out ? 'stick off' : 'stick'} ref={zone} />
      {!out && !air && !seen.includes('thumb_move') && <span class="try move">Move</span>}
      {!out && !air && !seen.includes('thumb_look') && <span class="try look">Look</span>}
      <div class="sys" data-hud>
        <Tap a="map" label="Map" text="Map" />
        <Tap a="pause" label="Pause" text="Pause" />
      </div>
      {!out && p && <Tap a="interact" label={p.label} text={p.label} c="use" fill={p.k} />}
      {!out && (
        <div class="thumbs" data-hud>
          <Tap a="jump" label={air ? 'Jump' : 'Jump or open the parachute'} text="Jump" c="jump" />
          {!air && (
            <>
              <Tap a="fire" label="Fire" text={build ? 'Build' : ui.tool.value === 'spade' ? 'Dig' : 'Fire'} c="fire" look />
              <Tap a="aim" label={build ? 'Material' : 'Aim'} text={build ? 'Mat.' : 'Aim'} c="aim" hold={!build} />
              <Tap a="crouch" label="Crouch or slide" text="Down" c="low" />
              <Tap a="reload" label={build ? 'Turn' : 'Reload'} text={build ? 'Turn' : 'Load'} c="load" />
              <Tap a="q" icon={h.q.id} label={h.q.name} c="q" cd={ui.qCharges.value > 0 ? 0 : ui.q.value} />
              <Tap a="f" icon={h.f.id} label={h.f.name} c="f" cd={ui.f.value} />
              <Tap a="x" icon={h.x.id} label={h.x.name} c="x" off={ui.x.value < 1} on={ui.x.value >= 1} />
            </>
          )}
        </div>
      )}
      {!air && !out && inv && (
        <div class="belt" data-hud>
          {build ? (
            (
              [
                ['w1', 'low', 'Low'],
                ['w2', 'wall', 'Wall'],
                ['spade', 'floor', 'Floor'],
                ['armour', 'ramp', 'Ramp'],
              ] as [Action, string, string][]
            ).map(([a, id, name]) => <Tap key={id} a={a} label={name} text={name} on={ui.kind.value === id} />)
          ) : (
            <>
              <Tap a="armour" icon="mini" label="Armour plate" n={inv.mini + inv.big} off={!(inv.mini + inv.big)} />
              <Tap a="medkit" icon="med" label="First-aid kit" n={inv.med} off={!inv.med} />
              <Tap a="frag" icon="bomb" label="Grenade" n={inv.bomb} off={!inv.bomb} />
              <Tap a="swap" label="Other weapon" text="Swap" />
              <Tap a="spade" icon="spade" label="Spade" on={ui.tool.value === 'spade'} />
            </>
          )}
          <Tap a="build" icon="sandbags" label="Build" on={build} />
        </div>
      )}
    </div>
  );
}
/** A button that holds an action down. A drag on it turns the camera with `look`; `hold` keeps it down until the next tap. */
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
  cd = 0,
  n,
  fill,
}: {
  a: Action;
  icon?: string;
  label: string;
  text?: string;
  c?: string;
  look?: boolean;
  hold?: boolean;
  on?: boolean;
  off?: boolean;
  cd?: number;
  n?: number;
  fill?: number;
}) {
  const last = useRef<{ x: number; y: number } | null>(null),
    kept = useRef(false),
    i = app.game?.input;
  const up = () => {
    last.current = null;
    if (!hold) i?.press(a, false);
  };
  return (
    <button
      type="button"
      aria-label={label}
      class={`tap ${c}${on ? ' on' : ''}${off || cd > 0 ? ' off' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        const el = e.currentTarget;
        el.setPointerCapture?.(e.pointerId);
        last.current = { x: e.clientX, y: e.clientY };
        if (hold) {
          kept.current = !kept.current;
          i?.press(a, kept.current);
          el.classList.toggle('kept', kept.current);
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
      {icon && <Icon id={icon} />}
      {text && <span>{text}</span>}
      {cd > 0 && <b>{Math.ceil(cd)}</b>}
      {n ? <em>{n}</em> : null}
      {fill ? <s style={{ transform: `scaleX(${fill})` }} /> : null}
    </button>
  );
}
