// How much worse the coarser shapes of things look than the finest one: both are drawn at several distances and the
// pictures compared. Run by tools/scenery/levels.mjs, which works out from it where which shape is worth its price.
import * as THREE from 'three';
import { loadPack, picture } from '../src/core/assets';
import { Renderer } from '../src/core/renderer';
import { installFog } from '../src/world/fog';
import { noiseTexture } from '../src/world/noise';
import { Sky, SKY_IDS } from '../src/world/sky';
import { loadSurfaces, surfaceMaterial } from '../src/world/surfaces';

/** a metre at a distance of one metre is so many pixels wide */
const LENS = 1000,
  MOST = 360,
  /** round the thing, and up */ VIEWS = [
    [0.5, 0.05],
    [2.7, 0.05],
    [4.5, 0.42],
  ];
installFog();
const r = new Renderer(document.createElement('canvas')),
  { gl } = r,
  noise = noiseTexture(),
  photos: Record<string, THREE.Texture> = {};
await Promise.all([loadSurfaces(), ...SKY_IDS.map(async (id) => (photos[id] = await picture(`sky/${id}.webp`, false)))]);
const sky = new Sky(photos, noise, 0),
  scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(40, 1, 0.1, 2000),
  mat = surfaceMaterial(noise),
  thing = new THREE.Mesh(new THREE.BufferGeometry(), mat);
gl.shadowMap.enabled = false;
gl.autoClear = true;
gl.setClearColor('#5a6068', 0);
scene.fog = sky.fog;
sky.fog.density = 0;
sky.setHour(11);
scene.add(thing, sky.sun, sky.sun.target);
sky.environment(gl, scene, true);
const big = new THREE.WebGLRenderTarget(MOST * 2, MOST * 2, { type: THREE.HalfFloatType, samples: 0 }),
  small = new THREE.WebGLRenderTarget(MOST, MOST),
  quad = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { t: { value: big.texture }, e: { value: sky.exposure } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D t; uniform float e; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2; vec4 s = vec4(0.);
        for (int i = 0; i < 4; i++) { vec4 c = texelFetch(t, p + ivec2(i & 1, i >> 1), 0); c.rgb *= e; s += vec4(pow(c.rgb / (c.rgb + .6), vec3(1. / 2.2)), c.a); } gl_FragColor = s / 4.; }`,
      depthTest: false,
    }),
  ),
  eye = new THREE.Camera(),
  flat = new THREE.Scene().add(quad);
flat.children[0].frustumCulled = false;
function draw(g: THREE.BufferGeometry, n: number, out: Uint8Array) {
  thing.geometry = g;
  big.viewport.set(0, 0, n * 2, n * 2);
  big.scissor.set(0, 0, n * 2, n * 2);
  big.scissorTest = true;
  gl.setRenderTarget(big);
  gl.render(scene, cam);
  small.viewport.set(0, 0, n, n);
  gl.setRenderTarget(small);
  gl.render(flat, eye);
  gl.readRenderTargetPixels(small, 0, 0, n, n, out);
}
const packs = await Promise.all(['structures', 'nature'].map((n) => loadPack(`world/${n}.bin`))),
  entries = new Map([...packs[1].entries, ...packs[0].entries]),
  fine = new Uint8Array(MOST * MOST * 4),
  rough = new Uint8Array(MOST * MOST * 4);
/** Draws a level and the finest shape from three sides: by how much they differ, and how many pixels they cover. */
function compare(name: string, level: number, away: number) {
  const e = entries.get(name)!,
    s = e.meshes[0].boundingSphere!,
    n = Math.min(MOST, Math.ceil(((2.1 * s.radius) / Math.sqrt(Math.max(away * away - s.radius * s.radius, 1))) * LENS) + 6);
  cam.fov = (Math.atan(n / 2 / LENS) * 360) / Math.PI;
  cam.updateProjectionMatrix();
  let sum = 0,
    all = 0;
  for (const [yaw, up] of VIEWS) {
    cam.position
      .set(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up))
      .multiplyScalar(away)
      .add(s.center);
    cam.lookAt(s.center);
    draw(e.meshes[0], n, fine);
    draw(e.meshes[level], n, rough);
    for (let i = 0; i < n * n * 4; i += 4) {
      if (!fine[i + 3] && !rough[i + 3]) continue;
      const [d, f, g, h] = [0, 1, 2, 3].map((c) => fine[i + c] - rough[i + c]);
      all++;
      // a mast that is gone is seen sooner than a wall that is darker
      sum += (d * d + f * f + g * g) / 3 + h * h * 0.2;
    }
  }
  return { off: sum / Math.max(1, all), pixels: all / VIEWS.length };
}
/** Everything there is to know about one thing: its faces, and how much each level is off at some distances. */
function measure(name: string) {
  const e = entries.get(name)!,
    r = e.meshes[0].boundingSphere!.radius,
    away = [1, 1.6, 2.6, 4.2, 7].map((k) => Math.max(5, (2.1 * r * LENS * k) / MOST)),
    faces = e.meshes.map((g) => g.index!.count / 3),
    seen = faces.slice(1).map((_, i) => away.map((d) => compare(name, i + 1, d)));
  e.rest();
  return {
    size: r,
    faces,
    away,
    pixels: seen[0].map((c) => Math.round(c.pixels)),
    off: seen.map((l) => l.map((c) => +c.off.toFixed(1))),
  };
}
Object.assign(globalThis, {
  measure,
  names: [...entries].filter(([, e]) => e.from.meshes.length > 1 && !e.from.leaves.length).map(([n]) => n),
  ready: true,
});
