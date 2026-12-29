import { useEffect, useState } from 'preact/hooks';
import type { Game } from '../core/game';
import { app, click } from './control';
import { ui } from './state';

/** Where the switch is that lets the browser use the graphics card. */
const SWITCH = /firefox/i.test(navigator.userAgent)
    ? 'In Firefox, open Settings, General, Performance. Turn off “Use recommended performance settings”, turn on “Use hardware acceleration when available”, and start Firefox again.'
    : 'Open the settings of the browser, search for “graphics acceleration”, turn it on, and start the browser again.',
  WINDOWS = /windows/i.test(navigator.userAgent);

/** On the first page, for browsers that leave the graphics card alone. */
export function NoCard() {
  if (!ui.soft.value) return null;
  return (
    <aside class="nocard">
      <h3>This browser is not using your graphics card</h3>
      <p>The processor has to draw everything, so the game will stutter. {SWITCH}</p>
    </aside>
  );
}

/** What would help, as far as the numbers say. */
function advice(g: Game) {
  const { card, ms } = g.pace,
    r = g.renderer;
  if (r.soft) return `This browser is not using your graphics card. ${SWITCH}`;
  if (!card) return 'The numbers appear once a round has begun.';
  if (ms < 19) return 'All is well.';
  if (Math.abs(ms - 33.3) < 1.5 && card < 14 && g.work < 14)
    return 'Something holds this browser at 30 pictures a second, most likely a battery saver. Plug in the charger or turn it off.';
  if (WINDOWS && /intel|radeon(?:\(tm\))? (?:graphics|vega)/.test(r.card))
    return 'This is the small graphics chip in the processor. If the laptop has a second one, Windows can give it to the browser: Settings, System, Display, Graphics, then the browser, then High performance.';
  return 'Automatic quality, the charger plugged in and fewer open tabs all help.';
}

/** What draws the picture and how it keeps up, to read out or to send to somebody. */
export function Performance() {
  const [, turn] = useState(0),
    [copied, setCopied] = useState(false),
    g = app.game;
  useEffect(() => {
    const t = setInterval(() => turn((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  if (!g) return null;
  const { renderer: r, pace: p } = g,
    c = r.gl.domElement,
    rows: [string, string][] = [['Graphics card', r.soft ? 'Not in use' : r.cardName]];
  if (p.card)
    rows.push(
      ['Picture', `${Math.round(c.width * r.scale)} × ${Math.round(c.height * r.scale)}, ${g.qualityId}`],
      ['Pictures a second', String(Math.round(1000 / p.ms))],
      ['Graphics time', `${p.card.toFixed(1)} ms`],
      ['Program time', `${g.work.toFixed(1)} ms`],
    );
  return (
    <div class="option">
      <div>
        <b>Speed</b>
        <p>{advice(g)}</p>
      </div>
      <div class="speed">
        <dl>
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          class="quiet"
          onClick={() => {
            click();
            void navigator.clipboard
              ?.writeText([...rows.map((r) => r.join(': ')), `Browser: ${navigator.userAgent}`].join('\n'))
              .then(() => setCopied(true))
              .catch(() => {});
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
