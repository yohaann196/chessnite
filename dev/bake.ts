import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Game, type Mode } from '../src/core/game';
import { SaveFile } from '../src/core/save';
import { SKIN } from '../src/data/skins';
/** Renders the interface artwork from the real game: a top-down map and one portrait per skin. Driven by tools/assets/render_ui.mjs. */
const w = window as unknown as Record<string, unknown>;
class Empty implements Mode {
  readonly id = 'adventure' as const;
  crosshair = false;
  view: ((c: THREE.PerspectiveCamera) => void) | null = null;
  enter() {}
  update() {}
  exit() {}
  interactables() {
    return [];
  }
  camera() {
    this.view?.(g.rig.cam);
    return !!this.view;
  }
}
let g: Game;
try {
  g = await Game.load(
    document.getElementById('view') as HTMLCanvasElement,
    document.getElementById('game')!,
    new SaveFile(),
    () => {},
    'high',
  );
  g.auto = false;
  g.resize();
  g.overlay.el.remove();
  const mode = new Empty();
  g.start(mode);
  const { world, sim } = g;
  /** Look straight down at a square of `size` metres centred on x, z. Detail levels are chosen as if standing right above it. */
  w.tile = (x: number, z: number, size: number) => {
    world.sky.setHour(10.4);
    world.sky.environment(g.renderer.gl, world.scene, true);
    const c = g.rig.cam,
      H = 16000;
    c.fov = (2 * Math.atan(size / 2 / H) * 180) / Math.PI;
    c.near = 15400;
    c.far = 16600;
    c.aspect = 1;
    c.up.set(0, 0, -1);
    c.position.set(x, H, z);
    c.lookAt(x, 0, z);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const eye = new THREE.Vector3(x, 46, z);
    world.update(0.016, c, new THREE.Vector3(x, 0, z), true);
    world.scenery.update(eye, true);
    world.grass.update(new THREE.Vector3(x, 0, z));
    const f = world.scene.fog as THREE.FogExp2;
    f.density = 0.00000001;
    g.renderer.vignette && (g.renderer.vignette.darkness = 0);
    g.renderer.exposure = world.sky.exposure;
    g.renderer.render(0.016);
    return true;
  };
  let gl: THREE.WebGLRenderer | null = null,
    scene: THREE.Scene,
    cam: THREE.PerspectiveCamera;
  w.portrait = (skin: string, W: number, H: number) => {
    const s = SKIN[skin];
    if (!gl) {
      gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
      gl.domElement.id = 'shot';
      gl.domElement.style.cssText = 'position:fixed;left:0;top:0;z-index:9';
      document.body.append(gl.domElement);
      gl.toneMapping = THREE.NeutralToneMapping;
      scene = new THREE.Scene();
      const p = new THREE.PMREMGenerator(gl);
      scene.environment = p.fromScene(new RoomEnvironment(), 0.03).texture;
      scene.environmentIntensity = 0.62;
      const key = new THREE.DirectionalLight('#fff1d8', 3.1);
      key.position.set(-2.4, 4.2, 4);
      const rim = new THREE.DirectionalLight('#bcd8ff', 2.6);
      rim.position.set(3.4, 3.2, -3.6);
      const fill = new THREE.DirectionalLight('#ffd9f2', 0.7);
      fill.position.set(4, 0.6, 3);
      scene.add(key, rim, fill, new THREE.HemisphereLight('#ffffff', '#8a7aa0', 0.55));
      cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 50);
    }
    gl.setPixelRatio(1);
    gl.setSize(W, H);
    gl.setClearColor(0, 0);
    cam.aspect = W / H;
    cam.updateProjectionMatrix();
    (document.getElementById('game') as HTMLElement).style.display = 'none';
    const x = 96,
      z = 214,
      y = world.island.field.at(x, z);
    const a = sim.spawn({ kind: 'player', name: '', piece: s.piece, skin, team: 1 }, x, z, y);
    sim.player = null;
    a.frozenInput = true;
    a.yaw = 0;
    a.alert = true;
    g.rig.cam.position.set(x, y + 1.4, z + 4);
    g.rig.cam.updateMatrixWorld();
    const turn = { pawn: 0.42, knight: 0.42, rook: 0.5, bishop: -0.18, queen: -0.2, king: -0.12 }[s.piece];
    for (let i = 0; i < 26; i++) {
      a.pos.set(x, y, z);
      a.vel.set(0, 0, 0);
      a.body.grounded = true;
      a.yaw = turn;
      a.intent.aim.set(x + Math.sin(turn) * 9, y + 1.45, z + Math.cos(turn) * 9);
      sim.update(1 / 30, g.rig.cam);
    }
    const v = a.view!;
    const root = v.root;
    root.removeFromParent();
    root.visible = true;
    root.traverse((o) => {
      o.frustumCulled = false;
    });
    scene.add(root);
    const top = { pawn: 2.0, knight: 2.1, rook: 2.02, bishop: 2.3, queen: 2.2, king: 2.24 }[s.piece],
      mid = y + top + 0.07 - 0.8,
      dx = { pawn: -0.06, knight: -0.1, rook: -0.16, bishop: 0, queen: 0.02, king: 0.02 }[s.piece];
    cam.position.set(x + dx, mid + 0.1, z + 3.47);
    cam.lookAt(x + dx, mid, z);
    cam.updateMatrixWorld();
    gl.render(scene, cam);
    root.removeFromParent();
    sim.root.add(root);
    sim.despawn(a);
    return true;
  };
  /** Mode card pictures: pieces posed in the world. */
  w.card = (
    hour: number,
    cast: { skin: string; x: number; z: number; up?: number; yaw: number; glide?: boolean }[],
    eye: number[],
    at: number[],
    fov: number,
    ship?: number[],
  ) => {
    world.sky.setHour(hour);
    const Y = (x: number, z: number, u: number) => Math.max(0, world.island.field.at(x, z)) + u;
    const l = cast.map((c) => {
      const a = sim.spawn({ kind: 'player', name: '', piece: SKIN[c.skin].piece, skin: c.skin, team: 1 }, c.x, c.z, Y(c.x, c.z, c.up ?? 0));
      a.frozenInput = true;
      a.yaw = c.yaw;
      a.alert = true;
      return a;
    });
    if (ship) {
      const m = new THREE.Mesh(world.scenery.geometry('airship').meshes[0], world.solidMat);
      m.position.set(ship[0], ship[1], ship[2]);
      m.rotation.y = ship[3];
      sim.root.add(m);
    }
    mode.view = (c) => {
      c.fov = fov;
      c.position.set(eye[0], Y(eye[0], eye[2], eye[1]), eye[2]);
      c.lookAt(at[0], Y(eye[0], eye[2], at[1]), at[2]);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
    };
    for (let i = 0; i < 40; i++) {
      cast.forEach((c, k) => {
        const a = l[k];
        a.pos.set(c.x, Y(c.x, c.z, c.up ?? 0), c.z);
        a.vel.set(0, 0, 0);
        a.yaw = c.yaw;
        if (c.glide) {
          a.moveMode = 'glide';
          a.body.grounded = false;
          a.vel.set(Math.sin(c.yaw) * 9, -2, Math.cos(c.yaw) * 9);
        } else {
          a.body.grounded = true;
          a.intent.aim.set(c.x + Math.sin(c.yaw) * 9, a.pos.y + 1.45, c.z + Math.cos(c.yaw) * 9);
        }
      });
      g.step(1 / 30, 1, i === 39);
    }
    for (const a of l) sim.despawn(a);
    return true;
  };
  w.done = 'ready';
} catch (e) {
  console.error(e);
  w.done = `error ${(e as Error).stack}`;
}
