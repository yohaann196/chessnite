import * as THREE from 'three';
import {
  BloomEffect,
  BrightnessContrastEffect,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  SMAAEffect,
  SMAAPreset,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { Quality } from './quality';

/** WebGL renderer plus the post chain: ambient occlusion, bloom, filmic curve, grade, anti-aliasing. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private tone: ToneMappingEffect | null = null;
  private key = '';
  private w = 1;
  private h = 1;
  scale = 1;
  exposure = 1;
  vignette: VignetteEffect | null = null;
  private bloom: BloomEffect | null = null;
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
  }
  configure(q: Quality, scene: THREE.Scene, cam: THREE.PerspectiveCamera, w: number, h: number) {
    const dpr = Math.min(q.dpr, globalThis.devicePixelRatio || 1) * this.scale;
    this.w = w;
    this.h = h;
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    const key = `${q.ao}|${q.bloom}|${q.aa}`;
    if (this.composer && key === this.key) {
      this.composer.setSize(w, h, false);
      return;
    }
    this.key = key;
    this.composer?.dispose();
    const c = (this.composer = new EffectComposer(this.gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 }));
    c.addPass(new RenderPass(scene, cam));
    if (q.ao) {
      const ao = new N8AOPostPass(scene, cam, w, h) as unknown as {
        configuration: Record<string, unknown>;
      } & import('postprocessing').Pass;
      Object.assign(ao.configuration, {
        aoRadius: 2.2,
        distanceFalloff: 1.1,
        intensity: 2.4,
        halfRes: true,
        depthAwareUpsampling: true,
        aoSamples: 10,
        denoiseSamples: 4,
        denoiseRadius: 10,
        gammaCorrection: false,
      });
      (ao.configuration.color as THREE.Color | undefined)?.set('#1a1430');
      c.addPass(ao);
    }
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL });
    const fx: import('postprocessing').Effect[] = [];
    if (q.bloom)
      fx.push(
        (this.bloom = new BloomEffect({
          intensity: 0.75,
          luminanceThreshold: 1.05,
          luminanceSmoothing: 0.35,
          mipmapBlur: true,
          radius: 0.68,
        })),
      );
    fx.push(this.tone, new HueSaturationEffect({ saturation: 0.04 }), new BrightnessContrastEffect({ contrast: 0.07, brightness: 0.0 }));
    this.vignette = new VignetteEffect({ darkness: 0.36, offset: 0.24 });
    fx.push(this.vignette);
    c.addPass(new EffectPass(cam, ...fx));
    if (q.aa) c.addPass(new EffectPass(cam, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
    c.setSize(w, h, false);
  }
  render(dt: number) {
    this.gl.info.reset();
    this.gl.toneMappingExposure = this.exposure;
    this.composer!.render(dt);
    void this.w;
    void this.h;
    void this.bloom;
  }
}
