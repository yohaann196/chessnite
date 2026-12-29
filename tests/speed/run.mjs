/**
 * How long the built game takes for a picture, and what the time goes into.
 *
 *   npm run build
 *   npm run test:speed                              every quality at every place
 *   npm run test:speed -- --quality low,medium      only some
 *   npm run test:speed -- --place harrow --parts    what each part costs; --parts shadow asks only for those
 *   npm run test:speed -- --size 1440x900@2         the window, and how sharp the screen is
 *   npm run test:speed -- --gl metal                metal, d3d11, d3d11-warp, gl, vulkan or swiftshader
 *   npm run test:speed -- --browser webkit          Safari's engine instead of Chrome's; or firefox
 *   npm run test:speed -- --play 15                 what a visitor gets: on automatic, how evenly pictures come for so many seconds
 *   npm run test:speed -- --look                    no times: pictures instead, as text that can be taken from a log
 *   npm run test:speed -- --pack                    pack textures on the graphics card even if there is none
 *
 * Needs Playwright, see tests/e2e/run.mjs. Numbers from a computer without a graphics card only compare parts with each other.
 */
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';

const args = process.argv.slice(2),
  opt = (name, d) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? d : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
  },
  [, W, H, SHARP = '1'] = /^(\d+)x(\d+)(?:@([\d.]+))?$/.exec(opt('size', '1440x900')),
  gl = opt('gl', { darwin: 'metal', win32: 'd3d11' }[process.platform] ?? 'swiftshader'),
  qualities = opt('quality', 'low,medium,high').split(','),
  PLACES = {
    // where one stands and what one looks at
    harrow: [4, 44, 0, 0],
    woods: [-262, -20, -252, -76],
    moor: [-112, -186, -190, -250],
    loch: [214, 98, 326, 76],
  },
  places = opt('place', Object.keys(PLACES).join()).split(','),
  look = opt('look', false),
  play = opt('play', false),
  out = opt('out', '');
if (!existsSync('dist/index.html')) {
  console.error('There is no build to measure yet. Run `npm run build` first.');
  process.exit(2);
}
async function playwright() {
  try {
    return (await import('playwright')).default;
  } catch {
    return createRequire(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), '/'))('playwright');
  }
}

