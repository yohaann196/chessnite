import * as THREE from 'three';
import type { Kind } from './blocks';

/**
 * Packs pictures on the graphics card once they have arrived: a quarter of the memory, and a quarter to read for every
 * pixel that is drawn. A shader writes blocks of 4 × 4 pixels, BC7 (mode 6) for computers or ASTC for phones and tablets.
 * Drivers have been known to promise more than they do, so every packed picture is compared with the one it was made from
 * before it takes its place. After the first mistake, or on a card that knows neither format, pictures stay as they are.
 */

const VERT = /* glsl */ `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

const FRAG = /* glsl */ `
precision highp float; precision highp int;
#ifdef STACK
precision highp sampler2DArray;
uniform sampler2DArray src;
uniform int layer;
#define TEXEL(p) texelFetch(src, ivec3(p, layer), level)
#define SIZE textureSize(src, level).xy
#else
precision highp sampler2D;
uniform sampler2D src;
#define TEXEL(p) texelFetch(src, p, level)
#define SIZE textureSize(src, level)
#endif
uniform int level;
uniform bool curve;
out uvec4 block;
vec4 px[16];
vec4 code(vec4 c) {
  if (curve) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c.rgb));
  return clamp(c, 0., 1.) * 255.;
}
// the nearest colour the format can write down
vec4 snap(vec4 e, out uint p) {
#ifdef ASTC
  p = 0u;
  return floor(clamp(e, 0., 255.) + .5);
#else
  // seven bits a channel and one more that all four share
  vec4 a = 2. * clamp(floor(e * .5 + .5), 0., 127.), b = 2. * clamp(floor(e * .5), 0., 127.) + 1., da = a - e, db = b - e;
  vec4 k = vec4(1., 1., 1., .02);
  p = dot(da * da, k) <= dot(db * db, k) ? 0u : 1u;
  return p == 0u ? a : b;
#endif
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy) * 4, last = SIZE - 1;
  vec4 mid = vec4(0.);
  float least = 255.;
  for (int i = 0; i < 16; i++) { px[i] = code(TEXEL(min(at + ivec2(i & 3, i >> 2), last))); mid += px[i]; least = min(least, px[i].a); }
  mid /= 16.;
#ifdef ASTC
  // a fourth channel takes the room of finer steps
  bool four = least < 254.5;
  float STEPS = four ? 3. : 7.;
#else
  const float STEPS = 15.;
#endif
  mat4 C = mat4(0.);
  for (int i = 0; i < 16; i++) { vec4 d = px[i] - mid; C += outerProduct(d, d); }
  // the line along which the block's colours lie
  vec4 v = vec4(C[0][0], C[1][1], C[2][2], C[3][3]), ax;
  ax = v.x >= max(v.y, max(v.z, v.w)) ? C[0] : v.y >= max(v.z, v.w) ? C[1] : v.z >= v.w ? C[2] : C[3];
  for (int i = 0; i < 5; i++) { ax /= max(1e-6, max(max(abs(ax.x), abs(ax.y)), max(abs(ax.z), abs(ax.w)))); ax = C * ax; }
  ax /= max(1e-6, length(ax));
  float t0 = 1e9, t1 = -1e9;
  for (int i = 0; i < 16; i++) { float t = dot(px[i] - mid, ax); t0 = min(t0, t); t1 = max(t1, t); }
  uint pa, pb;
  vec4 a = snap(mid + ax * t0, pa), b = snap(mid + ax * t1, pb);
  // which step between the ends each pixel takes, then the ends that suit those steps best
  for (int n = 0; n < 2; n++) {
    vec4 d = b - a, xa = vec4(0.), xb = vec4(0.);
    float l = dot(d, d), s = l > 0. ? STEPS / l : 0., aa = 0., ab = 0., bb = 0.;
    for (int i = 0; i < 16; i++) {
      float w = floor(clamp(dot(px[i] - a, d) * s, 0., STEPS) + .5) / STEPS, u = 1. - w;
      aa += u * u; ab += u * w; bb += w * w; xa += px[i] * u; xb += px[i] * w;
    }
    float det = aa * bb - ab * ab;
    if (det > 1e-3) { a = snap((xa * bb - xb * ab) / det, pa); b = snap((xb * aa - xa * ab) / det, pb); }
  }
  vec4 d = b - a;
  float l = dot(d, d), s = l > 0. ? STEPS / l : 0.;
  uint ix[16];
  for (int i = 0; i < 16; i++) ix[i] = uint(clamp(dot(px[i] - a, d) * s, 0., STEPS) + .5);
