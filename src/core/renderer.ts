import * as THREE from 'three';
import { BloomEffect, DepthOfFieldEffect, EffectComposer, EffectPass, Pass, RenderPass, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { airU } from '../fx/sheets';
import { Film } from './film';
import type { Quality } from './quality';
import { Squeezer } from './squeeze';
import { worldU } from '../world/light';

type Program = NonNullable<THREE.WebGLRenderer['info']['programs']>[number] & { isReady(): boolean };
/** Shadows are drawn from the back of things. */
const TURNED = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide } as const;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Every material the passes use, also those of the helpers inside them. */
function materials(x: unknown, out = new Set<THREE.Material>(), seen = new Set<unknown>()) {
  if (!x || typeof x !== 'object' || seen.has(x) || (x as { enabled?: boolean }).enabled === false) return out;
  seen.add(x);
  if (x instanceof THREE.Material) out.add(x);
  else if (x instanceof THREE.Mesh) materials(x.material, out, seen);
  else if (
    !(x instanceof THREE.Object3D || x instanceof THREE.Texture || x instanceof THREE.RenderTarget || x instanceof THREE.WebGLRenderer) &&
    !ArrayBuffer.isView(x)
  )
    for (const v of Object.values(x)) materials(v, out, seen);
  return out;
}

/** Smoke, fire and tracers, drawn over the finished world: they know how far away everything is and fade out where they touch it. */
class AirPass extends Pass {
  constructor(
    private air: THREE.Scene,
    private eye: THREE.PerspectiveCamera,
  ) {
    super('AirPass');
    this.needsSwap = false;
    this.needsDepthTexture = true;
  }
  override setDepthTexture(t: THREE.Texture) {
    airU.uDepth.value = t;
  }
  override setSize(w: number, h: number) {
    airU.uView.value.x = 1 / w;
    airU.uView.value.y = 1 / h;
  }
  override render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget | null) {
    const { autoClear, shadowMap } = r,
      { autoUpdate } = shadowMap;
    airU.uView.value.z = this.eye.near;
    airU.uView.value.w = this.eye.far;
    r.autoClear = shadowMap.autoUpdate = false;
    r.setRenderTarget(input);
    r.render(this.air, this.eye);
    r.autoClear = autoClear;
    shadowMap.autoUpdate = autoUpdate;
  }
}

