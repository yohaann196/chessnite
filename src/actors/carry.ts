import * as THREE from 'three';
import type { Hold, LeftHand } from './holds';
import { BI, BONES, type RestPose } from './rig';

/**
 * Holding a weapon with both hands. The weapon is placed first, by the shoulder, the line of sight and what the body
 * is doing. Then the arms are bent so that the palms lie where they belong on it. Everything here is in the space of
 * the character: +z ahead, +y up, +x to the left.
 */
const V = THREE.Vector3,
  Q = THREE.Quaternion;
type Vec = THREE.Vector3;
type Quat = THREE.Quaternion;
const rad = Math.PI / 180;
const PARENT: Partial<Record<(typeof BONES)[number], (typeof BONES)[number]>> = {
  spine_01: 'pelvis',
  spine_02: 'spine_01',
  spine_03: 'spine_02',
  neck_01: 'spine_03',
  Head: 'neck_01',
  clavicle_l: 'spine_03',
  upperarm_l: 'clavicle_l',
  lowerarm_l: 'upperarm_l',
  hand_l: 'lowerarm_l',
  clavicle_r: 'spine_03',
  upperarm_r: 'clavicle_r',
  lowerarm_r: 'upperarm_r',
  hand_r: 'lowerarm_r',
};
const CHAIN = (['pelvis', ...Object.keys(PARENT)] as (typeof BONES)[number][]).map(
  (b) => [BI[b], PARENT[b] ? BI[PARENT[b]!] : -1] as const,
);

/** Where a palm lies and how the hand is turned from its rest pose. */
interface Palm {
  p: Vec;
  q: Quat;
}
const palm = (): Palm => ({ p: new V(), q: new Q() });
const m4 = new THREE.Matrix4(),
  X = new V(),
  Y = new V(),
  Z = new V(),
  t1 = new V(),
  t2 = new V(),
  t3 = new V(),
  t4 = new V(),
  t5 = new V(),
  q1 = new Q(),
  q2 = new Q(),
  q3 = new Q(),
  q4 = new Q(),
  e1 = new THREE.Euler();

/** Turn of a hand whose knuckles point along `fwd` and whose palm looks along `face`. */
function handTurn(side: 1 | -1, fwd: Vec, face: Vec, out: Quat) {
  // at rest: left hand along +x, right hand along -x, palms down
  X.copy(fwd).normalize();
  Y.copy(face).addScaledVector(X, -face.dot(X)).normalize();
  if (side > 0) {
    // rest basis: fwd +x, palm -y
    Z.crossVectors(Y, X); // across
    m4.makeBasis(X, t5.copy(Y).negate(), Z);
  } else {
    Z.crossVectors(X, Y);
    m4.makeBasis(t5.copy(X).negate(), t4.copy(Y).negate(), Z);
  }
  return out.setFromRotationMatrix(m4);
}
/** from the wrist to the middle of the palm, in the rest pose of each hand */
const PALM_L = new V(0.078, -0.024, 0.004),
  PALM_R = new V(-0.078, -0.024, 0.004);

const set = (o: Palm, p: [number, number, number], side: 1 | -1, fwd: [number, number, number], face: [number, number, number]) => {
  o.p.set(...p);
  handTurn(side, t1.set(...fwd), t2.set(...face), o.q);
  return o;
};
const LEFT: Record<LeftHand, { fwd: [number, number, number]; face: [number, number, number]; off: [number, number, number] }> = {
  handle: { fwd: [-0.74, -0.05, 0.67], face: [-0.67, 0, -0.74], off: [0.012, 0, -0.014] },
  under: { fwd: [-0.72, 0.1, 0.68], face: [-0.16, 0.98, 0], off: [0.004, -0.006, 0] },
  cup: { fwd: [-0.66, -0.3, 0.7], face: [-0.76, 0.1, -0.62], off: [0.012, 0, 0.012] },
  free: { fwd: [0, -1, 0], face: [-1, 0, 0], off: [0, 0, 0] },
};

