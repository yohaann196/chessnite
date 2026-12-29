import { useEffect, useRef } from 'preact/hooks';
import { keyLabel, type Action } from '../core/input';
import { ITEMS } from '../combat/items';
import type { ItemId, MatId } from '../actors/actor';
import { HERO } from '../data/heroes';
import { GRADES } from '../data/types';
import { clockText } from '../data/text';
import { LEADERS } from '../data/voices';
import { weapon } from '../data/weapons';
import { ActionKey, Bar, Face, Key, saved } from './bits';
import { app, squad } from './control';
import { drawCompass, drawMini } from './gauge';
import { Icon, Outline } from './icons';
import { ui } from './state';

const touch = () => ui.device.value === 'touch';

/** Compass and small map, drawn as often as the picture. */
function Instruments() {
  const mini = useRef<HTMLCanvasElement>(null),
    strip = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0,
      last = 0,
      n = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const g = app.game;
      if (!g || g.asleep) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (strip.current) drawCompass(strip.current, g, now);
      // half as often: nothing on it moves fast
      if (mini.current && ++n % 2) drawMini(mini.current, g, now, dt * 2);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <>
      <canvas class="mini" ref={mini} data-hud aria-hidden="true" />
      <canvas class="compass" ref={strip} data-hud aria-hidden="true" />
    </>
  );
}
/** What to do now, and how the round stands. */
function Orders() {
  const t = ui.task.value,
    r = ui.ring.value,
    c = ui.clock.value,
    last = ui.mode.value === 'squad',
    open = t?.steps.filter((s) => s.now && !s.done) ?? [];
  return (
    <div class="orders" data-hud>
      {ui.place.value && <p class="where">{ui.place.value}</p>}
      {last && (
        <p class="left">
          <b>{ui.squads.value}</b> squads <b>{ui.alive.value}</b> people
        </p>
      )}
      {r && r.t > 0 && (
        <p class={r.danger ? 'ring bad' : 'ring'}>
          {r.text} <b>{clockText(r.t)}</b>
        </p>
      )}
      {t && open.length > 0 && (
        <div class="task">
          <h3>{t.title}</h3>
          {open.map((s) => (
            <p key={s.text}>
              <Icon id="task" />
              <span>
                {s.text}
                {s.count && <b>{s.count}</b>}
              </span>
            </p>
          ))}
        </div>
      )}
      {c !== null && <p class="ring">{clockText(c)}</p>}
    </div>
  );
}
function Reports() {
  return (
    <ul class="feed" data-hud aria-hidden="true">
      {ui.feed.value.map((f) => (
        <li key={f.id} class={f.you === 1 ? 'mine' : f.you === 2 ? 'bad' : ''}>
          {f.a && <b>{f.a}</b>}
          <Icon id={f.by} />
          {f.head && <Icon id="head" class="small" />}
          <span>{f.b}</span>
        </li>
      ))}
    </ul>
  );
}
/** Plates are worth twenty-five each. */
function Armour({ n, max }: { n: number; max: number }) {
  return (
    <div class="armour">
      {Array.from({ length: Math.ceil(max / 25) }, (_, i) => (
        <i key={i}>
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, (n - i * 25) / 25))})` }} />
        </i>
      ))}
    </div>
  );
}
function Vitals() {
  const hp = ui.hp.value,
    max = ui.maxHp.value,
    k = hp / max;
  return (
    <div class="vitals" data-hud>
      {ui.team.value.length > 0 && (
        <ul>
          {ui.team.value.map((m) => (
            <li key={m.name} class={m.down ? 'down' : m.k <= 0 ? 'gone' : ''}>
              <Face look={m.look} />
              <div>
                <b>{m.name}</b>
                {m.down ? <span>Down</span> : <Bar k={m.k} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div class={k < 0.3 ? 'me low' : 'me'}>
        <div class="line">
          <b>{HERO[ui.hero.value].sign}</b>
          <output aria-label="Health">{hp}</output>
        </div>
        <Armour n={ui.shield.value} max={ui.maxShield.value} />
        <Bar k={k} tone="health" />
      </div>
    </div>
  );
}
const MATS: [MatId, string][] = [
    ['wood', 'Timber'],
    ['stone', 'Sand'],
    ['metal', 'Steel'],
  ],
  KINDS: ['low' | 'wall' | 'floor' | 'ramp', string, Action][] = [
    ['low', 'Breastwork', 'w1'],
    ['wall', 'Wall', 'w2'],
    ['floor', 'Platform', 'spade'],
    ['ramp', 'Ramp', 'armour'],
  ];
/** What is in one's hands, and what one can do. */
function Hands() {
  const guns = ui.guns.value,
    s = ui.slot.value,
    now = guns[s],
    other = guns[1 - s],
    inv = ui.inv.value,
    h = HERO[ui.hero.value],
    tool = ui.tool.value;
  if (!now) return null;
  const w = weapon(now.id),
    q = ui.q.value,
    f = ui.f.value,
    x = ui.x.value,
    items: [ItemId, Action, number][] = inv
      ? [
          ['mini', 'armour', inv.mini + inv.big],
          ['med', 'medkit', inv.med],
          ['bomb', 'frag', inv.bomb],
        ]
      : [];
  return (
    <div class="hands" data-hud>
      {tool === 'build' && inv ? (
        <div class="works">
          {!touch() && (
            <ul>
              {KINDS.map(([id, name, a]) => (
                <li key={id} class={ui.kind.value === id ? 'on' : ''}>
                  <ActionKey a={a} />
                  {name}
                </li>
              ))}
            </ul>
          )}
          <ul>
            {MATS.map(([id, name]) => (
              <li key={id} class={ui.mat.value === id ? 'on' : inv[id] < 10 ? 'out' : ''}>
                <Icon id={id} />
                <span>{name}</span>
                <b>{inv[id]}</b>
              </li>
            ))}
          </ul>
          {!touch() && (
            <p>
              <ActionKey a="aim" /> material <ActionKey a="reload" /> turn <ActionKey a="build" /> done
            </p>
          )}
        </div>
      ) : (
        <>
          <div class={`gun ${tool === 'spade' ? 'spade' : ''}`}>
            <Outline id={tool === 'spade' ? 'spade' : now.id} m={1.3} />
            <div>
              {tool === 'spade' ? (
                <span class="name">Spade</span>
              ) : (
                <>
                  <span class="name">
                    {w.name}
                    {now.grade > 0 && <em style={{ color: GRADES[now.grade].color }}>{GRADES[now.grade].name}</em>}
                  </span>
                  <span class={`mag ${now.mag <= w.mag * 0.25 ? 'few' : ''}`}>
                    <b>{ui.reload.value ? '' : now.mag}</b>
                    {ui.reload.value ? <Bar k={ui.reload.value} /> : <i>{w.mag}</i>}
                  </span>
                </>
              )}
            </div>
          </div>
          {other && (
            <div class="other">
              <ActionKey a={s ? 'w1' : 'w2'} />
              <Outline id={other.id} m={1.3} />
              <span>{other.mag}</span>
            </div>
          )}
        </>
      )}
      {!touch() && (
        <ul class="gear">
          <li class={ui.qCharges.value || q <= 0 ? '' : 'wait'}>
            <Icon id={h.q.id} />
            <kbd>{keyLabel(ui.device.value, 'q')}</kbd>
            {q > 0 && <b>{q}</b>}
            {(h.q.charges ?? 1) > 1 && <i>{ui.qCharges.value}</i>}
          </li>
          <li class={f > 0 ? 'wait' : ''}>
            <Icon id={h.f.id} />
            <kbd>{keyLabel(ui.device.value, 'f')}</kbd>
            {f > 0 && <b>{f}</b>}
          </li>
          <li class={x >= 1 ? 'ready' : 'wait'}>
            <s style={{ transform: `scaleY(${Math.min(1, x)})` }} />
            <Icon id={h.x.id} />
            <kbd>{keyLabel(ui.device.value, 'x')}</kbd>
          </li>
          {items.map(([id, a, n]) => (
            <li key={id} class={n ? 'item' : 'item wait'}>
              <Icon id={id} />
              <kbd>{keyLabel(ui.device.value, a)}</kbd>
              <i>{n}</i>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
/** One key and what it does here. */
function Offer() {
  const p = ui.prompt.value,
    u = ui.using.value;
  if (u)
    return (
      <div class="offer" data-hud>
        <p>{ITEMS[u.id].name}</p>
        <Bar k={u.k} />
      </div>
    );
  if (!p || touch()) return null;
  return (
    <div class="offer" data-hud>
      <p>
        <ActionKey a="interact" />
        {p.label}
      </p>
      {p.sub && <span>{p.sub}</span>}
      {p.hold && <Bar k={p.k} />}
    </div>
  );
}
function Leader() {
  const b = ui.boss.value;
  if (!b) return null;
  return (
    <div class="leader" data-hud>
      <p>
        <b>{b.name}</b>
        {b.title}
      </p>
      <Bar k={b.k} tone={b.open ? 'open' : 'foe'} />
      <span>{b.open ? 'Exposed' : b.attack}</span>
    </div>
  );
}
/** What people say, and what one can read before it is gone. */
export function Speech() {
  const r = ui.radio.value;
  if (!r || !saved().settings.subtitles) return null;
  return (
    <div class="speech" data-hud key={r.id}>
      <Face look={r.look} />
      <p>
        <b class={!r.look || LEADERS.some((l) => l === r.look) ? 'foe' : undefined}>{r.who}</b>
        {r.text}
      </p>
    </div>
  );
}
export function Title() {
  const b = ui.banner.value;
  return b ? (
    <div class="title" key={b.id} role="status">
      <h2>{b.title}</h2>
      {b.sub && <p>{b.sub}</p>}
    </div>
  ) : null;
}
function Hint() {
  const h = ui.hint.value,
    pad = ui.device.value !== 'touch';
  // on a phone there is only room for one thing: what to do next, a title or a warning comes first
  if (!h || (!pad && (ui.prompt.value || ui.banner.value || ui.border.value !== null))) return null;
  return (
    <div class="hint" data-hud>
      {pad && h.keys?.map((k) => <Key key={k} k={k} />)}
      <span>{h.text}</span>
    </div>
  );
}
export function Toasts() {
  return (
    <ul class="toasts" role="status">
      {ui.toasts.value.map((t) => (
        <li key={t.id} class={t.tone}>
          <b>{t.text}</b>
          {t.sub && <span>{t.sub}</span>}
        </li>
      ))}
    </ul>
  );
}
/** Watching the others, once one is out. */
function Down() {
  const d = ui.dead.value;
  if (!d) return null;
  return (
    <div class="downed" data-hud role="status">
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
function Watching() {
  const s = ui.spectate.value;
  // first it is about oneself
  if (!s || ui.dead.value) return null;
  return (
    <div class="watch" data-hud>
      <p>
        Watching <b>{s}</b>
      </p>
      {touch() ? (
        <span>
          <button type="button" class="quiet" onClick={() => squad()?.watchNext()}>
            Next
          </button>
          <button type="button" class="quiet" onClick={() => squad()?.giveUp()}>
            Back to base
          </button>
        </span>
      ) : (
        <span>
          <ActionKey a="fire" /> next <ActionKey a="interact" /> back to base
        </span>
      )}
    </div>
  );
}
function Warnings() {
  const b = ui.border.value;
  return (
    <>
      {b !== null && (
        <div class="border" role="alert">
          <h2>You are leaving the area of operations</h2>
          <p>
            Turn back. <b>{Math.ceil(b)}</b>
          </p>
        </div>
      )}
      {ui.shelled.value && b === null && (
        <div class="border" role="alert">
          <h2>You are under artillery fire</h2>
          <p>Get inside the circle.</p>
        </div>
      )}
    </>
  );
}
function Glass() {
  const h = ui.hurt.value,
    k = ui.hp.value / ui.maxHp.value;
  return (
    <>
      <div class="hurt" style={{ opacity: Math.min(1, h * 0.8) }} />
      <div class="faint" style={{ opacity: k < 0.35 && k > 0 ? (0.35 - k) * 2 : 0 }} />
      {ui.blind.value > 0 && <div class="blind" style={{ opacity: ui.blind.value }} />}
    </>
  );
}
export function Hud() {
  const o = ui.overlay.value,
    film = ui.film.value,
    d = ui.dropping.value,
    out = !!ui.dead.value || !!ui.spectate.value;
  // a page on top has the picture to itself
  if (o && o !== 'talk')
    return o === 'map' || o === 'tuner' ? (
      <div class={`hud over on-${o}`}>
        <div class="lower">
          <Speech />
        </div>
      </div>
    ) : null;
  if (film || o)
    return (
      <div class="hud">
        {film && <div class="wide" />}
        <div class="upper">
          <Title />
        </div>
        {film && (
          <div class="lower">
            <Speech />
          </div>
        )}
        {film && !touch() && (
          <p class="skip">
            <ActionKey a="jump" /> skip
          </p>
        )}
      </div>
    );
  return (
    <div class={`hud ${ui.mode.value}${out ? ' out' : ''}`}>
      <Glass />
      <Instruments />
      {/* above and below the sights; whatever is there pushes the rest along, however long it is */}
      <div class="middle">
        <Orders />
        <div class="upper">
          {!out && <Hint />}
          <Leader />
          <Title />
          <Warnings />
        </div>
        <div class="lower">
          <Down />
          <Watching />
          <Speech />
        </div>
      </div>
      <Reports />
      {!out && !d && (
        <>
          <Offer />
          <Vitals />
          <Hands />
        </>
      )}
      {d && !out && <Drop text={d} />}
      {ui.needClick.value && <p class="needs">Click to take the controls</p>}
      {saved().settings.fps && <output class="fps">{ui.fps.value}</output>}
    </div>
  );
}
function Drop({ text }: { text: string }) {
  const [t, k] = text.split('|');
  return (
    <div class="offer" data-hud>
      <p>
        {k && <Key k={k} />}
        {t}
      </p>
    </div>
  );
}
