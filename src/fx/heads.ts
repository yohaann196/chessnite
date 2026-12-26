import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ShotStyle } from '../data/skins';
import type { GearLibrary } from '../actors/gear';
import { withFog } from '../world/fog';

const CAP = 96;
const strip = (g: THREE.BufferGeometry) => {
  let q = g.index ? g.toNonIndexed() : g;
  q = q.clone();
  for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
  if (!q.attributes.normal) q.computeVertexNormals();
  return q;
};
const star = (n: number, r0: number, r1: number, d: number) => {
  const s = new THREE.Shape();
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2,
      r = i % 2 ? r1 : r0;
    s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 1 });
  g.translate(0, 0, -d / 2);
  return g;
};
/** A chess piece flying head first. */
const man = (g: THREE.BufferGeometry, len: number) => {
  const q = strip(g);
  q.computeBoundingBox();
  const b = q.boundingBox!,
    h = b.max.y - b.min.y;
  q.translate(0, -(b.min.y + h * 0.5), 0);
  q.scale(len / h, len / h, len / h);
  q.rotateX(Math.PI / 2);
  return q;
};

/** The solid, glowing middle of every projectile, instanced per style. */
export class ShotHeads {
  readonly group = new THREE.Group();
  private meshes = new Map<
    ShotStyle,
    { m: THREE.InstancedMesh; c1: THREE.InstancedBufferAttribute; c2: THREE.InstancedBufferAttribute; n: number }
  >();
  private c = new THREE.Color();
  private mat: THREE.ShaderMaterial;
  constructor(gear: GearLibrary) {
    const sphere = (r: number, d = 2) => new THREE.IcosahedronGeometry(r, d);
    const C = gear.chessmen;
    const bee = mergeGeometries([
      strip(new THREE.SphereGeometry(0.1, 8, 6).scale(1, 0.9, 1.5)),
      strip(new THREE.CircleGeometry(0.13, 8).rotateX(-1.2).translate(0.11, 0.1, -0.02)),
      strip(new THREE.CircleGeometry(0.13, 8).rotateX(-1.2).translate(-0.11, 0.1, -0.02)),
    ])!;
    const G: Partial<Record<ShotStyle, THREE.BufferGeometry>> = {
      bolt: man(C.pawn_low, 0.62),
      lance: man(C.knight_low, 0.8),
      light: man(C.bishop_low, 0.72),
      ball: man(C.rook_low, 0.95),
      royal: man(C.queen_low, 0.72),
      pellet: sphere(0.13, 1),
      shuriken: star(4, 0.3, 0.09, 0.03).rotateX(Math.PI / 2),
      coin: new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18).rotateZ(Math.PI / 2),
      ice: new THREE.OctahedronGeometry(0.2).scale(0.7, 0.7, 2.2),
      icicle: new THREE.ConeGeometry(0.12, 0.8, 5).rotateX(Math.PI / 2),
      spark: new THREE.OctahedronGeometry(0.17, 0).scale(1, 1, 2),
      fire: sphere(0.24),
      toxin: sphere(0.2),
      glass: new THREE.CylinderGeometry(0.17, 0.17, 0.42, 3).rotateX(Math.PI / 2),
      void: sphere(0.24),
      sand: sphere(0.3, 0),
      magma: sphere(0.32, 0),
      bee,
      star: star(5, 0.32, 0.14, 0.08),
      sun: sphere(0.3),
      shock: sphere(0.2),
      bone: sphere(0.2),
      note: sphere(0.2),
      laser: sphere(0.1),
    };
    this.mat = new THREE.ShaderMaterial({
      fog: true,
      side: THREE.DoubleSide,
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      vertexShader: /* glsl */ `attribute vec3 aC1, aC2; varying vec3 vN, vV, c1, c2;\n#include <fog_pars_vertex>\nvoid main() { vec4 mvPosition = viewMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(viewMatrix) * mat3(instanceMatrix) * normal); vV = -normalize(mvPosition.xyz); c1 = aC1; c2 = aC2; gl_Position = projectionMatrix * mvPosition;\n#ifdef USE_FOG\n vFogView = mvPosition.xyz;\n#endif\n }`,
      fragmentShader: /* glsl */ `varying vec3 vN, vV, c1, c2;\n#include <common>\n#include <fog_pars_fragment>\nvoid main() { float f = abs(dot(normalize(vN), normalize(vV))); vec3 c = mix(c1 * 2.1, mix(c1, c2, .75) * 1.5, smoothstep(.25, .85, f)); c *= .75 + .35 * smoothstep(-.4, .8, normalize(vN).y); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`,
    });
    withFog(this.mat);
    for (const [k, g] of Object.entries(G) as [ShotStyle, THREE.BufferGeometry][]) {
      const m = new THREE.InstancedMesh(strip(g), this.mat, CAP);
      m.frustumCulled = false;
      m.count = 0;
      const c1 = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3),
        c2 = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
      m.geometry.setAttribute('aC1', c1);
      m.geometry.setAttribute('aC2', c2);
      this.meshes.set(k, { m, c1, c2, n: 0 });
      this.group.add(m);
    }
  }
  begin() {
    for (const e of this.meshes.values()) e.n = 0;
  }
  put(style: ShotStyle, mtx: THREE.Matrix4, color: string, color2: string) {
    const e = this.meshes.get(style);
    if (!e || e.n >= CAP) return;
    e.m.setMatrixAt(e.n, mtx);
    this.c.set(color);
    e.c1.setXYZ(e.n, this.c.r, this.c.g, this.c.b);
    this.c.set(color2);
    e.c2.setXYZ(e.n, this.c.r, this.c.g, this.c.b);
    e.n++;
  }
  end() {
    for (const e of this.meshes.values()) {
      e.m.count = e.n;
      e.m.visible = e.n > 0;
      if (e.n) {
        e.m.instanceMatrix.needsUpdate = true;
        e.c1.needsUpdate = true;
        e.c2.needsUpdate = true;
      }
    }
  }
}
