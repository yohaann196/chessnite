import * as THREE from 'three';
import GROUND from '../data/ground.json';
import type { Island } from './island';
import { withFog } from './fog';
import { worldU } from './materials';

export interface TerrainTextures {
  height: THREE.DataTexture;
  normalAo: THREE.DataTexture;
  wA: THREE.DataTexture;
  wB: THREE.DataTexture;
  tint: THREE.DataTexture[];
}
export function terrainTextures(isl: Island): TerrainTextures {
  const { n, m, t } = isl.head;
  const h = new THREE.DataTexture(isl.field.data as Float32Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.FloatType);
  h.needsUpdate = true;
  const rgba = (d: Uint8Array, s: number, srgb = false) => {
    const x = new THREE.DataTexture(d as Uint8Array<ArrayBuffer>, s, s, THREE.RGBAFormat);
    x.generateMipmaps = true;
    x.minFilter = THREE.LinearMipmapLinearFilter;
    x.magFilter = THREE.LinearFilter;
    x.anisotropy = 4;
    if (srgb) x.colorSpace = THREE.SRGBColorSpace;
    x.needsUpdate = true;
    return x;
  };
  return {
    height: h,
    normalAo: rgba(isl.normalAo, n - 1),
    wA: rgba(isl.weightsA, m),
    wB: rgba(isl.weightsB, m),
    tint: isl.tints.map((d) => rgba(d, t, true)),
  };
}

/** Shared GLSL: chessboard mowing pattern in linear colour. */
export const BOARD = /* glsl */ `
float boardShade(vec2 w, float soft) {
  vec2 t = (w + 400.) / 12.5, f = abs(fract(t) - .5); vec2 e = smoothstep(.5, .5 - soft / 12.5, f); float s = mod(floor(t.x) + floor(t.y), 2.) * 2. - 1.;
  vec2 q = (w + 400.) / 100.; float b = mod(floor(q.x) + floor(q.y), 2.) * 2. - 1.; float inside = step(max(abs(w.x), abs(w.y)), 400.);
  return (s * e.x * e.y * .125 + b * .055) * inside;
}`;

const Q = 16,
  LEVELS = 5,
  R0 = 72;
interface Node {
  x: number;
  z: number;
  size: number;
  level: number;
  box: THREE.Box3;
  kids: Node[] | null;
}

/** Continuous level-of-detail terrain: quadtree patches that morph into their parents in the vertex shader. */
export class Terrain {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  private roots: Node[] = [];
  private attr: THREE.InstancedBufferAttribute;
  private geo = new THREE.InstancedBufferGeometry();
  private frustum = new THREE.Frustum();
  private pm = new THREE.Matrix4();
  private uEye = { value: new THREE.Vector3() };
  private n = 0;
  detail = 1;
  constructor(isl: Island, tx: TerrainTextures, color: THREE.DataArrayTexture, nh: THREE.DataArrayTexture) {
    const pos: number[] = [],
      ix: number[] = [];
    for (let j = 0; j <= Q; j++) for (let i = 0; i <= Q; i++) pos.push(i, 0, j);
    for (let j = 0; j < Q; j++)
      for (let i = 0; i < Q; i++) {
        const a = j * (Q + 1) + i,
          b = a + 1,
          c = a + Q + 1,
          d = c + 1;
        ix.push(a, d, b, a, c, d);
      }
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        pos.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    this.geo.setIndex(ix);
    this.attr = new THREE.InstancedBufferAttribute(new Float32Array(1200 * 4), 4);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('aPatch', this.attr);
    const H = isl.field.data,
      n = isl.head.n;
    const build = (x: number, z: number, level: number): Node => {
      const size = Q << level,
        box = new THREE.Box3(new THREE.Vector3(x - 512, 1e9, z - 512), new THREE.Vector3(x + size - 512, -1e9, z + size - 512));
      let kids: Node[] | null = null;
      if (level > 0) {
        const h = size / 2;
        kids = [build(x, z, level - 1), build(x + h, z, level - 1), build(x, z + h, level - 1), build(x + h, z + h, level - 1)];
        for (const k of kids) {
          box.min.y = Math.min(box.min.y, k.box.min.y);
          box.max.y = Math.max(box.max.y, k.box.max.y);
        }
      } else
        for (let j = z; j <= z + size; j++)
          for (let i = x; i <= x + size; i++) {
            const v = H[j * n + i];
            if (v < box.min.y) box.min.y = v;
            if (v > box.max.y) box.max.y = v;
          }
      return { x, z, size, level, box, kids };
    };
    const top = Q << (LEVELS - 1);
    for (let z = 0; z < 1024; z += top) for (let x = 0; x < 1024; x += top) this.roots.push(build(x, z, LEVELS - 1));
    this.material = terrainMaterial(tx, color, nh, this.uEye);
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terrain';
  }
  update(cam: THREE.Camera) {
    this.uEye.value.setFromMatrixPosition(cam.matrixWorld);
    this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pm);
    this.n = 0;
    for (const r of this.roots) this.visit(r, false);
    this.geo.instanceCount = this.n;
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(0, this.n * 4);
    this.attr.needsUpdate = true;
  }
  private visit(o: Node, forced: boolean) {
    if (!this.frustum.intersectsBox(o.box)) return;
    const range = R0 * this.detail * (1 << (o.level - 1));
    if (o.kids && !forced && o.box.distanceToPoint(this.uEye.value) < range) {
      for (const k of o.kids) this.visit(k, false);
      return;
    }
    if (this.n >= 1200) return;
    const i = this.n++ * 4,
      a = this.attr.array as Float32Array;
    a[i] = o.x;
    a[i + 1] = o.z;
    a[i + 2] = 1 << o.level;
    a[i + 3] = o.level === LEVELS - 1 ? 1e6 : R0 * this.detail * (1 << o.level);
  }
  get patches() {
    return this.n;
  }
}