export type Stance = 'aim' | 'ready' | 'walk' | 'run' | 'none';
interface Pose {
  /** from the bottom of the neck */ p: [number, number, number];
  /** degrees: down, to the left, left side up */ r: [number, number, number];
  /** the butt stays in the shoulder: `p` is then where the butt goes */ butt?: boolean;
}
const POSES: Record<Hold['style'], Record<'aim' | 'ready' | 'walk' | 'run', Pose>> = {
  long: {
    aim: { p: [-0.088, -0.028, 0.062], r: [0, 0, 0], butt: true },
    ready: { p: [-0.12, -0.075, 0.05], r: [40, 17, -6], butt: true },
    walk: { p: [-0.15, -0.33, 0.17], r: [24, 50, -14] },
    run: { p: [-0.16, -0.31, 0.2], r: [20, 60, -16] },
  },
  short: {
    aim: { p: [-0.08, -0.03, 0.09], r: [0, 0, 0], butt: true },
    ready: { p: [-0.12, -0.1, 0.06], r: [44, 20, -6], butt: true },
    walk: { p: [-0.13, -0.33, 0.21], r: [26, 48, -12] },
    run: { p: [-0.14, -0.3, 0.24], r: [16, 56, -14] },
  },
  pistol: {
    aim: { p: [-0.012, 0.086, 0.5], r: [0, 0, 0] },
    ready: { p: [-0.03, -0.3, 0.3], r: [46, 8, 0] },
    walk: { p: [-0.05, -0.3, 0.27], r: [50, 16, 0] },
    run: { p: [-0.17, -0.2, 0.26], r: [-24, 14, 0] },
  },
  bow: {
    aim: { p: [-0.025, 0.012, 0.8], r: [0, 0, 0] },
    ready: { p: [0.12, -0.4, 0.47], r: [32, 24, -48] },
    walk: { p: [0.27, -0.56, 0.2], r: [22, 4, -26] },
    run: { p: [0.3, -0.5, 0.18], r: [8, 0, -20] },
  },
  side: {
    aim: { p: [-0.2, -0.3, 0.3], r: [0, 0, 0] },
    ready: { p: [-0.26, -0.5, 0.1], r: [60, 0, 0] },
    walk: { p: [-0.26, -0.5, 0.1], r: [60, 0, 0] },
    run: { p: [-0.26, -0.5, 0.1], r: [60, 0, 0] },
  },
};
/** how far the chest turns away from the target, radians */
const TURN: Record<Hold['style'], number> = { long: -0.42, short: -0.34, pistol: 0.05, bow: -1.12, side: 0 };

type Spot = 'gun' | 'well' | 'low' | 'pouch' | 'top' | 'box' | 'front' | 'port';
type Keys = [number, Spot][];
const MOVES: Record<Hold['reload'], Keys> = {
  mag: [
    [0, 'gun'],
    [0.12, 'well'],
    [0.24, 'low'],
    [0.4, 'pouch'],
    [0.47, 'pouch'],
    [0.61, 'low'],
    [0.7, 'well'],
    [0.75, 'well'],
    [0.86, 'top'],
    [0.9, 'top'],
    [1, 'gun'],
  ],
  shells: [
    [0, 'gun'],
    [0.12, 'pouch'],
    [0.24, 'port'],
    [0.34, 'pouch'],
    [0.46, 'port'],
    [0.56, 'pouch'],
    [0.68, 'port'],
    [0.77, 'pouch'],
    [0.88, 'port'],
    [1, 'gun'],
  ],
  belt: [
    [0, 'gun'],
    [0.1, 'top'],
    [0.18, 'top'],
    [0.28, 'box'],
    [0.42, 'pouch'],
    [0.5, 'pouch'],
    [0.64, 'box'],
    [0.7, 'box'],
    [0.8, 'top'],
    [0.9, 'top'],
    [1, 'gun'],
  ],
  drum: [
    [0, 'gun'],
    [0.1, 'port'],
    [0.2, 'pouch'],
    [0.32, 'port'],
    [0.42, 'pouch'],
    [0.54, 'port'],
    [0.64, 'pouch'],
    [0.76, 'port'],
    [0.86, 'port'],
    [1, 'gun'],
  ],
  tubes: [
    [0, 'gun'],
    [0.16, 'pouch'],
    [0.36, 'front'],
    [0.46, 'front'],
    [0.6, 'pouch'],
    [0.78, 'front'],
    [0.86, 'front'],
    [1, 'gun'],
  ],
  quiver: [
    [0, 'gun'],
    [1, 'gun'],
  ],
  side: [
    [0, 'gun'],
    [1, 'gun'],
  ],
};
const ease = (x: number) => x * x * (3 - 2 * x);
/** A blow at arm's length: when, where the weapon is from the bottom of the neck, how it is turned, how far the chest is. */
type Blow = [t: number, p: [number, number, number], r: [number, number, number], turn: number][];
/** the butt comes round from the right */
const BUTT: Blow = [
  [0.13, [-0.23, -0.27, 0.1], [-46, 48, 8], -0.6],
  [0.33, [-0.06, -0.1, 0.47], [-16, 128, 4], 0.5],
  [0.47, [0.08, -0.13, 0.44], [-10, 152, 0], 0.62],
];
const BLOWS: Record<Hold['style'], Blow> = {
  long: BUTT,
  short: BUTT,
  pistol: [
    [0.13, [-0.24, -0.1, 0.02], [-52, 10, 0], -0.55],
    [0.33, [-0.02, 0.0, 0.58], [6, 24, 30], 0.35],
    [0.47, [0.06, -0.08, 0.52], [24, 34, 36], 0.42],
  ],
  // the riser of the bow, held across
  bow: [
    [0.13, [0.2, -0.14, 0.14], [-12, 10, -52], 0.4],
    [0.33, [0.02, -0.04, 0.68], [0, -8, -84], -0.4],
    [0.47, [0.0, -0.08, 0.64], [6, -14, -88], -0.45],
  ],
  side: [
    [0.13, [-0.24, -0.1, 0.02], [-52, 10, 0], -0.55],
    [0.33, [-0.02, 0.0, 0.58], [6, 24, 30], 0.35],
    [0.47, [0.06, -0.08, 0.52], [24, 34, 36], 0.42],
  ],
};
const damp = (dt: number, k: number) => 1 - Math.exp(-dt * k);

