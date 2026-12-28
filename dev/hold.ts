// Look at how weapons are held: /dev/hold.html?who=mulan&gun=rifle&do=aim,ready,walk,run,reload:0.5,draw:1&yaw=0.6
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { Animator } from '../src/actors/animator';
import { BodyMaterial, bodyDepthMaterial } from '../src/actors/bodyMaterial';
import { arrowAt, BowString } from '../src/actors/bowstring';
import { GearLibrary } from '../src/actors/gear';
import { holdOf } from '../src/actors/holds';
import { PeopleLibrary } from '../src/actors/people';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d);
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.AgXToneMapping;
r.toneMappingExposure = num('exp', 1.25);
r.shadowMap.enabled = true;
document.body.append(r.domElement);
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(num('fov', 17), innerWidth / innerHeight, 0.1, 100),
  lib = new PeopleLibrary(),
  gear = new GearLibrary(),
  loader = new GLTFLoader();
await lib.init(loader);
gear.init(loader);
const t = await new HDRLoader().loadAsync(`/@fs${q.get('hdr')}`);
t.mapping = THREE.EquirectangularReflectionMapping;
scene.background = scene.environment = t;
scene.backgroundBlurriness = 0.6;
scene.environmentIntensity = num('env', 0.8);
const sun = new THREE.DirectionalLight('#ffe3bd', num('sun', 2.6));
sun.position.set(num('sx', -3), 4, num('sz', 3.4));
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
const list = (k: string, d: string) => (q.get(k) ?? d).split(','),
  who = list('who', 'mulan'),
  guns = list('gun', 'rifle'),
  acts = list('do', 'aim'),
  yaws = list('yaw', '0.6').map(Number),
  n = Math.max(who.length, guns.length, acts.length, yaws.length),
  gap = num('gap', 1.15);
await Promise.all([lib.need(who), gear.need([...guns, 'arrow'])]);
for (let i = 0; i < n; i++) {
  const a = lib.get(who[i % who.length]),
    m = clone(a.template),
    b = m.getObjectByName('body') as THREE.SkinnedMesh,
    mat = new BodyMaterial(a.tex);
  b.material = mat;
  b.customDepthMaterial = bodyDepthMaterial(mat);
  b.castShadow = b.receiveShadow = true;
  b.frustumCulled = false;
  for (const [k, v] of a.fingers.grip) m.getObjectByName(k)?.quaternion.copy(v);
  const an = new Animator(a, m),
    c = an.carry,
    [what, arg] = acts[i % acts.length].split(':'),
    g = gear.get(guns[i % guns.length]);
  c.hold = holdOf(g.id);
  const moving = what === 'walk' || what === 'run' || what === 'move';
  an.play(what === 'walk' || what === 'move' ? 'jog' : what === 'run' ? 'sprint' : what === 'crouch' ? 'crouch' : 'gunidle', 0);
  c.stance = what === 'walk' || what === 'run' || what === 'ready' ? what : 'aim';
  if (c.stance === 'aim') an.playUpper('aim', 0, 1, { hold: true });
  c.sighting = what === 'hip' ? 0 : 1;
  c.speed = moving ? 5 : 0;
  an.aimWeight = c.stance === 'aim' ? 1 : 0;
  an.aimPitch = num('pitch', 0);
  an.aimYaw = num('aimyaw', 0);
  if (what === 'reload') c.reload = Number(arg);
  if (what === 'bolt') c.cycle = 1;
  if (what === 'draw') c.draw = Number(arg ?? 1);
  if (what === 'radio') c.radio = true;
  if (c.hold.style === 'pistol' && what === 'run') c.wantL = 0;
  if (c.hold.style === 'bow' && (what === 'run' || what === 'walk')) c.wantR = 0;
  an.update(num('t', 0.4));
  c.settle();
  if (what === 'bolt') c.since = Number(arg);
  an.update(0.0001);
  const w = new THREE.Mesh(g.lods[0], new BodyMaterial(g.tex, 'gear'));
  w.castShadow = w.receiveShadow = true;
  w.position.copy(c.pos);
  w.quaternion.copy(c.rot);
  m.add(w);
  if (c.hold.style === 'bow') {
    const s = new BowString(g, w.material),
      A = gear.get('arrow'),
      ar = new THREE.Mesh(A.lods[0], new BodyMaterial(A.tex, 'gear'));
    s.pull(c.nocked ? c.nock : -0.137);
    arrowAt(c.nock, ar.position);
    ar.visible = c.nocked;
    w.add(s, ar);
  }
  m.position.x = (i - (n - 1) / 2) * gap;
  m.rotation.y = yaws[i % yaws.length];
  scene.add(m);
}
const y = num('y', 0.95);
cam.position.set(num('cx', 0), num('cy', y + 0.25), num('d', 7));
cam.lookAt(num('cx', 0), y, 0);
r.render(scene, cam);
Object.assign(globalThis, { ready: true });