/** Everything below runs in the page. */
async function measure({ quality, places, parts, seconds, look }) {
  const { app, ui } = game,
    g = app.game,
    { renderer: r, world: w, sim } = g,
    c = r.gl.getContext(),
    timer = c.getExtension('EXT_disjoint_timer_query_webgl2'),
    px = new Uint8Array(4),
    pause = (ms) => new Promise((f) => setTimeout(f, ms)),
    /** wait until everything has been drawn */
    sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px),
    middle = (a) => a.sort((x, y) => x - y)[a.length >> 1] ?? 0,
    round = (v) => Math.round(v * 100) / 100;
  /** the shadows of what stands still are kept from one picture to the next, unless this is set */
  let anew = false;
  const draw = () => {
    if (anew) w.sky.shadow.touch(true);
    r.render();
  };
  const began = performance.now();
  if (g.qualityId !== quality) {
    g.auto = false;
    g.forced = true;
    r.scale = 1;
    g.setQuality(quality);
    await g.ready();
  }
  r.scale = 1;
  g.resize();
  /** Draws some pictures; says how long each took: as fast as they can follow each other, or what the graphics card itself says. */
  const burst = async (n) => {
    const t0 = performance.now(),
      asked = [];
    for (let i = 0; i < n; i++) {
      if (!timer) {
        draw();
        continue;
      }
      const q = c.createQuery();
      c.beginQuery(timer.TIME_ELAPSED_EXT, q);
      draw();
      c.endQuery(timer.TIME_ELAPSED_EXT);
      asked.push(q);
    }
    sync();
    const all = (performance.now() - t0) / n,
      card = [];
    for (const q of asked) {
      for (let i = 0; i < 200 && !c.getQueryParameter(q, c.QUERY_RESULT_AVAILABLE); i++) await pause(2);
      if (!c.getParameter(timer.GPU_DISJOINT_EXT)) card.push(c.getQueryParameter(q, c.QUERY_RESULT) / 1e6);
      c.deleteQuery(q);
    }
    return { all, card: card.length ? middle(card) : null };
  };
  // Other programs want the graphics card as well, so the quicker half of many short looks counts.
  const quick = (a) => (a.length ? round(middle(a.sort((x, y) => x - y).slice(0, Math.ceil(a.length / 2)))) : null);
  const time = async (limit = seconds) => {
    draw();
    sync();
    const all = [],
      card = [],
      t0 = performance.now();
    while (all.length < 2 || performance.now() - t0 < limit * 1000) {
      const b = await burst(3);
      all.push(b.all);
      if (b.card !== null) card.push(b.card);
    }
    return { all: quick(all), card: quick(card) };
  };
  /** What a part costs: with and without it in turns, compared in pairs. */
  const versus = async (off, on, limit = seconds) => {
    const saved = [],
      n = timer ? 3 : 2,
      t0 = performance.now(),
      look = async () => {
        draw();
        const b = await burst(n);
        return b.card ?? b.all;
      };
    let before = await look();
    while (saved.length < 2 || performance.now() - t0 < limit * 1000) {
      off();
      const without = await look();
      on();
      const after = await look();
      saved.push((before + after) / 2 - without);
      before = after;
    }
    return round(middle(saved));
  };
  const result = { quality, size: 0, places: {}, change: performance.now() - began };
  for (const [name, [x, z, lx, lz]] of Object.entries(places)) {
    const me = sim.player,
      put = (a, x, z) => {
        a.pos.set(x, w.physics.floor(x, w.valley.field.at(x, z) + 1.5, z, 0.4, 6), z);
        a.vel.set(0, 0, 0);
        a.fallFrom = a.pos.y;
      };
    me.invulnerable = true;
    put(me, x, z);
    sim.actors.filter((a) => a !== me && a.team === me.team).forEach((a, i) => put(a, x + (i ? 2 : -2), z + 1.5));
    g.rig.yaw = me.yaw = Math.atan2(lx - x, lz - z);
    g.rig.pitch = -0.06;
    g.step(1 / 30, 45, false);
    g.step(1 / 60, 3, true);
    sync();
    if (look) {
      // what the page would show, before the browser has cleared it
      draw();
      result.size = [c.drawingBufferWidth, c.drawingBufferHeight].join('x');
      result.places[name] = { picture: r.gl.domElement.toDataURL('image/webp', 0.8), error: c.getError() };
      continue;
    }
    const own = [],
      hand = [];
    for (let i = 0; i < 60; i++) {
      const t = performance.now();
      g.frame(1 / 60, false);
      own.push(performance.now() - t);
    }
    for (let i = 0; i < 12; i++) {
      const t = performance.now();
      draw();
      hand.push(performance.now() - t);
      sync();
    }
    const t = await time();
    result.size = [c.drawingBufferWidth, c.drawingBufferHeight].join('x');
    const at = (result.places[name] = {
      ...t,
      own: round(middle(own)),
      worst: round(own.at(-1)),
      hand: round(middle(hand)),
      calls: r.gl.info.render.calls,
      triangles: Math.round(r.gl.info.render.triangles / 1000),
      people: sim.actors.filter((a) => a.view?.seen).length,
    });
    if (!parts) continue;
    const { scenery } = w,
      had = { ...r.chain.look },
      skins = [],
      things = [];
    sim.root.traverse((o) => o.castShadow && (o.isSkinnedMesh ? skins : things).push(o));
    const see = (...o) => [() => o.forEach((q) => (q.visible = false)), () => o.forEach((q) => (q.visible = true))],
      cast = (...o) => [() => o.forEach((q) => (q.castShadow = false)), () => o.forEach((q) => (q.castShadow = true))],
      cases = {
        'everything there is to see': see(...w.scene.children.filter((o) => o.visible)),
        'all shadow pictures': [() => (r.gl.shadowMap.autoUpdate = false), () => (r.gl.shadowMap.autoUpdate = true)],
        '  shadows of people': cast(...skins, ...things),
        '  drawing the kept shadows anew': [() => (anew = false), () => (anew = true)],
        grass: see(w.grass.group),
        '  its blades': see(w.grass.group.children[0]),
        ground: see(w.terrain.mesh),
        leaves: see(scenery.leaf),
        'buildings, trunks and rocks': see(scenery.solid),
        water: see(w.water.mesh),
        mountains: see(w.range.group),
        sky: see(w.sky.dome),
        people: see(sim.root),
        ...((had.ao || had.soft) && {
          'shade in corners, smoke': [() => (r.chain.look.ao = r.chain.look.soft = false), () => Object.assign(r.chain.look, had)],
        }),
        ...(had.bloom && { glow: [() => (r.chain.look.bloom = false), () => Object.assign(r.chain.look, had)] }),
      };
    at.parts = {};
    for (const scale of [1, 0.1]) {
      r.scale = scale;
      g.resize();
      const o = (at.parts[scale] = { all: await time() });
      for (const [k, [off, on]] of Object.entries(cases)) {
        if (parts !== true && !k.includes(parts)) continue;
        o[k] = await versus(off, on);
        anew = false;
      }
    }
    r.scale = 1;
    g.resize();
  }
  void ui;
  return result;
}

