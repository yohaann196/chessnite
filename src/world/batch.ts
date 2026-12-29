import * as THREE from 'three';
import type { NearShapes } from './near';

/*
 * three.js draws a BatchedMesh one object at a time: thousands of calls for a valley full of trees, and every browser
 * passes each of them on by itself. Here everything of the same shape goes out in one call. The list of what is in
 * view (`batchingIdTexture`) starts with one entry per call, which says where its objects begin.
 */
THREE.ShaderChunk.batching_pars_vertex = THREE.ShaderChunk.batching_pars_vertex.replace(
  /float getIndirectIndex\( const in int i \) \{[\s\S]*?\n\t\}/,
  /* glsl */ `float getIndirectIndex( const in int i ) {
		int size = textureSize( batchingIdTexture, 0 ).x;
		int k = int( texelFetch( batchingIdTexture, ivec2( i % size, i / size ), 0 ).r ) + gl_InstanceID;
		return float( texelFetch( batchingIdTexture, ivec2( k % size, k / size ), 0 ).r );
	}`,
);

interface MultiDraw {
  multiDrawElementsInstancedWEBGL(
    mode: number,
    counts: Int32Array,
    countsAt: number,
    type: number,
    offsets: Int32Array,
    offsetsAt: number,
    instances: Int32Array,
    instancesAt: number,
    n: number,
  ): void;
}
/** What one camera sees of it: a call for each shape, and the objects that go with it. */
class Seen {
  calls = 0;
  readonly counts: Int32Array;
  readonly offsets: Int32Array;
  readonly many: Int32Array;
  readonly list: Uint32Array;
  readonly texture: THREE.DataTexture;
  /** found out already, for the next time that this camera asks */ by: THREE.Camera | null = null;
  constructor(shapes: number, side: number) {
    [this.counts, this.offsets, this.many] = [0, 1, 2].map(() => new Int32Array(shapes));
    this.list = new Uint32Array(side * side);
    this.texture = new THREE.DataTexture(this.list, side, side, THREE.RedIntegerFormat, THREE.UnsignedIntType);
  }
}
/** Parts of BatchedMesh that its types keep to themselves. */
interface Inside {
  _indirectTexture: THREE.DataTexture;
  _multiDrawCount: number;
}
const m4 = new THREE.Matrix4(),
  frustum = new THREE.Frustum(),
  ball = new THREE.Sphere();

/** A triangle without any size. */
const SPECK = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(12), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
  g.setAttribute('_data', new THREE.BufferAttribute(new Uint8Array(12), 4));
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(12), 4, true));
  g.setIndex([0, 1, 2]);
  g.computeBoundingSphere();
  return g;
})();
/** The same kind of numbers as `a`, but in the graphics card's memory. */
function onCard(c: WebGL2RenderingContext, b: WebGLBuffer, a: THREE.BufferAttribute | THREE.GLBufferAttribute, count: number) {
  const old = a as THREE.GLBufferAttribute,
    array = (a as THREE.BufferAttribute).array as THREE.TypedArray | undefined,
    type = array
      ? array instanceof Float32Array
        ? c.FLOAT
        : array instanceof Int8Array
          ? c.BYTE
          : array instanceof Uint8Array
            ? c.UNSIGNED_BYTE
            : array instanceof Uint16Array
              ? c.UNSIGNED_SHORT
              : c.UNSIGNED_INT
      : old.type;
  return new THREE.GLBufferAttribute(
    b,
    type,
    a.itemSize,
    (array ? array.BYTES_PER_ELEMENT : old.elementSize) as 1 | 2 | 4,
    count,
    a.normalized,
  ) as unknown as THREE.BufferAttribute;
}

