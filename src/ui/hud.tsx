import { useEffect, useRef } from 'preact/hooks';
import { KEY_LABEL } from '../core/input';
import { ITEM_IDS, ITEMS } from '../combat/items';
import { COST } from '../build/build';
import { PIECE, PROMOTE_AT } from '../data/pieces';
import { SKIN } from '../data/skins';
import { titleOf } from '../data/perks';
import { RARITY_COLOR } from '../data/types';
import { Btn, Icon, Key, Keyed, time } from './bits';
import { app, royale, save } from './control';
import type { IconId } from './icons';
import { drawMini } from './map';
import { ui } from './state';

const keys = () => KEY_LABEL[ui.device.value === 'touch' ? 'kbm' : ui.device.value];
export function Hud() {
  if (ui.overlay.value === 'map' || ui.overlay.value === 'results' || ui.overlay.value === 'shrine' || ui.overlay.value === 'dialogue')
    return <Calls />;
  if (ui.film.value) return <Film />;
  const drop = ui.dropping.value;
  return (
    <div class={`hud ${ui.mode.value} ${ui.device.value}`}>
      <Vignette />
      <div class="tl">
        <Tracker />
        <Feed />
        <Toasts />
      </div>
      <div class="tc">
        <Compass />
        <BossBar />
      </div>
      <div class="tr">
        <Mini />
        <Status />
      </div>
      <Calls />
      {ui.spectate.value ? (
        <div class="watch">
          Watching <b>{ui.spectate.value}</b>
          {ui.device.value === 'touch' ? (
            <div class="row">
              <Btn onClick={() => royale()?.watchNext()}>Next player</Btn>
              <Btn kind="sun" onClick={() => royale()?.backToResults()}>
                Results
              </Btn>
            </div>
          ) : (
            <span>
              <Key>{keys().fire}</Key> next player <Key>{keys().interact}</Key> results
            </span>
          )}
        </div>
      ) : drop ? (
        <div class="drop">{drop}</div>
      ) : (
        !ui.dead.value && (
          <>
            <Prompt />
            <Vitals />
            <Abilities />
            <Hands />
          </>
        )
      )}
      {ui.needClick.value && !ui.overlay.value && <div class="aimhint">Click to take aim</div>}
      {save.data.settings.fps && ui.save.value >= 0 && <div class="fps">{ui.fps.value} fps</div>}
    </div>
  );
}
/** Bars and a name card for scripted shots. */
function Film() {
  const b = ui.boss.value;
  return (
    <>
      <div class="film">
        {b && (
          <div>
            <h2>{b.name}</h2>
            <p>{b.title}</p>
          </div>
        )}
      </div>
      <Calls />
    </>
  );
}
function Vignette() {
  const h = ui.hurt.value,
    low = ui.hp.value / ui.maxHp.value < 0.3 && ui.hp.value > 0;
  return (
    <>
      <div class="hurt" style={{ opacity: Math.max(h * 0.8, low ? 0.35 : 0) }} />
      {ui.inStorm.value && <div class="stormy" />}
    </>
  );
}

