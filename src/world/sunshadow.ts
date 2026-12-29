import * as THREE from 'three';
import { Batch } from './batch';
import { farU } from './light';

/** how far the sun's camera stands off, and how deep it looks, in metres */
const BACK = 240,
  DEEP = 560,
  /** Part of each square that is only there so that one can move on for a while before it is drawn again. */ SLACK = 1 / 8,
  /** seen by the sun only: coarse bodies that throw the shadows of fine ones */ SUN_ONLY = 1,
  /** the three squares of what moves, by how far they reach: metres, or a part of the whole */ MOVE = [11, 0.42, 1],
  /** and where they lie in their layer */ MOVE_AT = [
    [0, 0],
    [0.5, 0],
    [0, 0.5],
  ];
const _m = new THREE.Matrix4(),
  _r = new THREE.Vector3(),
  _u = new THREE.Vector3();
type Stock = THREE.WebGLShadowMap['render'];

/** A square of the valley as the sun sees it, and the layer it is kept in. */
class Square {
  /** its middle, across and up, and half its width */ x = 0;
  y = 0;
  reach = 0;
  /** something in it has changed */ stale = true;
  constructor(
    public layer: number,
    /** only the simplest shapes are drawn into it */ readonly coarse: boolean,
    /** drawn anew in so many parts, one with each picture */ readonly cols: number,
    readonly rows: number,
  ) {}
}
/** What the sun's camera has to look at for a part of a picture. */
class Part extends THREE.Frustum {
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, DEEP);
  /** where it goes, in units of the picture */ readonly at = new THREE.Vector4(0, 0, 1, 1);
  /** what lies within this one entirely is drawn there */ inner: Part | null = null;
  private x = 0;
  private y = 0;
  private half = 0;
  constructor(view: number) {
    super();
    this.cam.layers.enable(SUN_ONLY);
    this.cam.userData.view = view;
  }
  /** @param base height along the sunbeams from which depth is counted */
  aim(x: number, y: number, halfX: number, halfY: number, base: number, sun: THREE.Vector3) {
    const c = this.cam;
    [this.x, this.y, this.half] = [x, y, Math.min(halfX, halfY)];
    c.right = -(c.left = -halfX);
    c.top = -(c.bottom = -halfY);
    c.updateProjectionMatrix();
    c.position
      .set(0, 0, 0)
      .addScaledVector(_r, x)
      .addScaledVector(_u, y)
      .addScaledVector(sun, base + BACK);
    c.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _u, sun));
    c.updateMatrixWorld(true);
    this.setFromProjectionMatrix(_m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
  }
  private holds(s: THREE.Sphere) {
    return Math.max(Math.abs(s.center.dot(_r) - this.x), Math.abs(s.center.dot(_u) - this.y)) + s.radius < this.half * 0.95;
  }
  override intersectsSphere(s: THREE.Sphere) {
    return !this.inner?.holds(s) && super.intersectsSphere(s);
  }
}
/** What three.js asks for in turn while it draws shadows. */
class Task extends THREE.LightShadow<THREE.OrthographicCamera> {
  parts: Part[] = [];
  override updateMatrices() {}
  override getViewportCount() {
    return this.parts.length;
  }
  override getCamera(i = 0) {
    return this.parts[i].cam;
  }
  override getFrustum(i = 0) {
    return this.parts[i];
  }
  override getViewport(i: number) {
    return this.parts[i].at;
  }
}
/**
 * Several depth pictures in one texture, so that shaders need one slot for all of them. three.js can neither draw into a
 * single layer nor ask it for a comparison, which leaves plain WebGL.
 */
