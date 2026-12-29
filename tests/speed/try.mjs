// Temporary: which ways of timing a picture can be trusted where the browser does not say how long the graphics card was busy.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';
const engine = process.argv[2] ?? 'webkit',
  size = (process.argv[3] ?? '1440x900').split('x').map(Number),
  combos = (process.argv[4] ?? 'low:.5,low:1,medium:.7,medium:1,high:1').split(',').map((c) => [c.split(':')[0], Number(c.split(':')[1])]);
let pw;
try {
  pw = (await import('playwright')).default;
} catch {
  pw = createRequire(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), '/'))('playwright');
}
const server = await preview({ logLevel: 'error', preview: { port: 4900 + Math.floor(Math.random() * 90), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  soft = process.platform === 'linux',
  browser = await pw[engine].launch({ headless: soft, args: soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [] }),
  page = await browser.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: soft ? 1 : 2 });
page.setDefaultTimeout(200000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.addInitScript(() => localStorage.setItem('grid-north.save.v1', JSON.stringify({ settings: { quality: 'low' } })));
await page.goto(url);
await page.locator('.home .go').click();
await page.waitForFunction(() => game.ui.screen.value === 'game' && !game.ui.starting.value);
console.log(engine, await page.evaluate(() => [game.app.game.renderer.card, navigator.userAgent, !!game.app.game.renderer.gl.getContext().getExtension('EXT_disjoint_timer_query_webgl2')].join(' | ')));
await page.evaluate(() => {
  const g = game.app.game;
  g.halt();
  for (let i = 0; i < 80 && game.ui.film.value; i++) {
    g.input.press('jump', i % 2 === 0);
    g.step(1 / 30, 15, false);
  }
  g.input.press('jump', false);
  g.step(1 / 30, 45, false);
});
for (const [q, s] of combos)
  console.log(
    await page.evaluate(
      async ([q, s, soft]) => {
        const g = game.app.game,
          r = g.renderer,
          w = g.world,
          c = r.gl.getContext(),
          px = new Uint8Array(4),
          raf = () => new Promise(requestAnimationFrame),
          pipe = new MessageChannel(),
          turns = [];
        pipe.port1.onmessage = () => turns.shift()?.();
        const breathe = () => new Promise((f) => (turns.push(f), pipe.port2.postMessage(0))),
          sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px),
          show = (a) => (a.length ? ((a = a.toSorted((x, y) => x - y)), `${a[0].toFixed(1)}/${a[a.length >> 1].toFixed(1)}/${a.at(-1).toFixed(1)}`) : '-');
        g.auto = false;
        g.forced = true;
        r.scale = 1;
        g.setQuality(q);
        await g.ready();
        r.scale = s;
        g.resize();
        const me = g.sim.player,
          [x, z, lx, lz] = [4, 44, 0, 0];
        me.invulnerable = true;
        me.pos.set(x, w.physics.floor(x, w.valley.field.at(x, z) + 1.5, z, 0.4, 6), z);
        me.vel.set(0, 0, 0);
        me.fallFrom = me.pos.y;
        g.rig.yaw = me.yaw = Math.atan2(lx - x, lz - z);
        g.step(1 / 30, 30, false);
        const fence = async (t0) => {
          const f = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
          c.flush();
          while (c.clientWaitSync(f, 0, 0) === c.TIMEOUT_EXPIRED) await breathe();
          c.deleteSync(f);
          return performance.now() - t0;
        };
        const play = async (skip, look) => {
          const beats = [],
            looks = [],
            late = [];
          let last = 0;
          for (let i = 0, n = 0; i < (soft ? 12 : 130) * (skip ? 2 : 1); i++) {
            const now = await raf();
            if (skip && i % 2) continue;
            if (last) beats.push(now - last);
            last = now;
            n++;
            const t = performance.now();
            g.frame(1 / 60, false);
            const t0 = performance.now();
            r.render();
            if (look && n % 9 === 0) {
              if (look === 'fence') void fence(t0).then((v) => looks.push(v));
              else if (look === 'block') {
                sync();
                looks.push(performance.now() - t0);
              } else {
                sync();
                const t1 = performance.now();
                r.render();
                sync();
                looks.push(performance.now() - t1);
              }
            } else late.push(performance.now() - t);
          }
          const mean = beats.reduce((a, b) => a + b, 0) / beats.length;
          return `beat ${mean.toFixed(1)} (${Math.round((beats.filter((b) => b > mean * 1.4).length / beats.length) * 100)} % long), own ${show(late)}${look ? `, ${look} ${show(looks)}` : ''}`;
        };
        const out = [];
        for (const [name, skip, look] of [
          ['60: alone ', false, null],
          ['60: fences', false, 'fence'],
          ['60: block ', false, 'block'],
          ['60: twice ', false, 'twice'],
          ['30: fences', true, 'fence'],
          ['30: block ', true, 'block'],
        ])
          out.push(`    ${name}  ${await play(skip, look)}`);
        // several in a row
        const row = async (n) => {
          const t = performance.now();
          for (let i = 0; i < n; i++) {
            g.frame(1 / 60, false);
            r.render();
          }
          await fence(t);
          return performance.now() - t;
        };
        const one = [],
          five = [];
        await row(2);
        for (let i = 0; i < 4; i++) {
          one.push(await row(1));
          five.push(await row(5));
        }
        const lo = (a) => Math.min(...a);
        out.push(`    in a row    one ${show(one)}, five ${show(five)}: one more costs ${((lo(five) - lo(one)) / 4).toFixed(1)}`);
        sync();
        const t = performance.now();
        for (let i = 0; i < 6; i++) {
          r.render();
          sync();
        }
        out.push(`    one by one  ${((performance.now() - t) / 6).toFixed(1)}`);
        return `${q} at ${s}\n${out.join('\n')}`;
      },
      [q, s, soft],
    ),
  );
await browser.close();
await server.close();
