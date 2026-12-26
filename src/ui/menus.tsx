import { useState } from 'preact/hooks';
import { KEY_LABEL } from '../core/input';
import { PERK_MAX, PERKS } from '../data/perks';
import { PIECE } from '../data/pieces';
import { SKIN } from '../data/skins';
import { FAVOURS, QUESTS, SHOP } from '../data/story';
import { RARITY_COLOR } from '../data/types';
import { Btn, Coins, Icon, Key, nth, Tile, time } from './bits';
import { adventure, app, click, demo, leave, play, royale, save } from './control';
import type { IconId } from './icons';
import { Moves, SettingsForm } from './lobby';
import { BigMap } from './map';
import { ui } from './state';

export function Overlays() {
  switch (ui.overlay.value) {
    case 'pause':
      return <Pause />;
    case 'settings':
      return (
        <Sheet title="Settings" back>
          <SettingsForm />
        </Sheet>
      );
    case 'help':
      return <Help />;
    case 'map':
      return <BigMap />;
    case 'quests':
      return <Quests />;
    case 'dialogue':
      return <Dialogue />;
    case 'shrine':
      return <Shrine />;
    case 'dead':
      return <Dead />;
    case 'results':
      return <Results />;
    case 'shop':
      return <PawnShop />;
    default:
      return null;
  }
}
const close = () => app.game?.closeOverlay();
/** What the buttons do in menus, for players with a gamepad. */
export function PadHint() {
  const lobby = ui.screen.value === 'lobby',
    o = ui.overlay.value,
    stop = demo.value;
  if (ui.device.value !== 'pad' || !(lobby || o) || o === 'dialogue') return null;
  return (
    <div class={lobby ? 'padhint' : 'padhint over'}>
      <Key>A</Key> Choose
      {(!lobby || stop) && (
        <>
          <Key>B</Key> {stop ? 'Stop' : o === 'shrine' ? 'Leave' : 'Back'}
        </>
      )}
      {lobby && !stop && (
        <>
          <Key>LB</Key>
          <Key>RB</Key> Pages
        </>
      )}
    </div>
  );
}
function Sheet({ title, children, back, wide }: { title: string; children: preact.ComponentChildren; back?: boolean; wide?: boolean }) {
  return (
    <div class="overlay-page">
      <div class={`panel sheet${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <div class="head">
          <h2>{title}</h2>
          <Btn back onClick={() => (back ? (ui.overlay.value = 'pause') : close())}>
            {back ? 'Back' : 'Close'}
          </Btn>
        </div>
        <div class="scroll">{children}</div>
      </div>
    </div>
  );
}

function Pause() {
  const g = app.game!,
    adv = ui.mode.value === 'adventure',
    [sure, setSure] = useState(false);
  return (
    <div class="overlay-page">
      <div class="panel pause" role="dialog" aria-label="Paused">
        <h2>{adv ? 'Adjourned' : 'Clock stopped'}</h2>
        <p>{adv ? 'Your position is saved.' : `${ui.alive.value} pieces left on the board.`}</p>
        <Btn kind="sun" big back icon="play" onClick={close}>
          Resume
        </Btn>
        {adv && (
          <Btn
            icon="book"
            onClick={() => {
              g.paused = true;
              ui.overlay.value = 'quests';
            }}
          >
            Quests and openings
          </Btn>
        )}
        <Btn
          icon="map"
          onClick={() => {
            ui.overlay.value = 'map';
            g.paused = adv;
          }}
        >
          Map
        </Btn>
        <Btn
          icon="help"
          onClick={() => {
            ui.overlay.value = 'help';
          }}
        >
          Controls and moves
        </Btn>
        <Btn
          icon="settings"
          onClick={() => {
            ui.overlay.value = 'settings';
          }}
        >
          Settings
        </Btn>
        {sure ? (
          <div class="row">
            <Btn kind="red" onClick={() => leave()}>
              Resign
            </Btn>
            <Btn onClick={() => setSure(false)}>Stay</Btn>
          </div>
        ) : (
          <Btn icon="exit" onClick={() => (adv || !g.sim.player?.alive ? leave() : setSure(true))}>
            {adv ? 'Save and leave' : 'Leave the match'}
          </Btn>
        )}
      </div>
    </div>
  );
}
function Help() {
  const k = KEY_LABEL.kbm,
    p = KEY_LABEL.pad;
  const rows: [string, string, string][] = [
    ['Move', 'W A S D', 'Left stick'],
    ['Sprint', k.sprint, p.sprint],
    ['Jump, then glide in the air', k.jump, p.jump],
    ['Roll, or crouch when standing', k.crouch, p.crouch],
    ['Shoot', k.fire, p.fire],
    ['Aim', k.aim, p.aim],
    ['Reload', k.reload, p.reload],
    ['Abilities', `${k.q}, ${k.f}`, `${p.q}, ${p.f}`],
    ['Ultimate', k.x, p.x],
    ['Use, talk, open', k.interact, p.interact],
    ['Build', k.build, p.build],
    ['Choose wall, floor or ramp', '1 to 3', '▲ ▼'],
    ['Change material while building', k.aim, p.aim],
    ['Rotate a ramp', k.reload, p.reload],
    ['Pickaxe', k.pickaxe, p.pickaxe],
    ['Potions', '1 to 3', `${p.i1}, ${p.i2}, hold ▲`],
    ['Bomb', k.i4, 'Hold ▼'],
    ['Emote', k.emote, p.emote],
    ['Map', k.map, p.map],
    ['Quests and openings', k.quests, p.quests],
  ];
  const taps: [IconId, string][] = [
    ['hand', 'Left side of the screen: move. Push all the way to sprint.'],
    ['map', 'Drag anywhere on the right: look around.'],
    ['aim', 'Shoot. Keep holding and drag to turn.'],
    ['jump', 'Jump, and again in the air to glide.'],
    ['roll', 'Roll while moving, crouch when standing.'],
    [`${ui.piece.value}_q`, 'Your two abilities sit left of the trigger.'],
    [`${ui.piece.value}_x`, 'Your ultimate, once it is charged.'],
    ['wall', 'Build. The trigger places, the belt picks the shape.'],
    ['pickaxe', 'Swing at trees, rocks and walls for materials.'],
    ['mini', 'Tap a potion to drink it, a bomb to throw it.'],
  ];
  return (
    <Sheet title="Controls and moves" back wide>
      <div class="cols">
        {ui.device.value === 'touch' ? (
          <table>
            <tbody>
              {taps.map(([i, t]) => (
                <tr key={i}>
                  <td>
                    <Icon id={i} />
                  </td>
                  <td>{t}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Action</th>
                <th>Keyboard</th>
                <th>Gamepad</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([a, b, c]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td>
                    <Key>{b}</Key>
                  </td>
                  <td>{c && <Key>{c}</Key>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div>
          <h3>Your {PIECE[ui.piece.value].name}</h3>
          <Moves piece={ui.piece.value} />
        </div>
      </div>
    </Sheet>
  );
}
function Dialogue() {
  const d = ui.dialogue.value;
  if (!d) return null;
  return (
    <div
      class="talk"
      onClick={() => {
        if (!d.options) d.next();
      }}
    >
      <div class="speech">
        <div class="face">
          <Icon id={d.piece} />
        </div>
        <div>
          <strong>{d.who}</strong>
          <p>{d.text}</p>
          {d.options ? (
            <div class="row">
              {d.options.map((o, i) => (
                <Btn key={o.label} kind={i ? 'ivory' : 'sun'} onClick={o.go}>
                  {o.label}
                </Btn>
              ))}
            </div>
          ) : (
            <span class="next">
              {ui.device.value === 'touch' ? (
                'Tap to continue'
              ) : (
                <>
                  <Key>{ui.device.value === 'pad' ? KEY_LABEL.pad.jump : KEY_LABEL.kbm.interact}</Key>
                  {d.more ? 'Continue' : 'Done'}
                </>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
function Shrine() {
  const s = ui.shrine.value;
  if (!s) return null;
  return (
    <>
      <div class={`shrine ${s.state}`}>
        <strong>{s.state === 'solved' ? 'Checkmate' : s.goal}</strong>
        <span>
          {s.state === 'solved'
            ? 'The shrine remembers you.'
            : s.message !== s.goal
              ? s.message
              : 'Pick a piece, then the square it should go to.'}
        </span>
      </div>
      {s.state !== 'solved' && (
        <div class="shrine-leave">
          <Btn icon="exit" onClick={() => adventure()?.closeShrine()}>
            Leave the board
          </Btn>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- adventure pages
function Quests() {
  void ui.save.value;
  const m = adventure();
  if (!m) return null;
  const s = m.s,
    n = m.points;
  return (
    <Sheet title="Quests and openings" wide>
      <div class="cols">
        <div>
          <h3>The game so far</h3>
          <ol class="log">
            {QUESTS.slice(0, s.quest + 1).map((q, i) => (
              <li key={q.id} class={i < s.quest ? 'done' : ''}>
                <strong>
                  {i < s.quest && <Icon id="check" />}
                  {q.title}
                </strong>
                <span>{q.text}</span>
                {i === s.quest && ui.quest.value && (
                  <ul>
                    {ui.quest.value.steps.map((x) => (
                      <li key={x.text} class={x.done ? 'done' : x.now ? 'now' : ''}>
                        {x.done && <Icon id="check" />}
                        {x.now || x.done ? x.text.replace(/ ?\[[^\]]+\]/g, '') : 'To be revealed'}
                        {x.count && <b> {x.count}</b>}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          {FAVOURS.some((f) => s.favours[f.id]) && (
            <>
              <h3>Favours</h3>
              <ul class="log">
                {FAVOURS.filter((f) => s.favours[f.id]).map((f) => (
                  <li key={f.id} class={s.favours[f.id] === 3 ? 'done' : ''}>
                    <strong>
                      {s.favours[f.id] === 3 && <Icon id="check" />}
                      {f.title}
                    </strong>
                    <span>{s.favours[f.id] === 2 ? 'Return for your reward' : s.favours[f.id] === 1 ? f.steps[0].text : f.text}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <h3>Openings</h3>
          <p>
            {n > 0
              ? `You can learn ${n === 1 ? 'one more' : `${n} more`}. Levels and shrines teach you new ones.`
              : 'Gain a level or solve a shrine to learn another.'}
          </p>
          <div class="perks">
            {PERKS.map((p) => {
              const r = m.perk(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  class={`perk${r ? ' has' : ''}`}
                  style={{ '--c': p.color }}
                  disabled={n <= 0 || r >= PERK_MAX}
                  onClick={() => {
                    m.learn(p.id);
                  }}
                >
                  <Icon id={p.id as IconId} />
                  <div>
                    <strong>{p.name}</strong>
                    <span>{p.per}</span>
                  </div>
                  <i aria-label={`${r} of ${PERK_MAX}`}>
                    {Array.from({ length: PERK_MAX }, (_, i) => (
                      <b key={i} class={i < r ? 'on' : ''} />
                    ))}
                  </i>
                </button>
              );
            })}
          </div>
          {Object.keys(s.perks).length > 0 && <Btn onClick={() => m.forget()}>Forget them all and choose again</Btn>}
        </div>
      </div>
    </Sheet>
  );
}
function PawnShop() {
  void ui.save.value;
  const m = adventure(),
    [msg, setMsg] = useState('');
  if (!m) return null;
  const half = m.step?.do === 'shop';
  return (
    <Sheet title="Madame Patzer’s Pawn Shop">
      <div class="purse">
        <Coins n={save.data.coins} />
        <span>{msg || (half ? 'First purchase is half price, darling.' : 'Everything must go. Mostly to you.')}</span>
      </div>
      <ul class="wares">
        {SHOP.map((x) => {
          const c = m.price(x.id),
            I = (x.item ?? (x.mats ? 'wood' : 'aim')) as IconId;
          return (
            <li key={x.id} style={{ '--r': x.arms ? RARITY_COLOR[x.arms] : '#b9a988' }}>
              <div class="ware">
                <Icon id={I} />
              </div>
              <div>
                <strong>{x.name}</strong>
                <span>{x.text}</span>
              </div>
              <Btn
                kind={save.data.coins >= c ? 'sun' : 'ivory'}
                icon="coins"
                onClick={() => {
                  const e = m.buy(x.id);
                  if (e) {
                    click('denied');
                    setMsg(`${e}.`);
                  } else setMsg(`${x.name}, wrapped and paid for.`);
                }}
              >
                {c.toLocaleString()}
              </Btn>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
function Dead() {
  const d = ui.dead.value,
    m = adventure();
  return (
    <div class="overlay-page dim">
      <div class="fall">
        <h2>Captured</h2>
        <p>{d?.by ? `By ${d.by}.` : ''} Nothing is lost. Pieces go back in the box and come out again.</p>
        <Btn kind="sun" big icon="play" onClick={() => m?.respawn()}>
          Set up again
        </Btn>
        <Btn kind="ghost" onClick={() => leave()}>
          Leave to lobby
        </Btn>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- royale results
function Results() {
  const r = ui.results.value,
    m = royale();
  if (!r) return null;
  const un = r.unlocked ? SKIN[r.unlocked] : null;
  return (
    <div class={`overlay-page dim results${r.win ? ' win' : ''}`}>
      <div class="panel">
        <h2>{r.win ? 'Checkmate Royale' : `${nth(r.place)} of ${r.of}`}</h2>
        <p>
          {r.win
            ? 'Thirty-one pieces went back in the box. You did not.'
            : `Captured by ${r.by}. ${r.place <= 5 ? 'So close to the endgame.' : r.place <= 12 ? 'A respectable middlegame.' : 'That was the opening. There are others.'}`}
        </p>
        <ul class="tiles">
          <Tile icon="swords" n={r.kills} label={r.kills === 1 ? 'capture' : 'captures'} />
          <Tile icon="aim" n={r.damage.toLocaleString()} label="damage" />
          <Tile icon="timer" n={time(r.time)} label="survived" />
          <Tile icon="coins" n={`+${r.coins}`} label="coins" />
        </ul>
        {un && (
          <div class="unlock" style={{ '--r': RARITY_COLOR[un.rarity] }}>
            <img src={`./assets/ui/skins/${un.id}.webp`} alt="" />
            <div>
              <strong>{un.name}</strong>
              <span>New skin, waiting in your locker</span>
            </div>
          </div>
        )}
        <div class="row">
          <Btn kind="sun" big icon="play" onClick={() => play('royale')}>
            Play again
          </Btn>
          {!r.win && ui.alive.value > 1 && <Btn onClick={() => m?.spectate()}>Keep watching</Btn>}
          <Btn onClick={() => leave()}>Lobby</Btn>
        </div>
      </div>
    </div>
  );
}
