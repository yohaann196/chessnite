import { useState } from 'preact/hooks';
import { KEY_LABEL } from '../core/input';
import { EMOTES } from '../core/player';
import { newAdventure } from '../core/save';
import { CREDITS, LICENCES } from '../data/credits';
import { levelOf, titleOf } from '../data/perks';
import { PIECE } from '../data/pieces';
import { SKIN, SKINS, skinsFor } from '../data/skins';
import { BOSSES, QUESTS } from '../data/story';
import { PIECES, RARITIES, RARITY_COLOR, type PieceId } from '../data/types';
import { POIS, SHRINES } from '../data/world';
import { Btn, Coins, Icon, Rank, Tile } from './bits';
import {
  buy,
  choosePiece,
  click,
  demo,
  equip,
  play,
  resetAdventure,
  save,
  setEmote,
  setting,
  show,
  shown,
  tab,
  toggleDemo,
} from './control';
import type { IconId } from './icons';
import { ui, type Tab } from './state';

const TABS: [Tab, string][] = [
  ['play', 'Play'],
  ['locker', 'Locker'],
  ['shop', 'Shop'],
  ['career', 'Career'],
  ['settings', 'Settings'],
];
/** Components that read the save file must call this, so they redraw when it changes. */
const saved = () => {
  void ui.save.value;
  return save.data;
};
const art = (skin: string) => `./assets/ui/skins/${skin}.webp`;

