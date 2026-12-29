// Look at buildings while writing them: /dev/kit.html?name=cottage&yaw=30&pitch=12&hour=12&lod=0
import * as THREE from 'three';
import { build, type Mesh } from '../tools/scenery/kit';
import { BUILDINGS } from '../tools/scenery/buildings';
import { installFog } from '../src/world/fog';
import { noiseTexture } from '../src/world/noise';
import { Sky, SKY_IDS } from '../src/world/sky';
import { loadSurfaces, SURFACE, surfaceMaterial } from '../src/world/surfaces';
import { loadLeaves, loadPack, picture } from '../src/core/assets';
import { leafDepthMaterial, leafMaterial } from '../src/world/materials';
import LEAFMEAN from '../src/data/leafmeans.json';
import { Renderer } from '../src/core/renderer';
import { QUALITY, type QualityId } from '../src/core/quality';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d);
installFog();
const canvas = document.createElement('canvas');
document.body.append(canvas);
const r = new Renderer(canvas, true),
  noise = noiseTexture(),
  photos: Record<string, THREE.Texture> = {};
await Promise.all([loadSurfaces(), ...SKY_IDS.map(async (id) => (photos[id] = await picture(`sky/${id}.webp`, false)))]);
const Q = QUALITY[(q.get('q') ?? 'high') as QualityId],
  sky = new Sky(photos, noise, Q.shadow),
  scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(num('fov', 40), innerWidth / innerHeight, 0.1, 2000),
  mat = surfaceMaterial(noise);
scene.fog = sky.fog;
sky.setHour(num('hour', 12));
const mask = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
mask.needsUpdate = true;
const geo = (m: Mesh) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  const c = new Float32Array((m.color.length / 3) * 4).fill(1);
  for (let i = 0; i < m.color.length / 3; i++) c.set(m.color.subarray(i * 3, i * 3 + 3), i * 4);
  g.setAttribute('color', new THREE.BufferAttribute(c, 4));
  g.setAttribute('_data', new THREE.BufferAttribute(m.data, 4));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  return g;
};
const names =
    q.get('name') === 'all'
      ? q.get('nature')
        ? Object.keys((await import('../src/data/nature.json')).default)
        : Object.keys(BUILDINGS)
      : (q.get('name') ?? 'cottage').split(','),
  sheet = q.get('sheet'),
  info: string[] = [],
  shown: THREE.Mesh[] = [];
const nature = q.get('nature') ? await loadPack('world/nature.bin') : null,
  leaves = nature ? await loadLeaves() : null,
  leafMat = leaves ? leafMaterial(leaves) : null,
  leafDepth = leaves ? leafDepthMaterial(leaves) : null;
/** trees, rocks and plants: ?nature=1&name=oak1&tint=6f8a3c&many=3 */
const grow = (n: string, x: number) => {
  const e = nature!.entries.get(n)!,
    l = Math.min(num('lod', 0), 2),
    top = new THREE.Group() as unknown as THREE.Mesh;
  let box: THREE.BufferGeometry | null = null;
  const white = (g: THREE.BufferGeometry) => g;
  for (let i = 0; i < num('many', 1); i++) {
    const a = i * 2.4,
      d = i === 0 ? 0 : num('gap', 3) * Math.sqrt(i);
    for (const [g, m] of [
      [e.meshes[l], mat],
      [e.leaves[l], leafMat!],
    ] as const) {
      if (!g) continue;
      const o = new THREE.Mesh(white(g), m);
      if (m === leafMat && q.get('tint')) {
        const c = new THREE.Color(`#${q.get('tint')}`),
          k = (LEAFMEAN.mean as Record<string, number[]>)[LEAFMEAN.list[g.attributes._data.getX(0)]],
          mm = leafMat!.clone();
        mm.onBeforeCompile = leafMat!.onBeforeCompile;
        mm.customProgramCacheKey = leafMat!.customProgramCacheKey;
        mm.color.setRGB(c.r / k[0], c.g / k[1], c.b / k[2]);
        o.material = mm;
      }
      if (m === leafMat) o.customDepthMaterial = leafDepth!;
      o.castShadow = o.receiveShadow = true;
      o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d);
      o.rotation.y = a * 1.7;
      top.add(o);
      box ??= g;
    }
  }
  info.push(`${n}: ${(e.meshes[l]?.index?.count ?? 0) / 3} + ${(e.leaves[l]?.index?.count ?? 0) / 3} triangles`);
  const b = new THREE.Box3().setFromObject(top);
  (top as unknown as { geometry: unknown }).geometry = { computeBoundingBox() {}, boundingBox: b, dispose() {} };
  top.position.x = x;
  scene.add(top);
  shown.push(top);
  return top;
};
const add = (n: string, x: number) => {
  // hedges and camouflage nets are in both packs
  const leafy = nature?.entries.has(n) ? grow(n, x) : null;
  if (leafy && !BUILDINGS[n]) return leafy;
  const t = performance.now(),
    d = BUILDINGS[n],
    b = build(n, d.plan, { seed: d.seed ?? 1, rays: num('rays', sheet ? 16 : 24), cell: d.cell, lods: num('lods', 3) }),
    ms = performance.now() - t,
    see = q.get('col') && b.col;
  info.push(
    `${n}: ${b.lods.map((l) => l.index.length / 3).join(' / ')} triangles, ${b.lods[0].pos.length / 3} corners, ${(b.col?.index.length ?? 0) / 3} solid, ${b.spots.length} spots, ${ms.toFixed(0)} ms`,
  );
  const m = new THREE.Mesh(
    see
      ? new THREE.BufferGeometry()
          .setAttribute('position', new THREE.BufferAttribute(b.col!.pos, 3))
          .setIndex(new THREE.BufferAttribute(b.col!.index, 1))
      : geo(b.lods[Math.min(num('lod', 0), b.lods.length - 1)]),
    see ? new THREE.MeshNormalMaterial({ side: THREE.DoubleSide, flatShading: true }) : mat,
  );
  m.position.x = x;
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  shown.push(m);
  return m;
};
if (!sheet) names.forEach((n, i) => add(n, (i - (names.length - 1) / 2) * num('gap', 14)));
// a lawn to stand on
const lawn = new THREE.BufferGeometry(),
  L = 90,
  px: number[] = [],
  uv: number[] = [];
