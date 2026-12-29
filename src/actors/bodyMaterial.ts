import * as THREE from 'three';
import { withFog } from '../world/fog';
import { farU, SUNLIT } from '../world/light';

/** Two pictures describe everything that is worn or held: colour (alpha: hole, solid, metal) and normal xy + roughness. */
export interface SkinTextures {
  color: THREE.Texture;
  surface: THREE.Texture;
}

const VERT = /* glsl */ `
attribute vec4 _data;
uniform vec3 uCape;
uniform float uTime;
`;
const SWAY = /* glsl */ `
float bmC = _data.y / 255.; bmC *= bmC;
transformed += bmC * uCape + bmC * vec3(sin(uTime * 1.9 + position.x * 5.) * .02, 0., sin(uTime * 2.4 + position.y * 4. + position.x * 7.) * .03);
`;
const FRAG = /* glsl */ `
in vec3 vWPos;
uniform float uFade;     // 0 there, 1 gone
uniform vec4 uRim;
uniform vec4 uStatus;    // rgb tint, amount
uniform float uGhost;
uniform float uShade;    // how much sky reaches the body, 1 outdoors
uniform vec4 uKey[2];
uniform vec3 uKeyColor[2];
float bmMetal;
`;

/** Two lamps for faces, as on a film set: where they stand (seen from the body), how strong they are, and their colour. Off in the field. */
export const keyU = {
  uKey: { value: [new THREE.Vector4(0, 1, 0, 0), new THREE.Vector4(0, 1, 0, 0)] },
  uKeyColor: { value: [new THREE.Color('#fff0dc'), new THREE.Color('#ffc48a')] },
};

/** Skin, cloth, leather and steel of one character or weapon, plus what happens to it in a fight. */
export class BodyMaterial extends THREE.MeshStandardMaterial {
  readonly u = {
    uFade: { value: 0 },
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
    // in the pictures green means up, while their rows count downwards
    this.normalScale.set(1, -1);
  }
  wear(tex: SkinTextures) {
    this.map = tex.color;
    this.normalMap = tex.surface;
  }
  override onBeforeCompile = (s: THREE.WebGLProgramParametersWithUniforms) => {
    withFog(s);
    Object.assign(s.uniforms, this.u, farU, keyU);
    const C = THREE.ShaderChunk,
      body = this.kind === 'body';
    s.vertexShader = `${body ? VERT : ''}out vec3 vWPos;\n${s.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${body ? SWAY : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader =
      FRAG +
      '#define LAMP_ROOM\n' +
      SUNLIT +
      s.fragmentShader
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
        vec4 bmTex = texture2D(map, vMapUv);
        if (bmTex.a < .36) discard;
        bmMetal = smoothstep(.76, .98, bmTex.a);
        vec3 bmCol = bmTex.rgb;
        bmCol = mix(bmCol, uStatus.rgb, uStatus.a);
        if (uFade > 0. && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) < uFade * 1.02) discard;
        diffuseColor.rgb *= bmCol;`,
        )
        .replace('#include <alphatest_fragment>', '')
        .replace(
          '#include <roughnessmap_fragment>',
          'vec3 bmSurf = texture2D(normalMap, vNormalMapUv).xyz; float roughnessFactor = clamp(bmSurf.b, .08, 1.);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bmMetal;')
        .replace(
          '#include <normal_fragment_maps>',
          'vec3 mapN; mapN.xy = (bmSurf.rg * 2. - 1.) * normalScale; mapN.z = sqrt(max(0., 1. - dot(mapN.xy, mapN.xy))); normal = normalize(tbn * mapN);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        if (uRim.a > 0.) { float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 3.); totalEmissiveRadiance += uRim.rgb * uRim.a * f; }`,
        )
        .replace(
          '#include <lights_fragment_maps>',
          /* glsl */ `#include <lights_fragment_maps>
        for (int k = 0; k < 2; k++) if (uKey[k].w > 0.) {
          IncidentLight key;
          key.direction = normalize((viewMatrix * vec4(uKey[k].xyz, 0.)).xyz);
          key.color = uKeyColor[k] * uKey[k].w;
          key.visible = true;
          RE_Direct(key, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
        }`,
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
  /** Fade, tint and light together with the body that carries it. */
  follow(o: BodyMaterial) {
    this.u.uFade = o.u.uFade;
    this.u.uGhost = o.u.uGhost;
    this.u.uShade = o.u.uShade;
    return this;
  }
}

/** Somebody who has been spotted: their shape shows through whatever is in between. */
export const spottedMaterial = new THREE.MeshBasicMaterial({
  color: '#ff5a2e',
  transparent: true,
  opacity: 0.42,
  depthWrite: false,
  depthFunc: THREE.GreaterDepth,
  fog: false,
  toneMapped: false,
});
spottedMaterial.onBeforeCompile = (s) => {
  // measured a metre nearer than they are, so that nobody hides behind their own arm
  s.vertexShader = s.vertexShader.replace(
    '#include <project_vertex>',
    '#include <project_vertex>\n{ vec4 n = projectionMatrix * (mvPosition + vec4(0., 0., min(1., -mvPosition.z * .5), 0.)); gl_Position.z = n.z / n.w * gl_Position.w; }',
  );
};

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
