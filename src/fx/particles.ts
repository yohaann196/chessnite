import * as THREE from 'three';
import SPRITES from '../data/sprites.json';
import { withFog } from '../world/fog';

export type SpriteId = keyof typeof SPRITES;
export interface Emit {
  sprite: SpriteId | SpriteId[];
  n?: number;
  at: THREE.Vector3;
  /** random box around `at` */ box?: number;
  vel?: THREE.Vector3;
  /** random speed in a ball */ spray?: number;
  /** push spray upward */ up?: number;
  life?: number;
  size?: number;
  grow?: number;
  color?: THREE.ColorRepresentation;
  color2?: THREE.ColorRepresentation;
  alpha?: number;
  gravity?: number;
  drag?: number;
  /** 1 = light, 0 = paint */ glow?: number;
  bright?: number;
  spin?: number;
  rot?: number;
  /** stretch along velocity */ stretch?: number;
  /** fraction of life used to fade in */ fadeIn?: number;
  vary?: number;
}
const N = 5000,
  c1 = new THREE.Color(),
  c2 = new THREE.Color();
const rnd = () => Math.random() * 2 - 1;

/** One draw call of camera-facing sprites; light and paint can mix thanks to premultiplied blending. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private p = new Float32Array(N * 3);
  private v = new Float32Array(N * 3);
  private a = new Float32Array(N * 12);
  private c = new Float32Array(N * 6);
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private aMisc: THREE.InstancedBufferAttribute;
  private aVel: THREE.InstancedBufferAttribute;
  private g = new THREE.InstancedBufferGeometry();
  budget = 1;
  constructor(atlas: THREE.Texture) {
    const q = new THREE.PlaneGeometry(1, 1);
    this.g.index = q.index;
    this.g.setAttribute('position', q.attributes.position);
    this.g.setAttribute('uv', q.attributes.uv);
    const mk = (k: number) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.g.setAttribute('aPos', (this.aPos = mk(4)));
    this.g.setAttribute('aCol', (this.aCol = mk(4)));
    this.g.setAttribute('aMisc', (this.aMisc = mk(3)));
    this.g.setAttribute('aVel', (this.aVel = mk(3)));
    this.g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendEquation: THREE.AddEquation,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uMap: { value: atlas } },
      vertexShader: /* glsl */ `attribute vec4 aPos, aCol; attribute vec3 aMisc, aVel; varying vec2 vUv; varying vec4 vCol; varying float vGlow;\n#include <fog_pars_vertex>
        void main() { vec4 mvPosition = viewMatrix * vec4(aPos.xyz, 1.); vec2 q = position.xy * aPos.w; vec3 vv = (viewMatrix * vec4(aVel, 0.)).xyz; float l = length(vv.xy);
          if (l > .001) { vec2 d = vv.xy / l; q.y *= 1. + l; q = vec2(q.x * d.y + q.y * d.x, -q.x * d.x + q.y * d.y); } else { float s = sin(aMisc.x), c = cos(aMisc.x); q = mat2(c, s, -s, c) * q; }
          mvPosition.xy += q; gl_Position = projectionMatrix * mvPosition; float i = aMisc.y; vUv = (vec2(mod(i, 8.), 7. - floor(i / 8.)) + uv * .984 + .008) / 8.; vCol = aCol; /* thin out as a sprite fills the view, so blasts next to the camera never hide the fight */ vCol.a *= mix(1., .14, smoothstep(.4, 1.8, aPos.w / max(.05, -mvPosition.z))) * smoothstep(.2, .8, -mvPosition.z); vGlow = aMisc.z;\n#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif\n }`,
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; varying vec4 vCol; varying float vGlow;\n#include <common>\n#include <fog_pars_fragment>
        void main() { float t = texture2D(uMap, vUv).r; float a = t * vCol.a; if (a < .004) discard; vec3 c = vCol.rgb * (1. + vGlow * t * t * .8); float f = exp(-length(vFogView) / 520.); gl_FragColor = vec4(c * a * mix(1., f, .8), a * (1. - vGlow));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`,
    });
    withFog(m);
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }
  emit(e: Emit) {
    let n = e.n ?? 1;
    if (n > 3) n = Math.max(2, Math.round(n * this.budget));
    c1.set(e.color ?? '#fff');
    c2.set(e.color2 ?? e.color ?? '#fff');
    const b = e.bright ?? 1,
      sp = e.spray ?? 0,
      bx = e.box ?? 0,
      vr = e.vary ?? 0.35;
    for (let k = 0; k < n; k++) {
      let i = this.n;
      if (i >= N) i = Math.floor(Math.random() * N);
      else this.n++;
      const o = i * 3,
        q = i * 12,
        r = i * 6;
      let x = rnd(),
        y = rnd(),
        z = rnd();
      const l = Math.hypot(x, y, z) || 1,
        s = sp * (0.35 + Math.random() * 0.65);
      x = (x / l) * s;
      y = (y / l) * s + (e.up ?? 0) * (0.5 + Math.random() * 0.5);
      z = (z / l) * s;
      if (e.vel) {
        x += e.vel.x;
        y += e.vel.y;
        z += e.vel.z;
      }
      this.p[o] = e.at.x + rnd() * bx;
      this.p[o + 1] = e.at.y + rnd() * bx;
      this.p[o + 2] = e.at.z + rnd() * bx;
      this.v[o] = x;
      this.v[o + 1] = y;
      this.v[o + 2] = z;
      const life = (e.life ?? 0.6) * (1 - vr * Math.random()),
        size = (e.size ?? 0.3) * (1 - vr * Math.random());
      const sprite = Array.isArray(e.sprite) ? e.sprite[Math.floor(Math.random() * e.sprite.length)] : e.sprite;
      this.a.set(
        [
          0,
          life,
          size,
          size * (e.grow ?? 1),
          e.alpha ?? 1,
          e.gravity ?? 0,
          e.drag ?? 0,
          e.glow ?? 1,
          e.rot ?? Math.random() * 6.283,
          (e.spin ?? 0) * rnd(),
          SPRITES[sprite],
          (e.stretch ?? 0) + Math.round((e.fadeIn ?? 0) * 100) * 1000,
        ],
        q,
      );
      this.c.set([c1.r * b, c1.g * b, c1.b * b, c2.r * b, c2.g * b, c2.b * b], r);
    }
  }
  update(dt: number) {
    const { p, v, a, c } = this,
      P = this.aPos.array as Float32Array,
      C = this.aCol.array as Float32Array,
      M = this.aMisc.array as Float32Array,
      V = this.aVel.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const o = i * 3,
        q = i * 12;
      let r = i * 6;
      a[q] += dt;
      if (a[q] >= a[q + 1]) {
        const l = --this.n;
        if (l !== i) {
          p.copyWithin(o, l * 3, l * 3 + 3);
          v.copyWithin(o, l * 3, l * 3 + 3);
          a.copyWithin(q, l * 12, l * 12 + 12);
          c.copyWithin(r, l * 6, l * 6 + 6);
          i--;
        }
        continue;
      }
      const t = a[q] / a[q + 1],
        dr = Math.exp(-a[q + 6] * dt);
      v[o] *= dr;
      v[o + 1] = v[o + 1] * dr - a[q + 5] * dt;
      v[o + 2] *= dr;
      p[o] += v[o] * dt;
      p[o + 1] += v[o + 1] * dt;
      p[o + 2] += v[o + 2] * dt;
      a[q + 8] += a[q + 9] * dt;
      const st = a[q + 11] % 1000,
        fin = (a[q + 11] - st) / 1e5;
      const e = 1 - (1 - t) * (1 - t);
      P[i * 4] = p[o];
      P[i * 4 + 1] = p[o + 1];
      P[i * 4 + 2] = p[o + 2];
      P[i * 4 + 3] = a[q + 2] + (a[q + 3] - a[q + 2]) * e;
      r = i * 6;
      C[i * 4] = c[r] + (c[r + 3] - c[r]) * t;
      C[i * 4 + 1] = c[r + 1] + (c[r + 4] - c[r + 1]) * t;
      C[i * 4 + 2] = c[r + 2] + (c[r + 5] - c[r + 2]) * t;
      C[i * 4 + 3] = a[q + 4] * Math.min(1, (1 - t) * 1.6) * (fin > 0 ? Math.min(1, t / fin) : 1);
      M[o] = a[q + 8];
      M[o + 1] = a[q + 10];
      M[o + 2] = a[q + 7];
      V[o] = v[o] * st;
      V[o + 1] = v[o + 1] * st;
      V[o + 2] = v[o + 2] * st;
    }
    this.g.instanceCount = this.n;
    for (const [b, k] of [
      [this.aPos, 4],
      [this.aCol, 4],
      [this.aMisc, 3],
      [this.aVel, 3],
    ] as const) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, this.n * k);
      b.needsUpdate = true;
    }
    this.mesh.visible = this.n > 0;
  }
  clear() {
    this.n = 0;
  }
  get count() {
    return this.n;
  }
}
