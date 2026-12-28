import { OPS } from '../data/operations';
import { levelOf, PERK_MAX, PERKS, rankOf, xpFor } from '../data/perks';
import { clockText, count, nth, span } from '../data/text';
import { VOICE } from '../data/voices';
import { Bar, Face, Pips, saved, Scroll } from './bits';
import { learn, points } from './control';

/** Points for training, the same list in the menus and in the field. */
export function Training() {
  const d = saved(),
    left = points();
  return (
    <section class="training">
      <header>
        <h2>Training</h2>
        <p>{left ? `${left} ${left === 1 ? 'point' : 'points'} to spend` : 'One point for every level'}</p>
      </header>
      <ul>
        {PERKS.map((p, i) => {
          const n = d.perks[p.id] ?? 0,
            full = n >= PERK_MAX;
          return (
            <li key={p.id}>
              <button type="button" class="row" disabled={full || !left} data-first={i === 0 || undefined} onClick={() => learn(p.id)}>
                <b>{p.name}</b>
                <span>{p.per}</span>
                <i>
                  <Pips n={n} of={PERK_MAX} />
                </i>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
const LEADERS = ['nottingham', 'bluebeard', 'ahab', 'mordred', 'moriarty'];
export function Record() {
  const d = saved(),
    s = d.stats,
    l = levelOf(d.xp),
    a = xpFor(l),
    b = xpFor(l + 1),
    done = OPS.filter((o) => d.ops[o.id]),
    rows: [string, string][] = [
      ['Operations done', `${done.length} of ${OPS.length}`],
      ['As veteran', String(done.filter((o) => d.ops[o.id].grade === 2).length)],
      ['Last Squad rounds', count(s.rounds)],
      ['Won', count(s.wins)],
      ['Best place', s.best ? nth(s.best) : 'none yet'],
      ['Takedowns', count(s.kills)],
      ['Headshots', s.kills ? `${Math.round((s.heads / s.kills) * 100)}%` : 'none yet'],
      ['Longest hit', s.far ? `${Math.round(s.far)} m` : 'none yet'],
      ['Time in the field', span(s.time)],
    ];
  return (
    <Scroll as="main" class="page record">
      <section class="service">
        <h2>{rankOf(l)}</h2>
        <p class="sub">Level {l}</p>
        <Bar k={(d.xp - a) / (b - a)} />
        <p class="note">
          {count(b - d.xp)} XP to level {l + 1}
        </p>
        <dl>
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Training />
      <section class="wanted">
        <header>
          <h2>Meridian Group</h2>
          <p>
            {d.leaders.length} of {LEADERS.length} dealt with
          </p>
        </header>
        <ul>
          {LEADERS.map((id) => {
            const got = d.leaders.includes(id);
            return (
              <li key={id} class={got ? 'got' : ''}>
                <Face look={VOICE[id].look} />
                <b>{VOICE[id].name}</b>
                <span>{got ? 'In custody' : 'At large'}</span>
              </li>
            );
          })}
        </ul>
        {done.length > 0 && (
          <dl>
            {done.map((o) => (
              <div key={o.id}>
                <dt>{o.name}</dt>
                <dd>{clockText(d.ops[o.id].t)}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </Scroll>
  );
}
