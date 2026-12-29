import * as THREE from 'three';

/*
 * From the light of the world to the picture on the screen. Every step at full size costs a laptop as much as part of
 * the world itself, because the whole picture travels to memory and back. So there are three of them and no more: the
 * world, the film, and one last step that smooths edges, brings out detail and enlarges. Shade in corners is worked out
 * at half the size, the glow of bright things at a quarter. Every step starts with a cleared target, or a graphics
 * card that draws in tiles would fetch what was in it before.
 */

/** metres up to which corners take shade */
const LAST = 260,
  /** what `sqrt` of a distance is measured by when it is put into two bytes */ DEEP = 3000,
  /** rays into the half of space above each place */ RAYS = 10,
  /** how much each part of the glow counts: the first is a quarter of the picture, each other one half the one before */
  GLOWS = [0.2, 0.061, 0.044, 0.032, 0.08];

const HEAD = /* glsl */ `precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUv; out vec4 o;
`;
const VERT = 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
/** Distances in two bytes, finer near by. */
export const KEY = /* glsl */ `
vec2 keyOf(float z) { float k = sqrt(min(z / ${DEEP}., 1.)) * 255.; return vec2(floor(k) / 255., fract(k)); }
float keyAt(vec2 k) { float s = k.x + k.y / 255.; return s * s * ${DEEP}.; }
`;
/** uNear: distance of the lens's near and far end */
const AWAY = /* glsl */ `uniform vec2 uNear;
float away(float d) { return uNear.x * uNear.y / (uNear.y - d * (uNear.y - uNear.x)); }
`;
/**
 * Of each four pixels the one furthest away. Blades and wires in front of it are left out: they take no shade, and smoke
 * does not stop at their edges.
 */
