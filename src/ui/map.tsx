import { useState } from 'preact/hooks';
import type { Game, MarkIcon, Marker } from '../core/game';
import { POIS, squareName } from '../data/world';
import { Btn, Icon } from './bits';
import { adventure, app } from './control';
import { ICONS, type IconId } from './icons';
import { ui } from './state';

/** The map picture covers this many metres. */
const SPAN = 880,
  HALF = SPAN / 2;
const img = new Image();
img.src = './assets/ui/map_small.webp';
const LOOK: Record<MarkIcon, [IconId, string]> = {
  quest: ['quest', '#ffcb2e'],
  side: ['quest', '#6fe08a'],
  camp: ['camp', '#ff7a86'],
  boss: ['boss', '#ff4a5a'],
  shrine: ['shrine', '#58e0c8'],
  shop: ['shop', '#ffb45a'],
  place: ['medal', '#ffffff'],
  ally: ['pawn', '#6fe08a'],
  talk: ['help', '#6fe08a'],
  drop: ['glider', '#ffcb2e'],
};
const paths = new Map<IconId, Path2D>();
const path = (id: IconId) => {
  let p = paths.get(id);
  if (!p) paths.set(id, (p = new Path2D(ICONS[id])));
  return p;
};

export function drawMini(c: HTMLCanvasElement, g: Game) {
  const p = g.mode?.watched ?? g.sim.player,
    x = c.getContext('2d')!;
  if (!p || !x) return;
  const W = c.width,
    view = p.moveMode === 'dive' || p.moveMode === 'glide' || ui.dropping.value ? 340 : 150,
    k = W / view;
  const X = (wx: number) => W / 2 + (wx - p.pos.x) * k,
    Y = (wz: number) => W / 2 + (wz - p.pos.z) * k;
  x.fillStyle = '#045f94';
  x.fillRect(0, 0, W, W);
  if (img.complete && img.naturalWidth) {
    const s = img.naturalWidth / SPAN;
    x.imageSmoothingEnabled = true;
    x.drawImage(img, (p.pos.x - view / 2 + HALF) * s, (p.pos.z - view / 2 + HALF) * s, view * s, view * s, 0, 0, W, W);
  }
  x.strokeStyle = 'rgba(255,255,255,.34)';
  x.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    const a = X(i * 100),
      b = Y(i * 100);
    x.beginPath();
    if (a > 0 && a < W) {
      x.moveTo(a, Math.max(0, Y(-400)));
      x.lineTo(a, Math.min(W, Y(400)));
    }
    if (b > 0 && b < W) {
      x.moveTo(Math.max(0, X(-400)), b);
      x.lineTo(Math.min(W, X(400)), b);
    }
    x.stroke();
  }
  const z = ui.zone.value;
  if (z) {
    if (z.r > 0) {
      x.save();
      x.beginPath();
      x.rect(0, 0, W, W);
      x.moveTo(X(z.x) + z.r * k, Y(z.z));
      x.arc(X(z.x), Y(z.z), z.r * k, 0, Math.PI * 2, true);
      x.fillStyle = 'rgba(110,40,200,.42)';
      x.fill('evenodd');
      x.restore();
      x.strokeStyle = '#c79bff';
      x.lineWidth = 4;
      x.beginPath();
      x.arc(X(z.x), Y(z.z), Math.max(0, z.r * k), 0, 7);
      x.stroke();
    }
    if (z.nr > 0) {
      x.strokeStyle = '#fff';
      x.lineWidth = 4;
      x.beginPath();
      x.arc(X(z.nx), Y(z.nz), z.nr * k, 0, 7);
      x.stroke();
      const d = Math.hypot(p.pos.x - z.nx, p.pos.z - z.nz);
      if (d > z.nr) {
        x.setLineDash([10, 8]);
        x.beginPath();
        x.moveTo(W / 2, W / 2);
        x.lineTo(X(z.nx), Y(z.nz));
        x.stroke();
        x.setLineDash([]);
      }
    }
  }
  const dot = (m: Marker) => {
    const [id, col] = LOOK[m.icon];
    let a = X(m.x),
      b = Y(m.z);
    const out = a < 26 || b < 26 || a > W - 26 || b > W - 26;
    if (out && !m.near) return;
    a = Math.max(24, Math.min(W - 24, a));
    b = Math.max(24, Math.min(W - 24, b));
    const r = m.near ? 21 : 17;
    x.globalAlpha = m.dim ? 0.5 : 1;
    x.fillStyle = 'rgba(28,18,44,.86)';
    x.beginPath();
    x.arc(a, b, r, 0, 7);
    x.fill();
    x.save();
    x.translate(a - r * 0.68, b - r * 0.68);
    x.scale((r * 1.36) / 512, (r * 1.36) / 512);
    x.fillStyle = m.color ?? col;
    x.fill(path(id));
    x.restore();
    x.globalAlpha = 1;
  };
  const l = g.mode?.markers?.() ?? [];
  for (const m of l) if (!m.near) dot(m);
  for (const m of l) if (m.near) dot(m);
  for (const a of g.sim.actors) {
    if (a === p || !a.alive || a.kind === 'npc') continue;
    const foe = p.hostile(a);
    if (foe && !(a.alert && a.dist(p.pos) < 45) && !a.has('mark') && a.lastFire > 2.5) continue;
    if (foe && a.dist(p.pos) > 74) continue;
    const u = X(a.pos.x),
      w = Y(a.pos.z);
    x.fillStyle = foe ? '#ff4a5a' : '#6fe08a';
    x.strokeStyle = 'rgba(20,10,32,.9)';
    x.lineWidth = 3;
    x.beginPath();
    x.arc(u, w, a.kind === 'boss' ? 13 : 9, 0, 7);
    x.fill();
    x.stroke();
  }
  const yaw = p === g.sim.player ? g.rig.yaw : p.yaw;
  x.save();
  x.translate(W / 2, W / 2);
  x.rotate(Math.PI - yaw);
  x.beginPath();
  x.moveTo(0, -19);
  x.lineTo(13, 14);
  x.lineTo(0, 7);
  x.lineTo(-13, 14);
  x.closePath();
  x.fillStyle = '#fff';
  x.strokeStyle = '#241a31';
  x.lineWidth = 5;
  x.lineJoin = 'round';
  x.stroke();
  x.fill();
  x.restore();
}

