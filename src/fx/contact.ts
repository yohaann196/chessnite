import * as THREE from 'three';
import type { Actor } from '../actors/actor';
import type { BoneName } from '../actors/rig';
import { BULK } from '../actors/view';
import { FAR_SUN, farU } from '../world/light';
import { depthU } from '../core/chain';

const N = 32,
  /** so many of BULK keep the sky from the ground; the others only stand in the way of lamps */ OPEN = 9,
  /** where, slope and strength, and then the parts of the body */ ROW = 2 + BULK.length,
  REACH = 48,
  part = (name: BoneName) => BULK.findIndex(([n]) => n === name),
  /** what throws a shadow in the light of a lamp: from joint to joint, and how much thinner than for the sky */
  LIMBS: [BoneName, BoneName, number][] = [
    ['foot_l', 'ball_l', 1],
    ['foot_r', 'ball_r', 1],
    ['foot_l', 'calf_l', 0.9],
    ['foot_r', 'calf_r', 0.9],
    ['calf_l', 'thigh_l', 1],
    ['calf_r', 'thigh_r', 1],
    ['pelvis', 'spine_03', 0.8],
    ['spine_03', 'Head', 0.62],
    ['upperarm_l', 'upperarm_r', 1.2],
    ['upperarm_l', 'lowerarm_l', 1],
    ['upperarm_r', 'lowerarm_r', 1],
    ['lowerarm_l', 'hand_l', 1],
    ['lowerarm_r', 'hand_r', 1],
  ],
  row = (i: number | string) => `texelFetch(uWho, ivec2(${i}, vWho), 0)`;
/**
 * Somebody who stands on the ground keeps the light of the sky from it. In the shade that is the only shadow there is,
 * and without it people seem to float. Each part of a body counts as a ball (Inigo Quilez, "sphere ambient occlusion");
 * the picture's depth says where the ground is, be it a slope, a stair or a roof. Without it the ground is drawn once
 * more as a small sheet.
 *
 * With the depth at hand people also throw a shadow in the light of a lamp, which the shadow maps know nothing of:
 * worked out for each place on the ground, from the lamp's own place and the limbs in between.
 */
