/**
 * Plays the built game in a real browser, through real clicks, keys and touches.
 *
 *   npm run build
 *   npm run test:e2e                       every case
 *   npm run test:e2e -- operation phone    only some
 *   npm run test:e2e -- --shots out        keep a picture of every step
 *   WORKERS=1 npm run test:e2e             one browser at a time instead of three
 *   ANGLE=d3d11-warp npm run test:e2e      through Direct3D, on Windows
 *
 * Needs Playwright with Chromium: npm i -D playwright && npx playwright install chromium
 */
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { preview } from 'vite';

const args = process.argv.slice(2),
  at = args.indexOf('--shots'),
  shots = at >= 0 ? args.splice(at, 2)[1] : null,
  only = args.filter((a) => !a.startsWith('--')),
  KEY = 'grid-north.save.v1';
if (shots) mkdirSync(shots, { recursive: true });
if (!existsSync('dist/index.html')) {
  console.error('There is no build to test yet. Run `npm run build` first.');
  process.exit(2);
}

async function playwright() {
  try {
    return (await import('playwright')).default;
  } catch {
    try {
      return createRequire(join(execSync('npm root -g', { encoding: 'utf8' }).trim(), '/'))('playwright');
    } catch {
      console.error('Playwright is missing. Run `npm i -D playwright && npx playwright install chromium`.');
      process.exit(2);
    }
  }
}

/** One browser page with the game in it, and the few things a tester does with it. */
class Player {
  passed = 0;
  failed = [];
  problems = [];
  constructor(name, page, url) {
    Object.assign(this, { name, page, url });
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => this.problems.push(`page error: ${e.message}`));
    page.on('console', (m) => m.type() === 'error' && this.problems.push(`console: ${m.text().slice(0, 200)}`));
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (/^https?:$/.test(u.protocol) && u.origin !== new URL(url).origin) this.problems.push(`asked another host: ${u.origin}`);
    });
    page.on('response', (r) => r.status() >= 400 && this.problems.push(`${r.status()} ${r.url()}`));
  }
  check(what, ok, seen) {
    if (ok) this.passed++;
    else this.failed.push(seen === undefined ? what : `${what} (saw ${JSON.stringify(seen)})`);
    return !!ok;
  }
  async open() {
    await this.page.goto(this.url);
    await this.page.waitForSelector('.home .go', { timeout: 30000 });
  }
  /** Wait until the 3D part has arrived as well. The menus do not need it. */
  engine() {
    return this.page.waitForFunction(() => game.app.game?.mode, null, { timeout: 60000 });
  }
  eval(f, a) {
    return this.page.evaluate(f, a);
  }
  /** Let game time pass. */
  async wait(seconds) {
    await this.eval((n) => game.app.game.step(1 / 30, n, false), Math.max(1, Math.round(seconds * 30)));
  }
  async shot(label) {
    await this.eval(() => game.app.game?.mode && game.app.game.step(1 / 60, 1, true));
    if (shots) await this.page.screenshot({ path: join(shots, `${this.name}-${label}.png`) });
  }
  async tap(key, seconds = 0.1) {
    await this.page.keyboard.down(key);
    await this.wait(seconds);
    await this.page.keyboard.up(key);
    await this.wait(0.1);
  }
  /** Click, or tap on a touch screen. */
  press(l) {
    const e = typeof l === 'string' ? this.page.locator(l).first() : l.first();
    return this.touch ? e.tap() : e.click();
  }
  tab(name) {
    return this.press(this.page.locator('.top nav button', { hasText: name }));
  }
  button(text) {
    return this.page.locator('button', { hasText: text });
  }
  state() {
    return this.eval(() => {
      const { app, ui } = game,
        g = app.game,
        p = g.sim.player;
      return {
        mode: g.mode.id,
        screen: ui.screen.value,
        overlay: ui.overlay.value,
        film: !!ui.film.value,
        tool: ui.tool.value,
        x: p?.pos.x,
        y: p?.pos.y,
        z: p?.pos.z,
        move: p?.moveMode,
        ground: p?.body.grounded,
        hp: p?.hp,
      };
    });
  }
  /** After one press on a button that starts something. Takes over the clock, so slow computers get the same result as fast ones. */
  async started() {
    await this.page.waitForFunction(() => game.ui.screen.value === 'game' && !game.ui.starting.value, null, { timeout: 60000 });
    await this.eval(() => game.app.game.halt());
    await this.page.waitForTimeout(150);
  }
  /** Whatever film is running: press through it. */
  async skip() {
    for (let i = 0; i < 40 && (await this.state()).film; i++) await this.tap('Space', 0.5);
    await this.wait(0.4);
    return !(await this.state()).film;
  }
  /** Hold W and steer until close to a point; step aside when something is in the way. */
  async walk(x, z, near = 2.2, seconds = 25) {
    const { keyboard } = this.page;
    let d = 1e9,
      side = 'd';
    await keyboard.down('w');
    for (let t = 0; t < seconds && d > near; t++) {
      const was = d;
      d = await this.eval(
        ([x, z, near]) => {
          const g = game.app.game,
            p = g.sim.player.pos,
            far = () => Math.hypot(x - p.x, z - p.z);
          for (let i = 0; i < 30 && far() > near; i++) {
            g.rig.yaw = Math.atan2(x - p.x, z - p.z);
            g.step(1 / 30, 1, false);
          }
          return far();
        },
        [x, z, near],
      );
      if (d > near && was - d < 1) {
        await keyboard.down(side);
        await this.wait(1);
        await keyboard.up(side);
        side = side === 'd' ? 'a' : 'd';
      }
    }
    await keyboard.up('w');
    await this.wait(0.2);
    return d;
  }
  /**
   * Does what the orders say, the short way: goes there at once, uses what there is to use, and nobody on the other side
   * survives it. Returns the steps that were finished, until `stop` or the results.
   */
  orders(limit = 260, stop = null) {
    return this.eval(
      ([limit, stop]) => {
        const { app, ui } = game,
          g = app.game,
          m = g.mode,
          name = m.runner?.title,
          done = [];
        let last = m.runner?.i ?? 0;
        for (let k = 0; k < limit * 30; k++) {
          g.step(1 / 30, 1, false);
          if (ui.overlay.value === 'results') break;
          const t = ui.talk.value;
          if (t) {
            if (k % 6 === 0) t.options ? t.options.at(-1).go() : t.next();
            continue;
          }
          const r = m.runner;
          if (!r || r.title !== name) break;
          if (r.i !== last) {
            done.push(r.steps[last].do);
            last = r.i;
            if (stop !== null && r.i >= stop) break;
          }
          if (r.done || k % 15 || !m.me.alive) continue;
          const me = m.me,
            put = (x, z, y) => {
              const p = g.nav.nearest(x, z, 12) ?? { x, z };
              me.pos.set(p.x, g.world.physics.floor(p.x, (y ?? Math.max(0, g.world.valley.field.at(p.x, p.z))) + 1.2, p.z, 0.4, 30), p.z);
              me.vel.set(0, 0, 0);
            },
            thing = r.things()[0],
            found = r.step.do === 'take' && g.loot.pickups.find((x) => x.drop.kind === 'thing' && x.drop.id === r.step.id);
          me.invulnerable = true;
          if (thing) {
            if (Math.hypot(thing.pos.x - me.pos.x, thing.pos.z - me.pos.z) > thing.r) put(thing.pos.x, thing.pos.z, thing.pos.y);
            else thing.use();
          } else if (found) {
            if (me.dist(found.pos) > 2) put(found.pos.x, found.pos.z, found.pos.y);
            else g.loot.take(me, found);
          } else {
            const w = r.ways()[0];
            if (w && r.step.do !== 'out' && me.dist(w) > 6) put(w.x, w.z);
            for (const a of [...g.sim.actors])
              if (a.alive && a.team === 2 && a.dist(me.pos) < 90)
                g.sim.damage(a, a.kind === 'boss' ? a.maxHp * 0.2 : 9999, { src: me, kind: 'shot' });
          }
        }
        return done;
      },
      [limit, stop],
    );
  }
}

