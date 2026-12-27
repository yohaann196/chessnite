import * as THREE from 'three';
import { fbm, lerp, noise, smooth, TERRAIN } from '../data/world';
import { withFog } from './fog';
import type { Heightfield } from './heightfield';
import { SURFACE, surfU } from './surfaces';

/** How far beyond the edge of the land each ring of corners lies. */
const OUT = [-16, 0, 12, 28, 50, 80, 118, 165, 220, 285, 360, 450, 560, 690, 850, 1040, 1270, 1540, 1860, 2240, 2700];
const SIDE = 96;

/** The ranges behind the ranges: nobody ever gets there, but from the air and from the peaks they are what closes the view. */
export function farRing(field: Heightfield) {
  const H = TERRAIN / 2 - 1,
    n = SIDE * 4,
    pos = new Float32Array((n + 1) * OUT.length * 3),
    idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = Math.floor(i / SIDE) % 4,
      t = ((i % SIDE) / SIDE) * 2 - 1,
      [ex, ez] = s === 0 ? [t, -1] : s === 1 ? [1, t] : s === 2 ? [-t, 1] : [-1, -t],
      edge = field.at(ex * H, ez * H);
    for (let j = 0; j < OUT.length; j++) {
      const d = OUT[j],
        k = 1 + d / H,
        // corners of the square are rounded off with the distance
        r = lerp(1, 1 / Math.max(1, Math.hypot(ex, ez) * 0.86), smooth(0, 1400, d)),
        x = ex * H * k * r,
        z = ez * H * k * r,
        big = 1 - Math.abs(fbm(noise.warp, x * 0.00105 + 3, z * 0.00105 - 8, 4, 0.48)),
        mid = 1 - Math.abs(fbm(noise.patch, x * 0.0042, z * 0.0042 + 5, 3, 0.5)),
        far = lerp(96, 170, smooth(0, 1500, d)) + lerp(60, 520, smooth(60, 1700, d)) * (big ** 3 - 0.22) + 60 * (mid * mid - 0.5) * smooth(2200, 260, d);
      let y = d <= 0 ? edge : lerp(edge, Math.max(30, far), smooth(0, 170, d));
      if (d < 0) y = field.at(ex * (H + d), ez * (H + d)) - 9;
      pos.set([x, y, z], (i * OUT.length + j) * 3);
      if (i < n && j < OUT.length - 1) {
        const a = i * OUT.length + j,
          b = a + OUT.length;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, name: 'ring' });
  m.onBeforeCompile = (s) => {
    withFog(s);
    Object.assign(s.uniforms, surfU);
    s.vertexShader = `varying vec3 vRP, vRN;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRP = position; vRN = normal;');
    s.fragmentShader = `precision highp sampler2DArray;\nuniform sampler2DArray uSurfC, uSurfN;\nvarying vec3 vRP, vRN;\n${s.fragmentShader}`.replace(
      '#include <color_fragment>',
      /* glsl */ `
      vec3 rn = normalize(vRN), rw = pow(abs(rn), vec3(3.)); rw /= rw.x + rw.y + rw.z;
      vec3 rk = texture(uSurfC, vec3(vRP.zy / 46., ${SURFACE.cliff}.)).rgb * rw.x + texture(uSurfC, vec3(vRP.xz / 46., ${SURFACE.cliff}.)).rgb * rw.y + texture(uSurfC, vec3(vRP.xy / 46., ${SURFACE.cliff}.)).rgb * rw.z;
      rk = mix(vec3(dot(rk, vec3(.33))), rk, .3) * vec3(.96, 1., 1.05);
      vec3 rb = texture(uSurfC, vec3(vRP.xz / 310., ${SURFACE.rock}.)).rgb;
      float rg = dot(rb, vec3(.333)), wood = smoothstep(150., 70., vRP.y + (rg - .3) * 160.) * smoothstep(.55, .8, rn.y);
      float snow = smoothstep(150., 330., vRP.y + (rg - .3) * 260.) * smoothstep(.5, .78, rn.y + (rg - .3) * .8);
      diffuseColor.rgb = mix(rk * .92, vec3(.045, .06, .032) * (.6 + 1.6 * rg), wood);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .82, .87), snow);`,
    );
  };
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'ring';
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return mesh;
}
