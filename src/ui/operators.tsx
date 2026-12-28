import { HERO, type AbilityInfo } from '../data/heroes';
import { OUTFIT, outfitsOf, type Outfit } from '../data/outfits';
import { levelOf } from '../data/perks';
import { count } from '../data/text';
import { HEROES } from '../data/types';
import { weapon, type WeaponInfo } from '../data/weapons';
import { ActionKey, Face, saved } from './bits';
import { buy, choose, demo, range, show, shown, wear } from './control';
import { Icon, Outline } from './icons';

/** What a weapon can do, in numbers one can compare. */
function figures(w: WeaponInfo): [string, string][] {
  const hit = w.blast ? `${w.dmg} + ${w.blast.dmg} blast` : w.pellets > 1 ? `${w.pellets} × ${w.dmg}` : String(w.dmg);
  return [
    ['Damage', hit],
    ['Rounds a minute', String(Math.round((w.rate * 60) / 5) * 5)],
    ['Magazine', String(w.mag)],
    ['Full damage up to', `${w.near} m`],
    ['Reload', `${w.reload.toFixed(1)} s`],
    ['Heard at', `${w.loud} m`],
  ];
}
function Tool({ a, by }: { a: AbilityInfo; by: 'q' | 'f' | 'x' }) {
  return (
    <li>
      <Icon id={a.id} />
      <div>
        <b>
          {a.name}
          <ActionKey a={by} />
        </b>
        <p>{a.text}</p>
      </div>
    </li>
  );
}
/** Why one cannot wear it yet, and how far one has come. */
function lock(o: Outfit): string {
  const d = saved(),
    u = o.unlock!;
  if (u.kind === 'level') return `${u.text}. You are level ${levelOf(d.xp)}`;
  if (u.kind === 'relays') return `${u.text}. ${d.relays} so far`;
  return u.text;
}
export function Operators() {
  const d = saved(),
    s = shown.value,
    h = HERO[s.hero],
    o = OUTFIT[s.outfit],
    w = weapon(o.weapon),
    mine = d.hero === s.hero,
    has = d.owned.includes(o.id),
    worn = d.outfits[s.hero] === o.id;
  if (demo.value)
    return (
      <main class="range">
        <div>
          <h2>{w.name}</h2>
          <p>{w.text}</p>
        </div>
        <button type="button" class="go" data-first data-back onClick={() => range(false)}>
          <b>Back</b>
        </button>
      </main>
    );
  return (
    <main class="operators">
      <section class="roster" aria-label="Operators">
        <div class="grid">
          {HEROES.map((id) => (
            <button
              key={id}
              type="button"
              class={id === s.hero ? 'on' : ''}
              aria-pressed={id === s.hero}
              aria-label={HERO[id].sign}
              data-first={id === s.hero || undefined}
              onClick={() => show(id)}
            >
              <Face look={d.outfits[id]} />
              {id === d.hero && <Icon id="check" label="Selected" />}
            </button>
          ))}
        </div>
        <div class="wardrobe">
          {outfitsOf(s.hero).map((x) => {
            const own = d.owned.includes(x.id);
            return (
              <button key={x.id} type="button" class={`row ${x.id === o.id ? 'on' : ''}`} aria-pressed={x.id === o.id} onClick={() => show(s.hero, x.id)}>
                <b>{x.name}</b>
                <span>{weapon(x.weapon).name}</span>
                <i>
                  {own ? (
                    d.outfits[s.hero] === x.id ? (
                      'Worn'
                    ) : (
                      'Owned'
                    )
                  ) : x.unlock ? (
                    <Icon id="lock" label="Locked" />
                  ) : (
                    count(x.price)
                  )}
                </i>
              </button>
            );
          })}
        </div>
      </section>
      <section class="file">
        <div class="scroll">
          <h2>{h.sign}</h2>
          <p class="sub">
            {h.name}, {h.age}, {h.from}. {h.role}.
          </p>
          <p>{h.bio}</p>
          <div class="arm">
            <Outline id={w.id} m={1.3} />
            <h3>
              {w.name}
              <span>{w.kind}</span>
            </h3>
            <p>{w.text}</p>
            <dl>
              {figures(w).map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <ul class="kit">
            <Tool a={h.q} by="q" />
            <Tool a={h.f} by="f" />
            <Tool a={h.x} by="x" />
            <li>
              <Icon id="person" />
              <div>
                <b>{h.passive.name}</b>
                <p>{h.passive.text}</p>
              </div>
            </li>
          </ul>
        </div>
        <div class="ask">
          {!has ? (
            o.unlock ? (
              <p class="lock">
                <Icon id="lock" />
                {lock(o)}
              </p>
            ) : (
              <button type="button" class="go" onClick={() => buy(o.id)}>
                <b>Buy {o.name}</b>
                <span>{count(o.price)} cash</span>
              </button>
            )
          ) : !worn ? (
            <button
              type="button"
              class="go"
              onClick={() => {
                wear(o.id);
                if (!mine) choose(s.hero);
              }}
            >
              <b>Wear {o.name}</b>
            </button>
          ) : mine ? (
            <p class="lock">
              <Icon id="check" />
              You play as {h.sign}
            </p>
          ) : (
            <button type="button" class="go" onClick={() => choose(s.hero)}>
              <b>Play as {h.sign}</b>
            </button>
          )}
          <button type="button" class="quiet" onClick={() => range(true)}>
            Try it on the range
          </button>
        </div>
      </section>
    </main>
  );
}