class Stack {
  readonly texture: THREE.ExternalTexture;
  readonly layers: THREE.WebGLRenderTarget[];
  private buffers: WebGLFramebuffer[] = [];
  constructor(
    private gl: THREE.WebGLRenderer,
    readonly size: number,
    count: number,
  ) {
    const c = gl.getContext() as WebGL2RenderingContext,
      T = c.TEXTURE_2D_ARRAY,
      t = c.createTexture();
    c.bindTexture(T, t);
    c.texStorage3D(T, 1, c.DEPTH_COMPONENT16, size, size, count);
    for (const [k, v] of [
      [c.TEXTURE_MIN_FILTER, c.LINEAR],
      [c.TEXTURE_MAG_FILTER, c.LINEAR],
      [c.TEXTURE_WRAP_S, c.CLAMP_TO_EDGE],
      [c.TEXTURE_WRAP_T, c.CLAMP_TO_EDGE],
      [c.TEXTURE_COMPARE_MODE, c.COMPARE_REF_TO_TEXTURE],
      [c.TEXTURE_COMPARE_FUNC, c.LEQUAL],
    ])
      c.texParameteri(T, k, v);
    this.layers = Array.from({ length: count }, (_, i) => {
      const f = c.createFramebuffer(),
        to = new THREE.WebGLRenderTarget(size, size);
      c.bindFramebuffer(c.FRAMEBUFFER, f);
      c.framebufferTextureLayer(c.FRAMEBUFFER, c.DEPTH_ATTACHMENT, t, 0, i);
      c.drawBuffers([c.NONE]);
      c.readBuffer(c.NONE);
      this.buffers.push(f);
      (gl as unknown as { setRenderTargetFramebuffer(t: THREE.WebGLRenderTarget, f: WebGLFramebuffer): void }).setRenderTargetFramebuffer(
        to,
        f,
      );
      return to;
    });
    this.texture = new THREE.ExternalTexture(t);
    gl.resetState();
  }
  dispose() {
    const c = this.gl.getContext();
    c.deleteTexture(this.texture.sourceTexture as WebGLTexture);
    for (const f of this.buffers) c.deleteFramebuffer(f);
    this.gl.resetState();
  }
}
/**
 * The sun's shadows. Two squares of what stands still, a wide one round the player and one in front of the camera that is
 * `fine` times as sharp: they are kept, and drawn anew in small parts, in a layer that nobody sees yet, as one moves on.
 * People and whatever else moves have a layer of their own that is drawn for every picture.
 */
