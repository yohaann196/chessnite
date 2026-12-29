/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SPRITE } from '../../src/audio/sprite';
import { GARRISON, GARRISONS } from '../../src/data/garrisons';
import { HERO } from '../../src/data/heroes';
import { LAYOUT } from '../../src/data/layout';
import { GRADES_OF, OPS, payFor } from '../../src/data/operations';
import { DEFAULT_OUTFIT, OUTFITS, outfitsOf } from '../../src/data/outfits';
import { levelOf, PERK_MAX, PERKS, rankOf, xpFor } from '../../src/data/perks';
import { AT_CAMP, BANTER, CHAT, INTERCEPTS, JOBS, LANDINGS, SOLDIERS, STAFF, STORY } from '../../src/data/story';
import { HEROES } from '../../src/data/types';
import { UNIT } from '../../src/data/units';
import LEAVES from '../../src/data/leafmeans.json';
import LEVELS from '../../src/data/levels.json';
import { LEADERS, BARKS, VOICE } from '../../src/data/voices';
import { falloff, WEAPONS } from '../../src/data/weapons';
import { BRIDGES, CAMPS, dry, HALF, POI, POIS, RELAYS } from '../../src/data/world';
import type { At, Step } from '../../src/modes/mission';
import { Nav } from '../../src/ai/nav';
import { decodeValley } from '../../src/world/valley';
import { parsePack } from '../../src/world/meshpack';

const file = (p: string) => new URL(`../../public/assets/${p}`, import.meta.url),
  open = (p: string) => {
    const b = gunzipSync(readFileSync(file(p)));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  },
  valley = decodeValley(open('world/valley.bin')),
  pack = await parsePack(open('world/structures.bin')),
  nature = await parsePack(open('world/nature.bin')),
  nav = new Nav(valley.nav, valley.shut),
  ground = ([x, z]: At) => valley.field.at(x, z),
  onBridge = ([x, z]: At) =>
    BRIDGES.some((b) => {
      const a = (b.ry * Math.PI) / 180,
        dx = x - b.x,
        dz = z - b.z;
      return Math.abs(Math.sin(a) * dx + Math.cos(a) * dz) < (b.half ?? 17) && Math.abs(Math.cos(a) * dx - Math.sin(a) * dz) < 4;
    }),
  /** how far from the goal a walk ends, in metres */
  short = (a: At, b: At) => {
    nav.budget = 9;
    const way = nav.path(a[0], a[1], b[0], b[1], 1e6),
      end = way.at(-1);
    return end ? Math.hypot(end.x - b[0], end.z - b[1]) : 999;
  };
const ALL: { id: string; name: string; steps: Step[]; from?: At }[] = [
  ...STORY.map((m) => ({ ...m, id: `campaign/${m.id}` })),
  ...JOBS.map((j) => ({ id: `job/${j.id}`, name: j.name, steps: j.steps })),
  ...OPS.map((o) => ({ ...o, id: `operation/${o.id}`, from: o.lz.at })),
];
/** Every place a step sends somebody to. */
const spots = (s: Step): At[] => (s.do === 'use' ? s.on.map((u) => u.at) : 'at' in s ? [s.at] : []);

describe('operators', () => {
  it('nine of them, each with an own weapon, role and kit', () => {
    expect(HEROES).toHaveLength(9);
    for (const k of ['sign', 'name', 'role', 'weapon', 'line', 'bio'] as const)
      expect(new Set(HEROES.map((h) => HERO[h][k])).size, k).toBe(9);
    const kit = HEROES.flatMap((h) => [HERO[h].q, HERO[h].f, HERO[h].x]);
    expect(new Set(kit.map((a) => a.id)).size).toBe(27);
    expect(new Set(kit.map((a) => a.name)).size).toBe(27);
    for (const h of HEROES) {
      expect(HERO[h].q.cd, h).toBeGreaterThan(0);
      expect(HERO[h].f.cd, h).toBeGreaterThan(0);
      expect(HERO[h].x.cd, `${h}: support is earned, not waited for`).toBe(0);
      expect(BARKS[h].seen).toContain('@');
    }
  });
  it('three outfits each, one of them free, every one with a weapon of its own', () => {
    expect(OUTFITS).toHaveLength(27);
    expect(new Set(OUTFITS.map((o) => o.name)).size).toBe(27);
    expect(new Set(OUTFITS.map((o) => o.weapon)).size).toBe(27);
    for (const h of HEROES) {
      const own = outfitsOf(h);
      expect(own, h).toHaveLength(3);
      expect(own.filter((o) => !o.price && !o.unlock).map((o) => o.id)).toEqual([DEFAULT_OUTFIT[h]]);
      for (const o of own) {
        const w = WEAPONS[o.weapon];
        expect(w?.hero, o.id).toBe(h);
        expect(w.cls).toBe(WEAPONS[HERO[h].weapon].cls);
        expect(!!o.price && !!o.unlock, `${o.id} is either for sale or a reward`).toBe(false);
      }
      // the same gun in another colour would be a costume
      const { id: _a, name: _b, text: _c, hero: _d, ...first } = WEAPONS[own[0].weapon];
      for (const o of own.slice(1)) {
        const { id: _e, name: _f, text: _g, hero: _h, ...w } = WEAPONS[o.weapon];
        expect(w, `${o.id} shoots differently`).not.toEqual(first);
      }
    }
  });
  it('what unlocks an outfit exists', () => {
    for (const { unlock: u, id } of OUTFITS) {
      if (u?.kind === 'boss') expect(LEADERS, id).toContain(u.value);
      if (u?.kind === 'relays') expect(u.value, id).toBeLessThanOrEqual(RELAYS.length);
      if (u?.kind === 'level') expect(u.value, id).toBeLessThanOrEqual(60);
    }
  });
});

