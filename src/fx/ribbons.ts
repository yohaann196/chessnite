import * as THREE from 'three';
import { worldU } from '../world/light';
import { IN_FRONT, airU } from './sheets';

const N = 2048,
  c = new THREE.Color();
/** Thin bright lines that are gone at once: tracers, sparks of a wire, a rope. */
export class Ribbons {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private g = new THREE.InstancedBufferGeometry();
  private head = 0;
  private A: THREE.InstancedBufferAttribute;
  private B: THREE.InstancedBufferAttribute;
  private C: THREE.InstancedBufferAttribute;
  private T: THREE.InstancedBufferAttribute;
  private lo = N;
  private hi = -1;
  private until = -1;
  constructor() {
    this.g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    this.g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (k: number) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k);
      b.setUsage(THREE.DynamicDrawUsage);
      return b;
    };
    this.g.setAttribute('aA', (this.A = mk(4)));
    this.g.setAttribute('aB', (this.B = mk(4)));
    this.g.setAttribute('aC', (this.C = mk(4)));
    this.g.setAttribute('aT', (this.T = mk(3)));
    this.g.instanceCount = N;
    (this.T.array as Float32Array).fill(-1e6);
    const m = (this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      uniforms: { uTime: worldU.uTime, ...airU },
      vertexShader:
        /* glsl */ `attribute vec4 aA, aB, aC; attribute vec3 aT; uniform float uTime; varying vec2 vP; varying vec4 vC; varying float vK, vZ; flat varying float vThin;
        void main() {
          float k = (uTime - aT.x) / aT.y; vK = k; if (k >= 1. || k < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec3 a = (viewMatrix * vec4(aA.xyz, 1.)).xyz, b = (viewMatrix * vec4(aB.xyz, 1.)).xyz; float n = -.15; if (a.z > n && b.z > n) { gl_Position = vec4(2., 2., 2., 1.); return; }
          if (a.z > n) a = mix(b, a, (n - b.z) / (a.z - b.z)); if (b.z > n) b = mix(a, b, (n - a.z) / (b.z - a.z));
          vec3 d = b - a; d /= max(length(d), 1e-4); vec3 p = mix(a, b, position.x), e = normalize(cross(d, normalize(p))); float w = mix(aA.w, aB.w, position.x), px = -p.z * .0011; vThin = min(1., mix(aA.w, aB.w, .5) / px); w = max(w, px);
          p += e * position.y * w; vP = position.xy; vC = aC; vZ = p.z; gl_Position = projectionMatrix * vec4(p, 1.);
        }`
          .replace('varying vec2 vP;', 'varying vec2 vP; varying float vSolid;')
          .replace('vP = position.xy;', 'vP = position.xy; vSolid = aT.z;'),
      fragmentShader: /* glsl */ `varying vec2 vP; varying vec4 vC; varying float vK, vZ, vSolid; flat varying float vThin;
        #include <common>
        ${IN_FRONT}
        void main() {
          float e = 1. - abs(vP.y), core = vSolid > .5 ? smoothstep(0., .35, e) : e * e * (.35 + .65 * vP.x), a = core * vC.a * vThin * (vSolid > .5 ? 1. : 1. - vK) * inFront(vZ, .02);
          if (a < .003) discard; gl_FragColor = vec4(vC.rgb * a, vSolid > .5 ? a : a * .15);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 21;
  }
  /** Brightest at `b`. A solid one is a rope or a wire, not light. */
  add(
    a: THREE.Vector3,
    b: THREE.Vector3,
    w0: number,
    w1: number,
    color: THREE.ColorRepresentation,
    life: number,
    bright = 1,
    alpha = 1,
    solid = false,
  ) {
    const i = this.head;
    this.head = (i + 1) % N;
    c.set(color);
    this.A.setXYZW(i, a.x, a.y, a.z, w0);
    this.B.setXYZW(i, b.x, b.y, b.z, w1);
    this.C.setXYZW(i, c.r * bright, c.g * bright, c.b * bright, alpha);
    this.T.setXYZ(i, worldU.uTime.value - 1e-4, life, solid ? 1 : 0);
    this.until = Math.max(this.until, worldU.uTime.value + life);
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i);
  }
  /** none is to be seen */
  get idle() {
    return worldU.uTime.value > this.until;
  }
  flush() {
    if (this.hi < 0) return;
    for (const [b, k] of [
      [this.A, 4],
      [this.B, 4],
      [this.C, 4],
      [this.T, 3],
    ] as const) {
      b.clearUpdateRanges();
      b.addUpdateRange(this.lo * k, (this.hi - this.lo + 1) * k);
      b.needsUpdate = true;
    }
    this.lo = N;
    this.hi = -1;
  }
  clear() {
    (this.T.array as Float32Array).fill(-1e6);
    this.until = -1;
    this.lo = 0;
    this.hi = N - 1;
  }
}