// ---------------------------------------------------------------- bottom of the screen
function Vitals() {
  const hp = ui.hp.value,
    mx = ui.maxHp.value,
    sh = ui.shield.value,
    ms = ui.maxShield.value,
    r = ui.rank.value,
    pr = ui.promoted.value;
  return (
    <div class="vitals">
      {r > 0 && (
        <div class="track" aria-label={`Rank ${r} of 8`}>
          {Array.from({ length: PROMOTE_AT + 1 }, (_, i) => (
            <i key={i} class={i + 2 <= r ? 'on' : ''}>
              {i === PROMOTE_AT ? <Icon id="queen" /> : i + 2 === r ? <Icon id="pawn" /> : i + 2}
            </i>
          ))}
        </div>
      )}
      {pr > 0 && (
        <div class="promo">
          <Icon id="queen" />
          Promoted{pr < 999 ? ` for ${pr} s` : ''}
        </div>
      )}
      <div class="face" style={{ '--r': RARITY_COLOR[SKIN[ui.skin.value]?.rarity ?? 'common'] }}>
        <Icon id={ui.piece.value} />
      </div>
      <div class="bars">
        <div class="bar shield">
          <i style={{ width: `${(100 * sh) / ms}%` }} />
          <Icon id="shield" />
          <b>{sh}</b>
        </div>
        <div class={`bar hp${hp / mx < 0.3 ? ' low' : ''}`}>
          <i style={{ width: `${(100 * hp) / mx}%` }} />
          <Icon id="heart" />
          <b>
            {hp}
            <small>{mx}</small>
          </b>
        </div>
      </div>
    </div>
  );
}
const Ability = ({
  id,
  cd,
  max,
  name,
  label,
  charges,
}: {
  id: IconId;
  cd: number;
  max: number;
  name: string;
  label: string;
  charges?: number;
}) => (
  <div class={`ability${cd > 0 ? '' : ' ready'}`} title={name}>
    <Icon id={id} />
    {cd > 0 && (
      <>
        <i style={{ '--k': `${(100 * cd) / max}%` }} />
        <b>{cd >= 1 ? Math.ceil(cd) : cd.toFixed(1)}</b>
      </>
    )}
    {charges !== undefined && <em>{charges}</em>}
    <kbd>{label}</kbd>
  </div>
);
function Abilities() {
  const p = PIECE[ui.piece.value],
    k = keys(),
    x = ui.x.value;
  return (
    <div class="abilities">
      <Ability
        id={`${p.id}_q`}
        cd={ui.qCharges.value > 0 ? 0 : ui.q.value}
        max={p.q.cd}
        name={p.q.name}
        label={k.q}
        charges={(p.q.charges ?? 1) > 1 ? ui.qCharges.value : undefined}
      />
      <Ability id={`${p.id}_f`} cd={ui.f.value} max={p.f.cd} name={p.f.name} label={k.f} />
      <div class={`ability ult${x >= 1 ? ' ready' : ''}`} title={p.x.name}>
        <Icon id={`${p.id}_x`} />
        {x < 1 && (
          <>
            <i style={{ '--k': `${100 - x * 100}%` }} />
            <b>{Math.floor(x * 100)}%</b>
          </>
        )}
        <kbd>{k.x}</kbd>
      </div>
    </div>
  );
}
function Hands() {
  const inv = ui.inv.value,
    tool = ui.tool.value,
    k = keys(),
    u = ui.using.value;
  if (!inv) return null;
  const build = tool === 'build',
    name = ui.device.value === 'pad' ? ['▲', '', '▼'] : ['1', '2', '3'];
  return (
    <div class={`hands${build ? ' build' : ''}`}>
      {u && (
        <div class="using">
          <i style={{ width: `${u.k * 100}%` }} />
          <span>{ITEMS[u.id].name}</span>
        </div>
      )}
      <div class="mats">
        {(['wood', 'stone', 'marble'] as const).map((m) => (
          <span key={m} class={build && ui.mat.value === m ? 'on' : inv[m] < COST ? 'none' : ''}>
            <Icon id={m} />
            {inv[m]}
          </span>
        ))}
      </div>
      {build ? (
        <div class="slots">
          {(['wall', 'floor', 'ramp'] as const).map((b, i) => (
            <div key={b} class={`slot${ui.kind.value === b ? ' on' : ''}`}>
              <Icon id={b} />
              {name[i] && <kbd>{name[i]}</kbd>}
            </div>
          ))}
        </div>
      ) : (
        <div class="slots">
          {ITEM_IDS.map((id, i) => (
            <div key={id} class={`slot${inv[id] ? '' : ' none'}`} title={ITEMS[id].name} style={{ '--c': ITEMS[id].color }}>
              <Icon id={id} />
              <b>{inv[id] || ''}</b>
              <kbd>{k[`i${i + 1}` as 'i1']}</kbd>
            </div>
          ))}
        </div>
      )}
      <div class="gun" style={{ '--r': RARITY_COLOR[ui.rarity.value] }}>
        {tool === 'pickaxe' ? (
          <>
            <Icon id="pickaxe" />
            <b>Pickaxe</b>
          </>
        ) : build ? (
          <>
            <Icon id="hammer" />
            <b>
              {COST}
              <small>per piece</small>
            </b>
          </>
        ) : ui.reload.value > 0 ? (
          <>
            <Icon id="reload" class="turn" />
            <b>Reloading</b>
          </>
        ) : (
          <>
            <Icon id="aim" />
            <b>
              {ui.mag.value}
              <small>{ui.magMax.value}</small>
            </b>
          </>
        )}
      </div>
    </div>
  );
}
function Prompt() {
  const p = ui.prompt.value,
    k = keys(),
    t = ui.device.value === 'touch';
  const h = ui.hint.value;
  return (
    <>
      {p && (
        <div class="prompt">
          {!t && <Key>{k.interact}</Key>}
          <span>{p.label}</span>
          {p.k > 0 && <i style={{ width: `${Math.min(1, p.k) * 100}%` }} />}
        </div>
      )}
      {h && (
        <div class="hint">
          <Keyed text={h} />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- top of the screen
function Tracker() {
  const q = ui.quest.value,
    side = ui.side.value;
  if (ui.mode.value === 'royale' || (!q && !side.length)) return null;
  return (
    <div class="tracker">
      {q && (
        <>
          <h3>{q.title}</h3>
          <ul>
            {q.steps
              .filter((s) => s.now)
              .map((s) => (
                <li key={s.text}>
                  <Keyed text={s.text} />
                  {s.count && <b>{s.count}</b>}
                </li>
              ))}
          </ul>
        </>
      )}
      {side.map((s) => (
        <div class="fav" key={s.title}>
          <strong>{s.title}</strong>
          <span>{s.text}</span>
        </div>
      ))}
    </div>
  );
}
function Feed() {
  return (
    <ul class="feed">
      {ui.feed.value.map((f) => (
        <li key={f.id} class={f.you ? 'you' : ''}>
          {f.a && <b>{f.a}</b>}
          {f.piece ? <Icon id={f.piece} label={f.how} /> : null}
          <b>{f.b}</b>
          {!f.a && <span>{f.how}</span>}
        </li>
      ))}
    </ul>
  );
}
function Status() {
  if (ui.mode.value === 'royale') {
    const s = ui.storm.value;
    return (
      <div class="status">
        {s && (
          <span class={s.danger ? 'danger' : ''}>
            <Icon id="storm" />
            <b>{time(s.t)}</b>
            <small>{s.text}</small>
          </span>
        )}
        <span>
          <Icon id="pawn" />
          <b>{ui.alive.value}</b>
          <small>left</small>
        </span>
        <span>
          <Icon id="swords" />
          <b>{ui.kills.value}</b>
          <small>captures</small>
        </span>
      </div>
    );
  }
  void ui.save.value;
  const s = ui.storm.value,
    e = ui.elo.value;
  return (
    <div class="status adv">
      {s && (
        <span class={s.danger ? 'danger' : ''}>
          <Icon id="timer" />
          <b>{time(s.t)}</b>
          <small>{s.text}</small>
        </span>
      )}
      <span class="lvl">
        <b>Level {ui.level.value}</b>
        <small>{titleOf(e)}</small>
        <i>
          <em style={{ width: `${e % 100}%` }} />
        </i>
      </span>
      <span>
        <Icon id="coins" />
        <b>{save.data.coins.toLocaleString()}</b>
      </span>
      {ui.points.value > 0 && (
        <span class="pt">
          <Key>{keys().quests}</Key>
          {ui.points.value === 1 ? 'Learn an opening' : `${ui.points.value} openings to learn`}
        </span>
      )}
    </div>
  );
}
function Compass() {
  const h = (((((-ui.heading.value + Math.PI) * 180) / Math.PI) % 360) + 360) % 360;
  const N: [number, string][] = [
    [0, 'N'],
    [45, 'NE'],
    [90, 'E'],
    [135, 'SE'],
    [180, 'S'],
    [225, 'SW'],
    [270, 'W'],
    [315, 'NW'],
  ];
  return (
    <div class="compass" aria-hidden="true">
      {Array.from({ length: 24 }, (_, i) => i * 15).map((d) => {
        let k = d - h;
        k = ((k + 540) % 360) - 180;
        if (Math.abs(k) > 62) return null;
        const n = N.find((x) => x[0] === d);
        return (
          <i
            key={d}
            class={n ? (n[1].length === 1 ? 'big' : 'mid') : ''}
            style={{ left: `${50 + k * 0.8}%`, opacity: 1 - Math.abs(k) / 66 }}
          >
            {n ? n[1] : ''}
          </i>
        );
      })}
    </div>
  );
}
function BossBar() {
  const b = ui.boss.value;
  if (!b) return null;
  return (
    <div class="bossbar">
      <strong>{b.name}</strong>
      <small>{b.title}</small>
      <div>
        <i style={{ width: `${b.k * 100}%` }} />
        <em style={{ left: '66%' }} />
        <em style={{ left: '33%' }} />
      </div>
      {b.open ? <span class="open">Winded. Hit now!</span> : b.attack && <span>{b.attack}</span>}
    </div>
  );
}
function Mini() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      if (ref.current && app.game) drawMini(ref.current, app.game);
    };
    draw();
    const t = setInterval(draw, 66);
    return () => clearInterval(t);
  }, []);
  return (
    <div class="mini">
      <canvas ref={ref} width={400} height={400} />
      <b class={ui.light.value ? 'light' : 'dark'}>{ui.square.value}</b>
      {ui.place.value && <span>{ui.place.value}</span>}
    </div>
  );
}
/** Banners and shouted lines, shown over almost everything. */
export function Calls() {
  const b = ui.banner.value,
    l = ui.bark.value;
  return (
    <>
      {b && !ui.dead.value && !(ui.film.value && ui.boss.value) && ui.overlay.value !== 'dialogue' && ui.overlay.value !== 'results' && (
        <div class="banner" key={b.id} style={{ '--c': b.color ?? '#fff' }} role="status">
          <strong>{b.title}</strong>
          {b.sub && <span>{b.sub}</span>}
        </div>
      )}
      {l && !ui.dead.value && (
        <div class="bark" key={`b${l.id}`}>
          <b>{l.who}</b>
          {l.text}
        </div>
      )}
    </>
  );
}
export function Toasts() {
  return (
    <ul class="toasts" role="status">
      {ui.toasts.value.map((t) => (
        <li key={t.id} style={{ '--c': t.color }}>
          <strong>{t.text}</strong>
          {t.sub && <span>{t.sub}</span>}
        </li>
      ))}
    </ul>
  );
}