export class SunShadow extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isDirectionalLightShadow = true;
  /** metres from the middle of the wide square to where it fades */ reach = 64;
  /** how many times sharper the near square is; 1: there is none */ fine = 4;
  /** softer edges, for more looks */ soft = true;
  /** what stands still */ still: THREE.Object3D[] = [];
  /** middle of the wide square in the world */ readonly middle = new THREE.Vector3();
  private wide = new Square(0, true, 4, 2);
  private close = new Square(1, false, 2, 2);
  /** a square on its way: where it will be, and how many of its parts have been drawn */
  private next: { of: Square; x: number; y: number; done: number } | null = null;
  private spare = 2;
  /** draw everything in one go */ private rush = true;
  private stack: Stack | null = null;
  private stock: Stock | null = null;
  private gl: THREE.WebGLRenderer | null = null;
  private task = new Task(new THREE.OrthographicCamera());
  private part = new Part(1);
  private move = MOVE.map((_, i) => new Part(2 + i));
  private root = new THREE.Object3D();
  private sun = new THREE.Vector3(0, 1, 0);
  /** the sun as it was when the squares were drawn */ private drawn = new THREE.Vector3();
  /** height along the sunbeams from which depth is counted, the same everywhere */ private base = 0;
  private far = new THREE.Vector3();
  private near = new THREE.Vector3();
  constructor() {
    super(new THREE.OrthographicCamera());
    this.task.camera.layers.enable(SUN_ONLY);
    this.move.forEach((p, i) => {
      p.at.set(MOVE_AT[i][0], MOVE_AT[i][1], 0.5, 0.5);
      p.inner = this.move[i - 1] ?? null;
    });
  }
  /** What to look at in the next picture. */
  aim(sun: THREE.Vector3, far: THREE.Vector3, near: THREE.Vector3) {
    this.sun.copy(sun);
    this.far.copy(far);
    this.near.copy(near);
  }
  /** Something that stood still is gone, or has come. */
  touch(all = false) {
    this.wide.stale = this.close.stale = true;
    if (all) this.rush = true;
  }
  /** Before each picture: takes the place of what three.js does, which is to draw everything every time. */
  attach(gl: THREE.WebGLRenderer) {
    const size = this.mapSize.x,
      count = this.fine > 1 ? 4 : 3;
    if (this.stack?.size !== size || this.stack.layers.length !== count) {
      this.stack?.dispose();
      this.stack = new Stack(gl, size, count);
      farU.uSunMap.value = this.stack.texture;
      [this.wide.layer, this.close.layer, this.spare] = count > 3 ? [0, 1, 2] : [0, 0, 1];
      this.rush = true;
    }
    if (this.gl) return;
    this.gl = gl;
    const map = gl.shadowMap,
      stock = (this.stock = map.render.bind(map));
    map.render = (lights, scene, cam) => {
      if (!map.enabled || (!map.autoUpdate && !map.needsUpdate)) return;
      for (const l of lights)
        if ((l as THREE.DirectionalLight).shadow === (this as unknown)) this.draw(scene, cam);
        else stock([l], scene, cam);
    };
  }
  /** Draw `what` into parts of a layer. */
  private into(layer: number, parts: Part[], what: THREE.Object3D[], cam: THREE.Camera, scissor?: THREE.Vector4) {
    const { task, stack, root } = this,
      to = stack!.layers[layer],
      stands = what === this.still;
    for (const b of Batch.all) if (b.castShadow && this.still.includes(b) === stands) for (const p of parts) b.ready(this.gl!, p.cam, true);
    task.map = to;
    task.mapSize.setScalar(stack!.size);
    task.parts = parts;
    to.scissorTest = !!scissor;
    if (scissor) to.scissor.copy(scissor).multiplyScalar(stack!.size);
    root.children = what;
    this.stock!([{ shadow: task } as unknown as THREE.Light], root as THREE.Scene, cam);
    root.children = [];
  }
  /** One of the parts of a square, or all of it. */
  private paint(s: Square, layer: number, x: number, y: number, i: number, cam: THREE.Camera) {
    const { part: p, base, drawn } = this,
      [cols, rows] = i < 0 ? [1, 1] : [s.cols, s.rows],
      a = Math.max(0, i) % cols,
      b = Math.floor(Math.max(0, i) / cols),
      [w, h] = [s.reach / cols, s.reach / rows];
    p.cam.userData.coarse = s.coarse;
    p.at.set(a / cols, b / rows, 1 / cols, 1 / rows);
    p.aim(x - s.reach + (2 * a + 1) * w, y - s.reach + (2 * b + 1) * h, w, h, base, drawn);
    this.into(layer, [p], this.still, cam, i < 0 ? undefined : p.at);
  }
  private draw(scene: THREE.Scene, cam: THREE.Camera) {
    const { wide, close, fine, drawn: sun } = this,
      size = this.mapSize.x,
      squares = fine > 1 ? [close, wide] : [wide],
      reach = this.reach / (1 - SLACK);
    if (this.sun.dot(sun) < 0.99999 || Math.abs(this.far.dot(sun) - this.base) > 60) {
      sun.copy(this.sun);
      this.base = this.far.dot(sun);
      this.rush = true;
    }
    _r.set(0, 1, 0).cross(sun).normalize();
    _u.crossVectors(sun, _r);
    // where they should be, and how far that is from where they are, compared to the room there is
    const want = squares.map((s) => {
      const p = s === wide ? this.far : this.near,
        r = s === wide ? reach : reach / fine,
        x = p.dot(_r),
        y = p.dot(_u);
      if (Math.abs(r - s.reach) > 1e-3) {
        s.reach = r;
        this.rush = true;
      }
      return { s, x, y, off: Math.max(Math.abs(x - s.x), Math.abs(y - s.y)) / (r * SLACK) };
    });
    // another quality may have taken away the square that was on its way
    if (this.next && !squares.includes(this.next.of)) this.next = null;
    if (this.rush || want.some((w) => w.off > 4)) {
      this.rush = false;
      this.next = null;
      for (const { s, x, y } of want) {
        Object.assign(s, this.snap(s, x, y));
        s.stale = false;
        this.paint(s, s.layer, s.x, s.y, -1, cam);
      }
    } else this.onward(want, cam);
    // three.js hands this one to the shaders
    this.part.aim(wide.x, wide.y, reach, reach, this.base, sun);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(this.part.cam.projectionMatrix).multiply(this.part.cam.matrixWorldInverse);
    const w = 2 * reach,
      most = (v: number, k: number) => Math.max(-k, Math.min(k, v)),
      mid = want.at(-1)!,
      X = most((mid.x - wide.x) / w, SLACK / 2),
      Y = most((mid.y - wide.y) / w, SLACK / 2);
    this.middle
      .set(0, 0, 0)
      .addScaledVector(_r, wide.x + X * w)
      .addScaledVector(_u, wide.y + Y * w);
    if (fine > 1) {
      const [x, y] = [(close.x - wide.x) / w, (close.y - wide.y) / w];
      farU.uSunFine.value.set(x, y, fine, close.layer);
      farU.uSunMid.value.set(
        X,
        Y,
        x + most((want[0].x - close.x) / w, SLACK / 2 / fine),
        y + most((want[0].y - close.y) / w, SLACK / 2 / fine),
      );
    } else {
      farU.uSunFine.value.set(0, 0, 0, 0);
      farU.uSunMid.value.set(X, Y, 0, 0);
    }
    farU.uSunLayer.value.set(wide.layer, squares.length + 1, +this.soft);
    // what moves: a sharp square round what one looks at, and wider ones
    const eye = want[0],
      { reach: whole } = this;
    this.move.forEach((p, i) => {
      const r = i ? whole * MOVE[i] : Math.min(MOVE[0], whole / 3),
        t = (4 * r) / size,
        c = i < 2 ? eye : mid,
        [x, y] = [Math.round(c.x / t) * t, Math.round(c.y / t) * t];
      p.aim(x, y, r, r, this.base, sun);
      p.cam.userData.coarse = true;
      farU.uSunMove.value[i].set((x - wide.x) / w, (y - wide.y) / w, reach / r, 6 / size);
    });
    this.into(
      squares.length + 1,
      this.move,
      scene.children.filter((o) => !this.still.includes(o)),
      cam,
    );
  }
  /** In whole texels, so that the edges of shadows stay where they are. */
  private snap(s: Square, x: number, y: number) {
    const t = (2 * s.reach) / this.mapSize.x;
    return { x: Math.round(x / t) * t, y: Math.round(y / t) * t };
  }
  /** Draws the next part of a square that has to move on, if one has to. */
  private onward(want: { s: Square; x: number; y: number; off: number }[], cam: THREE.Camera) {
    if (!this.next) {
      const w = want.find((w) => w.s.stale || w.off > 0.4);
      if (!w) return;
      const { s, x, y } = w,
        // a little ahead
        k = w.off > 0.4 ? 0.5 : 0;
      this.next = { of: s, done: 0, ...this.snap(s, x + (x - s.x) * k, y + (y - s.y) * k) };
      s.stale = false;
    }
    const n = this.next,
      all = n.of.cols * n.of.rows,
      { off } = want.find((w) => w.s === n.of)!;
    // the farther one has come, the more at once
    for (let k = off < 0.8 ? 1 : off < 1.2 ? 2 : 4; k > 0 && n.done < all; k--) this.paint(n.of, this.spare, n.x, n.y, n.done++, cam);
    if (n.done < all) return;
    [n.of.layer, this.spare] = [this.spare, n.of.layer];
    [n.of.x, n.of.y] = [n.x, n.y];
    this.next = null;
  }
}
/** Gives a detailed thing a coarse one that throws its shadow. */
export function shadeOnly<T extends THREE.Object3D>(o: T): T {
  o.layers.set(SUN_ONLY);
  o.castShadow = true;
  return o;
}

