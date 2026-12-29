import * as THREE from 'three';
import LEAFMEAN from '../data/leafmeans.json';
import { mulberry } from '../data/world';
import { withFog } from './fog';
import { FAR_SUN, farU, worldU } from './light';
import type { TerrainTextures } from './terrain';

const SQUARES = 256;
/** Where nothing may grow: squares of the build grid under a floor, and one round patch. */
export class Mown {
  private n = new Uint8Array(SQUARES * SQUARES);
  /** one texel for each square of four metres */
  readonly map = new THREE.DataTexture(this.n, SQUARES, SQUARES, THREE.RedFormat);
  /** x, z and radius */
  readonly patch = new THREE.Vector3();
  constructor() {
    this.map.needsUpdate = true;
  }
  add(i: number, j: number, d: 1 | -1) {
    const x = i + SQUARES / 2,
      y = j + SQUARES / 2;
    if (x < 0 || y < 0 || x >= SQUARES || y >= SQUARES) return;
    this.n[y * SQUARES + x] += d;
    this.map.needsUpdate = true;
  }
}
const TUFTS = ['tuft', 'straw'],
  layer = (n: string) => LEAFMEAN.list.indexOf(n),
  mean = (n: string) => (LEAFMEAN.mean as Record<string, number[]>)[n];

/** Where each tuft stands and how it bends; the same for blades and for photographed tufts. */
const PLACE = /* glsl */ `attribute vec4 aInst; attribute vec3 aRoot; uniform highp sampler2D uHeight; uniform sampler2D uNA, uWA, uWB, uT0, uNoise, uMown; uniform vec2 uC; uniform float uCell, uHole, uTime; uniform vec3 uWind, uPatch; uniform vec4 uPush[6];
varying vec3 vCol, vLamp; varying float vSun, vAO;
${FAR_SUN}
float hT(vec2 p) { return texelFetch(uHeight, clamp(ivec2(p), ivec2(0), ivec2(1024)), 0).r; }
float hG(vec2 w) { vec2 p = w + 512., i = floor(p), f = p - i; float a = hT(i), b = hT(i + vec2(1, 0)), c = hT(i + vec2(0, 1)), d = hT(i + vec2(1)); return f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c); }
`;
const NORMAL = /* glsl */ `
vec2 c = floor((uC - aInst.xy) / uCell + .5) * uCell + aInst.xy; float R = length(c - uC), edge = R / (uCell * .5); vec2 gu = (c + 512.) / 1024.; vec4 na = textureLod(uNA, gu, 0.); vec4 t0 = textureLod(uT0, gu, 0.); float hy = hG(c);
float cover = 1. - dot(textureLod(uWA, gu, 0.), vec4(1.)) - dot(textureLod(uWB, gu, 0.), vec4(1.)); vec4 nz = textureLod(uNoise, c * .021, 0.), nf = textureLod(uNoise, c * .13, 0.); float k = smoothstep(.42, .8, cover + (aInst.w - .5) * .4) * smoothstep(1., .8, edge) * step(uHole, R + aInst.z * 5.) * step(.25, hy);
vec3 gN = vec3(na.r * 2. - 1., 0., na.g * 2. - 1.); gN.y = sqrt(max(.05, 1. - dot(gN.xz, gN.xz))); k *= smoothstep(.62, .8, gN.y) * step(.8, na.a) * step(textureLod(uMown, (floor(c * .25) + 128.5) / 256., 0.).r, .001) * step(uPatch.z, length(c - uPatch.xy)) * smoothstep(.6, 2.2, distance(vec3(c.x, hy + .3, c.y), cameraPosition));
float yaw = aInst.z * 6.283, cs = cos(yaw), sn = sin(yaw); vec3 objectNormal = normalize(gN * 1.6 + vec3(aRoot.x * cs - aRoot.z * sn, 0., aRoot.x * sn + aRoot.z * cs) * .5);`;
const BEND = /* glsl */ `
float gust = textureLod(uNoise, c * .009 - uWind.xy * uTime * .055, 0.).r; vec2 wd = uWind.xy * ((gust - .35) * 1.0 + sin(uTime * 2.6 + c.x * .8 + c.y * .6) * .08) * uWind.z; off.xz += wd * t * t * ht;
for (int i = 0; i < 6; i++) { vec2 dv = c - uPush[i].xz; float dd = length(dv); float f = smoothstep(uPush[i].w, 0., dd) * step(abs(hy - uPush[i].y), 1.6); off.xz += dv / max(dd, .05) * f * t * .5; off.y *= 1. - f * .62 * t; }
vec3 transformed = vec3(c.x, hy - .02, c.y) + off; vSun = farSun(vec3(c.x, hy + .5, c.y)); vAO = mix(1., na.b, .8); vec3 lampL; vLamp = lampAt(vec3(c.x, hy + .3, c.y), vec3(0., 1., 0.), lampL); vLamp *= .25 + .75 * max(0., normalize(lampL).y);`;

