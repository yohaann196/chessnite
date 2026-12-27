import * as THREE from 'three';
import { worldU } from '../world/light';
import { withFog } from '../world/fog';
import { airU } from './sheets';

/** Things that lie on the ground and follow it. */
export const MARK = {
  /** thin line around a spot */ ring: 0,
  /** where something is about to come down; fills up */ target: 1,
  /** burnt */ scorch: 2,
  /** frozen */ frost: 3,
  /** embers */ fire: 4,
  /** a slice of a circle; fills up */ cone: 5,
  /** a strip along z; fills up */ lane: 6,
} as const;
export type MarkKind = keyof typeof MARK;
export interface Mark {
  kind: MarkKind;
  x: number;
  y: number;
  z: number;
  r: number;
  rot: number;
  color: THREE.Color;
  alpha: number;
  life: number;
  age: number;
  /** 0..1 filled, for warnings */ fill: number;
  grow: number;
  flat: boolean;
  on: boolean;
  fade: number;
  /** width of a strip, times its length */ wide: number;
}
const N = 128;
/** Warnings, burnt and frozen ground. */
export class Marks {
  readonly mesh: THREE.Mesh;
  private g = new THREE.InstancedBufferGeometry();
  private list: Mark[] = [];
  private A: THREE.InstancedBufferAttribute;
  private B: THREE.InstancedBufferAttribute;
  private C: THREE.InstancedBufferAttribute;
  constructor(height16: THREE.Texture, noise: THREE.Texture) {
    const p = new THREE.PlaneGeometry(2, 2, 14, 14).rotateX(-Math.PI / 2);
    this.g.index = p.index;
    this.g.setAttribute('position', p.attributes.position);
    const mk = (k: number) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.g.setAttribute('aA', (this.A = mk(4)));
    this.g.setAttribute('aB', (this.B = mk(4)));
    this.g.setAttribute('aC', (this.C = mk(4)));
    this.g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uH: { value: height16 },
        uNoise: { value: noise },
        uTime: worldU.uTime,
        uSun: airU.uSun,
        uSkyLight: airU.uSkyLight,
      },
      vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; uniform sampler2D uH; varying vec2 vP, vW; varying vec4 vC; varying vec3 vI;
        #include <fog_pars_vertex>
        void main() { vP = position.xz; float s = sin(aB.x), c = cos(aB.x), k = floor(aB.y + .5), wide = fract(aB.w) * 2.; vec2 q = mat2(c, -s, s, c) * (position.xz * vec2(k > 5.5 ? max(wide, .01) : 1., 1.)) * aA.w; vec3 w = vec3(aA.x + q.x, aA.y, aA.z + q.y); if (aB.w < 1.) w.y = max(textureLod(uH, (w.xz + 512.5) / 1025., 0.).r, 0.02) + .05; vW = w.xz; vC = aC; vI = vec3(k, aB.z, aA.w); vec4 mvPosition = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mvPosition;
        #ifdef USE_FOG
        vFogView = mvPosition.xyz;
        #endif
        }`,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform float uTime; uniform vec3 uSun, uSkyLight; varying vec2 vP, vW; varying vec4 vC; varying vec3 vI;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          int k = int(vI.x + .5); float fill = vI.y, R = vI.z, d = length(vP), a = 0., own = 1.; vec3 col = vC.rgb; float px = max(.045 / max(R, .3), fwidth(d) * 1.2), ang = atan(vP.x, vP.y);
          if (k == 0) { a = smoothstep(px, 0., abs(d - 1. + px)) * .85; }
          else if (k == 1) { float tick = step(.94, abs(cos(ang * 2.))) * step(.80, d) * step(d, 1.); a = smoothstep(px, 0., abs(d - 1. + px)) * .9 + tick * .55 + step(d, fill) * .16 + smoothstep(px * 1.5, 0., abs(d - fill)) * .5; }
          else if (k == 5) { float h = 50. * 3.14159 / 180., in_ = step(abs(ang), h) * step(d, 1.); a = in_ * (.05 + .16 * step(d, fill)) + in_ * smoothstep(px * 2., 0., 1. - d) * .8 + step(d, 1.) * smoothstep(px, 0., abs(abs(ang) - h) * d) * .7; }
          else if (k == 6) { vec2 q = abs(vP); a = .05 + .15 * step(vP.y * .5 + .5, fill) + smoothstep(.94, .97, q.x) * .6 + smoothstep(1. - px * 2., 1., q.y) * .6; }
          else if (k == 2) { float n = texture2D(uNoise, vW * .11).r, n2 = texture2D(uNoise, vW * .43).g; a = smoothstep(1.02, .18, d + (n - .5) * .8) * (.62 + .5 * (n2 - .3)); a = clamp(a, 0., .88); col = vec3(.012, .011, .010); own = 0.; }
          else if (k == 3) { float n = texture2D(uNoise, vW * .16).r, n2 = texture2D(uNoise, vW * .7).b; a = smoothstep(1., .62, d + (n - .5) * .55) * (.55 + .4 * n2); col = vec3(.72, .78, .82) * (uSun * .75 + uSkyLight) * (.8 + .3 * n2); own = 0.; }
          else { float n = texture2D(uNoise, vW * .19).r, n2 = texture2D(uNoise, vW * .8 + vec2(0., uTime * .10)).g; float e = smoothstep(1., .25, d + (n - .5) * .8); a = e * .8; float g = smoothstep(.52, .86, n2 * .7 + n * .3) * e; col = vec3(.014, .012, .011) + vec3(3.6, .95, .16) * g * g * 1.6; own = 0.; }
          a *= vC.a; if (a < .004) discard; col = applyFog(col, vFogView); gl_FragColor = vec4(col * a * mix(1., 1.6, own), a * mix(1., .55, own));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    withFog(m);
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  /** `y` given means a flat floor (inside buildings); otherwise the mark follows the ground. */
  add(
    kind: MarkKind,
    x: number,
    z: number,
    r: number,
    color: THREE.ColorRepresentation,
    life: number,
    o: Partial<Pick<Mark, 'rot' | 'alpha' | 'fill' | 'grow' | 'y' | 'fade' | 'wide'>> = {},
  ): Mark {
    const m: Mark = {
      kind,
      x,
      y: o.y ?? 0,
      z,
      r,
      rot: o.rot ?? 0,
      color: new THREE.Color(color),
      alpha: o.alpha ?? 1,
      life,
      age: 0,
      fill: o.fill ?? 0,
      grow: o.grow ?? 0,
      flat: o.y !== undefined,
      on: true,
      fade: o.fade ?? 0.25,
      wide: o.wide ?? 1,
    };
    if (this.list.length >= N) this.list.shift()!.on = false;
    this.list.push(m);
    return m;
  }
  remove(m: Mark | null) {
    if (m) m.life = Math.min(m.life, m.age + 0.2);
  }
  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      m.age += dt;
      m.r += m.grow * dt;
      if (m.age >= m.life) {
        m.on = false;
        this.list.splice(i, 1);
      }
    }
    let n = 0;
    for (const m of this.list) {
      const k = Math.min(1, (m.life - m.age) / Math.max(0.001, Math.min(m.fade, m.life))) * Math.min(1, m.age / 0.06 + 0.2);
      this.A.setXYZW(n, m.x, m.y + 0.05, m.z, m.r);
      this.B.setXYZW(n, m.rot, MARK[m.kind], m.fill, (m.flat ? 1 : 0) + Math.min(0.49, m.wide * 0.5));
      this.C.setXYZW(n, m.color.r, m.color.g, m.color.b, m.alpha * k);
      n++;
    }
    this.g.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n)
      for (const b of [this.A, this.B, this.C]) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, n * 4);
        b.needsUpdate = true;
      }
  }
  clear() {
    this.list.length = 0;
  }
}
