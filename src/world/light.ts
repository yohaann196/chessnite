import * as THREE from 'three';

/** Values that every world material shares, advanced once a frame. */
export const worldU = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(0.8, 0.45, 1) }, // direction xz, strength
  uLamp: { value: 0.35 }, // lamps and lit windows, up at dusk
  uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
  uSunColor: { value: new THREE.Color('#fff2d9') },
  /** height of the picture in pixels */ uHigh: { value: 1080 },
  /** 1: leave out what is hardly seen, for a slow graphics card */ uEase: { value: 0 },
};
/** Direct3D works out both sides of a branch when it has to know there how fast a picture changes. */
export const driver = { d3d: false };
/** The sun's view of the whole valley, and which part of it has finer shadows of its own. */
export const farU = {
  uFarMap: { value: null as THREE.DepthTexture | null },
  /** until it is known, everything lies outside */
  uFarMat: { value: new THREE.Matrix4().set(0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 9, 0, 0, 0, 1) },
  /** middle and half size of the finer part */ uFarNear: { value: new THREE.Vector4(0, 0, 1e-6, 1e-6) },
  /** how much lower than a thing its shadow starts, within the finer part and outside; size of a texel */
  uFarBias: { value: new THREE.Vector3(0.01, 0.001, 1 / 2048) },
  /** see SunShadow */ uSunMap: { value: null as THREE.Texture | null },
  uSunFine: { value: new THREE.Vector4() },
  uSunMid: { value: new THREE.Vector4() },
  uSunLayer: { value: new THREE.Vector3() },
  uSunMove: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
  /** which slopes of the mountains the sun reaches, and how to find a place in that picture */
  uRange: { value: null as THREE.Texture | null },
  uRangeAt: { value: new THREE.Vector2(1, 0.5) },
  /** light of lamps, see lamps.ts, and how far they are turned up */
  uLampMap: { value: null as THREE.Texture | null },
  uLampOn: { value: 0 },
};
const FAR = /* glsl */ `
uniform highp sampler2DShadow uFarMap; uniform mat4 uFarMat; uniform vec4 uFarNear; uniform vec3 uFarBias; uniform sampler2D uRange; uniform vec2 uRangeAt; uniform sampler2D uLampMap; uniform float uLampOn;
// Direct3D compares depths in a vertex shader only if it is told outright that nothing changes from pixel to pixel;
// anything else it refuses, and the whole picture with it
#ifdef FAR_SLOPE
  #define FAR_LOOK( x, y ) textureGrad( uFarMap, vec3( x, y, z ), vec2( 0. ), vec2( 0. ) )
#else
  #define FAR_LOOK( x, y ) textureLod( uFarMap, vec3( x, y, z ), 0. )
#endif
float farLook(vec3 p, float under) {
  // a cubic spline over four by four texels from four looks, or slanting edges would have teeth
  vec2 b = floor(p.xy / uFarBias.z - .5) + .5, f = p.xy / uFarBias.z - b, g = 1. - f, d = f * f * f, m = 4. - 6. * f * f + 3. * d, k = (g * g * g + m) / 6.; vec4 at = vec4(b + m / (6. * k) - 1., b + d / (6. - 6. * k) + 1.) * uFarBias.z; float z = min(p.z, 1.) - under;
  return mix(mix(FAR_LOOK(at.z, at.w), FAR_LOOK(at.x, at.w), k.x), mix(FAR_LOOK(at.z, at.y), FAR_LOOK(at.x, at.y), k.x), k.y);
}
/** How far the sun reaches a place; asked with all = 0, near the camera only what stands far off counts, because there are finer shadows for the rest. */
float farSun(vec3 w, float all) {
  vec3 p = (uFarMat * vec4(w, 1.)).xyz; if (max(abs(w.x), abs(w.z)) > 419.) return textureLod(uRange, w.xz * uRangeAt.x + uRangeAt.y, 0.).r; if (max(abs(p.x - .5), abs(p.y - .5)) > .499) return 1.;
  // it takes over completely before the finer shadows begin to fade
  vec2 q = abs(p.xy - uFarNear.xy) / uFarNear.zw; float t = max(all, smoothstep(.76, .87, max(q.x, q.y))), s = t > 0. ? farLook(p, uFarBias.y) : 1.; return t < 1. ? mix(farLook(p, uFarBias.x), s, t) : s;
}
float farSun(vec3 w) { return farSun(w, 0.); }
/** What the lamps nearby give at a place whose surface faces n, and the direction it comes from: length 1, or 2 for a lamp in a room. */
vec3 lampAt(vec3 w, vec3 n, out vec3 l) {
  l = vec3(0., 1., 0.); vec2 o = n.xz * .8, q = (w.xz + o) / 840. + .5; if (max(abs(q.x - .5), abs(q.y - .5)) > .499) return vec3(0.);
  vec4 a = textureLod(uLampMap, vec2(q.x, q.y * .5), 0.); if (a.r + a.g + a.b < .006) return vec3(0.);
  vec4 b = textureLod(uLampMap, vec2(q.x, q.y * .5 + .5), 0.); vec2 d = (b.rg * 255. - 127.5) / 127.5 * 28. + o; float y = a.a * 176. - 48. - w.y, f = dot(d, d) + 16.;
  // a lamp in a room does not shine through the ceiling
  l = normalize(vec3(d.x, y, d.y)) * (1. + b.b); return a.rgb * a.rgb * 16. * mix(uLampOn, smoothstep(-.8, -.3, y), b.b) * min(2.5, f / (f - 16. + max(1., y * y)));
}
/** Where the lamp stands that lights a place; between them if there are several. */
vec3 lampBy(vec2 p) {
  vec2 q = p / 840. + .5; return vec3(0., textureLod(uLampMap, vec2(q.x, q.y * .5), 0.).a * 176. - 48., 0.) + vec3(p, 0.).xzy + vec3((textureLod(uLampMap, vec2(q.x, q.y * .5 + .5), 0.).rg * 255. - 127.5) / 127.5 * 28., 0.).xzy;
}`;
/** Its code depends on the driver, which is known once there is a renderer: three.js puts it in when a shader is made. */
export const FAR_SUN = '#include <far_sun>\n';
export const farSunCode = () => (driver.d3d ? '#define FAR_SLOPE\n' : '') + FAR;
/**
 * For materials that three.js lights: put this before the fragment shader and add farU to the uniforms. Sunlight then
 * also stops at whatever stands farther away than the ordinary shadows reach. Needs a world position called vWPos.
 */
export const SUNLIT = `#define FAR_SUN_AT vWPos\n${FAR_SUN}`;