const KEYS = /* glsl */ `
uniform sampler2D uDepth; ${AWAY}${KEY}
#ifdef SHADE
uniform vec4 uLens; // how the lens spreads x and y, and by how much its middle is off
const vec3 RAY[${RAYS}] = vec3[${RAYS}](${Array.from({ length: RAYS }, (_, k) => {
  const r = Math.sqrt((k + 0.5) / RAYS),
    a = 2.399963 * k;
  return `vec3(${[r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)].map((v) => v.toFixed(5)).join(', ')})`;
}).join(', ')});
const float TURN[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
vec3 place(ivec2 p, vec2 size, float z) { return vec3(((vec2(p) + .5) / size * 2. - 1. + uLens.zw) * z / uLens.xy, -z); }
vec3 look(ivec2 p, ivec2 last) { p = clamp(p, ivec2(0), last); return place(p, vec2(last + 1), away(texelFetch(uDepth, p, 0).r)); }
#endif
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(uDepth, 0) - 1, p = at * 2; float d = -1.;
  for (int i = 0; i < 4; i++) { ivec2 q = min(at * 2 + ivec2(i & 1, i >> 1), last); float e = texelFetch(uDepth, q, 0).r; if (e > d) { d = e; p = q; } }
  float z = away(d), open = 1.;
  #ifdef SHADE
  if (z < ${LAST}.) {
    vec2 size = vec2(last + 1); vec3 c = place(p, size, z);
    // towards each side where the surface goes on, not where the next thing begins
    vec3 a = look(p + ivec2(1, 0), last) - c, b = c - look(p - ivec2(1, 0), last), x = abs(a.z) < abs(b.z) ? a : b;
    a = look(p + ivec2(0, 1), last) - c; b = c - look(p - ivec2(0, 1), last); vec3 y = abs(a.z) < abs(b.z) ? a : b, n = normalize(cross(x, y));
    float s = n.z < 0. ? -1. : 1., k = -1. / (s + n.z), t = n.x * n.y * k; vec3 u = vec3(1. + s * n.x * n.x * k, s * t, -s * n.x), v = vec3(t, s + n.y * n.y * k, -n.y);
    // the pattern repeats after four by four pixels, just as wide as it is softened afterwards
    float turn = TURN[(at.x & 3) + (at.y & 3) * 4], w = turn * .3926991, sink = .44 * (abs(x.z) + abs(y.z)) + .004, hid = 0.; mat2 spin = mat2(cos(w), sin(w), -sin(w), cos(w));
    for (int i = 0; i < ${RAYS}; i++) {
      vec3 r = RAY[i]; r.xy = spin * r.xy; vec3 q = c + (u * r.x + v * r.y + n * r.z) * 1.4 * fract((turn * 5. + .5) / 16. + float(i) / ${RAYS}.);
      vec2 e = (uLens.xy * q.xy / -q.z - uLens.zw) * .5 + .5; if (q.z > -.05 || e != clamp(e, 0., .99999)) continue;
      float have = away(texelFetch(uDepth, ivec2(e * size), 0).r), behind = -q.z - have; if (behind > sink) hid += smoothstep(0., 1., .308 / behind);
    }
    open = mix(1. - hid / ${RAYS}., 1., smoothstep(${LAST / 2}., ${LAST}., z));
  }
  #endif
  o = vec4(open, 1., keyOf(z));
}`;
/** Averages the pattern away, but only along the surface: as far as it slopes by itself, and not into a crack. */
const EVEN = /* glsl */ `uniform sampler2D uKey; ${KEY}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(uKey, 0) - 1; vec4 k = texelFetch(uKey, at, 0); float z = keyAt(k.ba), s = 0., all = 1e-4; vec2 v[16];
  for (int i = 0; i < 16; i++) { vec4 q = texelFetch(uKey, clamp(at + ivec2(i & 3, i >> 2) - 2, ivec2(0), last), 0); v[i] = vec2(q.r, abs(keyAt(q.ba) - z)); }
  float near = 1. / (3. * (min(v[9].y, v[11].y) + min(v[6].y, v[14].y)) + .005 * z + .015);
  for (int i = 0; i < 16; i++) { float w = max(0., 1. - v[i].y * near); s += v[i].x * w; all += w; }
  o = vec4(pow(s / all, 2.1), 1., k.ba);
}`;
/** What shines more than white cloth in the sun: lamps, fire, the flash of a shot. */
const BRIGHT = /* glsl */ `uniform sampler2D uFrom;
vec3 lit(vec2 at) { vec3 c = clamp(textureLod(uFrom, at, 0.).rgb, 0., 600.); return c * smoothstep(3.4, 5.2, dot(c, vec3(.2126, .7152, .0722))); }
void main() { vec2 t = 1. / vec2(textureSize(uFrom, 0)); o = vec4((lit(vUv + t * vec2(-1., -1.)) + lit(vUv + t * vec2(1., -1.)) + lit(vUv + t * vec2(-1., 1.)) + lit(vUv + t)) * .25, 1.); }`;
const SMALLER = /* glsl */ `uniform sampler2D uFrom;
void main() {
  vec2 t = 1. / vec2(textureSize(uFrom, 0)); vec3 c = textureLod(uFrom, vUv, 0.).rgb * .125, e = vec3(0.), f = vec3(0.), g = vec3(0.);
  for (int i = 0; i < 4; i++) { vec2 s = vec2(i & 1, i >> 1) * 2. - 1., q = i == 0 ? vec2(-2., 0.) : i == 1 ? vec2(2., 0.) : i == 2 ? vec2(0., -2.) : vec2(0., 2.); e += textureLod(uFrom, vUv + s * t, 0.).rgb; f += textureLod(uFrom, vUv + q * t, 0.).rgb; g += textureLod(uFrom, vUv + s * 2. * t, 0.).rgb; }
  o = vec4(c + e * .125 + f * .0625 + g * .03125, 1.);
}`;
/** All sizes together, those that are much smaller with a soft curve between their pixels. */
const GLOW = /* glsl */ `uniform sampler2D uGlow[${GLOWS.length}];
vec3 soft(sampler2D from) {
  vec2 n = vec2(textureSize(from, 0)), p = vUv * n - .5, f = fract(p); p = floor(p) + .5;
  vec2 g = 1. - f, a = g * g * g / 6., b = (4. - 6. * f * f + 3. * f * f * f) / 6., c = (4. - 6. * g * g + 3. * g * g * g) / 6., d = f * f * f / 6., s = a + b, t = c + d, u = (p - 1. + b / s) / n, v = (p + 1. + d / t) / n;
  return (textureLod(from, u, 0.).rgb * s.x + textureLod(from, vec2(v.x, u.y), 0.).rgb * t.x) * s.y + (textureLod(from, vec2(u.x, v.y), 0.).rgb * s.x + textureLod(from, v, 0.).rgb * t.x) * t.y;
}
void main() { o = vec4(textureLod(uGlow[0], vUv, 0.).rgb * ${GLOWS[0]}${GLOWS.slice(1)
  .map((w, i) => ` + soft(uGlow[${i + 1}]) * ${w}`)
  .join('')}, 1.); }`;
