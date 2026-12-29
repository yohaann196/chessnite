import * as THREE from 'three';
import { FAR_SUN, farU } from '../world/light';
import { withFog } from '../world/fog';
import { BIT, IN_FRONT, airU, type SpriteId } from './sheets';

export type { SpriteId };
export interface Emit {
  sprite: SpriteId;
  n?: number;
  at: THREE.Vector3;
  /** random box around `at` */ box?: number;
  vel?: THREE.Vector3;
  /** random speed in a ball */ spray?: number;
  /** extra speed upwards */ up?: number;
  life?: number;
  size?: number;
  /** size at the end, times the size at the start */ grow?: number;
  /** what it is made of, seen in white light */ color?: THREE.ColorRepresentation;
  color2?: THREE.ColorRepresentation;
  alpha?: number;
  gravity?: number;
  drag?: number;
  /** how brightly it burns by itself */ glow?: number;
  spin?: number;
  rot?: number;
  /** drawn out along its way */ stretch?: number;
  /** share of its life in which it appears */ fadeIn?: number;
  /** share of its life in which it goes */ fadeOut?: number;
  /** how different they are from one another */ vary?: number;
  /** part of the moving picture that is shown, 0–1 */ from?: number;
  to?: number;
  /** metres over which it blends into walls and ground */ soft?: number;
  /** height it bounces off */ floor?: number;
}
const MAX = 2600,
  K = 31,
  c1 = new THREE.Color(),
  c2 = new THREE.Color();
const rnd = () => Math.random() * 2 - 1;
/** The explosion was filmed quickly at first and slowly afterwards. */
const blastFrame = (s: number) => (s < 0.36 ? 25 * (s / 0.36) : 25 + 38 * Math.min(1, (s - 0.36) / 3.04));

