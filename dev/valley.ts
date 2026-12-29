// Look at the valley from given cameras: /dev/valley.html?cam=x,y,z,tx,ty,tz&hour=10&q=high  (y values are above ground)
import * as THREE from 'three';
import { QUALITY, type QualityId } from '../src/core/quality';
import { Renderer } from '../src/core/renderer';
import { atOnce } from '../src/core/turns';
import { loadWorldAssets, World } from '../src/world/world';

const q = new URLSearchParams(location.search);
async function main() {
  const t0 = performance.now(),
    Q = { ...QUALITY[(q.get('q') as QualityId) ?? 'medium'] };
  for (const k of Object.keys(Q) as (keyof typeof Q)[])
    if (q.has(k)) (Q as Record<string, unknown>)[k] = typeof Q[k] === 'boolean' ? q.get(k) === '1' : Number(q.get(k));
  const a = await loadWorldAssets(() => {});
  const t1 = performance.now();
  const w = atOnce(World.make(a, Q));
  const t2 = performance.now();
  const r = new Renderer(document.getElementById('c') as HTMLCanvasElement, true),
    views = (q.get('cam') ?? '50,6,290,50,3,250').split('|'),
    cols = Number(q.get('cols') ?? 1),
    W = Math.floor(innerWidth / cols),
    H = Math.floor(innerHeight / Math.ceil(views.length / cols));
  const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 62), W / H, 0.15, 4200);
  const f = w.valley.field,
    dir = new THREE.Vector3(),
    out = document.createElement('canvas');
  out.width = W * cols;
  out.height = H * Math.ceil(views.length / cols);
  const g = out.getContext('2d')!;
  let info = {};
  for (let i = 0; i < views.length; i++) {
    // cam: x,y,z,tx,ty,tz[,hour]
    const [x, y, z, tx, ty, tz, hour] = views[i].split(',').map(Number);
    w.sky.setHour(hour || Number(q.get('hour') ?? 10.4));
    cam.position.set(x, Math.max(0, f.at(x, z)) + y, z);
    cam.lookAt(tx, Math.max(0, f.at(tx, tz)) + ty, tz);
    cam.updateMatrixWorld();
    r.configure(Q, w.scene, cam, W, H);
    r.exposure = w.sky.exposure * Number(q.get('exp') ?? 1);
    cam.getWorldDirection(dir);
    const focus = cam.position.clone().addScaledVector(dir, Q.shadowR * 0.6);
    w.update(3.3, cam, focus, true);
    w.prepare(r.gl, cam.position);
    r.render(0.016);
    w.update(0.016, cam, focus, true);
    r.render(0.016);
    g.drawImage(r.gl.domElement, (i % cols) * W, Math.floor(i / cols) * H, W, H);
    info = { calls: r.gl.info.render.calls, tris: r.gl.info.render.triangles };
  }
  r.gl.domElement.remove();
  document.body.append(out);
  Object.assign(window as any, { world: w, rend: r, camera: cam, T: THREE });
  /** draw the last view once more, for trying things out from the console */
  (window as any).again = () => {
    r.render(0.016);
    g.drawImage(r.gl.domElement, ((views.length - 1) % cols) * W, Math.floor((views.length - 1) / cols) * H, W, H);
  };
  (window as any).ready = true;
  (window as any).done = {
    load: Math.round(t1 - t0),
    build: Math.round(t2 - t1),
    frames: Math.round(performance.now() - t2),
    ...info,
    patches: w.terrain.patches,
    err: r.gl.getContext().getError(),
  };
}
main().catch((e) => {
  console.error(e);
  (window as any).done = { error: String(e?.stack ?? e) };
});
