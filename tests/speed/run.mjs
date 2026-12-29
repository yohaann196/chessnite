/**
 * How long the built game takes for a picture, and what the time goes into.
 *
 *   npm run build
 *   npm run test:speed                              every quality at every place
 *   npm run test:speed -- --quality low,medium      only some
 *   npm run test:speed -- --place harrow --parts    what each part costs; --parts shadow asks only for those
 *   npm run test:speed -- --size 1440x900@2         the window, and how sharp the screen is
 *   npm run test:speed -- --gl metal                metal, d3d11, d3d11-warp, gl, vulkan or swiftshader
 *   npm run test:speed -- --browser webkit          Safari's engine instead of Chrome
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
async function measure({ quality, places, parts, seconds }) {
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
  let anew = false,
    tries = false;
  const draw = () => {
    if (anew) w.sky.shadow.touch(true);
    r.render();
  };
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
  const result = { quality, size: 0, places: {} };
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
    if (parts === true && tries) parts = 'try';
    const { scenery } = w,
      { look } = r.chain,
      had = { ...look },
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
          'shade in corners, smoke': [() => (look.ao = look.soft = false), () => Object.assign(look, had)],
        }),
        ...(had.bloom && { glow: [() => (look.bloom = false), () => Object.assign(look, had)] }),
      };
    // for one measurement: what the ground's cost is made of
    if (parts === 'try') {
      const mesh = w.terrain.mesh,
        m = mesh.material,
        U = r.gl.properties.get(m).uniforms,
        ext = c.getExtension('EXT_texture_filter_anisotropic'),
        slant = (n, ...names) => () => {
          for (const u of names) {
            const t = r.gl.properties.get(U[u].value).__webglTexture,
              kind = U[u].value.isDataArrayTexture ? c.TEXTURE_2D_ARRAY : c.TEXTURE_2D;
            c.activeTexture(c.TEXTURE0);
            c.bindTexture(kind, t);
            c.texParameterf(kind, ext.TEXTURE_MAX_ANISOTROPY_EXT, n);
          }
          r.gl.resetState();
        },
        all = ['uSurfC', 'uSurfN'],
        maps = ['uNA', 'uWA', 'uWB', 'uT0', 'uT1', 'uT2'],
        variant = (k, edit) => {
          const v = m.clone();
          v.defines = { ...m.defines };
          v.onBeforeCompile = (s, gl) => {
            m.onBeforeCompile(s, gl);
            const f = s.fragmentShader;
            s.fragmentShader = edit(f);
            if (s.fragmentShader === f) console.log('nothing changed', k);
          };
          v.customProgramCacheKey = () => 'terrain' + k;
          return [() => (mesh.material = v), () => (mesh.material = m)];
        };
      for (const k of Object.keys(cases)) delete cases[k];
      Object.assign(cases, {
        'try ground': see(mesh),
        'try slant 4': [slant(4, ...all), slant(8, ...all)],
        'try slant 2': [slant(2, ...all), slant(8, ...all)],
        'try slant 1': [slant(1, ...all), slant(8, ...all)],
        'try maps slant 1': [slant(1, ...maps), slant(4, ...maps)],
        'try no shadow of the sun': variant('a', (f) => f.replace('#define FAR_SUN_AT vWPos', '')),
        'try no light from the sky': variant('b', (f) => f.replace('#include <lights_fragment_maps>', '')),
        'try one ground only': variant('c', (f) => f.replaceAll('n < 3', 'n < 1').replaceAll('n < 2 ||', 'n < 1 ||')),
        'try two grounds only': variant('d', (f) => f.replaceAll('n < 3', 'n < 2')),
        'try no bends': variant('e', (f) => f.replace('uEase > .5 ? 0. : smoothstep(95., 40., camD)', '0.')),
        'try one colour': variant('f', (f) =>
          f.replaceAll('n < 3', 'n < 1').replaceAll('n < 2 ||', 'n < 1 ||').replace(/lay\(int\(k\.x\)[^;]*;/, 'vec4(.8);'),
        ),
        'try leaves': see(scenery.leaf),
        'try grass': see(w.grass.group),
      });
      parts = true;
      tries = true;
    }
    at.parts = {};
    for (const scale of tries ? [1] : [1, 0.1]) {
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

const pw = await playwright(),
  server = await preview({ logLevel: 'error', preview: { port: 4900 + Math.floor(Math.random() * 90), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  engine = opt('browser', 'chrome'),
  soft = /swiftshader|warp/.test(gl),
  browser =
    engine === 'webkit'
      ? await pw.webkit.launch({ headless: false })
      : await pw.chromium.launch({
          headless: soft,
          channel: opt('channel', undefined),
          args: ['--use-gl=angle', `--use-angle=${gl}`, '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
        }),
  page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +SHARP }),
  all = [];
page.setDefaultTimeout(400000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.addInitScript(([q]) => localStorage.setItem('grid-north.save.v1', JSON.stringify({ settings: { quality: q } })), [qualities[0]]);
const t0 = Date.now(),
  took = () => `${((Date.now() - t0) / 1000).toFixed(1)} s`;
await page.goto(url);
await page.locator('.home .go').click();
await page.waitForFunction(() => globalThis.game?.app.game?.mode?.id === 'operation');
const loaded = took();
await page.waitForFunction(() => game.ui.screen.value === 'game' && !game.ui.starting.value);
console.log(`the engine was there after ${loaded}, the operation after ${took()}`);
const about = await page.evaluate(() => {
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
  };
});
console.log(`${about.card}\n${about.browser}\nthe graphics card ${about.timer ? 'tells its own time' : 'does not tell its own time'}`);
if (about.film) console.log('the film is still running');
for (const quality of qualities) {
  const r = await page.evaluate(measure, {
    quality,
    places: Object.fromEntries(places.map((p) => [p, PLACES[p]])),
    parts: opt('parts', false),
    seconds: Number(opt('seconds', soft ? 4 : 1.2)),
  });
  all.push(r);
  console.log(`\n${quality}, ${r.size}`);
  for (const [name, t] of Object.entries(r.places)) {
    const card = t.card === null ? '' : `, graphics card ${t.card} ms`;
    console.log(
      `  ${name.padEnd(9)} ${String(t.all).padStart(7)} ms a picture${card}, own code ${t.own} (at most ${t.worst}) + ${t.hand} ms, ${t.calls} calls, ${t.triangles} k triangles, ${t.people} people`,
    );
    if (!t.parts) continue;
    const [full, tiny] = [t.parts[1], t.parts[0.1] ?? t.parts[1]],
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
