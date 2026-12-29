// Draws the icons of the interface: silhouettes of the models in the game, traced as shapes.
// /dev/icons.html?only=rifle,rush   tools/ui/icons.mjs writes them to src/data/icons.json
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Animator } from '../src/actors/animator';
import { arrowAt, BowString } from '../src/actors/bowstring';
import { GearLibrary } from '../src/actors/gear';
import { holdOf } from '../src/actors/holds';
import { PeopleLibrary } from '../src/actors/people';
import { loadPack } from '../src/core/assets';
import { WEAPONS } from '../src/data/weapons';
import { type P, thin, trace } from '../tools/lib/trace';

const q = new URLSearchParams(location.search),
  only = q.get('only')?.split(',');
const r = new THREE.WebGLRenderer({ antialias: false }),
  people = new PeopleLibrary(),
  gear = new GearLibrary(),
  loader = new GLTFLoader();
gear.init(loader);
await people.init(loader);
const pack = await loadPack('world/structures.bin');

// ------------------------------------------------------------------ what there is to draw
type Make = () => Promise<THREE.Object3D>;
interface Look {
  make?: Make;
  /** where one looks from: turned round, and from above, degrees */ yaw?: number;
  pitch?: number;
  roll?: number;
  /** how wide the lines between parts are, thousandths of the picture */ line?: number;
  /** steps in depth that count as an edge, metres */ step?: number;
  /** a crease that counts as an edge, degrees */ crease?: number;
  /** weapons keep their true size to each other */ scale?: number;
  /** leave this part of the picture out: x0, y0, x1, y1 from 0 to 1 */ crop?: [number, number, number, number];
  /** drawn as well, in a square of 100 */ paint?: (g: CanvasRenderingContext2D) => void;
  /** where the model stands in that square: middle, and its longer side */ box?: [number, number, number];
  /** the left side comes apart in stripes */ fade?: boolean;
}
type Ctx = CanvasRenderingContext2D;
const cut = (g: Ctx, f: () => void) => {
  g.globalCompositeOperation = 'destination-out';
  f();
  g.globalCompositeOperation = 'source-over';
};
const shape = (g: Ctx, d: string) => g.fill(new Path2D(d));
const line = (g: Ctx, d: string, w: number) => {
  g.lineWidth = w;
  g.stroke(new Path2D(d));
};
const turned = (g: Ctx, x: number, y: number, a: number, s: number, f: () => void) => {
  g.save();
  g.translate(x, y);
  g.rotate((a * Math.PI) / 180);
  g.scale(s, s);
  f();
  g.restore();
};
/** A mortar bomb, nose down, 40 high round its middle. */
const bomb = (g: Ctx) => {
  shape(g, 'M0 20C-7.5 13-9 5-7 -2C-5.6 -7-3 -9-3 -12H3C3 -9 5.6 -7 7 -2C9 5 7.5 13 0 20Z');
  shape(g, 'M-7 -20H-3.4V-13H3.4V-20H7L4.4 -10H-4.4Z');
};
const flame = (g: Ctx) =>
  shape(
    g,
    'M0 50C-17 50-26 38-26 24C-26 8-14 0-12 -16C-6 -12-3 -6-3 0C5 -12 6 -28-2 -46C18 -36 32 -12 32 14C32 36 19 50 0 50ZM2 42C11 42 16 36 16 28C16 19 9 15 7 6C0 12-10 20-10 30C-10 37-5 42 2 42Z',
  );
const G =
  (id: string): Make =>
  async () => {
    const [g] = await gear.need([id]),
      m = new THREE.Mesh(g.lods[0]),
      o = new THREE.Group();
    o.add(m);
    if (WEAPONS[id] && holdOf(id).style === 'bow') {
      const s = new BowString(g, m.material as THREE.Material);
      s.pull(-0.137);
      o.add(s);
    }
    return o;
  };
const F =
  (...names: string[]): Make =>
  async () => {
    const o = new THREE.Group();
    for (const n of names) for (const m of pack.entries.get(n)!.meshes) o.add(new THREE.Mesh(m));
    return o;
  };
