import * as THREE from 'three';
import SURF from '../data/surfaces.json';
import { BASE, letGo } from '../core/assets';
import type { Answer, Order } from '../core/packer.worker';
import type { Squeezer } from '../core/squeeze';
import { breathe, inTurns } from '../core/turns';
import { withFog } from './fog';
import { farU, SUNLIT, worldU } from './light';
import { GONE, THIN } from './thin';

/** Photo-scanned surfaces, all in one stack that walls, roofs, props and the ground share. */
export const SURFACE = Object.fromEntries(SURF.map((s, i) => [s.id, i])) as Record<string, number>;
const N = SURF.length,
  COLS = 4,
  /** from here on: pages of scanned props, whose corners say how metallic they are instead of how much they glow */
  SCAN = SURF.findIndex((s) => 'scan' in s);
/** Every material points at these. */
export const surfU = {
  uSurfC: { value: null as THREE.DataArrayTexture | null },
  uSurfN: { value: null as THREE.DataArrayTexture | null },
};

function stack(data: Uint8Array<ArrayBuffer>, size: number, srgb: boolean) {
  const t = new THREE.DataArrayTexture(data, size, size, N);
  t.format = THREE.RGBAFormat;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  letGo(t);
  return t;
}
const bitmap = async (path: string) => {
  const r = await fetch(`${BASE}surfaces/${path}`);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
};
/** Cuts a sheet of four pictures side by side into a stack of single ones. */
function* cut(b: ImageBitmap, srgb: boolean) {
  const s = b.width / COLS,
    c = document.createElement('canvas'),
    out = new Uint8Array(s * s * 4 * N),
    to = new Uint32Array(out.buffer);
  c.width = b.width;
  c.height = s;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  for (let r = 0; r * COLS < N; r++) {
    g.drawImage(b, 0, -r * s);
    const px = new Uint32Array(g.getImageData(0, 0, b.width, s).data.buffer);
    for (let q = 0; q < COLS && r * COLS + q < N; q++)
      for (let y = 0; y < s; y++) to.set(px.subarray(y * b.width + q * s, y * b.width + (q + 1) * s), (r * COLS + q) * s * s + y * s);
    yield;
  }
  b.close();
  return stack(out, s, srgb);
}
export async function loadSurfaces() {
  const sheet = async (path: string, srgb: boolean) => inTurns(cut(await bitmap(path), srgb)),
    [c, n] = await Promise.all([sheet('sheet_c.webp', true), sheet('sheet_n.webp', false)]);
  surfU.uSurfC.value = c;
  surfU.uSurfN.value = n;
}

/** Hand both stacks to the graphics card, packed where it can. */
export async function settleSurfaces(r: THREE.WebGLRenderer, s: Squeezer | null) {
  for (const { value: t } of Object.values(surfU)) {
    r.initTexture(t!);
    await breathe();
    await s?.packStack(t!);
    await breathe();
  }
}

/** How often both stacks may be read for a pixel where one looks along a surface; a small graphics card takes its time for it. */
export function slant(r: THREE.WebGLRenderer, n: number) {
  const gl = r.getContext() as WebGL2RenderingContext,
    any = gl.getExtension('EXT_texture_filter_anisotropic');
  for (const { value: t } of Object.values(surfU)) {
    if (!t) continue;
    t.anisotropy = n;
    const at = (r.properties.get(t) as { __webglTexture?: WebGLTexture }).__webglTexture;
    if (!any || !at) continue;
    r.state.bindTexture(gl.TEXTURE_2D_ARRAY, at);
    gl.texParameterf(gl.TEXTURE_2D_ARRAY, any.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(n, r.capabilities.getMaxAnisotropy()));
    r.state.unbindTexture();
  }
}

/** Another thread, which loads and packs pictures one after the other. */
function helper() {
  const w = new Worker(new URL('../core/packer.worker.ts', import.meta.url), { type: 'module' });
  return {
    pack: (o: Order) =>
      new Promise<ArrayBuffer>((yes, no) => {
        w.onmessage = ({ data: a }: MessageEvent<Answer>) => ('error' in a ? no(new Error(a.error)) : yes(a.blocks));
        w.onerror = (e) => no(new Error(e.message || 'no second thread'));
        w.postMessage(o, { transfer: o.room ? [o.room] : [] });
      }),
    stop: () => w.terminate(),
  };
}
let sharp: Promise<void> | null = null;
/**
 * Bring in pictures of four times the size while the game runs, and switch over when all have arrived. Whatever takes
 * long happens on another thread; the card gets them in small pieces, each when `turn` says so. False there: stop.
 */