export class Carry {
  hold: Hold | null = null;
  stance: Stance = 'none';
  /** degrees of what is asked for, relative to the body */ aimYaw = 0;
  aimPitch = 0;
  /** 0–1: cheek on the stock */ sighting = 0;
  /** 0–1 while reloading, otherwise below 0 */ reload = -1;
  /** 0–1 during a blow with the weapon, otherwise below 0 */ blow = -1;
  /** 0–1 how far the string is drawn */ draw = 0;
  /** seconds since the last shot */ since = 9;
  /** seconds the bolt or the next arrow takes */ cycle = 0.8;
  /** 0–1: how much each arm belongs to the weapon */ wantR = 1;
  wantL = 1;
  /** hand at the radio on the shoulder */ radio = false;
  /** phase of the stride, 0–1 */ stride = 0;
  speed = 0;
  /** the weapon in the space of the character */
  readonly pos = new V();
  readonly rot = new Q();
  /** where the string is, metres behind the grip of a bow */ nock = -0.137;
  /** the right hand has the next arrow */ nocked = true;
  /** turn of the chest, read by the animator before the arms are solved */ turn = 0;
  /** weight of the aiming stance */ aimed = 0;

  private w = { aim: 0, ready: 1, walk: 0, run: 0 };
  private wR = 0;
  private wL = 0;
  private wRadio = 0;
  private kz = 0;
  private ku = 0;
  private ks = 0;
  private kr = 0;
  private lagY = 0;
  private lagP = 0;
  /** how far the bow is pushed out */ private ext = 0;
  private t = Math.random() * 10;
  private fresh = true;
  private wq: Quat[] = BONES.map(() => new Q());
  private wp: Vec[] = BONES.map(() => new V());
  private lens: { up: number; low: number }[];
  private rHand = palm();
  private lHand = palm();
  private ka = palm();
  private kb = palm();