export class Contact {
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  private data = new Float32Array(N * ROW * 4);
  private who = new THREE.DataTexture(this.data, ROW, N, THREE.RGBAFormat, THREE.FloatType);
  private box = this.shape(new THREE.BoxGeometry(2, 2, 2));
  private sheet = this.shape(new THREE.PlaneGeometry(2, 2, 6, 6).rotateX(-Math.PI / 2));
  /** what a white floor in the open gets from the sun and from the sky */ private day = { value: new THREE.Vector2(1, 1) };
  constructor(height16: THREE.Texture) {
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
      uniforms: { ...farU, uWho: { value: this.who }, uH: { value: height16 }, uDepth: depthU.uDepth, uNear: depthU.uNear, uDay: this.day },
      vertexShader: /* glsl */ `uniform highp sampler2D uWho, uH; flat out int vWho; flat out vec4 vAt, vLie, vLamp; out vec3 vW; out float vZ;
        ${FAR_SUN}
        void main() {
          vWho = gl_InstanceID; vAt = ${row(0)}; vLie = ${row(1)}; vLamp = vec4(0.);
          vec2 q = position.xz * vAt.w;
          #ifdef SOFT
          // as far as the shadow of the head
          vec3 l, c = lampAt(vAt.xyz + vec3(0., .3, 0.), vec3(0., 1., 0.), l), by = lampBy(vAt.xz) - vAt.xyz; float reach = 0.;
          if (dot(c, c) > 1e-4 && by.y > 2.1) {
            reach = min(4.5, length(by.xz) * 1.9 / (by.y - 1.9)); vec2 to = -normalize(by.xz + 1e-4); vLamp = vec4(vAt.xyz + by, reach);
            q = to * (position.x * (reach * .5 + vAt.w) + reach * .5) + vec2(-to.y, to.x) * position.z * vAt.w;
          }
          vec3 w = vAt.xyz + vec3(q.x, position.y * (.5 + (vAt.w + reach) * (length(vLie.xy) + .05)), q.y);
          #else
          vec3 w = vAt.xyz + vec3(q.x, dot(vLie.xy, q) + .02, q.y); if (vLie.w > .5) w.y = textureLod(uH, (w.xz + 512.5) / 1025., 0.).r + .04;
          #endif
          vec4 p = viewMatrix * vec4(w, 1.); vW = w; vZ = p.z; gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `uniform highp sampler2D uWho, uDepth, uH; flat in int vWho; flat in vec4 vAt, vLie, vLamp; in vec3 vW; in float vZ; uniform vec2 uNear, uDay;
        ${FAR_SUN}
        const ivec2 LIMB[${LIMBS.length}] = ivec2[${LIMBS.length}](${LIMBS.map(([a, b]) => `ivec2(${part(a) + 2}, ${part(b) + 2})`).join(', ')});
        const float THIN[${LIMBS.length}] = float[${LIMBS.length}](${LIMBS.map((l) => l[2].toFixed(2)).join(', ')});
        // how much of the lamp in direction l a limb hides from w: where the two lines pass each other, and how far apart
        float limb(vec3 w, vec3 l, vec4 a, vec4 b, float thin) {
          vec3 m = b.xyz - a.xyz, o = w - a.xyz; float mm = dot(m, m), ml = dot(m, l), s = clamp((dot(o, m) - dot(o, l) * ml) / max(mm - ml * ml, 1e-4), 0., 1.), t = ml * s - dot(o, l);
          float r = mix(a.w, b.w, s) * thin, e = .02 + max(t, 0.) * .045; return (1. - smoothstep(r - e, r + e, length(o + l * t - m * s))) * smoothstep(0., .04, t);
        }
        // and how far w is from the limb itself
        float beside(vec3 w, vec4 a, vec4 b) { vec3 m = b.xyz - a.xyz, o = w - a.xyz; float s = clamp(dot(o, m) / dot(m, m), 0., 1.); return length(o - m * s) - mix(a.w, b.w, s); }
        void main() {
          vec3 w = vW;
          #ifdef SOFT
          // half the size of the world, and of four places the one furthest away, see Chain
          ivec2 at = ivec2(gl_FragCoord.xy) * 2, last = textureSize(uDepth, 0) - 1; float d = 0.; for (int i = 0; i < 4; i++) d = max(d, texelFetch(uDepth, min(at + ivec2(i & 1, i >> 1), last), 0).r);
          w = cameraPosition + (vW - cameraPosition) * (uNear.x * uNear.y) / ((uNear.y - uNear.x) * d - uNear.y) / vZ;
          #endif
          vec2 q = w.xz - vAt.xz; float above = w.y - (vLie.w > .5 ? textureLod(uH, (w.xz + 512.5) / 1025., 0.).r : vAt.y + dot(vLie.xy, q));
          float k = smoothstep(.12, .03, above) * smoothstep(1., .6, length(q) / vAt.w), hid = 0.; vec3 l = vec3(0., 1., 0.);
          #ifdef SOFT
          // on steps and kerbs too, but not on the legs themselves
          float on = vLamp.w > 0. ? smoothstep(.45, .3, above) * smoothstep(-.6, -.4, above) : 0.;
          if (on > 0.) {
            l = normalize(vLamp.xyz - w); vec2 to = -normalize(vLamp.xz - vAt.xz + 1e-4); on *= smoothstep(vLamp.w + vAt.w, vLamp.w * .8 + vAt.w * .4, dot(q, to));
            // nobody is thicker than this
            vec3 up = vec3(0., .95, 0.), o = w - vAt.xyz - up; o -= l * dot(o, l); if (on > 0. && length(o) < 1.5) {
              vec4 p[${ROW}]; for (int i = 2; i < ${ROW}; i++) p[i] = ${row('i')};
              for (int i = 0; i < ${LIMBS.length}; i++) hid = max(hid, limb(w, l, p[LIMB[i].x], p[LIMB[i].y], THIN[i]));
              vec4 h = p[${part('Head') + 2}]; hid = max(hid, limb(w, l, h, vec4(h.xyz + normalize(h.xyz - p[${part('spine_03') + 2}].xyz) * .12, h.w * .9), 1.));
              if (above > .03) hid *= smoothstep(.02, .07, min(min(beside(w, p[2], p[6]), beside(w, p[4], p[7])), min(beside(w, p[2], p[3]), beside(w, p[4], p[5]))));
            }
            hid *= on;
          }
          #endif
          if (max(k, hid) < .004) discard;
          float open = 1.; if (k > .004) for (int i = 2; i < ${OPEN + 2}; i++) { vec4 b = ${row('i')}; vec3 v = b.xyz - w; float a = max(length(v), b.w * .8); open *= 1. - min(.92, max(v.y, 0.) * b.w * b.w / (a * a * a)); }
          vec3 x; float lamp = dot(lampAt(w, vec3(0., 1., 0.), x), vec3(.21, .72, .07)) * max(l.y, 0.) / 3.1416;
          // a lit room is bright by itself, too, and gets little of the sky
          float room = length(x) - 1., sun = uDay.x * farSun(w, 1.), sky = uDay.y * (1. - .75 * room) + .5 * lamp * room;
          // a little more than there is, the way painters do it
          float all = max(sun + sky + lamp, 1e-4); float left = 1. - vLie.z * (sky * (1. - pow(open, 1.5)) * k + lamp * hid) / all;
          #ifdef SOFT
          gl_FragColor = vec4(1., left, 1., 1.);
          #else
          gl_FragColor = vec4(vec3(left), 1.);
          #endif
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
    this.day.value.set(sun, Math.max(1e-3, sky));
  }
  update(actors: readonly Actor[], eye: THREE.Vector3) {
    const d = this.data;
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
      for (let i = 0; i < OPEN; i++) {
        const p = o + 8 + i * 4;
        x += d[p] / OPEN;
        z += d[p + 2] / OPEN;
      }
      for (let i = 0; i < OPEN; i++) {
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
    this.who.needsUpdate = n > 0;
  }
  /** Before a picture is begun. */
  send(gl: THREE.WebGLRenderer) {
    gl.initTexture(this.who);
  }
}