/** Everything that floats, burns or flies in pieces: one draw call, sorted from far to near and lit by the real sun. */
export class Particles {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private d = new Float32Array(MAX * K);
  private key = new Uint32Array(MAX);
  private aPos: THREE.InstancedBufferAttribute;
  private aCol: THREE.InstancedBufferAttribute;
  private aMisc: THREE.InstancedBufferAttribute;
  private aVel: THREE.InstancedBufferAttribute;
  private g = new THREE.InstancedBufferGeometry();
  readonly mat: THREE.ShaderMaterial;
  budget = 1;
  /** `fine`: smoke and fire get structure smaller than the pixels of their films */
  constructor(sheets: THREE.DataArrayTexture, height16: THREE.Texture, noise: THREE.Texture, fine: boolean) {
    const q = new THREE.PlaneGeometry(1, 1);
    this.g.index = q.index;
    this.g.setAttribute('position', q.attributes.position);
    const mk = (k: number) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * k), k);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.g.setAttribute('aPos', (this.aPos = mk(4)));
    this.g.setAttribute('aCol', (this.aCol = mk(4)));
    this.g.setAttribute('aMisc', (this.aMisc = mk(4)));
    this.g.setAttribute('aVel', (this.aVel = mk(4)));
    this.g.instanceCount = 0;
    const m = (this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      defines: fine ? { FINE: '' } : {},
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      // whatever it hides takes no shade any more, see Chain
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uMap: { value: sheets },
        uH: { value: height16 },
        uNoise: { value: noise },
        ...airU,
        ...farU,
      },
      vertexShader:
        /* glsl */ `attribute vec4 aPos, aCol, aMisc, aVel; uniform vec3 uSunDir, uSun; flat varying vec3 vLay; varying vec4 vUvs, vCol; varying vec4 vSide; varying vec3 vPlain, vGlim; varying vec4 vEnd; varying float vZ;
        #ifndef SOFT
        varying vec3 vAt;
        #endif
        ${FAR_SUN}
        vec2 cell(float i, vec2 q) { return (vec2(mod(i, 8.), 7. - floor(i / 8.)) + q * .984 + .008) / 8.; }
        void main() {
          vec4 mvPosition = viewMatrix * vec4(aPos.xyz, 1.); float flip = aVel.w < 0. ? -1. : 1., size = aPos.w; vec2 q = position.xy * size; vec3 vv = (viewMatrix * vec4(aVel.xyz, 0.)).xyz; float l = length(vv.xy), s, c;
          if (l > .0005) { vec2 d = vv.xy / l; q.y *= 1. + l / max(size, .001); s = -d.x; c = d.y; } else { s = sin(aMisc.x); c = cos(aMisc.x); }
          q = vec2(q.x * c - q.y * s, q.x * s + q.y * c); mvPosition.xy += q;
          #ifndef SOFT
          vAt = aPos.xyz + (vec4(q, 0., 0.) * viewMatrix).xyz;
          #endif
          gl_Position = projectionMatrix * mvPosition; vZ = mvPosition.z;
          float sheet = floor(aMisc.y / 64.), f = aMisc.y - sheet * 64., f0 = floor(f); vec2 u = vec2(position.x * flip + .5, position.y + .5);
          vUvs = vec4(cell(f0, u), cell(min(f0 + 1., 63.), u)); vLay = vec3(sheet, sheet < 2.5 ? f - f0 : 0., aMisc.z); vEnd = vec4(max(abs(aVel.w), .02), aMisc.w, u);
          // light from each side of the picture
          vec3 L = (viewMatrix * vec4(uSunDir, 0.)).xyz; L.xy = vec2(L.x * c + L.y * s, -L.x * s + L.y * c); L.x *= flip; vec3 L2 = L * L;
          vSide = vec4(L.y > 0. ? L2.y : 0., L.x > 0. ? L2.x : 0., L.x > 0. ? 0. : L2.x, L.y > 0. ? 0. : L2.y); vPlain = vec3(L.z > 0. ? L2.z : 0., L.z > 0. ? 0. : L2.z, farSun(aPos.xyz + vec3(0., size * .2, 0.))); vec3 lampL; vGlim = lampAt(aPos.xyz, vec3(0.), lampL);
          vCol = aCol; // thinner as it fills the view, so that a blast beside the camera never hides the fight
          vCol.a *= mix(1., .25, smoothstep(.5, 2.4, size / max(.05, -mvPosition.z))) * smoothstep(.15, .9, -mvPosition.z);
          #ifdef USE_FOG
          vFogView = mvPosition.xyz;
          #endif
        }`.replace('void main()', '#include <fog_pars_vertex>\n        void main()'),
      fragmentShader: /* glsl */ `precision highp sampler2DArray; uniform sampler2DArray uMap; uniform vec3 uSun, uSkyLight, uGroundLight; flat varying vec3 vLay; varying vec4 vUvs, vCol; varying vec4 vSide; varying vec3 vPlain, vGlim; varying vec4 vEnd; varying float vZ; uniform sampler2D uNoise;
        #include <common>
        #include <fog_pars_fragment>
        ${IN_FRONT}
        #ifdef SOFT
        #define TOUCH(s) inFront(vZ, s)
        #else
        varying vec3 vAt; uniform highp sampler2D uH;
        #define TOUCH(s) clamp((vAt.y - texture2D(uH, (vAt.xz + 512.5) / 1025.).r) / s + .15, 0., 1.)
        #endif
        void main() {
          vec2 bend = vec2(0.);
          #ifdef FINE
          vec2 coarse = vec2(.5), grain = vec2(.5); if (vLay.x < 2.5) { coarse = texture(uNoise, vEnd.zw * 1.3 + vEnd.y).rg; grain = texture(uNoise, vEnd.zw * 3.1 - vEnd.y * 3.).gr; vec2 rim = min(vEnd.zw, 1. - vEnd.zw); bend = ((coarse - .5) * .007 + (grain - .5) * .0035) * smoothstep(.01, .09, min(rim.x, rim.y)); }
          #endif
          vec4 t = texture(uMap, vec3(vUvs.xy + bend, vLay.x)); if (vLay.y > .004) t = mix(t, texture(uMap, vec3(vUvs.zw + bend, vLay.x)), vLay.y);
          #ifdef FINE
          if (vLay.x < 2.5) { float n = grain.x + coarse.y - 1.; t.a = clamp(t.a + n * 3.4 * t.a * (1. - t.a), 0., 1.); t.g *= 1. + n * .5; t.rb *= 1. + n * .45; }
          #endif
          float seen = TOUCH(vEnd.x) * vCol.a; if (seen * max(t.a, t.g) < .003) discard;
          bool puff = vLay.x > .5 && vLay.x < 1.5; float up = t.r, right = puff ? t.g : t.b, left = puff ? t.b : mix(up, 1. - right, .35), all = (up + right + left) / 3.;
          float lit = dot(vec4(up, right, left, (right + left) * .28), vSide) + all * 1.1 * vPlain.x + (all * .5 + (1. - t.a) * .75) * vPlain.y;
          vec3 c = vCol.rgb * (uSun * lit * vPlain.z + mix(uGroundLight, uSkyLight, .25 + .75 * up) * (.35 + .65 * all) + vGlim * (.12 + .3 * all));
          float a = t.a * seen; c = applyFog(c, vFogView);
          if (!puff && vLay.z > 0.) { float g = max(0., t.g - .03) * 1.031; vec3 e = vec3(4.8 * pow(g, 1.55), 2.05 * pow(g, 2.05), .8 * pow(g, 3.3)) * vLay.z; if (vLay.x > 2.5) e *= vCol.rgb; c = c * a + e * seen * exp(-length(vFogView) / 700.); a *= vLay.x > 2.5 ? 1. - g : 1. - g * .55; } else c *= a;
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    withFog(m);
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }
  emit(e: Emit) {
    let n = e.n ?? 1;
    if (n > 3) n = Math.max(2, Math.round(n * this.budget));
    // what is dark in a flame is soot
    const body = e.sprite === 'flame' ? '#3f3a34' : '#fff';
    c1.set(e.color ?? body);
    c2.set(e.color2 ?? e.color ?? body);
    const sp = e.spray ?? 0,
      bx = e.box ?? 0,
      vr = e.vary ?? 0.35,
      sheet = e.sprite === 'blast' ? 0 : e.sprite === 'puff' ? 1 : e.sprite === 'flame' ? 2 : 3,
      bit = sheet === 3 ? BIT[e.sprite as keyof typeof BIT] : null,
      d = this.d;
    for (let k = 0; k < n; k++) {
      let i = this.n;
      if (i >= MAX) i = Math.floor(Math.random() * MAX);
      else this.n++;
      let x = rnd(),
        y = rnd(),
        z = rnd();
      const o = i * K,
        l = Math.hypot(x, y, z) || 1,
        s = (sp * (0.35 + Math.random() * 0.65)) / l;
      x *= s;
      y = y * s + (e.up ?? 0) * (0.5 + Math.random() * 0.5);
      z *= s;
      if (e.vel) {
        x += e.vel.x;
        y += e.vel.y;
        z += e.vel.z;
      }
      const size = (e.size ?? 0.3) * (1 - vr * Math.random());
      d[o] = e.at.x + rnd() * bx;
      d[o + 1] = e.at.y + rnd() * bx;
      d[o + 2] = e.at.z + rnd() * bx;
      d[o + 3] = x;
      d[o + 4] = y;
      d[o + 5] = z;
      d[o + 6] = 0;
      d[o + 7] = (e.life ?? 0.6) * (1 - vr * Math.random());
      d[o + 8] = size;
      d[o + 9] = size * (e.grow ?? 1);
      d[o + 10] = e.alpha ?? 1;
      d[o + 11] = e.gravity ?? 0;
      d[o + 12] = e.drag ?? 0;
      d[o + 13] = e.glow ?? 0;
      d[o + 14] = e.rot ?? Math.random() * 6.283;
      d[o + 15] = (e.spin ?? 0) * rnd();
      d[o + 16] = sheet;
      d[o + 17] = bit ? bit[0] + Math.floor(Math.random() * bit[1]) : (e.from ?? (sheet === 2 ? Math.random() : 0));
      d[o + 18] = e.to ?? 1;
      d[o + 19] = e.stretch ?? 0;
      d[o + 20] = e.fadeIn ?? 0;
      d[o + 21] = e.fadeOut ?? 0.6;
      d[o + 22] = c1.r;
      d[o + 23] = c1.g;
      d[o + 24] = c1.b;
      d[o + 25] = c2.r;
      d[o + 26] = c2.g;
      d[o + 27] = c2.b;
      d[o + 28] = (e.soft ?? Math.min(1.2, size * 0.35)) * (sheet !== 3 && Math.random() < 0.5 ? -1 : 1);
      d[o + 29] = e.floor ?? -1e9;
      d[o + 30] = Math.random();
    }
  }
  update(dt: number, eye: THREE.Vector3, look: THREE.Vector3) {
    const d = this.d,
      key = this.key,
      P = this.aPos.array as Float32Array,
      C = this.aCol.array as Float32Array,
      M = this.aMisc.array as Float32Array,
      V = this.aVel.array as Float32Array;
    for (let i = 0; i < this.n; i++) {
      const o = i * K;
      d[o + 6] += dt;
      if (d[o + 6] >= d[o + 7]) {
        const l = --this.n;
        if (l !== i) {
          d.copyWithin(o, l * K, l * K + K);
          d[o + 6] -= dt;
          i--;
        }
        continue;
      }
      const dr = Math.exp(-d[o + 12] * dt);
      d[o + 3] *= dr;
      d[o + 4] = d[o + 4] * dr - d[o + 11] * dt;
      d[o + 5] *= dr;
      d[o] += d[o + 3] * dt;
      d[o + 1] += d[o + 4] * dt;
      d[o + 2] += d[o + 5] * dt;
      d[o + 14] += d[o + 15] * dt;
      if (d[o + 1] < d[o + 29] && d[o + 4] < 0) {
        d[o + 1] = d[o + 29];
        d[o + 4] *= -0.28;
        d[o + 3] *= 0.45;
        d[o + 5] *= 0.45;
        d[o + 15] *= 0.4;
      }
    }
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const o = i * K,
        z = (d[o] - eye.x) * look.x + (d[o + 1] - eye.y) * look.y + (d[o + 2] - eye.z) * look.z;
      // far ones first, 6 cm apart
      key[i] = ((1048575 - Math.max(0, Math.min(1048575, Math.round((z + 60) * 16)))) << 12) | i;
    }
    key.subarray(0, n).sort();
    for (let k = 0; k < n; k++) {
      const o = (key[k] & 4095) * K,
        j = k * 4,
        t = d[o + 6] / d[o + 7],
        e = 1 - (1 - t) * (1 - t),
        fin = d[o + 20],
        fout = d[o + 21],
        sheet = d[o + 16],
        st = d[o + 19];
      P[j] = d[o];
      P[j + 1] = d[o + 1];
      P[j + 2] = d[o + 2];
      P[j + 3] = d[o + 8] + (d[o + 9] - d[o + 8]) * e;
      C[j] = d[o + 22] + (d[o + 25] - d[o + 22]) * t;
      C[j + 1] = d[o + 23] + (d[o + 26] - d[o + 23]) * t;
      C[j + 2] = d[o + 24] + (d[o + 27] - d[o + 24]) * t;
      let a = fin > 0 ? Math.min(1, t / fin) : 1;
      if (fout > 0) {
        const q = Math.min(1, (1 - t) / fout);
        a *= q * q * (3 - 2 * q);
      }
      C[j + 3] = d[o + 10] * a;
      M[j] = d[o + 14];
      let f = d[o + 17];
      // the film ends before the cloud is gone; its last picture thins out
      if (sheet === 0) f = blastFrame(t * 4.8);
      else if (sheet === 1) f = (f + (d[o + 18] - f) * t) * 63;
      else if (sheet === 2) f = (f * 64 + d[o + 6] * 28) % 63;
      M[j + 1] = sheet * 64 + Math.min(62.99, f);
      M[j + 2] = d[o + 13];
      M[j + 3] = d[o + 30];
      V[j] = d[o + 3] * st;
      V[j + 1] = d[o + 4] * st;
      V[j + 2] = d[o + 5] * st;
      V[j + 3] = d[o + 28];
    }
    this.g.instanceCount = n;
    for (const b of [this.aPos, this.aCol, this.aMisc, this.aVel]) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, n * 4);
      b.needsUpdate = true;
    }
    this.mesh.visible = n > 0;
  }
  clear() {
    this.n = 0;
  }
  get count() {
    return this.n;
  }
}
