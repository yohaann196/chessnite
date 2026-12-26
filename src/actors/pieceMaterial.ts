import * as THREE from 'three';
import { withFog } from '../world/fog';
import { PATTERNS, type EyeStyle, type PieceLook, type SlotName, type SlotStyle } from '../data/types';

/**
 * One material for every hero, weapon and minion. The mesh tags each vertex with a slot (`_data.x`) and the
 * material holds a small style table, so a skin is just data and each character stays a single draw call.
 */
export const SLOT_INDEX: Record<SlotName, number> = { skin: 1, head: 2, clothA: 3, clothB: 4, leather: 5, metal: 6, cape: 7, accent: 8 };
const EYES: Record<EyeStyle, number> = { round: 0, angry: 1, visor: 2, happy: 3, star: 4, hollow: 5 };
const N = 9;

export interface PieceTextures {
  mask: THREE.Texture;
  detail: THREE.Texture;
  normal: THREE.Texture;
}
export interface FaceInfo {
  center: [number, number, number];
  size: number;
  mode: 'front' | 'sides' | 'none';
  spread?: number;
}

const VERT_HEAD = /* glsl */ `
attribute vec4 _data;
uniform vec3 uCape;
uniform float uTime;
uniform float uInflate;
flat out int vSlot;
out float vAtlas;
out float vCapeT;
out vec3 vBind;
out vec3 vBindN;
out vec2 vAtlasUv;
`;

