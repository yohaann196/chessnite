import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import { BULK } from '../actors/view';
import { FAR_SUN, farU } from '../world/light';
import { airU } from './sheets';

const N = 32,
  /** where, slope and strength, and then the parts of the body */ ROW = 2 + BULK.length,
  REACH = 48;
/**
 * Somebody who stands on the ground keeps the light of the sky from it. In the shade that is the only shadow there is,
 * and without it people seem to float. Each part of a body counts as a ball (Inigo Quilez, "sphere ambient occlusion");
 * the picture's depth says where the ground is, be it a slope, a stair or a roof. Without it the ground is drawn once
 * more as a small sheet.
 */
export class Contact {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private data = new THREE.InstancedInterleavedBuffer(new Float32Array(N * ROW * 4), ROW * 4);
  private box = this.shape(new THREE.BoxGeometry(2, 2, 2));
  private sheet = this.shape(new THREE.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2));
  /** how much of the light on open ground comes from the sky */ private share = { value: 0.5 };
  constructor(height16: THREE.Texture) {
    this.data.setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: { ...farU, uH: { value: height16 }, uDepth: airU.uDepth, uView: airU.uView, uShare: this.share },
      vertexShader: /* glsl */ `attribute vec4 aAt, aLie, ${BULK.map((_, i) => `aP${i}`).join(', ')}; uniform highp sampler2D uH;
        flat out vec4 vAt, vLie, vP[${BULK.length}]; out vec3 vW; out float vZ;
        void main() {
          vAt = aAt; vLie = aLie; ${BULK.map((_, i) => `vP[${i}] = aP${i};`).join(' ')}
          vec2 q = position.xz * aAt.w;
          #ifdef SOFT
          vec3 w = aAt.xyz + vec3(q.x, position.y * (.5 + aAt.w * length(aLie.xy)), q.y);
          #else
          vec3 w = aAt.xyz + vec3(q.x, dot(aLie.xy, q) + .02, q.y); if (aLie.w > .5) w.y = textureLod(uH, (w.xz + 512.5) / 1025., 0.).r + .04;
          #endif
          vec4 p = viewMatrix * vec4(w, 1.); vW = w; vZ = p.z; gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `flat in vec4 vAt, vLie, vP[${BULK.length}]; in vec3 vW; in float vZ; uniform highp sampler2D uDepth, uH; uniform vec4 uView; uniform float uShare;
        ${FAR_SUN}
        void main() {
          vec3 w = vW;
          #ifdef SOFT
          float d = texture(uDepth, gl_FragCoord.xy * uView.xy).r; w = cameraPosition + (vW - cameraPosition) * (uView.z * uView.w) / ((uView.w - uView.z) * d - uView.w) / vZ;
          #endif
          vec2 q = w.xz - vAt.xz; float above = w.y - (vLie.w > .5 ? textureLod(uH, (w.xz + 512.5) / 1025., 0.).r : vAt.y + dot(vLie.xy, q));
          float k = vLie.z * smoothstep(.12, .03, above) * smoothstep(1., .6, length(q) / vAt.w); if (k < .004) discard;
          float open = 1.; for (int i = 0; i < ${BULK.length}; i++) { vec3 v = vP[i].xyz - w; float r = vP[i].w, l = max(length(v), r * .8); open *= 1. - min(.92, max(v.y, 0.) * r * r / (l * l * l)); }
          // a little more than there is, the way painters do it
          gl_FragColor = vec4(vec3(1. - (1. - pow(open, 2.4)) * k * mix(1., uShare, farSun(w))), 1.);
        }`,
    });
    this.mesh = new THREE.Mesh(this.sheet, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -5;
  }
  private shape(from: THREE.BufferGeometry) {
    const g = new THREE.InstancedBufferGeometry();
    g.index = from.index;
    g.setAttribute('position', from.attributes.position);
    const row = (name: string, i: number) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4));
    row('aAt', 0);
    row('aLie', 1);
    BULK.forEach((_, i) => row(`aP${i}`, i + 2));
    g.instanceCount = 0;
    return g;
  }
  /** With the picture's depth, or without. */
  soft(on: boolean) {
    if (on) this.mat.defines.SOFT = 1;
    else delete this.mat.defines.SOFT;
    this.mesh.geometry = on ? this.box : this.sheet;
    // from inside the box one still sees its far sides
    this.mat.side = on ? THREE.BackSide : THREE.FrontSide;
    this.mat.depthTest = !on;
    this.mat.needsUpdate = true;
  }
  /** The light of the day: on a white floor, from the sun and from the sky. */
  sky(sun: number, sky: number) {
    this.share.value = sky / Math.max(1e-3, sun + sky);
  }
  update(actors: readonly Actor[], eye: THREE.Vector3) {
    const d = this.data.array as Float32Array;
    let n = 0;
    for (const a of actors) {
      if (n === N) break;
      const far = a.pos.distanceTo(eye);
      if (!a.view?.seen || far > REACH || a.body.swim || a.seat) continue;
      const o = n * ROW * 4,
        solid = a.view.bulk(d, o + 8) * Math.min(1, (REACH - far) / 12);
      if (solid < 0.01) continue;
      let x = 0,
        z = 0,
        wide = 0;
      for (let i = 0; i < BULK.length; i++) {
        const p = o + 8 + i * 4;
        x += d[p] / BULK.length;
        z += d[p + 2] / BULK.length;
      }
      for (let i = 0; i < BULK.length; i++) {
        const p = o + 8 + i * 4;
        wide = Math.max(wide, Math.hypot(d[p] - x, d[p + 2] - z));
      }
      const { pos, normal, floor } = a.body,
        up = Math.max(0.5, normal.y),
        sx = -normal.x / up,
        sz = -normal.z / up;
      d.set([x, pos.y + sx * (x - pos.x) + sz * (z - pos.z), z, wide + 0.9, sx, sz, solid, +(floor === 'ground')], o);
      n++;
    }
    this.box.instanceCount = this.sheet.instanceCount = n;
    this.data.clearUpdateRanges();
    this.data.addUpdateRange(0, n * ROW * 4);
    this.data.needsUpdate = n > 0;
  }
}