/** WebGL renderer plus the post chain: soft contact shadows, glow, film, smooth edges. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  readonly film = new Film();
  private key = '';
  private dof: { pass: EffectPass; fx: DepthOfFieldEffect } | null = null;
  private sharp = { at: 0, range: 4, size: 0 };
  private size: { w: number; h: number; dpr: number } | null = null;
  scale = 1;
  exposure = 1;
  /** the name of the graphics card */ readonly card: string;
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
  constructor(canvas: HTMLCanvasElement, preserve = false) {
    this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: preserve,
    });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.toneMapping = THREE.NoToneMapping;
    this.gl.info.autoReset = false;
    const c = this.gl.getContext(),
      e = c.getExtension('WEBGL_debug_renderer_info');
    this.card = String(e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) : c.getParameter(c.RENDERER)).toLowerCase();
  }
  /** Drawn by the processor, without a graphics card. */
  get soft() {
    return /swiftshader|llvmpipe|software|basic render/.test(this.card);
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
  /** `air` holds what floats; true comes back when it is drawn separately, otherwise it belongs into the scene. */
  configure(q: Quality, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number, air?: THREE.Scene): boolean {
    // Set together with the next picture: a canvas goes blank when its size changes.
    this.size = { w, h, dpr: Math.min(q.dpr, globalThis.devicePixelRatio || 1) * this.scale };
    const key = `${q.ao}|${q.bloom}|${q.aa}`,
      apart = !!air && (q.ao || q.bloom);
    if (this.composer && key === this.key) return apart;
    this.key = key;
    this.composer?.dispose();
    const c = (this.composer = new EffectComposer(this.gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 }));
    c.addPass(new RenderPass(scene, cam));
    if (q.ao) {
      const ao = new N8AOPostPass(scene, cam, w, h) as unknown as {
        configuration: Record<string, unknown>;
        autoDetectTransparency: boolean;
        effectCompositerQuad: { material: THREE.ShaderMaterial };
      } & import('postprocessing').Pass;
      // water needs no special care, and looking for it takes longer than the shading
      ao.autoDetectTransparency = false;
      Object.assign(ao.configuration, {
        transparencyAware: false,
        aoRadius: 1.4,
        distanceFalloff: 1.1,
        intensity: 2.1,
        halfRes: true,
        depthAwareUpsampling: true,
        aoSamples: 10,
        denoiseSamples: 4,
        denoiseRadius: 10,
        gammaCorrection: false,
      });
      (ao.configuration.color as THREE.Color | undefined)?.set('#0b0a09');
      // Thin blades and leaves look like deep cracks to it. They write into alpha how much of it they take.
      const m = ao.effectCompositerQuad.material;
      m.fragmentShader = m.fragmentShader
        .replace('finalAo = mix(finalAo, 1.0, fogFactor);', 'finalAo = mix(1., finalAo, (1. - fogFactor) * sceneTexel.a);')
        .replaceAll(', sceneTexel.a);', ', 1.);');
      c.addPass(ao);
    }
    if (apart) c.addPass(new AirPass(air, cam));
    this.dof = null;
    if (q.ao && q.bloom) {
      const f = new DepthOfFieldEffect(cam, { bokehScale: 3, resolutionScale: 0.5 });
      this.dof = { fx: f, pass: new EffectPass(cam, f) };
      c.addPass(this.dof.pass);
      this.focus(this.sharp.at, this.sharp.range, this.sharp.size);
    }
    const fx: import('postprocessing').Effect[] = [];
    if (q.bloom) {
      const b = new BloomEffect({
        intensity: 0.42,
        // white cloth in the sun reaches 4 where it shines; lamps, fire and the flash of a shot lie above
        luminanceThreshold: 3.4,
        luminanceSmoothing: 1.8,
        mipmapBlur: true,
        radius: 0.72,
      });
      (b as unknown as { blurPass: { enabled: boolean } }).blurPass.enabled = false; // the other way to blur, not used
      fx.push(b);
    }
    fx.push(this.film);
    c.addPass(new EffectPass(cam, ...fx));
    if (q.aa) c.addPass(new EffectPass(cam, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
    return apart;
  }
  /** Only what is this far away is sharp, as through a long lens; 0: everything. For scenes that are composed, not for play. */
  focus(at: number, range = 4, size = 3) {
    this.sharp = { at, range, size };
    if (!this.dof) return;
    this.dof.pass.enabled = at > 0;
    if (!at) return;
    this.dof.fx.cocMaterial.worldFocusDistance = at;
    this.dof.fx.cocMaterial.worldFocusRange = range;
    // as wide in a small window as on a large screen
    this.dof.fx.bokehScale = (size * this.gl.domElement.height) / 1080;
  }
  /**
   * Have the shaders for the next pictures made in the background. A graphics driver can take half a second for each,
   * and a page that draws with one that is not finished stands still until it is.
   */
  async warm(scene: THREE.Scene, cam: THREE.Camera, onStep: (k: number) => void, air?: THREE.Scene) {
    const { gl } = this,
      c = this.composer!,
      target = gl.getRenderTarget(),
      { fog } = scene,
      worn = new Map<THREE.Mesh, THREE.Material>(),
      casters = new THREE.Object3D();
    // three.js makes different programs for drawing into a buffer and onto the screen
    gl.setRenderTarget(c.inputBuffer);
    gl.compile(scene, cam);
    if (air?.children.length) gl.compile(air, cam);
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
    const last = c.passes.at(-1)!.fullscreenMaterial;
    for (const m of materials(c.passes.slice(1))) {
      gl.setRenderTarget(m === last ? null : c.inputBuffer);
      this.quad.material = m;
      gl.compile(this.quad, cam);
    }
    gl.setRenderTarget(target);
    const seen = new Set<THREE.Material>();
    for (const s of [scene, air])
      s?.traverse((o) => {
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
    if (c.clientWaitSync(s, 0, 0) === c.TIMEOUT_EXPIRED) return false;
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
  render(dt: number) {
    const { gl, size: s } = this,
      c = this.composer!;
    if (s) {
      gl.setPixelRatio(s.dpr);
      gl.setSize(s.w, s.h, false);
      c.setSize(s.w, s.h, false);
      worldU.uHigh.value = gl.getDrawingBufferSize(new THREE.Vector2()).y;
      this.size = null;
      this.focus(this.sharp.at, this.sharp.range, this.sharp.size);
    }
    gl.info.reset();
    this.film.set('exposure', this.exposure);
    c.render(dt);
  }
}