const FRAG_HEAD = /* glsl */ `
flat in int vSlot;
in float vAtlas;
in float vCapeT;
in vec3 vBind;
in vec3 vBindN;
in vec2 vAtlasUv;
uniform sampler2D uMask;
uniform sampler2D uDetail;
uniform vec4 uSlotA[${N}];
uniform vec4 uSlotB[${N}];
uniform vec4 uSlotC[${N}];
uniform vec3 uEyeColor;
uniform vec4 uFace;
uniform vec4 uFaceOpt;   // mode, blink, style, spread
uniform vec4 uFlash;
uniform vec4 uDissolve;  // rgb edge, amount
uniform vec4 uRim;
uniform vec4 uStatus;    // rgb tint, amount
uniform float uTime;
uniform float uGhost;

float pmHash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
vec2 pmHash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float pmNoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(pmHash(i), pmHash(i + vec3(1,0,0)), f.x), mix(pmHash(i + vec3(0,1,0)), pmHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(pmHash(i + vec3(0,0,1)), pmHash(i + vec3(1,0,1)), f.x), mix(pmHash(i + vec3(0,1,1)), pmHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float pmFbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * pmNoise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
// x: distance to border, yz: cell id
vec3 pmHex(vec2 p){
  vec2 s = vec2(1., 1.7320508); vec4 hc = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5;
  vec4 h = vec4(p - hc.xy * s, p - (hc.zw + .5) * s); vec4 r = dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hc.xy) : vec4(h.zw, hc.zw + 9.43);
  vec2 q = abs(r.xy); return vec3(.5 - max(dot(q, s * .5), q.x), r.zw);
}
vec3 pmVoro(vec2 x){
  vec2 n = floor(x), f = fract(x), mr, id; float md = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), r = g + pmHash2(n + g) - f; float d = dot(r, r); if (d < md) { md = d; mr = r; id = n + g; } }
  md = 8.;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = vec2(i, j), r = g + pmHash2(n + g) - f; if (dot(mr - r, mr - r) > .00001) md = min(md, dot(.5 * (mr + r), normalize(r - mr))); }
  return vec3(md, id);
}

void pmPattern(int id, float scale, float speed, vec3 c1, vec3 c2, float glow, inout vec3 col, inout float ro, inout float me, inout vec3 em, inout vec3 nrm) {
  vec3 p = vBind * scale; vec3 bn = normalize(vBindN); float t = uTime * speed;
  vec2 cyl = vec2(atan(vBind.x, vBind.z) * .22, vBind.y) * scale;
  if (id == 0) { em += c1 * glow; return; }
  if (id == 1) { // marble
    float v = pmFbm(p * 5. + pmFbm(p * 9.) * 2.2); float k = pow(1. - abs(v * 2. - 1.), 9.); col = mix(c1, c2, k * .75); col *= .93 + .1 * pmNoise(p * 3.); em += c2 * k * glow;
  } else if (id == 2) { // lava
    float v = pmFbm(p * 9. + vec3(0., -t * .25, 0.)); float k = 1. - smoothstep(.0, .085, abs(v - .47)); float h = smoothstep(.3, .75, pmNoise(p * 6. + t * .4));
    col = c1 * (.6 + .7 * pmNoise(p * 26.)); ro = mix(ro, .35, k); em += c2 * k * (.55 + h * 1.6) * glow; em += c2 * smoothstep(.12, .0, abs(v - .47)) * .16 * glow;
  } else if (id == 3) { // galaxy
    float v = pmFbm(p * 3.2 + vec3(t * .06, t * .03, 0.)); float w = pmFbm(p * 6. - 4.); vec3 neb = mix(c1, c2, smoothstep(.32, .74, v)); neb = mix(neb, vec3(.15, .85, 1.), smoothstep(.55, .85, w) * .45);
    col = neb * .5; em += neb * neb * .55 * glow;
    for (int i = 0; i < 2; i++) { vec3 q = p * (22. + 17. * float(i)); vec3 c = floor(q); float h = pmHash(c); float d = length(fract(q) - .5); em += vec3(1., .95, .85) * step(.93, h) * smoothstep(.26, .02, d) * (.6 + .4 * sin(t * 3. + h * 90.)) * 2.4 * glow; }
  } else if (id == 4) { // honeycomb
    vec3 h = pmHex(cyl * 14.); float e = smoothstep(.09, .03, h.x); float r = pmHash(vec3(h.yz, 1.)); col = mix(c1 * (.78 + .4 * r), c2, e); em += c1 * (1. - e) * smoothstep(.55, 1., r) * (.5 + .5 * sin(t * 2. + r * 40.)) * glow; ro = mix(ro * .55, .6, e);
  } else if (id == 5) { // bricks
    vec2 b = cyl * vec2(7., 13.); float row = floor(b.y); b.x += .5 * mod(row, 2.); vec2 f = fract(b); float m = min(min(f.x, 1. - f.x) * 1.9, min(f.y, 1. - f.y)); float r = pmHash(vec3(floor(b), 3.)); float e = 1. - smoothstep(.04, .12, m);
    col = mix(c1 * (.75 + .45 * r), c2, e); col *= .9 + .2 * pmNoise(p * 40.); ro = .85; em += c1 * glow * (1. - e) * step(.8, r);
  } else if (id == 6) { // frost
    float v = pmFbm(p * 7.); float s = pmHash(floor(p * 90.)); float k = smoothstep(.36, .66, v + bn.y * .16); col = mix(c1, c2, k); ro = mix(ro, .75, k); em += c2 * glow * (k * .12 + step(.985, s) * (.6 + .4 * sin(t * 4. + s * 300.)));
    float cr = 1. - smoothstep(0., .035, abs(pmFbm(p * 13. + 3.) - .5)); em += c2 * cr * .3 * glow;
  } else if (id == 7) { // neon grid
    vec2 g = cyl * 11.; vec2 f = abs(fract(g) - .5); float l = smoothstep(.455, .49, max(f.x, f.y)); float h = pmHash(vec3(floor(g), 5.)); float run = smoothstep(.82, 1., fract(vBind.y * 1.4 - t * .45 + h * .06));
    col = mix(c1, c1 * 1.5, h * .4); em += c2 * l * (.9 + run * 2.) * glow; em += c2 * step(.9, h) * (.25 + run) * glow * .8; ro = mix(ro, .3, l);
  } else if (id == 8) { // mirror ball
    vec3 q = normalize(vBind - vec3(uFace.x, uFace.y, uFace.z - .17)); float la = asin(clamp(q.y, -1., 1.)) * 7.; float rw = floor(la); float cnt = max(4., floor(cos((rw + .5) / 7.) * 40. * .55)); float lo = atan(q.x, q.z) / 6.2831853 * cnt; vec2 f = fract(vec2(lo, la)); vec2 c = vec2(floor(lo), rw);
    float e = smoothstep(.0, .09, min(min(f.x, 1. - f.x), min(f.y, 1. - f.y))); vec2 r = pmHash2(c + 3.7); nrm = normalize(nrm + (vec3(r, pmHash(vec3(c, 2.))) - .5) * .5); col = mix(c1 * .15, c1, e); me = 1.; ro = mix(.5, .06, e);
    vec3 hue = .5 + .5 * cos(6.2831853 * (r.x + t * .15 + vec3(0., .33, .67))); em += hue * e * pow(.5 + .5 * sin(t * 2.4 + r.y * 40.), 14.) * 1.6 * glow; col = mix(col, c2, step(.86, r.x) * e * .7);
  } else if (id == 9) { // damask diamonds
    vec2 d = cyl * 11.; vec2 r = vec2(d.x + d.y, d.x - d.y) * .5; vec2 f = abs(fract(r) - .5); float l = smoothstep(.43, .475, max(f.x, f.y)); float dot_ = smoothstep(.13, .09, length(fract(r) - .5)); col = mix(c1, c2, l * .55 + dot_ * .9); em += c2 * dot_ * glow;
  } else if (id == 10) { // stained glass
    vec3 v = pmVoro(cyl * 8.); float e = smoothstep(.03, .075, v.x); float h = pmHash(vec3(v.yz, 2.)); vec3 hue = .5 + .5 * cos(6.2831853 * (h + vec3(0., .33, .67))); vec3 g = mix(mix(c1, c2, step(.5, h)), hue, .45); col = mix(vec3(.02), g, e); ro = mix(.7, .08, e); em += g * e * (.35 + .3 * sin(t * 1.3 + h * 30.)) * glow;
  } else if (id == 11) { // stripes
    float a = atan(vBind.x, vBind.z); float s = smoothstep(.45, .55, abs(fract(a * scale * 1.9) - .5) * 2.); col = mix(c1, c2, s); em += c2 * s * glow;
  } else if (id == 12) { // scales
    vec2 q = cyl * vec2(15., 19.); float row = floor(q.y); q.x += .5 * mod(row, 2.); vec2 f = vec2(fract(q.x) - .5, fract(q.y)); float d = length(vec2(f.x, f.y - 1.)) ; float k = smoothstep(.55, 1.05, d); col = mix(c1, c2, k); em += c1 * glow * (1. - k); nrm = normalize(nrm + vec3(f.x, .4 - f.y, 0.) * .3);
  } else if (id == 13) { // checker
    vec2 f = floor(cyl * 9.); float k = mod(f.x + f.y, 2.); col = mix(c1, c2, k); em += c2 * k * glow;
  } else if (id == 14) { // packed sand
    float s = pmNoise(p * 70.); float l = pmNoise(vec3(1., p.y * 9. + pmNoise(p * 3.) * 1.2, 2.)); col = mix(c1, c2, l * .7) * (.8 + .4 * s); ro = .95;
  } else if (id == 15) { // shadow smoke
    float v = pmFbm(p * 5. + vec3(0., -t * .5, t * .2)); col = mix(c1, c2, smoothstep(.45, .85, v) * .6); em += c2 * smoothstep(.55, .8, v) * glow;
  } else if (id == 16) { // bubbling slime
    vec3 v = pmVoro(cyl * 7. + vec2(0., t * .12)); float b = smoothstep(.12, .4, v.x); col = mix(c1, c2, b); ro = mix(.35, .1, b); em += c2 * b * (.4 + .3 * sin(t * 2. + v.y * 9.)) * glow;
  } else if (id == 17) { // turned wood
    float v = pmNoise(vec3(p.x * 9., p.y * 60., p.z * 9.)); float r = pmFbm(vec3(length(p.xz) * 40., p.y * 3., 1.)); col = mix(c1, c2, r * .7 + v * .3); 
  } else if (id == 18) { // moulded plastic
    ro = .28; col = c1; em += c1 * .03;
  } else if (id == 19) { // gold leaf
    float v = pmFbm(p * 8.); float k = smoothstep(.5, .53, v); col = mix(c1, c2, k); me = mix(me, 1., k); ro = mix(ro, .22, k);
  }
}

float pmEye(vec2 q, int style, float open) {
  // q in eye space, eye half-size about (.34, .5); positive = inside
  float d;
  if (style == 3) { vec2 a = vec2(q.x, q.y + .1); d = .13 - abs(length(a) - .36); d = min(d, a.y + .02); return smoothstep(-.02, .04, d); }
  if (style == 4) { float a = atan(q.y, q.x) + 1.5708; float r = length(q); float s = .27 + .2 * pow(abs(cos(a * 2.5)), 2.); return smoothstep(-.02, .03, s - r); }
  vec2 s = vec2(.215, .33 * open + .015); d = 1. - length((q - vec2(.02, .01)) / s);
  float m = smoothstep(-.05, .1, d);
  if (style == 1) m *= smoothstep(-.02, .04, .15 - q.y - q.x * .62);
  if (style == 5) m = smoothstep(-.03, .05, .13 - length((q - vec2(.02, -.04)) / vec2(1., 1.25)));
  return m;
}
`;

