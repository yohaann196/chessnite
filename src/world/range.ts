import * as THREE from 'three';
import MEAN from '../data/surfacemeans.json';
import { withFog } from './fog';
import type { Heightfield } from './heightfield';
import { farU, SUNLIT } from './light';
import { SURFACE, surfU } from './surfaces';

interface Head {
  n: number;
  cell: number;
  step: number;
  base: number;
  bits: number;
  leaves: number;
}
const mean = (id: string) => `vec3(${(MEAN as unknown as Record<string, number[]>)[id].map((v) => (1 / v).toFixed(3)).join(', ')})`;

/**
 * The mountains beyond the map: heights every few metres from tools/world/range.ts, drawn as one adaptive mesh in
 * pieces, with the relief that the mesh leaves out in a picture of its normals.
 */
export class Range {
  readonly group = new THREE.Group();
  private sun = new THREE.Vector3();
  private constructor(
    private n: number,
    private cell: number,
    private h: Float32Array,
    private shade: THREE.DataTexture,
    readonly triangles: number,
  ) {}

  static *make(buf: ArrayBuffer, field: Heightfield, noise: THREE.Texture) {
    const len = new DataView(buf).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as Head,
      { n, cell } = head,
      N = n * n,
      lo = new Uint8Array(buf, 4 + len, N),
      hi = new Uint8Array(buf, 4 + len + N, N),
      flags = new Uint8Array(buf, 4 + len + 2 * N),
      half = ((n - 1) * cell) / 2,
      h = new Float32Array(N),
      q = new Int32Array(N);
    for (let j = 0, k = 0; j < n; j++) {
      for (let i = 0; i < n; i++, k++) {
        const z = lo[k] | (hi[k] << 8);
        q[k] = (i ? q[k - 1] : 0) + (j ? q[k - n] : 0) - (i && j ? q[k - n - 1] : 0) + ((z >>> 1) ^ -(z & 1));
        const x = Math.abs(i * cell - half),
          y = Math.abs(j * cell - half);
        h[k] = x < 512 && y < 512 ? field.at(i * cell - half, j * cell - half) : q[k] * head.step + head.base;
      }
      yield;
    }

    // the mesh: which triangles are halved again stands in the file, one bit for each
    const id = new Int32Array(N).fill(-1),
      pos: number[] = [],
      SIDE = 8,
      parts: number[][] = Array.from({ length: SIDE * SIDE }, () => []),
      inner = Math.floor(512 / cell) - 2,
      mid = (n - 1) / 2;
    const corner = (x: number, y: number) => {
      const k = y * n + x;
      if (id[k] < 0) {
        id[k] = pos.length / 3;
        // below the edge of the map, where its own ground lies on top
        const under = Math.max(Math.abs(x - mid), Math.abs(y - mid)) * cell < 511 ? 7 : 0;
        pos.push(x * cell - half, h[k] - under, y * cell - half);
      }
      return id[k];
    };
    let bit = 0,
      count = 0;
    const visit = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
      const split = (flags[bit >> 3] >> (bit & 7)) & 1;
      bit++;
      if (split) {
        const mx = (ax + bx) >> 1,
          my = (ay + by) >> 1;
        visit(cx, cy, ax, ay, mx, my);
        visit(bx, by, cx, cy, mx, my);
        return;
      }
      const gx = (ax + bx + cx) / 3,
        gy = (ay + by + cy) / 3;
      if (Math.max(Math.abs(gx - mid), Math.abs(gy - mid)) < inner) return;
      count++;
      const a = corner(ax, ay),
        b = corner(bx, by),
        c = corner(cx, cy),
        p = parts[Math.min(SIDE - 1, Math.floor((gy / n) * SIDE)) * SIDE + Math.min(SIDE - 1, Math.floor((gx / n) * SIDE))];
      if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0) p.push(a, c, b);
      else p.push(a, b, c);
    };
    const t = n - 1;
    visit(0, 0, t, t, t, 0);
    yield;
    visit(t, t, 0, 0, 0, t);
    yield;

    const picture = yield* relief(h, n, cell),
      shade = new THREE.DataTexture(new Uint8Array(N).fill(255), n, n, THREE.RedFormat);
    shade.minFilter = shade.magFilter = THREE.LinearFilter;
    shade.needsUpdate = true;
    farU.uRange.value = shade;
    farU.uRangeAt.value.set(1 / (cell * n), (half / cell + 0.5) / n);

    const p = new THREE.BufferAttribute(new Float32Array(pos), 3),
      up = new THREE.BufferAttribute(new Int8Array(pos.length).fill(0), 3, true);
    for (let i = 1; i < pos.length; i += 3) (up.array as Int8Array)[i] = 127;
    const m = material(picture, noise),
      range = new Range(n, cell, h, shade, count);
    for (const ix of parts) {
      if (!ix.length) continue;
      yield;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', p);
      g.setAttribute('normal', up);
      g.setIndex(
        pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(ix), 1) : new THREE.BufferAttribute(new Uint16Array(ix), 1),
      );
      const box = new THREE.Box3(),
        v = new THREE.Vector3();
      for (const i of ix) box.expandByPoint(v.fromBufferAttribute(p, i));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const o = new THREE.Mesh(g, m);
      o.matrixAutoUpdate = false;
      o.name = 'range';
      range.group.add(o);
    }
    range.group.name = 'range';
    return range;
  }

  /** Height of the land, the mountains included; 0 outside. */
  at(x: number, z: number) {
    const { n, cell, h } = this,
      i = Math.round(x / cell + (n - 1) / 2),
      j = Math.round(z / cell + (n - 1) / 2);
    return i < 0 || j < 0 || i >= n || j >= n ? 0 : h[j * n + i];
  }
  /** Which slopes the sun reaches: shadows are handed on from corner to corner, away from the sun. */
  light(sun: THREE.Vector3, force = false) {
    if (!force && this.sun.dot(sun) > 0.9999) return;
    this.sun.copy(sun);
    const { n, cell, h } = this,
      flat = Math.hypot(sun.x, sun.z),
      out = this.shade.image.data as Uint8Array;
    if (flat < 0.05) out.fill(255);
    else {
      const alongX = Math.abs(sun.x) > Math.abs(sun.z),
        major = alongX ? sun.x : sun.z,
        side = (alongX ? sun.z : sun.x) / Math.abs(major),
        drop = (cell * sun.y) / Math.abs(major),
        // away from the sun, row by row
        dir = major > 0 ? -1 : 1,
        sm = alongX ? 1 : n,
        ss = alongX ? n : 1,
        at = Math.floor(side),
        f = side - at,
        top = new Float32Array(n),
        next = new Float32Array(n);
      let row = dir > 0 ? 0 : n - 1;
      for (let s = 0; s < n; s++) top[s] = h[row * sm + s * ss];
      for (let r = 0; r < n; r++, row += dir) {
        for (let s = 0; s < n; s++) {
          const k = row * sm + s * ss,
            y = h[k];
          if (r === 0) {
            next[s] = y;
            out[k] = 255;
            continue;
          }
          const a = Math.max(0, Math.min(n - 1, s + at)),
            b = Math.max(0, Math.min(n - 1, s + at + 1)),
            c = top[a] * (1 - f) + top[b] * f - drop;
          out[k] = Math.max(0, Math.min(255, 255 + ((y - c - 1.5) / 7) * 255));
          next[s] = y > c ? y : c;
        }
        top.set(next);
      }
    }
    this.shade.needsUpdate = true;
  }
  dispose() {
    for (const o of this.group.children as THREE.Mesh[]) o.geometry.dispose();
    this.shade.dispose();
  }
}