/** Somebody in the middle of doing something. */
const S =
  (look: string, gun: string | null, what: string, t = 0.4, pitch = 0): Make =>
  async () => {
    await Promise.all([people.need([look]), gear.need(gun ? [gun, 'arrow'] : [])]);
    const a = people.get(look),
      m = clone(a.template),
      b = m.getObjectByName('body') as THREE.SkinnedMesh;
    b.frustumCulled = false;
    for (const [k, v] of a.fingers.grip) m.getObjectByName(k)?.quaternion.copy(v);
    const an = new Animator(a, m),
      c = an.carry;
    if (!gun) {
      an.play(what, 0);
      an.update(t);
      an.update(0.0001);
      return m;
    }
    const g = gear.get(gun),
      moving = what === 'walk' || what === 'run';
    c.hold = holdOf(gun);
    an.play(
      what === 'walk'
        ? 'jog'
        : what === 'run'
          ? 'sprint'
          : what === 'crouch'
            ? 'crouch'
            : what === 'sneak'
              ? 'crouchwalk'
              : what === 'kneel'
                ? 'kneel'
                : 'gunidle',
      0,
    );
    c.stance = what === 'walk' || what === 'run' || what === 'ready' ? what : 'aim';
    if (c.stance === 'aim') an.playUpper('aim', 0, 1, { hold: true });
    c.sighting = 1;
    c.speed = moving ? 5 : 0;
    an.aimWeight = c.stance === 'aim' ? 1 : 0;
    an.aimPitch = pitch;
    an.update(t);
    c.settle();
    an.update(0.0001);
    const w = new THREE.Mesh(g.lods[0]);
    w.position.copy(c.pos);
    w.quaternion.copy(c.rot);
    m.add(w);
    if (c.hold.style === 'bow') {
      const s = new BowString(g, w.material as THREE.Material),
        ar = new THREE.Mesh(gear.get('arrow').lods[0]);
      s.pull(c.nocked ? c.nock : -0.137);
      arrowAt(c.nock, ar.position);
      ar.visible = c.nocked;
      w.add(s, ar);
    }
    return m;
  };
/** Several things in one picture: what, x, y, z, turned, size. */
const M =
  (...parts: [Make, number, number, number, number?, number?][]): Make =>
  async () => {
    const o = new THREE.Group();
    for (const [make, x, y, z, ry = 0, s = 1] of parts) {
      const p = await make(),
        h = new THREE.Group();
      h.add(p);
      h.position.set(x, y, z);
      h.rotation.y = (ry * Math.PI) / 180;
      h.scale.setScalar(s);
      o.add(h);
    }
    return o;
  };
