// Look at weapons and gear: /dev/gear.html?name=axe,bow&yaw=60&hour=10   (all: every one that is built)
import * as THREE from 'three';
import { BodyMaterial } from '../src/actors/bodyMaterial';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel, picture } from '../src/core/assets';
import { QUALITY } from '../src/core/quality';
import { Renderer } from '../src/core/renderer';
import { noiseTexture } from '../src/world/noise';
import { Sky, SKY_IDS, type SkyId } from '../src/world/sky';
import { installFog } from '../src/world/fog';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d);
installFog();
const canvas = document.getElementById('c') as HTMLCanvasElement,
  r = new Renderer(canvas, true),
  scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(num('fov', 28), innerWidth / innerHeight, 0.05, 900),
  photos = {} as Record<SkyId, THREE.Texture>;
await Promise.all(SKY_IDS.map(async (id) => (photos[id] = await picture(`sky/${id}.webp`, false))));
const sky = new Sky(photos, noiseTexture(), 2048);
scene.add(sky.dome, sky.sun, sky.sun.target);
sky.setHour(num('hour', 10));
sky.environment(r.gl, scene, true);
const names = (q.get('name') ?? 'axe').split(','),
  loader = new GLTFLoader(),
  cols = num('cols', Math.ceil(Math.sqrt(names.length * 1.6))),
  gap = num('gap', 1.1),
  row = num('row', 0.9);
await Promise.all(
  names.map(async (n, i) => {
    const [g, color, surface] = await Promise.all([
        loadModel(loader, `gear/${n}.glb`),
        picture(`gear/${n}_c.webp`, true),
        picture(`gear/${n}_n.webp`, false),
      ]),
      m = new THREE.Mesh(
        (g.scene.getObjectByName(`lod${num('lod', 0)}`) as THREE.Mesh).geometry,
        new BodyMaterial({ color, surface }, 'gear'),
      );
    m.rotation.set((num('pitch', 0) * Math.PI) / 180, (num('yaw', 65) * Math.PI) / 180, 0, 'XYZ');
    m.position.set(((i % cols) - (cols - 1) / 2) * gap, -(Math.floor(i / cols) - (Math.ceil(names.length / cols) - 1) / 2) * row, 0);
    m.castShadow = m.receiveShadow = true;
    if (q.has('fit')) {
      m.geometry.computeBoundingSphere();
      m.scale.setScalar(0.42 / m.geometry.boundingSphere!.radius);
      m.position.sub(m.geometry.boundingSphere!.center.clone().applyEuler(m.rotation).multiplyScalar(m.scale.x));
    }
    scene.add(m);
  }),
);
cam.position.set(num('x', 0), num('y', 0.25), num('d', 4.4));
cam.lookAt(num('x', 0), num('ty', 0), 0);
cam.updateMatrixWorld();
r.configure({ ...QUALITY.high, dpr: devicePixelRatio, ao: false }, scene, cam, innerWidth, innerHeight);
r.exposure = sky.exposure;
sky.follow(new THREE.Vector3(), cam);
for (let i = 0; i < 3; i++) r.render(0.016);
(globalThis as Record<string, unknown>).ready = true;