#ifdef ASTC
  // the darker end comes first, anything else has another meaning
  if (dot(b.rgb, vec3(1.)) < dot(a.rgb, vec3(1.))) { vec4 t = a; a = b; b = t; for (int i = 0; i < 16; i++) ix[i] = uint(STEPS) - ix[i]; }
  uvec4 p = uvec4(a), q = uvec4(b);
  // a grid of 4 × 4 weights of three (two) bits, one partition, two colours of 3 (4) × 8 bits; the weights run backwards from the end
  block = uvec4((four ? 66u | 12u << 13 : 83u | 8u << 13) | p.r << 17 | q.r << 25, q.r >> 7 | p.g << 1 | q.g << 9 | p.b << 17 | q.b << 25, q.b >> 7, 0u);
  if (four) block.z |= p.a << 1 | q.a << 9;
  for (int i = 0; i < 16; i++) {
    uint x = ix[i], r = (x & 1u) << 2 | (x & 2u) | x >> 2;
    if (four) { block.w |= ((x & 1u) << 1 | x >> 1) << (30 - 2 * i); continue; }
    int at = 125 - 3 * i;
    if (at >= 96) block.w |= r << (at - 96);
    else { block.z |= r << (at - 64); if (at == 95) block.w |= r >> 1; }
  }
#else
  // the first step is written with one bit less, so it has to lie in the lower half
  if (ix[0] > 7u) { vec4 t = a; a = b; b = t; uint u = pa; pa = pb; pb = u; for (int i = 0; i < 16; i++) ix[i] = 15u - ix[i]; }
  uvec4 p = uvec4(a) >> 1, q = uvec4(b) >> 1;
  block = uvec4(64u | p.r << 7 | q.r << 14 | p.g << 21 | q.g << 28, q.g >> 4 | p.b << 3 | q.b << 10 | p.a << 17 | q.a << 24 | pa << 31, pb | ix[0] << 1, 0u);
  for (int i = 1; i < 8; i++) block.z |= ix[i] << (4 * i);
  for (int i = 8; i < 16; i++) block.w |= ix[i] << (4 * i - 32);
