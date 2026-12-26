import * as THREE from 'three';
import LAYERS from '../data/layers.json';
import { withFog } from './fog';

/** Uniforms shared by every world material and advanced once a frame. */
export const worldU = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(0.8, 0.45, 1) }, // direction xz, strength
  uLamp: { value: 0.35 }, // window and lantern glow, up at dusk
  uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
  uSunColor: { value: new THREE.Color('#fff2d9') },
  /** where terrain blocks the sun, 0..1 over the 1024 m square */
  uSunMask: { value: null as THREE.Texture | null },
};
const METAL = LAYERS.indexOf('propmetal'),
  CHECK = LAYERS.indexOf('checker'),
  MARBLE = LAYERS.indexOf('marble'),
  FLAT = LAYERS.indexOf('flat');

const PERTURB = /* glsl */ `
vec3 wmPerturb(vec3 N, vec3 p, vec2 uv, vec2 n) {
  vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, N), b = cross(N, q0);
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y; float d = max(dot(T, T), dot(B, B)); float k = d == 0. ? 0. : inversesqrt(d);
  return normalize(T * (n.x * k) + B * (n.y * k) + N * sqrt(max(0., 1. - dot(n, n))));
}`;

/** Fades direct light where a mountain stands between this point and the sun. */
export const SUN_MASK =
  '#include <lights_fragment_begin>\n{ float sm = texture(uSunMask, (vWPos.xz + 512.) / 1024.).r; reflectedLight.directDiffuse *= sm; reflectedLight.directSpecular *= sm; }';

