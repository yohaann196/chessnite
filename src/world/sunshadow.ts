import * as THREE from 'three';
import { farU } from './light';

/** how far the sun's camera stands off, and how deep it looks, in metres */
const BACK = 240,
  DEEP = 560,
  /** Part of each half that is only there so that one can move on for a while before it is drawn again. */ SLACK = 1 / 8,
  /** seen by the sun only: coarse bodies that throw the shadows of fine ones */ SUN_ONLY = 1;
const _m = new THREE.Matrix4(),
  _r = new THREE.Vector3(),
  _u = new THREE.Vector3(),
  LEFT = new THREE.Vector4(0, 0, 1, 1),
  RIGHT = new THREE.Vector4(1, 0, 1, 1);
type Stock = THREE.WebGLShadowMap['render'];

/** One square of the valley as the sun sees it. */
class View {
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, DEEP);
  readonly frustum = new THREE.Frustum();
  /** its middle, across and up */ x = 0;
  y = 0;
  /** where one would like the middle to be */ wantX = 0;
  wantY = 0;
  reach = 0;
  /** something in it has changed */ stale = true;
  /** @param coarse only the simplest shapes are drawn into it */
  constructor(coarse: boolean) {
    this.cam.userData.coarse = coarse;
  }
  /** Moves on once `p` has come too far from the middle, and then a little ahead. */
  follow(p: THREE.Vector3, reach: number, base: number, sun: THREE.Vector3, size: number) {
    const c = this.cam,
      slack = reach * SLACK,
      x = p.dot(_r),
      y = p.dot(_u),
      dx = x - this.x,
      dy = y - this.y,
      d = Math.hypot(dx, dy);
    this.wantX = x;
    this.wantY = y;
    if (reach !== this.reach || Math.max(Math.abs(dx), Math.abs(dy)) > slack) this.stale = true;
    if (!this.stale) return;
    // in whole texels, so that the edges of shadows stay where they are
    const t = (2 * reach) / size,
      k = d > slack && d < reach ? (slack * 0.7) / d : 0;
    this.x = Math.round((x + dx * k) / t) * t;
    this.y = Math.round((y + dy * k) / t) * t;
    this.reach = reach;
    c.left = c.bottom = -reach;
    c.right = c.top = reach;
    c.updateProjectionMatrix();
    c.position
      .set(0, 0, 0)
      .addScaledVector(_r, this.x)
      .addScaledVector(_u, this.y)
      .addScaledVector(sun, base + BACK);
    c.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _u, sun));
    c.updateMatrixWorld(true);
    this.frustum.setFromProjectionMatrix(
      _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
      c.coordinateSystem,
      c.reversedDepth,
    );
  }
}
/** What stands still, one half at a time. three.js asks these in turn while it draws shadows. */
class Kept extends THREE.LightShadow<THREE.OrthographicCamera> {
  constructor(
    public view: View,
    public at = LEFT,
  ) {
    super(view.cam);
    this.camera.layers.enable(SUN_ONLY);
  }
  override updateMatrices() {}
  override getCamera() {
    return this.view.cam;
  }
  override getFrustum() {
    return this.view.frustum;
  }
  override getViewport() {
    return this.at;
  }
}
function picture(w: number, h: number, compare: boolean) {
  const t = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, generateMipmaps: false }),
    d = (t.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType));
  d.compareFunction = compare ? THREE.LessEqualCompare : null;
  d.minFilter = d.magFilter = compare ? THREE.LinearFilter : THREE.NearestFilter;
  return t;
}
/**
 * The sun's shadows: one picture, two halves. On the left everything far and wide, on the right the ground in front of the
 * camera, `fine` times as sharp. Houses, trees and rocks stand still, so their shadows are drawn once into a second such
 * picture and kept until one has moved on; for each new picture only people and other things that move are added.
 */
