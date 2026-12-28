// Look at effects in the valley: /dev/fx.html?do=blast:4&t=0.05,0.2,0.6,1.5&at=x,z&d=14&q=high&hour=10
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GearLibrary } from '../src/actors/gear';
import { QUALITY, type QualityId } from '../src/core/quality';
import { Renderer } from '../src/core/renderer';
import { atOnce } from '../src/core/turns';
import { Fx } from '../src/fx/fx';
import { loadWorldAssets, World } from '../src/world/world';

const q = new URLSearchParams(location.search),
  num = (k: string, d: number) => Number(q.get(k) ?? d);
async function main() {
  const Q = QUALITY[(q.get('q') as QualityId) ?? 'high'],
    w = atOnce(World.make(await loadWorldAssets(() => {}), Q)),
    r = new Renderer(document.getElementById('c') as HTMLCanvasElement, true),
    times = (q.get('t') ?? '0.03,0.12,0.3,0.7,1.4,2.6').split(',').map(Number),
    cols = num('cols', 3),
    W = Math.floor(innerWidth / cols),
    H = Math.floor(innerHeight / Math.ceil(times.length / cols)),
    cam = new THREE.PerspectiveCamera(num('fov', 50), W / H, 0.12, 4200),
    loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),
    gear = new GearLibrary(),
    fx = new Fx();
  gear.init(loader);
  await fx.load(w.water.height16, w.noise, gear);
  const [x, z] = (q.get('at') ?? '40,262').split(',').map(Number),
    y = w.physics.floor(x, w.island.field.at(x, z) + 1, z, 2, 3) + num('y', 0),
    a = num('yaw', 0.6),
    d = num('d', 14),
    at = new THREE.Vector3(x, y, z);
  w.sky.setHour(num('hour', 10.4));
  cam.position.set(x + Math.sin(a) * d, y + num('cy', 2), z + Math.cos(a) * d);
  cam.position.y = Math.max(cam.position.y, w.island.field.at(cam.position.x, cam.position.z) + 1);
  cam.lookAt(x, y + num('ty', 1.4), z);
  cam.updateMatrixWorld();
  w.scene.add(fx.ground);
  fx.soft(r.configure(Q, w.scene, cam, W, H, fx.air));
  fx.floorAt = (p) => w.physics.floor(p.x, p.y + 0.3, p.z, 0.5, 30);
  r.exposure = w.sky.exposure;
  const dir = cam.getWorldDirection(new THREE.Vector3());
  const focus = cam.position.clone().addScaledVector(dir, Q.shadowR * 0.6);
  w.update(3.3, cam, focus, true);
  w.prepare(r.gl, cam.position);
  fx.sky(w.sky);
  const out = document.createElement('canvas'),
    g = out.getContext('2d')!;
  out.width = W * cols;
  out.height = H * Math.ceil(times.length / cols);
  const run = (first: boolean, dt: number) => {
    for (const job of (q.get('do') ?? 'blast:4').split(';')) {
      const [id, ...n] = job.split(':'),
        [p1 = 1, p2 = 0, p3 = 0] = n.map(Number),
        p = at.clone().add(new THREE.Vector3(p2 * Math.cos(a), 0, -p2 * Math.sin(a)));
      p.y = fx.floorAt(p.clone().setY(p.y + 2)) + num('y', 0);
      const side = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      if (first) {
        if (id === 'blast') fx.blast(p, p1);
        if (id === 'muzzle') fx.muzzle(p.setY(p.y + 1.4), side, { size: p1, quiet: p3 > 0 });
        if (id === 'splash') fx.splash(p, p1);
        if (id === 'wood' || id === 'stone' || id === 'metal' || id === 'plant' || id === 'cloth') fx.shatter(p.setY(p.y + 0.5), p1, id);
        if (id === 'hit') fx.hit(p.setY(p.y + 1.3), side, p3 > 0);
        if (id.startsWith('i_'))
          fx.impact(
            p,
            new THREE.Vector3(0, 1, 0),
            (['wood', 'stone', 'metal', 'plant', 'cloth'].includes(id.slice(2)) ? id.slice(2) : 'ground') as 'ground',
            id.slice(2),
            p1,
          );
        if (id === 'scorch' || id === 'frost' || id === 'fire' || id === 'target' || id === 'cone' || id === 'lane' || id === 'ring')
          fx.marks.add(id, p.x, p.z, p1, '#ff5a30', 20, { fill: 0.4, wide: 0.3 });
      }
      if (id === 'fire' && Math.random() < dt * 14 * p1)
        fx.burn(p.add(new THREE.Vector3((Math.random() - 0.5) * p1, 0, (Math.random() - 0.5) * p1)), 1.1);
      if (id === 'smoke' && Math.random() < dt * 9) fx.smoke(p, p1);
      if (id === 'rocket') fx.exhaust(p.addScaledVector(side, (run.t % 0.6) * 20 - 5).setY(p.y + 2), side.multiplyScalar(40));
      if (id === 'tracer' && Math.random() < 0.3)
        fx.tracer(
          p.clone().setY(p.y + 1.4),
          p
            .clone()
            .addScaledVector(side, 8)
            .setY(p.y + 1.4),
        );
    }
  };
  run.t = 0;
  fx.update(0, cam);
  let t = 0,
    k = 0;
  for (const [i, end] of times.entries()) {
    while (t < end - 1e-6) {
      const dt = Math.min(1 / 60, end - t);
      run.t = t;
      run(k++ === 0, dt);
      t += dt;
      w.update(dt, cam, focus);
      fx.update(dt, cam);
    }
    r.render(0.016);
    g.drawImage(r.gl.domElement, (i % cols) * W, Math.floor(i / cols) * H, W, H);
  }
  r.gl.domElement.remove();
  document.body.append(out);
  Object.assign(window as any, {
    fx,
    w,
    ready: true,
    done: { n: fx.particles.count, err: r.gl.getContext().getError(), calls: r.gl.info.render.calls },
  });
}
main().catch((e) => {
  console.error(e);
  (window as any).ready = true;
  (window as any).done = { error: String(e?.stack ?? e) };
});
