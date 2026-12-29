import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { keyLabel, type Action, type Device } from '../core/input';
import type { Settings } from '../core/save';
import { CREDITS, LICENCES } from '../data/credits';
import { GRADES_OF } from '../data/operations';
import { EMOTES } from '../data/signals';
import { Choice, Key, saved, Scroll, Slide } from './bits';
import { Performance } from './card';
import { app, click, forget, full, setting, sign } from './control';
import { ui } from './state';

function Item({ name, text, children }: { name: string; text?: string; children: ComponentChildren }) {
  return (
    <div class="option">
      <div>
        <b>{name}</b>
        {text && <p>{text}</p>}
      </div>
      {children}
    </div>
  );
}
function Switch({
  k,
  name,
  text,
}: {
  k: { [P in keyof Settings]-?: Settings[P] extends boolean ? P : never }[keyof Settings];
  name: string;
  text?: string;
}) {
  return (
    <Item name={name} text={text}>
      <Choice
        label={name}
        value={saved().settings[k] ? 1 : 0}
        options={[
          [0, 'Off'],
          [1, 'On'],
        ]}
        onPick={(v) => setting(k, v === 1)}
      />
    </Item>
  );
}
const percent = (v: number) => (v ? `${Math.round(v * 100)}%` : 'Off');

