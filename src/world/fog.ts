import * as THREE from 'three';
import { driver, farSunCode } from './light';
import { SUN_SHADOW } from './sunshadow';

/** Shared by the sky and every fogged material: distance haze that thins with height and glows toward the sun. */
export const fogU = {
  uFogSun: { value: new THREE.Vector3(0, 1, 0) },
  uFogGlow: { value: new THREE.Color(0, 0, 0) },
  uStorm: { value: new THREE.Vector4(0, 0, 1e6, 0) },
  uStormColor: { value: new THREE.Color('#5b6a72') },
};
export const withFog = (s: { uniforms: Record<string, THREE.IUniform> }) => {
  Object.assign(s.uniforms, fogU);
};
let done = false;
export function installFog() {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.far_sun = farSunCode();
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vFogView;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif';
  C.fog_pars_fragment = /* glsl */ `#ifdef USE_FOG
    uniform vec3 fogColor; varying vec3 vFogView; uniform vec3 uFogSun, uFogGlow; uniform vec4 uStorm; uniform vec3 uStormColor;
    #ifdef FOG_EXP2
      uniform float fogDensity;
    #else
      uniform float fogNear; uniform float fogFar;
    #endif
    vec3 applyFog(vec3 col, vec3 viewPos) {
      vec3 w = (vec4(viewPos, 0.) * viewMatrix).xyz; float d = length(w); vec3 dir = w / max(d, .001);
      #ifdef FOG_EXP2
        float dens = fogDensity;
      #else
        float dens = 1. / fogFar;
      #endif
      float y = cameraPosition.y + w.y; float hf = mix(1.35, .55, clamp((y * .5 + cameraPosition.y * .5) / 110., 0., 1.)); float x = d * dens * hf; float f = 1. - exp(-x * x - x * .22);
      vec3 fc = fogColor + uFogGlow * pow(max(dot(dir, uFogSun), 0.), 6.); col = mix(col, fc, f);
      if (uStorm.w > 0.) { vec2 p = cameraPosition.xz + w.xz; float o = length(p - uStorm.xy) - uStorm.z; float s = smoothstep(-2., 14., o) * uStorm.w; col = mix(col, uStormColor * (.3 + 1.1 * dot(col, vec3(.3, .5, .2))), s * .52); }
      // one broken number would spread over the whole picture with the glow
      return dot(col, vec3(1.)) < 2e4 ? col : vec3(0.);
    }
  #endif`;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n\t\t#ifdef FAR_SUN_AT\n\t\tdirectLight.color *= farSun( FAR_SUN_AT );\n\t\t#endif',
  );
  C.shadowmap_pars_fragment += (driver.d3d ? '\n#define SUN_SLOPE\n' : '') + SUN_SHADOW;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    /getShadow\( directionalShadowMap\[ i \][^;]*?vDirectionalShadowCoord\[ i \] \)/,
    'sunShadow( directionalLightShadow, vDirectionalShadowCoord[ i ] )',
  );
  // by night the light from the sky is lifted, as eyes do it; but whatever mirrors the sky shows it as it is
  C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replace(
    /(\* reflectVec, roughnessToMip\( roughness \) \);\s*return envMapColor\.rgb) \* envMapIntensity;/,
    '$1 * mix( min( envMapIntensity, 1. ), envMapIntensity, smoothstep( .1, .5, roughness ) );',
  );
  // street lamps and floodlights
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    '#if defined( RE_IndirectDiffuse )',
    `#if defined( FAR_SUN_AT ) && NUM_DIR_LIGHTS > 0
    {
      IncidentLight sunLight = directLight; vec3 lampL, lampN = inverseTransformDirection(geometryNormal, viewMatrix), lampC = lampAt(FAR_SUN_AT, lampN, lampL);
      if (dot(lampC, lampC) > 0.) { directLight.direction = normalize((viewMatrix * vec4(lampL, 0.)).xyz); directLight.color = lampC;
        // wrinkles on the far side of a wall or a tent do not catch the lamp inside
        #ifdef LAMP_FACE
        float lampR = length(lampL) - 1.; directLight.color *= smoothstep(.1 * lampR, .15 + .15 * lampR, dot(LAMP_FACE, directLight.direction));
        #endif
        RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); directLight = sunLight;
        // what floor and walls of a room throw back; the room itself has that baked in
        #ifdef LAMP_ROOM
        reflectedLight.directDiffuse += BRDF_Lambert(material.diffuseContribution) * lampC * (length(lampL) - 1.) * (.2 - .07 * lampN.y);
        #endif
      }
    }
    #endif
    #if defined( RE_IndirectDiffuse )`,
  );
  C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogView);\n#endif';
}
