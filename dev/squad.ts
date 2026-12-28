// Real characters in chosen states: /dev/squad.html?who=mulan,unit:rifleman&do=ready,run,glide,dead:1.2&found=m4&yaw=0.6
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Actor, newGun } from '../src/actors/actor';
import { GearLibrary } from '../src/actors/gear';
import { PeopleLibrary } from '../src/actors/people';
import { ActorView, gearFor } from '../src/actors/view';
import { OUTFIT } from '../src/data/outfits';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d),
  list = (k: string, d: string) => (q.get(k) ?? d).split(',');
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight);
r.toneMapping = THREE.AgXToneMapping;
r.toneMappingExposure = 1.25;
r.shadowMap.enabled = true;
document.body.append(r.domElement);
const scene = new THREE.Scene(),
  cam = new THREE.PerspectiveCamera(num('fov', 17), innerWidth / innerHeight, 0.1, 100),
  people = new PeopleLibrary(),
  gear = new GearLibrary(),
  loader = new GLTFLoader();
await people.init(loader);
gear.init(loader);
const t = await new HDRLoader().loadAsync(`/@fs${q.get('hdr')}`);
t.mapping = THREE.EquirectangularReflectionMapping;
scene.background = scene.environment = t;
scene.backgroundBlurriness = 0.6;
scene.environmentIntensity = 0.8;
const sun = new THREE.DirectionalLight('#ffe3bd', 2.6);
sun.position.set(num('sx', -3), 4, num('sz', 3.4));
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -3 });
sun.shadow.normalBias = 0.02;
scene.add(sun);
const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: '#8d8a84', roughness: 0.95 }),
);
floor.receiveShadow = true;
scene.add(floor);
const who = list('who', 'mulan'),
  acts = list('do', 'ready'),
  found = q.get('found')?.split(','),
  yaws = list('yaw', '0.6').map(Number),
  n = Math.max(who.length, acts.length, yaws.length);
const all: Actor[] = [];
for (let i = 0; i < n; i++) {
  const id = who[i % who.length],
    unit = id.startsWith('unit:') ? id.slice(5) : undefined;
  const a = new Actor({ kind: unit ? 'enemy' : 'bot', team: 1, unit, hero: unit ? undefined : OUTFIT[id].hero, outfit: id });
  if (found) a.slots[1] = newGun(found[i % found.length]);
  all.push(a);
}
await Promise.all([
  people.need(all.map((a) => a.look)),
  gear.need([...all.flatMap((a) => a.slots.flatMap((s) => gearFor(s.w.id))), 'spade', 'parachute']),
]);
all.forEach((a, i) => {
  const [what, arg] = acts[i % acts.length].split(':'),
    x = (i - (n - 1) / 2) * num('gap', 1.15),
    y = yaws[i % yaws.length],
    v = Number(arg ?? 1);
  a.pos.set(x, num('up', 0), 0);
  a.yaw = y;
  a.body.grounded = true;
  const go = (s: number) => a.vel.set(Math.sin(y) * s, 0, Math.cos(y) * s);
  if (what === 'aim') a.intent.ads = true;
  if (what === 'alert') a.alert = true;
  if (what === 'walk') go(1.6);
  if (what === 'jog') go(4.6);
  if (what === 'run') (go(7.4), (a.intent.sprint = true));
  if (what === 'crouch') ((a.intent.crouch = true), (a.intent.ads = true));
  if (what === 'glide' || what === 'dive') ((a.moveMode = what), go(6), (a.body.grounded = false));
  if (what === 'swim') ((a.body.swim = true), (a.moveMode = 'swim'), go(2));
  if (what === 'spade') a.tool = 'spade';
  if (what === 'second') a.slot = 1;
  if (what === 'roll' || what === 'slide')
    a.motion = { kind: what, t: 0, dur: 0.7, vel: new THREE.Vector3(Math.sin(y) * 7, 0, Math.cos(y) * 7), ghost: false };
  if (what === 'reload') ((a.reloadDur = 1), (a.reloadT = 1 - v), (a.alert = true));
  if (what === 'draw') a.drawT = v;
  if (what === 'mark') a.status.set('mark', { t: 9, dur: 9, power: 0, src: null, tick: 0 });
  if (what === 'ghost') a.status.set('ghost', { t: 9, dur: 9, power: 0, src: null, tick: 0 });
  if (what === 'cold') a.status.set('cold', { t: 9, dur: 9, power: 0, src: null, tick: 0 });
  a.pitch = num('pitch', 0);
  const w = new ActorView(a, { people, gear });
  a.view = w;
  scene.add(w.root);
  const step = 1 / 30;
  for (let k = 0; k < 40; k++) w.update(step, cam.position.set(0, 1, 6), true);
  if (what === 'dead') {
    a.alive = false;
    for (let k = 0; k < v * 30; k++) ((a.deadT += step), w.update(step, cam.position, true));
  }
  if (what === 'throw') {
    w.left('throw_l', 1.6);
    for (let k = 0; k < v * 30; k++) w.update(step, cam.position, true);
  }
});
const y = num('y', 0.95);
cam.position.set(num('cx', 0), num('cy', y + 0.25), num('d', 7));
cam.lookAt(num('cx', 0), y, 0);
r.render(scene, cam);
Object.assign(globalThis, { ready: true, all });