const FRAG_BODY = /* glsl */ `
  int pmSlot = vSlot; vec3 pmDet = vec3(.5, 1., 1.); vec3 pmEmit = vec3(0.); vec3 pmNrm = vec3(0.); vec3 pmBase; float pmRough, pmMetal;
  if (pmSlot == 0) {
    vec3 m = texture2D(uMask, vAtlasUv).rgb; float mt = max(0., 1. - m.r - m.g - m.b); pmDet = texture2D(uDetail, vAtlasUv).rgb;
    pmSlot = 6; float best = mt; if (m.r > best) { best = m.r; pmSlot = 3; } if (m.g > best) { best = m.g; pmSlot = 4; } if (m.b > best) pmSlot = 5;
    pmBase = uSlotA[3].rgb * m.r + uSlotA[4].rgb * m.g + uSlotA[5].rgb * m.b + uSlotA[6].rgb * mt; pmBase /= max(.001, m.r + m.g + m.b + mt);
  } else { pmBase = uSlotA[pmSlot].rgb; if (vAtlas > .5) pmDet = texture2D(uDetail, vAtlasUv).rgb; }
  vec4 pmA = uSlotA[pmSlot], pmB = uSlotB[pmSlot], pmC = uSlotC[pmSlot];
  pmRough = pmA.a; pmMetal = pmB.a;
  { vec3 c = pmBase; int id = int(pmC.y + .5); pmPattern(id, pmC.z, pmC.w, pmBase, pmB.rgb, pmC.x, c, pmRough, pmMetal, pmEmit, pmNrm); pmBase = c; }
  if (vAtlas > .5) { pmBase *= mix(1., pmDet.r * 2., .85); pmRough = clamp(pmRough * mix(.75, 1.25, pmDet.g), .05, 1.); }
  else { // hand-turned parts have no baked occlusion: darken folds and the inside of robes a little
    if (pmSlot == 3 || pmSlot == 4 || pmSlot == 7) { pmBase *= .94 + .06 * sin(vBind.y * 900.) * sin(atan(vBind.x, vBind.z) * 260.); if (!gl_FrontFacing) pmBase *= .55; }
  }
  if (pmSlot == 7) pmBase *= mix(1.08, .82, vCapeT);
  float pmEyeM = 0.;
  if (vSlot == 2 && uFaceOpt.x > .5) {
    vec3 bn = normalize(vBindN); vec2 q; float ok = 1.;
    if (uFaceOpt.x < 1.5) { q = (vBind.xy - uFace.xy) / uFace.w; ok = step(uFace.z - .12, vBind.z) * smoothstep(.05, .25, bn.z); q.x = abs(q.x) - uFaceOpt.w; q.x = -q.x; }
    else { q = vec2(vBind.z - uFace.z, vBind.y - uFace.y) / uFace.w; ok = smoothstep(.1, .35, abs(bn.x)); }
    float open = clamp(1. - uFaceOpt.y, .04, 1.);
    if (abs(q.x) < 1.4 && abs(q.y) < 1.2) {
      if (uFaceOpt.z > 1.5 && uFaceOpt.z < 2.5) { vec2 v = uFaceOpt.x < 1.5 ? (vBind.xy - uFace.xy) / uFace.w : q; float d = max(abs(v.x) - 1.05, abs(v.y) - .2 * open); pmEyeM = smoothstep(.04, -.03, d) * ok; float k = smoothstep(.06, -.02, max(abs(v.x) - 1.25, abs(v.y) - .42)) * ok; pmBase = mix(pmBase, vec3(.012, .01, .02), k); pmEmit *= 1. - k; pmRough = mix(pmRough, .08, k); pmMetal *= 1. - k; }
      else { pmEyeM = pmEye(q, int(uFaceOpt.z + .5), open) * ok; if (uFaceOpt.z > 2.5 && uFaceOpt.z < 4.5) { float k = smoothstep(-.03, .05, 1. - length(q / vec2(.50, .56))) * ok; pmBase = mix(pmBase, vec3(.012, .01, .02), k); pmEmit *= 1. - k; pmRough = mix(pmRough, .08, k); pmMetal *= 1. - k; } }
    }
    float ring = 0.; if (abs(q.x) < 1. && abs(q.y) < 1.2 && (uFaceOpt.z < 1.5 || uFaceOpt.z > 4.5)) ring = smoothstep(-.03, .05, 1. - length(q / vec2(.40, .56 * max(open, .12)))) * ok; if (uFaceOpt.z > 4.5) ring = smoothstep(-.03, .05, 1. - length(q / vec2(.40, .56))) * ok;
    if (uFaceOpt.z > .5 && uFaceOpt.z < 1.5) ring *= smoothstep(-.02, .04, .29 - q.y - q.x * .62);
    pmBase = mix(pmBase, vec3(.012, .01, .02), ring); pmEmit *= 1. - ring; pmRough = mix(pmRough, .08, ring); pmMetal *= 1. - ring;
    pmBase = mix(pmBase, uEyeColor, pmEyeM); pmEmit = mix(pmEmit, uEyeColor * 1.35, pmEyeM); pmRough = mix(pmRough, .25, pmEyeM); pmMetal *= 1. - pmEyeM;
  }
  pmBase = mix(pmBase, uStatus.rgb, uStatus.a * .65); pmEmit += uStatus.rgb * uStatus.a * .18;
  if (uDissolve.a > 0.) {
    float n = pmNoise(vBind * 13.) * .65 + pmNoise(vBind * 34.) * .35; float k = n * .86 + .07 + (1. - clamp(vBind.y / 1.9, 0., 1.)) * .12 - uDissolve.a * 1.15;
    if (k < 0.) discard; pmEmit += uDissolve.rgb * smoothstep(.09, 0., k) * 4.;
  }
  diffuseColor.rgb = pmBase;
`;

