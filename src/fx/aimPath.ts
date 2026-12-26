import * as THREE from 'three';

const N = 72;
const m = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  s = new THREE.Vector3(),
  p = new THREE.Vector3();
/** Dotted preview of where the next shot will travel. */
export class AimPath {
  readonly mesh: THREE.InstancedMesh;
  private mat: THREE.MeshBasicMaterial;
  private phase = 0;
  constructor() {
    this.mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), this.mat, N);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 19;
  }
  show(paths: THREE.Vector3[][], color: string, alpha: number, cam: THREE.Vector3, dt: number, max = 70) {
    this.phase = (this.phase + dt * 5) % 1;
    this.mat.color.set(color).multiplyScalar(1.5);
    this.mat.opacity = alpha;
    let n = 0;
    const per = Math.floor(N / Math.max(1, paths.length));
    for (const pts of paths) {
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
      len = Math.min(len, max);
      const gap = Math.max(0.55, len / per);
      let at = gap * (this.phase + 0.6),
        seg = 0,
        acc = 0,
        used = 0;
      while (at < len && used < per && n < N) {
        while (seg < pts.length - 1 && acc + pts[seg + 1].distanceTo(pts[seg]) < at) {
          acc += pts[seg + 1].distanceTo(pts[seg]);
          seg++;
        }
        if (seg >= pts.length - 1) break;
        const l = pts[seg + 1].distanceTo(pts[seg]);
        p.lerpVectors(pts[seg], pts[seg + 1], (at - acc) / l);
        const r = Math.max(0.018, cam.distanceTo(p) * 0.0032) * Math.min(1, at / 2.5);
        m.compose(p, q, s.setScalar(r));
        this.mesh.setMatrixAt(n++, m);
        used++;
        at += gap;
      }
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide() {
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
}
