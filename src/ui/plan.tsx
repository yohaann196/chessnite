import { useMemo, useState } from 'preact/hooks';
import { HERO } from '../data/heroes';
import { GRADES_OF, OPS, payFor, type Op } from '../data/operations';
import { CAMP, LANDINGS, STORY } from '../data/story';
import { clock, clockText, count, nth } from '../data/text';
import { HEROES, type HeroId } from '../data/types';
import { CAMPS, POI, RELAYS } from '../data/world';
import type { Step } from '../modes/mission';
import { Choice, Face, saved, Scroll } from './bits';
import { MapGround, type Drawing, type Look, type Mark } from './chart';
import { companion, plan, play, setting } from './control';
import { Icon } from './icons';
import { ui, type ModeId } from './state';

type At = [number, number];
/** Where something is to be done, if it is in one place. */
export function spotOf(s: Step): At | null {
  if ('at' in s && s.at) return s.at;
  if (s.do === 'use') return [s.on.reduce((a, o) => a + o.at[0], 0) / s.on.length, s.on.reduce((a, o) => a + o.at[1], 0) / s.on.length];
  if (s.do === 'clear') {
    const p = POI[s.id] ?? CAMPS.find((c) => c.id === s.id);
    return p ? [p.x, p.z] : null;
  }
  return null;
}
/** The point the helicopter comes from, `d` metres out. */
export const inbound = ({ at, from }: Op['lz'], d = 150): At => [
  at[0] + Math.sin((from * Math.PI) / 180) * d,
  at[1] + Math.cos((from * Math.PI) / 180) * d,
];

/** Everything to do on the way, as numbers that do not lie on top of each other. */
function numbers(op: Op): Mark[] {
  const out: Mark[] = [];
  op.steps.forEach((s, i) => {
    const p = spotOf(s);
    if (!p || (s.do === 'out' && Math.hypot(p[0] - op.lz.at[0], p[1] - op.lz.at[1]) < 14)) return;
    let [x, z] = p;
    for (let n = 0; n < 12 && out.some((o) => Math.hypot(o.x - x, o.z - z) < 13); n++) {
      const a = n * 2.4;
      x = p[0] + Math.cos(a) * (9 + n * 1.6);
      z = p[1] + Math.sin(a) * (9 + n * 1.6);
    }
    out.push({ x, z, icon: 'task', n: i + 1, tone: 'task' });
  });
  return out;
}
const sky = (cloud: number, hour: number) =>
  hour > 20.4 || hour < 5
    ? 'clear night'
    : cloud > 0.6
      ? 'heavy cloud'
      : cloud > 0.25
        ? 'broken cloud'
        : hour > 17.5
          ? 'clear evening'
          : hour < 7
            ? 'clear, first light'
            : 'clear';