/** Everything that can be pressed has a name, and nothing sticks out sideways. */
const tidy = async (p, what) => {
  const bad = await p.eval(() => {
    // what the page was laid out for; a browser on a phone zooms out when something is wider
    const { clientWidth: w, clientHeight: h } = document.documentElement,
      W = w + 1,
      seen = (e) => e.getClientRects().length > 0,
      name = (e) => (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24),
      // a row one pushes sideways with a finger may be longer than the screen
      slides = (e) => {
        for (; e; e = e.parentElement) if (/auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
        return false;
      };
    return [
      document.documentElement.scrollWidth > W ? 'the page is wider than the screen' : '',
      Math.abs(visualViewport.scale - 1) > 0.01 ? `the browser has zoomed the page to ${visualViewport.scale}` : '',
      ...[...document.querySelectorAll('#game canvas')]
        .map((e) => e.getBoundingClientRect())
        .filter((r) => Math.abs(r.x) + Math.abs(r.y) + Math.abs(r.width - w) + Math.abs(r.height - h) > 1)
        .map((r) => `a layer of the picture does not fit the window: ${[r.x, r.y, r.width, r.height]}`),
      ...[...document.querySelectorAll('#ui button')].filter((b) => seen(b) && !name(b)).map((b) => `no name: ${b.className}`),
      ...[...document.querySelectorAll('#ui button, #ui h1, #ui h2, #ui h3, #ui p')]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return seen(e) && r.width && (r.right > W || r.left < -1) && !slides(e);
        })
        .map((e) => `sticks out: ${name(e)}`),
    ].filter(Boolean);
  });
  p.check(`${what} is tidy`, !bad.length, bad.slice(0, 4));
};
/** All that can be said at the same time, in the longest words there are: none may cover others, whatever the window. */
const crowd = async (p, what) => {
  const bad = await p.eval(async () => {
    const { ui } = game,
      was = {},
      set = (o) => {
        for (const k in o) {
          if (!(k in was)) was[k] = ui[k].peek();
          ui[k].value = o[k];
        }
      },
      words =
        'I’ve listened to it twice. The heading came from Station Nine, and the order came from Ardlair House. We’ll do them in that order.',
      task = (text, count) => ({ title: 'Runway Zero Seven', steps: [{ text, count, now: true, done: false }] }),
      news = (text, sub, tone) => [{ id: 9000 + text.length, text, sub, tone }],
      scenes = {
        'a leader': {
          place: 'Kestrel Airfield',
          task: task('Hold the runway until the helicopter is down', '2:30'),
          radio: { who: 'Ward', look: 'control', text: words, id: 9100, life: 1e6 },
          team: [
            { name: 'Hood', look: 'hood', k: 1, down: false },
            { name: 'Red', look: 'red', k: 0.4, down: true },
          ],
          boss: { name: 'Bluebeard', title: 'Meridian Group', k: 0.62, open: false, attack: 'Fire line' },
          prompt: { label: 'Set a charge on the fuel truck', sub: '24 s left', hold: true, k: 0.4 },
          toasts: news('Red is down', 'Get there and patch them up', 'foe'),
          feed: [{ id: 9200, a: 'Marksman', by: 'rifle', b: 'Red', you: 2 }],
        },
        'the end of a job': {
          boss: null,
          prompt: null,
          toasts: news('Level 9', 'One point for training', 'task'),
          banner: { id: 9300, title: 'Low Water', sub: '150 cash, 160 XP' },
          hint: { text: 'Steer with the stick. Tap jump to open the parachute.' },
        },
        'a warning while building': {
          banner: null,
          toasts: [],
          border: 7.4,
          tool: 'build',
          inv: { mini: 2, big: 0, med: 1, bomb: 2, wood: 120, stone: 60, metal: 0 },
        },
        'being down': { border: null, hint: null, tool: 'weapon', dead: { by: 'Horvat', how: 'M4', t: 17, again: true }, spectate: 'Hood' },
        'watching the others': { dead: null },
      },
      parts =
        '.mini, .orders p, .compass, .feed li, .toasts li, .leader, .title h2, .title p, .border, .speech, .hint, .offer, .tap, .vitals li, .me, .gun, .works li, .gear li, .downed, .watch',
      bad = [];
    for (const [scene, o] of Object.entries(scenes)) {
      set(o);
      await new Promise((f) => setTimeout(f, 60));
      // where they come to rest, not where they move in from
      for (const a of document.getAnimations()) if (a.effect.getComputedTiming().iterations !== Infinity) a.finish();
      const l = [...document.querySelectorAll('#ui :is(' + parts + ')')]

        .map((e) => {
          // lines of text are as wide as their words
          const t = document.createRange();
          t.selectNodeContents(e);
          return [e, (e.matches('p, h2') ? t : e).getBoundingClientRect()];
        })
        .filter(([, r]) => r.width > 2 && r.height > 2);
      l.forEach(([a, r], i) => {
        const name = (e) => e.className || `${e.parentElement.className || e.parentElement.parentElement.className} ${e.localName}`;
        if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
          bad.push(`${scene}: ${name(a)} sticks out`);
        for (const [b, q] of l.slice(i + 1)) {
          const x = Math.min(r.right, q.right) - Math.max(r.left, q.left),
            y = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
          if (x > 3 && y > 3 && !a.contains(b) && !b.contains(a) && !(a.matches('.tap') && b.matches('.tap')))
            bad.push(`${scene}: ${name(a)} and ${name(b)}`);
        }
      });
    }
    set(was);
    return bad;
  });
  p.check(`every word has its place ${what}`, !bad.length, bad.slice(0, 8));
};
/** Can the sights be seen on the screen? The middle of the picture has to look different without them. */
const sights = async (p, what) => {
  const { width, height } = p.page.viewportSize(),
    look = async (on) => {
      await p.eval((on) => void (document.querySelector('#game .overlay').style.visibility = on ? '' : 'hidden'), on);
      return p.page.screenshot({ clip: { x: width / 2 - 20, y: height / 2 - 20, width: 40, height: 40 } });
    },
    without = await look(false),
    again = await look(false),
    all = await look(true);
  p.check(`the sights are in the middle of ${what}`, without.equals(again) && !all.equals(without));
};