export function sharpenSurfaces(s: Squeezer, turn: () => Promise<boolean>) {
  return (sharp ??= (async () => {
    const both = [surfU.uSurfC, surfU.uSurfN].map((u) => s.sharper(u.value!, 1024));
    let next = 0;
    const one = async () => {
      const h = helper();
      try {
        for (let i = next++, room: ArrayBuffer | undefined; i < N * 2; i = next++) {
          const url = new URL(`${BASE}surfaces/${SURF[i >> 1].id}_${i & 1 ? 'n' : 'c'}.webp`, document.baseURI).href;
          room = await h.pack({ url, srgb: !(i & 1), kind: s.kind, room });
          for (const piece = both[i & 1].put(i >> 1, new Uint8Array(room)); ;) {
            if (!(await turn())) throw new Error('not wanted any more');
            if (piece.next().done) break;
          }
        }
      } finally {
        h.stop();
      }
    };
    try {
      await Promise.all(Array.from({ length: navigator.hardwareConcurrency > 7 ? 2 : 1 }, one));
      for (const b of both) b.swap();
    } catch (e) {
      next = N * 2;
      for (const b of both) b.drop();
      throw e;
    }
  })().catch((e) => {
    sharp = null;
    console.warn('sharper surfaces did not load', e);
  }));
}

const list = (f: (s: { id: string; metal?: number; m: number }) => number) =>
  `float[${N}](${SURF.map((s) => {
    const v = String(f(s as never));
    return v.includes('.') ? v : `${v}.`;
  }).join(',')})`;