export class Batch extends THREE.BatchedMesh {
  /** each one there is */ static readonly all: Batch[] = [];
  /** draw one triangle even where there is nothing to see, see Renderer.renderAll */ static always = false;
  /** shape to use for shadows, by shape: for sharp ones, and for those far and wide */ readonly shade: Uint16Array;
  readonly shadeFar: Uint16Array;
  private readonly heads: number;
  private readonly on: Uint8Array;
  private readonly shape: Uint16Array;
  /** middle and size of each object in the world */ private readonly at: Float32Array;
  /** the same for each shape */ private readonly round: THREE.Sphere[] = [];
  private readonly from: Int32Array;
  private readonly long: Int32Array;
  private readonly tally: Int32Array;
  private readonly next: Int32Array;
  private readonly seen: Uint32Array;
  private readonly look: Uint16Array;
  /** the nearest object of each shape */ private readonly near: Float32Array;
  private readonly turn: number[] = [];
  /** by the number of the camera, see `ready` */ private readonly views: Seen[] = [];
  private readonly side: number;
  private now!: Seen;
  private used = 0;
  constructor(objects: number, shapes: number, corners: number, index: number, material: THREE.Material) {
    super(objects, corners, index, material);
    this.sortObjects = this.frustumCulled = false;
    this.heads = shapes;
    this.on = new Uint8Array(objects);
    this.shape = new Uint16Array(objects);
    this.look = new Uint16Array(objects);
    this.seen = new Uint32Array(objects);
    this.at = new Float32Array(objects * 4);
    this.shade = new Uint16Array(shapes);
    this.shadeFar = new Uint16Array(shapes);
    [this.from, this.long, this.tally, this.next] = Array.from({ length: 4 }, () => new Int32Array(shapes));
    this.near = new Float32Array(shapes);
    this.side = Math.ceil(Math.sqrt(shapes + objects));
    (this as unknown as Inside)._indirectTexture.dispose();
    this.onBeforeRender = (_r, _s, cam) => this.use(cam, false);
    this.onAfterRender = (r, _s, _c, _g, m) => this.issue(r, m);
    this.onBeforeShadow = (_r, _o, _c, cam) => this.use(cam, true);
    this.onAfterShadow = (r, _o, _c, _s, _g, m) => this.issue(r, m);
    Batch.all.push(this);
  }
  override addGeometry(g: THREE.BufferGeometry) {
    const id = super.addGeometry(g),
      { start, count } = this.getGeometryRangeAt(id)!;
    this.from[id] = start;
    this.long[id] = count;
    this.shade[id] = this.shadeFar[id] = id;
    this.round[id] = g.boundingSphere!.clone();
    return id;
  }
  /** A shape that looks like another one until its own arrives, see `grow`. */
  standIn(like: number, ball: THREE.Sphere) {
    const id = super.addGeometry(SPECK);
    this.from[id] = this.from[like];
    this.long[id] = this.long[like];
    this.shade[id] = this.shadeFar[id] = id;
    this.round[id] = ball;
    return id;
  }
  static readonly SPECK = 3;
  /** Hands all numbers to the graphics card, which keeps the only copy. No shapes can be added after that, except by `grow`. */
  settle(r: THREE.WebGLRenderer) {
    const { geometry: g } = this,
      c = r.getContext() as WebGL2RenderingContext;
    this.big = this.wide;
    c.bindVertexArray(null);
    const own = (a: THREE.BufferAttribute, target: number) => {
      const b = c.createBuffer();
      c.bindBuffer(target, b);
      c.bufferData(target, a.array as Float32Array<ArrayBuffer>, c.STATIC_DRAW);
      return onCard(c, b, a, a.count);
    };
    for (const [k, a] of Object.entries(g.attributes)) g.setAttribute(k, own(a as THREE.BufferAttribute, c.ARRAY_BUFFER));
    g.index = own(g.index!, c.ELEMENT_ARRAY_BUFFER);
    r.resetState();
  }
  private big: boolean | null = null;
  /** corners there is room for */
  get corners() {
    return this.geometry.attributes.position.count;
  }
  /**
   * More shapes in place of stand-ins. They go to new places in the graphics card's memory, in small pieces, while it goes on
   * drawing from the old ones: writing into what it is using would make everybody wait.
   */
  *grow(r: THREE.WebGLRenderer, s: NearShapes, ids: Map<string, number>, piece = 1 << 18): Generator<void, void, void> {
    const { geometry: g } = this,
      c = r.getContext() as WebGL2RenderingContext,
      made: THREE.GLBufferAttribute[] = [],
      longer = function* (
        a: THREE.GLBufferAttribute,
        more: Uint8Array<ArrayBuffer>,
        target: number,
      ): Generator<void, THREE.GLBufferAttribute, void> {
        const size = a.itemSize * a.elementSize,
          had = a.count * size,
          b = c.createBuffer();
        if (target === c.ELEMENT_ARRAY_BUFFER) {
          // what kind of buffer it is gets decided the first time
          c.bindVertexArray(null);
          c.bindBuffer(target, b);
          r.resetState();
        }
        c.bindBuffer(c.COPY_WRITE_BUFFER, b);
        c.bufferData(c.COPY_WRITE_BUFFER, had + more.length, c.STATIC_DRAW);
        c.bindBuffer(c.COPY_READ_BUFFER, a.buffer);
        c.copyBufferSubData(c.COPY_READ_BUFFER, c.COPY_WRITE_BUFFER, 0, 0, had);
        c.bindBuffer(c.COPY_READ_BUFFER, null);
        const to = onCard(c, b, a, a.count + more.length / size) as unknown as THREE.GLBufferAttribute;
        made.push(to);
        for (let at = 0; at < more.length; at += piece) {
          yield;
          c.bindBuffer(c.COPY_WRITE_BUFFER, b);
          c.bufferSubData(c.COPY_WRITE_BUFFER, had + at, more, at, Math.min(piece, more.length - at));
        }
        c.bindBuffer(c.COPY_WRITE_BUFFER, null);
        return to;
      },
      now = { ...g.attributes, index: g.index! } as unknown as Record<string, THREE.GLBufferAttribute>,
      next: Record<string, THREE.GLBufferAttribute> = {};
    let done = false;
    try {
      for (const [k, more] of Object.entries(s.attributes)) next[k] = yield* longer(now[k], more, c.ARRAY_BUFFER);
      next.index = yield* longer(now.index, new Uint8Array(s.index.buffer), c.ELEMENT_ARRAY_BUFFER);
      yield;
      done = true;
    } finally {
      if (!done) for (const a of made) c.deleteBuffer(a.buffer);
    }
    const start = now.index.count;
    // everything from one picture to the next
    g.dispose();
    for (const k in next) {
      if (k === 'index') g.index = next[k] as unknown as THREE.BufferAttribute;
      else g.setAttribute(k, next[k] as unknown as THREE.BufferAttribute);
      c.deleteBuffer(now[k].buffer);
    }
    for (const [name, at, n] of s.shapes) {
      const id = ids.get(name);
      if (id === undefined) continue;
      this.from[id] = start + at;
      this.long[id] = n;
    }
  }
  override addInstance(shape: number) {
    const i = super.addInstance(shape);
    this.on[i] = 1;
    this.shape[i] = shape;
    this.used = Math.max(this.used, i + 1);
    return i;
  }
  override deleteInstance(i: number) {
    this.on[i] = 0;
    return super.deleteInstance(i);
  }
  override setVisibleAt(i: number, on: boolean) {
    this.on[i] = on ? 1 : 0;
    return super.setVisibleAt(i, on);
  }
  override setGeometryIdAt(i: number, shape: number) {
    if (this.shape[i] !== shape) {
      super.setGeometryIdAt(i, shape);
      this.shape[i] = shape;
      this.measure(i, this.getMatrixAt(i, m4) as unknown as THREE.Matrix4);
    }
    return this;
  }
  override setMatrixAt(i: number, m: THREE.Matrix4) {
    this.measure(i, m);
    return super.setMatrixAt(i, m);
  }
  private measure(i: number, m: THREE.Matrix4) {
    ball.copy(this.round[this.shape[i]]).applyMatrix4(m);
    this.at.set([ball.center.x, ball.center.y, ball.center.z, ball.radius], i * 4);
  }
  /**
   * Finds out what this camera sees and sends it, before the picture is begun. Each camera with a number of its own
   * (`userData.view`) has its own list, so that none has to be sent again while the graphics card draws with it.
   */
  ready(gl: THREE.WebGLRenderer, cam: THREE.Camera, shadow: boolean) {
    const v = this.gather(cam, shadow);
    v.by = cam;
    gl.initTexture(v.texture);
  }
  private use(cam: THREE.Camera, shadow: boolean) {
    let v = this.views[(cam.userData.view as number) ?? 0];
    if (v?.by !== cam) v = this.gather(cam, shadow);
    v.by = null;
    this.now = v;
    const I = this as unknown as Inside;
    I._indirectTexture = v.texture;
    I._multiDrawCount = 0; // three.js prepares everything and leaves the drawing to issue()
  }
  /** What this camera sees, sorted by shape. */
  private gather(cam: THREE.Camera, shadow: boolean) {
    const { on, at, shape, tally, next, seen, look, near, turn } = this,
      v = (this.views[(cam.userData.view as number) ?? 0] ??= new Seen(this.heads, this.side)),
      { list } = v,
      shade = cam.userData.coarse ? this.shadeFar : this.shade,
      p = frustum.setFromProjectionMatrix(
        m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
        cam.coordinateSystem,
        cam.reversedDepth,
      ).planes,
      [a, b, c, d, e, f] = p.map((q) => q.normal),
      [A, B, C, D, E, F] = p.map((q) => q.constant);
    let n = 0,
      free = this.heads;
    tally.fill(0);
    near.fill(Infinity);
    for (let i = 0, k = 0; i < this.used; i++, k += 4) {
      if (!on[i]) continue;
      const x = at[k],
        y = at[k + 1],
        z = at[k + 2],
        r = -at[k + 3];
      if (
        a.x * x + a.y * y + a.z * z + A < r ||
        b.x * x + b.y * y + b.z * z + B < r ||
        c.x * x + c.y * y + c.z * z + C < r ||
        d.x * x + d.y * y + d.z * z + D < r ||
        e.x * x + e.y * y + e.z * z + E < r ||
        f.x * x + f.y * y + f.z * z + F < r
      )
        continue;
      const s = shadow ? shade[shape[i]] : shape[i],
        // from the plane right in front of the camera
        away = f.x * x + f.y * y + f.z * z + F + r;
      seen[n] = i;
      look[n++] = s;
      tally[s]++;
      if (away < near[s]) near[s] = away;
    }
    const wide = this.wide ? 4 : 2;
    // what is near first: it hides much of the rest
    turn.length = 0;
    for (let s = 0; s < tally.length; s++) if (tally[s]) turn.push(s);
    if (!shadow) turn.sort((s, t) => near[s] - near[t]);
    turn.forEach((s, i) => {
      v.offsets[i] = this.from[s] * wide;
      v.counts[i] = this.long[s];
      v.many[i] = tally[s];
      list[i] = next[s] = free;
      free += tally[s];
    });
    for (let q = 0; q < n; q++) list[next[look[q]]++] = seen[q];
    v.calls = turn.length;
    v.texture.needsUpdate = true;
    return v;
  }
  private get wide() {
    return this.big ?? this.geometry.index!.array instanceof Uint32Array;
  }
  private issue(r: THREE.WebGLRenderer, material: THREE.Material) {
    const { counts, offsets, many } = this.now;
    let { calls: n } = this.now;
    if (!n) {
      if (!Batch.always) return;
      n = 1;
      counts[0] = 3;
      offsets[0] = 0;
      many[0] = 1;
    }
    const gl = r.getContext() as WebGL2RenderingContext,
      type = this.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
      multi = r.extensions.get('WEBGL_multi_draw') as MultiDraw | null;
    if (multi) multi.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, counts, 0, type, offsets, 0, many, 0, n);
    else {
      const u = (
        r.properties.get(material) as {
          currentProgram: { getUniforms(): { setValue(gl: WebGL2RenderingContext, name: string, v: number): void } };
        }
      ).currentProgram.getUniforms();
      for (let i = 0; i < n; i++) {
        u.setValue(gl, '_gl_DrawID', i);
        gl.drawElementsInstanced(gl.TRIANGLES, counts[i], type, offsets[i], many[i]);
      }
    }
    const { render } = r.info;
    render.calls += n;
    for (let i = 0; i < n; i++) render.triangles += (counts[i] / 3) * many[i];
  }
}