/** Normals (x, z), how much sky a point sees, and whether it lies in a hollow or on a ridge. */
function* relief(h: Float32Array, n: number, cell: number) {
  const out = new Uint8Array(n * n * 4),
    near = blur(h, n, 4);
  yield;
  const wide = blur(near, n, 15);
  for (let j = 0, k = 0; j < n; j++) {
    yield;
    for (let i = 0; i < n; i++, k++) {
      const w = i ? h[k - 1] : h[k],
        e = i < n - 1 ? h[k + 1] : h[k],
        a = j ? h[k - n] : h[k],
        b = j < n - 1 ? h[k + n] : h[k],
        dx = (w - e) / (2 * cell),
        dz = (a - b) / (2 * cell),
        l = 1 / Math.sqrt(dx * dx + dz * dz + 1),
        u = near[k] - h[k],
        v = wide[k] - h[k];
      out[k * 4] = (dx * l * 0.5 + 0.5) * 255;
      out[k * 4 + 1] = (dz * l * 0.5 + 0.5) * 255;
      out[k * 4 + 2] = Math.max(70, Math.min(255, 236 - Math.max(-8, u) * 7 - Math.max(-20, v) * 1.7));
      out[k * 4 + 3] = Math.max(0, Math.min(255, 128 + u * 14 + v * 1.2));
    }
  }
  const t = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** mean over a square of 2 r + 1 corners */
function blur(a: Float32Array, n: number, r: number) {
  const run = (s: Float32Array, step: number, line: number) => {
    const o = new Float32Array(s.length),
      k = 1 / (2 * r + 1);
    for (let l = 0; l < n; l++) {
      const b = l * line;
      let sum = s[b] * r;
      for (let i = 0; i <= r; i++) sum += s[b + Math.min(n - 1, i) * step];
      for (let i = 0; i < n; i++) {
        o[b + i * step] = sum * k;
        sum += s[b + Math.min(n - 1, i + r + 1) * step] - s[b + Math.max(0, i - r) * step];
      }
    }
    return o;
  };
  return run(run(a, 1, n), n, 1);
}

function material(relief: THREE.Texture, noise: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, name: 'range' });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, surfU, farU, { uRelief: { value: relief }, uNoise: { value: noise } });
    s.vertexShader = `varying vec3 vWPos;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvWPos = position;',
    );
    s.fragmentShader =
      /* glsl */ `precision highp sampler2DArray; uniform sampler2DArray uSurfC; uniform sampler2D uRelief, uNoise; varying vec3 vWPos;
      ${SUNLIT}
      vec3 rN; float rAO;
      ${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        vec2 rp = vWPos.xz; vec4 rl = texture(uRelief, rp * uRangeAt.x + uRangeAt.y); rN = vec3(rl.r * 2. - 1., 0., rl.g * 2. - 1.); rN.y = sqrt(max(.03, 1. - dot(rN.xz, rN.xz))); rAO = rl.b;
        float big = texture(uNoise, rp * .00071).r, mid = texture(uNoise, rp * .0043 + .3).g, fine = texture(uNoise, rp * .021).g, hollow = rl.a - .5;
        vec3 w = pow(abs(rN), vec3(4.)); w /= w.x + w.y + w.z;
        vec3 rk = vec3(0.); if (w.x > .03) rk += texture(uSurfC, vec3(vWPos.zy / 34., ${SURFACE.rock}.)).rgb * w.x; if (w.y > .03) rk += texture(uSurfC, vec3(vWPos.xz / 34., ${SURFACE.rock}.)).rgb * w.y; if (w.z > .03) rk += texture(uSurfC, vec3(vWPos.xy / 34., ${SURFACE.rock}.)).rgb * w.z;
        rk *= ${mean('rock')}; vec3 gr = texture(uSurfC, vec3(rp / 23., ${SURFACE.meadow}.)).rgb * ${mean('meadow')};
        float lum = dot(rk, vec3(.333)), steep = sqrt(1. - rN.y * rN.y) / rN.y;
        float high = smoothstep(90., 330., vWPos.y + (mid - .5) * 130.);
        vec3 grass = mix(mix(vec3(.13, .135, .052), vec3(.19, .158, .07), smoothstep(.35, .65, big * .6 + mid * .4)), mix(vec3(.145, .1, .07), vec3(.165, .136, .062), fine), high * .7) * mix(vec3(1.), gr, .7);
        vec3 stone = mix(vec3(.17, .158, .142), vec3(.225, .22, .21), big) * mix(vec3(1.), rk, .85);
        float bare = smoothstep(.72, 1.02, steep + (lum - 1.) * .42 + (fine - .5) * .3 + high * .16 - hollow * .5), scree = smoothstep(.06, .2, hollow + (fine - .5) * .12) * smoothstep(.42, .6, steep) * smoothstep(60., 160., vWPos.y);
        vec3 col = mix(grass, stone * 1.08, scree * .65); col = mix(col, stone, bare);
        float snow = smoothstep(300., 430., vWPos.y + (mid - .5) * 150. + hollow * 170. + (lum - 1.) * 50. - rN.z * 45.) * smoothstep(1.15, .8, steep + (lum - 1.) * .3);
        diffuseColor.rgb = mix(col * (.82 + .36 * fine), vec3(.72, .76, .82), snow) * mix(1., rAO, .35);
        rN = normalize(rN + vec3(rk.r - rk.g * .5 - .5, 0., rk.b - .9) * .16 * bare);`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          'vec3 normal = normalize((viewMatrix * vec4(rN, 0.)).xyz); vec3 nonPerturbedNormal = normal;',
        )
        .replace('#include <lights_fragment_begin>', '#include <lights_fragment_begin>\nreflectedLight.directSpecular *= .35;')
        .replace('#include <aomap_fragment>', '{ reflectedLight.indirectDiffuse *= rAO; reflectedLight.indirectSpecular *= rAO * .4; }');
  };
  m.customProgramCacheKey = () => 'range';
  return m;
}