export const SURF_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uSurfC, uSurfN;
vec3 sfPerturb(vec3 N, vec3 p, vec2 uv, vec2 n) {
  vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); float k = d == 0. ? 0. : inversesqrt(d);
  return normalize(T * (n.x * k) + B * (n.y * k) + N * sqrt(max(.01, 1. - dot(n, n))));
}`;

/** Sheets and cloth; everything else is at least as thick as a board. */
const THIN_SHEET = /^(flat|glass|paint|corrugated|profile|gabion|rust|plating|cloth|carpet|bark|scan\d+)$/;
/** No direct light inside rooms, beyond the reach of shadows. */
const LIGHT = /* glsl */ `sunSink.x = vLay > 127 ? 0. : SF_THICK[vLayer] * step(.97, sfUp);
#include <lights_fragment_begin>
{ float sm = smoothstep(.03, .2, vSky); reflectedLight.directDiffuse *= sm; reflectedLight.directSpecular *= sm; }`;

/**
 * Buildings and props. Corner data: surface (plus 128 where a second side lies in the very same place), glow, baked daylight,
 * baked lamp light (0 to 31) plus 32 for each step in THIN.
 * Instance alpha below 1 adds snow. Dirt gathers where little daylight reaches and runs down walls.
 */
export function surfaceMaterial(noise: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, surfU, farU, { uNoise: { value: noise }, uLamp: worldU.uLamp, uHigh: worldU.uHigh });
    s.vertexShader =
      `attribute vec4 _data;\nuniform float uHigh;\nconst float SF_THIN[${THIN.length}] = float[${THIN.length}](${THIN.map((r) => (r / 1000).toFixed(5)).join(',')});\nconst float SF_GONE[${THIN.length}] = float[${THIN.length}](${GONE.map((g) => g.toFixed(3)).join(',')});\nfloat sfGone = 0.;\nflat out int vLay; out float vGlow, vSky, vWarm; out vec2 vSUv; out vec3 vWPos;\n${s.vertexShader}`
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvLay = int(_data.x + .5); int vLayer = vLay & 127; vGlow = _data.y / 255.; vSky = _data.z / 255.; vSUv = uv;
        float sfThin = floor(_data.w / 32.); vWarm = (_data.w - sfThin * 32.) / 31.;
        if (sfThin > 0.) {
          // a wire narrower than a pixel would break up into dashes, so it keeps that width until next to nothing is left of it
          vec4 w = vec4(transformed, 1.);
          #ifdef USE_BATCHING
            w = batchingMatrix * w;
          #endif
          #ifdef USE_INSTANCING
            w = instanceMatrix * w;
          #endif
          float r = SF_THIN[int(sfThin)], px = 1.45 * distance((modelMatrix * w).xyz, cameraPosition) / (projectionMatrix[1][1] * uHigh);
          sfGone = 1. - smoothstep(1., 1.5, r / (px * SF_GONE[int(sfThin)]));
          transformed += normal * (max(r, px) * (1. - sfGone) - r);
        }
        #ifdef USE_BATCHING
        if (vLayer == ${SURFACE.bark}) {
          // a branch right in front of the lens draws in to nothing, like its leaves, twigs first; for bark the second number is how thick it is
          float t = smoothstep(20., 60., _data.y);
          sfGone = smoothstep(mix(4.2, 2.8, t), mix(3., 1.5, t), distance((modelMatrix * batchingMatrix * vec4(position, 1.)).xyz, cameraPosition));
          transformed -= normal * _data.y * .001 * sfGone;
          vGlow = 0.;
        }
        #endif
        if (vLayer == ${SURFACE.rock} || vLayer == ${SURFACE.mossrock}) vGlow = -_data.y;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
        { vec4 w = vec4(transformed, 1.);
        #ifdef USE_BATCHING
          w = batchingMatrix * w;
        #endif
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        vWPos = (modelMatrix * w).xyz; }
        if (sfGone > .999) gl_Position.z = 2. * gl_Position.w; // what is as thin as nothing would still leave specks`,
        );
    s.fragmentShader =
      `${SURF_GLSL}\nuniform sampler2D uNoise; uniform float uLamp;\nflat in int vLay;\n#define vLayer (vLay & 127)\nin float vGlow, vSky, vWarm; in vec2 vSUv; in vec3 vWPos;
const float SF_METAL[${N}] = ${list((q) => q.metal ?? 0)}, SF_THICK[${N}] = ${list((q) => (THIN_SHEET.test(q.id) ? 0 : 1))};
vec3 sfN, sfBend; float sfSnow, sfDirt;\n#define LAMP_FACE nonPerturbedNormal\n${SUNLIT}${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        vec3 sfT = texture(uSurfC, vec3(vSUv, float(vLayer))).rgb, sfX = dFdx(vWPos), sfY = dFdy(vWPos); sfN = texture(uSurfN, vec3(vSUv, float(vLayer))).rgb;
        if (vGlow < -.5) {
          // a boulder: the picture is laid on from three sides, one fading into the other, with moss on top where the number is 2
          vec3 u = normalize(vNormal * mat3(viewMatrix)), p = vWPos / 2.6, X = sfX / 2.6, Y = sfY / 2.6, n; float side = float(vLayer), top = vGlow < -1.5 && u.y > 0. ? ${SURFACE.mossrock}. : side;
          u = max(pow(abs(u), vec3(4.)) - .02, 0.); u /= u.x + u.y + u.z; sfT = sfN = sfBend = vec3(0.);
          if (u.x > 0.) { sfT += u.x * textureGrad(uSurfC, vec3(p.zy, side), X.zy, Y.zy).rgb; n = textureGrad(uSurfN, vec3(p.zy, side), X.zy, Y.zy).rgb; sfN.b += u.x * n.b; sfBend.zy += u.x * (n.xy * 2. - 1.); }
          if (u.y > 0.) { sfT += u.y * textureGrad(uSurfC, vec3(p.xz, top), X.xz, Y.xz).rgb; n = textureGrad(uSurfN, vec3(p.xz, top), X.xz, Y.xz).rgb; sfN.b += u.y * n.b; sfBend.xz += u.y * (n.xy * 2. - 1.); }
          if (u.z > 0.) { sfT += u.z * textureGrad(uSurfC, vec3(p.xy, side), X.xy, Y.xy).rgb; n = textureGrad(uSurfN, vec3(p.xy, side), X.xy, Y.xy).rgb; sfN.b += u.z * n.b; sfBend.xy += u.z * (n.xy * 2. - 1.); }
        }
        diffuseColor.rgb *= sfT * pow(vColor.rgb, vec3(2.2));
        vec3 sfG = cross(sfX, sfY); sfG /= max(length(sfG), 1e-12); float sfUp = abs(sfG.y);
        vec2 sfW = sfUp > .6 ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y);
        float sfA = texture(uNoise, sfW * .061).r, sfB = texture(uNoise, sfW * .31 + 7.).g;
        float sfRun = texture(uNoise, vec2(sfW.x * .55, sfW.y * .035)).g;
        sfDirt = 0.;
        if (vLayer != ${SURFACE.glass}) {
          sfDirt = smoothstep(.62, .12, vSky + (sfB - .5) * .34) * .6 * smoothstep(.12, .36, vSky) + smoothstep(.58, .92, sfRun) * .16 * (1. - sfUp);
          diffuseColor.rgb *= (.84 + .32 * sfA) * mix(vec3(1.), vec3(.60, .54, .46), sfDirt);
        } else if (vGlow < .02) {
          // dust that the rain has run through; behind it, it is dark
          sfDirt = smoothstep(.38, .95, sfA * .55 + sfRun * .4 + sfB * .25);
          diffuseColor.rgb = mix(diffuseColor.rgb * .4, vec3(.34, .31, .26), .05 + sfDirt * .16);
        } else if (vGlow > .5) diffuseColor.rgb = mix(vec3(.30, .32, .31), diffuseColor.rgb, clamp(uLamp * 5. - 1., 0., 1.)); // a street lamp by day
        sfSnow = clamp((1. - vColor.a) * smoothstep(.35, .75, sfG.y * (gl_FrontFacing ? 1. : -1.) + (sfB - .5) * .3) * 1.3, 0., 1.) * smoothstep(.3, .6, vSky); // none falls indoors
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .89, .93), sfSnow);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor = vLayer == ${SURFACE.glass} ? .05 + sfDirt * .22 : clamp(mix(sfN.b, .95, max(sfDirt * .5, sfSnow)), .08, 1.);`,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `float metalnessFactor = (vLayer >= ${SCAN} ? vGlow : SF_METAL[vLayer]) * (1. - sfSnow) * (1. - sfDirt * .7);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `if (vGlow < -.5) normal = normalize(normal + mat3(viewMatrix) * sfBend * (1. - sfSnow * .7));
        else if (vLayer > 1) normal = sfPerturb(normal, -vViewPosition, vSUv, (sfN.rg * 2. - 1.) * (gl_FrontFacing ? 1. : -1.) * (1. - sfSnow * .7));`,
        )
        .replace('#include <lights_fragment_begin>', LIGHT)
        .replace(
          '#include <aomap_fragment>',
          `{ // light that the sunny ground outside throws in through doors and windows makes up for part of the missing sky
          float sk = max(vSky, .06); sk *= 1.6 - .6 * smoothstep(.1, .6, sk); reflectedLight.indirectDiffuse *= sk; if (vLayer == ${SURFACE.glass}) {
            // two panes mirror twice as much as one surface, and never as blue as the sky itself
            vec3 r = reflectedLight.indirectSpecular, m = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix); float az = atan(m.x, m.z);
            // the photograph of the sky has a bright horizon, but here mountains stand in front of it
            if (m.y > 0.) r *= mix(vec3(.38, .39, .36), vec3(1.), smoothstep(-.012, .012, m.y - .19 - .05 * sin(az * 3. + 1.) - .03 * sin(az * 7. + 2.) - .012 * sin(az * 19.)));
            reflectedLight.indirectSpecular = mix(vec3(dot(r, vec3(.3, .5, .2))), r, .5) * 1.6 * smoothstep(.0, .5, vSky);
          } else reflectedLight.indirectSpecular *= sk * sk; }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        // by day nobody needs the lamp in a room with windows
        totalEmissiveRadiance += diffuseColor.rgb * vWarm * vec3(1., .75, .53) * (.9 + .8 * uLamp) * (1. - .62 * (1. - uLamp) * smoothstep(.02, .3, vSky));
        if (vLayer < ${SCAN}) totalEmissiveRadiance += diffuseColor.rgb * max(vGlow, 0.) * vGlow * (vLayer == ${SURFACE.glass} ? 17.5 * max(0., uLamp - .2) : .35 + uLamp * 5.);`,
        );
  };
  m.customProgramCacheKey = () => 'surface';
  return m;
}
