import * as THREE from 'three';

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
    return this.geometry.index!.array instanceof Uint32Array;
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
