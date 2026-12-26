// Contact sheet for buildings, props and plants: /dev/world.html?names=cottage,shop&lod=0
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadLayers, loadLeafLayers, loadPack } from '../src/core/assets';
import { layerMaterial, leafMaterial, worldU } from '../src/world/materials';

const q = new URLSearchParams(location.search),
  cell = Number(q.get('cell') ?? 260),
  cols = Number(q.get('cols') ?? 6),
  lod = Number(q.get('lod') ?? 0);
async function main() {
  const [col, nr, lf, st, na] = await Promise.all([
    loadLayers('world/layers_color.webp', true),
    loadLayers('world/layers_nr.webp', false),
    loadLeafLayers('world/leaves.webp'),
    loadPack('world/structures.bin'),
    loadPack('world/nature.bin'),
  ]);
  const all = new Map([...st.entries, ...na.entries]);
  const names =
    q.get('names') === 'nature' ? [...na.entries.keys()] : q.get('names') === 'all' ? [...st.entries.keys()] : q.get('names')!.split(',');
  const rows = Math.ceil(names.length / cols),
    r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(cols * cell, rows * cell);
  document.body.append(r.domElement);
  r.setScissorTest(true);
  r.autoClear = false;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#7fa9cf');
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  const sun = new THREE.DirectionalLight('#fff0d2', 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun, sun.target, new THREE.HemisphereLight('#c4dcff', '#7a6a50', 0.9));
  worldU.uTime.value = 1.7;
  const mat = layerMaterial(col, nr),
    leaf = leafMaterial(lf);
  if (!q.get('single')) mat.side = THREE.DoubleSide;
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#7fa64c' }),
  );
  ground.receiveShadow = true;
  scene.add(ground);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 500),
    yaw = Number(q.get('yaw') ?? 0.6),
    pitch = Number(q.get('pitch') ?? 0.32),
    zoom = Number(q.get('zoom') ?? 1);
  const tints: Record<string, string> = { oak: '#6fae3c', great: '#c9472f', pine: '#4a8a4a', bush: '#6aa63c' };
  names.forEach((n, i) => {
    const e = all.get(n);
    if (!e) {
      console.warn('missing', n);
      return;
    }
    const g = new THREE.Group();
    const box = new THREE.Box3();
    const add = (geo: THREE.BufferGeometry | undefined, m: THREE.Material) => {
      if (!geo) return;
      const x = new THREE.Mesh(geo, m);
      x.castShadow = x.receiveShadow = true;
      g.add(x);
      box.union(geo.boundingBox!);
    };
    if (q.get('col') && e.col) add(e.col, new THREE.MeshNormalMaterial({ side: THREE.DoubleSide }));
    else add(e.meshes[Math.min(lod, e.meshes.length - 1)], mat);
    leaf.color.set(tints[n.replace(/\d|flower/g, '')] ?? '#ffffff');
    add(e.leaves[Math.min(lod, e.leaves.length - 1)], leaf);
    scene.add(g);
    box.min.y = Math.max(box.min.y, 0);
    const c = box.getCenter(new THREE.Vector3()),
      rad = box.getSize(new THREE.Vector3()).length() / 2,
      d = rad / Math.sin(0.26) / zoom;
    cam.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, c.y + Math.sin(pitch) * d, c.z + Math.cos(yaw) * Math.cos(pitch) * d);
    cam.near = d / 50;
    cam.far = d * 5;
    cam.updateProjectionMatrix();
    cam.lookAt(c);
    ground.scale.setScalar(rad * 1.5);
    sun.position.set(c.x + rad * 1.2, rad * 2.4, c.z + rad * 1.6);
    sun.target.position.copy(c);
    Object.assign(sun.shadow.camera, { left: -rad * 1.4, right: rad * 1.4, top: rad * 1.4, bottom: -rad * 1.4, near: 0.1, far: rad * 6 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = rad * 0.004;
    const x = (i % cols) * cell,
      y = (rows - 1 - Math.floor(i / cols)) * cell;
    r.setViewport(x, y, cell, cell);
    r.setScissor(x, y, cell, cell);
    r.clear();
    r.render(scene, cam);
    scene.remove(g);
  });
  (window as any).done = { n: names.length, names };
}
main().catch((e) => {
  console.error(e);
  (window as any).done = { error: String(e?.stack ?? e) };
});