for (const [x, z] of [
  [-L, L],
  [L, L],
  [L, -L],
  [-L, -L],
]) {
  px.push(x, 0, z);
  uv.push(x / 3, z / 3);
}
lawn.setAttribute('position', new THREE.Float32BufferAttribute(px, 3));
lawn.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
lawn.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
lawn.setAttribute('color', new THREE.Float32BufferAttribute(new Array(16).fill(1), 4));
const G = SURFACE[q.get('ground') ?? 'grass'];
lawn.setAttribute(
  '_data',
  new THREE.Float32BufferAttribute(
    [0, 1, 2, 3].flatMap(() => [G, 0, 255, 0]),
    4,
  ),
);
lawn.setIndex([0, 1, 2, 0, 2, 3]);
const lm = new THREE.Mesh(lawn, mat);
lm.receiveShadow = true;
scene.add(lm, sky.dome, sky.sun, sky.sun.target);
const yaw = (num('yaw', 28) * Math.PI) / 180,
  pitch = (num('pitch', 8) * Math.PI) / 180,
  look = new THREE.Vector3(num('x', 0), num('y', 2.6), num('z', 0));
const aim = (d: number, w: number, h: number) => {
  cam.aspect = w / h;
  cam.updateProjectionMatrix();
  cam.position.set(
    look.x + Math.sin(yaw) * Math.cos(pitch) * d,
    Math.max(0.3, look.y + Math.sin(pitch) * d),
    look.z + Math.cos(yaw) * Math.cos(pitch) * d,
  );
  cam.lookAt(look);
  cam.updateMatrixWorld();
  sky.follow(look, cam);
  r.exposure = sky.exposure * num('exp', 1);
  r.configure(Q, scene, cam, w, h);
  r.render(0.016);
  r.render(0.016);
};
sky.shadowRadius = num('sr', 24);
sky.shadow.fine = num('fine', Q.fine);
sky.sun.shadow.bias = num('bias', sky.sun.shadow.bias);
sky.sun.shadow.normalBias = num('nb', sky.sun.shadow.normalBias);
sky.environment(r.gl, scene, true);
if (sheet) {
  // sheet=columns: one picture of each
  const cols = Number(sheet),
    w = Math.floor(innerWidth / cols),
    h = Math.floor(w * num('ratio', 0.66)),
    out = document.createElement('canvas'),
    g = out.getContext('2d')!;
  out.width = innerWidth;
  out.height = Math.ceil(names.length / cols) * h;
  names.forEach((n, i) => {
    for (const m of shown.splice(0)) {
      scene.remove(m);
      m.geometry.dispose();
    }
    const m = add(n, 0);
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!;
    b.min.y = Math.max(0, b.min.y);
    const size = b.getSize(new THREE.Vector3());
    b.getCenter(look);
    sky.shadowRadius = Math.max(6, size.length() * 0.7);
    aim(
      (num('d', 1.45) * Math.max(size.y * 1.5, Math.hypot(size.x, size.z))) / (2 * Math.tan((cam.fov * Math.PI) / 360)) + size.z * 0.2,
      w,
      h,
    );
    g.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h, w, h);
    g.fillStyle = '#fff';
    g.font = '12px sans-serif';
    g.fillText(n, (i % cols) * w + 6, Math.floor(i / cols) * h + 16);
  });
  canvas.replaceWith(out);
} else aim(num('d', 17), innerWidth, innerHeight);
console.warn(info.join('\n'));
Object.assign(globalThis, { ready: true, sky, scene, aim });