/** How far out of focus each place is: below zero in front of what one looks at, above behind it. */
const BLUR = /* glsl */ `uniform vec2 uFocus;
float blurAt(float z) { float d = z - uFocus.x; return sign(d) * smoothstep(0., uFocus.y, abs(d)); }
`;
/** At half the size. Of four places those count most that are blurred most, or what is sharp would shine into the haze. */
const LENS = /* glsl */ `uniform sampler2D uFrom, uDepth; ${AWAY}${BLUR}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) * 2, last = textureSize(uDepth, 0) - 1; vec4 c = vec4(0.); float all = 0.;
  for (int i = 0; i < 4; i++) { ivec2 q = min(p + ivec2(i & 1, i >> 1), last); float b = blurAt(away(texelFetch(uDepth, q, 0).r)), w = abs(b) + .01; c += vec4(texelFetch(uFrom, q, 0).rgb, b) * w; all += w; }
  o = c / all;
}`;
/** Each place spreads as far as it is out of focus. */
const HAZE = /* glsl */ `uniform sampler2D uFrom; uniform float uWide;
void main() {
  ivec2 last = textureSize(uFrom, 0) - 1; vec4 m = texelFetch(uFrom, ivec2(gl_FragCoord.xy), 0); float all = abs(m.a) + .02, front = 0.; vec3 c = m.rgb * all;
  for (int i = 0; i < 40; i++) {
    // whole pixels only: between a sharp and a blurred one there is neither
    float r = sqrt((float(i) + .5) / 40.), a = float(i) * 2.399963; vec4 q = texelFetch(uFrom, clamp(ivec2(gl_FragCoord.xy + vec2(cos(a), sin(a)) * r * uWide), ivec2(0), last), 0);
    float w = smoothstep(r - .15, r + .1, abs(q.a)); c += q.rgb * w; all += w; front += q.a < 0. ? w : 0.;
  }
  o = vec4(c / all, clamp(front / 16., 0., 1.));
}`;
/**
 * Exposure, a film curve that lets bright colours fade to white the way film does (AgX by Troy Sobotka, in the short form
 * by Benjamin Wrensch), warm lights and cool shadows, and soft corners.
 */
