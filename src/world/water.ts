import * as THREE from 'three';
import { DAM, FALLS, GORGE, TERRAIN } from '../data/world';
import { withFog } from './fog';
import type { Heightfield } from './heightfield';
import { FAR_SUN, farU, worldU } from './light';
import type { Mirror } from './mirror';
import type { Sky } from './sky';

const HEAD = /* glsl */ `uniform highp sampler2D uH; uniform highp sampler2D uPlan, uRim; uniform sampler2D uNoise, uSkyA, uSkyB, uSkyC; uniform float uTime, uMix, uCloud; uniform vec3 uSunDir, uSunColor, uZenith, uHorizon, uMapA, uMapB, uMapC, uTintA, uTintB, uTintC;
#include <common>
#include <fog_pars_fragment>
vec3 photo(sampler2D t, vec3 m, vec3 d, float soft) { return pow(max(textureLod(t, vec2(atan(d.z, d.x) * .15915494 + .5 + m.x, min(.99, (.5 - asin(clamp(d.y, -1., 1.)) * .31830989) / m.y)), soft).rgb, 0.), vec3(2.4)) * 8. * m.z; }
vec3 skyAt(vec3 d, float soft) { d.y = max(d.y, .02); vec3 c = photo(uSkyA, uMapA, d, soft) * uTintA; if (uMix > .01) c = mix(c, photo(uSkyB, uMapB, d, soft) * uTintB, uMix); if (uCloud > .01) c = mix(c, photo(uSkyC, uMapC, d, soft) * uTintC, uCloud); return min(c, vec3(6.)); }
#if STEPS > 0
${FAR_SUN}
#endif
/** a hillside, a wood or a wall as the sun (if it gets there) and the sky light it, seen against the way the ray goes */
vec3 shoreLit(vec3 albedo, vec2 dir, float d, vec3 R, float open) {
  float sun = max(.12, dot(normalize(vec3(-dir.x * .55, .8, -dir.y * .55)), uSunDir)) * smoothstep(-.02, .1, uSunDir.y) * open;
  return applyFog(albedo * (uSunColor * sun * 1.15 + mix(uZenith, uHorizon, .4) * .75), (viewMatrix * vec4(R, 0.)).xyz * d);
}
/** what a ray from the water meets: shore, woods and houses near by, then the mountains, then the sky */
vec3 mirrored(vec3 at, vec3 R, float soft) {
  R.y = max(abs(R.y), .004); vec3 c = skyAt(R, soft); vec2 dir = normalize(R.xz + 1e-5); float up = R.y / max(length(R.xz), .001), az = atan(R.z, R.x) * .15915494 + .5; vec4 rim = textureLod(uRim, vec2(az, .5), 0.);
  #if STEPS > 0
    c = mix(c, shoreLit(vec3(.105, .115, .062), dir, 950., R, 1.), smoothstep(-.012, .012, rim.r - R.y));
    vec3 near = vec3(0.); float a = 0., d = 0., len = 2., e0 = 0., h0 = -1., open = 1.;
    for (int i = 0; i < STEPS; i++) {
      // is there anything as high as the ray on the next stretch? Then look closer
      float lod = max(0., log2(len * .5));
      if (textureLod(uPlan, (at.xz + dir * (d + len * .5) + 512.) / 1024., lod + .5).a > at.y + d * up - .3) {
        for (int j = 0; j < 4; j++) {
          float e = d + len * (float(j) + .5) * .25, wide = .2 + e * .011, x = e; vec2 q = at.xz + dir * e; vec4 m = textureLod(uPlan, (q + 512.) / 1024., max(0., lod - 1.6));
          float h = m.a - at.y - e * up, k = smoothstep(-wide, wide, h) * (1. - a) * step(max(abs(q.x), abs(q.y)), 510.);
          if (k > .004) {
            // it went in somewhere between the last look and this one: colour and sunlight are those of that place
            if (h > 0. && h0 < 0.) { x = mix(e0, e, h0 / (h0 - h)); m.rgb = textureLod(uPlan, (at.xz + dir * x + 512.) / 1024., max(0., lod - 1.6)).rgb; }
            if (h0 < 0.) open = .28 + .72 * farSun(vec3(at.xz + dir * max(0., x - 1.5), at.y + x * up + .4).xzy, 1.);
            near += shoreLit(m.rgb, dir, x, R, open) * k; a += k;
          }
          e0 = e; h0 = h;
        }
        if (a > .97) break;
      } else { e0 = d + len; h0 = -.3; }
      d += len; len = d * (GROW - 1.) + 1.2;
    }
    return c * (1. - a) + near;
  #else
    return mix(c, shoreLit(vec3(.105, .12, .055), dir, 420., R, 1.), smoothstep(-.02, .02, rim.g - R.y));
  #endif
}
`;
const VERTEX = `varying vec3 vW; varying vec2 vU;\n#include <fog_pars_vertex>\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vU = uv; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; vFogView = mvPosition.xyz; }`;

