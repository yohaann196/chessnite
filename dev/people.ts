// Look at people outside the game: /dev/people.html?who=bunyan,scout&clip=idle&t=0.5&yaw=0.3
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Animator } from '../src/actors/animator';
import { BodyMaterial, bodyDepthMaterial } from '../src/actors/bodyMaterial';
import { PeopleLibrary } from '../src/actors/people';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d);
const W = innerWidth,
  H = innerHeight;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H);
r.toneMapping = THREE.AgXToneMapping;
r.toneMappingExposure = num('exp', 1.25);
r.shadowMap.enabled = true;
document.body.append(r.domElement);
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(num('fov', 26), W / H, 0.1, 100);
const lib = new PeopleLibrary(),
  loader = new GLTFLoader();
await lib.init(loader);
const hdr = q.get('hdr');
if (hdr) {
  const t = await new HDRLoader().loadAsync(`/@fs${hdr}`);
  t.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = t;
  scene.environment = t;
  scene.backgroundBlurriness = num('blur', 0.15);
} else scene.background = new THREE.Color('#5c6670');
scene.environmentIntensity = num('env', 0.7);
const sun = new THREE.DirectionalLight('#ffe3bd', num('sun', 3.4));
sun.position.set(num('sx', -3), num('sy', 4), num('sz', 3.4));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 3, bottom: -2 });
sun.shadow.normalBias = 0.02;
sun.shadow.radius = 3;
scene.add(sun);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.95 }),
);
floor.receiveShadow = true;
scene.add(floor);
const who = (q.get('who') ?? 'bunyan').split(','),
  clips = (q.get('clip') ?? 'idle').split(','),
  yaws = (q.get('yaw') ?? '0').split(',').map(Number),
  n = Math.max(who.length, clips.length, yaws.length),
  gap = num('gap', 1.1);
await lib.need(who);
for (let i = 0; i < n; i++) {
  const a = lib.get(who[i % who.length]),
    m = clone(a.template),
    b = m.getObjectByName('body') as THREE.SkinnedMesh,
    mat = new BodyMaterial(a.tex);
  b.geometry = a.lods[num('lod', 0)];
  b.material = mat;
  b.customDepthMaterial = bodyDepthMaterial(mat);
  b.castShadow = b.receiveShadow = true;
  b.frustumCulled = false;
  for (const [k, v] of a.fingers[q.get('grip') ? 'grip' : 'relaxed']) m.getObjectByName(k)?.quaternion.copy(v);
  const an = new Animator(a as never, m),
    [base, upper] = clips[i % clips.length].split('+');
  an.play(base, 0);
  if (upper) an.playUpper(upper, 0, 1, { hold: true });
  an.update(num('t', 0.4));
  an.update(0.0001);
  m.position.x = (i - (n - 1) / 2) * gap;
  m.rotation.y = yaws[i % yaws.length];
  scene.add(m);
}
const y = num('y', 0.95);
cam.position.set(num('cx', 0), num('cy', y + 0.25), num('d', 5));
cam.lookAt(num('cx', 0), y, 0);
r.render(scene, cam);
Object.assign(globalThis, { ready: true });