const cases = {
  /** What a new visitor sees: words at once, buttons that work before the 3D part is there, every page without errors. */
  async menus(p) {
    // as on a slow line: first the menus are missing, then the 3D part
    const late = { index: true, engine: true };
    for (const part of Object.keys(late))
      await p.page.route(`**/${part}-*.js`, async (r) => {
        while (late[part]) await new Promise((f) => setTimeout(f, 50));
        await r.continue();
      });
    await p.page.goto(p.url, { waitUntil: 'commit' });
    await p.page.waitForFunction(() => document.querySelector('#still img.on')?.naturalWidth > 0, null, { timeout: 5000 }).catch(() => {});
    p.check(
      'the photograph is there before the menus',
      await p.eval(() => document.querySelector('#still img.on')?.naturalWidth > 0 && !document.querySelector('.home')),
    );
    late.index = false;
    await p.page.waitForSelector('.home .go', { timeout: 30000 });
    const t0 = Date.now();
    for (const [t, sel] of [
      ['Operators', '.operators'],
      ['Record', '.record'],
      ['Settings', '.settings'],
      ['Play', '.home'],
    ]) {
      await p.tab(t);
      p.check(`${t} opens`, (await p.page.locator(`#ui ${sel}`).count()) === 1);
      await tidy(p, t);
      await p.page.waitForTimeout(250);
      await p.shot(t.toLowerCase());
    }
    for (const t of ['Operations', 'Campaign', 'Last Squad']) {
      await p.press(p.page.locator('.modes .row', { hasText: t }));
      p.check(`${t} opens`, (await p.page.locator('.plan h2', { hasText: t }).count()) >= 1);
      await tidy(p, t);
      await p.page.waitForTimeout(400);
      await p.shot(t.toLowerCase().replace(' ', '-'));
      await p.press('.plan .back');
    }
    p.check('all of it before the 3D part is there', await p.eval(() => !game.app.game));
    p.check('and quickly', Date.now() - t0 < 12000, Date.now() - t0);
    late.engine = false;
    await p.engine();
    // a slider that is rebuilt while it moves would let go of the mouse after one step
    await p.tab('Settings');
    const { mouse } = p.page,
      s = p.page.locator('.settings input[type=range]').first(),
      b = await s.boundingBox(),
      y = b.y + b.height / 2;
    await mouse.move(b.x + b.width * 0.65, y);
    await mouse.down();
    for (const k of [0.5, 0.35, 0.2]) await mouse.move(b.x + b.width * k, y, { steps: 2 });
    await mouse.up();
    const [v, min, max] = await s.evaluate((e) => [Number(e.value), Number(e.min), Number(e.max)]);
    p.check('a slider follows the mouse all the way', (v - min) / (max - min) < 0.3, v);
  },

  /** Try an outfit on, buy it, choose who comes along, and find all of it again after a reload. */
  async outfits(p) {
    await p.open();
    await p.eval(() => {
      game.save.data.cash = 1000;
      game.ui.save.value++;
    });
    await p.tab('Operators');
    await p.press('.roster [aria-label=Hood]');
    p.check('somebody else can be looked at', (await p.page.locator('.file h2').textContent()) === 'Hood');
    await p.press(p.page.locator('.wardrobe .row').nth(1));
    await p.press(p.button('Buy Nightfall'));
    const got = await p.eval(() => ({ cash: game.save.data.cash, outfit: game.save.data.outfits.hood }));
    p.check('buying costs money and puts it on', got.cash === 100 && got.outfit === 'hood_2', got);
    await p.press(p.button('Play as Hood'));
    p.check('and one plays as the new one', await p.eval(() => game.save.data.hero === 'hood' && !game.save.data.team.includes('hood')));
    await p.press('.roster [aria-label=Drac]');
    await p.press(p.page.locator('.wardrobe .row').nth(2));
    await p.press(p.button('Buy Crimson'));
    p.check('too expensive stays in the shop', await p.eval(() => game.save.data.cash === 100 && !game.save.owns('drac_3')));
    await p.tab('Play');
    await p.press(p.page.locator('.modes .row', { hasText: 'Operations' }));
    await p.press(p.page.locator('.pair button').nth(1));
    await p.press(p.page.locator('.picks button', { hasText: 'Frost' }));
    p.check('the team changes', await p.eval(() => game.save.data.team[1] === 'frost'));
    await p.press(p.page.locator('.brief button', { hasText: 'Veteran' }));
    await p.eval(() => game.save.write());
    await p.open();
    const again = await p.eval(() => ({
      hero: game.save.data.hero,
      o: game.save.data.outfits.hood,
      team: game.save.data.team,
      level: game.save.data.settings.level,
    }));
    p.check(
      'everything is still there after a reload',
      again.hero === 'hood' && again.o === 'hood_2' && again.team[1] === 'frost' && again.level === 2,
      again,
    );
  },

  /** All 27 outfits on the range: every weapon fires, and what it fires hits. */
  async range(p) {
    await p.open();
    await p.engine();
    await p.tab('Operators');
    await p.press(p.button('Try it on the range'));
    await p.page.waitForFunction(() => game.app.game.mode.demo, null, { timeout: 60000 });
    await p.eval(() => game.app.game.halt());
    await p.wait(1.5);
    await p.shot('range');
    const all = await p.eval(async () => {
      const g = game.app.game,
        out = [];
      // what lands within three metres of the point they aim at
      let landed = 0;
      for (const [o, does, which] of [
        [g.sim.fx, 'impact', 0],
        [g.sim, 'explode', 1],
        [g.sim, 'hitShape', 3],
      ]) {
        const f = o[does];
        o[does] = function (...a) {
          if (a[which].distanceTo(g.mode.actor.intent.aim) < 3) landed++;
          return f.apply(this, a);
        };
      }
      for (const h of ['mulan', 'hood', 'red', 'nemo', 'drac', 'frost', 'henry', 'bunyan', 'icarus'])
        for (const o of [h, `${h}_2`, `${h}_3`]) {
          await g.mode.show(h, o);
          for (let i = 0; i < 100 && g.mode.actor?.outfit?.id !== o; i++) await new Promise((r) => setTimeout(r, 40));
          const a = g.mode.actor,
            before = a.shots;
          landed = 0;
          g.step(1 / 30, 170, false);
          out.push([o, a.outfit.id === o, a.shots - before, landed]);
        }
      return out;
    });
    p.check('27 outfits', all.length === 27, all.length);
    for (const [o, there, fired, landed] of all) p.check(`${o} fires and hits`, there && fired > 0 && landed > 0, { there, fired, landed });
    await p.press('.range .go');
    p.check('and back to the menus', (await p.page.locator('.operators').count()) === 1);
  },

  /** One click on the first page, and one is on the way. A whole operation, from the helicopter to the results. */
  async operation(p) {
    await p.open();
    await p.press('.home .go');
    p.check('one press is enough', (await p.page.locator('.loading').count()) === 1);
    await p.started();
    const sound = await p.eval(() => game.app.game.audio.bus?.context.state);
    p.check('for the sound as well', sound === 'running', sound);
    p.check('it begins in the helicopter', (await p.state()).film);
    await p.shot('flight');
    await p.tap('m', 1);
    await p.page.waitForTimeout(700);
    const orders = await p.page.locator('.fieldmap .steps li').count();
    p.check('the map has the orders on the way in', orders === 5, orders);
    await p.shot('flight-map');
    await p.tap('m', 0.3);
    p.check('the film can be skipped', await p.skip());
    await p.wait(1);
    const s = await p.state();
    p.check('and ends on firm ground', s.ground && s.hp > 0 && s.mode === 'operation', s);
    p.check('two others are there', await p.eval(() => game.ui.team.value.length === 2));
    const grey = await p.eval(() => game.app.game.world.sky.u.uCloud.value);
    p.check('the sky is as grey as the briefing said', grey > 0.8, grey);
    p.check('the orders are on screen', (await p.page.locator('.hud .task').count()) === 1);
    await p.shot('landed');
    await sights(p, 'the picture');
    await tidy(p, 'the field');
    for (const [w, h] of [
      [900, 700],
      [1024, 768],
      [1100, 600],
      [1920, 1080],
      [1280, 720],
    ]) {
      await p.page.setViewportSize({ width: w, height: h });
      await p.page.waitForTimeout(150);
      await crowd(p, `at ${w} × ${h}`);
    }
    // the keys, one after another
    const from = await p.state();
    await p.page.keyboard.down('w');
    await p.wait(1.5);
    await p.page.keyboard.up('w');
    const to = await p.state();
    p.check('W walks', Math.hypot(to.x - from.x, to.z - from.z) > 3, [from.x, from.z, to.x, to.z]);
    await p.page.mouse.move(640, 360);
    const mag = await p.eval(() => game.app.game.sim.player.gun.mag);
    await p.page.mouse.down();
    await p.wait(0.8);
    await p.page.mouse.up();
    p.check('the left button fires', (await p.eval(() => game.app.game.sim.player.gun.mag)) < mag);
    await p.tap('r', 0.1);
    await p.wait(4);
    p.check('R reloads', (await p.eval(() => game.app.game.sim.player.gun.mag)) === mag);
    // things a good way off: how coarse their shapes are on average
    const coarse = () =>
      p.eval(() => {
        const { world, rig } = game.app.game,
          { x, z } = rig.cam.position,
          near = world.scenery.items.filter((i) => i.kind !== 'plant' && i.lod < 9 && Math.hypot(i.x - x, i.z - z) > 25);
        return near.reduce((n, i) => n + i.lod, 0) / near.length;
      });
    const hip = await coarse();
    await p.page.mouse.down({ button: 'right' });
    await p.wait(1);
    const aimed = await coarse();
    await p.page.mouse.up({ button: 'right' });
    p.check('taking aim shows distant things in more detail', aimed < hip, [hip, aimed]);
    await p.tap('3');
    p.check('3 takes out the spade', (await p.state()).tool === 'spade', (await p.state()).tool);
    await p.tap('b');
    p.check('B starts building', (await p.state()).tool === 'build', (await p.state()).tool);
    await p.shot('build');
    const built = async () => p.eval(() => ({ n: game.app.game.build.pieces.length, wood: game.app.game.sim.player.inv.wood }));
    await p.eval(() => Object.assign(game.app.game.sim.player.inv, { wood: 60 }));
    const none = await built();
    for (let i = 0; i < 8 && (await built()).n === none.n; i++) {
      await p.page.mouse.down();
      await p.wait(0.25);
      await p.page.mouse.up();
      await p.eval(() => (game.app.game.rig.yaw += 0.8));
      await p.wait(0.3);
    }
    const one = await built();
    p.check('something goes up and costs material', one.n > none.n && one.wood < 60, one);
    await p.tap('b');
    for (const [key, name] of [
      ['m', 'map'],
      ['h', 'help'],
      ['p', 'pause'],
    ]) {
      await p.tap(key);
      p.check(`${key.toUpperCase()} opens: ${name}`, (await p.state()).overlay === name, (await p.state()).overlay);
      await p.page.waitForTimeout(200);
      await p.shot(name);
      const still = await p.eval(() => {
        const g = game.app.game,
          t = g.time;
        g.step(1 / 30, 30, false);
        return g.time === t;
      });
      p.check(`the world stands still behind it: ${name}`, still);
      await p.tap('Escape');
      p.check(`Escape goes back: ${name}`, (await p.state()).overlay === null, (await p.state()).overlay);
    }
    // quicker than the browser lets go of the mouse and takes it again
    const quick = async (n) => {
      for (let i = 0; i < n; i++) await p.tap('m', 0.04);
      await p.page.waitForTimeout(300);
      return p.eval(() => ({ overlay: game.ui.overlay.value, mouse: !!document.pointerLockElement }));
    };
    const shut = await quick(2);
    p.check('opening and closing the map at once goes back to the game', shut.overlay === null && shut.mouse, shut);
    const open = await quick(3);
    p.check('the mouse is free when a menu wins the race', open.overlay === 'map' && !open.mouse, open);
    await p.tap('m');
    const done = await p.orders(300);
    const r = await p.eval(() => ({
      over: game.ui.overlay.value,
      win: game.ui.results.value?.win,
      cash: game.save.data.cash,
      op: Object.keys(game.save.data.ops),
    }));
    p.check('the orders can be carried out, all of them', r.over === 'results' && r.win, { done, ...r });
    p.check('it pays, and it is on the record', r.cash > 1200 && r.op.length === 1, r);
    await tidy(p, 'the result page');
    await p.page.waitForTimeout(300);
    await p.shot('results');
    await p.press(p.button('Back to base'));
    await p.page.waitForSelector('.plan', { timeout: 20000 });
    p.check('and one is back at the planning table', (await p.page.locator('.plan [aria-label^="Done"]').count()) === 1);
  },

  /** An approach is as quiet as the player makes it: the squad waits for the first shot. */
  async quiet(p) {
    await p.open();
    await p.press('.home .go');
    await p.started();
    await p.skip();
    const guards = await p.eval(() => {
      const g = game.app.game,
        me = g.sim.player,
        { nav, world } = g,
        stand = (a, x, z, y) => {
          a.pos.set(x, world.physics.floor(x, y + 1.5, z, 0.6, 14) + 0.02, z);
          a.fallFrom = a.pos.y;
        },
        foes = () => g.sim.actors.filter((a) => a.kind === 'enemy' && a.alive).sort((a, b) => a.dist(me.pos) - b.dist(me.pos));
      me.hidden = me.invulnerable = true;
      const way = g.mode.runner.ways()[0],
        near = nav.nearest(way.x, way.z, 14);
      stand(me, near.x, near.z, world.valley.field.at(near.x, near.z));
      g.step(1 / 30, 30, false);
      // a place in plain view of one of them, for all three
      for (const t of foes())
        for (const r of [24, 20, 28])
          for (let i = 0; i < 24; i++) {
            const x = t.pos.x + Math.sin((i / 12) * Math.PI) * r,
              z = t.pos.z + Math.cos((i / 12) * Math.PI) * r;
            if (!nav.walkable(x, z)) continue;
            stand(me, x, z, t.pos.y + 3);
            if (!world.physics.clear(t.eye(), me.eye())) continue;
            for (const [n, m] of g.sim.actors.filter((a) => a.team === me.team && a !== me).entries()) {
              const q = nav.nearest(x + (n ? 2 : -2), z, 6);
              stand(m, q.x, q.z, me.pos.y);
              m.yaw = Math.atan2(t.pos.x - x, t.pos.z - z);
            }
            return foes().length;
          }
      return 0;
    });
    p.check('there are guards to creep up on', guards > 0, guards);
    const look = () =>
      p.eval(() => {
        const g = game.app.game,
          me = g.sim.player,
          others = g.sim.actors.filter((a) => a.team === me.team && a !== me);
        return {
          seen: others.filter((m) => m.brain.target).length,
          shot: others.filter((m) => m.lastFire < 11).length,
          aware: g.sim.actors.filter((a) => a.kind === 'enemy' && a.alive && a.brain?.target).length,
        };
      });
    await p.wait(11);
    const calm = await look();
    p.check('the squad sees them, holds its fire and is not noticed', calm.seen > 0 && calm.shot === 0 && calm.aware === 0, calm);
    await p.eval(() => (game.app.game.sim.player.hidden = false));
    await p.page.mouse.down();
    await p.wait(0.5);
    await p.page.mouse.up();
    await p.wait(9);
    const loud = await look();
    p.check('and joins in after the first shot', loud.shot > 0, loud);
  },

  /** The first night of the campaign, and that it goes on where one left it. */
  async campaign(p) {
    await p.open();
    await p.press(p.page.locator('.modes .row', { hasText: 'Campaign' }));
    await p.press('.brief .go');
    await p.started();
    p.check('it begins with a film', (await p.state()).film);
    p.check('which can be skipped', await p.skip());
    await p.wait(1);
    await p.shot('loch');
    const s = await p.state();
    p.check('one comes out of the water', s.mode === 'campaign' && s.hp > 0 && s.move === 'swim', s);
    const clock = () => p.eval(() => game.app.game.world.sky.hour),
      early = await clock();
    const goal = await p.eval(() => {
      const w = game.app.game.mode.runner.ways()[0];
      return { x: w.x, z: w.z };
    });
    const d = await p.walk(goal.x, goal.z, 12, 60);
    p.check('swimming and walking gets to the shore', d < 13, d);
    p.check('meanwhile the clock goes on', (await clock()) - early > 0.01, [early, await clock()]);
    const done = await p.orders(200, 4);
    p.check('the first orders can be carried out', done.length > 1, done);
    await p.shot('shore');
    await p.tap('Tab');
    p.check('Tab opens the orders', ['quests', 'map'].includes((await p.state()).overlay), (await p.state()).overlay);
    await p.page.waitForTimeout(300);
    await p.shot('orders');
    await p.tap('Escape');
    await p.tap('p');
    await p.press(p.button('Save and leave'));
    await p.page.waitForSelector('.plan', { timeout: 20000 });
    const kept = await p.eval(() => game.save.data.campaign);
    await p.open();
    const after = await p.eval(() => game.save.data.campaign);
    p.check('the place in the story is kept', after.step >= 2 && after.step === kept.step && after.pos.join() === kept.pos.join(), after);
    p.check('and the first page offers to go on', /Continue/.test(await p.page.locator('.home .go').textContent()));
    await p.press('.home .go');
    await p.started();
    await p.skip();
    const back = await p.state();
    p.check('one goes on where one was', Math.hypot(back.x - kept.pos[0], back.z - kept.pos[2]) < 25, [back.x, back.z, kept.pos]);
  },

  /** A whole round: out of the aeroplane, onto the ground, and on to the last squad. */
  async squad(p) {
    await p.open();
    await p.press(p.page.locator('.modes .row', { hasText: 'Last Squad' }));
    await p.press('.brief .go');
    await p.started();
    for (let i = 0; i < 12 && (await p.state()).film; i++) await p.wait(1);
    p.check('it starts above the valley', (await p.state()).y > 60, (await p.state()).y);
    await p.shot('aeroplane');
    await p.wait(3);
    await p.tap('Space');
    await p.wait(2.5);
    await p.tap('Space');
    await p.shot('air');
    for (let i = 0; i < 70 && !(await p.state()).ground && (await p.state()).move !== 'swim'; i++) await p.wait(1);
    await p.wait(1);
    const l = await p.state();
    // the aeroplane comes from anywhere, so it can be the loch
    p.check('jumping out and landing works', (l.ground || l.move === 'swim') && l.hp > 0, l);
    await p.shot('landed');
    const a = await p.eval(() => ({ people: game.ui.alive.value, squads: game.ui.squads.value, cases: game.app.game.loot.chests.length }));
    p.check('eight squads and plenty of cases', a.people > 18 && a.squads === 8 && a.cases > 60, a);
    /** Lets the others fight until so many squads are left. */
    const until = (left) =>
      p.eval(async (left) => {
        const { app, ui } = game,
          g = app.game,
          me = g.sim.player;
        for (let i = 0; i < 1500 && ui.squads.value > left; i++) {
          if (me.alive) me.hp = me.maxHp;
          g.step(1 / 30, 15, false);
          if (i % 20 === 0) await new Promise((r) => setTimeout(r));
        }
        g.step(1 / 30, 30, false);
        return { squads: ui.squads.value, minutes: g.mode.time / 60 };
      }, left);
    const few = await until(4);
    p.check('the others and the artillery thin out the field', few.squads <= 4 && few.squads > 1, few);
    await p.eval(() => {
      const g = game.app.game,
        me = g.sim.player;
      // artillery, which gets those as well who are rolling out of the way: first they are down, then out
      for (let i = 0; i < 2; i++)
        for (const x of [...g.sim.actors]) if (x.team === me.team && x.alive) g.sim.damage(x, 99999, { src: null, kind: 'zone' });
    });
    for (let i = 0; i < 80 && !(await p.page.locator('.results').count()); i++) await p.wait(0.5);
    p.check('the result page comes up', (await p.page.locator('.results').count()) === 1);
    await p.page.waitForTimeout(300);
    await tidy(p, 'the result page');
    await p.shot('results');
    await p.press(p.button('Watch the rest'));
    await p.wait(0.6);
    p.check('somebody else can be watched', (await p.page.locator('.watch').count()) === 1);
    await p.shot('watching');
    const end = await until(1);
    p.check('one squad wins in the end', end.squads === 1, end);
    p.check('a round takes a few minutes', end.minutes > 2 && end.minutes < 13, end);
    p.check('the result page comes back', (await p.page.locator('.results').count()) === 1);
    p.check('and there is nobody left to watch', (await p.button('Watch the rest').count()) === 0);
    p.check('the round is on the record', await p.eval(() => game.save.data.stats.rounds === 1));
  },

  /** No mouse at all: menus, map and moves from a gamepad. */
  async gamepad(p) {
    await p.page.addInitScript(() => {
      const pad = {
        connected: true,
        id: 'Test pad',
        index: 0,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      };
      Object.assign(globalThis, { testPad: pad });
      navigator.getGamepads = () => [pad, null, null, null];
    });
    await p.open();
    const B = { a: 0, b: 1, lb: 4, rb: 5, view: 8, menu: 9, up: 12, down: 13, left: 14 };
    /** in the menus real time counts, in the field the game's own */
    const push = async (name, seconds = 0) => {
      const playing = await p.eval(() => game.ui.screen.value === 'game');
      await p.eval((i) => (testPad.buttons[i].pressed = true), B[name]);
      await p.page.waitForTimeout(90);
      if (playing) await p.wait(seconds || 0.1);
      await p.eval((i) => (testPad.buttons[i].pressed = false), B[name]);
      await p.page.waitForTimeout(90);
      if (playing) await p.wait(0.1);
    };
    const over = async () => (await p.state()).overlay,
      focus = () => p.eval(() => document.activeElement?.textContent?.slice(0, 30) ?? '');
    await push('down');
    p.check('the first press puts the focus on Deploy', /Deploy/.test(await focus()), await focus());
    await push('rb');
    p.check('RB turns the page', (await p.page.locator('.top nav .on').textContent()) === 'Operators');
    await push('lb');
    p.check('LB turns it back', (await p.page.locator('.top nav .on').textContent()) === 'Play');
    for (let i = 0; i < 8 && !/^Deploy/.test(await focus()); i++) await push('down');
    await push('a');
    await p.started();
    for (let i = 0; i < 40 && (await p.state()).film; i++) await push('a', 0.5);
    await p.wait(1);
    const from = await p.state();
    await p.eval(() => (testPad.axes[1] = -1));
    await p.wait(1.5);
    await p.eval(() => (testPad.axes[1] = 0));
    const to = await p.state();
    p.check('the left stick walks', Math.hypot(to.x - from.x, to.z - from.z) > 2, [from.x, from.z, to.x, to.z]);
    await p.shot('hud');
    await push('view');
    p.check('View opens the map', (await over()) === 'map', await over());
    await push('b');
    p.check('B closes it', (await over()) === null, await over());
    await push('menu');
    p.check('Menu pauses', (await over()) === 'pause', await over());
    await push('down');
    await push('down');
    p.check('the cross moves through the list', !/Carry on/.test(await focus()), await focus());
    await p.shot('pause');
    await push('b');
    await push('left');
    p.check('left on the cross starts building', (await p.state()).tool === 'build', (await p.state()).tool);
  },

  /** Held upright and sideways: nothing sticks out, and the thumbs can play. */
  async phone(p) {
    await p.open();
    // the picture has to follow when somebody turns the phone, so it should be there
    await p.engine();
    for (const [w, h] of [
      [844, 390],
      [390, 844],
      [360, 640],
      [844, 390],
    ]) {
      await p.page.setViewportSize({ width: w, height: h });
      await p.page.waitForTimeout(120);
      for (const t of ['Operators', 'Record', 'Settings', 'Play']) {
        await p.tab(t);
        await p.page.waitForTimeout(80);
        await tidy(p, `${t} at ${w} × ${h}`);
        await p.shot(`${t.toLowerCase()}-${w}`);
      }
      for (const t of ['Operations', 'Campaign', 'Last Squad']) {
        await p.press(p.page.locator('.modes .row', { hasText: t }));
        await p.page.waitForTimeout(80);
        await tidy(p, `${t} at ${w} × ${h}`);
        const go = await p.eval(() => {
          const r = document.querySelector('.brief .go').getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight + 1;
        });
        p.check(`the button to start ${t} is in sight at ${w} × ${h}`, go);
        await p.press('.plan .back');
      }
    }
    await p.press('.home .go');
    await p.started();
    p.check('it begins in the helicopter', (await p.state()).film);
    p.check('the browser makes room for it', await p.eval(() => !!document.fullscreenElement));
    await p.wait(1); // whatever is pressed in the first moment belongs to the menu before
    await p.press('.tap.skip');
    await p.wait(1);
    p.check('a button skips the film', !(await p.state()).film);
    await p.page.waitForTimeout(300);
    p.check('touch controls appear', (await p.page.locator('.touch .stick').count()) === 1);
    await tidy(p, 'the field on a phone');
    await sights(p, 'the picture on a phone');
    await p.eval(() => document.exitFullscreen()); // or it cannot be turned
    for (const [w, h] of [
      [1180, 820],
      [820, 1180],
      [768, 1024],
      // with and without the bars of the browser
      [390, 844],
      [390, 664],
      [375, 553],
      [360, 640],
      [667, 375],
      [667, 331],
      [844, 340],
      [844, 390],
    ]) {
      await p.page.setViewportSize({ width: w, height: h });
      await p.page.waitForTimeout(150);
      await crowd(p, `at ${w} × ${h}`);
    }
    // drag the left thumb up, through real touch points
    const cdp = await p.page.context().newCDPSession(p.page),
      touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    const thumb = async (label) => {
      const a = await p.state();
      await touch('touchStart', 130, 280);
      await touch('touchMove', 130, 250);
      await touch('touchMove', 130, 215);
      await p.page.waitForTimeout(60);
      await p.wait(1.5);
      await p.shot(label);
      await touch('touchEnd');
      await p.wait(0.3);
      const b = await p.state();
      return Math.hypot(b.x - a.x, b.z - a.z);
    };
    const moved = await thumb('touch');
    p.check('the thumb stick walks', moved > 2, moved);
    await p.press('.touch .sys button');
    await p.wait(0.1);
    await p.page.waitForTimeout(200);
    const o = (await p.state()).overlay;
    p.check('a button opens the map', o === 'map', o);
    await p.shot('map');
    await p.press('.fieldmap [data-back]');
    await p.page.waitForTimeout(200);
    // back where there is room to walk
    await p.eval(() => void (game.app.game.rig.yaw += Math.PI));
    const again = await thumb('touch-again');
    p.check('and one still walks after a menu', again > 2, again);
  },

  /** Blocked storage must not stop the game. */
  async private(p) {
    await p.page.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('The operation is insecure.', 'SecurityError');
        },
      }),
    );
    await p.open();
    p.check('the menus open without storage', (await p.page.locator('.home .go').count()) === 1);
    await p.press('.home .go');
    await p.started();
    p.check('and a game starts', (await p.state()).mode === 'operation');
  },

  /**
   * On a graphics driver that needs a while for each shader, as real ones do: clicks count at once in the menus, and
   * nothing is left to be prepared once the game begins.
   */
  async ready(p) {
    await p.page.addInitScript(() => {
      const G = WebGL2RenderingContext.prototype,
        { linkProgram, getProgramParameter } = G,
        until = new WeakMap();
      let free = 0;
      G.linkProgram = function (x) {
        until.set(x, (free = Math.max(free, performance.now()) + 60));
        return linkProgram.call(this, x);
      };
      G.getProgramParameter = function (x, what) {
        const t = until.get(x) ?? 0;
        if (what === 0x91b1) return performance.now() >= t; // COMPLETION_STATUS_KHR
        while (performance.now() < t); // everything else waits for the driver
        return getProgramParameter.call(this, x, what);
      };
      globalThis.shaders = () => game.app.game.renderer.gl.info.programs.map((x) => x.id);
      // the browser itself notes how long each click waited before the page looked at it
      globalThis.waited = [];
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) if (e.name === 'click') waited.push(Math.round(e.processingStart - e.startTime));
      }).observe({ type: 'event', durationThreshold: 16, buffered: true });
    });
    await p.open();
    const tabs = await p.eval(() =>
      [...document.querySelectorAll('.top nav button')].map((b) => {
        const r = b.getBoundingClientRect();
        return { t: b.textContent.trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
    );
    let missed = 0;
    for (let i = 1; i < 200; i++) {
      const { t, x, y } = tabs[i % tabs.length];
      await p.page.mouse.click(x, y);
      await p.page.waitForTimeout(60);
      const { now, there } = await p.eval(() => ({
        now: document.querySelector('.top nav [aria-current]')?.textContent.trim(),
        there: !!game.app.game?.mode,
      }));
      if (now !== t) missed++;
      if (there) break;
    }
    const waited = await p.eval(() => waited);
    p.check('every click opens its page while the game is still loading', missed === 0, missed);
    p.check('and none of them waits', Math.max(0, ...waited) < 400, waited);
    await p.engine();
    await p.tab('Play');
    await p.press('.home .go');
    await p.started();
    const before = await p.eval(() => shaders());
    await p.skip();
    await p.shot('field');
    await p.eval(() => {
      const g = game.app.game;
      for (let i = 0; i < 12; i++) {
        g.rig.yaw += 0.52;
        g.step(1 / 30, 2, true);
      }
    });
    const late = (await p.eval(() => shaders())).filter((x) => !before.includes(x)).length;
    p.check('no shader is made once the game has begun', late === 0, late);
    // WebGL promises sixteen pictures; the software renderer of a test machine takes twice as many without a word
    const most = await p.eval(() => {
      const { gl } = game.app.game.renderer,
        c = gl.getContext();
      return gl.info.programs
        .map(({ name, program }) => {
          const pixel = c.getAttachedShaders(program).find((x) => c.getShaderParameter(x, c.SHADER_TYPE) === c.FRAGMENT_SHADER),
            names = [...c.getShaderSource(pixel).matchAll(/uniform\s[^;]*sampler\w+\s([^;]+);/g)].flatMap((m) => m[1].match(/[a-z]\w*/gi)),
            active = Array.from({ length: c.getProgramParameter(program, c.ACTIVE_UNIFORMS) }, (_, i) => c.getActiveUniform(program, i));
          return { name, n: active.filter((u) => names.includes(u.name.replace('[0]', ''))).reduce((n, u) => n + u.size, 0) };
        })
        .sort((a, b) => b.n - a.n)[0];
    });
    p.check('no shader reads more pictures than every graphics card allows', most.n > 8 && most.n <= 16, most);
  },

  /** A computer gives the game the whole screen when asked to, and pausing does not take it away. */
  async screen(p) {
    const whole = async () => {
      await p.page.waitForTimeout(300);
      return p.eval(() => !!document.fullscreenElement);
    };
    await p.open();
    p.check('nobody gets it unasked', !(await whole()));
    await p.tab('Settings');
    const pick = (t) => p.press(p.page.locator('[aria-label="Full screen"] button', { hasText: t }));
    await pick('On');
    p.check('the setting works at once', await whole());
    await p.tab('Play');
    await p.eval(() => document.exitFullscreen());
    await p.press('.home .go');
    await p.started();
    p.check('a game starts with it', await whole());
    await p.skip();
    await p.tap('Escape');
    p.check('Escape pauses', (await p.state()).overlay === 'pause', (await p.state()).overlay);
    // as browsers do that keep the Escape key for themselves
    await p.eval(() => document.fullscreenElement && document.exitFullscreen());
    await p.press('.pause .row');
    p.check('carrying on brings it back', await whole());
    await p.tap('Escape');
    await p.press(p.page.locator('.pause .row', { hasText: 'Settings' }));
    await p.page.waitForTimeout(200);
    await pick('Off');
    p.check('and it can be given up again', !(await whole()));
  },

  /** Opened in the middle of an update, when the script the page asks for is not there yet. */
  async update(p) {
    let there = false;
    await p.page.route('**/assets/index-*.js', (r) => (there ? r.continue() : r.fulfill({ status: 404, body: '' })));
    await p.page.goto(p.url);
    await p.page.waitForFunction(() => /again/i.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
    const t = await p.page.locator('body').innerText();
    p.check('it says that it tries again', /again/i.test(t), t.slice(0, 200));
    there = true;
    await p.page.waitForSelector('.home .go', { timeout: 60000 });
    p.check('and opens by itself once it is there', (await p.page.locator('.modes .row').count()) === 3);
    p.problems = p.problems.filter((x) => !/404/.test(x));
  },

  /** No WebGL: say so in plain words. */
  async nowebgl(p) {
    await p.page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) {
        return /webgl/.test(t) ? null : get.call(this, t, ...a);
      };
    });
    await p.page.goto(p.url);
    await p.page.waitForFunction(() => /WebGL/.test(document.body.innerText), null, { timeout: 40000 }).catch(() => {});
    const t = await p.page.locator('body').innerText();
    p.check('it explains what is missing', /hardware acceleration/.test(t), t.slice(0, 300));
    p.problems = p.problems.filter((x) => !/webgl/i.test(x));
  },
  /** The graphics process is busy coming back, or the fast card is refused: ask again instead of giving up. */
  async stubborn(p) {
    await p.page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      let no = 3;
      HTMLCanvasElement.prototype.getContext = function (t, ...a) {
        return t === 'webgl2' && this.isConnected && no-- > 0 ? null : get.call(this, t, ...a);
      };
    });
    await p.page.goto(p.url);
    await p.page.waitForFunction(() => globalThis.game?.app.game || game?.ui.error.value, null, { timeout: 60000 });
    p.check('it starts at the fourth attempt', await p.page.evaluate(() => !!game.app.game && !game.ui.error.value));
  },
  /** The finest shapes come from a file of their own while the game already runs. */
  async finer(p, threads = true) {
    if (!threads)
      await p.page.addInitScript(() => {
        globalThis.Worker = class {
          constructor() {
            throw new Error('not allowed here');
          }
        };
      });
    await p.page.goto(p.url);
    await p.page.waitForFunction(() => globalThis.game?.app.game, null, { timeout: 60000 });
    const had = await p.page.evaluate(() => game.app.game.world.scenery.solid.corners);
    await p.page.waitForFunction((n) => game.app.game.world.scenery.solid.corners > n * 2, had, { timeout: 60000 });
    p.check(
      'and the graphics card is fine with them',
      await p.page.evaluate(() => {
        const g = game.app.game;
        g.frame(1 / 60);
        return g.renderer.gl.getContext().getError() === 0;
      }),
    );
  },
  /** The same on a page that may not have other threads. */
  alone: (p) => cases.finer(p, false),
};
const VIEW = {
  // screens with more pixels than the page has: the usual thing today
  operation: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 },
  squad: { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.25 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
};