/** Loch and river: a surface that knows how deep the ground lies below it, and mirrors the photographed sky. */
export function makeWater(height: THREE.DataTexture, field: Heightfield, noise: THREE.Texture, sky: Sky, mirror: Mirror) {
  const src = height.image.data as unknown as Float32Array,
    half = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i]);
  const n = height.image.width;
  const h16 = new THREE.DataTexture(half as Uint16Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.HalfFloatType);
  h16.minFilter = h16.magFilter = THREE.LinearFilter;
  h16.needsUpdate = true;
  const make = (fragment: string, more: THREE.ShaderMaterialParameters = {}) => {
    const m = new THREE.ShaderMaterial({
      transparent: true,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
      vertexShader: VERTEX,
      defines: { STEPS: 0, GROW: '1.3' },
      fragmentShader: `varying vec3 vW; varying vec2 vU;\n${HEAD}${fragment}`,
      ...more,
    });
    withFog(m);
    const { uSkyA, uSkyB, uSkyC, uMapA, uMapB, uMapC, uTintA, uTintB, uTintC, uMix, uCloud, uZenith, uHorizon } = sky.u;
    Object.assign(m.uniforms, farU, {
      uH: { value: h16 },
      uPlan: { value: mirror.plan },
      uRim: { value: mirror.rim },
      uNoise: { value: noise },
      uTime: worldU.uTime,
      uSunDir: worldU.uSunDir,
      uSunColor: worldU.uSunColor,
      uSkyA,
      uSkyB,
      uSkyC,
      uMapA,
      uMapB,
      uMapC,
      uTintA,
      uTintB,
      uTintC,
      uMix,
      uCloud,
      uZenith,
      uHorizon,
    });
    return m;
  };
  const still = make(/* glsl */ `
      void main() {
        vec2 p = vW.xz, uv = (p + 512.5) / 1025.; float inside = step(max(abs(p.x), abs(p.y)), 511.), depth = mix(15., max(0., vW.y - texture(uH, uv).r), inside), dist = distance(vW, cameraPosition), t = uTime;
        // wind passes over in gusts; between them the loch lies almost still
        float wind = smoothstep(.36, .64, texture(uNoise, p * .0043 + vec2(t * .0026, -t * .0017)).r * .7 + texture(uNoise, p.yx * .013 - vec2(t * .004, 0.)).g * .3);
        vec2 w1 = vec2(.8, .6) * t, w2 = vec2(-.5, .86) * t;
        vec2 s = (texture(uNoise, p * .011 + w1 * .008).rg - .5) * .5 + (texture(uNoise, p.yx * .029 - w2 * .013).gr - .5) * .55;
        float f1 = exp(-dist / 190.), f2 = exp(-dist / 48.);
        s += (texture(uNoise, p * .097 + w2 * .031).rg - .5) * (.25 + .75 * f1) * (.55 + .8 * wind) + (texture(uNoise, p.yx * .27 - w1 * .07).gr - .5) * .8 * f2 * (.35 + wind);
        s *= .075 * smoothstep(.0, 1.2, depth + .25);
        vec3 N = normalize(vec3(s.x, 1., s.y)), V = normalize(cameraPosition - vW); float nv = max(dot(N, V), .015), F = .02 + .98 * pow(1. - nv, 5.) * mix(.72, 1., f1);
        vec3 light = uSunColor * max(.08, uSunDir.y) * .95 + uZenith * .55;
        vec3 tr = exp(-depth * vec3(1.9, 1.25, 1.45)), body = mix(vec3(.022, .036, .02), vec3(.045, .075, .066), step(.5, vW.y)) * light * (1. - tr.g);
        vec3 R = reflect(-V, N); vec3 col = body * (1. - F) + mirrored(vW, R, 1.6 + 2.2 * wind) * F;
        float a = 1. - (1. - F) * tr.g; col /= max(a, .02);
        float g = max(dot(R, uSunDir), 0.); col += uSunColor * (pow(g, mix(260., 900., f2)) * 9. + pow(g, 60.) * .1) * F * 6.;
        // a thin line of foam where it laps against the shore
        float cells = texture(uNoise, p * .085 + s * .5 + vec2(t * .008, 0.)).b, fine = texture(uNoise, p * .24 - vec2(0., t * .02)).g, far = texture(uNoise, p * .02).r;
        float lace = smoothstep(.32, .75, fine * .6 + (1. - cells) * .55), foam = (smoothstep(.34, .05, depth + (fine - .5) * .25) + smoothstep(1.5, .3, depth) * smoothstep(.72, .98, sin(depth * 4.6 - t * .8 + far * 9.) * .5 + .5) * .6) * lace * .16;
        float churn = smoothstep(10., .5, distance(vW.xz, vec2(${(FALLS.x + FALLS.ux * 11.5).toFixed(1)}, ${(FALLS.z + FALLS.uz * 11.5).toFixed(1)}))) * step(.5, vW.y); foam += churn * smoothstep(.75 - churn * .6, .95 - churn * .4, texture(uNoise, p * .13 - vec2(t * .05, -t * .04)).g * .7 + texture(uNoise, p * .33 + vec2(t * .07, t * .03)).g * .5);
        foam = clamp(foam * inside, 0., 1.);
        col = mix(col, vec3(.72, .75, .74) * light * 1.05, foam); a = max(a, foam) * smoothstep(0., .1, depth);
        gl_FragColor = vec4(applyFog(col, vFogView), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`),
    /** water on its way down: u across, v metres along, w how white and torn it is */
    running = make(
      /* glsl */ `
      varying float vWild;
      void main() {
        float t = uTime, wild = vWild, v = vU.y, u = vU.x, side = 1. - abs(u * 2. - 1.);
        float a = texture(uNoise, vec2(u * mix(1.1, .55, wild) + v * .004, v * mix(.09, .022, wild) - t * mix(.16, .3, wild))).g, b = texture(uNoise, vec2(u * mix(2.4, 1.6, wild) + .37, v * mix(.2, .05, wild) - t * mix(.3, .52, wild))).g, c = texture(uNoise, vec2(u * 5.1 + .7, v * mix(.4, .06, wild) - t * mix(.4, .8, wild))).r;
        vec3 light = uSunColor * max(.1, uSunDir.y) * .8 + uZenith * .62, N = normalize(vec3((a - .5) * .7, 1., (b - .5) * .7)), V = normalize(cameraPosition - vW);
        float F = .03 + .97 * pow(1. - max(dot(N, V), .02), 5.); vec3 col = mix(vec3(.03, .045, .038) * light, skyAt(reflect(-V, N), 3.), F * .7);
        float torn = a * .5 + b * .34 + c * .3, white = mix(smoothstep(.62, .82, torn) * .6, smoothstep(.3, .62, torn), wild);
        col = mix(col, vec3(.66, .7, .71) * light * (.72 + .5 * c), white);
        float edge = smoothstep(0., mix(.3, .55, wild), side + (b - .5) * mix(.3, .9, wild)), al = mix(.72, .1 + .9 * smoothstep(.24, .5, torn), wild) * edge;
        gl_FragColor = vec4(applyFog(col, vFogView), al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      { side: THREE.DoubleSide, depthWrite: false },
    );
  running.vertexShader = VERTEX.replace('void main() {', 'attribute float aWild; varying float vWild;\nvoid main() { vWild = aWild;');
  const group = new THREE.Group(),
    put = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, order = 5) => {
      const q = new THREE.Mesh(g, m);
      q.position.set(x, y, z);
      q.renderOrder = order;
      group.add(q);
      return q;
    };
  {
    // only where the ground lies below the surface, and not behind the dam
    const cell = 8,
      m = TERRAIN / cell,
      at: number[] = [],
      ix: number[] = [],
      id = new Map<number, number>(),
      corner = (i: number, j: number) => {
        const k = j * (m + 1) + i;
        if (!id.has(k)) {
          id.set(k, at.length / 3);
          at.push(i * cell - TERRAIN / 2, 0, j * cell - TERRAIN / 2);
        }
        return id.get(k)!;
      };
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const x = i * cell - TERRAIN / 2,
          z = j * cell - TERRAIN / 2;
        if (x >= DAM.x - 6 && Math.abs(z - DAM.z) < 120) continue;
        let low = 1e9;
        for (let b = 0; b <= 4; b++) for (let a = 0; a <= 4; a++) low = Math.min(low, field.at(x + a * 2, z + b * 2));
        if (low > 0.2) continue;
        const [p, q, r, t] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
        ix.push(p, r, q, q, r, t);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((at.length / 3) * 2), 2));
    g.setIndex(ix);
    put(g, still);
  }
  // Harrow Falls
  put(new THREE.CircleGeometry(FALLS.r + 3, 40).rotateX(-Math.PI / 2), still, FALLS.x, FALLS.level, FALLS.z);
  const curve = (p: [number, number, number][], wide: (t: number) => number, seg: number) => {
      const c = new THREE.CatmullRomCurve3(
          p.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
          false,
          'centripetal',
        ),
        wild: number[] = [],
        pos: number[] = [],
        uv: number[] = [],
        ix: number[] = [],
        a = new THREE.Vector3(),
        d = new THREE.Vector3(),
        l = c.getLength();
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        c.getPointAt(t, a);
        c.getTangentAt(t, d);
        const h = Math.hypot(d.x, d.z) || 1,
          w = wide(t),
          steep = Math.min(1, Math.max(0, (Math.abs(d.y) - 0.18) / 0.55));
        for (let k = 0; k <= 4; k++) {
          const s = k / 4 - 0.5;
          pos.push(a.x - (d.z / h) * s * w, a.y, a.z + (d.x / h) * s * w);
          uv.push(k / 4, t * l);
          wild.push(steep);
        }
        if (i < seg)
          for (let k = 0; k < 4; k++) ix.push(i * 5 + k, i * 5 + k + 1, i * 5 + k + 5, i * 5 + k + 1, i * 5 + k + 6, i * 5 + k + 5);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aWild', new THREE.Float32BufferAttribute(wild, 1));
      g.setIndex(ix);
      return g;
    },
    /** a line of water (x, z, level) laid on the ground */
    laid = (line: [number, number, number][], least = -0.05) => {
      const c = new THREE.CatmullRomCurve3(
          line.map(([x, z, y]) => new THREE.Vector3(x, y, z)),
          false,
          'centripetal',
        ),
        m = Math.ceil(c.getLength() / 3);
      let y = 1e9;
      return c.getSpacedPoints(m).map((p): [number, number, number] => {
        y = Math.min(y, Math.max(field.at(p.x, p.z) + 0.42, least));
        return [p.x, y, p.z];
      });
    },
    up = laid(FALLS.above),
    lip = up.at(-1)!;
  put(
    curve(up, () => 5.4, up.length * 2),
    running,
    0,
    0,
    0,
    6,
  );
  const down = laid(FALLS.below).filter(([x, , z]) => Math.hypot(x - FALLS.x, z - FALLS.z) > FALLS.r - 1);
  put(
    curve([[down[0][0], FALLS.level + 0.03, down[0][2]], ...down.slice(1)], (t) => 4.2 + t * 1.6, down.length * 2),
    running,
    0,
    0,
    0,
    6,
  );
  // what the turbines let go, on its way out of the glen
  const out = laid(
    GORGE.map(([x, z]): [number, number, number] => [x, z, 0]),
    -99,
  );
  put(
    curve(out, (t) => 7 + t * 4, out.length),
    running,
    0,
    0,
    0,
    6,
  );
  // the plume, and two thinner strands beside it
  const px = -FALLS.uz,
    pz = FALLS.ux,
    plume = (off: number, out: number, w0: number, w1: number, order: number) => {
      const p = (r: number, y: number, k: number): [number, number, number] => [
        FALLS.x + FALLS.ux * r + px * off * k,
        y,
        FALLS.z + FALLS.uz * r + pz * off * k,
      ];
      const ground = (r: number) => field.at(FALLS.x + FALLS.ux * r, FALLS.z + FALLS.uz * r);
      put(
        curve(
          [
            lip,
            p(17.6, Math.max(lip[1] - 1.6, ground(17.6) + 0.5), 0.4),
            p(16.2 - out * 0.4, lip[1] - 5.5, 0.7),
            p(14.4 - out, lip[1] - 13, 0.9),
            p(12.6 - out * 1.3, FALLS.level + 9, 1),
            p(11.2 - out * 1.5, FALLS.level - 0.5, 1.1),
          ],
          (t) => w0 + t * w1,
          34,
        ),
        running,
        0,
        0,
        0,
        order,
      );
    };
  plume(0, 0, 4.6, 2.6, 6);
  plume(0.5, 0.9, 3.4, 3.4, 7);
  plume(-2.4, 0.2, 2, 1.4, 6);
  plume(2.9, 0.3, 1.6, 1.8, 6);
  // spray over the pool
  const mist = make(
      /* glsl */ `
      void main() {
        float r = length(vU - .5) * 2.; float a = texture(uNoise, vU * .35 + vec2(vW.x * .01, -uTime * .035)).r * texture(uNoise, vU * .8 + vec2(uTime * .02, -uTime * .06)).g; vec3 light = uSunColor * max(.1, uSunDir.y) * .8 + uZenith * .7;
        gl_FragColor = vec4(applyFog(vec3(.7, .74, .76) * light, vFogView), smoothstep(1., .15, r) * a * 2.1);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
      { depthWrite: false },
    ),
    spray: THREE.Mesh[] = [];
  mist.vertexShader = VERTEX.replace(
    'vec4 w = modelMatrix * vec4(position, 1.);',
    'vec4 w = modelMatrix * vec4(0., 0., 0., 1.); vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); w.xyz += (rt * position.x + vec3(0., 1., 0.) * position.y) * length(modelMatrix[0].xyz);',
  );
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4,
      q = put(
        new THREE.PlaneGeometry(1, 1),
        mist,
        FALLS.x + FALLS.ux * 8 + Math.cos(a) * (1.4 + i * 0.6),
        FALLS.level + 2.2 + (i % 3) * 1.4,
        FALLS.z + FALLS.uz * 8 + Math.sin(a) * (1.4 + i * 0.6),
        9,
      );
    q.scale.setScalar(9 + (i % 3) * 3);
    spray.push(q);
  }
  return {
    mesh: group,
    material: still,
    height16: h16,
    /** how finely a ray looks for the shore */
    mirror(steps: number) {
      if (still.defines.STEPS === steps) return;
      still.defines.STEPS = steps;
      // always as far as four hundred metres
      still.defines.GROW = (steps > 20 ? 1.2 : steps > 12 ? 1.33 : 1.6).toFixed(2);
      still.needsUpdate = true;
    },
  };
}
