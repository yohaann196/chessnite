/**
 * Plays the built game in a real browser, through real clicks, keys and touches.
 *
 *   npm run build
 *   npm run test:e2e                      every case
 *   npm run test:e2e -- adventure phone   only some
 *   npm run test:e2e -- --shots out       keep a picture of every step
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
  only = args.filter((a) => !a.startsWith('--'));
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
  /** Load the game, wait for the lobby, then take over its clock so slow computers get the same result as fast ones. */
  async open() {
    await this.page.goto(this.url);
    await this.page.waitForSelector('.lobby nav', { timeout: 60000 });
    await this.eval(() => chessnite.app.game.halt());
    await this.wait(0.5);
  }
  eval(f, a) {
    return this.page.evaluate(f, a);
  }
  /** Let game time pass. */
  async wait(seconds) {
    await this.eval((n) => chessnite.app.game.step(1 / 30, n, false), Math.max(1, Math.round(seconds * 30)));
  }
  async shot(label) {
    await this.eval(() => chessnite.app.game.step(1 / 60, 1, true));
    if (shots) await this.page.screenshot({ path: join(shots, `${this.name}-${label}.png`) });
  }
  async tap(key, seconds = 0.1) {
    await this.page.keyboard.down(key);
    await this.wait(seconds);
    await this.page.keyboard.up(key);
    await this.wait(0.1);
  }
  tab(name) {
    return this.press(this.page.locator('.lobby nav button', { hasText: name }));
  }
  state() {
    return this.eval(() => {
      const { app, ui } = chessnite,
        g = app.game,
        p = g.sim.player;
      return {
        mode: g.mode.id,
        screen: ui.screen.value,
        overlay: ui.overlay.value,
        x: p?.pos.x,
        y: p?.pos.y,
        z: p?.pos.z,
        move: p?.moveMode,
        ground: p?.body.grounded,
        hp: p?.hp,
        tool: ui.tool.value,
      };
    });
  }
  /** Click, or tap on a touch screen. */
  press(l) {
    return this.touch ? l.tap() : l.click();
  }
  /** One press on a mode's card has to be enough. Wait until the world is there. */
  async start(mode) {
    await this.press(this.page.locator(`.mode.${mode}`));
    await this.page.waitForFunction(() => chessnite.ui.screen.value === 'game' && !chessnite.ui.loadingMode.value, null, {
      timeout: 20000,
    });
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
          const g = chessnite.app.game,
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
  /** Fall, open the glider, land. */
  async land() {
    await this.wait(1.2);
    await this.tap('Space');
    const glide = (await this.state()).move;
    for (let i = 0; i < 60 && !(await this.state()).ground; i++) await this.wait(1);
    await this.wait(0.5);
    return { glide, ...(await this.state()) };
  }
}

