import * as THREE from 'three';
import LEAF from '../data/leafmeans.json';
import { withFog } from './fog';
import { farU, SUNLIT, worldU } from './light';

export { worldU };

export const WIND = /* glsl */ `
vec3 wmWind(vec3 p, vec3 root, float w) {
  float t = uTime; float g = sin(t * .9 + root.x * .035 + root.z * .045) * .5 + .5; float a = (.25 + g * .75) * uWind.z;
  float f = sin(t * 2.3 + root.x * .7 + root.z * .5) * .16 + sin(t * 5.1 + p.x * 2.1 + p.y * 1.7 + p.z * 1.3) * .055;
  return vec3(uWind.x, 0., uWind.y) * (f + g * .22) * a * w;
}`;

/**
 * Foliage from photographed twigs. Light shines through the leaves, little daylight reaches the inside of a crown
 * (baked per corner), and whatever comes close to the camera dissolves, so that crowns never block the view.
 */
export function leafMaterial(leaves: THREE.DataArrayTexture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, alphaTest: LEAF.cut }),
    keep = LEAF.list.map((n) => new THREE.Vector4(...(LEAF.keep as Record<string, number[]>)[n]));
  m.defines!.SUN_QUICK = '';
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, farU, { uLeaves: { value: leaves }, uKeep: { value: keep }, uTime: worldU.uTime, uWind: worldU.uWind });
    s.vertexShader =
      `attribute vec4 _data;\nuniform float uTime; uniform vec3 uWind; uniform vec4 uKeep[${keep.length}];\nflat out int vLayer; flat out vec4 vKeep; out vec2 vLUv; out vec3 vWPos; out float vSky;\n${WIND}\n${s.vertexShader}`
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvLayer = int(_data.x + .5); vKeep = uKeep[vLayer]; vLUv = uv; vSky = _data.z / 255.; float wmW = _data.y / 255.;',
        )
        .replace(
          '#include <project_vertex>',
          LEAF_PROJECT.replace('mvPosition = modelViewMatrix', 'vWPos = (modelMatrix * mvPosition).xyz; mvPosition = modelViewMatrix'),
        );
    s.fragmentShader =
      `precision highp sampler2DArray;\nuniform sampler2DArray uLeaves;\nconst int NET = ${LEAF.list.indexOf('net')};\nflat in int vLayer; flat in vec4 vKeep; in vec2 vLUv; in vec3 vWPos; in float vSky;\n${SUNLIT}${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
        bool cloth = vLayer == NET;
        if (smoothstep(cloth ? .3 : .9, cloth ? .9 : 3.2, distance(vWPos, cameraPosition)) < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;
        vec4 lf = texture(uLeaves, vec3(vLUv, float(vLayer))); vec2 dq = fwidth(vLUv) * 512.;
        // from afar as much of a crown stays solid as near by, see tools/scenery/nature.mjs
        float lod = clamp(log2(max(max(dq.x, dq.y), 1.)) * .5, 0., 2.99); int l0 = int(lod);
        diffuseColor.rgb *= lf.rgb * vColor.rgb; diffuseColor.a = lf.a * mix(vKeep[l0], vKeep[l0 + 1], lod - float(l0));`,
        )
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace(
          '#include <lights_fragment_begin>',
          /* glsl */ `#include <lights_fragment_begin>
        #if NUM_DIR_LIGHTS > 0
        { float nl = dot(normal, directLight.direction), vl = max(0., dot(-geometryViewDir, directLight.direction));
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * (cloth ? vec3(.3, .28, .22) : vec3(1.05, 1.1, .5)) * (.34 * max(0., .35 - nl) + .5 * pow(vl, 6.)) * RECIPROCAL_PI; }
        #endif
        // a camouflage net from below: what comes through the cloth
        if (cloth && !gl_FrontFacing) reflectedLight.directDiffuse *= .3;
        { float sm = mix(.45, 1., vSky); reflectedLight.directDiffuse *= sm; reflectedLight.directSpecular *= sm * .13; }`,
        )
        .replace('#include <dithering_fragment>', 'gl_FragColor.a = .4;') // most of it is baked, see Renderer
        .replace(
          '#include <aomap_fragment>',
          // what a leaf mirrors is mostly other leaves, and only a little sky
          'reflectedLight.indirectDiffuse *= cloth && !gl_FrontFacing ? .5 : vSky; reflectedLight.indirectSpecular *= vSky * vSky * vec3(.27, .28, .15);',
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
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, colorWrite: false });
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