/** In the page as well: writes down what the game does and when, to explain long pictures later. */
async function follow() {
  const g = game.app.game,
    notes = (globalThis.notes = []),
    note = (what, ms = 0) => notes.push({ t: performance.now(), what, ms }),
    /** what `o` does under this name, with its time if it is long enough */
    on = (o, does, name = does, least = 0) => {
      const f = o[does];
      o[does] = function (...a) {
        const t = performance.now(),
          r = f.apply(this, a),
          ms = performance.now() - t;
        if (ms >= least) note(typeof name === 'function' ? name(a) : name, ms);
        return r;
      };
    };
  on(g, 'frame', 'own code', 8);
  on(g.renderer, 'render', 'drawing', 6);
  on(g, 'setQuality', ([q]) => `preset ${q}`);
  on(g, 'ready', 'new shaders and pictures behind a preset');
  on(g, 'resize', () => `resolution ${Math.round(g.renderer.scale * 100)} %`);
  const s = await g.renderer.squeezer();
  if (s) on(s, 'begin', 'packing');
  const c = g.renderer.gl.getContext();
  for (const f of [
    'texSubImage2D',
    'texSubImage3D',
    'bufferData',
    'bufferSubData',
    'linkProgram',
    'getProgramParameter',
    'readPixels',
    'getBufferSubData',
    'clientWaitSync',
    'generateMipmap',
  ])
    on(c, f, f, 2);
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries())
        note(
          `browser: ${e.scripts.map((s) => `${s.invoker}${s.sourceFunctionName ? ` ${s.sourceFunctionName}` : ''} ${Math.round(s.duration)}`).join(', ') || 'no script'}, style ${Math.round(e.startTime + e.duration - (e.styleAndLayoutStart || e.startTime + e.duration))}`,
          e.duration,
        );
    }).observe({ type: 'long-animation-frame' });
  } catch {}
}
/** And here: lets the game run as it does for everybody, and notes when each picture comes. */
async function watch({ seconds, walk }) {
  const g = game.app.game,
    beats = [],
    each = [],
    ends = [],
    from = g.sim.player.pos.clone(),
    t0 = performance.now();
  let last = 0,
    way = 0,
    mark = { s: 0, way: 0 };
  await new Promise((done) => {
    const look = (now) => {
      way += from.distanceTo(g.sim.player.pos);
      from.copy(g.sim.player.pos);
      if (last) {
        beats.push(now - last);
        ends.push(now);
      }
      last = now;
      const s = Math.floor((performance.now() - t0) / 1000);
      each[s] = (each[s] ?? 0) + 1;
      if (walk) {
        // some browsers take the mouse away from a test, and that pauses the game
        if (game.ui.overlay.value === 'pause') g.closeOverlay();
        // along a wide circle, with a look around now and then, and away from walls
        if (s > mark.s) {
          if (way - mark.way < 1) g.rig.yaw += 2.2;
          mark = { s, way };
        }
        g.sim.player.invulnerable = true;
        g.rig.yaw += 0.006 + 0.03 * Math.max(0, Math.sin((now - t0) / 900) - 0.8);
        g.input.press('fwd', true);
      }
      if (s < seconds) requestAnimationFrame(look);
      else done();
    };
    requestAnimationFrame(look);
  });
  g.input.press('fwd', false);
  await new Promise((f) => setTimeout(f, 200));
  // what went on during the longest ones and right before
  const why = beats
    .map((ms, i) => ({ ms, end: ends[i] }))
    .filter((b) => b.ms > 34)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 9)
    .sort((a, b) => a.end - b.end)
    .map(({ ms, end }) => {
      const list = new Map();
      for (const n of notes)
        if (n.t > end - ms - 12 && n.t - n.ms < end + 4) {
          const had = list.get(n.what) ?? [0, 0];
          list.set(n.what, [had[0] + 1, had[1] + n.ms]);
        }
      return `${((end - t0) / 1000).toFixed(1)} s: ${Math.round(ms)} ms: ${[...list].map(([k, [n, t]]) => `${n > 1 ? `${n} × ` : ''}${k}${t >= 1 ? ` ${t.toFixed(0)} ms` : ''}`).join('; ') || 'nothing of ours'}`;
    });
  const over = (ms) => (beats.filter((b) => b > ms).length / beats.length) * 100;
  return {
    rate: (beats.length * 1000) / beats.reduce((n, b) => n + b, 0),
    late: over(25),
    stuck: over(42),
    worst: beats.toSorted((a, b) => b - a).slice(0, 5),
    each: each.slice(0, seconds),
    preset: g.qualityId,
    scale: g.renderer.scale,
    card: g.pace.card,
    work: g.work,
    size: [g.renderer.gl.domElement.width, g.renderer.gl.domElement.height].join('x'),
    way,
    why,
    state: [game.ui.screen.value, game.ui.overlay.value ?? 'playing', g.paused ? 'paused' : ''].join(' '),
  };
}