function Picture() {
  const s = saved().settings,
    now = app.game?.qualityId;
  return (
    <>
      <Item
        name="Quality"
        text={
          s.quality === 'auto' && now
            ? `Automatic keeps the picture smooth. This computer gets ${now} right now.`
            : 'Automatic keeps the picture smooth.'
        }
      >
        <Choice
          label="Quality"
          value={s.quality}
          options={[
            ['auto', 'Automatic'],
            ['low', 'Low'],
            ['medium', 'Medium'],
            ['high', 'High'],
            ['ultra', 'Ultra'],
          ]}
          onPick={(v) => setting('quality', v)}
        />
      </Item>
      {document.fullscreenEnabled && (
        <Item name="Full screen" text="Comes on when you play.">
          <Choice
            label="Full screen"
            value={full() ? 1 : 0}
            options={[
              [0, 'Off'],
              [1, 'On'],
            ]}
            onPick={(v) => setting('full', v === 1)}
          />
        </Item>
      )}
      <Item name="Field of view">
        <Slide label="Field of view" value={s.fov} min={60} max={95} step={1} text={(v) => `${v}°`} onChange={(v) => setting('fov', v)} />
      </Item>
      <Item name="Camera shake">
        <Slide label="Camera shake" value={s.shake} text={percent} onChange={(v) => setting('shake', v)} />
      </Item>
      <Switch k="fps" name="Frame counter" />
      <Performance />
    </>
  );
}
function Sound() {
  const s = saved().settings;
  return (
    <>
      <Item name="Music">
        <Slide label="Music" value={s.music} text={percent} onChange={(v) => setting('music', v)} />
      </Item>
      <Item name="Effects and voices">
        <Slide label="Effects and voices" value={s.sfx} text={percent} onChange={(v) => setting('sfx', v)} />
      </Item>
      <Switch k="subtitles" name="Radio in writing" text="What comes over the radio appears at the bottom of the picture." />
    </>
  );
}
function Controls() {
  const s = saved().settings;
  return (
    <>
      <Item name="Looking around" text="How far the camera turns when you move the mouse, the stick or a finger.">
        <Slide
          label="Looking around"
          value={s.sensitivity}
          min={0.2}
          max={3}
          step={0.05}
          text={(v) => v.toFixed(2)}
          onChange={(v) => setting('sensitivity', v)}
        />
      </Item>
      <Switch k="invertY" name="Up is down" text="Pushing forwards looks down." />
      <Item name="Help with aiming" text="For gamepads and touch screens. The sight slows down on a target.">
        <Slide label="Help with aiming" value={s.assist} text={percent} onChange={(v) => setting('assist', v)} />
      </Item>
    </>
  );
}
function Rules() {
  const d = saved(),
    s = d.settings;
  return (
    <>
      <Item name="Difficulty" text={GRADES_OF[s.level].text}>
        <Choice
          label="Difficulty"
          value={s.level}
          options={GRADES_OF.map((g, i) => [i as 0 | 1 | 2, g.name] as const)}
          onPick={(v) => setting('level', v)}
        />
      </Item>
      <Switch k="numbers" name="Damage numbers" text="Every hit shows what it did." />
      <Item name="Hand signal" text="What T shows the others.">
        <Choice label="Hand signal" value={d.emote} options={EMOTES} onPick={sign} />
      </Item>
    </>
  );
}
const GROUPS: [string, [Action[], string][]][] = [
  [
    'On foot',
    [
      [['fwd', 'left', 'back', 'right'], 'Move'],
      [['sprint'], 'Sprint'],
      [['jump'], 'Jump, climb over low walls'],
      [['crouch'], 'Crouch. While sprinting: slide'],
      [['roll'], 'Roll'],
      [['interact'], 'Open, take, talk, help up'],
    ],
  ],
  [
    'Fighting',
    [
      [['fire'], 'Fire'],
      [['aim'], 'Aim'],
      [['reload'], 'Reload'],
      [['w1', 'w2'], 'First and second weapon'],
      [['swap'], 'Change weapon'],
      [['melee'], 'Knife'],
      [['q'], 'Quick equipment'],
      [['f'], 'Field equipment'],
      [['x'], 'Support, once it is earned'],
    ],
  ],
  [
    'Equipment',
    [
      [['armour'], 'Put in an armour plate'],
      [['medkit'], 'First-aid kit'],
      [['frag'], 'Grenade'],
      [['build'], 'Sandbags and steel plates'],
      [['spade'], 'Spade'],
      [['emote'], 'Hand signal'],
      [['map'], 'Map and objectives'],
      [['help'], 'These keys'],
      [['pause'], 'Pause'],
    ],
  ],
];
/** Which key does what. */
export function Keys({ device }: { device?: Device }) {
  const d = device ?? ui.device.value;
  if (d === 'touch')
    return (
      <div class="keys">
        <section>
          <p>Left thumb: move. Push the stick all the way to sprint.</p>
          <p>Right thumb: look around, anywhere on the right half. Keep the finger on the trigger to turn while firing.</p>
          <p>Tap the pictures of the weapons to change them, and the map to open it.</p>
        </section>
      </div>
    );
  return (
    <div class="keys">
      {GROUPS.map(([name, rows]) => (
        <section key={name}>
          <h3>{name}</h3>
          <dl>
            {rows.map(([a, what]) => {
              const k = [...new Set(a.map((q) => keyLabel(d, q)).filter(Boolean))];
              return k.length ? (
                <div key={what}>
                  <dt>{what}</dt>
                  <dd>
                    {k.map((q) => (
                      <Key key={q} k={q} />
                    ))}
                  </dd>
                </div>
              ) : null;
            })}
          </dl>
        </section>
      ))}
    </div>
  );
}
function KeysPage() {
  const [d, setD] = useState<Device>(ui.device.value === 'touch' ? 'kbm' : ui.device.value);
  return (
    <>
      <Choice
        label="Device"
        value={d}
        options={[
          ['kbm', 'Keyboard and mouse'],
          ['pad', 'Gamepad'],
          ['touch', 'Touch screen'],
        ]}
        onPick={setD}
      />
      <Keys device={d} />
    </>
  );
}
function Credits() {
  return (
    <div class="credits">
      {CREDITS.map((g) => (
        <section key={g.title}>
          <h3>{g.title}</h3>
          <ul>
            {g.list.map((c) => (
              <li key={c.what + c.who}>
                <a href={c.url} target="_blank" rel="noreferrer noopener">
                  {c.what}
                </a>
                <span>{c.who}</span>
                {LICENCES[c.licence] ? (
                  <a href={LICENCES[c.licence]} target="_blank" rel="noreferrer noopener">
                    {c.licence}
                  </a>
                ) : (
                  <span>{c.licence}</span>
                )}
                {c.note && <p>{c.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
function Progress() {
  const [sure, setSure] = useState(false);
  return (
    <Item
      name="Start from nothing"
      text="Erases cash, training, outfits, the campaign and all records on this device. There is no way back."
    >
      {sure ? (
        <span class="two">
          <button
            type="button"
            class="quiet bad"
            onClick={() => {
              setSure(false);
              forget();
            }}
          >
            Erase everything
          </button>
          <button type="button" class="quiet" onClick={() => setSure(false)}>
            Keep it
          </button>
        </span>
      ) : (
        <button
          type="button"
          class="quiet"
          onClick={() => {
            click('ui_ok', 0.4);
            setSure(true);
          }}
        >
          Erase
        </button>
      )}
    </Item>
  );
}
type Page = 'picture' | 'sound' | 'controls' | 'rules' | 'keys' | 'credits' | 'progress';
const PAGES: [Page, string, () => ComponentChildren][] = [
  ['picture', 'Picture', Picture],
  ['sound', 'Sound', Sound],
  ['controls', 'Controls', Controls],
  ['rules', 'Game', Rules],
  ['keys', 'Keys', KeysPage],
  ['credits', 'Credits', Credits],
  ['progress', 'Progress', Progress],
];
let last: Page = 'picture';
/** In a round there is no erasing and no credits. */
export function SettingsList({ playing }: { playing?: boolean }) {
  const list = playing ? PAGES.filter(([id]) => id !== 'credits' && id !== 'progress') : PAGES,
    [id, setId] = useState<Page>(() => (list.some(([p]) => p === last) ? last : 'picture')),
    Now = list.find(([p]) => p === id)![2];
  last = id;
  return (
    <div class="settings">
      <nav aria-label="Settings">
        {list.map(([p, name]) => (
          <button
            key={p}
            type="button"
            class={`row ${p === id ? 'on' : ''}`}
            aria-current={p === id ? 'page' : undefined}
            data-first={p === id || undefined}
            onClick={() => {
              click('ui_tab', 0.3);
              setId(p);
            }}
          >
            <b>{name}</b>
          </button>
        ))}
      </nav>
      <Scroll class="options" key={id}>
        <Now />
      </Scroll>
    </div>
  );
}
export const SettingsPage = () => (
  <main class="page">
    <SettingsList />
  </main>
);
