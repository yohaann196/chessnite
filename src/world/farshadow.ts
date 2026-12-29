import * as THREE from 'three';
import type { Heightfield } from './heightfield';
import { farU } from './light';
import type { Scenery } from './scenery';

const HALF = 420;
/**
 * One shadow picture of the whole valley from the sun, for everything beyond the reach of the finer shadows round the
 * player: hills, woods, castles. Drawn when the world is made and whenever the sun has moved on.
 */
export class FarShadow {
  private target: THREE.WebGLRenderTarget;
  private cam = new THREE.OrthographicCamera();
  private dir = new THREE.Vector3();
  private ground: THREE.Mesh;
  private plain = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  private range = 1;
  private ext = new THREE.Vector2();
  constructor(
    f: Heightfield,
    readonly size: number,
  ) {
    const t = new THREE.DepthTexture(size, size, THREE.UnsignedShortType);
    t.compareFunction = THREE.LessEqualCompare;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    this.target = new THREE.WebGLRenderTarget(size, size, { format: THREE.RedFormat, depthTexture: t, generateMipmaps: false });
    const step = size > 1024 ? 2 : 4,
      n = (HALF * 2) / step + 1,
      p = new Float32Array(n * n * 3),
      ix = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0, q = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = i * step - HALF,
          z = j * step - HALF;
        p[q++] = x;
        p[q++] = f.at(x, z) - 0.35;
        p[q++] = z;
      }
    for (let j = 0, q = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i;
        ix.set([a, a + n + 1, a + 1, a, a + n, a + n + 1], q);
        q += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.ground = new THREE.Mesh(g, this.plain);
    this.ground.frustumCulled = false;
  }
  /** Draw it again if the sun stands elsewhere now. */
  update(gl: THREE.WebGLRenderer, sun: THREE.Vector3, scenery: Scenery, force = false) {
    if (!force && this.dir.dot(sun) > 0.9999) return false;
    this.dir.copy(sun);
    const c = this.cam,
      R = new THREE.Vector3(0, 1, 0).cross(sun).normalize(),
      U = new THREE.Vector3().crossVectors(sun, R),
      lo = new THREE.Vector3(1e9, 1e9, 1e9),
      hi = new THREE.Vector3(-1e9, -1e9, -1e9),
      v = new THREE.Vector3(),
      w = new THREE.Vector3();
    for (const x of [-HALF, HALF])
      for (const y of [-3, 122])
        for (const z of [-HALF, HALF]) {
          v.set(x, y, z);
          w.set(v.dot(R), v.dot(U), v.dot(sun));
          lo.min(w);
          hi.max(w);
        }
    this.range = hi.z - lo.z + 4;
    this.ext.set(hi.x - lo.x, hi.y - lo.y);
    c.position
      .set(0, 0, 0)
      .addScaledVector(R, (lo.x + hi.x) / 2)
      .addScaledVector(U, (lo.y + hi.y) / 2)
      .addScaledVector(sun, hi.z + 2);
    c.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(R, U, sun));
    c.left = -this.ext.x / 2;
    c.right = this.ext.x / 2;
    c.bottom = -this.ext.y / 2;
    c.top = this.ext.y / 2;
    c.near = 0;
    c.far = this.range;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    farU.uFarMat.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    farU.uFarBias.value.set(9 / this.range, 1.1 / this.range, 1 / this.size);
    const old = gl.getRenderTarget(),
      auto = gl.autoClear,
      sh = gl.shadowMap.enabled;
    farU.uFarMap.value = null;
    gl.shadowMap.enabled = false;
    gl.setRenderTarget(this.target);
    gl.autoClear = false;
    gl.clear();
    gl.render(this.ground, c);
    scenery.fromAfar(this.plain, (o) => gl.render(o, c));
    gl.setRenderTarget(old);
    gl.autoClear = auto;
    gl.shadowMap.enabled = sh;
    farU.uFarMap.value = this.target.depthTexture;
    return true;
  }
  /** Tell the shaders where the finer shadows are: a square of 2 r round this point. */
  finer(p: THREE.Vector3, r: number) {
    const u = p.clone().applyMatrix4(farU.uFarMat.value);
    farU.uFarNear.value.set(u.x, u.y, Math.max(1e-6, r / this.ext.x), Math.max(1e-6, r / this.ext.y));
  }
  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.ground.geometry.dispose();
  }
}
