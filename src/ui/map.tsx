import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Marker } from '../core/game';
import { clockText } from '../data/text';
import { POIS } from '../data/world';
import { ActionKey, Scroll } from './bits';
import { app, campaign, click } from './control';
import { Chart, toneOf, type Drawing, type Mark } from './chart';
import { Icon } from './icons';
import { ui, type Quest } from './state';

const asMark = (m: Marker): Mark => ({
  x: m.x,
  z: m.z,
  icon: m.icon,
  tone: toneOf(m),
  label: m.near || m.icon === 'exfil' ? m.label : undefined,
  dim: m.dim,
  size: m.near ? 24 : 19,
});
/** What the signs mean, for those that are on the map right now. */
const LEGEND: [string, string][] = [
  ['task', 'Objective'],
  ['camp', 'Held by Meridian'],
  ['bed', 'One of ours'],
  ['relay', 'Relay'],
  ['talk', 'Somebody has work'],
  ['store', 'Quartermaster'],
  ['drop', 'Supplies'],
  ['place', 'Weapon case'],
];

function Tasks({ list }: { list: Quest[] }) {
  const c = campaign(),
    open = list.filter((q) => q.state !== 'done').reverse();
  return (
    <ul class="quests">
      {open.map((q) => (
        <li key={q.id}>
          <button
            type="button"
            class={`row ${q.state === 'now' ? 'on' : ''}`}
            aria-pressed={q.state === 'now'}
            onClick={() => c?.choose(q.id)}
          >
            <b>{q.title}</b>
            <span>
              {q.kind === 'job' ? 'Favour, ' : ''}
              {q.place}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
/** How a round of Last Squad stands, seen from where one is. */
function Round({ at }: { at: { x: number; z: number } | null }) {
  const r = ui.ring.value,
    z = ui.circle.value,
    way = at && z && z.nr > 0 ? Math.round(Math.hypot(at.x - z.nx, at.z - z.nz) - z.nr) : null,
    rows: [string, string][] = [
      ['Squads left', `${ui.squads.value}`],
      ['People left', `${ui.alive.value}`],
    ];
  if (r && r.t > 0) rows.push([r.text, clockText(r.t)]);
  if (way !== null) rows.push(['Next circle', way > 0 ? `${way} m away` : 'You are inside']);
  return (
    <dl>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** The map, with everything one knows, and what there is to do. */
export function FieldMap() {
  const el = useRef<HTMLCanvasElement>(null),
    ch = useRef<Chart | null>(null),
    g = app.game!,
    c = campaign(),
    me = g.mode?.watched ?? g.sim.player,
    [stop, setStop] = useState<string | null>(null),
    stops = useMemo(() => c?.stops() ?? [], []),
    why = c?.grounded() ?? null,
    t = ui.task.value,
    z = ui.circle.value,
    marks = g.mode?.markers?.() ?? [],
    here = new Set<string>(marks.map((m) => m.icon)),
    drawing: Drawing = {
      marks: [
        ...stops.map((s): Mark => ({
          id: s.id,
          x: s.x,
          z: s.z,
          icon: 'exfil',
          tone: s.id === stop ? 'task' : 'own',
          size: s.id === stop ? 30 : 22,
        })),
        ...marks.map(asMark),
        ...(me
          ? [{ x: me.pos.x, z: me.pos.z, icon: 'friend', tone: 'plain' as const, yaw: me === g.sim.player ? g.rig.yaw : me.yaw, size: 28 }]
          : []),
      ],
      rings: z && z.nr > 0 ? [{ x: z.nx, z: z.nz, r: z.nr, tone: 'plain' }] : [],
      safe: z && z.r > 0 ? { x: z.x, z: z.z, r: z.r } : null,
    };
  useEffect(() => {
    const k = (ch.current = new Chart(el.current!)),
      size = () => k.size(),
      at = g.mode?.ahead?.() ?? me?.pos ?? { x: 0, z: 0 };
    k.show(ui.mode.value === 'squad' ? { x: 0, z: 0, span: 820 } : { x: at.x, z: at.z, span: 360 });
    addEventListener('resize', size);
    return () => {
      removeEventListener('resize', size);
      k.close();
    };
  }, []);
  // people walk on while one reads
  useEffect(() => {
    ch.current!.drawing = drawing;
    ch.current!.redo();
  });
  const [, tick] = useState(0);
  useEffect(() => {
    if (ui.mode.value !== 'squad') return;
    const i = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(i);
  }, []);
  const hold = useRef(new Map<number, { x: number; y: number }>()),
    moved = useRef(0);
  const chosen = stops.find((s) => s.id === stop),
    poi = POIS.find((p) => p.id === stop);
  return (
    <section class="fieldmap" role="dialog" aria-label="Map">
      <canvas
        ref={el}
        class="chart live"
        onWheel={(e) => {
          e.preventDefault();
          ch.current?.drag(0, 0, Math.exp(-e.deltaY * 0.0014), e.offsetX, e.offsetY);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          hold.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          moved.current = 0;
        }}
        onPointerMove={(e) => {
          const h = hold.current,
            p = h.get(e.pointerId);
          if (!p) return;
          const o = [...h].find(([i]) => i !== e.pointerId)?.[1],
            dx = e.clientX - p.x,
            dy = e.clientY - p.y;
          moved.current += Math.abs(dx) + Math.abs(dy);
          if (o) {
            // two fingers
            const a = Math.hypot(p.x - o.x, p.y - o.y),
              b = Math.hypot(e.clientX - o.x, e.clientY - o.y);
            ch.current?.drag(dx / 2, dy / 2, b / Math.max(1, a), (e.clientX + o.x) / 2, (e.clientY + o.y) / 2);
          } else ch.current?.drag(dx, dy);
          p.x = e.clientX;
          p.y = e.clientY;
        }}
        onPointerUp={(e) => {
          hold.current.delete(e.pointerId);
          if (moved.current > 6) return;
          const m = ch.current?.hit(e.offsetX, e.offsetY, 26);
          if (m?.id) {
            click('ui_ok', 0.4);
            setStop(m.id);
          }
        }}
        onPointerCancel={(e) => hold.current.delete(e.pointerId)}
      />
      <aside data-panel>
        <header>
          <h2>{ui.mode.value === 'squad' ? 'Last Squad' : (t?.title ?? 'Map')}</h2>
          <button type="button" class="back" data-back onClick={() => g.closeOverlay()}>
            <Icon id="shut" label="Close" />
          </button>
        </header>
        <Scroll>
          {ui.mode.value === 'squad' && <Round at={me?.pos ?? null} />}
          {t && (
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
          )}
          {ui.quests.value.filter((q) => q.state !== 'done').length > 1 && <Tasks list={ui.quests.value} />}
          {c && (
            <section class="travel">
              <h3>Helicopter and road</h3>
              {why ? (
                <p>{why}.</p>
              ) : chosen ? (
                <>
                  <p>{poi?.text ?? 'One of our outposts.'}</p>
                  <button type="button" class="go" onClick={() => c.travel(chosen.id)}>
                    <b>Go to {chosen.name}</b>
                  </button>
                </>
              ) : (
                <p>Choose a blue landing sign on the map.</p>
              )}
              {!why && stops.length > 1 && (
                <ul>
                  {stops.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        class={`row small ${s.id === stop ? 'on' : ''}`}
                        onClick={() => {
                          click('ui_ok', 0.4);
                          setStop(s.id);
                          ch.current?.show({ x: s.x, z: s.z, span: 300 }, 500);
                        }}
                      >
                        <b>{s.name}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <ul class="legend">
            {LEGEND.filter(([id]) => here.has(id)).map(([id, name]) => (
              <li key={id}>
                <Icon id={id} />
                {name}
              </li>
            ))}
          </ul>
        </Scroll>
        {ui.device.value !== 'touch' && (
          <p class="note">
            Drag to move, wheel to zoom. <ActionKey a="map" /> closes the map.
          </p>
        )}
      </aside>
    </section>
  );
}
