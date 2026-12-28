import { stay } from './control';
import { Hud, Toasts } from './hud';
import { Home, Top } from './menu';
import { Operators } from './operators';
import { Overlays } from './overlays';
import { Loading, Plan } from './plan';
import { Record } from './record';
import { SettingsPage } from './settings';
import { ui } from './state';
import { Touch } from './touch';

function Menus() {
  const t = ui.tab.value,
    p = ui.plan.value;
  return (
    <div class="menus" data-view={p ? 'plan' : t}>
      <Top />
      {p ? <Plan mode={p} /> : t === 'play' ? <Home /> : t === 'operators' ? <Operators /> : t === 'record' ? <Record /> : <SettingsPage />}
    </div>
  );
}
function Field() {
  return (
    <>
      {ui.device.value === 'touch' && <Touch />}
      <Hud />
      <Overlays />
    </>
  );
}
export function App() {
  const s = ui.starting.value,
    e = ui.error.value;
  return (
    <>
      {ui.screen.value === 'game' ? <Field /> : <Menus />}
      <Toasts />
      {s && <Loading onStay={stay} key={`${s.mode}${s.id ?? ''}`} />}
      {e && (
        <section class="sheet failure" role="alertdialog" aria-label="Something went wrong">
          <header>
            <h2>The game has stopped</h2>
            <p>{e}</p>
          </header>
          <button type="button" class="go" data-first onClick={() => location.reload()}>
            <b>Load the page again</b>
          </button>
        </section>
      )}
      <div class={ui.fade.value ? 'fade on' : 'fade'} />
    </>
  );
}