describe('files', () => {
  it('everybody has a model and a portrait, every outfit a photograph', () => {
    for (const id of [...OUTFITS.map((o) => o.id), ...Object.keys(UNIT)])
      for (const f of [`people/${id}.glb`, `people/${id}_c.webp`, `people/${id}_n.webp`]) expect(existsSync(file(f)), f).toBe(true);
    for (const id of [...OUTFITS.map((o) => o.id), ...new Set(Object.values(VOICE).map((v) => v.look))])
      expect(existsSync(file(`ui/people/${id}.webp`)), id).toBe(true);
    for (const { id } of OUTFITS) expect(existsSync(file(`ui/stills/${id}.webp`)), id).toBe(true);
  });
  it('every weapon has a model and an icon', () => {
    const icons = JSON.parse(readFileSync(file('ui/icons.json'), 'utf8')) as Record<string, unknown>;
    // the machine gun on a stand is part of the scenery
    for (const id of Object.keys(WEAPONS).filter((w) => w !== 'mg')) {
      expect(existsSync(file(`gear/${id}.glb`)), id).toBe(true);
      expect(icons, id).toHaveProperty(id);
    }
  });
  it('whatever has to be picked up or used can be seen', () => {
    const lying = new Set(['frag', 'satchel', 'claymore', 'smoke']);
    for (const { id, steps } of ALL)
      for (const s of steps) {
        if (s.do === 'take' && s.model) expect(pack.entries.has(s.model) || lying.has(s.model), `${id}: ${s.model}`).toBe(true);
        if (s.do === 'use')
          for (const { model: m } of s.on)
            if (m) expect(pack.entries.has(m) || existsSync(file(`gear/${m}.glb`)), `${id}: ${m}`).toBe(true);
      }
  });
  it('everything that stands in the valley has been built, with fewer faces from one level of detail to the next', () => {
    for (const p of new Set(LAYOUT.map((l) => l.p))) {
      const e = pack.entries.get(p);
      expect(e, p).toBeDefined();
      const all = e!.meshes.filter(Boolean),
        faces = all.map((g) => g.index!.count);
      if (!all.length) continue;
      expect(all.length, p).toBeGreaterThanOrEqual(3);
      expect(all.length, p).toBeLessThanOrEqual(4);
      expect(faces.at(-1), `${p}: ${faces.join(' ')}`).toBeLessThan(Math.max(faces[0], 400));
    }
  });
  it('a coarser shape never begins before a finer one, nor right in front of the camera', () => {
    for (const [name, from] of Object.entries(LEVELS as Record<string, number[]>)) {
      expect(pack.entries.has(name) || nature.entries.has(name), name).toBe(true);
      expect(from, name).toEqual([...from].sort((a, b) => a - b));
      expect(from[0], name).toBeGreaterThanOrEqual(5);
    }
    for (const { p } of LAYOUT) if (pack.entries.get(p)?.meshes.length) expect(LEVELS, p).toHaveProperty(p);
  });
  it('things keep their size and their ground from one level to the next; only aerials go, and what is thin from afar', () => {
    for (const name of new Set(LAYOUT.map((l) => l.p))) {
      const { meshes } = pack.entries.get(name)!,
        from = (LEVELS as Record<string, number[]>)[name];
      if (!meshes.length) continue;
      const near = meshes[0].boundingBox!,
        size = near.getSize(new THREE.Vector3()).length();
      meshes.slice(1).forEach((g, i) => {
        if (from[i] > 100) return;
        const { min, max } = g.boundingBox!;
        expect(Math.abs(min.y - near.min.y) / size, `${name}, ground`).toBeLessThan(0.05);
        expect(min.distanceTo(near.min) / size, `${name}, least corner`).toBeLessThan(0.3);
        expect(max.distanceTo(near.max) / size, `${name}, greatest corner`).toBeLessThan(0.3);
      });
    }
  });
});