function Crew() {
  const d = saved(),
    [open, setOpen] = useState<0 | 1 | null>(null);
  return (
    <div class="crew">
      <h3>With you</h3>
      <div class="pair">
        {([0, 1] as const).map((i) => {
          const h = d.team[i];
          return (
            <button
              key={i}
              type="button"
              class={open === i ? 'on' : ''}
              aria-expanded={open === i}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <Face look={d.outfits[h]} />
              <b>{HERO[h].sign}</b>
              <span>{HERO[h].role}</span>
            </button>
          );
        })}
      </div>
      {open !== null && (
        <div class="picks" role="group" aria-label="Choose who comes along">
          {HEROES.filter((h) => h !== d.hero).map((h: HeroId) => (
            <button
              key={h}
              type="button"
              class={d.team.includes(h) ? 'on' : ''}
              title={HERO[h].role}
              onClick={() => {
                companion(open, h);
                setOpen(null);
              }}
            >
              <Face look={d.outfits[h]} />
              <span>{HERO[h].sign}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
function Head({ title, line }: { title: string; line?: string }) {
  return (
    <header>
      <button type="button" class="back" data-back onClick={() => plan(null)}>
        <Icon id="next" />
        Back
      </button>
      <h2>{title}</h2>
      {line && <p>{line}</p>}
    </header>
  );
}

let last = '';
function Operations() {
  const d = saved(),
    [id, setId] = useState(() => (last && OPS.some((o) => o.id === last) ? last : (OPS.find((o) => !d.ops[o.id]) ?? OPS[0]).id)),
    op = OPS.find((o) => o.id === id)!,
    lv = d.settings.level,
    pay = payFor(op, lv),
    best = d.ops[id];
  last = id;
  const [look, drawing] = useMemo((): [Look, Drawing] => {
    const marks = numbers(op),
      [lx, lz] = op.lz.at,
      all: At[] = [[lx, lz], inbound(op.lz, 60), ...marks.map((m): At => [m.x, m.z])],
      x0 = Math.min(...all.map((p) => p[0])),
      x1 = Math.max(...all.map((p) => p[0])),
      z0 = Math.min(...all.map((p) => p[1])),
      z1 = Math.max(...all.map((p) => p[1]));
    return [
      { x: (x0 + x1) / 2, z: (z0 + z1) / 2, span: Math.max(x1 - x0, z1 - z0) + 70 },
      {
        marks: [...marks, { x: lx, z: lz, icon: 'exfil', tone: 'own', label: 'Drop-off', size: 26 }],
        routes: [{ from: inbound(op.lz), to: op.lz.at, tone: 'own' }],
      },
    ];
  }, [op]);
  return (
    <main class="plan">
      <MapGround look={look} drawing={drawing} />
      <section class="list" data-panel>
        <Head title="Operations" />
        <Scroll as="ul">
          {OPS.map((o) => {
            const b = d.ops[o.id];
            return (
              <li key={o.id}>
                <button
                  type="button"
                  class={`row ${o.id === id ? 'on' : ''}`}
                  aria-pressed={o.id === id}
                  data-first={o.id === id || undefined}
                  onClick={() => setId(o.id)}
                >
                  <b>{o.name}</b>
                  <span>{o.place}</span>
                  <i>{b ? <Icon id="check" label={`Done as ${GRADES_OF[b.grade].name.toLowerCase()}`} /> : null}</i>
                </button>
              </li>
            );
          })}
        </Scroll>
      </section>
      <section class="brief" data-panel>
        <Scroll>
          <h2>{op.name}</h2>
          <p class="sub">
            {op.place}, {clock(op.hour)}, {sky(op.cloud, op.hour)}
          </p>
          {op.brief.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <ol>
            {op.steps.map((s) => (
              <li key={s.text}>{s.text}</li>
            ))}
          </ol>
          <Crew />
          <h3>Difficulty</h3>
          <Choice
            label="Difficulty"
            value={lv}
            options={GRADES_OF.map((g, i) => [i as 0 | 1 | 2, g.name] as const)}
            onPick={(v) => setting('level', v)}
          />
          <p class="note">{GRADES_OF[lv].text}</p>
          <dl>
            <div>
              <dt>Pay</dt>
              <dd>
                {count(pay.cash)} cash, {count(pay.xp)} XP
              </dd>
            </div>
            <div>
              <dt>Good time</dt>
              <dd>{clockText(op.par * 60)}</dd>
            </div>
            {best && (
              <div>
                <dt>Yours</dt>
                <dd>
                  {clockText(best.t)}, {GRADES_OF[best.grade].name.toLowerCase()}
                </dd>
              </div>
            )}
          </dl>
        </Scroll>
        <button type="button" class="go" onClick={() => void play({ mode: 'operation', id })}>
          <b>Deploy</b>
        </button>
      </section>
    </main>
  );
}

function Campaign() {
  const d = saved(),
    c = d.campaign,
    [sure, setSure] = useState(false),
    now = c ? c.mission : 0,
    [pick, setPick] = useState(now),
    m = STORY[pick],
    at = useMemo((): At => {
      for (const s of m.steps) {
        const p = spotOf(s);
        if (p) return p;
      }
      return [CAMP.x, CAMP.z];
    }, [m]),
    drawing = useMemo((): Drawing => {
      const marks: Mark[] = [];
      if (c) for (const r of RELAYS) marks.push({ x: r.x, z: r.z, icon: 'relay', tone: c.relays.includes(r.id) ? 'own' : 'foe', size: 18 });
      if (c) for (const k of CAMPS) if (c.camps[k.id] !== undefined) marks.push({ x: k.x, z: k.z, icon: 'bed', tone: 'own', size: 18 });
      if (now > 0 || !c) marks.push({ x: CAMP.x, z: CAMP.z, icon: 'exfil', tone: 'own', size: 24 });
      marks.push({ x: at[0], z: at[1], icon: 'task', tone: 'task', size: 26 });
      return { marks };
    }, [c, at]);
  return (
    <main class="plan">
      <MapGround look={{ x: at[0], z: at[1], span: 330 }} drawing={drawing} />
      <section class="list" data-panel>
        <Head title="Campaign" />
        <Scroll as="ul">
          {STORY.map((s, i) => {
            const open = i <= now;
            return (
              <li key={s.id}>
                <button
                  type="button"
                  class={`row ${i === pick ? 'on' : ''}`}
                  disabled={!open}
                  aria-pressed={i === pick}
                  data-first={i === pick || undefined}
                  onClick={() => setPick(i)}
                >
                  <b>{open ? s.name : `Mission ${i + 1}`}</b>
                  {open && <span>{s.place}</span>}
                  <i>{i < now || c?.done ? <Icon id="check" label="Done" /> : null}</i>
                </button>
              </li>
            );
          })}
        </Scroll>
      </section>
      <section class="brief" data-panel>
        <Scroll>
          <h2>{m.name}</h2>
          <p class="sub">{m.place}</p>
          <p>{m.line}</p>
          {!c && (
            <p>
              You start alone, in the water, without a weapon worth mentioning. The other eight are somewhere in the glen. Find them, and
              they come along.
            </p>
          )}
          {c && (
            <dl>
              <div>
                <dt>Operators found</dt>
                <dd>{c.heroes.length} of 9</dd>
              </div>
              <div>
                <dt>Relays on the air</dt>
                <dd>
                  {c.relays.length} of {RELAYS.length}
                </dd>
              </div>
              <div>
                <dt>Outposts taken</dt>
                <dd>
                  {Object.keys(c.camps).filter((k) => CAMPS.some((q) => q.id === k)).length} of {CAMPS.length}
                </dd>
              </div>
              <div>
                <dt>Time of day</dt>
                <dd>{clock(c.hour)}</dd>
              </div>
            </dl>
          )}
          <h3>Difficulty</h3>
          <Choice
            label="Difficulty"
            value={d.settings.level}
            options={GRADES_OF.map((g, i) => [i as 0 | 1 | 2, g.name] as const)}
            onPick={(v) => setting('level', v)}
          />
          <p class="note">{GRADES_OF[d.settings.level].text}</p>
        </Scroll>
        {sure ? (
          <div class="ask">
            <p>Your place in the campaign will be lost. Cash, training and outfits stay.</p>
            <button type="button" class="go" onClick={() => void play({ mode: 'campaign', fresh: true })}>
              <b>Start again</b>
            </button>
            <button type="button" class="quiet" onClick={() => setSure(false)}>
              Keep it
            </button>
          </div>
        ) : (
          <div class="ask">
            <button type="button" class="go" onClick={() => void play({ mode: 'campaign' })}>
              <b>{!c ? 'Begin' : c.done ? 'Back to the glen' : 'Continue'}</b>
            </button>
            {c && (
              <button type="button" class="quiet" onClick={() => setSure(true)}>
                Start again
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

const RULES = [
  'Three to a squad, eight squads, one transport aeroplane. Jump when you like the look of the ground.',
  'Weapons lie in cases all over the glen. Your own comes with you and gets better with armourers’ kits.',
  'Artillery closes in from the mountains. Inside the circle on your map nothing falls. For now.',
  'Whoever goes down can be helped up again, as long as somebody is left to do it.',
];
function LastSquad() {
  const d = saved(),
    s = d.stats;
  return (
    <main class="plan">
      <MapGround look={{ x: 0, z: 0, span: 840 }} drawing={{}} />
      <section class="list bare" data-panel>
        <Head title="Last Squad" />
      </section>
      <section class="brief" data-panel>
        <Scroll>
          <h2>The last one flies home</h2>
          {RULES.map((r) => (
            <p key={r}>{r}</p>
          ))}
          <Crew />
          <dl>
            <div>
              <dt>Rounds</dt>
              <dd>{count(s.rounds)}</dd>
            </div>
            <div>
              <dt>Won</dt>
              <dd>{count(s.wins)}</dd>
            </div>
            <div>
              <dt>Best place</dt>
              <dd>{s.best ? nth(s.best) : 'none yet'}</dd>
            </div>
          </dl>
        </Scroll>
        <button type="button" class="go" data-first onClick={() => void play({ mode: 'squad' })}>
          <b>Deploy</b>
        </button>
      </section>
    </main>
  );
}
export function Plan({ mode }: { mode: ModeId }) {
  return mode === 'operation' ? <Operations /> : mode === 'campaign' ? <Campaign /> : <LastSquad />;
}

const TIPS = [
  'Crouch while you sprint and you slide. It is a good way to reach a wall.',
  'Shots in the back of a helmet count as headshots.',
  'They hear a carbine at ninety-five metres. An arrow at nine.',
  'Plates stop bullets, not falls.',
  'A shotgun does all its damage up to nine metres. After that it is mostly loud.',
  'Two mates and a wall beat a better rifle.',
  'Reload before you open the door.',
  'The compass has your next objective on it.',
  'A smoke canister works on machine guns too.',
  'Every outfit changes how its weapon behaves.',
];
/** The way there: the map closes in on the place while the rest arrives. */
export function Loading({ onStay }: { onStay: () => void }) {
  const s = ui.starting.value!,
    op = s.mode === 'operation' ? OPS.find((o) => o.id === s.id) : undefined,
    c = saved().campaign,
    m = s.mode === 'campaign' ? STORY[c && !c.done ? c.mission : c ? STORY.length - 1 : 0] : undefined,
    [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]),
    look = useMemo((): Look => {
      if (op) return { x: op.lz.at[0], z: op.lz.at[1], span: 250 };
      if (m) {
        const p = c?.pos ? ([c.pos[0], c.pos[2]] as At) : (LANDINGS[m.id] ?? ([227, 33] as At));
        return { x: p[0], z: p[1], span: 250 };
      }
      return { x: 0, z: 0, span: 700 };
    }, []),
    drawing: Drawing = op
      ? {
          marks: [{ x: op.lz.at[0], z: op.lz.at[1], icon: 'exfil', tone: 'own', size: 30 }],
          // from beyond the edge of the picture
          routes: [{ from: inbound(op.lz, 900), to: op.lz.at, tone: 'own' }],
        }
      : {};
  return (
    <section class="loading" role="dialog" aria-label="Loading">
      <MapGround look={look} drawing={drawing} ms={5200} from={{ x: 0, z: 0, span: 900 }} />
      <div class="there">
        <h2>{op?.name ?? m?.name ?? 'Last Squad'}</h2>
        <p>{op ? `${op.place}, ${clock(op.hour)}` : m ? `${m.place}${c ? `, ${clock(c.hour)}` : ''}` : 'Eight squads over the glen'}</p>
        <p class="tip">{tip}</p>
        <div class="line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s.k * 100)}>
          <i style={{ transform: `scaleX(${Math.max(0.01, s.k)})` }} />
        </div>
        <button type="button" class="quiet" data-back onClick={onStay}>
          Cancel
        </button>
      </div>
    </section>
  );
}
