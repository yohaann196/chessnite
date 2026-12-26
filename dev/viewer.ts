// Contact-sheet viewer for characters: /dev/viewer.html?set=pieces&clip=idle&t=0.3
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { PieceLibrary } from '../src/actors/rig';
import { Animator } from '../src/actors/animator';
import { PieceMaterial } from '../src/actors/pieceMaterial';
import { GearLibrary, HOLDS, gripMatrix } from '../src/actors/gear';
import { PIECES, type PieceId, type PieceLook } from '../src/data/types';

const q = new URLSearchParams(location.search);
const cell = Number(q.get('cell') ?? 260),
  cols = Number(q.get('cols') ?? 6);
const looks: Record<string, PieceLook> = {};
const LOOK: PieceLook = {
  slots: {
    skin: { color: '#d9c7a8' },
    head: { color: '#efe3c8', color2: '#cbb58c', pattern: 'marble', rough: 0.28 },
    clothA: { color: '#e8e2d2' },
    clothB: { color: '#3b5fa8' },
    leather: { color: '#6b4527', rough: 0.7 },
    metal: { color: '#d9a441', metal: 1, rough: 0.32 },
    cape: { color: '#2d4f9e' },
    accent: { color: '#5fd0ff', glow: 1.4 },
  },
  eye: '#fff7e0',
};
async function main() {
  const lib = new PieceLibrary();
  await lib.load('/assets/', new GLTFLoader(), new THREE.TextureLoader());
  const gear = new GearLibrary();
  await gear.load('/assets/', new GLTFLoader());
  const mod = (await import('../src/data/skins').catch(() => null)) as any;
  if (mod?.SKINS) for (const s of mod.SKINS) looks[s.id] = s.look;
  let items: { piece: PieceId; look: PieceLook; clip: string; upper?: string; yaw: number; t: number; pitch?: number; leg?: number }[] = [];
  const clip = q.get('clip') ?? 'idle',
    t = Number(q.get('t') ?? 0.3);
  const yaws = (q.get('yaws') ?? '0.45').split(',').map(Number);
  if (q.get('skins'))
    items = mod.SKINS.filter((s: any) => q.get('skins') === 'all' || q.get('skins')!.split(',').includes(s.piece)).flatMap((s: any) =>
      yaws.map((yaw) => ({ piece: s.piece, look: s.look, clip, yaw, t })),
    );
  else if (q.get('clips'))
    items = q
      .get('clips')!
      .split(',')
      .map((c) => {
        const [base, upper] = c.split('+');
        return {
          piece: (q.get('piece') ?? 'pawn') as PieceId,
          look: LOOK,
          clip: base,
          upper,
          yaw: yaws[0],
          t,
          pitch: Number(q.get('pitch') ?? 0),
          leg: Number(q.get('leg') ?? 0),
        };
      });
  else items = yaws.flatMap((yaw) => PIECES.map((piece) => ({ piece, look: LOOK, clip, yaw, t })));
  const rows = Math.ceil(items.length / cols),
    W = cols * cell,
    H = Math.round(rows * cell * 1.35);
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(W, H);
  r.setPixelRatio(1);
  document.body.append(r.domElement);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = true;
  r.setScissorTest(true);
  r.autoClear = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(q.get('bg') ?? '#4b6a8f');
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const sun = new THREE.DirectionalLight('#fff1d8', 3);
  sun.position.set(2.5, 4, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2.5, bottom: -2 });
  scene.add(sun);
  scene.add(new THREE.HemisphereLight('#bcd9ff', '#6b5a48', 0.9));
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 40).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#6d86a5' }),
  );
  floor.receiveShadow = true;
  scene.add(floor);
  const cam = new THREE.PerspectiveCamera(28, cell / (cell * 1.35), 0.1, 50);
  const h = Number(q.get('h') ?? 1.12),
    d = Number(q.get('d') ?? 5.6);
  cam.position.set(0, h + 0.55, d);
  cam.lookAt(0, h, 0);
  items.forEach((it, i) => {
    const a = lib.assets[it.piece];
    const g = clone(a.template);
    const body = g.getObjectByName('body') as THREE.SkinnedMesh;
    const m = new PieceMaterial(lib.textures);
    m.applyLook(it.look);
    m.setFace(a.face);
    m.u.uTime.value = 3.3;
    body.material = m;
    body.castShadow = body.receiveShadow = true;
    body.frustumCulled = false;
    body.geometry = a.lods[Number(q.get('lod') ?? 0)];
    if (q.get('armed')) {
      const H = HOLDS[it.piece],
        wm = new PieceMaterial(lib.textures, false);
      wm.applyLook(it.look);
      wm.u.uTime.value = 3.3;
      const w = new THREE.Mesh(gear.weapons[it.piece], wm);
      w.matrixAutoUpdate = false;
      w.matrix.copy(gripMatrix(a, H.pose, H.tilt, H.offset, H.scale));
      w.castShadow = true;
      g.getObjectByName('hand_r')!.add(w);
      for (const [n, f] of a.fingers.grip) if (n.endsWith('_r')) g.getObjectByName(n)?.quaternion.copy(f);
    }
    const an = new Animator(a, g);
    an.play(it.clip, 0);
    for (const [n, f] of a.fingers.relaxed) if (!q.get('armed') || n.endsWith('_l')) g.getObjectByName(n)?.quaternion.copy(f);
    if (q.get('hold')) an.playUpper((HOLDS[it.piece] as any)[q.get('hold')!], 0.001, 1, { hold: true });
    an.aimPitch = it.pitch ?? 0;
    an.aimWeight = it.pitch ? 1 : 0;
    an.legYaw = it.leg ?? 0;
    if (it.upper) {
      an.playUpper(it.upper, 0.001, 1, { hold: true });
      for (const [n, f] of a.fingers.grip) if (n.endsWith('_r')) g.getObjectByName(n)?.quaternion.copy(f);
    }
    for (let k = 0; k < 40; k++) an.update(it.t / 40);
    g.rotation.y = it.yaw;
    scene.add(g);
    const x = (i % cols) * cell,
      y = H - (Math.floor(i / cols) + 1) * cell * 1.35;
    r.setViewport(x, y, cell, cell * 1.35);
    r.setScissor(x, y, cell, cell * 1.35);
    r.clear();
    r.render(scene, cam);
    scene.remove(g);
  });
  (window as any).done = { calls: r.info.render.calls };
}
main().catch((e) => {
  console.error(e);
  (window as any).done = { error: String(e?.stack ?? e) };
});