describe('weapons', () => {
  it('have sensible numbers', () => {
    for (const w of Object.values(WEAPONS)) {
      expect(w.dmg * w.pellets + (w.blast?.dmg ?? 0), w.id).toBeGreaterThanOrEqual(5);
      expect(w.far, w.id).toBeGreaterThan(w.near);
      expect(w.spread[1], w.id).toBeLessThanOrEqual(w.spread[0]);
      expect(w.mag, w.id).toBeGreaterThan(0);
      expect(w.reload, w.id).toBeGreaterThan(0.5);
      expect(w.zoom, w.id).toBeLessThanOrEqual(1);
    }
  });
  it('hurt less from far away, never more', () => {
    for (const w of Object.values(WEAPONS)) {
      let last = falloff(w, 0);
      expect(last, w.id).toBeCloseTo(1);
      for (let d = 5; d < 400; d += 5) {
        const f = falloff(w, d);
        expect(f, `${w.id} at ${d} m`).toBeLessThanOrEqual(last + 1e-9);
        expect(f).toBeGreaterThan(0);
        last = f;
      }
    }
  });
});

describe('missions, jobs and operations', () => {
  it('twelve, eight and nine, with names of their own', () => {
    expect([STORY.length, JOBS.length, OPS.length]).toEqual([12, 8, 9]);
    expect(new Set(ALL.map((m) => m.id)).size).toBe(29);
    // the last mission may share its name with the game
    expect(new Set(ALL.map((m) => m.name)).size).toBe(29);
  });
  it('only send people to places that exist and can be reached on foot', () => {
    const wrong: string[] = [];
    for (const m of ALL) {
      let from: At = m.from ?? [50, 236];
      for (const [i, s] of m.steps.entries()) {
        const what = `${m.id} step ${i} (${s.do})`;
        if (s.do === 'clear') expect(GARRISON[s.id], what).toBeDefined();
        for (const at of [...spots(s), ...(s.do === 'clear' ? [[GARRISON[s.id].x, GARRISON[s.id].z] as At] : [])]) {
          if (Math.max(Math.abs(at[0]), Math.abs(at[1])) > HALF) wrong.push(`${what}: ${at} is outside`);
          if (ground(at) < -0.6 && !dry(at[0], at[1]) && !onBridge(at)) wrong.push(`${what}: ${at} lies ${-ground(at)} m under water`);
          const d = short(from, at);
          if (d > (s.do === 'clear' ? 20 : 9)) wrong.push(`${what}: one gets no nearer to ${at} than ${d} m`);
          else from = at;
          // what has to be used lies within arm's reach of somewhere to stand
          const p = s.do === 'use' && nav.nearest(at[0], at[1]);
          if (p && Math.hypot(p.x - at[0], p.z - at[1]) > 2.2) wrong.push(`${what}: nobody can stand near ${at}`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
  it('things to blow up stand where the orders say, and enough of them', () => {
    for (const m of ALL)
      for (const s of m.steps)
        if (s.do === 'plant') {
          const n = LAYOUT.filter((l) => l.p === s.what && Math.hypot(l.x - s.at[0], l.z - s.at[1]) < s.r).length;
          expect(n, `${m.id}: ${s.what}`).toBeGreaterThanOrEqual(s.n ?? 1);
        }
  });
  it('everybody who fights, waits or speaks is somebody we know', () => {
    const speak = (who: string, m: string) => expect(VOICE[who], `${m}: ${who}`).toBeDefined();
    for (const m of ALL)
      for (const s of m.steps) {
        for (const [who, text] of [...(s.say ?? []), ...(s.then ?? [])]) {
          speak(who, m.id);
          expect(text.length, `${m.id}: “${text}” fits on two lines`).toBeLessThanOrEqual(150);
        }
        if (s.do === 'talk') for (const l of s.lines) speak(l.who, m.id);
        if (s.do === 'leader') expect(LEADERS, m.id).toContain(s.unit);
        for (const w of 'waves' in s ? (s.waves ?? []) : []) for (const u of w.units) expect(UNIT[u], `${m.id}: ${u}`).toBeDefined();
        if (s.do === 'leader') for (const u of s.guards ?? []) expect(UNIT[u], `${m.id}: ${u}`).toBeDefined();
      }
  });
  it('operations begin at the helicopter and end with it', () => {
    for (const o of OPS) {
      expect(o.steps.at(-1)!.do, o.id).toBe('out');
      expect(o.brief.length, o.id).toBeGreaterThan(0);
      expect(o.papers, o.id).toHaveLength(3);
      for (let g = 1; g < GRADES_OF.length; g++) expect(payFor(o, g).cash).toBeGreaterThan(payFor(o, g - 1).cash);
    }
    const tiers = OPS.map((o) => o.tier);
    expect(tiers).toEqual([...tiers].sort());
  });
  it('the campaign finds all nine agents and meets all five leaders, and gets harder', () => {
    const found = STORY.flatMap((m) => m.steps).flatMap((s) => (s.do === 'free' && s.hero ? [s.hero] : [])),
      met = STORY.flatMap((m) => m.steps).flatMap((s) => (s.do === 'leader' ? [s.unit] : []));
    expect(new Set(['nemo', ...found]).size).toBe(9);
    expect([...new Set(met)].sort()).toEqual([...LEADERS].sort());
    const tough = STORY.map((m) => m.tough);
    expect(tough).toEqual([...tough].sort((a, b) => a - b));
    for (const j of JOBS) expect(j.after, j.id).toBeLessThan(STORY.length);
  });
});

describe('the valley', () => {
  it('sixteen places, eight relays and twelve outposts, within reach of the camp', () => {
    expect([POIS.length, RELAYS.length, CAMPS.length]).toEqual([16, 8, 12]);
    for (const p of [...CAMPS, ...RELAYS]) {
      expect(ground([p.x, p.z]), p.id).toBeGreaterThan(-0.6);
      expect(short([50, 236], [p.x, p.z]), p.id).toBeLessThan(9);
    }
    // the middle of a place can be a pit or a wall
    for (const p of POIS) expect(short([50, 236], [p.x, p.z]), p.id).toBeLessThan(26);
    for (const r of RELAYS) expect(INTERCEPTS[r.id]?.length, r.id).toBeGreaterThan(0);
  });
  it('the helicopter has somewhere to set down at every place', () => {
    for (const [id, at] of Object.entries(LANDINGS)) {
      expect(POI[id], id).toBeDefined();
      const h = [0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
        ground([at[0] + 5 * Math.cos((i * Math.PI) / 4), at[1] + 5 * Math.sin((i * Math.PI) / 4)]),
      );
      expect(Math.max(...h) - Math.min(...h), `${id} is flat enough`).toBeLessThan(3.2);
      expect(Math.min(...h), id).toBeGreaterThan(0);
    }
  });
  it('soldiers hold places that exist', () => {
    for (const g of GARRISONS) for (const u of g.units) expect(UNIT[u], `${g.id}: ${u}`).toBeDefined();
    expect(new Set(GARRISONS.map((g) => g.id)).size).toBe(GARRISONS.length);
  });
  it('everybody at the camp has room to stand', () => {
    const all = [...Object.values(AT_CAMP), ...Object.values(STAFF), ...SOLDIERS];
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1)) expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]), `${a.at} and ${b.at}`).toBeGreaterThan(1);
  });
});

describe('levels and training', () => {
  it('experience turns into levels without gaps', () => {
    for (let l = 2; l < 60; l++) {
      expect(levelOf(xpFor(l))).toBe(l);
      expect(levelOf(xpFor(l) - 1)).toBe(l - 1);
    }
    expect(rankOf(1)).toBeTruthy();
    expect(rankOf(60)).not.toBe(rankOf(1));
  });
  it('ten things to learn, and enough levels to learn them all', () => {
    expect(new Set(PERKS.map((p) => p.name)).size).toBe(10);
    expect(PERKS.length * PERK_MAX).toBeLessThan(60);
  });
});

describe('words', () => {
  it('are written the same way everywhere', () => {
    const words = [
      ...HEROES.flatMap((h) => [HERO[h].line, HERO[h].bio, HERO[h].q.text, HERO[h].f.text, HERO[h].x.text]),
      ...OUTFITS.map((o) => o.line),
      ...Object.values(WEAPONS).map((w) => w.text),
      ...Object.values(CHAT).flat(),
      ...BANTER.flat().map((b) => b[1]),
      ...Object.values(INTERCEPTS).flat(),
      ...ALL.flatMap((m) => m.steps.flatMap((s) => [s.text, ...(s.say ?? []).map((w) => w[1]), ...(s.then ?? []).map((w) => w[1])])),
      ...OPS.flatMap((o) => o.brief),
      ...STORY.map((m) => m.line),
      ...JOBS.map((m) => m.line),
    ];
    for (const w of words) {
      expect(w, 'typographic apostrophes').not.toMatch(/['"]/);
      expect(w, 'no pictures in text, no dashes as decoration').not.toMatch(/[\u2014\u{1f000}-\u{1ffff}]/u);
      expect(w, 'no double spaces').not.toMatch(/ {2}/);
    }
  });
});

describe('plants', () => {
  // near by, on the larger cards further away, and in the distance
  const WEARS: [RegExp, string, string?, string?][] = [
    [/^oak[123]/, 'oakBough', 'oakCrown'],
    [/^oak[45]/, 'ashBough', 'ashCrown'],
    [/^beech/, 'aspenBough', 'aspenCrown'],
    [/^pine[1-4]/, 'spruce', 'spruce', 'pineCrown'],
    [/^pine5/, 'pineBough', 'pineCrown'],
    [/^bush1/, 'oak'],
    [/^bush2/, 'ash'],
    [/^gorse/, 'pine'],
    [/^reeds/, 'reed'],
    [/^yarrow/, 'yarrow'],
  ];
  it('each wears its own leaves, near and far', () => {
    let n = 0;
    for (const [name, e] of nature.entries) {
      const [, leaf, crown = leaf, far = crown] = WEARS.find(([r]) => r.test(name)) ?? [];
      if (!leaf) continue;
      n++;
      e.leaves.forEach((g, lod) => {
        const kind = g.attributes._data;
        for (let i = 0; i < kind.count; i += 97)
          expect(LEAVES.list[kind.getX(i)], `${name}, level ${lod}`).toBe([leaf, crown, far, far][lod]);
      });
    }
    expect(n).toBeGreaterThan(18);
  });
  it('a crown keeps its place and size from every distance', () => {
    for (const [name, { leaves }] of nature.entries) {
      if (!/^(oak|beech|pine)/.test(name)) continue;
      const near = leaves[0].boundingSphere!;
      for (const { boundingSphere: far } of leaves.slice(1)) {
        expect(far!.center.distanceTo(near.center) / near.radius, name).toBeLessThan(0.25);
        expect(Math.abs(far!.radius / near.radius - 1), name).toBeLessThan(0.35);
      }
    }
  });
});

describe('sounds', () => {
  const src = new URL('../../src/', import.meta.url),
    code = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('sprite.ts'))
      .map((f) => readFileSync(new URL(f.replaceAll('\\', '/'), src), 'utf8'))
      .join('\n'),
    /** names that are put together, e.g. from the material that was hit */
    heads = new Set([...code.matchAll(/`([a-z]+_)\$\{/g)].map((m) => m[1]).filter((h) => h !== 'gun_' && h !== 'reload_')),
    named = new Set([...code.matchAll(/['"`]([a-z][a-z_0-9]*)['"`]/g)].map((m) => m[1]));
  for (const w of Object.values(WEAPONS)) named.add(`gun_${w.sound}`).add(`reload_${w.sound}`);

  it('every weapon can be heard, up close and from far away', () => {
    for (const w of Object.values(WEAPONS)) expect(SPRITE, w.id).toHaveProperty(w.round === 'flame' ? 'flamer' : `gun_${w.sound}`);
  });
  it('whatever the game plays has been recorded', () => {
    const once = /(?:sfx|audio\.play|click)\(\s*'([a-z_0-9]+)'/g,
      on = /(?:emit\('hum'|audio\.loop\([^,\n]+), (?:[^,\n]+, )?'([a-z_0-9]+)'/g;
    for (const [, id] of [...code.matchAll(once), ...code.matchAll(on)]) expect(SPRITE, id).toHaveProperty(id);
  });
  it('whatever has been recorded is played somewhere', () => {
    const idle = Object.keys(SPRITE).filter((id) => {
      const near = id.replace(/_far$/, '');
      return !named.has(id) && !named.has(near) && ![...heads].some((h) => id.startsWith(h));
    });
    expect(idle).toEqual([]);
  });
});