const FILM = /* glsl */ `uniform sampler2D uFrom; uniform float exposure, contrast, sat, corner, hurt;
#if defined(SHADE) || defined(SOFT)
uniform sampler2D uDepth; ${AWAY}
#endif
#if defined(SHADE) || defined(TOUCH)
uniform sampler2D uKey; ${KEY}
#endif
#ifdef GLOW
uniform sampler2D uGlow;
#endif
#ifdef SOFT
uniform sampler2D uHaze; ${BLUR}
#endif
vec3 curve(vec3 x) {
  vec3 x2 = x * x, x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec4 s = texelFetch(uFrom, p, 0); vec3 c = max(s.rgb, 0.);
  #if defined(SHADE) || defined(SOFT)
  float z = away(texelFetch(uDepth, p, 0).r);
  #endif
  #ifdef SHADE
  {
    // of the four places around it, those that belong to the same surface
    vec2 h = (gl_FragCoord.xy - 1.) * .5, f = fract(h), k = vec2(0.); ivec2 b = ivec2(floor(h)), last = textureSize(uKey, 0) - 1; float all = 0., near = 1. / (.02 * z + .01);
    for (int i = 0; i < 4; i++) { ivec2 q = ivec2(i & 1, i >> 1); vec4 e = texelFetch(uKey, clamp(b + q, ivec2(0), last), 0); vec2 g = mix(1. - f, f, vec2(q)) + .02; float w = g.x * g.y / (.01 + min(1., abs(keyAt(e.ba) - z) * near)); k += e.rg * w; all += w; }
    // blades and leaves would look like deep cracks: they say in alpha how much of the shade they take
    k /= all; c *= mix(1., k.x, s.a) * k.y;
  }
  #elif defined(TOUCH)
  c *= textureLod(uKey, vUv, 0.).g;
  #endif
  #ifdef SOFT
  { vec4 h = textureLod(uHaze, vUv, 0.); c = mix(c, h.rgb, max(h.a, max(0., blurAt(z)))); }
  #endif
  #ifdef GLOW
  { vec3 g = textureLod(uGlow, vUv, 0.).rgb; c += g - min(c * g, 1.); }
  #endif
  vec2 e = vUv - .5; c *= exposure * (1. - corner * smoothstep(.08, .62, dot(e, e)));
  c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c;
  c = curve(clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.));
  float l = dot(c, vec3(.2126, .7152, .0722));
  c = pow(max(c * mix(vec3(.985, 1., 1.03), vec3(1.035, 1., .955), smoothstep(.1, .8, l)), 0.), vec3(contrast));
  l = dot(c, vec3(.2126, .7152, .0722));
  c = max(l + (c - l) * sat * (1. - hurt * .8), 0.);
  c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
  c = pow(clamp(c, 0., 1.), vec3(2.2)); c = mix(1.055 * pow(c, vec3(1. / 2.4)) - .055, c * 12.92, vec3(lessThan(c, vec3(.0031308))));
  o = vec4(c, dot(c, vec3(.299, .587, .114)));
}`;
/**
 * Smooths the edges (after Timothy Lottes, FXAA 3.11), brings out what is there but faint (after AMD's CAS), enlarges
 * where the window is larger than the picture, and adds a trace of grain that hides banding in the sky.
 */