const pw = await playwright(),
  server = await preview({ logLevel: 'error', preview: { port: 4900 + Math.floor(Math.random() * 90), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  engine = opt('browser', 'chromium'),
  soft = /swiftshader|warp/.test(gl),
  browser =
    engine !== 'chromium'
      ? await pw[engine].launch({ headless: false })
      : await pw.chromium.launch({
          headless: soft && !opt('head', false),
          channel: opt('channel', undefined),
          args: [
            '--use-gl=angle',
            `--use-angle=${gl}`,
            '--ignore-gpu-blocklist',
            '--enable-unsafe-swiftshader',
            // a processor that draws is slower than Chrome thinks a graphics card may be
            ...(soft ? ['--disable-gpu-watchdog'] : []),
          ],
        }),
  page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +SHARP }),
  all = [];
page.setDefaultTimeout(400000);
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('console', (m) => /warn|error/.test(m.type()) && console.log(`${m.type()}: ${m.text().slice(0, 1500)}`));
await page.addInitScript(() => {
  document.addEventListener('webglcontextlost', (e) => console.error(`the graphics card is lost: ${e.statusMessage}`), true);
  // how long nothing could be clicked, and how long nothing moved
  const still = (globalThis.still = { page: 0, picture: 0 }),
    watch = (key, again) => {
      let last = performance.now();
      const look = () => {
        const now = performance.now();
        still[key] = Math.max(still[key], now - last);
        last = now;
        again(look);
      };
      again(look);
    };
  watch('page', (f) => setTimeout(f, 5));
  watch('picture', requestAnimationFrame);
});
await page.addInitScript(
  ([q]) => localStorage.setItem('grid-north.save.v1', JSON.stringify({ settings: { quality: q } })),
  [play ? 'auto' : qualities[0]],
);
const t0 = Date.now(),
  took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
if (opt('pack', false))
  await page.addInitScript(() =>
    Object.defineProperty(globalThis, 'game', {
      configurable: true,
      set(value) {
        let engine = null;
        Object.defineProperty(globalThis, 'game', { value });
        Object.defineProperty(value.app, 'engine', {
          get: () => engine,
          set(e) {
            engine = e;
            if (e) e.Renderer.packs = true;
          },
        });
      },
    }),
  );
// when each step of the loading was over
await page.addInitScript(() => {
  const steps = (globalThis.steps = []);
  let had = '';
  setInterval(() => {
    const u = globalThis.game?.ui;
    if (!u) return;
    const s = u.starting.value,
      now = `${u.step?.value ?? ''} ${Math.round((u.progress?.value ?? 0) * 100)}${s ? `, round ${Math.round(s.k * 20) * 5}` : ''}`;
    if (now !== had) steps.push(`${(performance.now() / 1000).toFixed(1)} ${(had = now)}`);
  }, 50);
});
await page.goto(url);
await page.locator('.home .go').click();
await page.waitForFunction(() => globalThis.game?.app.game?.mode?.id === 'operation');
const loaded = took();
await page.waitForFunction(() => game.ui.screen.value === 'game' && !game.ui.starting.value);
const { page: stuck, picture: frozen } = await page.evaluate(() => still);
console.log((await page.evaluate(() => steps)).join(' | '));
console.log(`the engine was there after ${loaded}, the operation after ${took()}`);
console.log(`meanwhile the page stood still for at most ${Math.round(stuck)} ms, and the picture for ${Math.round(frozen)} ms`);
if (play) {
  const tell = (what, r) =>
    console.log(
      `${what}: ${r.rate.toFixed(1)} pictures a second, ${r.late.toFixed(1)} % later than 25 ms, ${r.stuck.toFixed(1)} % later than 42 ms, the longest ${r.worst.map((b) => Math.round(b)).join(', ')} ms\n` +
        `  ${r.preset}, ${r.size} (${Math.round(r.scale * 100)} %), graphics card ${r.card.toFixed(1)} ms, own code ${r.work.toFixed(1)} ms, ${Math.round(r.way)} metres, ${r.state}; second by second: ${r.each.join(' ')}\n` +
        r.why.map((w) => `    ${w.slice(0, 700)}\n`).join(''),
    );
  console.log(await page.evaluate(() => game.app.game.renderer.card));
  const seconds = play === true ? 15 : Number(play);
  await page.evaluate(follow);
  tell('on the way in', await page.evaluate(watch, { seconds: Math.min(9, seconds), walk: false }));
  for (let i = 0; i < 40 && (await page.evaluate(() => !!game.ui.film.value)); i++) {
    await page.keyboard.down('Space');
    await page.waitForTimeout(250);
    await page.keyboard.up('Space');
    await page.waitForTimeout(250);
  }
  tell('on foot', await page.evaluate(watch, { seconds, walk: true }));
  tell('later', await page.evaluate(watch, { seconds, walk: true }));
  await browser.close();
  await server.close();
  process.exit(0);
}
const about = await page.evaluate(async () => {
  const g = game.app.game,
    c = g.renderer.gl.getContext();
  g.halt();
  // press through the film of the landing
  for (let i = 0; i < 80 && game.ui.film.value; i++) {
    g.input.press('jump', i % 2 === 0);
    g.step(1 / 30, 15, false);
  }
  g.input.press('jump', false);
  g.step(1 / 30, 45, false);
  return {
    card: g.renderer.card,
    browser: navigator.userAgent,
    timer: !!c.getExtension('EXT_disjoint_timer_query_webgl2'),
    film: !!game.ui.film.value,
    packs: await g.renderer.squeezer().then((s) => s && [s.kind, s.sound]),
  };
});
console.log(`${about.card}\n${about.browser}\nthe graphics card ${about.timer ? 'tells its own time' : 'does not tell its own time'}`);
if (about.film) console.log('the film is still running');
console.log(
  about.packs ? `textures are packed as ${about.packs[0]}${about.packs[1] ? '' : ', but some came out wrong'}` : 'textures are not packed',
);
for (const quality of qualities) {
  const r = await page.evaluate(measure, {
    quality,
    places: Object.fromEntries(places.map((p) => [p, PLACES[p]])),
    parts: opt('parts', false),
    seconds: Number(opt('seconds', soft ? 4 : 1.2)),
    look,
  });
  all.push(r);
  if (look) {
    for (const [name, { picture, error }] of Object.entries(r.places)) {
      console.log(`\npicture ${name} ${quality} ${r.size}, ready after ${Math.round(r.change)} ms, error ${error}`);
      for (const line of picture.split(',')[1].match(/.{1,2000}/g)) console.log(`| ${line}`);
    }
    continue;
  }
  console.log(`\n${quality}, ${r.size}`);
  for (const [name, t] of Object.entries(r.places)) {
    const card = t.card === null ? '' : `, graphics card ${t.card} ms`;
    console.log(
      `  ${name.padEnd(9)} ${String(t.all).padStart(7)} ms a picture${card}, own code ${t.own} (at most ${t.worst}) + ${t.hand} ms, ${t.calls} calls, ${t.triangles} k triangles, ${t.people} people`,
    );
    if (!t.parts) continue;
    const [full, tiny] = [t.parts[1], t.parts[0.1]],
      whole = (q) => q.all.card ?? q.all.all,
      ms = (v) => `${v.toFixed(2).padStart(7)} ms`,
      share = (v, q) => `${Math.round((v / whole(q)) * 100)} %`.padStart(5);
    console.log(
      `      ${'what each part costs'.padEnd(38)}   full size       a hundredth of the pixels: ${whole(full)} and ${whole(tiny)} ms`,
    );
    for (const k in full)
      if (k !== 'all') console.log(`      ${k.padEnd(38)}${ms(full[k])} ${share(full[k], full)}    ${ms(tiny[k])} ${share(tiny[k], tiny)}`);
  }
}
if (out) writeFileSync(out, JSON.stringify({ about, all }, null, 1));
await browser.close();
await server.close();