  constructor(
    private bones: THREE.Object3D[],
    private rest: RestPose,
  ) {
    this.lens = (['l', 'r'] as const).map((s) => ({
      up: bones[BI[`lowerarm_${s}`]].position.length(),
      low: bones[BI[`hand_${s}`]].position.length(),
    }));
  }
  /** A shot pushes the weapon back, up and a little to one side. */
  kick(power: number) {
    this.kz = Math.min(0.09, this.kz + 0.012 + power * 0.009);
    this.ku = Math.min(16, this.ku + 0.7 + power * 1.5);
    this.ks += (Math.random() - 0.5) * (0.6 + power * 0.7);
    this.kr += (Math.random() - 0.5) * (1 + power);
    this.since = 0;
  }
  /** Weights and springs: call before the body is posed. */
  advance(dt: number) {
    this.t += dt;
    this.since += dt;
    const s = this.stance === 'none' ? 'ready' : this.stance,
      k = this.fresh ? 1 : damp(dt, s === 'aim' ? 17 : 9);
    for (const n of ['aim', 'ready', 'walk', 'run'] as const) this.w[n] += ((s === n ? 1 : 0) - this.w[n]) * k;
    const on = this.hold && this.stance !== 'none' ? 1 : 0,
      ka = this.fresh ? 1 : damp(dt, 15);
    this.wR += (on * this.wantR - this.wR) * ka;
    this.wL += (on * this.wantL - this.wL) * ka;
    this.wRadio += ((this.radio ? 1 : 0) - this.wRadio) * damp(dt, 9);
    this.fresh = false;
    this.kz *= Math.exp(-dt * 13);
    this.ku *= Math.exp(-dt * 10);
    this.ks *= Math.exp(-dt * 11);
    this.kr *= Math.exp(-dt * 10);
    this.aimed = this.w.aim * on;
    const bow = this.hold?.style === 'bow';
    this.ext += ((this.draw > 0.02 || this.since < this.cycle * 0.3 ? 1 : 0) - this.ext) * (this.draw > 0.9 ? 1 : damp(dt, 9));
    this.turn = this.hold
      ? TURN[this.hold.style] * (this.w.aim * (bow ? 0.45 + 0.55 * this.ext : 1) + (bow ? 0.3 : 0.5) * this.w.ready) * on
      : 0;
    if (this.hold && on && this.blow >= 0) {
      const [a, b, k] = this.moment(BLOWS[this.hold.style]),
        from = a ? a[3] : this.turn;
      this.turn = from + ((b ? b[3] : this.turn) - from) * k;
    }
    const f = damp(dt, 10 - (this.hold?.mass ?? 0) * 5);
    this.lagY += (this.aimYaw - this.lagY) * f;
    this.lagP += (this.aimPitch - this.lagP) * f;
  }
  /** Between which two moments of a blow this is, and how far; nothing before the first and after the last. */
  private moment(l: Blow): [Blow[number] | null, Blow[number] | null, number] {
    const n = l.findIndex((q) => q[0] > this.blow),
      a = n < 0 ? l[l.length - 1] : (l[n - 1] ?? null),
      b = n < 0 ? null : l[n],
      from = a?.[0] ?? 0,
      k = Math.min(1, Math.max(0, (this.blow - from) / ((b?.[0] ?? 1) - from)));
    // drawn back and brought home gently, struck with full force
    return [a, b, a && b ? 1 - (1 - k) * (1 - k) : ease(k)];
  }
  /** Jump to the end of every blend, for still pictures and after being out of sight. */
  settle() {
    this.fresh = true;
    this.advance(0);
    this.lagY = this.aimYaw;
    this.lagP = this.aimPitch;
    this.wRadio = this.radio ? 1 : 0;
  }

  /** 0–1: how firmly the right and the left hand hold the weapon now */
  get grasp(): readonly [number, number] {
    return [this.wR, this.wL];
  }
  private world() {
    const { bones, wq, wp } = this;
    for (const [b, p] of CHAIN) {
      const o = bones[b];
      if (p < 0) {
        wq[b].copy(o.quaternion);
        wp[b].copy(o.position);
      } else {
        wq[b].multiplyQuaternions(wq[p], o.quaternion);
        wp[b].copy(o.position).applyQuaternion(wq[p]).add(wp[p]);
      }
    }
  }
  private around(b: number) {
    // the same for one arm after its shoulder has moved
    const o = this.bones[b],
      p = CHAIN.find((c) => c[0] === b)![1];
    this.wq[b].multiplyQuaternions(this.wq[p], o.quaternion);
    this.wp[b].copy(o.position).applyQuaternion(this.wq[p]).add(this.wp[p]);
  }