const GUN = { yaw: -90, line: 3.2, step: 0.006, crease: 62, scale: 420 };
const LOOKS: Record<string, Look> = {};
// a bow lies on its string: upright next to nothing of it would be left in a row of rifles
for (const id of Object.keys(WEAPONS)) if (id !== 'mg') LOOKS[id] = { make: G(id), ...GUN, roll: holdOf(id).style === 'bow' ? 90 : 0 };
Object.assign(LOOKS, {
  knife: { make: G('knife'), ...GUN, roll: 0 },
  spade: { make: G('spade'), ...GUN, yaw: 0, roll: -90 },
  // gadgets
  rush: {
    make: S('mulan', 'smg', 'run', 0.21),
    yaw: -90,
    line: 10,
    box: [54, 50, 88],
    paint: (g) => line(g, 'M4 30H26M0 46H18M4 62H20', 4.4),
  },
  frag: { make: G('frag'), yaw: -90, line: 13, step: 0.004, crease: 50, box: [50, 50, 92] },
  fireteam: {
    make: M(
      [S('trooper', 'rifle', 'ready', 0.4), 0, 0, 0.3],
      [S('trooper', 'rifle', 'ready', 1.4), -0.72, 0, 0],
      [S('trooper', 'rifle', 'ready', 2.4), 0.72, 0, 0],
    ),
    yaw: 0,
    line: 10,
    crop: [0, 0, 1, 0.6],
    box: [50, 54, 100],
  },
  sensor: {
    paint: (g) => {
      turned(g, 50, 60, 0, 1, () => {
        shape(g, 'M-3 -34H3V26L0 38L-3 26Z');
        shape(g, 'M-3 -34L-13 -44V-24L-3 -14ZM3 -34L13 -44V-24L3 -14Z');
        for (const r of [24, 40])
          for (const k of [0, Math.PI]) {
            g.lineWidth = 6;
            g.beginPath();
            g.arc(0, 6, r, k - 0.72, k + 0.72);
            g.stroke();
          }
      });
    },
  },
  smoke: {
    make: G('smoke'),
    yaw: -90,
    line: 12,
    step: 0.004,
    box: [26, 64, 62],
    paint: (g) => {
      cut(g, () => (g.fillRect(8, 54, 40, 3.4), g.fillRect(8, 80, 40, 3.4)));
      for (const [x, y, r] of [
        [46, 27, 12],
        [62, 20, 17],
        [80, 31, 15],
        [66, 38, 15],
        [84, 50, 11],
        [50, 40, 8],
      ]) {
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
      }
      cut(g, () => {
        g.lineWidth = 3.4;
        g.beginPath();
        g.arc(66, 34, 11, 2.6, 5.4);
        g.stroke();
      });
    },
  },
  mortar: {
    paint: (g) => {
      turned(g, 26, 30, -14, 1.02, () => bomb(g));
      turned(g, 73, 25, -14, 1.02, () => bomb(g));
      turned(g, 51, 58, -14, 1.02, () => bomb(g));
      shape(g, 'M10 90H90V96H10Z');
    },
  },
  charge: { make: G('satchel'), yaw: 30, pitch: 24, line: 12, step: 0.004, crease: 40, box: [50, 50, 90] },
  flash: {
    paint: (g) => {
      shape(g, 'M33 30H67V94H33Z');
      shape(g, 'M29 26H71V34H29ZM29 90H71V98H29Z');
      shape(g, 'M41 6H59V24H41Z');
      line(g, 'M59 10H70L78 46', 5);
      cut(g, () => {
        for (const y of [44, 57, 70, 82])
          for (const x of [42, 50, 58]) {
            g.beginPath();
            g.arc(x, y, 3.1, 0, 7);
            g.fill();
          }
        g.fillRect(28, 35.4, 44, 2.4);
      });
    },
  },
  strafe: { make: F('jet'), yaw: 0, pitch: 90, roll: -38, line: 9, step: 0.3, box: [50, 50, 96] },
  line: {
    paint: (g) => {
      turned(g, 58, 42, 42, 1, () => {
        line(g, 'M0 -34V10M0 10C-4 22-22 20-22 2M0 10C4 22 22 20 22 2', 6.4);
        shape(g, 'M-22 -8L-15 6H-29ZM22 -8L29 6H15Z');
        line(g, 'M0 14V64', 3.6);
      });
      g.lineWidth = 5;
      g.beginPath();
      g.arc(82.6, 14.6, 5.4, 0, 7);
      g.stroke();
    },
  },
  brace: { make: S('nemo', 'heavy', 'aim', 0.4), yaw: -90, line: 10, crop: [0, 0, 1, 0.66], box: [50, 54, 100] },
  missile: { make: G('missile'), yaw: -90, roll: -48, line: 9, box: [50, 50, 100] },
  ghost: { make: S('drac', 'smg', 'sneak', 0.3), yaw: -90, line: 10, box: [50, 50, 96], fade: true },
  blood: {
    paint: (g) => {
      line(g, 'M50 12V4M42 4H58', 5);
      shape(g, 'M30 12H70L76 20V66L62 78H38L24 66V20Z');
      line(g, 'M50 76V96', 5);
      cut(g, () => {
        shape(g, 'M45 26H55V37H66V47H55V58H45V47H34V37H45Z');
      });
    },
  },
  blackout: {
    paint: (g) => {
      shape(g, 'M50 8C31 8 19 22 19 38C19 52 31 58 35 72H65C69 58 81 52 81 38C81 22 69 8 50 8Z');
      shape(g, 'M36 76H64V82H36ZM39 86H61V92H39Z');
      cut(g, () => line(g, 'M8 90L92 6', 15));
      line(g, 'M10 88L90 8', 6);
    },
  },
  claymore: { make: G('claymore'), yaw: 24, pitch: 10, line: 12, step: 0.004, crease: 45, box: [50, 50, 96] },
  cold: {
    paint: (g) => {
      for (let i = 0; i < 6; i++)
        turned(g, 50, 50, i * 60, 1, () => line(g, 'M0 0V-45M0 -20L-11 -31M0 -20L11 -31M0 -33L-8 -41M0 -33L8 -41', 5.6));
    },
  },
  overwatch: { make: S('frost', 'sniper', 'crouch', 0.4), yaw: -90, line: 10, box: [50, 52, 100] },
  ram: {
    make: S('henry', null, 'sprint', 0.1),
    yaw: -90,
    line: 10,
    box: [40, 50, 92],
    paint: (g) => {
      shape(g, 'M86 4H93V96H86Z');
      line(g, 'M70 16L80 24M72 84L80 76', 4.6);
    },
  },
  shield: { make: F('barricade'), yaw: 28, pitch: 12, line: 12, box: [50, 50, 92] },
  barrage: {
    paint: (g) => {
      const burst = (x: number, y: number, s: number) =>
        turned(g, x, y, 0, s, () => shape(g, 'M-30 0L-19 -11L-26 -29L-10 -21L-4 -46L5 -22L23 -33L17 -13L32 0Z'));
      burst(19, 82, 0.6);
      burst(47, 82, 0.86);
      shape(g, 'M4 86H96V92H4Z');
      turned(g, 79, 50, -16, 1.2, () => bomb(g));
    },
  },
  sandbags: { make: F('nest'), yaw: 20, pitch: 14, line: 11, box: [50, 50, 100] },
  post: { make: F('post_base', 'post_gun'), yaw: -64, pitch: 8, line: 10, box: [50, 50, 100] },
  firebreak: {
    paint: (g) => {
      turned(g, 20, 63, 0, 0.56, () => flame(g));
      turned(g, 80, 63, 0, 0.56, () => flame(g));
      cut(g, () => turned(g, 48, 49, 0, 1, () => flame(g)));
      turned(g, 48, 49, 0, 0.86, () => flame(g));
      shape(g, 'M4 93H96V98H4Z');
    },
  },
  lift: {
    make: F('lifter'),
    yaw: 32,
    pitch: -24,
    line: 10,
    crop: [0, 0, 1, 0.74],
    box: [50, 34, 100],
    paint: (g) => shape(g, 'M50 62L68 80H56V98H44V80H32Z'),
  },
  hunter: { make: F('hunter'), yaw: 40, pitch: 58, line: 10, box: [50, 50, 98] },
  gunship: { make: M([F('heli'), 0, 0, 0], [F('rotor'), 0, 3.66, -0.1, 24]), yaw: -90, pitch: 5, line: 10, step: 0.12, box: [50, 50, 100] },
  chute: {
    make: G('parachute'),
    yaw: 0,
    line: 10,
    crop: [0, 0, 1, 0.3],
    box: [50, 24, 96],
    paint: (g) => (line(g, 'M6 30L47 80M94 30L53 80M30 20L49 80M70 20L51 80', 2.6), shape(g, 'M44 78H56V96H44Z')),
  },
  // what one carries
  mini: { make: F('plates'), yaw: 24, pitch: 22, line: 12, box: [50, 50, 96] },
  big: {
    make: F('vest'),
    yaw: 0,
    line: 12,
    box: [50, 50, 96],
    paint: (g) => cut(g, () => (g.fillRect(22, 41, 56, 3), g.fillRect(22, 49, 56, 3)) as unknown as void),
  },
  med: {
    make: F('aidkit'),
    yaw: 0,
    pitch: 0,
    line: 0,
    box: [50, 50, 96],
    paint: (g) => cut(g, () => shape(g, 'M44 38H56V51H69V63H56V76H44V63H31V51H44Z')),
  },
  bomb: { make: G('frag'), yaw: -90, line: 13, step: 0.004, crease: 50, box: [50, 50, 92] },
  wood: { make: F('timber'), yaw: 34, pitch: 28, line: 12, box: [50, 50, 100] },
  stone: {
    make: M([F('cement'), -0.02, 0, 0.02, 4], [F('cement'), 0.02, 0.15, -0.02, -7], [F('cement'), 0, 0.3, 0, 10]),
    yaw: 34,
    pitch: 20,
    line: 13,
    step: 0.012,
    box: [50, 50, 100],
  },
  metal: { make: F('iron'), yaw: 34, pitch: 28, line: 12, box: [50, 50, 100] },
  case: { make: G('case'), yaw: 28, pitch: 24, line: 11, box: [50, 50, 100] },
  cash: { make: F('cash'), yaw: 28, pitch: 30, line: 12, box: [50, 50, 96] },
  // signs on the map and in the interface
  task: {
    paint: (g) => (
      shape(g, 'M50 6L94 50L50 94L6 50Z'),
      cut(g, () => shape(g, 'M50 24L76 50L50 76L24 50Z')),
      shape(g, 'M50 38L62 50L50 62L38 50Z')
    ),
  },
  camp: { paint: (g) => (shape(g, 'M50 6L94 50L50 94L6 50Z'), cut(g, () => shape(g, 'M46 28H54V56H46ZM46 63H54V71H46Z'))) },
  leader: {
    paint: (g) => {
      shape(g, 'M50 4L96 50L50 96L4 50Z');
      cut(g, () => shape(g, 'M50 26L55.6 42.3L72.8 42.6L59 52.9L64.1 69.4L50 59.5L35.9 69.4L41 52.9L27.2 42.6L44.4 42.3Z'));
    },
  },
  relay: {
    paint: (g) => {
      line(g, 'M50 40L30 94M50 40L70 94M37 74H63', 6.4);
      g.beginPath();
      g.arc(50, 34, 8, 0, 7);
      g.fill();
      for (const r of [20, 34])
        for (const k of [0, Math.PI]) {
          g.lineWidth = 6.4;
          g.beginPath();
          g.arc(50, 34, r, k - 0.8, k + 0.8);
          g.stroke();
        }
    },
  },
  store: {
    paint: (g) => (shape(g, 'M10 26L50 8L90 26V74L50 92L10 74Z'), cut(g, () => line(g, 'M10 28L50 46L90 28M50 46V94M30 18L70 36', 5))),
  },
  place: { paint: (g) => (g.beginPath(), g.arc(50, 50, 20, 0, 7), g.fill()) },
  friend: { paint: (g) => shape(g, 'M50 8L84 90L50 72L16 90Z') },
  foe: { paint: (g) => shape(g, 'M50 14L86 50L50 86L14 50Z') },
  talk: { paint: (g) => (shape(g, 'M10 14H90V68H52L32 90V68H10Z'), cut(g, () => shape(g, 'M24 28H76V36H24ZM24 46H60V54H24Z'))) },
  drop: {
    paint: (g) => (
      shape(g, 'M50 6C24 6 8 22 6 44H94C92 22 76 6 50 6Z'),
      line(g, 'M9 44L42 70M91 44L58 70M50 44V68', 4),
      shape(g, 'M34 68H66V94H34Z')
    ),
  },
  exfil: {
    paint: (g) => {
      g.lineWidth = 8;
      g.beginPath();
      g.arc(50, 50, 40, 0, 7);
      g.stroke();
      shape(g, 'M33 28H43V45H57V28H67V72H57V55H43V72H33Z');
    },
  },
  pin: {
    paint: (g) => (
      shape(g, 'M50 96C38 74 20 60 20 38C20 20 33 8 50 8C67 8 80 20 80 38C80 60 62 74 50 96Z'),
      cut(g, () => (g.beginPath(), g.arc(50, 38, 12, 0, 7), g.fill()))
    ),
  },
  bed: {
    paint: (g) => (
      shape(g, 'M6 22H14V56H94V82H86V70H14V82H6ZM40 34H84C90 34 94 38 94 44V50H40Z'),
      g.beginPath(),
      g.arc(27, 42, 9, 0, 7),
      g.fill()
    ),
  },
  head: {
    make: S('trooper', null, 'idle', 0.4),
    yaw: -90,
    line: 0,
    crop: [0.1, 0, 0.9, 0.165],
    box: [58, 50, 100],
    paint: (g) => {
      cut(g, () => g.fillRect(0, 42, 100, 13));
      shape(g, 'M2 46H40V51H2Z');
      shape(g, 'M88 48.5L74 42V55Z');
    },
  },
  fall: { paint: (g) => (shape(g, 'M42 8H58V54H76L50 82L24 54H42Z'), shape(g, 'M10 88H90V95H10Z')) },
  person: {
    paint: (g) => (g.beginPath(), g.arc(50, 24, 16, 0, 7), g.fill(), shape(g, 'M22 94V62C22 52 30 46 40 46H60C70 46 78 52 78 62V94Z')),
  },
  lock: {
    paint: (g) => (
      shape(g, 'M20 44H80V92H20Z'),
      line(g, 'M32 46V30C32 20 40 13 50 13C60 13 68 20 68 30V46', 9),
      cut(g, () => shape(g, 'M46 58H54V78H46Z'))
    ),
  },
  check: { paint: (g) => line(g, 'M14 54L40 80L88 24', 12) },
  next: { paint: (g) => line(g, 'M34 14L70 50L34 86', 11) },
  shut: { paint: (g) => line(g, 'M18 18L82 82M82 18L18 82', 10) },
  mark: {
    paint: (g) => {
      // the diagram in the margin of every military map: true, grid and magnetic north
      line(g, 'M50 96V22M50 96L22 22M50 96L76 26', 5.6);
      shape(g, 'M50 1L52.9 9.9L62.4 9.9L54.7 15.5L57.6 24.5L50 19L42.4 24.5L45.3 15.5L37.6 9.9L47.1 9.9Z');
      shape(g, 'M77 14L80 36L69 32Z');
    },
  },
} satisfies Record<string, Look>);