export class SunShadow extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isDirectionalLightShadow = true;
  /** metres from the middle of the wide half to where it fades */ reach = 64;
  /** what stands still */ still: THREE.Object3D[] = [];
  /** what stands still but sways in the wind; in the sharp half that shows, if there is time for it */ leaves: THREE.Object3D | null =
    null;
  sway = false;
  /** brings over what has been kept; the first thing drawn into each half */
  readonly bring: THREE.Mesh;
  private wide: View;
  private close = new View(false);
  private kept: Kept;
  private store: THREE.WebGLRenderTarget | null = null;
  private stock: Stock | null = null;
  private root = new THREE.Object3D();
  private movers: THREE.Object3D[] = [];
  private sun = new THREE.Vector3(0, 1, 0);
  /** the sun as it was when the halves were drawn */ private drawnSun = new THREE.Vector3();
  /** height along the sunbeams from which depth is counted, the same in both halves */ private base = 0;
  private swayed = false;
  private far = new THREE.Vector3();
  private near = new THREE.Vector3();
  private uKept = { value: null as THREE.Texture | null };
  constructor() {
    const v = new View(true);
    super(v.cam);
    this.wide = v;
    this.camera.layers.enable(SUN_ONLY);
    this.kept = new Kept(v);
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, // three.js turns everything round for shadows
      depthFunc: THREE.AlwaysDepth,
      colorWrite: false,
      uniforms: { uKept: this.uKept },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader:
        'uniform highp sampler2D uKept; void main() { gl_FragDepth = texelFetch(uKept, ivec2(gl_FragCoord.xy), 0).r; gl_FragColor = vec4(0.); }',
    });
    this.bring = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.bring.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.bring.customDepthMaterial = m;
    this.bring.castShadow = true;
    this.bring.frustumCulled = false;
    this.bring.layers.set(SUN_ONLY);
  }
  /** How many times sharper the near half is; 1: there is none. The shader finds this in what three.js calls the intensity. */
  get fine() {
    return this.intensity;
  }
  set fine(k: number) {
    this.intensity = k;
    (this as unknown as { _frameExtents: THREE.Vector2 })._frameExtents.set(k > 1 ? 2 : 1, 1);
    farU.uSunFine.value.set(0, 0, 0, 0);
  }
  /** What to look at in the next picture. */
  aim(sun: THREE.Vector3, far: THREE.Vector3, near: THREE.Vector3) {
    this.sun.copy(sun);
    this.far.copy(far);
    this.near.copy(near);
  }
  /** Something that stood still is gone, or has come. */
  touch() {
    this.wide.stale = this.close.stale = true;
  }
  /** Takes the place of what three.js does, which is to draw everything for every picture. */
  attach(gl: THREE.WebGLRenderer) {
    if (this.stock) return;
    const map = gl.shadowMap,
      stock = (this.stock = map.render.bind(map));
    map.render = (lights, scene, cam) => {
      if (!map.enabled || (!map.autoUpdate && !map.needsUpdate)) return;
      for (const l of lights)
        if ((l as THREE.DirectionalLight).shadow === (this as unknown)) this.draw(gl, l, scene, cam);
        else stock([l], scene, cam);
    };
  }
  private draw(gl: THREE.WebGLRenderer, light: THREE.Light, scene: THREE.Scene, cam: THREE.Camera) {
    const { wide, close, fine, kept, drawnSun: sun, root, still, leaves } = this,
      size = this.mapSize.x,
      wider = fine > 1 ? size * 2 : size;
    if (this.store?.width !== wider || this.store.height !== size) {
      this.store?.dispose();
      this.map?.dispose();
      this.map = picture(wider, size, true);
      this.store = picture(wider, size, false);
      this.store.scissorTest = true;
      this.uKept.value = this.store.depthTexture;
      this.touch();
    }
    const sways = this.sway && !!leaves && fine > 1;
    if (this.sun.dot(sun) < 0.99999 || Math.abs(this.far.dot(sun) - this.base) > 60 || sways !== this.swayed) {
      sun.copy(this.sun);
      this.base = this.far.dot(sun);
      this.swayed = sways;
      this.touch();
    }
    _r.set(0, 1, 0).cross(sun).normalize();
    _u.crossVectors(sun, _r);
    const reach = this.reach / (1 - SLACK);
    wide.follow(this.far, reach, this.base, sun, size);
    if (fine > 1) close.follow(this.near, reach / fine, this.base, sun, size);
    for (const v of fine > 1 ? [close, wide] : [wide]) {
      if (!v.stale) continue;
      v.stale = false;
      kept.view = v;
      kept.at = v === close ? RIGHT : LEFT;
      kept.map = this.store;
      kept.mapSize.copy(this.mapSize);
      (kept as unknown as { _frameExtents: THREE.Vector2 })._frameExtents.copy(this.getFrameExtents());
      this.store.scissor.set(v === close ? size : 0, 0, size, size);
      root.children = v === close && sways ? still : leaves ? [...still, leaves] : still;
      this.stock!([{ shadow: kept } as unknown as THREE.Light], root as THREE.Scene, cam);
    }
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.matrix.multiply(wide.cam.projectionMatrix).multiply(wide.cam.matrixWorldInverse);
    const w = 2 * reach,
      most = (v: number, k: number) => Math.max(-k, Math.min(k, v));
    if (fine > 1) farU.uSunFine.value.set((close.x - wide.x) / w, (close.y - wide.y) / w, fine, 0);
    farU.uSunMid.value.set(
      most((wide.wantX - wide.x) / w, SLACK / 2),
      most((wide.wantY - wide.y) / w, SLACK / 2),
      (close.x - wide.x) / w + most((close.wantX - close.x) / w, SLACK / 2 / fine),
      (close.y - wide.y) / w + most((close.wantY - close.y) / w, SLACK / 2 / fine),
    );
    this.movers = scene.children.filter((o) => o !== leaves && !still.includes(o));
    this.stock!([light], root as THREE.Scene, cam);
    root.children = [];
  }
  // three.js asks these in turn: how many parts, where they are, and what each one looks at
  override getViewportCount() {
    return this.fine > 1 ? 2 : 1;
  }
  override updateMatrices() {}
  private view(i: number) {
    return this.fine > 1 && !i ? this.close : this.wide;
  }
  override getCamera(i = 0) {
    return this.view(i).cam;
  }
  override getFrustum(i = 0) {
    const v = this.view(i);
    // the last thing asked before it draws a part, so this is where to say what is in it
    this.root.children = v === this.close && this.swayed ? [...this.movers, this.leaves!] : this.movers;
    return v.frustum;
  }
  override getViewport(i: number) {
    return this.fine > 1 && !i ? RIGHT : LEFT;
  }
}
/** Gives a detailed thing a coarse one that throws its shadow. */
export function shadeOnly<T extends THREE.Object3D>(o: T): T {
  o.layers.set(SUN_ONLY);
  o.castShadow = true;
  return o;
}