const L = (k: string) => GROUND.indexOf(k);
function terrainMaterial(tx: TerrainTextures, color: THREE.DataArrayTexture, nh: THREE.DataArrayTexture, uEye: { value: THREE.Vector3 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, {
      uHeight: { value: tx.height },
      uNA: { value: tx.normalAo },
      uWA: { value: tx.wA },
      uWB: { value: tx.wB },
      uT0: { value: tx.tint[0] },
      uT1: { value: tx.tint[1] },
      uT2: { value: tx.tint[2] },
      uGC: { value: color },
      uGN: { value: nh },
      uEye,
      uTime: worldU.uTime,
      uSunMask: worldU.uSunMask,
    });
    s.vertexShader =
      `attribute vec4 aPatch; uniform highp sampler2D uHeight; uniform vec3 uEye; varying vec3 vW;\nfloat hAt(vec2 p) { return texelFetch(uHeight, clamp(ivec2(p + .5), ivec2(0), ivec2(1024)), 0).r; }\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec2 g = position.xz, odd = mod(g, 2.), gp = aPatch.xy + g * aPatch.z, gq = gp - odd * aPatch.z; float ha = hAt(gp), hb = hAt(gq);
        float k = clamp((distance(vec3(gp.x - 512., ha, gp.y - 512.), uEye) / aPatch.w - .82) / .17, 0., 1.); vec2 gg = mix(gp, gq, k);
        vec3 transformed = vec3(gg.x - 512., mix(ha, hb, k), gg.y - 512.); vW = transformed;`,
      );
    s.fragmentShader =
      `precision highp sampler2DArray; uniform sampler2DArray uGC, uGN; uniform sampler2D uNA, uWA, uWB, uT0, uT1, uT2, uSunMask; uniform float uTime; varying vec3 vW;\nvec3 tN; float tAO, tRough, tSpark;\n${BOARD}\n
      vec4 gs(int l, vec2 uv, inout vec2 nn, float w) { vec3 h = texture(uGN, vec3(uv, float(l))).rgb; nn = h.xy * 2. - 1.; return vec4(texture(uGC, vec3(uv, float(l))).rgb, h.z); }
      ${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        vec2 uvG = (vW.xz + 512.) / 1024.; vec3 na = texture(uNA, uvG).rgb; tN = vec3(na.r * 2. - 1., 0., na.g * 2. - 1.); tN.y = sqrt(max(.02, 1. - dot(tN.xz, tN.xz))); tAO = na.b * 1.02;
        vec4 a = texture(uWA, uvG), b = texture(uWB, uvG); float grass = max(0., 1. - dot(a, vec4(1.)) - dot(b, vec4(1.))); vec4 t0 = texture(uT0, uvG); vec3 tS = texture(uT1, uvG).rgb, tR = texture(uT2, uvG).rgb;
        float camD = distance(vW, cameraPosition); float far = smoothstep(30., 150., camD); float macro = texture(uGN, vec3(vW.xz * .0137, 0.)).b * .5 + texture(uGN, vec3(vW.zx * .0041, 5.)).b * .5;
        float board = boardShade(vW.xz, .35 + camD * .01); vec3 C[9]; float W[9]; float hh[9]; vec2 nn[9]; vec2 nd;
        for (int i = 0; i < 9; i++) { W[i] = 0.; C[i] = vec3(0.); hh[i] = 0.; nn[i] = vec2(0.); }
        W[0] = grass; W[1] = a.r; W[2] = a.g; W[3] = a.b; W[4] = a.a; W[5] = b.r; W[6] = b.g; W[7] = b.b; W[8] = b.a; vec4 q;
        if (W[0] > .01) { q = gs(0, vW.xz / 4.6, nd, 0.); vec4 q2 = gs(0, vW.zx / 17., nn[0], 0.); C[0] = t0.rgb * mix(q.rgb * (.72 + .36 * q2.g), vec3(.86), far * .6) * (1. + board); hh[0] = q.a; nn[0] = nd * (1. - far) * .8; }
        if (W[1] > .01) { q = gs(1, vW.xz / 5.6, nn[1], 0.); C[1] = q.rgb * vec3(1.02, .97, .92); hh[1] = q.a; }
        if (W[2] > .01) { q = gs(2, vW.xz / 3.7, nn[2], 0.); C[2] = q.rgb * mix(vec3(1.), tR * 1.55, .8); hh[2] = q.a * 1.2; }
        if (W[3] > .01) { q = gs(3, vW.xz / 6.5, nn[3], 0.); C[3] = tS * q.rgb * (1. + board * .5); hh[3] = q.a * .7; }
        if (W[4] > .01) { vec3 an = abs(tN); an = pow(an, vec3(5.)); an /= an.x + an.y + an.z; vec2 n1, n2, n3; vec4 qx = an.x > .02 ? gs(4, vW.zy / 8.5, n1, 0.) : vec4(0.), qy = an.y > .02 ? gs(4, vW.xz / 8.5, n2, 0.) : vec4(0.), qz = an.z > .02 ? gs(4, vW.xy / 8.5, n3, 0.) : vec4(0.); q = qx * an.x + qy * an.y + qz * an.z;
          float red = clamp((tR.r - tR.b) * 2.2, 0., 1.); float band = sin(vW.y * 1.55 + macro * 5.) * .5 + .5; C[4] = tR * q.rgb * 1.28 * mix(1., .78 + .36 * band, red) * mix(vec3(1.), vec3(1.08, .93, .85), red * band); hh[4] = q.a * 1.1; nn[4] = n1 * an.x + n2 * an.y + n3 * an.z; }
        if (W[5] > .01) { q = gs(5, vW.xz / 11., nn[5], 0.); C[5] = q.rgb * q.rgb * vec3(.97, .99, 1.04) * (1. + board * .35); hh[5] = q.a * .9 + .25; }
        if (W[6] > .01) { q = gs(6, vW.xz / 4., nn[6], 0.); C[6] = q.rgb; hh[6] = q.a; }
        if (W[7] > .01) { q = gs(7, vW.xz / 4.2, nn[7], 0.); C[7] = q.rgb * 1.08 * (1. + board); hh[7] = q.a; }
        if (W[8] > .01) { q = gs(8, vW.xz / 10., nn[8], 0.); C[8] = q.rgb * vec3(1.12, 1.03, 1.2) * (1. + board); hh[8] = q.a; }
        float top = 0.; for (int i = 0; i < 9; i++) if (W[i] > .01) { W[i] = W[i] + (hh[i] - .5) * .42 * min(1., W[i] * 5.); top = max(top, W[i]); }
        float sum = 0.; vec3 alb = vec3(0.); vec2 dn = vec2(0.); for (int i = 0; i < 9; i++) { float w = max(0., W[i] - top + .22); if (w > 0. && hh[i] + W[i] > .012) { alb += C[i] * w; dn += nn[i] * w; sum += w; W[i] = w; } else W[i] = 0.; } alb /= sum; dn /= sum; tSpark = W[5] / sum;
        alb *= .90 + .22 * macro; float wet = smoothstep(.75, -.1, vW.y + macro * .4) * step(-20., vW.y); alb *= mix(vec3(1.), vec3(.62, .60, .56), wet); tRough = mix(mix(.96, .62, tSpark), .35, wet * .8); if (W[2] / sum > .5) tRough = .8;
        tN = normalize(tN + vec3(dn.x, 0., -dn.y) * mix(.55, .16, far) * (1. - .5 * wet)); diffuseColor.rgb = alb * mix(1., tAO, .82);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
        .replace(
          '#include <normal_fragment_begin>',
          'vec3 normal = normalize((viewMatrix * vec4(tN, 0.)).xyz); vec3 nonPerturbedNormal = normal;',
        )
        .replace(
          '#include <aomap_fragment>',
          'reflectedLight.indirectDiffuse *= mix(.55, 1., clamp(tAO, 0., 1.)); reflectedLight.indirectSpecular *= .35;',
        )
        .replace(
          '#include <lights_fragment_begin>',
          '#include <lights_fragment_begin>\n{ float sm = texture(uSunMask, uvG).r; reflectedLight.directDiffuse *= sm; reflectedLight.directSpecular *= sm * .5; }',
        )
        .replace(
          '#include <tonemapping_fragment>',
          'if (tSpark > .4 && camD < 45.) { vec3 sp = fract(sin(vec3(dot(floor(vW * 14.), vec3(12.9, 78.2, 37.7)))) * 43758.5); float g = step(.992, sp.x) * pow(max(0., sin(uTime * .6 + sp.x * 900. + camD * 1.3)), 24.); gl_FragColor.rgb += g * 1.6 * (1. - camD / 45.); }\n#include <tonemapping_fragment>',
        );
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}
void L;
