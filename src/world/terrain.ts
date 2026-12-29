import * as THREE from 'three';
import MEAN from '../data/surfacemeans.json';
import { DAM } from '../data/world';
import type { Valley } from './valley';
import { withFog } from './fog';
import { farU, SUNLIT, worldU } from './light';
import { SURFACE, surfU } from './surfaces';

export interface TerrainTextures {
  height: THREE.DataTexture;
  normalAo: THREE.DataTexture;
  wA: THREE.DataTexture;
  wB: THREE.DataTexture;
  tint: THREE.DataTexture[];
}
export function terrainTextures(valley: Valley): TerrainTextures {
  const { n, m, t } = valley.head;
  const h = new THREE.DataTexture(valley.field.data as Float32Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.FloatType);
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
    normalAo: rgba(valley.normalAo, n - 1),
    wA: rgba(valley.weightsA, m),
    wB: rgba(valley.weightsB, m),
    tint: valley.tints.map((d) => rgba(d, t, true)),
  };
}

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
  constructor(valley: Valley, tx: TerrainTextures, noise: THREE.Texture) {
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
    const H = valley.field.data,
      n = valley.head.n;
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
    this.material = terrainMaterial(tx, noise, this.uEye);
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

const inverse = (id: string) => (MEAN as unknown as Record<string, number[]>)[id].map((v) => (1 / v).toFixed(3)).join(', '),
  mean = (id: string) => `vec3(${inverse(id)})`,
  /**
   * The grounds in the order of their weights, then the second kinds of grass and sand: scanned surface, metres that it
   * covers, colour, how much of the picture shows, how high it lies: times its brightness, and on top of that
   */
  GROUNDS: [string, number, string, number, number, number][] = [
    ['grass', 2.6, '1.', 0.82, 1, 0],
    ['gravel', 2.6, '.188, .164, .133', 1, 1, 0],
    ['cobble', 2.2, '.225, .205, .18', 1, 1.1, 0],
    ['sand', 4, '1.', 0.8, 0.7, 0],
    ['rock', 5.5, '1.', 1, 1.1, 0],
    ['snow', 3.4, '.74, .78, .84', 0.5, 0.9, 0.25],
    ['soil', 2.6, '.125, .082, .05', 1, 1, 0],
    ['litter', 2.2, '.2, .108, .046', 1, 1, 0],
    ['needles', 2.4, '.15, .09, .05', 1, 1, 0],
    ['meadow', 3.4, '1.', 0.82, 1, 0],
    ['pebble', 1.8, '1.', 1, 0.9, 0],
  ],
  table = (type: string, name: string, row: (g: (typeof GROUNDS)[0]) => string) =>
    `const ${type} ${name}[${GROUNDS.length}] = ${type}[${GROUNDS.length}](${GROUNDS.map((g) => `${type}(${row(g)})`).join(', ')});`;

/**
 * The ground: eight photographed layers over grass, blended where one lies higher than the other. Each picture is
 * brought to the colour that the region asks for, and laid out in irregular patches so that it does not repeat.
 */
function terrainMaterial(tx: TerrainTextures, noise: THREE.Texture, uEye: { value: THREE.Vector3 }) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.defines!.SUN_GROUND = '';
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, surfU, farU, {
      uHeight: { value: tx.height },
      uNA: { value: tx.normalAo },
      uWA: { value: tx.wA },
      uWB: { value: tx.wB },
      uT0: { value: tx.tint[0] },
      uT1: { value: tx.tint[1] },
      uT2: { value: tx.tint[2] },
      uNoise: { value: noise },
      uEye,
      uTime: worldU.uTime,
      uEase: worldU.uEase,
    });
    s.vertexShader =
      `attribute vec4 aPatch; uniform highp sampler2D uHeight; uniform vec3 uEye; varying vec3 vWPos;\nfloat hAt(vec2 p) { return texelFetch(uHeight, clamp(ivec2(p + .5), ivec2(0), ivec2(1024)), 0).r; }\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec2 g = position.xz, odd = mod(g, 2.), gp = aPatch.xy + g * aPatch.z, gq = gp - odd * aPatch.z; float ha = hAt(gp), hb = hAt(gq);
        float k = clamp((distance(vec3(gp.x - 512., ha, gp.y - 512.), uEye) / aPatch.w - .82) / .17, 0., 1.); vec2 gg = mix(gp, gq, k);
        vec3 transformed = vec3(gg.x - 512., mix(ha, hb, k), gg.y - 512.); vWPos = transformed;`,
      );
    // sixteen pictures with those that three.js adds, and WebGL promises no more
    s.fragmentShader =
      /* glsl */ `precision highp sampler2DArray; uniform sampler2DArray uSurfC, uSurfN; uniform sampler2D uNA, uWA, uWB, uT0, uT1, uT2, uNoise; uniform highp sampler2D uHeight; uniform float uTime, uEase; varying vec3 vWPos;
      ${SUNLIT}
      ${table('vec4', 'GROUND', ([id, m]) => `${inverse(id)}, ${m.toFixed(2)}`)}
      ${table('vec4', 'KIND', ([id, , , ...k]) => [SURFACE[id], ...k].map((v) => v.toFixed(2)).join(', '))}
      ${table('vec3', 'TINT', ([, , c]) => c)}
      #define LUM(v) clamp(dot(v, vec3(.17, .29, .04)), 0., 1.)
      vec3 tN; float tAO, tRough, tGlint, tNear, tPool; vec3 tDx, tDy;
      /** one ground: colour relative to its own mean, roughness in a; bends n */
      vec4 lay(int l, float size, vec3 inv, vec2 p, vec2 dx, vec2 dy, out vec2 n) {
        p /= size; dx /= size; dy /= size; float k = textureLod(uNoise, p * size * .0117 + float(l) * .37, 0.).r * 11., f = fract(k), a = floor(k), w = uEase > .5 ? step(.5, f) : smoothstep(.38, .62, f);
        vec2 o = fract(sin(a * vec2(12.9898, 78.233)) * 43758.5453), q = fract(sin((a + 1.) * vec2(12.9898, 78.233)) * 43758.5453); vec3 c = vec3(0.), b = vec3(0.);
        if (w < .999) { c += textureGrad(uSurfC, vec3(p + o, float(l)), dx, dy).rgb * (1. - w); if (tNear > .01) b += textureGrad(uSurfN, vec3(p + o, float(l)), dx, dy).rgb * (1. - w); }
        if (w > .001) { c += textureGrad(uSurfC, vec3(p + q, float(l)), dx, dy).rgb * w; if (tNear > .01) b += textureGrad(uSurfN, vec3(p + q, float(l)), dx, dy).rgb * w; }
        b = tNear > .01 ? b : vec3(.5, .5, .9); n = (b.xy * 2. - 1.) * tNear; return vec4(min(c * inv, vec3(3.2)), b.z);
      }
      /** one side of a rock: from afar the picture is laid out larger, and in between one fades into the other */
      vec4 side(int l, vec3 inv, vec2 p, vec2 dx, vec2 dy, float far, out vec2 n) {
        vec4 q = vec4(0.); n = vec2(0.); vec2 m;
        if (far < .99) { q += lay(l, 5.5, inv, p, dx, dy, m) * (1. - far); n += m * (1. - far); }
        if (far > .01) { q += lay(l, 17.5, inv, p, dx, dy, m) * far; n += m * far; }
        return q;
      }
      ${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        vec2 uvG = (vWPos.xz + 512.) / 1024.; vec3 na = texture(uNA, uvG).rgb; tN = vec3(na.r * 2. - 1., 0., na.g * 2. - 1.); tN.y = sqrt(max(.02, 1. - dot(tN.xz, tN.xz))); tAO = min(1.05, na.b * 1.02);
        vec4 a = texture(uWA, uvG), b = texture(uWB, uvG); float grass = max(0., 1. - dot(a, vec4(1.)) - dot(b, vec4(1.))); vec4 t1 = texture(uT1, uvG);
        float camD = distance(vWPos, cameraPosition); tNear = uEase > .5 ? 0. : smoothstep(95., 40., camD); tDx = dFdx(vWPos); tDy = dFdy(vWPos); vec2 P = vWPos.xz, X = tDx.xz, Y = tDy.xz;
        float big = texture(uNoise, P * .0039).r, mid = texture(uNoise, P * .017 + .3).g, fine = texture(uNoise, P * .093).g;
        // Below, whatever lies higher covers the rest: the three that weigh most are looked at, and none that could not come
        // out on top. Only pictures with a level of their own may be read inside an if, or Direct3D works out every branch.
        vec4 ka = floor(a * 65535.) * 16. + vec4(1., 2., 3., 4.), kb = floor(b * 65535.) * 16. + vec4(5., 6., 7., 8.); float kg = floor(grass * 65535.) * 16., least = 0.;
        vec3 C[3], D[3], rockC = vec3(0.), rockN = vec3(0.); float W[3], H[3], R[3], rockH = 0., rockR = 1.; int I[3]; vec2 n1;
        for (int n = 0; n < 3; n++) {
          vec4 m = max(ka, kb); float k = max(max(max(m.x, m.y), max(m.z, m.w)), kg), w = floor(k / 16.) / 65535., give = min(1., w * 4.);
          if (n == 0) least = w - .16 * give - .2;
          I[n] = int(k - floor(k / 16.) * 16. + .5); W[n] = w > .012 && w + .3 * give >= least && (n < 2 || uEase < .5) ? w : 0.; C[n] = D[n] = vec3(0.); H[n] = 0.; R[n] = 1.;
          ka *= vec4(notEqual(ka, vec4(k))); kb *= vec4(notEqual(kb, vec4(k))); kg *= float(kg != k);
        }
        if (W[0] > 0. && I[0] == 4 || W[1] > 0. && I[1] == 4 || W[2] > 0. && I[2] == 4) {
          // sandstone in beds round the quarry, old grey rock everywhere else
          vec3 tR = textureGrad(uT2, uvG, X / 1024., Y / 1024.).rgb; bool beds = tR.r - tR.b + (mid - .5) * .08 > .22; int L = beds ? ${SURFACE.cliff} : ${SURFACE.rock}; vec3 inv = beds ? ${mean('cliff')} : ${mean('rock')};
          vec3 an = max(pow(abs(tN), vec3(4.)) - (uEase > .5 ? .08 : .03), 0.); an /= an.x + an.y + an.z; vec4 q = vec4(0.); float far = uEase > .5 ? step(60., camD) : smoothstep(55., 85., camD), wide = 0.;
          if (an.x > 0.) { q += side(L, inv, vWPos.zy, tDx.zy, tDy.zy, far, n1) * an.x; rockN += vec3(0., n1.yx) * an.x; wide += textureGrad(uSurfC, vec3(vWPos.zy / 41., ${SURFACE.rock}.), tDx.zy / 41., tDy.zy / 41.).r * an.x; }
          if (an.y > 0.) { q += side(L, inv, vWPos.xz, tDx.xz, tDy.xz, far, n1) * an.y; rockN += vec3(n1.x, 0., n1.y) * an.y; wide += textureGrad(uSurfC, vec3(vWPos.xz / 41., ${SURFACE.rock}.), tDx.xz / 41., tDy.xz / 41.).r * an.y; }
          if (an.z > 0.) { q += side(L, inv, vWPos.xy, tDx.xy, tDy.xy, far, n1) * an.z; rockN += vec3(n1, 0.) * an.z; wide += textureGrad(uSurfC, vec3(vWPos.xy / 41., ${SURFACE.rock}.), tDx.xy / 41., tDy.xy / 41.).r * an.z; }
          rockC = tR * q.rgb * (.5 + 1.7 * wide); rockH = LUM(q.rgb) * 1.1; rockR = q.a;
        }
        float top = 0.;
        for (int n = 0; n < 3; n++) if (W[n] > 0.) {
          int i = I[n]; vec3 tint = TINT[i], tint2 = tint; float t = 0., damp = 0.;
          // two of them come in two kinds: grass and meadow, sand and shingle
          if (i == 0) { tint = tint2 = textureGrad(uT0, uvG, X / 1024., Y / 1024.).rgb; t = smoothstep(.46, .56, mid + (fine - .5) * .25); }
          else if (i == 1) { damp = smoothstep(.4, .64, mid * .55 + fine * .45); tint = mix(mix(tint, t1.rgb * .45, .16), vec3(.104, .084, .063), damp * .9) * (.84 + .32 * big); }
          else if (i == 3) {
            // shingle round the loch, with the lines that a falling level leaves behind; sand elsewhere
            t = smoothstep(3.7, 2.9, vWPos.y + fine * .8); float was = vWPos.y * 2.1 + mid * .9 + fine * .5 + big * 2., line = smoothstep(.0, .1, fract(was)) * smoothstep(.42, .16, fract(was)) * fract(sin(floor(was) * 12.9898) * 43758.5453) * smoothstep(.25, .55, fine);
            tint = t1.rgb * .92; tint2 = mix(vec3(.21, .19, .158), vec3(.15, .128, .098), smoothstep(.42, .62, mid)) * (1. - .36 * line);
          } else if (i == 6) tint = mix(tint, vec3(.062, .05, .034), t1.a);
          if (i == 4) { C[n] = rockC; D[n] = rockN; H[n] = rockH; R[n] = rockR; }
          else {
            C[n] = vec3(0.); R[n] = 0.;
            for (int j = 0; j < 2; j++) {
              float u = j == 0 ? 1. - t : t; if (u < .01) continue;
              int s = j == 0 ? i : i == 0 ? 9 : 10; vec4 g = GROUND[s], k = KIND[s], q = lay(int(k.x), g.w, g.rgb, P, X, Y, n1);
              C[n] += (j == 0 ? tint : tint2) * mix(vec3(1.), q.rgb, k.y) * u; D[n] += vec3(n1.x, 0., n1.y) * u; H[n] += (LUM(q.rgb) * k.z + k.w) * u; R[n] += q.a * u;
            }
            if (i == 1) { H[n] *= .9 - .3 * damp; R[n] = mix(R[n], .5, damp * .6); D[n] *= 1. - .5 * damp; }
            if (i == 5) R[n] = .7;
          }
          W[n] += (H[n] - .5) * .5 * min(1., W[n] * 4.); top = max(top, W[n]);
        }
        float sum = 0., snow = 0., soil = 0.; vec3 alb = vec3(0.), dn = vec3(0.); tRough = 0.;
        for (int n = 0; n < 3; n++) { float w = W[n] == 0. ? 0. : max(0., W[n] - top + .2); alb += C[n] * w; dn += D[n] * w; tRough += R[n] * w; sum += w; if (I[n] == 5) snow = w; if (I[n] == 6) soil = w; }
        alb /= sum; dn /= sum; tRough /= sum; tGlint = snow / sum; soil /= sum;
        alb *= .8 + .24 * big + .18 * mid;
        // water leaves the ground dark and smooth: at the shore, and in pools on the moor
        float wet = smoothstep(.75, -.1, vWPos.y + mid * .5) * (1. - step(${(DAM.x + 2.5).toFixed(1)}, vWPos.x) * step(abs(vWPos.z - ${DAM.z.toFixed(1)}), 96.)), pool = soil * t1.a * smoothstep(.56, .64, fine * .5 + mid * .5) * step(.05, vWPos.y);
        wet = max(wet, soil * t1.a * .5); alb *= mix(vec3(1.), vec3(.56, .53, .49), wet) * (1. - .45 * pool); tPool = pool; tRough = mix(mix(clamp(tRough * 1.05, .3, 1.), .42, wet * .8), .06, pool);
        tN = normalize(tN + dn * .75 * (1. - .4 * wet)); tN = normalize(mix(tN, vec3(0., 1., 0.), pool * .97));
        diffuseColor.rgb = alb * mix(1., tAO, .3);`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tRough;')
        .replace(
          '#include <normal_fragment_begin>',
          'vec3 normal = normalize((viewMatrix * vec4(tN, 0.)).xyz); vec3 nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directSpecular *= .6;')
        .replace(
          '#include <aomap_fragment>',
          /* glsl */ `{ float o = clamp(tAO, 0., 1.); reflectedLight.indirectDiffuse *= o; float seen = o * o * smoothstep(1., .35, tRough);
          // a pool mirrors the hill behind it, not the sky that the hill hides
          if (tPool > .004) {
            vec3 r = normalize(vWPos - cameraPosition); r.y = max(abs(r.y), .02); float open = 1., t = 2.5;
            for (int i = 0; i < 9; i++, t *= 1.6) { vec3 p = vWPos + r * t; open = min(open, smoothstep(-.05, .02, (p.y - texelFetch(uHeight, ivec2(clamp(p.xz + 512.5, vec2(0.), vec2(1024.))), 0).r) / t)); }
            seen *= mix(1., mix(.16, 1., open), smoothstep(.004, .06, tPool));
          }
          reflectedLight.indirectSpecular *= seen; }`,
        );
  };
  m.customProgramCacheKey = () => 'terrain';
  return m;
}