const cases = {
  /** What a new visitor sees: words at once, a lobby without errors, every page of it. */
  async lobby(p) {
    const html = await (await fetch(p.url)).text();
    p.check('the name shows before any script runs', /<div id="ui">[\s\S]*Chessnite/.test(html));
    await p.open();
    p.check('a new player starts as a pawn', (await p.page.locator('.pieces button.on').textContent()) === 'Pawn');
    for (const t of ['Locker', 'Shop', 'Career', 'Settings', 'Play']) {
      await p.tab(t);
      await p.wait(0.6);
      p.check(`${t} opens`, (await p.page.locator('.lobby nav button.on').textContent()) === t);
      await p.shot(t.toLowerCase());
    }
    const nameless = await p.eval(
      () => [...document.querySelectorAll('button')].filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label'))).length,
    );
    p.check('every button has a name', nameless === 0, nameless);
    // a slider that is rebuilt while it moves would let go of the mouse after one step
    await p.tab('Settings');
    await p.wait(0.2);
    const { mouse } = p.page,
      s = p.page.locator('.slide input').first(),
      b = await s.boundingBox(),
      y = b.y + b.height / 2;
    await mouse.move(b.x + b.width * 0.65, y);
    await mouse.down();
    for (const k of [0.5, 0.35, 0.2]) await mouse.move(b.x + b.width * k, y, { steps: 2 });
    await mouse.up();
    const v = Number(await s.inputValue());
    p.check('a slider follows the mouse all the way', v < 0.3, v);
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
    const push = async (name, seconds = 0.08) => {
      await p.eval((i) => (testPad.buttons[i].pressed = true), B[name]);
      await p.wait(seconds);
      await p.eval((i) => (testPad.buttons[i].pressed = false), B[name]);
      await p.wait(0.08);
      await p.page.waitForTimeout(40);
    };
    const over = async () => (await p.state()).overlay;
    await push('down');
    p.check('the mode played last has the focus', await p.eval(() => document.activeElement?.matches('.mode.adventure')));
    await push('rb');
    p.check('RB turns the page', (await p.page.locator('.lobby nav button.on').textContent()) === 'Locker');
    await p.shot('locker');
    await push('lb');
    for (let i = 0; i < 8 && !(await p.eval(() => document.activeElement?.matches('.mode.adventure'))); i++) await push('down');
    await push('a');
    await p.page.waitForFunction(() => chessnite.ui.screen.value === 'game' && !chessnite.ui.loadingMode.value, null, { timeout: 20000 });
    await p.wait(1.5);
    await push('a');
    for (let i = 0; i < 60 && !(await p.state()).ground; i++) await p.wait(1);
    const from = await p.state();
    await p.eval(() => (testPad.axes[1] = -1));
    await p.wait(1.5);
    await p.eval(() => (testPad.axes[1] = 0));
    const to = await p.state();
    p.check('the left stick walks', Math.hypot(to.x - from.x, to.z - from.z) > 2, [from.x, from.z, to.x, to.z]);
    const side = await p.eval(() => document.querySelector('.hud .tr').getBoundingClientRect().right / innerWidth);
    p.check('the minimap sits on the right', side > 0.9, side);
    await p.shot('hud');
    await push('view');
    p.check('View opens the map', (await over()) === 'map', await over());
    for (const d of ['down', 'left']) await push(d);
    await push('a');
    p.check('a place on the map can be chosen', (await p.page.locator('.poi.on').count()) === 1);
    await p.shot('map');
    await push('b');
    p.check('B closes it', (await over()) === null, await over());
    await push('view', 0.5);
    p.check('holding View opens the quests', (await over()) === 'quests', await over());
    await push('b');
    await push('menu');
    p.check('Menu pauses', (await over()) === 'pause', await over());
    await p.shot('pause');
    await push('b');
    await push('left');
    p.check('D-pad left starts building', (await p.state()).tool === 'build', (await p.state()).tool);
  },

  /** Try a skin on, watch it shoot, buy it, and find it equipped after a reload. */
  async skins(p) {
    await p.open();
    await p.eval(() => {
      chessnite.save.data.coins = 1000;
      chessnite.ui.save.value++;
    });
    await p.tab('Locker');
    await p.page.locator('.pieces button', { hasText: 'Rook' }).click();
    await p.page.locator('.skins .skin').nth(1).click();
    await p.page.locator('button', { hasText: 'Watch it shoot' }).click();
    await p.wait(3);
    const range = await p.eval(() => {
      const m = chessnite.app.game.mode;
      return { hits: m.actor.damageDone, targets: m.dummies.length };
    });
    p.check('the demo hits its targets', range.hits > 0 && range.targets === 3, range);
    await p.shot('range');
    await p.page.locator('.range button', { hasText: 'Buy' }).click();
    const got = await p.eval(() => ({
      coins: chessnite.save.data.coins,
      skin: chessnite.save.data.skins.rook,
      piece: chessnite.save.data.piece,
    }));
    p.check('buying costs coins and equips the skin', got.coins === 200 && got.skin !== 'bulwark' && got.piece === 'rook', got);
    await p.page.locator('.range button', { hasText: 'Stop' }).click();
    await p.eval(() => chessnite.save.write());
    await p.open();
    const again = await p.eval(() => ({ piece: chessnite.save.data.piece, skin: chessnite.save.data.skins.rook }));
    p.check('it is still equipped after a reload', again.piece === 'rook' && again.skin === got.skin, again);
  },

  /** Every skin of every piece fires, and its shots reach something. */
  async shots(p) {
    await p.open();
    await p.tab('Locker');
    for (let i = 0; i < 6; i++) {
      await p.page.locator('.pieces button').nth(i).click();
      await p.page.locator('button', { hasText: 'Watch it shoot' }).click();
      const n = await p.page.locator('.range .picks button').count();
      p.check(`piece ${i + 1} has four skins`, n === 4, n);
      for (let k = 0; k < n; k++) {
        await p.page.locator('.range .picks button').nth(k).click();
        const before = await p.eval(() => chessnite.app.game.mode.actor.damageDone);
        await p.wait(3.4);
        const r = await p.eval(() => ({ skin: chessnite.app.game.mode.actor.skin.id, dealt: chessnite.app.game.mode.actor.damageDone }));
        p.check(`${r.skin} hits`, r.dealt > before, r);
      }
      await p.page.locator('.range button', { hasText: 'Stop' }).click();
      await p.wait(0.2);
    }
  },

  /** The first minutes of the story. */
  async adventure(p) {
    await p.open();
    await p.start('adventure');
    const l = await p.land();
    p.check('the glider opens', l.glide === 'glide', l.glide);
    p.check('the player lands safely', l.ground && l.hp > 0, l);
    await p.shot('landed');
    p.check('a quest is on screen', (await p.page.locator('.tracker').count()) === 1);
    p.check('the landing place counts as visited', await p.eval(() => chessnite.app.game.mode.s.places.includes('landing')));
    const who = await p.eval(() => {
      const m = chessnite.app.game.mode,
        t = m.target(m.step);
      return { do: m.step.do, x: t.x, z: t.z };
    });
    const d = await p.walk(who.x, who.z, 2.4, 60);
    p.check('walking gets there', d < 3, d);
    await p.tap('e');
    p.check('talking opens a conversation', (await p.page.locator('.talk').count()) === 1);
    await p.shot('talk');
    for (let i = 0; i < 14 && (await p.page.locator('.talk').count()); i++) {
      await p.wait(0.5);
      await p.tap('e');
    }
    const q = await p.eval(() => ({ quest: chessnite.app.game.mode.s.quest, step: chessnite.app.game.mode.s.step }));
    p.check('the quest moves on', q.quest + q.step > 0, q);

    // follow the marker to the training dummies and shoot one with the mouse
    const range = await p.eval(() => chessnite.app.game.mode.target(chessnite.app.game.mode.step));
    await p.walk(range.x, range.z, 12, 40);
    await p.wait(0.5);
    const dummy = await p.eval(() => {
      const g = chessnite.app.game,
        p = g.sim.player,
        eye = p.pos.clone().setY(p.pos.y + 1.4),
        seen = (a) => g.world.physics.clear(eye, a.pos.clone().setY(a.pos.y + 1.1)),
        a = g.sim.actors.filter((a) => a.data.dummy && a.alive).sort((a, b) => seen(b) - seen(a) || a.dist(p.pos) - b.dist(p.pos))[0];
      return a && { x: a.pos.x, z: a.pos.z, id: a.id };
    });
    if (p.check('there are training dummies', !!dummy)) {
      await p.walk(dummy.x, dummy.z, 5);
      await p.eval((id) => {
        const g = chessnite.app.game,
          a = g.sim.actors.find((a) => a.id === id);
        // the camera swings while turning, so aim again a few times
        for (let i = 0; i < 12; i++) {
          const c = g.rig.cam.position,
            y = a.pos.y + 1.1;
          g.rig.yaw = Math.atan2(a.pos.x - c.x, a.pos.z - c.z);
          g.rig.pitch = Math.atan2(y - c.y, Math.hypot(a.pos.x - c.x, a.pos.z - c.z));
          g.step(1 / 30, 2, false);
        }
      }, dummy.id);
      await p.page.mouse.move(640, 360);
      await p.wait(0.2);
      await p.page.mouse.down();
      await p.wait(2);
      await p.page.mouse.up();
      const dealt = await p.eval(() => chessnite.app.game.sim.player.damageDone);
      p.check('holding the mouse button does damage', dealt > 0, dealt);
      await p.shot('shooting');
    }
    await p.tap('g');
    p.check('G takes out the pickaxe', (await p.state()).tool === 'pickaxe', (await p.state()).tool);
    await p.tap('b');
    p.check('B starts building', (await p.state()).tool === 'build', (await p.state()).tool);
    const wood = await p.eval(() => {
      const g = chessnite.app.game;
      g.sim.player.inv.wood = 60;
      g.rig.pitch = -0.1;
      return g.build.pieces.length;
    });
    await p.page.mouse.down();
    await p.wait(0.3);
    await p.page.mouse.up();
    const built = await p.eval(() => ({ n: chessnite.app.game.build.pieces.length, wood: chessnite.app.game.sim.player.inv.wood }));
    p.check('a wall goes up and costs wood', built.n > wood && built.wood < 60, built);
    await p.shot('building');
    await p.tap('b');

    await p.tap('m');
    p.check('M opens the map', (await p.page.locator('.mapview').count()) === 1);
    await p.shot('map');
    await p.tap('m');
    // quicker than the browser lets go of the mouse and takes it again
    const quick = async (n) => {
      for (let i = 0; i < n; i++) await p.tap('m', 0.04);
      await p.page.waitForTimeout(300);
      return p.eval(() => ({ overlay: chessnite.ui.overlay.value, mouse: !!document.pointerLockElement }));
    };
    const shut = await quick(2);
    p.check('opening and closing the map at once goes back to the game', shut.overlay === null && shut.mouse, shut);
    const open = await quick(3);
    p.check('the mouse is free when a menu wins the race', open.overlay === 'map' && !open.mouse, open);
    await p.tap('m');
    await p.tap('Tab');
    p.check('Tab opens the quests', (await p.state()).overlay === 'quests', (await p.state()).overlay);
    await p.shot('quests');
    await p.tap('Escape');
    p.check('Escape goes back', (await p.state()).overlay === null, (await p.state()).overlay);
    await p.tap('p');
    await p.shot('pause');
    p.check('P pauses', (await p.state()).overlay === 'pause', (await p.state()).overlay);
    const still = await p.eval(() => {
      const g = chessnite.app.game,
        t = g.time;
      g.step(1 / 30, 30, false);
      return g.time === t;
    });
    p.check('the world stands still while paused', still);
    await p.page.locator('.pause button', { hasText: /leave/i }).click();
    await p.page.waitForSelector('.lobby nav');
    await p.open();
    const kept = await p.eval(() => chessnite.save.data.adv);
    p.check('progress is there after a reload', kept && kept.quest + kept.step > 0, kept && { quest: kept.quest, step: kept.step });
  },

  /** A whole match: out of the balloon, onto the ground, and on to the result page. */
  async royale(p) {
    await p.open();
    await p.start('royale');
    p.check('the match starts above the island', (await p.state()).y > 60, (await p.state()).y);
    const skill = () =>
      p.eval(() => {
        const s = chessnite.app.game.mode.riders.map((r) => r.skill);
        return s.reduce((a, b) => a + b, 0) / s.length;
      });
    const first = await skill();
    await p.wait(6);
    await p.tap('Space');
    await p.wait(1);
    const l = await p.land();
    p.check('jumping out and landing works', l.ground && l.hp > 0, l);
    await p.shot('landed');
    const a = await p.eval(() => ({ alive: chessnite.app.game.mode.alive, chests: chessnite.app.game.loot.chests.length }));
    p.check('the island is full of rivals and chests', a.alive > 10 && a.chests > 20, a);
    const end = await p.eval(async () => {
      const g = chessnite.app.game,
        me = g.sim.player;
      for (let i = 0; i < 900 && g.mode.alive > 4; i++) {
        me.hp = me.maxHp;
        g.step(1 / 30, 15, false);
        if (i % 20 === 0) await new Promise((r) => setTimeout(r));
      }
      return { alive: g.mode.alive, minutes: g.mode.time / 60 };
    });
    p.check('rivals and the storm thin out the field', end.alive <= 6, end);
    p.check('a match takes a few minutes', end.minutes > 2 && end.minutes < 9, end);
    await p.eval(() => {
      const g = chessnite.app.game,
        me = g.sim.player;
      g.sim.damage(me, 9999, { src: null, kind: 'fall' });
    });
    for (let i = 0; i < 30 && !(await p.page.locator('.results').count()); i++) await p.wait(0.5);
    p.check('the result page comes up', (await p.page.locator('.results').count()) === 1);
    await p.shot('results');
    await p.page.getByRole('button', { name: 'Keep watching' }).click();
    await p.wait(0.6);
    p.check('someone else can be watched', (await p.page.locator('.watch').count()) === 1);
    await p.shot('watching');
    await p.tap('e');
    p.check('and the results are still there afterwards', (await p.page.locator('.results h2').count()) === 1);
    await p.eval(() => (chessnite.save.data.stats.games = 9));
    await p.page.locator('.results button', { hasText: /again/i }).click();
    await p.page.waitForFunction(
      () => chessnite.app.game.mode.id === 'royale' && !chessnite.app.game.mode.over && !chessnite.ui.overlay.value,
    );
    const later = await skill();
    p.check('rivals go easy on a newcomer', first < later * 0.65, { first, later });
  },

  /** Held upright and sideways: nothing sticks out, and the thumbs can play. */
  async phone(p) {
    await p.open();
    for (const [w, h] of [
      [390, 844],
      [320, 640],
      [844, 390],
    ]) {
      await p.page.setViewportSize({ width: w, height: h });
      await p.page.waitForTimeout(80);
      for (const t of ['Locker', 'Shop', 'Settings', 'Play']) {
        await p.tab(t);
        await p.wait(0.3);
        const out = await p.eval(() => {
          const W = innerWidth + 1;
          return [
            document.documentElement.scrollWidth > W ? 'page' : '',
            ...[...document.querySelectorAll('.lobby button, .lobby h1, .lobby h2, .lobby p')]
              .filter((e) => {
                const r = e.getBoundingClientRect();
                return r.width && (r.right > W || r.left < -1);
              })
              .map((e) => e.textContent.slice(0, 20)),
          ].filter(Boolean);
        });
        p.check(`${t} fits ${w} × ${h}`, !out.length, out.slice(0, 4));
        await p.shot(`${t.toLowerCase()}-${w}`);
      }
    }
    await p.start('adventure');
    await p.wait(0.5);
    p.check(
      'touch controls appear',
      await p.page.waitForSelector('.touch').then(
        () => true,
        () => false,
      ),
    );
    const jump = p.page.locator('.touch .jump, .touch [aria-label="Jump"]').first();
    await jump.tap();
    await p.wait(0.3);
    for (let i = 0; i < 60 && !(await p.state()).ground; i++) await p.wait(1);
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
    await p.page.locator('.touch .sys button').nth(1).tap();
    await p.wait(0.2);
    p.check('the map button opens the map', (await p.state()).overlay === 'map', (await p.state()).overlay);
    await p.shot('map');
    await p.page.locator('.mapview button', { hasText: 'Close' }).tap();
    await p.wait(0.2);
    // back where there is room to walk
    await p.eval(() => {
      chessnite.app.game.rig.yaw += Math.PI;
    });
    const again = await thumb('touch-again');
    p.check('and still walks after a menu', again > 2, again);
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
    p.check('the lobby opens without storage', (await p.state()).mode === 'lobby');
    await p.start('adventure');
    p.check('and a game starts', (await p.state()).mode === 'adventure');
  },

  /**
   * When the lobby shows, the buttons work: whatever keeps a graphics driver busy is over by then. Here it needs a while
   * for each shader, as real ones do.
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
      globalThis.shaders = () => chessnite.app.game.renderer.gl.info.programs.map((x) => x.id);
    });
    await p.page.goto(p.url);
    await p.page.waitForSelector('.lobby nav', { timeout: 60000 });
    const before = await p.eval(() => shaders()),
      t0 = Date.now();
    await p.press(p.page.locator('.pieces button').nth(2));
    p.check('the first click counts', (await p.page.locator('.who h2').textContent()) === 'Bishop');
    p.check('and at once', Date.now() - t0 < 1500, Date.now() - t0);
    for (let i = 5; i >= 0; i--) {
      await p.press(p.page.locator('.pieces button').nth(i));
      await p.page.waitForTimeout(60);
    }
    await p.eval(() => chessnite.app.game.halt());
    await p.shot('lobby');
    const late = async () => (await p.eval(() => shaders())).filter((x) => !before.includes(x)).length;
    p.check('no shader is made while the lobby is on screen', (await late()) === 0, await late());
    p.check('the quality was measured', (await p.eval(() => chessnite.app.game.pace.ms)) !== 16);
  },

  /** Opened in the middle of an update, when the script the page asks for is not there yet. */
  async update(p) {
    let there = false;
    await p.page.route('**/assets/index-*.js', (r) => (there ? r.continue() : r.fulfill({ status: 404, body: '' })));
    await p.page.goto(p.url);
    const t = await p.page.locator('.boot').textContent();
    p.check('it says that the game is not ready', /Trying again/.test(t), t);
    there = true;
    await p.page.waitForSelector('.lobby nav', { timeout: 60000 });
    p.check('and opens by itself once it is', (await p.state()).mode === 'lobby');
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
    await p.page
      .waitForFunction(() => /WebGL/.test(document.querySelector('.boot')?.textContent ?? ''), null, { timeout: 30000 })
      .catch(() => {});
    const t = await p.page.locator('.boot').textContent();
    p.check('it explains what is missing', /hardware acceleration/.test(t), t);
    p.problems = p.problems.filter((x) => !/webgl/i.test(x));
  },
};
const VIEW = { phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

const pw = await playwright(),
  names = Object.keys(cases).filter((n) => !only.length || only.includes(n)),
  server = await preview({ logLevel: 'error', preview: { port: 4400 + Math.floor(Math.random() * 400), host: '127.0.0.1' } }),
  url = `http://127.0.0.1:${server.httpServer.address().port}/`,
  queue = [...names];
let bad = 0;
/** A few cases side by side, each in a browser of its own: pages that share one take the mouse from each other. */
await Promise.all(
  Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (let n = queue.shift(); n; n = queue.shift()) {
      const t0 = Date.now(),
        browser = await pw.chromium.launch({
          args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
        }),
        page = await browser.newPage(VIEW[n] ?? { viewport: { width: 1280, height: 720 } }),
        p = new Player(n, page, url);
      p.touch = !!VIEW[n]?.hasTouch;
      // software rendering is slow, so the picture is kept simple
      await page.addInitScript(() => {
        try {
          if (!localStorage.getItem('chessnite.save.v1'))
            localStorage.setItem('chessnite.save.v1', JSON.stringify({ settings: { quality: 'low' } }));
        } catch {}
      });
      try {
        await cases[n](p);
      } catch (e) {
        p.failed.push(`stopped: ${e.message.split('\n')[0]}`);
        await page.screenshot({ path: join(shots ?? '.', `${n}-stopped.png`) }).catch(() => {});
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