const LASTLY = /* glsl */ `uniform sampler2D uFrom; uniform float uCrisp, uSeed;
const float STEP[${8}] = float[${8}](1., 1.5, 2., 2., 2., 2., 4., 8.);
#define AT(x, y) textureLodOffset(uFrom, vUv, 0., ivec2(x, y))
float grainAt(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec4 m = textureLod(uFrom, vUv, 0.), n = AT(0, 1), s = AT(0, -1), e = AT(1, 0), w = AT(-1, 0); vec3 c = m.rgb;
  float hi = max(max(max(n.a, s.a), max(e.a, w.a)), m.a), lo = min(min(min(n.a, s.a), min(e.a, w.a)), m.a), range = hi - lo;
  if (range > max(.035, hi * .125)) {
    float nw = AT(-1, 1).a, ne = AT(1, 1).a, sw = AT(-1, -1).a, se = AT(1, -1).a;
    float across = abs(nw + sw - 2. * w.a) + 2. * abs(n.a + s.a - 2. * m.a) + abs(ne + se - 2. * e.a), along = abs(nw + ne - 2. * n.a) + 2. * abs(w.a + e.a - 2. * m.a) + abs(sw + se - 2. * s.a);
    bool level = across >= along; vec2 t = 1. / vec2(textureSize(uFrom, 0));
    float up = level ? n.a : e.a, down = level ? s.a : w.a, gu = abs(up - m.a), gd = abs(down - m.a), g = max(gu, gd) * .25, half_ = .5 * (m.a + (gu >= gd ? up : down)), side = gu >= gd ? 1. : -1.;
    vec2 out_ = level ? vec2(0., t.y) : vec2(t.x, 0.), go = level ? vec2(t.x, 0.) : vec2(0., t.y), a = vUv + out_ * side * .5, b = a; float da = 0., db = 0., ea = 0., eb = 0.; bool fa = false, fb = false;
    for (int i = 0; i < 8; i++) {
      if (!fa) { a -= go * STEP[i]; da += STEP[i]; ea = textureLod(uFrom, a, 0.).a - half_; fa = abs(ea) >= g; }
      if (!fb) { b += go * STEP[i]; db += STEP[i]; eb = textureLod(uFrom, b, 0.).a - half_; fb = abs(eb) >= g; }
      if (fa && fb) break;
    }
    bool good = ((da < db ? ea : eb) < 0.) != (m.a < half_); float shift = good ? .5 - min(da, db) / (da + db) : 0.;
    // single bright or dark pixels
    float q = clamp(abs((2. * (n.a + s.a + e.a + w.a) + nw + ne + sw + se) / 12. - m.a) / range, 0., 1.); q = q * q * (3. - 2. * q);
    c = textureLod(uFrom, vUv + out_ * side * max(shift, q * q * .45), 0.).rgb;
  }
  vec3 top = max(max(max(n.rgb, s.rgb), max(e.rgb, w.rgb)), c), low = min(min(min(n.rgb, s.rgb), min(e.rgb, w.rgb)), c); float k = -uCrisp * sqrt(clamp(min(low.g, 1. - top.g) / max(top.g, 1e-3), 0., 1.));
  c = clamp(((n.rgb + s.rgb + e.rgb + w.rgb) * k + c) / (1. + 4. * k), 0., 1.);
  o = vec4(c + (grainAt(gl_FragCoord.xy + uSeed) - .5) * .014, 1.);
}`;

type Uniforms = Record<string, THREE.IUniform>;
const step = (name: string, frag: string, uniforms: Uniforms, defines: Record<string, string> = {}) =>
    new THREE.RawShaderMaterial({
      name,
      uniforms,
      defines,
      glslVersion: THREE.GLSL3,
      vertexShader: VERT,
      fragmentShader: HEAD + frag,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    }),
  /** a target for a step; the size comes later */
  target = (
    type: THREE.TextureDataType,
    format: THREE.PixelFormat = THREE.RGBAFormat,
    filter: THREE.MagnificationTextureFilter = THREE.LinearFilter,
  ) =>
    new THREE.WebGLRenderTarget(1, 1, { type, format, magFilter: filter, minFilter: filter, depthBuffer: false, generateMipmaps: false });

/** What the picture should have. */
export interface Look {
  /** shade in corners */ ao: boolean;
  /** bright things glow */ bloom: boolean;
  /** smoke fades out where it meets walls, and people keep light from the ground */ soft: boolean;
}
/** Things that are drawn on their own, after the world. */
export interface Extras {
  /** smoke, fire and tracers */ air: THREE.Scene;
  /** nothing hangs in the air */ idle(): boolean;
  /** the shade right below people */ shade: THREE.Scene;
}
/** What smoke and shade need to know about the finished world: how far away everything is. */
export const depthU = {
  /** at full size, for whatever is not drawn into the world itself */ uDepth: { value: null as THREE.Texture | null },
  /** at half the size, in two bytes */ uKey: { value: null as THREE.Texture | null },
  uNear: { value: new THREE.Vector2(0.1, 1000) },
};
/** How the light of the world is turned into a picture. */
export class Film {
  readonly u = {
    exposure: { value: 1 },
    contrast: { value: 1.24 },
    sat: { value: 1.16 },
    corner: { value: 0.34 },
    hurt: { value: 0 },
  };
  set(name: keyof Film['u'], v: number) {
    this.u[name].value = v;
  }
}

