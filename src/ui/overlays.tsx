import { useEffect, useRef, useState } from 'preact/hooks';
import { HERO } from '../data/heroes';
import { OPS } from '../data/operations';
import { OUTFIT } from '../data/outfits';
import { levelOf, rankOf, xpFor } from '../data/perks';
import { count } from '../data/text';
import { Bar, closeOverlay, Face, Page, saved } from './bits';
import { again, app, campaign, click, leave, play, points, squad } from './control';
import { Icon, Outline } from './icons';
import { FieldMap } from './map';
import { Training } from './record';
import { Keys, SettingsList } from './settings';
import { ui, type Overlay } from './state';

/** Another page instead of this one, without letting the game go on in between. */
const turnTo = (o: NonNullable<Overlay>) => {
  click('ui_ok', 0.4);
  ui.overlay.value = o;
};
function Shut() {
  return (
    <button type="button" class="back" data-back onClick={closeOverlay}>
      <Icon id="shut" />
      Close
    </button>
  );
}
function Pause() {
  const m = ui.mode.value,
    n = points(),
    t = ui.task.value,
    [sure, setSure] = useState(false),
    out = m === 'campaign' ? 'Save and leave' : m === 'operation' ? 'Call it off' : 'Leave the round';
  return (
    <Page title="Paused" class="pause">
      <nav>
        <button type="button" class="row" data-first data-back onClick={closeOverlay}>
          <b>Carry on</b>
        </button>
        <button type="button" class="row" onClick={() => turnTo('map')}>
          <b>Map</b>
        </button>
        <button type="button" class="row" onClick={() => turnTo('training')}>
          <b>Training</b>
          {n > 0 && <i>{n}</i>}
        </button>
        <button type="button" class="row" onClick={() => turnTo('settings')}>
          <b>Settings</b>
        </button>
        <button type="button" class="row" onClick={() => turnTo('help')}>
          <b>Keys</b>
        </button>
        {campaign() && (
          <button type="button" class="row" onClick={() => campaign()?.unstuck()}>
            <b>I am stuck</b>
            <span>Takes you to the nearest post of ours</span>
          </button>
        )}
        <button
          type="button"
          class="row"
          onClick={() => {
            if (m === 'campaign' || sure) leave('play', m);
            else setSure(true);
          }}
        >
          <b>{sure ? 'Yes, leave' : out}</b>
          {sure && <span>What you did so far does not count</span>}
        </button>
      </nav>
      {t && (
        <div class="aside">
          <h3>{t.title}</h3>
          <ol class="steps">
            {t.steps.map((s) => (
              <li key={s.text} class={s.done ? 'done' : s.now ? 'now' : ''}>
                <Icon id={s.done ? 'check' : 'task'} />
                <span>
                  {s.text}
                  {s.count && !s.done && <b>{s.count}</b>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Page>
  );
}
function Talk() {
  const l = ui.talk.value,
    from = useRef(0);
  useEffect(() => {
    from.current = performance.now();
    const key = (e: KeyboardEvent) => {
      const t = ui.talk.value;
      if (!t || e.repeat) return;
      const n = Number(e.key);
      if (t.options) {
        if (n > 0 && t.options[n - 1]) t.options[n - 1].go();
      } else if (e.code === 'Space' || e.code === 'KeyE' || e.key === 'Enter') {
        // the press that opened this must not turn the page as well
        if (performance.now() - from.current < 250) return;
        e.preventDefault();
        t.next();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  if (!l) return null;
  return (
    <section class="talk" role="dialog" aria-label={`${l.who} speaks`} onClick={() => !l.options && l.next()}>
      <div>
        <h2>
          {l.who}
          <span>{l.role}</span>
        </h2>
        <p key={l.text}>{l.text}</p>
        {l.options ? (
          <ul>
            {l.options.map((o, i) => (
              <li key={o.label}>
                <button
                  type="button"
                  class="row small"
                  data-first={i === 0 || undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    click('ui_ok', 0.4);
                    o.go();
                  }}
                >
                  {ui.device.value === 'kbm' && <kbd>{i + 1}</kbd>}
                  <b>{o.label}</b>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <button
            type="button"
            class="more"
            data-first
            onClick={(e) => {
              e.stopPropagation();
              l.next();
            }}
          >
            {l.more ? 'Go on' : 'Done'}
            <Icon id="next" />
          </button>
        )}
      </div>
    </section>
  );
}
const KNOBS = ['Frequency', 'Strength', 'Phase'];
function Tuner() {
  const t = ui.tuner.value,
    el = useRef<HTMLCanvasElement>(null),
    [knob, setKnob] = useState(0);
  const m = campaign()?.tuner;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const v = ui.tuner.value,
        q = campaign()?.tuner;
      if (!v || !q) return;
      const by = e.code === 'KeyA' || e.key === 'ArrowLeft' ? -1 : e.code === 'KeyD' || e.key === 'ArrowRight' ? 1 : 0,
        go = e.code === 'KeyW' || e.key === 'ArrowUp' ? -1 : e.code === 'KeyS' || e.key === 'ArrowDown' ? 1 : 0;
      if (by) {
        e.preventDefault();
        setKnob((n) => (q.nudge(n, by * 0.012), n));
      } else if (go) {
        e.preventDefault();
        setKnob((n) => (n + go + v.knobs) % v.knobs);
        if (!e.repeat) click('ui_move', 0.4);
      } else if (e.key === 'Escape') q.close(false);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    let raf = 0;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const c = el.current,
        v = ui.tuner.value,
        input = app.game?.input;
      if (!c || !v) return;
      // stick and cross of a gamepad
      if (input && input.device === 'pad' && input.padBits & 0xf000) {
        const b = input.padBits,
          x = ((b >> 15) & 1) - ((b >> 14) & 1),
          y = ((b >> 13) & 1) - ((b >> 12) & 1);
        if (x) setKnob((n) => (campaign()?.tuner?.nudge(n, x * 0.006), n));
        else if (y && now - (c as unknown as { t?: number }).t! > 180) {
          (c as unknown as { t: number }).t = now;
          setKnob((n) => (n + y + v.knobs) % v.knobs);
        }
      }
      (c as unknown as { t: number }).t ??= 0;
      const d = Math.min(2, devicePixelRatio || 1),
        w = c.clientWidth,
        h = c.clientHeight;
      if (c.width !== Math.round(w * d)) {
        c.width = Math.round(w * d);
        c.height = Math.round(h * d);
      }
      const g = c.getContext('2d')!;
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(232,232,227,.1)';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 1; i < 10; i++) {
        g.moveTo(Math.round((w * i) / 10) + 0.5, 0);
        g.lineTo(Math.round((w * i) / 10) + 0.5, h);
      }
      for (let i = 1; i < 6; i++) {
        g.moveTo(0, Math.round((h * i) / 6) + 0.5);
        g.lineTo(w, Math.round((h * i) / 6) + 0.5);
      }
      g.stroke();
      const wave = (k: readonly [number, number, number], col: string, width: number, noise: number) => {
        g.strokeStyle = col;
        g.lineWidth = width;
        g.beginPath();
        for (let x = 0; x <= w; x += 2) {
          const u = x / w,
            y =
              Math.sin(u * Math.PI * 2 * (1.4 + k[0] * 5.2) + k[2] * Math.PI * 2 + now * 0.0016) * (0.14 + k[1] * 0.78) +
              (noise ? Math.sin(x * 1.7 + now * 0.05) * Math.sin(x * 0.31 - now * 0.021) * noise : 0);
          if (x) g.lineTo(x, h / 2 - y * h * 0.45);
          else g.moveTo(x, h / 2 - y * h * 0.45);
        }
        g.stroke();
      };
      wave(v.to, 'rgba(232,232,227,.42)', 5, 0);
      wave(v.at, v.done ? '#93b48b' : '#f1f0ea', 1.75, (1 - v.match) * 0.09);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  if (!t) return null;
  return (
    <Page title={t.name} sub={t.done ? 'You can hear them' : 'Lay your wave on theirs'} class="tuner">
      <canvas ref={el} aria-hidden="true" />
      <Bar k={t.held} />
      <div class="knobs">
        {KNOBS.slice(0, t.knobs).map((name, i) => (
          <label key={name} class={i === knob ? 'on' : ''} onPointerDown={() => setKnob(i)}>
            <span>{name}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.004}
              value={t.at[i]}
              data-first={i === 0 || undefined}
              style={{ '--k': t.at[i] }}
              onInput={(e) => m?.turn(i, Number(e.currentTarget.value))}
              onFocus={() => setKnob(i)}
            />
          </label>
        ))}
      </div>
      <button type="button" class="quiet" data-back onClick={() => m?.close(false)}>
        Leave it
      </button>
    </Page>
  );
}
function Down() {
  const d = ui.dead.value;
  if (!d) return null;
  return (
    <div class="downed" role="status">
      <h2>{d.t > 0 ? 'You are down' : d.again ? 'You did not make it' : 'You are out'}</h2>
      <p>{d.by ? `${d.by}, ${d.how}` : d.how}</p>
      {d.t > 0 && (
        <>
          <Bar k={d.t / 26} tone="foe" />
          <span>Hold on. Somebody is on the way.</span>
        </>
      )}
      {d.t <= 0 && d.again && <span>The others carry you back.</span>}
    </div>
  );
}
function Results() {
  const r = ui.results.value;
  if (!r) return null;
  const d = saved(),
    l = levelOf(d.xp),
    a = xpFor(l),
    b = xpFor(l + 1),
    more = r.mode === 'operation' && r.win ? OPS.find((o) => !d.ops[o.id]) : undefined,
    left = points();
  return (
    <section class={`results ${r.win ? 'won' : 'lost'}`} role="dialog" aria-label={r.title}>
      <div class="scroll">
        <h2>{r.title}</h2>
        <p>{r.text}</p>
        <dl>
          {r.rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <div class="pay">
          <p>
            <Icon id="cash" />
            <b>{count(r.cash)}</b> cash
          </p>
          <p>
            <b>{count(r.xp)}</b> XP
          </p>
        </div>
        <div class="up">
          <span>
            {rankOf(l)}, level {l}
          </span>
          <Bar k={(d.xp - a) / (b - a)} />
          {left > 0 && (
            <button type="button" class="quiet" onClick={() => leave('record')}>
              {left} training {left === 1 ? 'point' : 'points'} to spend
            </button>
          )}
        </div>
        {r.unlocked.length > 0 && (
          <ul class="gain">
            {r.unlocked.map((id) => (
              <li key={id}>
                <Face look={id} />
                <div>
                  <b>{OUTFIT[id].name}</b>
                  <span>New outfit for {HERO[OUTFIT[id].hero].sign}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div class="ask">
          {more ? (
            <button type="button" class="go" data-first onClick={() => void play({ mode: 'operation', id: more.id })}>
              <b>Next</b>
              <span>{more.name}</span>
            </button>
          ) : (
            <button type="button" class="go" data-first onClick={again}>
              <b>{r.mode === 'squad' ? 'Another round' : 'Once more'}</b>
            </button>
          )}
          {more && (
            <button type="button" class="quiet" onClick={again}>
              Once more
            </button>
          )}
          {r.mode === 'squad' && !r.win && squad()?.g.sim.actors.some((x) => x.alive && x.kind === 'bot') && (
            <button type="button" class="quiet" onClick={() => squad()?.spectate()}>
              Watch the rest
            </button>
          )}
          <button type="button" class="quiet" data-back onClick={() => leave('play', r.mode)}>
            Back to base
          </button>
        </div>
      </div>
    </section>
  );
}
function Store() {
  const d = saved();
  return (
    <Page title="Stores" sub={`${count(d.cash)} cash`} class="store">
      <ul class="scroll">
        {ui.wares.value.map((w, i) => (
          <li key={w.id}>
            <button type="button" class="row" aria-disabled={!!w.no} data-first={i === 0 || undefined} onClick={w.buy}>
              <i class="pic">{w.id === 'grade' || w.id.startsWith('gun_') ? <Outline id={w.icon} m={1.2} /> : <Icon id={w.icon} />}</i>
              <b>{w.name}</b>
              <span>{w.no ?? w.text}</span>
              {w.max !== undefined && (
                <em>
                  {w.have} of {w.max}
                </em>
              )}
              <i>{w.price ? count(w.price) : ''}</i>
            </button>
          </li>
        ))}
      </ul>
      <Shut />
    </Page>
  );
}
export function Overlays() {
  const o = ui.overlay.value;
  return (
    <>
      <Down />
      {o === 'pause' && <Pause />}
      {o === 'map' && <FieldMap />}
      {o === 'talk' && <Talk />}
      {o === 'tuner' && <Tuner />}
      {o === 'results' && <Results />}
      {o === 'store' && <Store />}
      {o === 'training' && (
        <Page class="one">
          <div class="scroll">
            <Training />
          </div>
          <Shut />
        </Page>
      )}
      {o === 'settings' && (
        <Page title="Settings" class="one">
          <SettingsList playing />
          <Shut />
        </Page>
      )}
      {o === 'help' && (
        <Page title="Keys" class="one">
          <div class="scroll">
            <Keys />
          </div>
          <Shut />
        </Page>
      )}
    </>
  );
}
