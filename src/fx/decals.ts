import * as THREE from 'three';

/** What bullets and blasts leave on walls. */
export const HOLE = { stone: [0, 1], metal: [2], wood: [3], soot: [4, 5], earth: [6], crack: [7] } as const;
export type HoleId = keyof typeof HOLE;
const N = 220,
  m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  s = new THREE.Vector3(),
  p = new THREE.Vector3(),
  Z = new THREE.Vector3(0, 0, 1);

/** Marks on walls. They darken or brighten what is behind them, so sun, shade and haze stay right without any light of their own. */
export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private cell: THREE.InstancedBufferAttribute;
  private next = 0;
  private born = new Float32Array(N).fill(-1e6);
  private time = 0;
  private swept = 0;
  constructor(map: THREE.Texture) {
    const g = new THREE.PlaneGeometry(1, 1);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
    g.setAttribute('aCell', this.cell);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcColorFactor,
      uniforms: { uMap: { value: map } },
      vertexShader: /* glsl */ `attribute vec2 aCell; varying vec2 vUv; varying float vA; void main() { vUv = (vec2(mod(aCell.x, 4.), 1. - floor(aCell.x / 4.)) + uv * .99 + .005) / vec2(4., 2.); vA = aCell.y; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); vA *= smoothstep(90., 60., gl_Position.w); }`,
      fragmentShader: /* glsl */ `uniform sampler2D uMap; varying vec2 vUv; varying float vA; void main() { gl_FragColor = vec4(vec3(mix(.5, texture2D(uMap, vUv).r, vA)), 1.); }`,
    });
    this.mesh = new THREE.InstancedMesh(g, m, N);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.count = 0;
    this.mesh.visible = false;
  }
  add(id: HoleId, at: THREE.Vector3, n: THREE.Vector3, size: number, turn = Math.random() * 6.283) {
    const i = this.next,
      cells = HOLE[id];
    this.next = (i + 1) % N;
    // a wall's own up stays up, so that wood tears along the grain
    q.setFromUnitVectors(Z, n);
    if (id !== 'wood') q.multiply(q2.setFromAxisAngle(Z, turn));
    m4.compose(p.copy(at).addScaledVector(n, 0.006), q, s.set(size, size, 1));
    this.mesh.setMatrixAt(i, m4);
    this.cell.setXY(i, cells[Math.floor(Math.random() * cells.length)], 1);
    this.born[i] = this.time;
    this.mesh.count = Math.max(this.mesh.count, i + 1);
    this.mesh.visible = true;
    this.mesh.instanceMatrix.needsUpdate = this.cell.needsUpdate = true;
  }
  /** Something fell down: what was on it goes too. */
  wipe(at: THREE.Vector3, r: number) {
    for (let i = 0; i < this.mesh.count; i++) {
      this.mesh.getMatrixAt(i, m4);
      if (p.setFromMatrixPosition(m4).distanceToSquared(at) < r * r) this.cell.setXY(i, 0, 0);
    }
    this.cell.needsUpdate = true;
  }
  update(dt: number) {
    this.time += dt;
    if (this.time - this.swept < 0.5) return;
    this.swept = this.time;
    for (let i = 0; i < this.mesh.count; i++) {
      const a = Math.min(1, Math.max(0, 1 - (this.time - this.born[i] - 40) / 8));
      if (a < 1 && this.cell.getY(i) > 0) {
        this.cell.setY(i, a);
        this.cell.needsUpdate = true;
      }
    }
  }
  clear() {
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.next = 0;
  }
}