const Pin = ({ m }: { m: Marker }) => {
  const [id, col] = LOOK[m.icon],
    r = m.near ? 17 : 13;
  return (
    <g transform={`translate(${m.x} ${m.z})`} opacity={m.dim ? 0.5 : 1}>
      <title>{m.label}</title>
      <circle r={r} class="mk" />
      <g transform={`translate(${-r * 0.7} ${-r * 0.7}) scale(${(r * 1.4) / 512})`}>
        <path d={ICONS[id]} fill={m.color ?? col} />
      </g>
    </g>
  );
};
export function BigMap() {
  const g = app.game!,
    p = g.sim.player,
    adv = adventure(),
    [sel, setSel] = useState<string | null>(null),
    [over, setOver] = useState<string>('');
  const marks = g.mode?.markers?.() ?? [],
    z = ui.zone.value;
  const known = (id: string) => !adv || adv.s.places.includes(id);
  const cur = POIS.find((x) => x.id === sel);
  return (
    <div class="overlay-page mapview">
      <div
        class="board"
        onPointerMove={(e) => {
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const n = squareName(((e.clientX - r.left) / r.width) * SPAN - HALF, ((e.clientY - r.top) / r.height) * SPAN - HALF);
          if (n !== over) setOver(n);
        }}
      >
        <img src="./assets/ui/map.webp" alt="Map of the island" draggable={false} />
        <svg viewBox={`${-HALF} ${-HALF} ${SPAN} ${SPAN}`}>
          {Array.from({ length: 64 }, (_, i) => {
            const f = i % 8,
              r = Math.floor(i / 8),
              n = `${'abcdefgh'[f]}${8 - r}`;
            return (
              <rect
                key={i}
                x={-400 + f * 100}
                y={-400 + r * 100}
                width={100}
                height={100}
                class={`sq ${(f + r) % 2 ? 'd' : 'l'}${n === over ? ' over' : ''}`}
              />
            );
          })}
          {[...'abcdefgh'].map((f, i) => (
            <text key={f} x={-350 + i * 100} y={426} class="coord">
              {f}
            </text>
          ))}
          {[8, 7, 6, 5, 4, 3, 2, 1].map((r, i) => (
            <text key={r} x={-422} y={-343 + i * 100} class="coord">
              {r}
            </text>
          ))}
          {z && z.r > 0 && (
            <path
              d={`M${-HALF} ${-HALF}h${SPAN}v${SPAN}h${-SPAN}z M${z.x + z.r} ${z.z}a${z.r} ${z.r} 0 1 0 ${-2 * z.r} 0a${z.r} ${z.r} 0 1 0 ${2 * z.r} 0z`}
              class="stormfill"
              fill-rule="evenodd"
            />
          )}
          {z && z.nr > 0 && <circle cx={z.nx} cy={z.nz} r={z.nr} class="nextring" />}
          {POIS.map((q) => (
            <g
              key={q.id}
              class={`poi${known(q.id) ? '' : ' fog'}${sel === q.id ? ' on' : ''}`}
              role="button"
              tabindex={0}
              aria-label={known(q.id) ? q.name : 'Unexplored place'}
              onClick={() => setSel(q.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') setSel(q.id);
              }}
            >
              <text x={q.x} y={q.z - 20}>
                {known(q.id) ? q.name : 'Unexplored'}
              </text>
            </g>
          ))}
          {marks
            .filter((m) => !m.near)
            .map((m, i) => (
              <Pin key={i} m={m} />
            ))}
          {marks
            .filter((m) => m.near)
            .map((m, i) => (
              <Pin key={`n${i}`} m={m} />
            ))}
          {p && (
            <g transform={`translate(${p.pos.x} ${p.pos.z}) rotate(${180 - (g.rig.yaw * 180) / Math.PI})`}>
              <path d="M0 -19L13 14L0 7L-13 14Z" class="me" />
            </g>
          )}
        </svg>
      </div>
      <aside class="panel">
        <h2>{over ? `Square ${over}` : 'The board'}</h2>
        {cur ? (
          <section>
            <h3>{known(cur.id) ? cur.name : 'Unexplored'}</h3>
            <p>{known(cur.id) ? cur.text : 'Walk there once and the airship will take you back any time.'}</p>
            {adv &&
              known(cur.id) &&
              (adv.canTravel() ? (
                <Btn kind="sun" icon="glider" onClick={() => adv.travel(cur.id)}>
                  Fly there
                </Btn>
              ) : (
                <p class="or">You can’t fly while enemies are after you.</p>
              ))}
          </section>
        ) : (
          <p>
            {adv ? 'Pick a place you have visited to fly there.' : 'Stay inside the white circle. It closes on a new square each time.'}
          </p>
        )}
        <ul class="legend">
          {(adv ? (['quest', 'side', 'talk', 'camp', 'boss', 'shrine', 'shop'] as const) : (['drop'] as const)).map((k) => (
            <li key={k} style={{ color: LOOK[k][1] }}>
              <Icon id={LOOK[k][0]} />
              <span>
                {
                  {
                    quest: 'Main quest',
                    side: 'Favour',
                    talk: 'Someone needs help',
                    camp: 'Ebony camp',
                    boss: 'Boss',
                    shrine: 'Puzzle shrine',
                    shop: 'Pawn Shop',
                    drop: 'Royal supply',
                  }[k]
                }
              </span>
            </li>
          ))}
        </ul>
        <Btn back onClick={() => g.closeOverlay()}>
          Close map
        </Btn>
      </aside>
    </div>
  );
}