/** For the shaders: reads whichever square is right for a place `c` of the wide one, and fades from one to the other. */
export const SUN_SHADOW = /* glsl */ `
// Whether shadows may begin right at the foot of things, in the sharp square and in the wide one: on the ground, which is
// not in the picture itself, and on what is thick enough not to be taken for its own underside.
#ifdef SUN_GROUND
  vec2 sunSink = vec2( 1. );
#else
  vec2 sunSink = vec2( 0. );
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
#if defined( FAR_SUN_AT ) || defined( SUN_QUICK )
  uniform highp sampler2DArrayShadow uSunMap;
  /** middle of the sharp square within the wide one, how many times sharper it is, 0 without one, and its layer */
  uniform vec4 uSunFine;
  /** where one stands within the wide square, and where one looks: they fade evenly around these */
  uniform vec4 uSunMid;
  /** the layers of the wide square and of what moves, and whether there is time for soft edges */
  uniform vec3 uSunLayer;
  /** the squares of what moves: middle, how many times sharper than the wide one, and their rim */
  uniform vec4 uSunMove[ 3 ];
  #ifdef SUN_SLOPE
    #define SUN_LOOK( x, y ) textureGrad( uSunMap, vec4( x, y, layer, z ), vec2( 0. ), vec2( 0. ) )
  #else
    #define SUN_LOOK( x, y ) texture( uSunMap, vec4( x, y, layer, z ) )
  #endif
  // The edge of a shadow is softened without any grain, as the graphics card can average four texels in one look.
  // A cubic spline over four by four texels from four looks:
  float sunQuick( vec2 at, float z, float layer, float size ) {
    vec2 b = floor( at * size - .5 ) + .5, f = at * size - b, g = 1. - f, d = f * f * f, m = 4. - 6. * f * f + 3. * d, w = ( g * g * g + m ) / 6.,
      a = ( b + m / ( 6. * w ) - 1. ) / size, c = ( b + d / ( 6. - 6. * w ) + 1. ) / size;
    return mix( mix( SUN_LOOK( c.x, c.y ), SUN_LOOK( a.x, c.y ), w.x ), mix( SUN_LOOK( c.x, a.y ), SUN_LOOK( a.x, a.y ), w.x ), w.y );
  }
  #ifdef SUN_QUICK
    #define sunSoft sunQuick
  #else
    // a tent five texels wide from nine looks
    float sunSoft( vec2 at, float z, float layer, float size ) {
      if ( uSunLayer.z < .5 ) return sunQuick( at, z, layer, size );
      vec2 p = at * size, b = floor( p + .5 ), f = p + .5 - b; b -= .5;
      vec3 u = vec3( 4. - 3. * f.x, 7., 1. + 3. * f.x ), v = vec3( 4. - 3. * f.y, 7., 1. + 3. * f.y ),
        x = ( b.x + vec3( ( 3. - 2. * f.x ) / u.x - 2., ( 3. + f.x ) / 7., f.x / u.z + 2. ) ) / size,
        y = ( b.y + vec3( ( 3. - 2. * f.y ) / v.x - 2., ( 3. + f.y ) / 7., f.y / v.z + 2. ) ) / size;
      return dot( v, vec3(
        dot( u, vec3( SUN_LOOK( x.x, y.x ), SUN_LOOK( x.y, y.x ), SUN_LOOK( x.z, y.x ) ) ),
        dot( u, vec3( SUN_LOOK( x.x, y.y ), SUN_LOOK( x.y, y.y ), SUN_LOOK( x.z, y.y ) ) ),
        dot( u, vec3( SUN_LOOK( x.x, y.z ), SUN_LOOK( x.y, y.z ), SUN_LOOK( x.z, y.z ) ) ) ) ) / 144.;
    }
  #endif
  float sunShadow( DirectionalLightShadow l, vec4 c ) {
    vec2 o = c.xy - .5, q = abs( o - uSunMid.xy ), slack = mix( l.shadowBias * vec2( .12, 1. ), vec2( 7.5e-5, 1.12e-4 ), sunSink );
    // towards the border they fade into the one shadow picture of the whole valley, see farSun
    float gone = smoothstep( ${(0.5 * (1 - SLACK) * 0.88).toFixed(4)}, ${(0.5 * (1 - SLACK) * 0.985).toFixed(4)}, max( q.x, q.y ) ), size = l.shadowMapSize.x, k = 1., s = 0.;
    if ( gone == 1. || c.z > 1. ) return 1.;
    // what stands still
    if ( uSunFine.z > 1.5 ) {
      vec2 e = abs( o - uSunMid.zw ) * uSunFine.z; k = smoothstep( ${(0.5 * (1 - SLACK) * 0.82).toFixed(4)}, ${(0.5 * (1 - SLACK) * 0.97).toFixed(4)}, max( e.x, e.y ) );
      if ( k < 1. ) s = ( 1. - k ) * sunSoft( ( o - uSunFine.xy ) * uSunFine.z + .5, c.z + slack.x, uSunFine.w, size );
    }
    if ( k > 0. ) s += k * sunSoft( vec2( c.x, c.y + .75 * sunSink.y / size ), c.z + slack.y, uSunLayer.x, size );
    // and what moves, in the sharpest square that has this place
    if ( s > 0. ) {
      vec2 e = ( o - uSunMove[ 0 ].xy ) * uSunMove[ 0 ].z, at = vec2( .25 ); float t = slack.x, rim = .5 - uSunMove[ 0 ].w;
      if ( max( abs( e.x ), abs( e.y ) ) > rim ) {
        e = ( o - uSunMove[ 1 ].xy ) * uSunMove[ 1 ].z; at = vec2( .75, .25 ); t = slack.y * .8;
        if ( max( abs( e.x ), abs( e.y ) ) > rim ) { e = ( o - uSunMove[ 2 ].xy ) * uSunMove[ 2 ].z; at = vec2( .25, .75 ); t = slack.y * 1.6; }
      }
      if ( max( abs( e.x ), abs( e.y ) ) < rim ) s = min( s, sunQuick( e * .5 + at, c.z + t, uSunLayer.y, size ) );
    }
    return mix( s, 1., gone );
  }
#else
  float sunShadow( DirectionalLightShadow l, vec4 c ) { return 1.; }
#endif
#endif
`;