/** For the shaders: reads whichever half is right for a place `c` of the wide one, and fades from one to the other. */
export const SUN_SHADOW = /* glsl */ `
// Whether shadows may begin right at the foot of things, in the sharp half and in the wide one: on the ground, which is not
// in the picture itself, and on what is thick enough not to be taken for its own underside.
#ifdef SUN_GROUND
  vec2 sunSink = vec2( 1. );
#else
  vec2 sunSink = vec2( 0. );
#endif
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
  /** middle of the sharp half within the wide one, and how many times sharper it is; 0: not known */
  uniform vec4 uSunFine;
  /** where one stands within the wide half, and where one looks: they fade evenly around these */
  uniform vec4 uSunMid;
  // The edge of a shadow is softened without any grain, as the graphics card can average four texels in one look.
  // part: where in the picture this half begins, and how wide it is.
  #ifdef SUN_QUICK
    // a cubic spline over four by four texels from four looks: enough for leaves and blades
    float sunTaps( sampler2DShadow map, vec3 at, vec2 size, vec2 part ) {
      vec2 texel = 1. / size, p = at.xy * size - .5, b = floor( p ) + .5, f = p + .5 - b, g = 1. - f, a = g * g * g, d = f * f * f,
        w = ( a + 4. - 6. * f * f + 3. * d ) / 6., lo = ( 4. - 6. * f * f + 3. * d ) / ( 6. * w ) - 1., hi = d / ( 6. * ( 1. - w ) ) + 1.;
      vec2 x = clamp( ( b.x + vec2( lo.x, hi.x ) ) * texel.x, texel.x, 1. - texel.x ) * part.y + part.x, y = ( b.y + vec2( lo.y, hi.y ) ) * texel.y;
      return mix(
        mix( textureLod( map, vec3( x.y, y.y, at.z ), 0. ), textureLod( map, vec3( x.x, y.y, at.z ), 0. ), w.x ),
        mix( textureLod( map, vec3( x.y, y.x, at.z ), 0. ), textureLod( map, vec3( x.x, y.x, at.z ), 0. ), w.x ), w.y );
    }
  #else
    // a tent five texels wide from nine looks
    float sunTaps( sampler2DShadow map, vec3 at, vec2 size, vec2 part ) {
      vec2 texel = 1. / size, p = at.xy * size, b = floor( p + .5 ), f = p + .5 - b; b -= .5;
      vec3 u = vec3( 4. - 3. * f.x, 7., 1. + 3. * f.x ), v = vec3( 4. - 3. * f.y, 7., 1. + 3. * f.y ),
        x = b.x + vec3( ( 3. - 2. * f.x ) / u.x - 2., ( 3. + f.x ) / 7., f.x / u.z + 2. ),
        y = ( b.y + vec3( ( 3. - 2. * f.y ) / v.x - 2., ( 3. + f.y ) / 7., f.y / v.z + 2. ) ) * texel.y;
      x = clamp( x * texel.x, texel.x, 1. - texel.x ) * part.y + part.x;
      return dot( v, vec3(
        dot( u, vec3( textureLod( map, vec3( x.x, y.x, at.z ), 0. ), textureLod( map, vec3( x.y, y.x, at.z ), 0. ), textureLod( map, vec3( x.z, y.x, at.z ), 0. ) ) ),
        dot( u, vec3( textureLod( map, vec3( x.x, y.y, at.z ), 0. ), textureLod( map, vec3( x.y, y.y, at.z ), 0. ), textureLod( map, vec3( x.z, y.y, at.z ), 0. ) ) ),
        dot( u, vec3( textureLod( map, vec3( x.x, y.z, at.z ), 0. ), textureLod( map, vec3( x.y, y.z, at.z ), 0. ), textureLod( map, vec3( x.z, y.z, at.z ), 0. ) ) ) ) ) / 144.;
    }
  #endif
  float sunShadow( sampler2DShadow map, DirectionalLightShadow l, vec4 c ) {
    vec2 texel = 1. / l.shadowMapSize, slack = mix( l.shadowBias * vec2( .12, 1. ), vec2( 7.5e-5, 1.12e-4 ), sunSink );
    vec4 w = c + vec4( 0., .75 * texel.y * sunSink.y, 0., 0. );
    vec2 o = c.xy - .5, q = abs( o - uSunMid.xy ), e = abs( o - uSunMid.zw ) * uSunFine.z;
    // towards the border they fade into the one shadow picture of the whole valley, see farSun
    float gone = smoothstep( ${(0.5 * (1 - SLACK) * 0.88).toFixed(4)}, ${(0.5 * (1 - SLACK) * 0.985).toFixed(4)}, max( q.x, q.y ) );
    if ( gone == 1. || c.z > 1. ) return 1.;
    if ( l.shadowIntensity < 1.5 ) return mix( sunTaps( map, vec3( w.xy, c.z + slack.y ), l.shadowMapSize, vec2( 0., 1. ) ), 1., gone );
    float k = uSunFine.z < 1.5 ? 1. : smoothstep( ${(0.5 * (1 - SLACK) * 0.82).toFixed(4)}, ${(0.5 * (1 - SLACK) * 0.97).toFixed(4)}, max( e.x, e.y ) ), s = 0.;
    if ( k < 1. ) s += ( 1. - k ) * sunTaps( map, vec3( ( o - uSunFine.xy ) * uSunFine.z + .5, c.z + slack.x ), l.shadowMapSize, vec2( .5 ) );
    if ( k > 0. ) s += k * sunTaps( map, vec3( w.xy, c.z + slack.y ), l.shadowMapSize, vec2( 0., .5 ) );
    return mix( s, 1., gone );
  }
#endif
`;