export function Lobby() {
  saved();
  const t = ui.tab.value;
  return (
    <div class={`lobby tab-${t}${demo.value ? ' demo' : ''}`}>
      <header>
        <h1 class="logo">
          <Icon id="knight" />
          Chessnite
        </h1>
        <nav>
          {TABS.map(([id, name]) => (
            <button
              key={id}
              type="button"
              class={id === t ? 'on' : ''}
              aria-current={id === t ? 'page' : undefined}
              onClick={() => tab(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        <Coins n={save.data.coins} />
      </header>
      {t === 'play' ? (
        <Play />
      ) : t === 'locker' ? (
        <Locker />
      ) : t === 'shop' ? (
        <Shop />
      ) : t === 'career' ? (
        <Career />
      ) : (
        <div class="side">
          <div class="panel scroll">
            <h2>Settings</h2>
            <SettingsForm />
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- play
function PiecePicker({ onPick, value }: { onPick: (p: PieceId) => void; value: PieceId }) {
  return (
    <div class="pieces" role="radiogroup" aria-label="Choose your piece">
      {PIECES.map((p) => (
        <button
          key={p}
          type="button"
          role="radio"
          aria-checked={p === value}
          aria-label={PIECE[p].name}
          class={p === value ? 'on' : ''}
          onClick={() => {
            click('ui_tab');
            onPick(p);
          }}
        >
          <Icon id={p} />
          <span>{PIECE[p].name}</span>
        </button>
      ))}
    </div>
  );
}
function ModeCard({
  id,
  title,
  text,
  foot,
  on,
  pick,
}: {
  id: 'adventure' | 'royale';
  title: string;
  text: string;
  foot: string;
  on: boolean;
  pick: (id: 'adventure' | 'royale') => void;
}) {
  return (
    <button type="button" class={`mode ${id}${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pick(id)}>
      <img src={`./assets/ui/${id}.webp`} alt="" />
      <strong>{title}</strong>
      <span>{text}</span>
      <em>{foot}</em>
    </button>
  );
}
function Play() {
  const [mode, setMode] = useState<'adventure' | 'royale'>(ui.mode.value);
  const a = saved().adv,
    p = PIECE[save.data.piece],
    s = SKIN[save.data.skins[p.id]];
  const q = a && QUESTS[a.quest];
  const pick = (id: 'adventure' | 'royale') => {
    click('ui_tab');
    setMode(id);
    ui.mode.value = id;
  };
  return (
    <>
      <div class="side modes">
        <ModeCard
          id="adventure"
          on={mode === 'adventure'}
          pick={pick}
          title="Adventure"
          text="Explore the island, take on quests and bosses, level up your Elo."
          foot={a?.intro ? (a.done ? `Elo ${a.elo}. The board is yours.` : `Elo ${a.elo}. Next: ${q ? q.title : 'free roam'}`) : 'New game'}
        />
        <ModeCard
          id="royale"
          on={mode === 'royale'}
          pick={pick}
          title="Checkmate Royale"
          text="One full set of 32 pieces drops in. The last one standing wins."
          foot={
            save.data.stats.wins
              ? `${save.data.stats.wins} ${save.data.stats.wins === 1 ? 'win' : 'wins'} from ${save.data.stats.games} games`
              : 'About five minutes a game'
          }
        />
        <Btn kind="sun" big icon="play" onClick={() => play(mode)}>
          {mode === 'adventure' ? (a?.intro ? 'Continue' : 'Start adventure') : 'Drop in'}
        </Btn>
      </div>
      <div class="who">
        <div class="tag">
          <h2>{p.name}</h2>
          <b style={{ '--r': RARITY_COLOR[s.rarity] }}>{s.name}</b>
        </div>
        <p>
          <strong>{p.shot.name}.</strong> {p.shot.text}
        </p>
        <PiecePicker value={p.id} onPick={choosePiece} />
        <button type="button" class="link" onClick={() => tab('locker')}>
          Skins and abilities
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- locker and shop
function SkinCard({ id, on, onClick, price }: { id: string; on: boolean; onClick: () => void; price?: boolean }) {
  saved();
  const s = SKIN[id],
    own = save.owns(id),
    worn = save.data.skins[s.piece] === id;
  return (
    <button
      type="button"
      class={`skin${on ? ' on' : ''}${own ? '' : ' locked'}`}
      style={{ '--r': RARITY_COLOR[s.rarity] }}
      aria-pressed={on}
      onClick={onClick}
    >
      <img src={art(id)} alt="" loading="lazy" />
      <strong>{s.name}</strong>
      <span>
        {own ? (
          worn ? (
            'Equipped'
          ) : (
            'Owned'
          )
        ) : price !== false ? (
          <>
            <Icon id="coins" />
            {s.price.toLocaleString()}
          </>
        ) : (
          ''
        )}
      </span>
    </button>
  );
}
function SkinPanel({ id }: { id: string }) {
  saved();
  const s = SKIN[id],
    own = save.owns(id),
    worn = save.data.skins[s.piece] === id && save.data.piece === s.piece;
  return (
    <div class="actions">
      <div class="tag">
        <h2>{s.name}</h2>
        <b style={{ '--r': RARITY_COLOR[s.rarity] }}>
          {s.rarity[0].toUpperCase() + s.rarity.slice(1)} {PIECE[s.piece].name}
        </b>
      </div>
      <p class="quip">{s.tagline}</p>
      <p>
        <strong>{s.shot.name}.</strong> {s.shot.text}
      </p>
      {!own && s.unlock && (
        <p class="or">
          <Icon id="lock" />
          {s.unlock.text}, or buy it.
        </p>
      )}
      <div class="row">
        <Btn kind="ivory" icon="aim" onClick={() => toggleDemo(true)}>
          Watch it shoot
        </Btn>
        {own ? (
          <Btn kind="sun" icon="check" disabled={worn} onClick={() => equip(id)}>
            {worn ? 'Equipped' : 'Equip'}
          </Btn>
        ) : (
          <Btn kind="sun" icon="coins" onClick={() => buy(id)}>{`Buy for ${s.price.toLocaleString()}`}</Btn>
        )}
      </div>
    </div>
  );
}
/** Watching a skin shoot: the panels step aside and a slim bar flips through the piece's skins. */
function Range() {
  saved();
  const { piece, skin } = shown.value,
    s = SKIN[skin],
    worn = save.data.skins[piece] === skin && save.data.piece === piece;
  return (
    <div class="range">
      <div class="picks" role="group" aria-label={`${PIECE[piece].name} skins`}>
        {skinsFor(piece).map((x) => (
          <button
            key={x.id}
            type="button"
            class={x.id === skin ? 'on' : ''}
            style={{ '--r': RARITY_COLOR[x.rarity] }}
            aria-pressed={x.id === skin}
            aria-label={x.name}
            onClick={() => {
              show(piece, x.id);
              click('ui_tab');
            }}
          >
            <img src={art(x.id)} alt="" />
          </button>
        ))}
      </div>
      <div class="what">
        <h2>{s.name}</h2>
        <p>
          <strong>{s.shot.name}.</strong> {s.shot.text}
        </p>
      </div>
      <div class="row">
        <Btn kind="ivory" back icon="pause" onClick={() => toggleDemo(false)}>
          Stop
        </Btn>
        {save.owns(skin) ? (
          <Btn kind="sun" icon="check" disabled={worn} onClick={() => equip(skin)}>
            {worn ? 'Equipped' : 'Equip'}
          </Btn>
        ) : (
          <Btn kind="sun" icon="coins" onClick={() => buy(skin)}>{`Buy for ${s.price.toLocaleString()}`}</Btn>
        )}
      </div>
    </div>
  );
}
function Locker() {
  saved();
  const { piece, skin } = shown.value,
    p = PIECE[piece];
  if (demo.value) return <Range />;
  return (
    <>
      <div class="side wide">
        <PiecePicker value={piece} onPick={(x) => show(x, save.data.skins[x])} />
        <div class="panel scroll">
          <div class="skins">
            {skinsFor(piece).map((s) => (
              <SkinCard
                key={s.id}
                id={s.id}
                on={s.id === skin}
                onClick={() => {
                  show(piece, s.id);
                  click('ui_tab');
                }}
              />
            ))}
          </div>
          <section class="about">
            <h3>
              {p.name}, the {p.role.toLowerCase()}
            </h3>
            <p>{p.blurb}</p>
            <div class="ranks">
              <Rank label="Power" n={p.bars.power} />
              <Rank label="Reach" n={p.bars.reach} />
              <Rank label="Speed" n={p.bars.speed} />
              <Rank label="Health" n={p.bars.health} />
              <Rank label="Challenge" n={p.bars.tricky} />
            </div>
          </section>
          <section>
            <h3>Moves</h3>
            <Moves piece={piece} />
          </section>
          <section>
            <h3>Emote</h3>
            <div class="emotes">
              {EMOTES.map(([id, name]) => (
                <button
                  key={id}
                  type="button"
                  class={save.data.emote === id ? 'on' : ''}
                  aria-pressed={save.data.emote === id}
                  onClick={() => setEmote(id)}
                >
                  {name}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
      <SkinPanel id={skin} />
    </>
  );
}
export function Moves({ piece }: { piece: PieceId }) {
  const p = PIECE[piece],
    d = ui.device.value,
    // on a touch screen the buttons show the same icons, so no key names there
    k = d === 'touch' ? null : KEY_LABEL[d];
  const rows: [IconId, string, string, string | undefined][] = [
    ['aim', p.shot.name, p.shot.text, 'Fire'],
    [`${piece}_q`, p.q.name, p.q.text, k?.q],
    [`${piece}_f`, p.f.name, p.f.text, k?.f],
    [`${piece}_x`, p.x.name, p.x.text, k?.x],
    [piece, p.passive.name, p.passive.text, 'Always'],
  ];
  return (
    <ul class="moves">
      {rows.map(([i, n, t, k]) => (
        <li key={n}>
          <Icon id={i} />
          <div>
            <strong>{n}</strong>
            <span>{t}</span>
          </div>
          {k && <kbd>{k}</kbd>}
        </li>
      ))}
    </ul>
  );
}
function Shop() {
  saved();
  const list = SKINS.filter((s) => s.price > 0).sort(
      (a, b) =>
        Number(save.owns(a.id)) - Number(save.owns(b.id)) ||
        RARITIES.indexOf(b.rarity) - RARITIES.indexOf(a.rarity) ||
        PIECES.indexOf(a.piece) - PIECES.indexOf(b.piece),
    ),
    { skin } = shown.value;
  const cur = SKIN[skin].price > 0 ? skin : list[0].id;
  if (demo.value) return <Range />;
  return (
    <>
      <div class="side wide">
        <div class="panel scroll">
          <h2>Skins that change how you shoot</h2>
          <p>Coins come from captures, quests, chests and royale placements.</p>
          <div class="skins three">
            {list.map((s) => (
              <SkinCard
                key={s.id}
                id={s.id}
                on={s.id === skin}
                onClick={() => {
                  show(s.piece, s.id);
                  click('ui_tab');
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <SkinPanel id={cur} />
    </>
  );
}

// ---------------------------------------------------------------- career and settings
const Progress = ({ n, of, label }: { n: number; of: number; label: string }) => (
  <div class="prog">
    <span>{label}</span>
    <b>
      {n} of {of}
    </b>
    <i>
      <em style={{ width: `${(100 * n) / of}%` }} />
    </i>
  </div>
);
function Career() {
  const { stats, adv } = saved(),
    a = adv ?? newAdventure(),
    h = Math.floor(stats.time / 3600),
    m = Math.floor((stats.time % 3600) / 60);
  return (
    <div class="side">
      <div class="panel scroll">
        <h2>{titleOf(a.elo)}</h2>
        <p>
          Elo {a.elo}, level {levelOf(a.elo)}. {stats.best > a.elo ? `Best ever ${stats.best}.` : 'That is your best so far.'}
        </p>
        <ul class="tiles">
          <Tile icon="trophy" n={stats.wins} label={stats.wins === 1 ? 'royale win' : 'royale wins'} />
          <Tile icon="glider" n={stats.games} label={stats.games === 1 ? 'royale game' : 'royale games'} />
          <Tile icon="swords" n={stats.captures} label="captures" />
          <Tile icon="shrine" n={stats.puzzles} label="puzzles solved" />
          <Tile icon="timer" n={h ? `${h} h ${m} min` : `${m} min`} label="played" />
          <Tile icon="locker" n={`${save.data.owned.length}/${SKINS.length}`} label="skins" />
        </ul>
        <h3>Adventure</h3>
        <Progress label="Main quests" n={Math.min(a.quest, QUESTS.length)} of={QUESTS.length} />
        <Progress label="Bosses captured" n={a.done ? BOSSES.length : a.bosses.length} of={BOSSES.length} />
        <Progress label="Shrines solved" n={a.shrines.length} of={SHRINES.length} />
        <Progress label="Places found" n={a.places.length} of={POIS.length} />
      </div>
    </div>
  );
}
/** Links leave the game, so they open beside it where the browser lets them. */
const beside = window.top === window ? '_blank' : undefined;
const Out = ({ to, children }: { to: string; children: string }) => (
  <a href={to} target={beside} rel="noopener noreferrer">
    {children}
  </a>
);
function Credits() {
  return (
    <details class="credits">
      <summary>Who made what</summary>
      {CREDITS.map((g) => (
        <div key={g.title}>
          <h4>{g.title}</h4>
          <ul>
            {g.list.map((c) => (
              <li key={c.what}>
                <Out to={c.url}>{c.what}</Out> by {c.who}. {c.note && `${c.note} `}
                {LICENCES[c.licence] ? <Out to={LICENCES[c.licence]}>{c.licence}</Out> : c.licence}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </details>
  );
}
/* These live out here because a component made inside another one is torn down on every change,
   and a slider that is replaced while you hold it lets go. */
function Slide({
  k,
  label,
  min,
  max,
  step,
  show: f = (v: number) => `${Math.round(v * 100)}%`,
}: {
  k: 'music' | 'sfx' | 'sensitivity' | 'fov' | 'shake' | 'assist';
  label: string;
  min: number;
  max: number;
  step: number;
  show?: (v: number) => string;
}) {
  const v = saved().settings[k];
  return (
    <label class="slide">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={v}
        onInput={(e) => setting(k, Number((e.target as HTMLInputElement).value))}
      />
      <b>{f(v)}</b>
    </label>
  );
}
function Check({ k, label }: { k: 'invertY' | 'numbers' | 'path' | 'fps'; label: string }) {
  return (
    <label class="check">
      <input
        type="checkbox"
        checked={saved().settings[k]}
        onChange={(e) => {
          setting(k, (e.target as HTMLInputElement).checked);
          click('ui_tab');
        }}
      />
      <i />
      <span>{label}</span>
    </label>
  );
}
export function SettingsForm() {
  void ui.save.value;
  const s = save.data.settings,
    [sure, setSure] = useState(false);
  return (
    <div class="settings">
      <section>
        <h3>Sound</h3>
        <Slide k="music" label="Music" min={0} max={1} step={0.05} />
        <Slide k="sfx" label="Effects" min={0} max={1} step={0.05} />
      </section>
      <section>
        <h3>Picture</h3>
        <div class="choice" role="radiogroup" aria-label="Quality">
          {(['auto', 'low', 'medium', 'high', 'ultra'] as const).map((q) => (
            <button
              key={q}
              type="button"
              role="radio"
              aria-checked={s.quality === q}
              class={s.quality === q ? 'on' : ''}
              onClick={() => {
                setting('quality', q);
                click('ui_tab');
              }}
            >
              {q[0].toUpperCase() + q.slice(1)}
            </button>
          ))}
        </div>
        <Slide k="fov" label="Field of view" min={60} max={95} step={1} show={(v) => `${v}°`} />
        <Slide k="shake" label="Camera shake" min={0} max={1.5} step={0.05} />
        <Check k="fps" label="Show frame rate" />
      </section>
      <section>
        <h3>Aiming</h3>
        <Slide k="sensitivity" label="Look speed" min={0.2} max={3} step={0.05} show={(v) => v.toFixed(2)} />
        <Slide k="assist" label="Aim assist" min={0} max={1.5} step={0.05} />
        <Check k="path" label="Show where my shot will travel" />
        <Check k="numbers" label="Show damage numbers" />
        <Check k="invertY" label="Invert up and down" />
      </section>
      {ui.screen.value === 'lobby' && save.data.adv && (
        <section>
          <h3>Progress</h3>
          {sure ? (
            <div class="row">
              <Btn
                kind="red"
                onClick={() => {
                  resetAdventure();
                  setSure(false);
                }}
              >
                Yes, start over
              </Btn>
              <Btn onClick={() => setSure(false)}>Keep my game</Btn>
            </div>
          ) : (
            <Btn onClick={() => setSure(true)}>Restart the adventure</Btn>
          )}
        </section>
      )}
      <section>
        <h3>Credits</h3>
        <Credits />
      </section>
    </div>
  );
}
