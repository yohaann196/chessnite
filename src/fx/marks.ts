import * as THREE from 'three';
import { worldU } from '../world/materials';
import { withFog } from '../world/fog';

/** Shapes painted on the ground. */
export const MARK = {
  ring: 0,
  disc: 1,
  tile: 2,
  cone: 3,
  cracks: 4,
  rune: 5,
  cloud: 6,
  ice: 7,
  fire: 8,
  hole: 9,
  board: 10,
  scorch: 11,
  arrow: 12,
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
  /** 0..1 filled, for telegraphs */ fill: number;
  grow: number;
  flat: boolean;
  on: boolean;
  fade: number;
}
const N = 160;
/** Ground markers that drape over the terrain: telegraphs, scorch marks, ice, blessed squares. */
export class Marks {
  readonly mesh: THREE.Mesh;
  private g = new THREE.InstancedBufferGeometry();
  private list: Mark[] = [];
  private A: THREE.InstancedBufferAttribute;
  private B: THREE.InstancedBufferAttribute;
  private C: THREE.InstancedBufferAttribute;
  constructor(height16: THREE.Texture, noise: THREE.Texture) {
    const p = new THREE.PlaneGeometry(2, 2, 12, 12).rotateX(-Math.PI / 2);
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
      },
      vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; uniform sampler2D uH; varying vec2 vP, vW; varying vec4 vC; varying vec3 vI;\n#include <fog_pars_vertex>
        void main() { vP = position.xz; float s = sin(aB.x), c = cos(aB.x); vec2 q = mat2(c, -s, s, c) * position.xz * aA.w; vec3 w = vec3(aA.x + q.x, aA.y, aA.z + q.y); if (aB.w < .5) w.y = max(textureLod(uH, (w.xz + 512.5) / 1025., 0.).r, 0.02) + .05; vW = w.xz; vC = aC; vI = vec3(aB.y, aB.z, aA.w); vec4 mvPosition = viewMatrix * vec4(w, 1.); gl_Position = projectionMatrix * mvPosition;\n#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif\n }`,
      fragmentShader: /* glsl */ `uniform sampler2D uNoise; uniform float uTime; varying vec2 vP, vW; varying vec4 vC; varying vec3 vI;\n#include <common>\n#include <fog_pars_fragment>
        void main() { int k = int(vI.x + .5); float fill = vI.y, R = vI.z, d = length(vP), a = 0., gl = .6; vec3 col = vC.rgb; float px = .06 / max(R, .3) * 1.2; vec4 nz = texture2D(uNoise, vW * .09); float ang = atan(vP.x, -vP.y);
          if (k == 0) { a = smoothstep(1., 1. - px, d) * smoothstep(1. - px * 4. - .02, 1. - px * 2.2, d) + smoothstep(1., .55, d) * smoothstep(.4, 1., d) * .28; }
          else if (k == 1) { float e = smoothstep(1., 1. - px, d); a = e * (.16 + .3 * step(d, fill)) + e * smoothstep(1. - px * 4., 1. - px * 2., d) * .8; }
          else if (k == 2) { vec2 q = abs(vP); float e = max(q.x, q.y); float b = smoothstep(1., 1. - px, e); a = b * (.20 + .10 * sin(uTime * 3.)) + b * smoothstep(1. - px * 4., 1. - px * 2., e) * .85; }
          else if (k == 3) { float h = step(abs(ang), 50. * 3.14159 / 180.); float e = smoothstep(1., .985, d) * h; a = e * (.14 + .34 * step(d, fill)) + e * smoothstep(.95, .985, d) * .7 + e * smoothstep(47.5 * 3.14159 / 180., 50. * 3.14159 / 180., abs(ang)) * .5; }
          else if (k == 4) { float n = texture2D(uNoise, vP * .23 + vC.a * 3.).r * .9; float s = ang / 6.28318 * 8.; float ln = abs(fract(s + (n - .45) * .55 * d) - .5); float w = mix(.11, .012, d); a = smoothstep(w, w * .35, ln * d * 1.4 + .01) * smoothstep(1., .75, d + (n - .4) * .5) + smoothstep(.22, .0, d) * .6; gl = .85; }
          else if (k == 5) { float r1 = smoothstep(.02, .0, abs(d - .96)) + smoothstep(.012, 0., abs(d - .80)) + smoothstep(.012, 0., abs(d - .44)); float sp = 0.; for (int i = 0; i < 4; i++) { float t = float(i) * .785398; vec2 n = vec2(sin(t), cos(t)); sp += smoothstep(.014, .0, abs(dot(vP, vec2(n.y, -n.x)))) * step(d, .8) * step(.44, d); } a = min(1., (r1 + sp) * .9) + smoothstep(1., 0., d) * .16; }
          else if (k == 6) { vec4 n2 = texture2D(uNoise, vW * .12 + uTime * vec2(.03, .02)); a = smoothstep(1., .35, d + (n2.r - .5) * .8) * .62; gl = .15; col *= .7 + n2.g * .6; }
          else if (k == 7) { vec4 n2 = texture2D(uNoise, vW * .16); float e = smoothstep(1., .86, d + (n2.r - .5) * .35); float cr = smoothstep(.16, .02, n2.b); a = e * .72; col = mix(col * .75, vec3(1.), cr * .7 + smoothstep(.75, .95, d) * .5); gl = .12; }
          else if (k == 8) { vec4 n2 = texture2D(uNoise, vW * .22 + vec2(0., uTime * .25)); float e = smoothstep(1., .2, d + (n2.r - .5) * .7); a = e * (.35 + .65 * smoothstep(.45, .8, n2.g)); col = mix(col, vec3(1.6, 1.1, .5), smoothstep(.62, .85, n2.g)); gl = .85; }
          else if (k == 9) { float sw = texture2D(uNoise, vec2(ang / 6.28318 * 2. + d * 1.4 - uTime * .9, d * .5 + uTime * .5)).r; a = smoothstep(1., .1, d) * (.35 + sw * .8); col = mix(vec3(.01, 0., .03), col * 1.6, smoothstep(.12, .6, d) * sw * 1.5); gl = smoothstep(.15, .6, d) * .7; }
          else if (k == 10) { vec2 t = (vW + 400.) / 1.5625; float ck = mod(floor(t.x) + floor(t.y), 2.); float e = smoothstep(1., .55, d); a = e * mix(.10, .55, ck); }
          else if (k == 11) { a = smoothstep(1., .1, d + (nz.r - .5) * .9) * .55; col = vec3(.03, .025, .03); gl = 0.; }
          else { float v = vP.y + .15 - abs(vP.x) * .8; float t = fract(v * 2.2 + uTime * 1.4); a = smoothstep(.55, .6, t) * smoothstep(1., .7, d) * step(abs(vP.x), .55); }
          a *= vC.a; if (a < .004) discard; vec3 o = col * a * (1. + gl); gl_FragColor = vec4(o, a * (1. - gl * .85));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`,
    });
    withFog(m);
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }
  /** `y` given means a flat floor (inside buildings); otherwise the mark follows the terrain. */
  add(
    kind: MarkKind,
    x: number,
    z: number,
    r: number,
    color: THREE.ColorRepresentation,
    life: number,
    o: Partial<Pick<Mark, 'rot' | 'alpha' | 'fill' | 'grow' | 'y' | 'fade'>> = {},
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
    };
    if (this.list.length >= N) this.list.shift()!.on = false;
    this.list.push(m);
    return m;
  }
  remove(m: Mark | null) {
    if (m) m.life = Math.min(m.life, m.age + 0.2);
  }
  update(dt: number) {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      m.age += dt;
      m.r += m.grow * dt;
      if (m.age >= m.life) {
        m.on = false;
        this.list.splice(i, 1);
      }
    }
    for (const m of this.list) {
      const k = Math.min(1, (m.life - m.age) / Math.max(0.001, Math.min(m.fade, m.life))) * Math.min(1, m.age / 0.06 + 0.2);
      this.A.setXYZW(n, m.x, m.y + 0.05, m.z, m.r);
      this.B.setXYZW(n, m.rot, MARK[m.kind], m.fill, m.flat ? 1 : 0);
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