#endif
}`;

/**
 * Draws one row of a packed picture, up to 64 pixels, to be compared with the original, or a number that signs the answer.
 * One row at a time: not every driver keeps rows of different sizes apart when they lie next to each other.
 */
const WIDE = 64,
  ROWS = 64;
const SHOW = /* glsl */ `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray;
/** where the row starts, its size (0 is the full one), its layer */
uniform ivec4 row;
#ifdef STACK
uniform sampler2DArray src;
#define TEXEL(p) texelFetch(src, ivec3(p, row.w), row.z)
#else
uniform sampler2D src;
#define TEXEL(p) texelFetch(src, p, row.z)
#endif
uniform bool curve;
uniform float sign;
out vec4 c;
void main() {
  if (sign > 0.) { c = vec4(sign); return; }
  c = TEXEL(row.xy + ivec2(gl_FragCoord.x, 0));
  if (curve) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(vec3(.0031308), c.rgb));
}`;

interface Tool {
  program: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Pictures whose sides divide by four can be packed. */
const fits = (w: number, h: number) => w % 4 === 0 && h % 4 === 0;
const sizes = (w: number, h = w) => Math.floor(Math.log2(Math.max(w, h))) + 1;

/** Rows spread over the picture, over all layers and over all sizes in which it can still be told from another. */
function spread(w: number, h: number, layers: number) {
  const n = Math.max(16, layers),
    levels = Math.max(1, sizes(Math.min(w, h)) - 4),
    rows = new Int32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const l = i % levels,
      x = Math.max(0, (w >> l) - WIDE) * ((i * 0.7549 + 0.5) % 1),
      y = (h >> l) * ((i * 0.618 + 0.5) % 1);
    rows.set([Math.floor(x), Math.floor(y), l, i % layers], i * 4);
  }
  return rows;
}

/**
 * Whether the rows of the original (first in `d`) and those of the packed picture (after them) belong to the same picture: signed
 * with the right number, and no further apart than packing explains, which is little against the contrast of the picture itself.
 * Measured with every picture of the game: right ones reach .84 of the limit at most, the most similar strangers start at 1.09.
 */
export function alike(d: Uint8Array, count: number, sign: number) {
  const step = WIDE * 4,
    packed = count * step;
  for (let i = packed * 2; i < packed * 2 + step; i++) if (d[i] !== sign) return false;
  let left = 0;
  for (let r = 0; r < count; r++) {
    const mid = [0, 0, 0, 0];
    for (let i = 0; i < step; i++) mid[i & 3] += d[r * step + i] / WIDE;
    let own = 0,
      off = 0;
    for (let i = r * step; i < (r + 1) * step; i += 4) {
      let a = 0,
        b = 0;
      for (let k = 0; k < 4; k++) {
        a = Math.max(a, Math.abs(d[i + k] - mid[k]));
        b = Math.max(b, Math.abs(d[i + k] - d[packed + i + k]));
      }
      own += a;
      off += b;
    }
    const limit = own * 0.17 + 1.7 * WIDE;
    if (off > limit * 5) return false;
    left += limit - off;
  }
  return left >= 0;
}

export class Squeezer {
  private tools!: Record<'flat' | 'stack', Tool>;
  private shows!: Record<'flat' | 'stack', Tool>;
  private fbo!: WebGLFramebuffer;
  private blocks!: WebGLTexture;
  private small!: WebGLTexture;
  private pixels!: WebGLBuffer;
  private vao!: WebGLVertexArrayObject;
  private asked = 0;
  /** no mistake so far */
  sound = true;
  private constructor(
    private r: THREE.WebGLRenderer,
    private gl: WebGL2RenderingContext,
    readonly kind: Kind,
    private formats: [plain: number, srgb: number],
  ) {}
  /** Null if this graphics card cannot do it. */
  static async make(r: THREE.WebGLRenderer): Promise<Squeezer | null> {
    const gl = r.getContext() as WebGL2RenderingContext,
      bc = gl.getExtension('EXT_texture_compression_bptc'),
      as = gl.getExtension('WEBGL_compressed_texture_astc');
    const kinds: [Kind, [number, number]][] = [];
    if (bc) kinds.push(['bc7', [bc.COMPRESSED_RGBA_BPTC_UNORM_EXT, bc.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT]]);
    if (as) kinds.push(['astc', [as.COMPRESSED_RGBA_ASTC_4x4_KHR, as.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR]]);
    for (const [kind, formats] of kinds)
      try {
        const s = new Squeezer(r, gl, kind, formats);
        await s.init();
        if (await s.proves()) return s;
      } catch (e) {
        console.warn(`${kind}: ${e}`);
      }
    return null;
  }
  private async init() {
    const { gl } = this,
      head = '#version 300 es\n',
      stacked = '#define STACK\n',
      pack = head + (this.kind === 'astc' ? '#define ASTC\n' : ''),
      ins = ['level', 'curve', 'layer'],
      asks = ['row', 'curve', 'sign'],
      [flat, stack, one, many] = await Promise.all([
        this.tool(pack + FRAG, ins),
        this.tool(pack + stacked + FRAG, ins),
        this.tool(head + SHOW, asks),
        this.tool(head + stacked + SHOW, asks),
      ]);
    this.tools = { flat, stack };
    this.shows = { flat: one, stack: many };
    this.fbo = gl.createFramebuffer()!;
    this.vao = gl.createVertexArray()!;
    this.pixels = gl.createBuffer()!;
    [this.blocks, this.small] = [512, WIDE].map((s, i) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, i ? gl.RGBA8 : gl.RGBA32UI, s, i ? ROWS + 1 : s);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return t;
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 512 * 512 * 16, gl.STREAM_COPY);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.r.resetState();
  }
  private async tool(frag: string, names: string[]): Promise<Tool> {
    const { gl } = this,
      program = gl.createProgram()!,
      parts = [gl.createShader(gl.VERTEX_SHADER)!, gl.createShader(gl.FRAGMENT_SHADER)!];
    [VERT, frag].forEach((text, i) => {
      gl.shaderSource(parts[i], text);
      gl.compileShader(parts[i]);
      gl.attachShader(program, parts[i]);
    });
    gl.linkProgram(program);
    // the driver works on it in the background, and nobody has to stand still for it
    const ext = gl.getExtension('KHR_parallel_shader_compile');
    while (ext && !gl.isContextLost() && !gl.getProgramParameter(program, ext.COMPLETION_STATUS_KHR)) await pause(10);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getShaderInfoLog(parts[1]) || gl.getProgramInfoLog(program) || 'no shader');
    for (const s of parts) gl.deleteShader(s);
    return { program, at: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) };
  }

  /** Draw the blocks of one level of the bound picture and copy them into the target that `into` binds and fills. */
  private write(t: Tool, level: number, w: number, h: number, into: (bytes: number) => void) {
    const { gl } = this,
      bw = Math.ceil(w / 4),
      bh = Math.ceil(h / 4);
    gl.uniform1i(t.at.level, level);
    gl.viewport(0, 0, bw, bh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels);
    gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.pixels);
    into(bw * bh * 16);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  }
  private into(t: WebGLTexture) {
    const { gl } = this;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  }
  private begin(t: Tool, target: number, from: WebGLTexture, srgb: boolean) {
    const { gl } = this;
    this.r.resetState();
    gl.useProgram(t.program);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    this.into(this.blocks);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(target, from);
    gl.uniform1i(t.at.curve, srgb ? 1 : 0);
  }
  private end() {
    const { gl } = this;
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.r.resetState();
  }
  /**
   * Between `begin` and `end`: does the packed picture look like the original? The original is read straight from memory, not
   * looked at as a texture: a driver has been seen to go on showing an old one. The answer comes later, nobody waits for the card.
   */
  private async right(from: WebGLTexture, to: WebGLTexture, srgb: boolean, w: number, h: number, layers = 0) {
    const { gl } = this,
      { program, at } = this.shows[layers ? 'stack' : 'flat'],
      sign = (this.asked = (this.asked % 255) + 1),
      rows = spread(w, h, layers || 1),
      count = rows.length / 4,
      step = WIDE * 4,
      answer = gl.createBuffer()!,
      d = new Uint8Array((count * 2 + 1) * step);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, answer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, d.length, gl.STREAM_READ);
    for (let r = 0; r < count; r++) {
      const [x, y, l, layer] = rows.subarray(r * 4);
      if (layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, from, l, layer);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, from, l);
      gl.readPixels(x, y, Math.min(WIDE, w >> l), 1, gl.RGBA, gl.UNSIGNED_BYTE, r * step);
    }
    gl.useProgram(program);
    this.into(this.small);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.bindTexture(layers ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, to);
    gl.uniform1i(at.curve, srgb ? 1 : 0);
    for (let r = 0; r <= count; r++) {
      const last = r === count,
        [x, y, l, layer] = rows.subarray(last ? 0 : r * 4);
      gl.viewport(0, r, last ? WIDE : Math.min(WIDE, w >> l), 1);
      gl.uniform4i(at.row, x, y, l, layer);
      gl.uniform1f(at.sign, last ? sign / 255 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.readPixels(0, 0, WIDE, count + 1, gl.RGBA, gl.UNSIGNED_BYTE, count * step);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (sync && !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await pause(4);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, answer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(answer);
    gl.deleteSync(sync);
    const ok = alike(d, count, sign);
    if (!ok && this.sound) {
      this.sound = false;
      if (!gl.isContextLost()) console.warn(`${this.kind} came out wrong, pictures stay as they are from now on`);
    }
    return ok;
  }
  /** The packed picture takes the place of the original if it is right. */
  private replace(t: THREE.Texture, from: WebGLTexture, to: WebGLTexture, ok: boolean) {
    const p = this.handle(t);
    // meanwhile nobody may want it any more
    ok &&= p.__webglTexture === from;
    if (ok) p.__webglTexture = to;
    this.gl.deleteTexture(ok ? from : to);
    return ok;
  }
  /** The same way to look at it as before. */
  private like(target: number, from: WebGLTexture, to: WebGLTexture) {
    const { gl } = this,
      any = gl.getExtension('EXT_texture_filter_anisotropic'),
      keys = [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER];
    gl.bindTexture(target, from);
    const values = keys.map((k) => gl.getTexParameter(target, k)),
      sharp = any ? gl.getTexParameter(target, any.TEXTURE_MAX_ANISOTROPY_EXT) : 1;
    gl.bindTexture(target, to);
    keys.forEach((k, i) => gl.texParameteri(target, k, values[i]));
    if (any) gl.texParameterf(target, any.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
  }
  /** What three.js draws with when it is asked for this picture. */
  private handle(t: THREE.Texture) {
    return this.r.properties.get(t) as { __webglTexture?: WebGLTexture };
  }

  /** Hand a picture to the graphics card, right away, and pack it there. True once it is packed. */
  async pack(t: THREE.Texture): Promise<boolean> {
    const { gl } = this,
      { width: w, height: h } = t.image as ImageBitmap;
    this.r.initTexture(t);
    const from = this.handle(t).__webglTexture;
    if (!from || !this.sound || !fits(w, h) || Math.max(w, h) > 2048) return false;
    const { flat } = this.tools,
      srgb = t.colorSpace === THREE.SRGBColorSpace,
      format = this.formats[srgb ? 1 : 0],
      levels = sizes(w, h),
      to = gl.createTexture()!;
    this.begin(flat, gl.TEXTURE_2D, from, srgb);
    this.like(gl.TEXTURE_2D, from, to);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    for (let l = 0; l < levels; l++) {
      const lw = Math.max(1, w >> l),
        lh = Math.max(1, h >> l);
      gl.bindTexture(gl.TEXTURE_2D, from);
      this.write(flat, l, lw, lh, (bytes) => {
        gl.bindTexture(gl.TEXTURE_2D, to);
        gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, lw, lh, format, bytes, 0);
      });
    }
    const ok = this.right(from, to, srgb, w, h);
    this.end();
    return this.replace(t, from, to, await ok);
  }
  /** The same for a stack of square pictures that is on the card already. */
  async packStack(t: THREE.DataArrayTexture): Promise<boolean> {
    const { gl } = this,
      { width: s, depth: n } = t.image,
      from = this.handle(t).__webglTexture;
    if (!from || !this.sound || !fits(s, s)) return false;
    const { stack } = this.tools,
      srgb = t.colorSpace === THREE.SRGBColorSpace,
      to = this.room(s, n, srgb, from);
    this.begin(stack, gl.TEXTURE_2D_ARRAY, from, srgb);
    for (let layer = 0; layer < n; layer++) {
      gl.uniform1i(stack.at.layer, layer);
      this.levels(stack, from, to, s, layer, srgb);
    }
    const ok = this.right(from, to, srgb, s, s, n);
    this.end();
    return this.replace(t, from, to, await ok);
  }
  /** An empty packed stack that is looked at like `like`. */
  private room(s: number, n: number, srgb: boolean, like: WebGLTexture) {
    const { gl } = this,
      to = gl.createTexture()!;
    this.like(gl.TEXTURE_2D_ARRAY, like, to);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, sizes(s), this.formats[srgb ? 1 : 0], s, s, n);
    return to;
  }
  private levels(t: Tool, from: WebGLTexture, to: WebGLTexture, s: number, layer: number, srgb: boolean) {
    const { gl } = this,
      format = this.formats[srgb ? 1 : 0];
    for (let l = 0; s >> l; l++) {
      const w = s >> l;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, from);
      this.write(t, l, w, w, (bytes) => {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, to);
        gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, layer, w, w, 1, format, bytes, 0);
      });
    }
  }
  /**
   * A sharper stack to take the place of `old`, from pictures that have been packed elsewhere. When all are there, `swap`
   * puts the new stack where the old one was.
   */
  sharper(old: THREE.DataArrayTexture, s: number) {
    const { gl } = this,
      { state } = this.r,
      p = this.handle(old),
      srgb = old.colorSpace === THREE.SRGBColorSpace,
      format = this.formats[srgb ? 1 : 0],
      to = this.room(s, old.image.depth, srgb, p.__webglTexture!),
      put = (l: number, y: number, layer: number, w: number, h: number, blocks: Uint8Array) =>
        gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, y, layer, w, h, 1, format, blocks);
    // The first piece of a size has the browser wipe all of it, which takes a while, so get that over with.
    for (let l = 0; s >> l; l++) put(l, 0, 0, Math.min(4, s >> l), Math.min(4, s >> l), new Uint8Array(16));
    this.r.resetState();
    return {
      /** Hands over one picture with all its smaller sizes, a quarter of a megabyte at a time. */
      *put(layer: number, blocks: Uint8Array) {
        let at = 0,
          sent = 0;
        for (let l = 0; s >> l; l++) {
          const w = s >> l,
            line = Math.ceil(w / 4) * 16;
          for (let y = 0; y < w; y += 256) {
            const h = Math.min(256, w - y),
              n = Math.ceil(h / 4) * line;
            if (sent + n > 1 << 18) {
              sent = 0;
              yield;
            }
            state.bindTexture(gl.TEXTURE_2D_ARRAY, to);
            put(l, y, layer, w, h, blocks.subarray(at, at + n));
            state.unbindTexture();
            at += n;
            sent += n;
          }
        }
      },
      swap: () => {
        const any = gl.getExtension('EXT_texture_filter_anisotropic');
        // that may have been changed meanwhile
        state.bindTexture(gl.TEXTURE_2D_ARRAY, to);
        if (any)
          gl.texParameterf(
            gl.TEXTURE_2D_ARRAY,
            any.TEXTURE_MAX_ANISOTROPY_EXT,
            Math.min(old.anisotropy, this.r.capabilities.getMaxAnisotropy()),
          );
        state.unbindTexture();
        gl.deleteTexture(p.__webglTexture!);
        p.__webglTexture = to;
      },
      drop: () => gl.deleteTexture(to),
    };
  }

  /** Try it on a test picture. */
  private async proves() {
    const { gl } = this,
      n = 64,
      data = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const x = i % n,
        y = (i - x) / n;
      data.set([x * 4, 255 - y * 4, 128 + 90 * Math.sin((x + y) * 0.2), 255], i * 4);
    }
    const t = new THREE.DataTexture(data, n, n);
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.needsUpdate = true;
    while (gl.getError());
    const ok = (await this.pack(t)) && !gl.getError();
    t.dispose();
    return ok;
  }
}
