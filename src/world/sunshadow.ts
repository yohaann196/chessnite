import * as THREE from 'three';
import { farU } from './light';

const BACK = 200,
  DEEP = 420,
  /** the wide picture may be this old, in milliseconds */ AGE = 20;
const _m = new THREE.Matrix4(),
  _r = new THREE.Vector3(),
  _u = new THREE.Vector3(),
  _p = new THREE.Vector3();

/** One square of the valley as the sun sees it. */
class View {
  readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, DEEP);
  readonly frustum = new THREE.Frustum();
  /** its middle, across and up */ x = 0;
  y = 0;
  /**
   * Look at this point from the sun, moving in whole texels so that edges do not crawl. They are counted from `home`, a
   * place nearby: counted from the middle of the map, all of them would slide along as the sun moves.
   */
  aim(p: THREE.Vector3, home: THREE.Vector3, sun: THREE.Vector3, reach: number, size: number) {
    const c = this.cam,
      t = (2 * reach) / size,
      snap = (axis: THREE.Vector3) => home.dot(axis) + Math.round((p.dot(axis) - home.dot(axis)) / t) * t;
    _r.set(0, 1, 0).cross(sun).normalize();
    _u.crossVectors(sun, _r);
    this.x = snap(_r);
    this.y = snap(_u);
    if (c.right !== reach) {
      c.left = c.bottom = -reach;
      c.right = c.top = reach;
    }
    c.updateProjectionMatrix();
    c.position
      .set(0, 0, 0)
      .addScaledVector(_r, this.x)
      .addScaledVector(_u, this.y)
      .addScaledVector(sun, p.dot(sun) + BACK);
    c.quaternion.setFromRotationMatrix(_m.makeBasis(_r, _u, sun));
    c.updateMatrixWorld(true);
    this.frustum.setFromProjectionMatrix(
      _m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse),
      c.coordinateSystem,
      c.reversedDepth,
    );
  }
}
/**
 * The sun's shadows: one picture, two halves. On the left everything far and wide, on the right the ground in front of the
 * camera, `fine` times as sharp. The wide half changes little, so at high frame rates it is not drawn every time; that
 * pays for the other one.
 */
export class SunShadow extends THREE.LightShadow<THREE.OrthographicCamera> {
  readonly isDirectionalLightShadow = true;
  /** metres from the middle of the wide half to its edge */ reach = 64;
  private wide: View;
  private close = new View();
  private sun = new THREE.Vector3(0, 1, 0);
  /** the sun as it was when the wide half was drawn; both halves must agree on it */
  private drawnSun = new THREE.Vector3();
  private home = new THREE.Vector3(1e6, 0, 0);
  private far = new THREE.Vector3();
  private near = new THREE.Vector3();
  private time = -1e9;
  private drawn: THREE.WebGLRenderTarget | null = null;
  private both = true;
  constructor() {
    const v = new View();
    super(v.cam);
    this.wide = v;
  }
  /** How many times sharper the near half is; 1: there is none. The shader finds this in what three.js calls the intensity. */
  get fine() {
    return this.intensity;
  }
  set fine(k: number) {
    this.intensity = k;
    this._frame.set(k > 1 ? 2 : 1, 1);
    this.drawn = null;
    farU.uSunFine.value.set(0, 0, 0, 0);
  }
  private get _frame() {
    return (this as unknown as { _frameExtents: THREE.Vector2 })._frameExtents;
  }
  /** What to look at in the next picture. */
  aim(sun: THREE.Vector3, far: THREE.Vector3, near: THREE.Vector3) {
    this.sun.copy(sun);
    this.far.copy(far);
    this.near.copy(near);
    if (this.home.distanceTo(far) > 40) this.home.copy(far);
  }
  // three.js asks these in turn while it draws shadows: how many parts, where they are, and what each one looks at
  override getViewportCount() {
    const now = performance.now(),
      { map, fine } = this;
    this.both = fine <= 1 || map !== this.drawn || now - this.time > AGE || this.sun.dot(this.drawnSun) < 0.99999;
    if (map) {
      // the wide half stays as it was drawn last
      const w = this.mapSize.x;
      map.scissorTest = !this.both;
      map.scissor.set(w, 0, w, this.mapSize.y);
      if (this.both) this.drawn = map as THREE.WebGLRenderTarget;
    }
    if (this.both) this.time = now;
    return fine > 1 && this.both ? 2 : 1;
  }
  override updateMatrices() {
    const { fine, reach, wide, close, home, drawnSun: sun } = this,
      size = this.mapSize.x;
    if (this.both) {
      sun.copy(this.sun);
      wide.aim(this.far, home, sun, reach, size);
      this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      this.matrix.multiply(wide.cam.projectionMatrix).multiply(wide.cam.matrixWorldInverse);
    }
    if (fine <= 1) return;
    // both look from the same height, so that a depth means the same in either half
    _p.copy(this.near).addScaledVector(sun, wide.cam.position.dot(sun) - BACK - this.near.dot(sun));
    close.aim(_p, home, sun, reach / fine, size);
    farU.uSunFine.value.set((close.x - wide.x) / (2 * reach), (close.y - wide.y) / (2 * reach), fine, 0);
  }
  private view(i: number) {
    return this.fine > 1 && !i ? this.close : this.wide;
  }
  override getCamera(i = 0) {
    return this.view(i).cam;
  }
  override getFrustum(i = 0) {
    return this.view(i).frustum;
  }
  override getViewport(i: number) {
    return this.fine > 1 && !i ? RIGHT : LEFT;
  }
}
const LEFT = new THREE.Vector4(0, 0, 1, 1),
  RIGHT = new THREE.Vector4(1, 0, 1, 1);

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
    vec2 texel = 1. / l.shadowMapSize, slack = mix( l.shadowBias * vec2( .12, 1. ), vec2( 1e-4, 1.5e-4 ), sunSink );
    vec4 w = c + vec4( 0., .75 * texel.y * sunSink.y, 0., 0. );
    vec2 o = c.xy - .5, q = abs( o ), e = abs( o - uSunFine.xy ) * 2. * uSunFine.z;
    // towards the border they fade into the one shadow picture of the whole valley, see farSun
    float gone = smoothstep( .44, .493, max( q.x, q.y ) );
    if ( gone == 1. || c.z > 1. ) return 1.;
    if ( l.shadowIntensity < 1.5 ) return mix( sunTaps( map, vec3( w.xy, c.z + slack.y ), l.shadowMapSize, vec2( 0., 1. ) ), 1., gone );
    float k = uSunFine.z < 1.5 ? 1. : smoothstep( .82, .97, max( e.x, e.y ) ), s = 0.;
    if ( k < 1. ) s += ( 1. - k ) * sunTaps( map, vec3( ( o - uSunFine.xy ) * uSunFine.z + .5, c.z + slack.x ), l.shadowMapSize, vec2( .5 ) );
    if ( k > 0. ) s += k * sunTaps( map, vec3( w.xy, c.z + slack.y ), l.shadowMapSize, vec2( 0., .5 ) );
    return mix( s, 1., gone );
  }
#endif
`;