/** Opaque kit material: one texture array for every building, prop, trunk and rock. Instance alpha below 1 adds snow. */
export function layerMaterial(color: THREE.DataArrayTexture, nr: THREE.DataArrayTexture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, {
      uLayers: { value: color },
      uLayersNR: { value: nr },
      uLamp: worldU.uLamp,
      uTime: worldU.uTime,
      uSunMask: worldU.uSunMask,
    });
    s.vertexShader = `attribute vec4 _data;\nflat out int vLayer; out float vGlow; out vec2 vLUv; out vec3 vWPos;\n${s.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = int(_data.x + .5); vGlow = _data.y / 255.; vLUv = uv;')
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
        vWPos = (modelMatrix * w).xyz; }`,
      );
    s.fragmentShader =
      `precision highp sampler2DArray;\nuniform sampler2DArray uLayers, uLayersNR; uniform sampler2D uSunMask; uniform float uLamp, uTime;\nflat in int vLayer; in float vGlow; in vec2 vLUv; in vec3 vWPos;\nfloat wmSnow; vec3 wmNR;\n${PERTURB}\n${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        vec3 wmTex = texture(uLayers, vec3(vLUv, float(vLayer))).rgb; wmNR = texture(uLayersNR, vec3(vLUv, float(vLayer))).rgb;
        diffuseColor.rgb *= wmTex * pow(vColor.rgb, vec3(2.2));
        wmSnow = (1. - vColor.a) * smoothstep(.35, .75, normalize(cross(dFdx(vWPos), dFdy(vWPos))).y + (wmTex.g - .5) * .3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.90, .94, 1.), clamp(wmSnow * 1.3, 0., 1.));`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(wmNR.b, .06, 1.);')
        .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vLayer == ${METAL} ? .55 : 0.;`)
        .replace(
          '#include <normal_fragment_maps>',
          `if (vLayer != ${FLAT} && vLayer != ${MARBLE}) normal = wmPerturb(normal, -vViewPosition, vLUv, (wmNR.rg * 2. - 1.) * ${'(vLayer == ' + CHECK + ' ? .5 : 1.)'} * (gl_FrontFacing ? 1. : -1.));`,
        )
        .replace('#include <lights_fragment_begin>', SUN_MASK)
        .replace(
          '#include <emissivemap_fragment>',
          `
        totalEmissiveRadiance += diffuseColor.rgb * vGlow * vGlow * (vGlow > .98 ? 2.6 : .25 + uLamp * 2.2);
        diffuseColor.rgb *= 1. - vGlow * .5;`,
        );
  };
  m.customProgramCacheKey = () => 'layers';
  return m;
}

export const WIND = /* glsl */ `
vec3 wmWind(vec3 p, vec3 root, float w) {
  float t = uTime; float g = sin(t * .9 + root.x * .035 + root.z * .045) * .5 + .5; float a = (.25 + g * .75) * uWind.z;
  float f = sin(t * 2.3 + root.x * .7 + root.z * .5) * .16 + sin(t * 5.1 + p.x * 2.1 + p.y * 1.7 + p.z * 1.3) * .055;
  return vec3(uWind.x, 0., uWind.y) * (f + g * .22) * a * w;
}`;

/** Alpha-tested foliage with wind and back-lighting. It dissolves close to the camera, so crowns never block the view. */
export function leafMaterial(leaves: THREE.DataArrayTexture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.5 });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, {
      uLeaves: { value: leaves },
      uTime: worldU.uTime,
      uWind: worldU.uWind,
      uSunDir: worldU.uSunDir,
      uSunColor: worldU.uSunColor,
      uSunMask: worldU.uSunMask,
    });
    s.vertexShader =
      `attribute vec4 _data;\nuniform float uTime; uniform vec3 uWind;\nflat out int vLayer; out vec2 vLUv; out vec3 vWPos;\n${WIND}\n${s.vertexShader}`
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = int(_data.x + .5); vLUv = uv; float wmW = _data.y / 255.;')
        .replace(
          '#include <project_vertex>',
          LEAF_PROJECT.replace('mvPosition = modelViewMatrix', 'vWPos = (modelMatrix * mvPosition).xyz; mvPosition = modelViewMatrix'),
        );
    s.fragmentShader =
      `precision highp sampler2DArray;\nuniform sampler2DArray uLeaves; uniform sampler2D uSunMask; uniform vec3 uSunDir, uSunColor;\nflat in int vLayer; in vec2 vLUv; in vec3 vWPos;\n${s.fragmentShader}`
        .replace('#include <lights_fragment_begin>', SUN_MASK)
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        if (smoothstep(1.1, 4.1, distance(vWPos, cameraPosition)) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
        vec4 lf = texture(uLeaves, vec3(vLUv, float(vLayer))); vec2 dq = fwidth(vLUv) * 512.; float lod = log2(max(max(dq.x, dq.y), 1.));
        diffuseColor.rgb *= lf.rgb * (vLayer > 2 ? vec3(min(1., max(vColor.r, max(vColor.g, vColor.b)) * 1.25)) : vColor.rgb); diffuseColor.a = lf.a * (1. + lod * .22);`,
        )
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        { vec3 V = normalize(vViewPosition), L = normalize((viewMatrix * vec4(uSunDir, 0.)).xyz); float back = pow(clamp(dot(-V, L) * .5 + .5, 0., 1.), 3.); totalEmissiveRadiance += diffuseColor.rgb * uSunColor * (back * .22 + .03); }`,
        );
  };
  m.customProgramCacheKey = () => 'leaves';
  return m;
}
const LEAF_PROJECT = /* glsl */ `
  vec4 mvPosition = vec4(transformed, 1.);
  #ifdef USE_BATCHING
    mvPosition = batchingMatrix * mvPosition; vec3 wmRoot = batchingMatrix[3].xyz;
  #elif defined(USE_INSTANCING)
    mvPosition = instanceMatrix * mvPosition; vec3 wmRoot = instanceMatrix[3].xyz;
  #else
    vec3 wmRoot = modelMatrix[3].xyz;
  #endif
  mvPosition.xyz += wmWind(mvPosition.xyz, wmRoot, wmW * .9);
  mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`;

/** Shadow material for foliage: keeps the holes between leaves. */
export function leafDepthMaterial(leaves: THREE.DataArrayTexture) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, alphaTest: 0.4 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLeaves: { value: leaves }, uTime: worldU.uTime, uWind: worldU.uWind });
    s.vertexShader =
      `attribute vec4 _data;\nuniform float uTime; uniform vec3 uWind;\nflat out int vLayer; out vec2 vLUv;\n${WIND}\n${s.vertexShader}`
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = int(_data.x + .5); vLUv = uv; float wmW = _data.y / 255.;')
        .replace('#include <project_vertex>', LEAF_PROJECT);
    s.fragmentShader =
      `precision highp sampler2DArray;\nuniform sampler2DArray uLeaves;\nflat in int vLayer; in vec2 vLUv;\n${s.fragmentShader}`.replace(
        '#include <map_fragment>',
        'diffuseColor.a = texture(uLeaves, vec3(vLUv, float(vLayer))).a;',
      );
  };
  m.customProgramCacheKey = () => 'leaves-depth';
  return m;
}