  /** Place the weapon and bend the arms. The body has its pose already. */
  solve() {
    const H = this.hold;
    if (!H || (this.wR < 0.004 && this.wL < 0.004)) {
      this.wRadio > 0.01 && this.onlyRadio();
      return;
    }
    this.world();
    const { wq, wp, w } = this,
      sp = BI.spine_03,
      N = t3.copy(wp[BI.neck_01]);
    // chest: how it is turned from standing upright
    const chest = q4.copy(this.rest.get('spine_03')!.q).invert().premultiply(wq[sp]);
    // the arms steady the weapon: it follows only part of how the chest rocks
    const follow = q3.identity().slerp(chest, 0.6);
    const st = this.stride * Math.PI * 2,
      bob = Math.min(1, this.speed / 6),
      breath = Math.sin(this.t * 1.6);
    const P = POSES[H.style];
    this.pos.set(0, 0, 0);
    let first = true,
      sum = 0;
    for (const n of ['ready', 'walk', 'run', 'aim'] as const) {
      const k = w[n];
      if (k < 0.002) continue;
      const o = P[n],
        q = q1,
        p = t1.set(...o.p);
      if (n === 'aim') {
        const lag = 0.16 + H.mass * 0.2;
        q.setFromEuler(
          e1.set(
            this.aimPitch + (this.lagP - this.aimPitch) * lag + (breath * 0.25 - this.ku * 0.55) * rad,
            this.aimYaw + (this.lagY - this.aimYaw) * lag + (Math.sin(this.t * 1.1) * 0.2 + this.ks) * rad,
            this.kr * rad,
            'YXZ',
          ),
        );
        p.y += (1 - this.sighting) * -0.022 + Math.abs(Math.sin(st)) * 0.006 * bob;
        p.z -= this.kz;
        // aimed positions turn with the line of sight, not with the chest
        if (o.butt) p.sub(t2.set(0, H.butt[1], H.butt[0]));
        if (H.style === 'pistol') p.y += 0.04 - H.sight;
        else if (H.style === 'bow') p.z -= (1 - this.ext) * 0.27;
        p.applyEuler(e1.set(this.aimPitch, this.aimYaw, 0, 'YXZ'));
      } else {
        const swing = n === 'run' ? 1 : n === 'walk' ? 0.6 : 0.25;
        q.setFromEuler(
          e1.set(
            (o.r[0] + breath * 0.7 + Math.cos(st * 2) * 3.4 * bob * swing - this.ku) * rad,
            (o.r[1] + Math.sin(st) * 5 * bob * swing + this.ks) * rad,
            (o.r[2] + Math.sin(st) * 3 * bob * swing) * rad,
            'YXZ',
          ),
        );
        if (o.butt) p.sub(t2.set(0, H.butt[1], H.butt[0]).applyQuaternion(q));
        p.y += breath * 0.003 + Math.cos(st * 2) * 0.011 * bob * swing;
        p.x += Math.sin(st) * 0.016 * bob * swing;
        p.z -= this.kz * 0.7;
        p.applyQuaternion(follow);
        q.premultiply(follow);
      }
      sum += k;
      if (first) {
        this.rot.copy(q);
        this.pos.copy(p);
        first = false;
      } else {
        this.rot.slerp(q, k / sum);
        this.pos.lerp(p, k / sum);
      }
    }
    if (this.blow >= 0 && this.blow < 1) {
      const [a, b, k] = this.moment(BLOWS[H.style]),
        put = (m: Blow[number] | null, q: Quat, o: Vec) => {
          if (!m) {
            q.copy(this.rot);
            o.copy(this.pos);
          } else {
            q.setFromEuler(e1.set(m[2][0] * rad, m[2][1] * rad, m[2][2] * rad, 'YXZ')).premultiply(follow);
            o.set(...m[1]).applyQuaternion(follow);
          }
        };
      put(a, q1, t1);
      put(b, q2, t2);
      this.rot.slerpQuaternions(q1, q2, k);
      this.pos.lerpVectors(t1, t2, k);
    }
    const r = this.reload;
    if (r >= 0 && r <= 1 && H.style !== 'bow') {
      // pulled in and tipped over, so that the free hand can reach
      const k = ease(Math.min(1, r / 0.1)) * ease(Math.min(1, (1 - r) / 0.12));
      const push = Math.sin(Math.min(1, Math.max(0, (r - 0.64) / 0.08)) * Math.PI) * k;
      q1.setFromEuler(
        e1.set((-13 - push * 4) * rad * k, 14 * rad * k, (H.reload === 'belt' ? 8 : H.style === 'pistol' ? 14 : 24) * rad * k, 'YXZ'),
      );
      this.rot.multiply(q1);
      t1.set(0.02, H.style === 'pistol' ? -0.12 : -0.055, H.style === 'pistol' ? -0.16 : -0.03).multiplyScalar(k);
      t1.y += push * 0.012;
      this.pos.add(t1.applyQuaternion(follow));
    }
    this.pos.add(N);

    if (H.style === 'bow') this.archer(H, N, chest);
    else {
      this.rightOnGrip(H, this.rHand);
      this.leftOnGun(H, this.lHand, N, chest);
    }
    if (this.wRadio > 0.01) {
      this.radioSpot(this.ka, N, chest);
      this.lHand.p.lerp(this.ka.p, this.wRadio);
      this.lHand.q.slerp(this.ka.q, this.wRadio);
    }
    this.arm(-1, this.rHand, this.wR, H);
    this.arm(1, this.lHand, Math.max(this.wL, this.wRadio), H);
  }
  private onlyRadio() {
    this.world();
    const N = t3.copy(this.wp[BI.neck_01]),
      chest = q4.copy(this.rest.get('spine_03')!.q).invert().premultiply(this.wq[BI.spine_03]);
    this.radioSpot(this.lHand, N, chest);
    this.arm(1, this.lHand, this.wRadio, null);
  }
  private radioSpot(o: Palm, N: Vec, chest: Quat) {
    set(o, [0.135, -0.1, 0.13], 1, [-0.32, 0.93, 0.1], [-0.15, -0.1, -1]);
    this.toChest(o, N, chest);
  }
  private toChest(o: Palm, N: Vec, chest: Quat) {
    o.p.applyQuaternion(chest).add(N);
    o.q.premultiply(chest);
  }
  private toWorld(o: Palm) {
    o.p.applyQuaternion(this.rot).add(this.pos);
    o.q.premultiply(this.rot);
  }
  private rightOnGrip(H: Hold, o: Palm) {
    const a = H.tilt * rad,
      s = Math.sin(a),
      c = Math.cos(a),
      // the hand comes from behind and a little from the outside
      y = 16 * rad;
    set(
      o,
      [-0.02, -0.04 * c - 0.012, -0.018 - 0.04 * s],
      -1,
      [Math.sin(y), -s * Math.cos(y), c * Math.cos(y)],
      [Math.cos(y), s * Math.sin(y), -c * Math.sin(y)],
    );
    o.p.add(t1.set(...H.hand));
    if (H.bolt && this.since < this.cycle && this.reload < 0) {
      // up, back, forward, down, and back to the grip
      const k = this.since / this.cycle,
        b = this.ka,
        [x, yy, z] = H.bolt,
        on = ease(Math.min(1, Math.max(0, (k - 0.12) / 0.16))) * ease(Math.min(1, Math.max(0, (0.94 - k) / 0.2))),
        lift = ease(Math.min(1, Math.max(0, (k - 0.26) / 0.1))) * ease(Math.min(1, Math.max(0, (0.76 - k) / 0.1))),
        back = ease(Math.min(1, Math.max(0, (k - 0.34) / 0.14))) * ease(Math.min(1, Math.max(0, (0.68 - k) / 0.14)));
      set(b, [x - 0.012, yy + lift * 0.034, z - 0.02 - back * 0.085], -1, [0.5, 0.1, 0.85], [0.75, -0.5, -0.4]);
      o.p.lerp(b.p, on);
      o.q.slerp(b.q, on);
    }
    this.toWorld(o);
  }
  private spot(H: Hold, s: Spot, o: Palm, N: Vec, chest: Quat) {
    const [wx, wy, wz] = H.well;
    switch (s) {
      case 'gun': {
        const [kind, x, y, z] = H.left,
          L = LEFT[kind];
        set(o, [x + L.off[0], y + L.off[1], z + L.off[2]], 1, L.fwd, L.face);
        break;
      }
      case 'well':
        set(o, [wx + 0.02, wy - 0.07, wz - 0.004], 1, [-0.55, 0.12, 0.82], [-0.86, 0.12, -0.5]);
        break;
      case 'low':
        set(o, [wx + 0.06, wy - 0.22, wz - 0.04], 1, [-0.55, 0.3, 0.78], [-0.86, 0.12, -0.5]);
        break;
      case 'top':
        set(o, [0.025, 0.1, wz - 0.03], 1, [-0.9, -0.1, 0.4], [-0.1, -0.97, -0.2]);
        break;
      case 'box':
        set(o, [wx + 0.06, wy - 0.06, wz], 1, [-0.4, -0.1, 0.9], [-0.9, 0.1, -0.4]);
        break;
      case 'port':
        set(o, [wx + 0.02, wy - 0.012, wz], 1, [-0.75, 0.3, 0.6], [-0.3, 0.9, -0.3]);
        break;
      case 'front':
        set(o, [wx + 0.02, wy - 0.01, wz + 0.04], 1, [-0.95, 0.1, -0.3], [0, 0.2, -1]);
        break;
      default:
        set(o, [0.17, -0.47, 0.15], 1, [-0.72, -0.5, 0.45], [-0.35, -0.1, -0.93]);
        this.toChest(o, N, chest);
        return o;
    }
    this.toWorld(o);
    return o;
  }
  private leftOnGun(H: Hold, o: Palm, N: Vec, chest: Quat) {
    const r = this.reload;
    if (r < 0 || r > 1) {
      this.spot(H, 'gun', o, N, chest);
      return;
    }
    const K = MOVES[H.reload];
    let i = 0;
    while (i < K.length - 2 && r > K[i + 1][0]) i++;
    const k = ease(Math.min(1, Math.max(0, (r - K[i][0]) / (K[i + 1][0] - K[i][0]))));
    this.spot(H, K[i][1], this.ka, N, chest);
    this.spot(H, K[i + 1][1], this.kb, N, chest);
    o.p.lerpVectors(this.ka.p, this.kb.p, k);
    // hands move in small arcs
    o.p.z += Math.sin(k * Math.PI) * 0.03;
    o.q.slerpQuaternions(this.ka.q, this.kb.q, k);
  }
  private archer(H: Hold, N: Vec, chest: Quat) {
    const l = this.lHand,
      r = this.rHand;
    // the bow: left hand on the grip, arm behind it
    set(l, [0.014, -0.004, -0.012], 1, [-0.2, 0.34, 0.92], [-0.96, 0.05, -0.22]);
    this.toWorld(l);
    const s = this.since,
      again = Math.min(1, s / this.cycle);
    // after the shot: follow through, to the quiver, back to the string
    const free = again >= 1 ? 0 : again < 0.16 ? 1 : again < 0.46 ? 1 : 1 - ease(Math.min(1, (again - 0.46) / 0.42));
    this.nocked = again > 0.86 && this.reload < 0;
    const pull = this.nocked ? this.draw : 0;
    this.nock = -0.137 - 0.475 * ease(pull);
    set(r, [-0.034, 0.05, this.nock - 0.058], -1, [0.28, -0.05, 0.95], [0.95, 0.12, -0.28]);
    this.toWorld(r);
    if (free > 0.001 || this.reload >= 0) {
      const q = this.reload >= 0 ? 1 : free,
        a = this.ka;
      if (this.reload < 0 && again < 0.16) {
        set(a, [-0.05, 0.05, -0.137 - 0.475 - 0.06 - again * 0.4], -1, [0.28, -0.05, 0.95], [0.95, 0.12, -0.28]);
        this.toWorld(a);
      } else {
        // over the shoulder to the quiver
        set(a, [-0.2, 0.17, -0.13], -1, [0.25, 0.1, -0.96], [0.2, -0.98, -0.05]);
        this.toChest(a, N, chest);
      }
      r.p.lerp(a.p, q);
      r.q.slerp(a.q, q);
    }
  }