// ------------------------------------------------------------------ drawing one
const normals = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
normals.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace('diffuseColor.a )', 'gl_FragCoord.z )');
};
const px = (rt: THREE.WebGLRenderTarget, w: number, h: number) => {
  const a = new Float32Array(w * h * 4);
  r.readRenderTargetPixels(rt, 0, 0, w, h, a);
  return a;
};
export interface Icon {
  /** size of the picture */ w: number;
  h: number;
  /** the shape */ d: string;
}
const soft = (v: Float32Array, w: number, h: number, s: number) => {
  const n = Math.ceil(s * 2.6),
    k = Array.from({ length: n * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - n) / s) ** 2)),
    sum = k.reduce((a, b) => a + b),
    t = new Float32Array(v.length),
    o = new Float32Array(v.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let q = 0;
      for (let i = -n; i <= n; i++) q += v[y * w + Math.max(0, Math.min(w - 1, x + i))] * k[i + n];
      t[y * w + x] = q / sum;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let q = 0;
      for (let i = -n; i <= n; i++) q += t[Math.max(0, Math.min(h - 1, y + i)) * w + x] * k[i + n];
      o[y * w + x] = q / sum;
    }
  return o;
};
const area = (l: P[]) => {
  let s = 0;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) s += l[j][0] * l[i][1] - l[i][0] * l[j][1];
  return Math.abs(s / 2);
};
/** The picture of a model with its lines cut out, and how many pixels a metre has. */
async function model(L: Look) {
  const o = await L.make!(),
    top = new THREE.Group(),
    scene = new THREE.Scene(),
    rad = Math.PI / 180;
  top.add(o);
  // turned in front of a camera that looks along −z
  const turn = new THREE.Matrix4()
    .makeRotationZ((L.roll ?? 0) * rad)
    .multiply(new THREE.Matrix4().makeRotationX((L.pitch ?? 0) * rad))
    .multiply(new THREE.Matrix4().makeRotationY((L.yaw ?? 0) * rad));
  if (L.yaw === -90) turn.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  top.applyMatrix4(turn);
  scene.add(top);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3(),
    v = new THREE.Vector3();
  o.traverse((c) => {
    const m = c as THREE.SkinnedMesh;
    if (!m.isMesh || !m.visible) return;
    m.skeleton?.update();
    const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      m.getVertexPosition(i, v);
      box.expandByPoint(v.applyMatrix4(m.matrixWorld));
    }
  });
  const c = L.crop ?? [0, 0, 1, 1],
    sx = box.max.x - box.min.x,
    sy = box.max.y - box.min.y,
    x0 = box.min.x + sx * c[0],
    x1 = box.min.x + sx * c[2],
    y1 = box.max.y - sy * c[1],
    y0 = box.max.y - sy * c[3],
    size = Math.max(x1 - x0, y1 - y0),
    res = 1500,
    pad = 24,
    k = res / size,
    w = Math.ceil((x1 - x0) * k) + pad * 2,
    h = Math.ceil((y1 - y0) * k) + pad * 2,
    m = pad / k,
    deep = box.max.z - box.min.z + 0.02,
    cam = new THREE.OrthographicCamera(x0 - m, x1 + m, y1 + m, y0 - m, 0, deep);
  cam.position.z = box.max.z + 0.01;
  cam.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  scene.overrideMaterial = normals;
  r.setRenderTarget(rt);
  r.setClearColor(0, 0);
  r.clear();
  r.render(scene, cam);
  const a = px(rt, w, h);
  rt.dispose();
  // edges: a step in depth, or a crease
  const mask = new Float32Array(w * h),
    edge = new Uint8Array(w * h),
    step = L.step ?? size * 0.02,
    crease = Math.cos((L.crease ?? 58) * rad);
  const at = (x: number, y: number) => ((h - 1 - y) * w + x) * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = a[at(x, y) + 3] > 0 || a[at(x, y)] > 0 ? 1 : 0;
  const d = 2;
  for (let y = d; y < h - d; y++)
    for (let x = d; x < w - d; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      for (const [dx, dy] of [
        [d, 0],
        [0, d],
      ]) {
        const p = at(x - dx, y - dy),
          n = at(x + dx, y + dy),
          c = at(x, y);
        if (!mask[(y - dy) * w + x - dx] || !mask[(y + dy) * w + x + dx]) continue;
        const bend = Math.abs(a[p + 3] + a[n + 3] - 2 * a[c + 3]) * deep;
        let dot = 0;
        for (let q = 0; q < 3; q++) dot += (a[p + q] * 2 - 1) * (a[n + q] * 2 - 1);
        if (bend > step || dot < crease) edge[i] = 1;
      }
    }
  // specks are not lines
  const seen = new Uint8Array(w * h),
    least = (L.line ?? 6) * 7;
  for (let i = 0; i < edge.length; i++) {
    if (!edge[i] || seen[i]) continue;
    const list = [i];
    seen[i] = 1;
    let lx = w,
      hx = 0,
      ly = h,
      hy = 0;
    for (let n = 0; n < list.length; n++) {
      const x = list[n] % w,
        y = (list[n] / w) | 0;
      lx = Math.min(lx, x);
      hx = Math.max(hx, x);
      ly = Math.min(ly, y);
      hy = Math.max(hy, y);
      for (let b = -1; b <= 1; b++)
        for (let e = -1; e <= 1; e++) {
          const j = (y + b) * w + x + e;
          if (edge[j] && !seen[j]) {
            seen[j] = 1;
            list.push(j);
          }
        }
    }
    if (Math.hypot(hx - lx, hy - ly) < least * 1.4) for (const j of list) edge[j] = 0;
  }
  const wide = ((L.line ?? 6) * res) / 1000 / 2,
    n = Math.ceil(wide),
    cut = new Float32Array(mask);
  if (L.line)
    for (let y = n; y < h - n; y++)
      for (let x = n; x < w - n; x++)
        if (edge[y * w + x])
          for (let b = -n; b <= n; b++) for (let e = -n; e <= n; e++) if (b * b + e * e <= wide * wide) cut[(y + b) * w + x + e] = 0;
  return { cut, w, h, pad, k, wide };
}
/** Shapes along the edge of a picture, in the units the icon is kept in. */
function outline(v: Float32Array, w: number, h: number, pad: number, unit: number, blur: number, small: number, e: number) {
  let out = '';
  for (const l of trace(soft(v, w, h, blur), w, h, 0.5)) {
    const s = l.map(([x, y]): P => [(x - pad) * unit, (y - pad) * unit]);
    if (area(s) < small) continue;
    const t = thin(s, e);
    let px = 0,
      py = 0;
    t.slice(0, -1).forEach((p, i) => {
      const X = Math.round(p[0]),
        Y = Math.round(p[1]);
      out += i ? `${i === 1 ? 'l' : X - px < 0 ? '' : ' '}${X - px}${Y - py < 0 ? '' : ' '}${Y - py}` : `M${X} ${Y}`;
      px = X;
      py = Y;
    });
    out += 'z';
  }
  return out;
}
const N = 1200;
async function draw(L: Look): Promise<Icon> {
  const m = L.make ? await model(L) : null;
  if (L.scale) {
    const u = (L.scale / m!.k) * 10;
    return {
      w: Math.round((m!.w - m!.pad * 2) * u),
      h: Math.round((m!.h - m!.pad * 2) * u),
      d: outline(m!.cut, m!.w, m!.h, m!.pad, u, Math.max(1.4, m!.wide * 0.55), 600, 3.2),
    };
  }
  // everything in one square of a hundred
  const c = new OffscreenCanvas(N, N),
    g = c.getContext('2d', { willReadFrequently: true })! as unknown as Ctx,
    blur = Math.max(1.6, ((L.line ?? 6) / 2) * 0.7);
  if (m) {
    const t = new OffscreenCanvas(m.w, m.h),
      q = t.getContext('2d')!,
      d = q.createImageData(m.w, m.h),
      s = soft(m.cut, m.w, m.h, 1.2);
    for (let i = 0; i < s.length; i++) {
      const x = i % m.w,
        u = x / m.w;
      // comes apart to the left: ever thinner slices
      const gone = L.fade && u < 0.62 && (u * 19) % 1 > 0.25 + u * 1.15;
      d.data[i * 4 + 3] = gone ? 0 : s[i] * 255;
    }
    q.putImageData(d, 0, 0);
    const [bx, by, bs] = L.box ?? [50, 50, 100],
      f = ((bs / 100) * N) / (Math.max(m.w, m.h) - m.pad * 2);
    g.imageSmoothingQuality = 'high';
    g.drawImage(t, (bx / 100) * N - (m.w * f) / 2, (by / 100) * N - (m.h * f) / 2, m.w * f, m.h * f);
  }
  g.scale(N / 100, N / 100);
  g.fillStyle = g.strokeStyle = '#fff';
  L.paint?.(g);
  const px = g.getImageData(0, 0, N, N).data,
    pad = 30,
    W = N + pad * 2,
    v = new Float32Array(W * W);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) v[(y + pad) * W + x + pad] = px[(y * N + x) * 4 + 3] / 255;
  return { w: 1000, h: 1000, d: outline(v, W, W, pad, 1000 / N, blur, 260, 2.4) };
}

const icons: Record<string, Icon> = {},
  page = document.getElementById('out')!;
for (const id of only ?? Object.keys(LOOKS)) {
  if (!LOOKS[id]) throw new Error(`no such icon: ${id}`);
  const i = (icons[id] = await draw(LOOKS[id])),
    s = LOOKS[id].scale ? 0.05 : Number(q.get('s') ?? 0.11),
    f = document.createElement('figure');
  f.innerHTML = `<svg width="${i.w * s}" height="${i.h * s}" viewBox="0 0 ${i.w} ${i.h}"><path fill-rule="evenodd" d="${i.d}"/></svg>${id} ${(i.d.length / 1024).toFixed(1)}K`;
  page.append(f);
}
Object.assign(globalThis, { ready: true, icons, signs: Object.keys(LOOKS).filter((k) => !LOOKS[k].make) });
