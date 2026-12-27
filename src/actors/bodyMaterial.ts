import * as THREE from 'three';
import { withFog } from '../world/fog';

/** Two pictures describe everything that is worn or held: colour (alpha: hole, solid, metal) and normal xy + roughness. */
export interface SkinTextures {
  color: THREE.Texture;
  surface: THREE.Texture;
}

const VERT = /* glsl */ `
attribute vec4 _data;
uniform vec3 uCape;
uniform float uTime;
out vec3 vBind;
`;
const SWAY = /* glsl */ `
float bmC = _data.y / 255.; bmC *= bmC;
transformed += bmC * uCape + bmC * vec3(sin(uTime * 1.9 + position.x * 5.) * .02, 0., sin(uTime * 2.4 + position.y * 4. + position.x * 7.) * .03);
`;
const FRAG = /* glsl */ `
in vec3 vBind;
uniform vec4 uFlash;
uniform vec4 uDissolve;  // rgb edge, amount
uniform vec4 uRim;
uniform vec4 uStatus;    // rgb tint, amount
uniform float uTime;
uniform float uGhost;
uniform float uShade;    // how much sky reaches the body, 1 outdoors
float bmMetal, bmHole; vec3 bmEmit;
float bmHash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float bmNoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(bmHash(i), bmHash(i + vec3(1,0,0)), f.x), mix(bmHash(i + vec3(0,1,0)), bmHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bmHash(i + vec3(0,0,1)), bmHash(i + vec3(1,0,1)), f.x), mix(bmHash(i + vec3(0,1,1)), bmHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

/** Skin, cloth, leather and steel of one character or weapon, plus what happens to it in a fight. */
export class BodyMaterial extends THREE.MeshStandardMaterial {
  readonly u = {
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uDissolve: { value: new THREE.Vector4(1, 0.55, 0.2, 0) },
    uRim: { value: new THREE.Vector4(0.8, 0.9, 1, 0) },
    uStatus: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCape: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uGhost: { value: 0 },
    uShade: { value: 1 },
  };
  constructor(
    tex: SkinTextures,
    private kind: 'body' | 'gear' = 'body',
  ) {
    super({ roughness: 1, metalness: 0, side: THREE.DoubleSide, map: tex.color, normalMap: tex.surface });
  }
  wear(tex: SkinTextures) {
    this.map = tex.color;
    this.normalMap = tex.surface;
  }
  override onBeforeCompile = (s: THREE.WebGLProgramParametersWithUniforms) => {
    withFog(s);
    Object.assign(s.uniforms, this.u);
    const C = THREE.ShaderChunk,
      body = this.kind === 'body';
    s.vertexShader =
      (body ? VERT : 'out vec3 vBind;\n') +
      s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = position;${body ? SWAY : ''}`);
    s.fragmentShader =
      FRAG +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
        vec4 bmTex = texture2D(map, vMapUv);
        if (bmTex.a < .36) discard;
        bmMetal = smoothstep(.76, .98, bmTex.a);
        vec3 bmCol = bmTex.rgb;
        bmEmit = uStatus.rgb * uStatus.a * .12;
        bmCol = mix(bmCol, uStatus.rgb * dot(bmCol, vec3(.4, .5, .3)) * 1.6, uStatus.a * .75);
        if (uDissolve.a > 0.) {
          float n = bmNoise(vBind * 11.) * .6 + bmNoise(vBind * 37.) * .4, k = n * .86 + .07 + (1. - clamp(vBind.y / 1.9, 0., 1.)) * .12 - uDissolve.a * 1.15;
          if (k < 0.) discard;
          bmCol *= smoothstep(0., .16, k); bmEmit += uDissolve.rgb * smoothstep(.05, 0., k) * 3.;
        }
        diffuseColor.rgb *= bmCol;`,
        )
        .replace('#include <alphatest_fragment>', '')
        .replace('#include <roughnessmap_fragment>', 'vec3 bmSurf = texture2D(normalMap, vNormalMapUv).xyz; float roughnessFactor = clamp(bmSurf.b, .08, 1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bmMetal;')
        .replace(
          '#include <normal_fragment_maps>',
          'vec3 mapN; mapN.xy = (bmSurf.rg * 2. - 1.) * normalScale; mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        totalEmissiveRadiance += bmEmit;
        if (uRim.a > 0.) { float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 3.); totalEmissiveRadiance += uRim.rgb * uRim.a * f; }
        totalEmissiveRadiance = mix(totalEmissiveRadiance, uFlash.rgb, uFlash.a * .8); diffuseColor.rgb *= 1. - uFlash.a * .7;`,
        )
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= uShade; reflectedLight.indirectSpecular *= uShade;')
        .replace(
          '#include <opaque_fragment>',
          C.opaque_fragment +
            /* glsl */ `
        if (uGhost > 0.) { float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 1.6); gl_FragColor = vec4(mix(gl_FragColor.rgb, vec3(.62, .72, .8) * (.2 + f * 1.4), uGhost), mix(1., .10 + f * .55, uGhost)); }`,
        );
  };
  override customProgramCacheKey = () => `body-${this.kind}`;
}

/** Shadow version: hair keeps its holes and capes swing the same way. */
export function bodyDepthMaterial(src: BodyMaterial): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCape = src.u.uCape;
    s.uniforms.uTime = src.u.uTime;
    s.vertexShader = `attribute vec4 _data;\nuniform vec3 uCape;\nuniform float uTime;\n${s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>${SWAY}`)}`;
  };
  m.customProgramCacheKey = () => 'body-depth';
  return m;
}
