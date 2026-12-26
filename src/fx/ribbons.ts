import * as THREE from 'three';
import { worldU } from '../world/materials';

const N = 4096;
const c = new THREE.Color();
/** Short glowing line pieces: projectile trails, beams, lightning, aim previews. */
export class Ribbons {
  readonly mesh: THREE.Mesh;
  private g = new THREE.InstancedBufferGeometry();
  private head = 0;
  private A: THREE.InstancedBufferAttribute;
  private B: THREE.InstancedBufferAttribute;
  private C: THREE.InstancedBufferAttribute;
  private T: THREE.InstancedBufferAttribute;
  private lo = N;
  private hi = -1;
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
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: worldU.uTime },
      vertexShader: /* glsl */ `attribute vec4 aA, aB, aC; attribute vec3 aT; uniform float uTime; varying vec2 vP; varying vec4 vC; varying float vK, vL;
        void main() { float k = (uTime - aT.x) / aT.y; vK = k; if (k >= 1. || k < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; } vec3 a = (viewMatrix * vec4(aA.xyz, 1.)).xyz, b = (viewMatrix * vec4(aB.xyz, 1.)).xyz; vec3 d = b - a; vL = length(d); d /= max(vL, 1e-4); vec3 p = mix(a, b, position.x); vec3 n = normalize(cross(d, normalize(p))); float w = mix(aA.w, aB.w, position.x) * (aT.z > .5 ? 1. : 1. - k * .6); w = max(w, -p.z * .0009); p += n * position.y * w + d * (position.x * 2. - 1.) * w * .35; vP = vec2(position.x, position.y); vC = aC; gl_Position = projectionMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */ `varying vec2 vP; varying vec4 vC; varying float vK, vL;\n#include <common>
        void main() { float e = 1. - abs(vP.y); float core = smoothstep(.45, .95, e), halo = e * e; vec3 c = vC.rgb * (halo * .8 + core * 1.6) + vec3(core * .9) * vC.a; gl_FragColor = vec4(c * (1. - vK) * (1. - vK) * vC.a, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`,
    });
    this.mesh = new THREE.Mesh(this.g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 21;
  }
  /** `hold` keeps the full width for the whole life (beams). */
  add(
    a: THREE.Vector3,
    b: THREE.Vector3,
    w0: number,
    w1: number,
    color: THREE.ColorRepresentation,
    life: number,
    alpha = 1,
    bright = 1.6,
    hold = false,
  ) {
    const i = this.head;
    this.head = (i + 1) % N;
    c.set(color);
    this.A.setXYZW(i, a.x, a.y, a.z, w0);
    this.B.setXYZW(i, b.x, b.y, b.z, w1);
    this.C.setXYZW(i, c.r * bright, c.g * bright, c.b * bright, alpha);
    this.T.setXYZ(i, worldU.uTime.value - 1e-4, life, hold ? 1 : 0);
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i);
  }
  /** Jagged bolt between two points. */
  lightning(a: THREE.Vector3, b: THREE.Vector3, color: THREE.ColorRepresentation, w = 0.09, life = 0.22) {
    const n = Math.max(3, Math.min(14, Math.ceil(a.distanceTo(b) / 1.1))),
      p = a.clone(),
      q = new THREE.Vector3(),
      j = a.distanceTo(b) * 0.06 + 0.15;
    for (let i = 1; i <= n; i++) {
      q.lerpVectors(a, b, i / n);
      if (i < n) q.add(new THREE.Vector3((Math.random() - 0.5) * j * 2, (Math.random() - 0.5) * j * 2, (Math.random() - 0.5) * j * 2));
      this.add(p, q, w, w, color, life, 1, 2.6);
      p.copy(q);
    }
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
    this.lo = 0;
    this.hi = N - 1;
  }
}
