import * as THREE from 'three';
import { mulberry } from '../data/world';
import { withFog } from './fog';
import { worldU } from './materials';
import { BOARD, type TerrainTextures } from './terrain';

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
/** Grass tufts in a square that wraps around the camera, so the same blades stay put as you walk. */
export class Grass {
  readonly group = new THREE.Group();
  private uC = { value: new THREE.Vector2() };
  /** things that push blades aside: xyz and radius */
  readonly pushers = Array.from({ length: 6 }, () => new THREE.Vector4(0, -999, 0, 0));
  private mats: THREE.Material[] = [];
  constructor(
    tx: TerrainTextures,
    noise: THREE.Texture,
    private mown: Mown,
    density: number,
    reach: number,
  ) {
    if (density <= 0) return;
    const nearCell = 26 + reach * 12,
      farCell = 56 + reach * 60;
    this.add(tx, noise, nearCell, Math.round(nearCell * nearCell * 5.2 * density), 5, 3, 0, 1);
    this.add(tx, noise, farCell, Math.round(farCell * farCell * 1.5 * density), 4, 1, nearCell * 0.42, 1.5);
  }
  private add(
    tx: TerrainTextures,
    noise: THREE.Texture,
    cell: number,
    count: number,
    blades: number,
    segs: number,
    hole: number,
    wide: number,
  ) {
    const r = mulberry(cell | 0),
      pos: number[] = [],
      root: number[] = [],
      ix: number[] = [];
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * 6.283 + r() * 1.2,
        d = 0.04 + r() * 0.17,
        rx = Math.cos(a) * d,
        rz = Math.sin(a) * d,
        face = a + 1.57 + (r() - 0.5) * 1.4,
        w = (0.034 + r() * 0.022) * wide,
        h = 0.72 + r() * 0.42,
        lean = 0.1 + r() * 0.24,
        base = pos.length / 3;
      const cx = Math.cos(face),
        cz = Math.sin(face),
        lx = Math.cos(a) * lean,
        lz = Math.sin(a) * lean;
      for (let i = 0; i < segs; i++) {
        const t = i / segs,
          ww = w * (1 - t * 0.55);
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
    m.onBeforeCompile = (s) => {
      withFog(s);
      Object.assign(s.uniforms, {
        uHeight: { value: tx.height },
        uNA: { value: tx.normalAo },
        uWA: { value: tx.wA },
        uWB: { value: tx.wB },
        uT0: { value: tx.tint[0] },
        uNoise: { value: noise },
        uC: this.uC,
        uCell: { value: cell },
        uHole: { value: hole },
        uPush: { value: this.pushers },
        uMown: { value: this.mown.map },
        uPatch: { value: this.mown.patch },
        uTime: worldU.uTime,
        uWind: worldU.uWind,
        uSunMask: worldU.uSunMask,
        uSunColor: worldU.uSunColor,
      });
      s.vertexShader =
        /* glsl */ `attribute vec4 aInst; attribute vec3 aRoot; uniform highp sampler2D uHeight; uniform sampler2D uNA, uWA, uWB, uT0, uNoise, uSunMask; uniform vec2 uC; uniform float uCell, uHole, uTime; uniform vec3 uWind; uniform vec4 uPush[6]; uniform sampler2D uMown; uniform vec3 uPatch; varying vec3 vCol; varying float vSun;
        ${BOARD} float hT(vec2 p) { return texelFetch(uHeight, clamp(ivec2(p), ivec2(0), ivec2(1024)), 0).r; }
        float hG(vec2 w) { vec2 p = w + 512., i = floor(p), f = p - i; float a = hT(i), b = hT(i + vec2(1, 0)), c = hT(i + vec2(0, 1)), d = hT(i + vec2(1)); return f.x > f.y ? a + f.x * (b - a) + f.y * (d - b) : a + f.y * (c - a) + f.x * (d - c); }
        ${s.vertexShader}`
          .replace(
            '#include <beginnormal_vertex>',
            /* glsl */ `
          vec2 c = floor((uC - aInst.xy) / uCell + .5) * uCell + aInst.xy; float R = length(c - uC), edge = R / (uCell * .5); vec2 gu = (c + 512.) / 1024.; vec3 na = textureLod(uNA, gu, 0.).rgb; vec4 t0 = textureLod(uT0, gu, 0.); float hy = hG(c);
          float cover = 1. - dot(textureLod(uWA, gu, 0.), vec4(1.)) - dot(textureLod(uWB, gu, 0.), vec4(1.)); vec4 nz = textureLod(uNoise, c * .021, 0.); float k = smoothstep(.42, .8, cover + (aInst.w - .5) * .4) * smoothstep(1., .82, edge) * step(uHole, R + aInst.z * 5.) * step(.25, hy);
          vec3 gN = vec3(na.r * 2. - 1., 0., na.g * 2. - 1.); gN.y = sqrt(max(.05, 1. - dot(gN.xz, gN.xz))); k *= smoothstep(.62, .8, gN.y) * step(textureLod(uMown, (floor(c * .25) + 128.5) / 256., 0.).r, .001) * step(uPatch.z, length(c - uPatch.xy));
          float yaw = aInst.z * 6.283, cs = cos(yaw), sn = sin(yaw); vec3 objectNormal = normalize(gN + vec3(aRoot.x * cs - aRoot.z * sn, 0., aRoot.x * sn + aRoot.z * cs) * .32);`,
          )
          .replace(
            '#include <begin_vertex>',
            /* glsl */ `
          float ht = (.20 + .42 * t0.a) * (.62 + .55 * aInst.w) * (.68 + .7 * nz.r) * k, t = aRoot.y; vec3 p = position; p.xz = mat2(cs, sn, -sn, cs) * p.xz; vec3 off = vec3(p.x * mix(1., min(1.5, ht * 2.2), .6) * step(.001, k), p.y * ht, p.z * mix(1., min(1.5, ht * 2.2), .6) * step(.001, k));
          float gust = textureLod(uNoise, c * .009 - uWind.xy * uTime * .055, 0.).r; vec2 wd = uWind.xy * ((gust - .35) * 1.15 + sin(uTime * 2.6 + c.x * .8 + c.y * .6) * .09) * uWind.z; off.xz += wd * t * t * ht;
          for (int i = 0; i < 6; i++) { vec2 dv = c - uPush[i].xz; float dd = length(dv); float f = smoothstep(uPush[i].w, 0., dd) * step(abs(hy - uPush[i].y), 1.6); off.xz += dv / max(dd, .05) * f * t * .5; off.y *= 1. - f * .62 * t; }
          vec3 transformed = vec3(c.x, hy - .02, c.y) + off; vCol = t0.rgb * mix(.46, 1.04, t); vCol = mix(vec3(dot(vCol, vec3(.3, .59, .11))), vCol, .72) * vec3(.93, .89, 1.12); vCol *= (1. + boardShade(c, .35)) * (.90 + .22 * nz.g) * mix(1., na.b, .8) * (1. + smoothstep(.55, .85, gust) * .16 * t); vSun = textureLod(uSunMask, gu, 0.).r;`,
          );
      s.fragmentShader = `varying vec3 vCol; varying float vSun;\n${s.fragmentShader}`
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directDiffuse *= vSun;');
    };
    m.customProgramCacheKey = () => 'grass';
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
