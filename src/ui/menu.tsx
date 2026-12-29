import { BRAND } from '../data/brand';
import { HERO } from '../data/heroes';
import { OPS } from '../data/operations';
import { OUTFIT } from '../data/outfits';
import { levelOf, rankOf, xpFor } from '../data/perks';
import { STORY } from '../data/story';
import { count, nth } from '../data/text';
import { weapon } from '../data/weapons';
import { Bar, saved } from './bits';
import { NoCard } from './card';
import { next, plan, play, tab } from './control';
import { Icon } from './icons';
import { ui, type ModeId, type Tab } from './state';

const TABS: [Tab, string][] = [
  ['play', 'Play'],
  ['operators', 'Operators'],
  ['record', 'Record'],
  ['settings', 'Settings'],
];

export function Top() {
  const d = saved(),
    l = levelOf(d.xp),
    a = xpFor(l),
    b = xpFor(l + 1);
  return (
    <header class="top">
      <h1>
        <Icon id="mark" />
        {BRAND.name}
      </h1>
      <nav aria-label="Pages">
        {TABS.map(([id, name]) => (
          <button
            key={id}
            type="button"
            class={ui.tab.value === id ? 'on' : ''}
            aria-current={ui.tab.value === id ? 'page' : undefined}
            onClick={() => tab(id)}
          >
            {name}
          </button>
        ))}
      </nav>
      <div class="purse">
        <span title="Cash">
          <Icon id="cash" label="Cash" />
          {count(d.cash)}
        </span>
        <span class="rank" title={`${count(d.xp - a)} of ${count(b - a)} XP to level ${l + 1}`}>
          {rankOf(l)}
          <b>{l}</b>
          <Bar k={(d.xp - a) / (b - a)} />
        </span>
      </div>
    </header>
  );
}

/** How far one has come with each way to play. */
function standing(m: ModeId): string {
  const d = saved();
  if (m === 'operation') {
    const n = OPS.filter((o) => d.ops[o.id]).length;
    return n ? `${n} of ${OPS.length} done` : `${OPS.length} to do`;
  }
  if (m === 'campaign') {
    const c = d.campaign;
    return !c ? `${STORY.length} missions` : c.done ? 'Finished' : `Mission ${c.mission + 1} of ${STORY.length}`;
  }
  return d.stats.wins ? `${count(d.stats.wins)} won` : d.stats.best ? `Best ${nth(d.stats.best)}` : 'Not played yet';
}
const MODES: [ModeId, string, string][] = [
  ['operation', 'Operations', 'Fly in, do the job, get out.'],
  ['campaign', 'Campaign', 'The whole glen, from the first night on.'],
  ['squad', 'Last Squad', 'Eight squads, closing artillery, one way home.'],
];
export function Home() {
  const n = next(),
    d = saved(),
    h = HERO[d.hero],
    o = OUTFIT[d.outfits[d.hero]];
  return (
    <main class="home">
      <NoCard />
      <div class="modes">
        <ul>
          {MODES.map(([id, name, line]) => (
            <li key={id}>
              <button type="button" class="row" onClick={() => plan(id)}>
                <b>{name}</b>
                <span>{line}</span>
                <i>{standing(id)}</i>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" class="go" data-first onClick={() => void play(n)}>
          <b>{n.mode === 'campaign' ? 'Continue' : 'Deploy'}</b>
          <span>{n.place ? `${n.name}, ${n.place}` : n.name}</span>
        </button>
      </div>
      <button type="button" class="who" onClick={() => tab('operators')}>
        <b>{h.sign}</b>
        <span>
          {o.name}, {weapon(o.weapon).name}
        </span>
        <i>Change operator</i>
      </button>
    </main>
  );
}