/** Most sound devices run at 48 kHz, but not all, and browsers without one say 44.1. */
const RATE = { menus: 44100, squad: 96000 };

const unknown = only.filter((n) => !(n in cases));
if (unknown.length) {
  console.error(`No such case: ${unknown.join(', ')}. There are: ${Object.keys(cases).join(', ')}.`);
  process.exit(2);
}
const pw = await playwright(),
  names = only.length ? only : Object.keys(cases),
  server = await preview({ logLevel: 'error', preview: { port: 4400 + Math.floor(Math.random() * 400), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  queue = [...names];
let bad = 0;
/** A few cases side by side, each in a browser of its own: pages that share one take the mouse from each other. */
await Promise.all(
  Array.from({ length: Math.min(Number(process.env.WORKERS ?? 3), queue.length) }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      const t0 = Date.now(),
        browser = await pw.chromium.launch({
          args: [
            '--use-gl=angle',
            `--use-angle=${process.env.ANGLE ?? 'swiftshader'}`,
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
            '--disable-gpu-watchdog',
          ],
        }),
        page = await browser.newPage(VIEW[n] ?? { viewport: { width: 1280, height: 720 } }),
        p = new Player(n, page, url);
      p.touch = !!VIEW[n]?.hasTouch;
      await page.addInitScript((rate) => {
        const { AudioContext } = globalThis;
        globalThis.AudioContext = class extends AudioContext {
          constructor(o) {
            super({ sampleRate: rate, ...o });
          }
        };
      }, RATE[n] ?? 48000);
      // software rendering is slow, so the picture is kept simple
      await page.addInitScript((key) => {
        try {
          if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ settings: { quality: 'low' } }));
        } catch {}
      }, KEY);
      try {
        await cases[n](p);
      } catch (e) {
        p.failed.push(`stopped: ${e.message.split('\n')[0]}`);
        if (shots) await page.screenshot({ path: join(shots, `${n}-stopped.png`) }).catch(() => {});
      }
      const wrong = [...p.failed, ...new Set(p.problems)];
      bad += wrong.length;
      console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${n.padEnd(10)} ${p.passed} checks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      for (const w of wrong) console.log(`       ${w}`);
      await browser.close();
    }
  }),
);
await server.close();
process.exit(bad ? 1 : 0);