  /** Bend one arm so that the palm lies on `o`. */
  private arm(side: 1 | -1, o: Palm, w: number, H: Hold | null) {
    if (w < 0.004) return;
    const L = side > 0,
      cl = L ? BI.clavicle_l : BI.clavicle_r,
      ub = L ? BI.upperarm_l : BI.upperarm_r,
      lb = L ? BI.lowerarm_l : BI.lowerarm_r,
      hb = L ? BI.hand_l : BI.hand_r,
      { up: a, low: b } = this.lens[L ? 0 : 1],
      { wq, wp, bones } = this;
    // wrist
    const T = t1
      .copy(L ? PALM_L : PALM_R)
      .applyQuaternion(o.q)
      .negate()
      .add(o.p);
    // the shoulder reaches out when the arm alone is too short
    const S = t2.copy(wp[ub]);
    let D = X.subVectors(T, S),
      d = D.length();
    const reach = (a + b) * 0.97;
    if (d > reach) {
      const C = Y.copy(wp[cl]),
        from = Z.subVectors(S, C).normalize(),
        to = t4
          .copy(S)
          .addScaledVector(D, Math.min(0.09, d - reach) / d)
          .sub(C)
          .normalize();
      q1.setFromUnitVectors(from, to);
      if (w < 1) q1.slerp(q2.identity(), 1 - w);
      const cp = wq[BI.spine_03];
      bones[cl].quaternion.copy(q2.copy(cp).invert().multiply(q1).multiply(wq[cl]));
      this.around(cl);
      this.around(ub);
      S.copy(wp[ub]);
      D = X.subVectors(T, S);
      d = D.length();
    }
    const max = (a + b) * 0.998,
      l = Math.min(max, Math.max(Math.abs(a - b) + 0.03, d));
    const dir = t3.copy(D).divideScalar(d || 1);
    // where the elbow points
    const bow = H?.style === 'bow',
      hint = L
        ? bow
          ? Y.set(0.75, -0.5, -0.1)
          : Y.set(0.42, -0.9, 0.02)
        : bow
          ? Y.set(-0.75, 0.32 * this.aimed - 0.6 * (1 - this.aimed), -0.6)
          : Y.set(-0.62, -0.78, -0.16);
    hint.addScaledVector(dir, -hint.dot(dir)).normalize();
    const cosA = Math.min(1, Math.max(-1, (a * a + l * l - b * b) / (2 * a * l))),
      sinA = Math.sqrt(1 - cosA * cosA);
    const E = t4
        .copy(S)
        .addScaledVector(dir, a * cosA)
        .addScaledVector(hint, a * sinA),
      W = t5.copy(S).addScaledVector(dir, l);
    const u = X.subVectors(E, S).normalize(),
      f = Z.subVectors(W, E).normalize();
    // hinge of the elbow: at rest the arms lie along ±x and bend towards +z
    const n = dir.crossVectors(u, f);
    if (n.lengthSq() < 1e-6) n.crossVectors(u, hint.negate());
    n.normalize();
    // rest hinge axis: along x crossed with bend z → left: x × z = -y, right: -x × z = +y
    const rx = side; // direction of the arm at rest along x
    const base = (along: Vec, out: Quat) => {
      // columns are the images of the axes x, y, z
      const c0 = P0.copy(along).multiplyScalar(rx),
        c1 = P1.copy(n).multiplyScalar(-rx),
        c2 = P2.crossVectors(c0, c1);
      return out.setFromRotationMatrix(m4.makeBasis(c0, c1, c2));
    };
    const R = this.rest,
      ru = R.get(L ? 'upperarm_l' : 'upperarm_r')!.q,
      rl = R.get(L ? 'lowerarm_l' : 'lowerarm_r')!.q,
      rh = R.get(L ? 'hand_l' : 'hand_r')!.q;
    const QU = base(u, q1),
      QF = base(f, q2);
    // the forearm takes half of the turn of the hand
    {
      const rel = q3.copy(QF).invert().multiply(o.q);
      if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
      const tw = 2 * Math.atan2(rel.x, rel.w);
      QF.multiply(q3.setFromAxisAngle(XA, Math.max(-1.5, Math.min(1.5, tw)) * 0.55));
    }
    const wu = q3.multiplyQuaternions(QU, ru),
      wl = QF.multiply(rl),
      wh = q4b.multiplyQuaternions(o.q, rh);
    // into the joints
    const lh = QT0.copy(wl).invert().multiply(wh),
      ll = QT1.copy(wu).invert().multiply(wl),
      lu = QT2.copy(wq[cl]).invert().multiply(wu);
    if (w >= 0.996) {
      bones[ub].quaternion.copy(lu);
      bones[lb].quaternion.copy(ll);
      bones[hb].quaternion.copy(lh);
    } else {
      bones[ub].quaternion.slerp(lu, w);
      bones[lb].quaternion.slerp(ll, w);
      bones[hb].quaternion.slerp(lh, w);
    }
  }
}
const P0 = new V(),
  P1 = new V(),
  P2 = new V(),
  XA = new V(1, 0, 0),
  q4b = new Q(),
  QT0 = new Q(),
  QT1 = new Q(),
  QT2 = new Q();

/** Places a tool in the right hand so that its handle (along y) lies in the fist. */
export function inFist(rest: RestPose, lean = 0): THREE.Matrix4 {
  const o = set(palm(), [-0.012, 0, 0], -1, [0.15, 0, 1], [1, 0, -0.15]),
    wrist = PALM_R.clone().applyQuaternion(o.q).negate().add(o.p);
  if (lean) {
    q1.setFromAxisAngle(XA, lean);
    o.q.premultiply(q1);
    wrist.applyQuaternion(q1);
  }
  const q = o.q.clone().multiply(rest.get('hand_r')!.q);
  return new THREE.Matrix4().compose(wrist, q, new V(1, 1, 1)).invert();
}
