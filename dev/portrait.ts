// Portraits for the interface: /dev/portrait.html?who=hood,red_2   tools/ui/pictures.mjs saves them
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Animator } from '../src/actors/animator';
import { BodyMaterial, bodyDepthMaterial } from '../src/actors/bodyMaterial';
import { PeopleLibrary } from '../src/actors/people';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d),
  N = num('n', 640);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(N, N, false);
r.toneMapping = THREE.AgXToneMapping;
r.toneMappingExposure = num('exp', 1.5);
r.shadowMap.enabled = true;
r.shadowMap.type = THREE.PCFShadowMap;
const lib = new PeopleLibrary();
await lib.init(new GLTFLoader());

// a dark room with a large soft lamp on the left, a cold window behind on the right and a little light from below
const room = new THREE.Scene();
room.background = new THREE.Color(0.014, 0.0155, 0.016);
const panel = (x: number, y: number, z: number, w: number, h: number, c: THREE.ColorRepresentation, k: number) => {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }),
  );
  m.position.set(x, y, z);
  m.lookAt(0, 0, 0);
  room.add(m);
};
panel(3.4, 2.4, 3.2, 3, 3, '#fff1dc', 8);
panel(-3.2, 1.6, -2.8, 1.6, 4, '#cfe0f0', 13);
panel(4.4, 0.6, -2.6, 0.9, 3, '#dfe8ee', 5);
panel(0, -3, 1.4, 5, 5, '#5b5f55', 0.7);
const env = new THREE.PMREMGenerator(r).fromScene(room, 0.015).texture;

const scene = new THREE.Scene();
scene.environment = env;
scene.environmentIntensity = num('env', 0.62);
const key = new THREE.DirectionalLight('#ffeeda', num('key', 2.3)),
  rim = new THREE.DirectionalLight('#d4e4f2', num('rim', 2.6));
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -0.6, right: 0.6, top: 0.6, bottom: -0.6, near: 0.1, far: 8 });
key.shadow.normalBias = 0.004;
key.shadow.bias = -0.0002;
key.shadow.radius = 5;
scene.add(key, key.target, rim, rim.target);
// the wall behind: nearly black, lighter behind the shoulder
const wall = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 12),
  new THREE.ShaderMaterial({
    vertexShader:
      'varying vec2 v; void main() { v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v;
      void main() {
        float d = length((v - vec2(-0.1, 0.02)) * vec2(1.0, 0.86));
        vec3 c = mix(vec3(0.03, 0.0335, 0.032), vec3(0.0072, 0.0082, 0.0079), smoothstep(0.0, 0.5, d));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    depthWrite: false,
  }),
);
wall.renderOrder = -1;
scene.add(wall);
const cam = new THREE.PerspectiveCamera(num('fov', 9.6), 1, 0.1, 40),
  v = new THREE.Vector3(),
  pictures: Record<string, string> = {};
/** Who looks the other way: an aerial would stand in front of the face. */
const OTHER = /^(bunyan|nottingham|bluebeard|ahab|control|crew|quartermaster|moriarty|frost|icarus)/;
for (const id of (q.get('who') ?? 'hood').split(',')) {
  await lib.need([id]);
  const a = lib.get(id),
    m = clone(a.template),
    b = m.getObjectByName('body') as THREE.SkinnedMesh,
    mat = new BodyMaterial(a.tex);
  b.material = mat;
  b.customDepthMaterial = bodyDepthMaterial(mat);
  b.castShadow = b.receiveShadow = true;
  b.frustumCulled = false;
  for (const [k, w] of a.fingers.relaxed) m.getObjectByName(k)?.quaternion.copy(w);
  const an = new Animator(a, m),
    side = OTHER.test(id) ? -1 : 1;
  an.play('idle', 0);
  an.headYaw = 0.3 * side;
  an.update(num('t', 0.4));
  an.update(0.0001);
  for (let i = 0; i < 40; i++) an.update(0.016);
  m.rotation.y = num('yaw', -0.42) * side;
  scene.add(m);
  m.updateMatrixWorld(true);
  const head = m.getObjectByName('Head') ?? m.getObjectByName('head')!;
  head.getWorldPosition(v);
  v.y += num('up', 0.012);
  const d = num('d', 3.1);
  cam.position.set(v.x, v.y + 0.03, v.z + d);
  cam.lookAt(v.x, v.y, v.z);
  wall.position.set(v.x, v.y, v.z - 1.4);
  key.target.position.copy(v);
  key.position.set(v.x + 2.1 * side, v.y + 1.5, v.z + 2.6);
  rim.target.position.copy(v);
  rim.position.set(v.x - 2.2 * side, v.y + 1.1, v.z - 2.2);
  scene.environmentRotation.y = side < 0 ? Math.PI * 0.5 : 0;
  r.render(scene, cam);
  pictures[id] = r.domElement.toDataURL('image/png');
  const img = new Image();
  img.src = pictures[id];
  await img.decode();
  document.body.append(img);
  // for questions from the console: which triangle is that?
  Object.assign(globalThis, { last: { THREE, body: b, cam } });
  scene.remove(m);
}
Object.assign(globalThis, { ready: true, pictures });