export class PieceMaterial extends THREE.MeshStandardMaterial {
  readonly u = {
    uMask: { value: null as THREE.Texture | null },
    uDetail: { value: null as THREE.Texture | null },
    uSlotA: { value: Array.from({ length: N }, () => new THREE.Vector4(1, 1, 1, 0.8)) },
    uSlotB: { value: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uSlotC: { value: Array.from({ length: N }, () => new THREE.Vector4(0, 0, 1, 1)) },
    uEyeColor: { value: new THREE.Color('#ffffff') },
    uFace: { value: new THREE.Vector4(0, 1.8, 0.2, 0.1) },
    uFaceOpt: { value: new THREE.Vector4(0, 0, 0, 0.55) },
    uFlash: { value: new THREE.Vector4(1, 1, 1, 0) },
    uDissolve: { value: new THREE.Vector4(0.3, 0.7, 1, 0) },
    uRim: { value: new THREE.Vector4(1, 1, 1, 0.35) },
    uStatus: { value: new THREE.Vector4(0, 0, 0, 0) },
    uCape: { value: new THREE.Vector3() },
    uTime: { value: 0 },
    uInflate: { value: 0 },
    uGhost: { value: 0 },
  };

  constructor(
    tex?: PieceTextures,
    private skinned = true,
  ) {
    super({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
    if (tex) {
      this.u.uMask.value = tex.mask;
      this.u.uDetail.value = tex.detail;
      this.normalMap = tex.normal;
    }
  }

  applyLook(look: PieceLook) {
    for (const [name, i] of Object.entries(SLOT_INDEX) as [SlotName, number][]) this.setSlot(i, look.slots[name]);
    this.u.uEyeColor.value.set(look.eye);
    this.u.uFaceOpt.value.z = EYES[look.eyeStyle ?? 'round'];
    const rim = new THREE.Color(look.rim ?? '#cfe6ff');
    this.u.uRim.value.set(rim.r, rim.g, rim.b, look.rim ? 0.75 : 0.3);
  }

  setSlot(i: number, s: SlotStyle) {
    const a = new THREE.Color(s.color),
      b = new THREE.Color(s.color2 ?? s.color);
    this.u.uSlotA.value[i].set(a.r, a.g, a.b, s.rough ?? 0.8);
    this.u.uSlotB.value[i].set(b.r, b.g, b.b, s.metal ?? 0);
    this.u.uSlotC.value[i].set(s.glow ?? 0, PATTERNS[s.pattern ?? 'none'], s.scale ?? 1, s.speed ?? 1);
  }

  setFace(f: FaceInfo) {
    this.u.uFace.value.set(f.center[0], f.center[1], f.center[2], f.size);
    this.u.uFaceOpt.value.x = f.mode === 'front' ? 1 : f.mode === 'sides' ? 2 : 0;
    this.u.uFaceOpt.value.w = f.spread ?? 0.52;
  }

  override onBeforeCompile = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    withFog(shader);
    Object.assign(shader.uniforms, this.u);
    const C = THREE.ShaderChunk;
    shader.vertexShader =
      VERT_HEAD +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec3 transformed = position; vSlot = int(_data.x + .5); vCapeT = _data.y / 255.; vAtlas = _data.z / 255.; vBind = position; vBindN = normal; vAtlasUv = uv;
        float pmCw = vCapeT * vCapeT;
        transformed += pmCw * uCape + pmCw * vec3(sin(uTime * 2.1 + position.x * 5.) * .02, 0., sin(uTime * 2.7 + position.y * 4. + position.x * 7.) * .035);
        transformed += normal * uInflate;`,
      );
    shader.fragmentShader =
      FRAG_HEAD +
      shader.fragmentShader
        .replace('#include <color_fragment>', FRAG_BODY)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(pmRough, .04, 1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pmMetal;')
        .replace(
          '#include <normal_fragment_maps>',
          C.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * vAtlas;') +
            `
        if (dot(pmNrm, pmNrm) > 0.) normal = normalize(normal + pmNrm * .35);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `
        totalEmissiveRadiance += pmEmit;
        { float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 3.2); totalEmissiveRadiance += uRim.rgb * uRim.a * f * (.35 + .65 * clamp(normal.y * .5 + .6, 0., 1.)); }
        totalEmissiveRadiance = mix(totalEmissiveRadiance, uFlash.rgb, uFlash.a); diffuseColor.rgb *= 1. - uFlash.a * .7;`,
        )
        .replace(
          '#include <aomap_fragment>',
          `
        reflectedLight.indirectDiffuse *= pmDet.b; reflectedLight.indirectSpecular *= pmDet.b;`,
        )
        .replace(
          '#include <opaque_fragment>',
          C.opaque_fragment +
            `
        if (uGhost > 0.) { float f = pow(1. - clamp(abs(dot(normalize(vViewPosition), normal)), 0., 1.), 1.6); gl_FragColor = vec4(mix(gl_FragColor.rgb, uRim.rgb * (.25 + f * 2.2), uGhost), mix(1., .18 + f * .8, uGhost)); }`,
        );
  };

  override customProgramCacheKey = () => `piece-${this.skinned ? 1 : 0}`;
}

/** Shadow pass version: same cape sway and dissolve so shadows match. */
export function pieceDepthMaterial(src: PieceMaterial): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCape = src.u.uCape;
    s.uniforms.uTime = src.u.uTime;
    s.vertexShader =
      'attribute vec4 _data;\nuniform vec3 uCape;\nuniform float uTime;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        'vec3 transformed = position; float pmC = _data.y / 255.; transformed += pmC * pmC * uCape;',
      );
  };
  m.customProgramCacheKey = () => 'piece-depth';
  return m;
}
