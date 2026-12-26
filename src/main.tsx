import '@fontsource/lilita-one/400.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/700.css';
import { render } from 'preact';
import { boot } from './ui/control';
import { Hud, Toasts } from './ui/hud';
import { Lobby } from './ui/lobby';
import { Overlays, PadHint } from './ui/menus';
import { Touch } from './ui/touch';
import { ui } from './ui/state';
import './ui/style.css';

function Loading() {
  const e = ui.error.value;
  return (
    <div class="boot">
      <strong>Chessnite</strong>
      {e ? (
        <p>{e}</p>
      ) : (
        <>
          <div
            class="squares"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ui.progress.value * 100)}
            aria-label="Loading"
          >
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} class={ui.progress.value * 8 > i ? 'on' : ''} />
            ))}
          </div>
          <span>{ui.step.value}</span>
        </>
      )}
    </div>
  );
}
function App() {
  const s = ui.screen.value;
  return (
    <>
      {s === 'loading' ? (
        <Loading />
      ) : s === 'lobby' ? (
        <>
          <Lobby />
          <Toasts />
        </>
      ) : (
        <>
          <Hud />
          {ui.device.value === 'touch' && <Touch />}
          <Overlays />
        </>
      )}
      <PadHint />
      <div class="fade" style={{ opacity: ui.fade.value, pointerEvents: ui.fade.value ? 'auto' : 'none' }}>
        {ui.loadingMode.value && <span>{ui.loadingMode.value === 'royale' ? 'Boarding the balloon' : 'Setting up the pieces'}</span>}
      </div>
    </>
  );
}
const root = document.getElementById('ui')!;
root.replaceChildren();
render(<App />, root);
boot(document.getElementById('view') as HTMLCanvasElement, document.getElementById('game')!);
