/**
 * Runs in a page of dev/play.html: the average of `n` pictures as linear light, each taken from another point of a lens
 * that is `open` metres wide and through another part of every pixel. Comes back as a PNG in base64.
 */
export async function photograph({ n, open }) {
  const g = globalThis.__game,
    m = g.mode,
    gl = g.renderer.gl.getContext(),
    cam = g.rig.cam,
    // where a mode doesn't move the camera itself, it stays where it is now
    at = [cam.position.clone(), cam.quaternion.clone()],
    own = m.camera?.bind(m),
    follow = (dt) => {
      if (own?.(dt)) return;
      cam.position.copy(at[0]);
      cam.quaternion.copy(at[1]);
      cam.updateProjectionMatrix();
    },
    lens = [0, 0, 0, 0];
  let far = 4.4;
  // nobody else draws meanwhile, and the size stays what it is
  g.halt();
  g.renderer.scale = 1;
  g.step(1e-5, 1, true);
  g.renderer.focus(0);
  g.renderer.focus = (at) => at && (far = at);
  m.camera = (dt) => {
    follow(dt);
    const [ox, oy, jx, jy] = lens,
      e = cam.matrixWorld.elements,
      p = cam.projectionMatrix.elements;
    cam.position.x += e[0] * ox + e[4] * oy;
    cam.position.y += e[1] * ox + e[5] * oy;
    cam.position.z += e[2] * ox + e[6] * oy;
    cam.updateMatrixWorld();
    // everything at the agent's distance stays where it is in the picture
    p[8] += (-p[0] * ox) / far + jx;
    p[9] += (-p[5] * oy) / far + jy;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    return true;
  };
  const w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight,
    px = new Uint8Array(w * h * 4),
    sum = new Float32Array(w * h * 3),
    lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
  for (let i = 0; i < n; i++) {
    // points spread evenly over the lens, and a different part of each pixel every time
    const r = Math.sqrt((i + 0.5) / n) * open,
      a = i * 2.39996;
    lens[0] = Math.cos(a) * r;
    lens[1] = Math.sin(a) * r;
    lens[2] = ((((i * 0.7549) % 1) - 0.5) * 2) / w;
    lens[3] = ((((i * 0.5698) % 1) - 0.5) * 2) / h;
    g.step(1e-5, 1, true);
    if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h || w !== 1920)
      throw new Error(`the picture became ${gl.drawingBufferWidth} wide`);
    // nothing in it moves
    g.renderer.gl.shadowMap.autoUpdate = false;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let k = 0, q = 0; k < sum.length; k += 3, q += 4) {
      sum[k] += lin[px[q]];
      sum[k + 1] += lin[px[q + 1]];
      sum[k + 2] += lin[px[q + 2]];
    }
    await new Promise((f) => setTimeout(f, 0));
  }
  const c = new OffscreenCanvas(w, h),
    x = c.getContext('2d'),
    im = x.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let u = 0; u < w; u++) {
      const s = ((h - 1 - y) * w + u) * 3,
        d = (y * w + u) * 4;
      for (let k = 0; k < 3; k++) {
        const v = sum[s + k] / n;
        im.data[d + k] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) + Math.random();
      }
      im.data[d + 3] = 255;
    }
  x.putImageData(im, 0, 0);
  const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}