/** Grass in a square that wraps around the camera, so the same blades stay put as you walk. */
export class Grass {
  readonly group = new THREE.Group();
  private uC = { value: new THREE.Vector2() };
  /** things that push blades aside: xyz and radius */
  readonly pushers = Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, 0, 0));
  private mats: THREE.Material[] = [];
  private shared: Record<string, THREE.IUniform>;
  constructor(tx: TerrainTextures, noise: THREE.Texture, leaves: THREE.Texture, mown: Mown, density: number, reach: number) {
    this.shared = {
      ...farU,
      uHeight: { value: tx.height },
      uNA: { value: tx.normalAo },
      uWA: { value: tx.wA },
      uWB: { value: tx.wB },
      uT0: { value: tx.tint[0] },
      uNoise: { value: noise },
      uLeaves: { value: leaves },
      uC: this.uC,
      uPush: { value: this.pushers },
      uMown: { value: mown.map },
      uPatch: { value: mown.patch },
      uTime: worldU.uTime,
      uWind: worldU.uWind,
    };
    if (density <= 0) return;
    const near = 24 + reach * 10,
      far = 60 + reach * 64;
    this.blades(near, Math.round(near * near * 7 * density));
    this.tufts(near * 1.5, Math.round(near * near * 2.25 * 1.5 * density), 0, 0.72);
    this.tufts(far, Math.round(far * far * 0.62 * density), near * 0.62, 1.15);
  }
  /** single blades, bent */
  private blades(cell: number, count: number) {
    const r = mulberry(cell | 0),
      pos: number[] = [],
      root: number[] = [],
      ix: number[] = [],
      segs = 3;
    for (let b = 0; b < 9; b++) {
      const a = (b / 9) * 6.283 + r() * 1.2,
        d = 0.02 + r() * 0.24,
        rx = Math.cos(a) * d,
        rz = Math.sin(a) * d,
        face = a + 1.57 + (r() - 0.5) * 1.4,
        w = 0.0062 + r() * 0.0058,
        h = 0.45 + r() * 0.75,
        lean = 0.1 + r() * 0.42,
        base = pos.length / 3,
        cx = Math.cos(face),
        cz = Math.sin(face),
        lx = Math.cos(a) * lean,
        lz = Math.sin(a) * lean;
      for (let i = 0; i < segs; i++) {
        const t = i / segs,
          ww = w * (1 - t * 0.5);
        for (const s of [-1, 1]) {
          pos.push(rx + cx * ww * s + lx * t * t, t * h, rz + cz * ww * s + lz * t * t);
          root.push(cx * s, t, cz * s);
        }
      }
      pos.push(rx + lx, h, rz + lz);
      root.push(0, 1, 0);
      for (let i = 0; i < segs; i++) {
        const p = base + i * 2;
        if (i === segs - 1) ix.push(p, p + 1, p + 2);
        else ix.push(p, p + 1, p + 2, p + 1, p + 3, p + 2);
      }
    }
    this.add('blades', cell, count, 0, pos, root, ix, r, {
      place: /* glsl */ `
        float ht = (.13 + .5 * t0.a) * (.55 + .7 * aInst.w) * (.6 + .8 * nz.r) * k, t = aRoot.y; vec3 p = position; p.xz = mat2(cs, sn, -sn, cs) * p.xz; vec3 off = vec3(p.x, p.y * ht, p.z); off.xz *= mix(1., ht * 2.4, .6) * step(.001, k);
        ${BEND}
        float dry = smoothstep(.62, .95, fract(aInst.w * 7.31 + aRoot.y * .02)) * (.35 + .5 * nf.r);
        vCol = mix(t0.rgb * vec3(.92, 1.06, .8), vec3(.36, .28, .14), dry) * mix(mix(.4, 1.24, t), 1., smoothstep(8., 26., R) * .7) * (.84 + .34 * nf.g);`,
      pars: '',
      color: 'diffuseColor.rgb = vCol;',
    });
  }
  /** photographed tufts on crossed cards */
  private tufts(cell: number, count: number, hole: number, wide: number) {
    const r = mulberry((cell | 0) + 7),
      pos: number[] = [],
      root: number[] = [],
      ix: number[] = [];
    for (let b = 0; b < 2; b++) {
      const a = b * 1.45 + 0.3,
        cx = Math.cos(a) * 0.5 * wide,
        cz = Math.sin(a) * 0.5 * wide,
        o = pos.length / 3;
      for (const [s, t] of [
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
      ]) {
        pos.push(cx * s, t, cz * s);
        root.push(s * 0.5 + 0.5, t, 0);
      }
      ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
    this.add('tufts', cell, count, hole, pos, root, ix, r, {
      place: /* glsl */ `
        k *= smoothstep(.34, .55, t0.a + (aInst.z - .5) * .12); float ht = (.16 + .62 * t0.a) * (.6 + .6 * aInst.w) * (.6 + .8 * nz.r) * k, t = aRoot.y; vec3 p = position; p.xz = mat2(cs, sn, -sn, cs) * p.xz; vec3 off = vec3(p.x, p.y * ht, p.z); off.xz *= (.55 + .75 * aInst.w) * step(.001, k);
        // a card is wide, so its foot follows the slope; seen from above two crossed ones are an X: they lean back until they show their faces
        float foot = dot(gN.xz, off.xz) / gN.y; vec3 eye = cameraPosition - vec3(c.x, hy, c.y); off.xz -= normalize(eye.xz + 1e-4) * off.y * 1.2 * smoothstep(.2, .9, eye.y / max(length(eye), .01));
        ${BEND}
        transformed.y -= foot;
        float dry = smoothstep(.45, .8, nf.r + (aInst.w - .5) * .5); vPick = dry > .5 ? 1 : 0; vCard = vec2(fract(aInst.w * 13.7) > .5 ? aRoot.x : 1. - aRoot.x, aRoot.y); vFlat = max(smoothstep(4., 30., R), .3 * smoothstep(.4, .0, t));
        vCol = (dry > .5 ? mix(t0.rgb, vec3(.42, .33, .17), .55) : t0.rgb * vec3(.95, 1.05, .85)) * mix(mix(.46, 1.14, t), .97, vFlat) * (.84 + .34 * nf.g);`,
      pars: 'flat VARY int vPick; VARY vec2 vCard; VARY float vFlat;',
      color: `const int TL[2] = int[2](${TUFTS.map(layer).join(', ')}); const vec3 TM[2] = vec3[2](${TUFTS.map(
        (n) =>
          `vec3(${mean(n)
            .map((v) => (1 / v).toFixed(2))
            .join(', ')})`,
      ).join(', ')});
        vec4 lf = texture(uLeaves, vec3(vCard, float(TL[vPick]))); vec2 dq = fwidth(vCard) * 512.; if (lf.a * (1. + log2(max(max(dq.x, dq.y), 1.)) * .22) < .42) discard; diffuseColor.rgb = vCol * mix(min(lf.rgb * TM[vPick], vec3(2.4)), vec3(1.), vFlat * .75);`,
    });
  }
  private add(
    kind: string,
    cell: number,
    count: number,
    hole: number,
    pos: number[],
    root: number[],
    ix: number[],
    r: () => number,
    code: { place: string; pars: string; color: string },
  ) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aRoot', new THREE.Float32BufferAttribute(root, 3));
    g.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    g.setIndex(ix);
    const inst = new Float32Array(count * 4),
      side = Math.ceil(Math.sqrt(count));
    for (let i = 0; i < count; i++)
      inst.set([(((i % side) + r()) / side) * cell, ((Math.floor(i / side) + r()) / side) * cell, r(), r()], i * 4);
    g.setAttribute('aInst', new THREE.InstancedBufferAttribute(inst, 4));
    g.instanceCount = count;
    const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    m.defines = { SUN_QUICK: '' };
    m.onBeforeCompile = (s) => {
      withFog(s);
      Object.assign(s.uniforms, this.shared, { uCell: { value: cell }, uHole: { value: hole } });
      s.vertexShader = `${PLACE}${code.pars.replaceAll('VARY', 'out')}\n${s.vertexShader}`
        .replace('#include <beginnormal_vertex>', NORMAL)
        .replace('#include <begin_vertex>', code.place);
      s.fragmentShader =
        `precision highp sampler2DArray; uniform sampler2DArray uLeaves; varying vec3 vCol, vLamp; varying float vSun, vAO; ${code.pars.replaceAll('VARY', 'in')}\n${s.fragmentShader}`
          .replace('#include <color_fragment>', code.color)
          .replace('#include <dithering_fragment>', 'gl_FragColor.a = 0.;') // it is darker at the root already, see Renderer
          .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
          .replace(
            '#include <lights_fragment_begin>',
            /* glsl */ `#include <lights_fragment_begin>
          #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.05, 1.1, .5) * .42 * pow(max(0., dot(-geometryViewDir, directLight.direction)), 4.) * RECIPROCAL_PI;
          #endif
          reflectedLight.directDiffuse *= vSun; reflectedLight.directDiffuse += vLamp * diffuseColor.rgb * RECIPROCAL_PI; reflectedLight.indirectDiffuse *= vAO;`,
          );
    };
    m.customProgramCacheKey = () => `grass-${kind}`;
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.mats.push(m);
  }
  update(eye: THREE.Vector3) {
    this.uC.value.set(eye.x, eye.z);
  }
  dispose() {
    this.group.children.forEach((c) => (c as THREE.Mesh).geometry.dispose());
    this.mats.forEach((m) => m.dispose());
    this.group.clear();
  }
}