export class Chain {
  /** the world, with its depth */ readonly world: THREE.WebGLRenderTarget;
  private keys = [0, 1].map(() => target(THREE.UnsignedByteType, THREE.RGBAFormat, THREE.NearestFilter));
  private glow = GLOWS.map(() => target(THREE.HalfFloatType));
  private glowing = target(THREE.HalfFloatType);
  private lens = [0, 1].map(() => target(THREE.HalfFloatType));
  private shot = target(THREE.UnsignedByteType);
  private depth = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  private u = {
    ...depthU,
    uLens: { value: new THREE.Vector4(1, 1, 0, 0) },
    uFocus: { value: new THREE.Vector2(1, 1) },
  };
  private from = { value: null as THREE.Texture | null };
  private keyFrom = { value: null as THREE.Texture | null };
  private wide = { value: 1 };
  private seed = { value: 0 };
  private crisp = { value: 0.1 };
  private steps: Record<
    'keys' | 'even' | 'bright' | 'smaller' | 'glow' | 'lens' | 'haze' | 'film' | 'soft' | 'last',
    THREE.RawShaderMaterial
  >;
  private tri = new THREE.Mesh(new THREE.BufferGeometry());
  private eye = new THREE.Camera();
  /** what one looks at is sharp, everything else is not; only where scenes are composed */ private focused = false;
  private focus = { at: 0, range: 4, size: 0 };
  constructor(
    private gl: THREE.WebGLRenderer,
    readonly look: Look,
    readonly scene: THREE.Scene,
    readonly cam: THREE.PerspectiveCamera,
    private extras: Extras | null,
    film: Film,
  ) {
    const small = !look.ao && gl.extensions.has('EXT_color_buffer_float'),
      { u, from } = this,
      f = { uFrom: from };
    // half the bytes where nobody needs alpha
    this.world = small ? target(THREE.UnsignedInt101111Type, THREE.RGBFormat) : target(THREE.HalfFloatType);
    this.world.depthBuffer = true;
    this.world.depthTexture = this.depth;
    this.tri.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.tri.frustumCulled = false;
    depthU.uDepth.value = this.depth;
    const all = { ...f, ...u, ...film.u, uGlow: { value: this.glowing.texture }, uHaze: { value: this.lens[1].texture } },
      have: Record<string, string> = look.ao ? { SHADE: '' } : look.soft ? { TOUCH: '' } : {};
    if (look.bloom) have.GLOW = '';
    this.steps = {
      keys: step('keys', KEYS, u, look.ao ? { SHADE: '' } : {}),
      even: step('even', EVEN, { uKey: this.keyFrom }),
      bright: step('bright', BRIGHT, f),
      smaller: step('smaller', SMALLER, f),
      glow: step('glow', GLOW, { uGlow: { value: this.glow.map((t) => t.texture) } }),
      lens: step('lens', LENS, { ...f, ...u }),
      haze: step('haze', HAZE, { ...f, uWide: this.wide }),
      film: step('film', FILM, all, have),
      soft: step('soft', FILM, all, { ...have, SOFT: '' }),
      last: step('last', LASTLY, { ...f, uCrisp: this.crisp, uSeed: this.seed }),
    };
  }
  /** Every material that may be needed, to have them made ahead. */
  get materials() {
    const { ao, bloom, soft } = this.look,
      s = this.steps;
    return [
      ...(ao || soft ? [s.keys] : []),
      ...(ao ? [s.even] : []),
      ...(bloom ? [s.bright, s.smaller, s.glow] : []),
      ...(ao && bloom ? [s.lens, s.haze, s.soft] : []),
      s.film,
      s.last,
    ];
  }
  /** `w` and `h` of the world in pixels, and how many times smaller than the window it is. */
  setSize(w: number, h: number, scale: number) {
    const part = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(1, Math.ceil(w / k)), Math.max(1, Math.ceil(h / k)));
    const { ao, bloom, soft } = this.look;
    part(this.world, 1);
    part(this.shot, 1);
    if (ao || soft) part(this.keys[0], 2);
    if (ao) part(this.keys[1], 2);
    if (bloom) {
      this.glow.forEach((t, i) => part(t, 4 << i));
      part(this.glowing, 4);
    }
    if (ao && bloom) for (const t of this.lens) part(t, 2);
    // the more it is enlarged, the more it has to be brought out again
    this.crisp.value = scale > 0.97 ? 0.07 : 0.12;
  }
  /** Only what is this far away is sharp, as through a long lens; 0: everything. */
  focusOn(at: number, range: number, size: number) {
    this.focus = { at, range, size };
    this.focused = at > 0 && this.look.ao && this.look.bloom;
  }
  private draw(m: THREE.RawShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    const { gl, tri } = this;
    tri.material = m;
    gl.setRenderTarget(to);
    gl.clear(true, false, false);
    gl.render(tri, this.eye);
  }
  /** @param all whether to draw what floats in the air even if nothing does */
  render(all = false) {
    const { gl, u, cam, steps: s, from, extras, look, world } = this,
      p = cam.projectionMatrix.elements;
    u.uNear.value.set(cam.near, cam.far);
    u.uLens.value.set(p[0], p[5], p[8], p[9]);
    gl.setRenderTarget(world);
    // in here, and not before: until then it draws shadows elsewhere
    gl.autoClear = true;
    gl.render(this.scene, cam);
    gl.autoClear = false;
    const { shadowMap } = gl,
      { autoUpdate } = shadowMap;
    shadowMap.autoUpdate = false;
    if (look.ao || look.soft) {
      let [key, even] = this.keys;
      this.draw(s.keys, key);
      if (look.ao) {
        this.keyFrom.value = key.texture;
        this.draw(s.even, even);
        [key, even] = [even, key];
      }
      if (extras) gl.render(extras.shade, cam);
      depthU.uKey.value = key.texture;
      if (extras && (all || !extras.idle())) {
        gl.setRenderTarget(world);
        gl.render(extras.air, cam);
      }
    }
    if (this.focused) {
      u.uFocus.value.set(this.focus.at, this.focus.range);
      // as wide in a small window as on a large screen
      this.wide.value = (this.focus.size * world.height) / 1080;
      from.value = world.texture;
      this.draw(s.lens, this.lens[0]);
      from.value = this.lens[0].texture;
      this.draw(s.haze, this.lens[1]);
    }
    if (look.bloom) {
      const { glow } = this;
      from.value = world.texture;
      this.draw(s.bright, glow[0]);
      for (let i = 1; i < glow.length; i++) {
        from.value = glow[i - 1].texture;
        this.draw(s.smaller, glow[i]);
      }
      this.draw(s.glow, this.glowing);
    }
    from.value = world.texture;
    this.draw(this.focused ? s.soft : s.film, this.shot);
    from.value = this.shot.texture;
    this.seed.value = (this.seed.value + 17.13) % 400;
    this.draw(s.last, null);
    shadowMap.autoUpdate = autoUpdate;
  }
  dispose() {
    for (const t of [this.world, this.shot, ...this.keys, ...this.glow, this.glowing, ...this.lens]) t.dispose();
    this.depth.dispose();
    for (const m of Object.values(this.steps)) m.dispose();
    this.tri.geometry.dispose();
  }
}
