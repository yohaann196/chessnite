import * as THREE from 'three';

/**
 * Packs pictures on the graphics card once they have arrived: a quarter of the memory, and a quarter to read for every
 * pixel that is drawn. A shader writes blocks of 4 × 4 pixels, BC7 (mode 6) for computers or ASTC for phones and tablets.
 * A card that knows neither, or gets the test picture wrong, keeps its pictures as they are.
 */
type Kind = 'bc7' | 'astc';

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

const LOOK = /* glsl */ `#version 300 es
precision highp float; uniform sampler2D src; out vec4 c;
void main() { c = texelFetch(src, ivec2(gl_FragCoord.xy), 0); }`;

interface Tool {
  program: WebGLProgram;
  level: WebGLUniformLocation | null;
  curve: WebGLUniformLocation | null;
  layer: WebGLUniformLocation | null;
}
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Pictures whose sides divide by four can be packed. */
const fits = (w: number, h: number) => w % 4 === 0 && h % 4 === 0;

export class Squeezer {
  private flat!: Tool;
  private stack!: Tool;
  private fbo!: WebGLFramebuffer;
  private blocks!: WebGLTexture;
  private pixels!: WebGLBuffer;
  private vao!: WebGLVertexArrayObject;
  private scratch: WebGLTexture | null = null;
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
        if (s.proves()) return s;
        console.warn(`pictures stay as they are: ${kind} came out wrong`);
      } catch (e) {
        console.warn(`pictures stay as they are: ${e}`);
      }
    return null;
  }
  private async init() {
    const { gl } = this,
      head = `#version 300 es\n${this.kind === 'astc' ? '#define ASTC\n' : ''}`;
    [this.flat, this.stack] = await Promise.all([this.tool(head + FRAG), this.tool(`${head}#define STACK\n${FRAG}`)]);
    this.fbo = gl.createFramebuffer()!;
    this.vao = gl.createVertexArray()!;
    this.pixels = gl.createBuffer()!;
    this.blocks = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.blocks);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, 512, 512);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, 512 * 512 * 16, gl.STREAM_COPY);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    this.r.resetState();
  }
  private async tool(frag: string): Promise<Tool> {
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
    const at = (n: string) => gl.getUniformLocation(program, n);
    return { program, level: at('level'), curve: at('curve'), layer: at('layer') };
  }

  /** Draw the blocks of one level of the bound picture and copy them into the target that `into` binds and fills. */
  private write(t: Tool, level: number, w: number, h: number, into: (bytes: number) => void) {
    const { gl } = this,
      bw = Math.ceil(w / 4),
      bh = Math.ceil(h / 4);
    gl.uniform1i(t.level, level);
    gl.viewport(0, 0, bw, bh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.pixels);
    gl.readPixels(0, 0, bw, bh, gl.RGBA_INTEGER, gl.UNSIGNED_INT, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, this.pixels);
    into(bw * bh * 16);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  }
  private begin(t: Tool, target: number, from: WebGLTexture, srgb: boolean) {
    const { gl } = this;
    this.r.resetState();
    gl.useProgram(t.program);
    gl.bindVertexArray(this.vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blocks, 0);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(target, from);
    gl.uniform1i(t.curve, srgb ? 1 : 0);
  }
  private end() {
    const { gl } = this;
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.r.resetState();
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

  /** Hand a picture to the graphics card and pack it there. True if it is packed now. */
  pack(t: THREE.Texture): boolean {
    const { gl } = this,
      { width: w, height: h } = t.image as ImageBitmap;
    this.r.initTexture(t);
    const p = this.handle(t),
      from = p.__webglTexture;
    if (!from || !fits(w, h) || Math.max(w, h) > 2048) return false;
    const srgb = t.colorSpace === THREE.SRGBColorSpace,
      format = this.formats[srgb ? 1 : 0],
      levels = Math.floor(Math.log2(Math.max(w, h))) + 1,
      to = gl.createTexture()!;
    this.begin(this.flat, gl.TEXTURE_2D, from, srgb);
    this.like(gl.TEXTURE_2D, from, to);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    for (let l = 0; l < levels; l++) {
      const lw = Math.max(1, w >> l),
        lh = Math.max(1, h >> l);
      gl.bindTexture(gl.TEXTURE_2D, from);
      this.write(this.flat, l, lw, lh, (bytes) => {
        gl.bindTexture(gl.TEXTURE_2D, to);
        gl.compressedTexSubImage2D(gl.TEXTURE_2D, l, 0, 0, lw, lh, format, bytes, 0);
      });
    }
    this.end();
    gl.deleteTexture(from);
    p.__webglTexture = to;
    return true;
  }
  /** The same for a stack of square pictures that is on the card already. */
  packStack(t: THREE.DataArrayTexture): boolean {
    const { gl } = this,
      { width: s, depth: n } = t.image,
      p = this.handle(t),
      from = p.__webglTexture;
    if (!from || !fits(s, s)) return false;
    const srgb = t.colorSpace === THREE.SRGBColorSpace,
      to = this.room(s, n, srgb, from);
    this.begin(this.stack, gl.TEXTURE_2D_ARRAY, from, srgb);
    for (let layer = 0; layer < n; layer++) {
      gl.uniform1i(this.stack.layer, layer);
      this.levels(this.stack, gl.TEXTURE_2D_ARRAY, from, to, s, layer, srgb);
    }
    this.end();
    gl.deleteTexture(from);
    p.__webglTexture = to;
    return true;
  }
  /** An empty packed stack that is looked at like `like`. */
  private room(s: number, n: number, srgb: boolean, like: WebGLTexture) {
    const { gl } = this,
      to = gl.createTexture()!;
    this.like(gl.TEXTURE_2D_ARRAY, like, to);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(s) + 1, this.formats[srgb ? 1 : 0], s, s, n);
    return to;
  }
  private levels(t: Tool, target: number, from: WebGLTexture, to: WebGLTexture, s: number, layer: number, srgb: boolean) {
    const { gl } = this,
      format = this.formats[srgb ? 1 : 0];
    for (let l = 0; s >> l; l++) {
      const w = s >> l;
      gl.bindTexture(target, from);
      this.write(t, l, w, w, (bytes) => {
        gl.bindTexture(gl.TEXTURE_2D_ARRAY, to);
        gl.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, l, 0, 0, layer, w, w, 1, format, bytes, 0);
      });
    }
  }
  /**
   * A sharper stack to take the place of `old`, filled one picture at a time. The caller hands in the pictures; when all are
   * there, `swap` puts the new stack where the old one was.
   */
  sharper(old: THREE.DataArrayTexture, s: number) {
    const { gl } = this,
      p = this.handle(old),
      srgb = old.colorSpace === THREE.SRGBColorSpace,
      to = this.room(s, old.image.depth, srgb, p.__webglTexture!);
    this.r.resetState();
    return {
      put: (layer: number, b: ImageBitmap) => {
        this.r.resetState();
        const from = (this.scratch = gl.createTexture()!);
        gl.bindTexture(gl.TEXTURE_2D, from);
        gl.texStorage2D(gl.TEXTURE_2D, Math.log2(s) + 1, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, s, s);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, s, s, gl.RGBA, gl.UNSIGNED_BYTE, b);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.begin(this.flat, gl.TEXTURE_2D, from, srgb);
        this.levels(this.flat, gl.TEXTURE_2D, from, to, s, layer, srgb);
        this.end();
        gl.deleteTexture(from);
        this.scratch = null;
      },
      swap: () => {
        gl.deleteTexture(p.__webglTexture!);
        p.__webglTexture = to;
      },
      drop: () => {
        gl.deleteTexture(to);
        if (this.scratch) gl.deleteTexture(this.scratch);
        this.scratch = null;
      },
    };
  }

  /** Pack a test picture, look at it, and compare. Drivers have been known to promise more than they do. */
  private proves() {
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
    const packed = this.pack(t),
      out = new Uint8Array(n * n * 4),
      program = gl.createProgram()!,
      target = gl.createTexture()!,
      parts = [VERT, LOOK].map((text, i) => {
        const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(program, s);
        return s;
      });
    gl.linkProgram(program);
    this.r.resetState();
    gl.bindTexture(gl.TEXTURE_2D, target);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, n, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
    gl.useProgram(program);
    gl.bindVertexArray(this.vao);
    gl.bindTexture(gl.TEXTURE_2D, this.handle(t).__webglTexture!);
    gl.viewport(0, 0, n, n);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, out);
    const wrong = gl.getError();
    this.end();
    for (const s of parts) gl.deleteShader(s);
    gl.deleteProgram(program);
    gl.deleteTexture(target);
    t.dispose();
    let off = 0;
    for (let i = 0; i < out.length; i++) if (i % 4 < 3) off += Math.abs(out[i] - data[i]);
    return packed && !wrong && off / (n * n * 3) < 5;
  }
}
