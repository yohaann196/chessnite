import * as THREE from 'three';
import { Chain, Film, type Extras } from './chain';
import type { Quality } from './quality';
import { Batch } from '../world/batch';
import { Squeezer } from './squeeze';
import { Stopwatch } from './stopwatch';
import { driver, worldU } from '../world/light';

type Program = NonNullable<THREE.WebGLRenderer['info']['programs']>[number] & { isReady(): boolean };
/** Shadows are drawn from the back of things. */
const TURNED = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** WebGL, and what turns the light of the world into a picture. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  private chain: Chain | null = null;
  readonly film = new Film();
  private key = '';
  private sharp = { at: 0, range: 4, size: 0 };
  private size: { w: number; h: number; dpr: number; scale: number } | null = null;
  scale = 1;
  exposure = 1;
  /**
   * Sends what is new for the next picture. A graphics card that draws in tiles, as those of Apple and of phones do, has
   * to put a picture aside and fetch it again when something arrives while it is at it.
   */
  before: ((gl: THREE.WebGLRenderer) => void) | null = null;
  /** the name of the graphics card */ readonly card: string;
  readonly watch: Stopwatch;
  /** a test wants pictures packed or not, whatever draws them */ static packs: boolean | null = null;
  private squeeze: Promise<Squeezer | null> | null = null;
  private plain = new THREE.MeshBasicMaterial();
  private point = new THREE.WebGLRenderTarget(1, 1);
  private nobody = new THREE.PerspectiveCamera();
  private made = new WeakSet<Program>();
  private shades = new Map<string, THREE.MeshDepthMaterial>();
  private quad = new THREE.Mesh(new THREE.PlaneGeometry().deleteAttribute('normal'));
  private sync: WebGLSync | null = null;
  private asked = 0;
  private took = 0;
  private until = 0;
  constructor(canvas: HTMLCanvasElement, preserve = false, context?: WebGL2RenderingContext) {
    this.gl = new THREE.WebGLRenderer({
      canvas,
      context,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: preserve,
    });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.info.autoReset = false;
    this.gl.autoClear = false;
    const c = this.gl.getContext(),
      e = c.getExtension('WEBGL_debug_renderer_info');
    this.card = String(e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)).toLowerCase();
    driver.d3d = /direct3d|d3d\d/.test(this.card);
    this.watch = new Stopwatch(c as WebGL2RenderingContext);
  }
  /** Drawn by the processor, without a graphics card. */
  get soft() {
    return /swiftshader|llvmpipe|software|basic render/.test(this.card);
  }
  /** Its name as people know it. */
  get cardName() {
    const c = this.gl.getContext(),
      e = c.getExtension('WEBGL_debug_renderer_info'),
      n = String(e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER));
    // "ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)"
    return (/^ANGLE \([^,]*, (.*?)(?:, [^,]*)?\)$/.exec(n)?.[1] ?? n)
      .replace(/ANGLE Metal Renderer: |\(0x[\da-f]+\)|Direct3D.*$|OpenGL.*$|\((?:R|TM|C)\)|\/PCIe.*$/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  /** What packs pictures, or null where that is not possible or would take too long. */
  squeezer() {
    return (this.squeeze ??= (Renderer.packs ?? !this.soft) ? Squeezer.make(this.gl) : Promise.resolve(null));
  }
  /** Hand pictures and shapes to the graphics card before they are seen, and let go of the pictures in memory. */
  async take(pictures: THREE.Texture[], shapes: THREE.BufferGeometry[]) {
    const s = await this.squeezer(),
      packed: Promise<boolean>[] = [];
    for (const t of pictures) {
      await pause(0); // each takes a few milliseconds
      if (s) packed.push(s.pack(t));
      else this.gl.initTexture(t);
      (t.image as Partial<ImageBitmap>).close?.();
    }
    await pause(0);
    // three.js sends a shape when it is drawn, so draw these on a single point
    const { gl } = this,
      was = gl.getRenderTarget(),
      all = new THREE.Scene();
    for (const g of shapes) all.add(Object.assign(new THREE.Mesh(g, this.plain), { frustumCulled: false }));
    gl.setRenderTarget(this.point);
    gl.render(all, this.nobody);
    gl.setRenderTarget(was);
    await Promise.all(packed);
  }
  /** True comes back when smoke and shade below people are drawn separately, otherwise they belong into the scene. */
  configure(q: Quality, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number, extras: Extras | null = null): boolean {
    // Set together with the next picture: a canvas goes blank when its size changes.
    this.size = { w, h, dpr: Math.min(q.dpr, globalThis.devicePixelRatio || 1), scale: this.scale };
    const key = `${q.ao}|${q.bloom}`,
      soft = !!extras && (q.ao || q.bloom);
    if (this.chain && key === this.key) return soft;
    this.key = key;
    this.chain?.dispose();
    this.chain = new Chain(this.gl, { ao: q.ao, bloom: q.bloom, soft }, scene, cam, extras, this.film);
    scene.matrixWorldAutoUpdate = false; // done ahead, see render()
    this.focus(this.sharp.at, this.sharp.range, this.sharp.size);
    return soft;
  }
  /** Only what is this far away is sharp, as through a long lens; 0: everything. For scenes that are composed, not for play. */
  focus(at: number, range = 4, size = 3) {
    this.sharp = { at, range, size };
    this.chain?.focusOn(at, range, size);
  }
  /**
   * Have the shaders for the next pictures made in the background. A graphics driver can take half a second for each,
   * and a page that draws with one that is not finished stands still until it is.
   */
  async warm(scene: THREE.Scene, cam: THREE.Camera, onStep: (k: number) => void, extras: Extras | null = null) {
    const { gl } = this,
      c = this.chain!,
      more = extras ? [extras.air, extras.shade].filter((s) => s.children.length) : [],
      target = gl.getRenderTarget(),
      { fog } = scene,
      worn = new Map<THREE.Mesh, THREE.Material>(),
      casters = new THREE.Object3D();
    // three.js makes different programs for drawing into a buffer and onto the screen
    gl.setRenderTarget(c.world);
    gl.compile(scene, cam);
    for (const s of more) gl.compile(s, cam);
    // the same meshes again, dressed the way three.js does it to draw their shadows
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.castShadow || Array.isArray(m.material)) return;
      worn.set(m, m.material);
      m.material = this.shade(m, m.material);
    });
    casters.traverse = (f) => worn.forEach((_, m) => f(m));
    scene.fog = null;
    gl.compile(casters, cam, scene);
    scene.fog = fog;
    worn.forEach((x, m) => (m.material = x));
    for (const m of c.materials) {
      this.quad.material = m;
      gl.compile(this.quad, cam);
    }
    gl.setRenderTarget(target);
    const seen = new Set<THREE.Material>();
    for (const s of [scene, ...more])
      s.traverse((o) => {
        for (const m of [(o as THREE.Mesh).material ?? []].flat()) seen.add(m);
      });
    this.send(seen);

    const left = new Set((gl.info.programs as Program[]).filter((p) => !this.made.has(p))),
      all = left.size;
    while (left.size) {
      if (gl.getContext().isContextLost()) throw new Error('WebGL stopped');
      let t = performance.now();
      for (const p of left) {
        // meanwhile nobody may want it any more
        if (p.program) {
          if (!p.isReady()) continue;
          this.keep(p);
        }
        left.delete(p);
        if (document.hidden || performance.now() - t < 20) continue; // timers crawl in a hidden tab
        onStep(1 - left.size / all);
        await pause(0);
        t = performance.now();
      }
      onStep(1 - left.size / all);
      if (left.size) await pause(8);
    }
  }
  /** three.js throws a program away with the last thing that used it. Keep it: the next one like it comes soon. */
  private keep(p: Program) {
    p.getUniforms(); // where the page stands still if the driver cannot work in the background
    p.usedTimes++;
    this.made.add(p);
  }
  /** Do so for everything that was made on the way as well. */
  keepAll() {
    for (const p of this.gl.info.programs as Program[]) if (!this.made.has(p)) this.keep(p);
  }
  /** The pictures these materials use, so that the first smoke does not have to wait for them. */
  private send(all: Iterable<THREE.Material>) {
    const props = this.gl.properties as { get(m: THREE.Material): { uniforms?: Record<string, { value: unknown }> } };
    for (const m of all)
      for (const value of [...Object.values(m), ...Object.values(props.get(m).uniforms ?? {}).map((u) => u.value)])
        for (const t of [value].flat() as (THREE.Texture | undefined)[])
          if (t?.isTexture && t.version > 0 && t.image && !t.isRenderTargetTexture) this.gl.initTexture(t);
  }
  /** What three.js puts on a mesh to draw its shadow. */
  private shade(m: THREE.Mesh, worn: THREE.Material) {
    const { map = null, alphaMap = null, alphaTest, shadowSide } = worn as THREE.MeshStandardMaterial,
      look = { side: shadowSide ?? TURNED[worn.side], map, alphaMap, alphaTest };
    if (m.customDepthMaterial) return Object.assign(m.customDepthMaterial, look);
    const key = `${look.side}${!!map}${!!alphaMap}${alphaTest > 0}`;
    let s = this.shades.get(key);
    if (!s) this.shades.set(key, (s = new THREE.MeshDepthMaterial()));
    return Object.assign(s, look);
  }
  private fence() {
    const c = this.gl.getContext() as WebGL2RenderingContext,
      s = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0);
    c.flush();
    return s;
  }
  private done(s: WebGLSync) {
    const c = this.gl.getContext() as WebGL2RenderingContext;
    if (!c.isContextLost() && c.getSyncParameter(s, c.SYNC_STATUS) !== c.SIGNALED) return false;
    c.deleteSync(s);
    return true;
  }
  /** Resolves when the graphics card has drawn everything it was told to. */
  async finished() {
    const s = this.fence(),
      t = performance.now();
    while (s && !this.done(s) && performance.now() - t < 5000) await pause(2);
  }
  /**
   * For menus on a slow computer. Buttons need the graphics card as well, so it gets one picture at a time and a rest
   * after each. Says how long the last one took, or null while it is too early for the next.
   */
  turn(now: number): number | null {
    if (this.sync) {
      if (!this.done(this.sync)) return null;
      this.sync = null;
      this.took = Math.min(1000, now - this.asked);
      this.until = now + this.took;
    }
    return now < this.until ? null : this.took;
  }
  /** Remember when this picture was asked for. */
  mark(now: number) {
    this.asked = now;
    this.sync = this.fence();
  }
  /**
   * One picture with everything in it, seen or not. Many drivers finish a shader only when it draws for the first time,
   * and again for every way to mix colours and every layout of corners. The first shot of a round must not wait for that.
   */
  renderAll(extras: Extras | null = null) {
    const back: (() => void)[] = [],
      set = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => {
        const was = o[k];
        if (was === v) return;
        o[k] = v;
        back.push(() => (o[k] = was));
      };
    for (const s of [this.chain!.scene, extras?.air, extras?.shade])
      s?.traverse((o) => {
        const m = o as THREE.InstancedMesh,
          g = m.geometry as THREE.InstancedBufferGeometry | undefined;
        set(o, 'visible', true);
        set(o, 'frustumCulled', false);
        if (m.isInstancedMesh && !m.count) set(m, 'count', 1);
        if (g?.isInstancedBufferGeometry && !g.instanceCount) set(g, 'instanceCount', 1);
      });
    set(Batch, 'always', true);
    try {
      this.render(true);
    } finally {
      for (const f of back) f();
    }
  }
  render(all = false) {
    const { gl, size: s } = this,
      c = this.chain!;
    if (s) {
      gl.setPixelRatio(s.dpr);
      gl.setSize(s.w, s.h, false);
      const { width, height } = gl.domElement,
        w = Math.round(width * s.scale),
        h = Math.round(height * s.scale);
      c.setSize(w, h, s.scale);
      worldU.uHigh.value = h;
      this.size = null;
    }
    gl.info.reset();
    this.watch.start();
    this.film.set('exposure', this.exposure);
    c.scene.updateMatrixWorld();
    if (!c.cam.parent) c.cam.updateMatrixWorld();
    this.before?.(gl);
    for (const b of Batch.all) if (b.visible) b.ready(gl, c.cam, false);
    c.render(all);
    this.watch.stop();
  }
}
