import * as THREE from 'three';
import SKIES from '../data/skies.json';
import { fogU } from './fog';
import { farU, worldU } from './light';
import { SunShadow } from './sunshadow';

export type SkyId = keyof typeof SKIES;
export const SKY_IDS = Object.keys(SKIES) as SkyId[];

/** A time of day: one photographed sky and the light that belongs to it. */
interface Phase {
  /** where the sun stands: degrees around (0 east, 90 south) and above the horizon */
  az: number;
  el: number;
  sun: string;
  power: number;
  /** brightness and tint of the photograph */
  gain: number;
  tint: string;
  fog: string;
  glow: string;
  /** metres of clear view */
  view: number;
  lamp: number;
  exposure: number;
  /** how much sky light reaches the ground */
  env: number;
  ground: string;
}
const PHASE: Record<SkyId, Phase> = {
  morning: {
    az: 32,
    el: 27,
    sun: '#ffdcae',
    power: 7.2,
    gain: 0.8,
    tint: '#fff6ea',
    fog: '#b9c3c8',
    glow: '#4a3820',
    view: 940,
    lamp: 0.2,
    exposure: 1.4,
    env: 0.85,
    ground: '#6d6a55',
  },
  day: {
    az: 72,
    el: 47,
    sun: '#fff0d8',
    power: 6.6,
    gain: 0.95,
    tint: '#ffffff',
    fog: '#a9bccd',
    glow: '#2c2a22',
    view: 1350,
    lamp: 0.12,
    exposure: 1.22,
    env: 0.95,
    ground: '#77745c',
  },
  evening: {
    az: 158,
    el: 15,
    sun: '#ffab66',
    power: 8,
    gain: 0.78,
    tint: '#ffe4cc',
    fog: '#c0aa9a',
    glow: '#8a4f22',
    view: 920,
    lamp: 0.55,
    exposure: 1.65,
    env: 1.05,
    ground: '#6b5c48',
  },
  night: {
    az: 60,
    el: 34,
    sun: '#b6c6ea',
    power: 1.15,
    gain: 0.12,
    tint: '#b2c6ec',
    fog: '#242c38',
    glow: '#1a2028',
    view: 620,
    lamp: 1,
    exposure: 1.75,
    env: 1.6,
    ground: '#25282a',
  },
  storm: {
    az: 100,
    el: 50,
    sun: '#d9dde2',
    power: 1.1,
    gain: 1.05,
    tint: '#e6ecf2',
    fog: '#8b9399',
    glow: '#000000',
    view: 420,
    lamp: 0.6,
    exposure: 1.08,
    env: 1.05,
    ground: '#54554c',
  },
};
/** When each one has fully arrived and when it starts to leave, in hours. */
const DAY: [SkyId, number, number][] = [
  ['night', -3.2, 5.2],
  ['morning', 6.4, 9.4],
  ['day', 10.4, 15.8],
  ['evening', 17.0, 19.6],
  ['night', 20.8, 29.2],
];
const RAD = Math.PI / 180,
  c1 = new THREE.Color(),
  c2 = new THREE.Color();
const dirOf = (p: Phase, o = new THREE.Vector3()) =>
  o.set(Math.cos(p.az * RAD) * Math.cos(p.el * RAD), Math.sin(p.el * RAD), Math.sin(p.az * RAD) * Math.cos(p.el * RAD));

export class Sky {
  readonly dome: THREE.Mesh;
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  readonly fog = new THREE.FogExp2('#a9bccd', 1 / 900);
  hour = -1;
  exposure = 1;
  envIntensity = 1;
  /** what level ground gets from the sky now, and what it got when the light was last collected */
  private light = 1;
  private envLight = 1;
  private cover = 0;
  private last: [SkyId, SkyId, number] = ['day', 'day', 0];
  readonly u = {
    uSkyA: { value: null as THREE.Texture | null },
    uSkyB: { value: null as THREE.Texture | null },
    /** turn, height of the picture, brightness */
    uMapA: { value: new THREE.Vector3() },
    uMapB: { value: new THREE.Vector3() },
    uTintA: { value: new THREE.Color() },
    uTintB: { value: new THREE.Color() },
    uMix: { value: 0 },
    /** the overcast sky in front of the others, and how much of it */
    uSkyC: { value: null as THREE.Texture | null },
    uMapC: { value: new THREE.Vector3() },
    uTintC: { value: new THREE.Color() },
    uCloud: { value: 0 },
    uSunDir: worldU.uSunDir,
    uSunColor: worldU.uSunColor,
    uSunDisc: { value: 1 },
    uMoon: { value: 0 },
    uNoise: { value: null as THREE.Texture | null },
    uFogCol: { value: new THREE.Color() },
    uGlow: fogU.uFogGlow,
    /** averages for things that need the sky's colour but not its picture */
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
  };
  shadowRadius = 64;
  readonly shadow = new SunShadow();
  private ahead = new THREE.Vector3();
  private ground = new THREE.Color();
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private env: {
    maker: THREE.PMREMGenerator;
    scene: THREE.Scene;
    dome: THREE.Mesh;
    ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  } | null = null;
  private envKey = '';
  constructor(
    private photos: Record<string, THREE.Texture>,
    noise: THREE.Texture,
    shadowSize: number,
  ) {
    this.u.uNoise.value = noise;
    for (const t of Object.values(photos)) {
      t.wrapS = THREE.RepeatWrapping;
      // the dome itself reads the sharpest level only; water mirrors a softer one
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
    }
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.u,
      vertexShader:
        'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `varying vec3 vD; uniform sampler2D uSkyA, uSkyB, uSkyC; uniform vec3 uMapA, uMapB, uMapC, uTintA, uTintB, uTintC, uSunDir, uSunColor, uFogCol, uGlow; uniform float uMix, uCloud, uSunDisc, uMoon; uniform sampler2D uNoise;\n#include <common>
      vec3 photo(sampler2D t, vec3 m, vec3 d) {
        vec2 uv = vec2(atan(d.z, d.x) * .15915494 + .5 + m.x, (.5 - asin(clamp(d.y, -1., 1.)) * .31830989) / m.y);
        // clouds keep crisp, broken edges although the photograph is small: bend the lookup a little by noise, then filter smoothly
        vec2 s = vec2(textureSize(t, 0)), q = uv * s; float w = smoothstep(0., .2, d.y);
        q += ((texture(uNoise, uv * vec2(41., 11.)).rg - .5) * 2.6 + (texture(uNoise, uv * vec2(137., 37.)).gr - .5) * 1.5) * w;
        vec2 i = floor(q - .5) + .5, f = q - i, w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (-2.5 + 1.5 * f), w3 = f * f * (-.5 + .5 * f), w2 = f * (.5 + f * (2. - 1.5 * f)), w12 = w1 + w2;
        vec2 a = (i - 1.) / s, b = (i + w2 / w12) / s, e = (i + 2.) / s;
        #define SK(x, y) textureLod(t, vec2(x, clamp(y, .001, .995)), 0.).rgb
        vec3 c = SK(b.x, a.y) * (w12.x * w0.y) + SK(a.x, b.y) * (w0.x * w12.y) + SK(b.x, b.y) * (w12.x * w12.y) + SK(e.x, b.y) * (w3.x * w12.y) + SK(b.x, e.y) * (w12.x * w3.y);
        c /= w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
        // eight bits are few for the hue of an even sky: there it comes from a softer level, where their steps average out
        vec3 soft = textureLod(t, vec2(uv.x, clamp(uv.y, .001, .98)), 3.).rgb, L = vec3(.2126, .7152, .0722);
        float even = max(dot(c, L), 0.) / max(dot(soft, L), .002);
        c = mix(c, soft * even, .9 * smoothstep(.14, .03, abs(even - 1.)));
        return pow(max(c, 0.), vec3(2.4)) * 8. * m.z;
      }
      void main() {
        vec3 d = normalize(vD), q = normalize(vec3(d.x, max(d.y, .004), d.z)); float s = max(dot(d, uSunDir), 0.);
        vec3 col = photo(uSkyA, uMapA, q) * uTintA; if (uMix > .001) col = mix(col, photo(uSkyB, uMapB, q) * uTintB, uMix);
        if (uCloud > .001) col = mix(col, photo(uSkyC, uMapC, q) * uTintC, uCloud);
        // the haze of the land meets the sky without an edge
        vec3 haze = uFogCol + uGlow * pow(s, 6.); col = mix(col, haze, exp(-max(d.y, 0.) * 15.) * .96);
        vec3 disc = vec3(pow(s, 1200.) * 2.2);
        if (uMoon < .5) disc += smoothstep(.99985, .99996, s) * 30.;
        else if (s > .999) {
          // a disc with its dark seas
          vec3 x = normalize(vec3(-uSunDir.z, 0., uSunDir.x)), y = cross(x, uSunDir); vec2 p = vec2(dot(d, x), dot(d, y)) / .0112;
          float r = length(p), seas = smoothstep(.4, .64, texture(uNoise, p * .34 + vec2(.03, .87)).r);
          disc += vec3(1.25, 1.1, .82) * smoothstep(1.05, .93, r) * mix(17., 7., seas) * (1. - .3 * r * r);
        }
        col += uSunColor * uSunDisc * disc * smoothstep(-.01, .02, d.y);
        gl_FragColor = vec4(min(col, vec3(40.)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    const s = this.sun;
    s.castShadow = shadowSize > 0;
    s.shadow = this.shadow as unknown as THREE.DirectionalLightShadow;
    s.shadow.mapSize.set(shadowSize || 512, shadowSize || 512);
    s.shadow.bias = -0.00019;
    s.shadow.normalBias = 0.035;
    s.shadow.radius = 2;
    this.setHour(12);
  }
  /** 0 clear, 1 heavy cloud. */
  get storm() {
    return this.cover;
  }
  set storm(v: number) {
    if (Math.abs(v - this.cover) < 0.004) return;
    this.cover = v;
    this.blend(...this.last);
  }
  setHour(h: number) {
    h = ((h % 24) + 24) % 24;
    if (Math.abs(h - this.hour) < 0.002) return;
    this.hour = h;
    let i = 0;
    while (i < DAY.length - 1 && DAY[i][2] < h && DAY[i + 1][1] <= h) i++;
    const [a, , leave] = DAY[i],
      next = DAY[i + 1];
    if (h <= leave || !next) this.blend(a, a, 0);
    else this.blend(a, next[0], (h - leave) / (next[1] - leave));
  }
  /** Show one time of day, or the way from one to another. */
  blend(a: SkyId, b: SkyId, k: number) {
    this.last = [a, b, k];
    k = k * k * (3 - 2 * k);
    const A = PHASE[a],
      B = PHASE[b],
      u = this.u,
      num = (q: 'power' | 'view' | 'lamp' | 'exposure' | 'env' | 'gain') => A[q] + (B[q] - A[q]) * k,
      col = (q: 'sun' | 'fog' | 'glow' | 'ground', o: THREE.Color) => o.copy(c1.set(A[q])).lerp(c2.set(B[q]), k);
    const map = (id: SkyId, p: Phase, t: { value: THREE.Texture | null }, m: THREE.Vector3, tint: THREE.Color) => {
      t.value = this.photos[id];
      m.set(SKIES[id].sun[0] - 0.5 - p.az / 360, SKIES[id].rows, p.gain);
      tint.set(p.tint);
    };
    map(a, A, u.uSkyA, u.uMapA.value, u.uTintA.value);
    map(b, B, u.uSkyB, u.uMapB.value, u.uTintB.value);
    u.uMix.value = k;
    const cloud = THREE.MathUtils.smoothstep(this.cover, 0.08, 0.6);
    map('storm', PHASE.storm, u.uSkyC, u.uMapC.value, u.uTintC.value);
    u.uCloud.value = cloud;
    // a cloud covers the sun while it moves on
    const same = a === b ? 1 : Math.min(1, Math.abs(k * 2 - 1) * 1.25),
      day = same * (1 - cloud * 0.8);
    dirOf(k < 0.5 ? A : B, worldU.uSunDir.value);
    col('sun', this.sun.color);
    this.sun.intensity = num('power') * day;
    u.uMoon.value = +((k < 0.5 ? a : b) === 'night');
    u.uSunDisc.value = same * (1 - cloud) ** 2 * (u.uMoon.value ? 0.25 : 1);
    worldU.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 4);
    fogU.uFogSun.value.copy(worldU.uSunDir.value);
    col('fog', u.uFogCol.value);
    col('glow', fogU.uFogGlow.value);
    fogU.uFogGlow.value.multiplyScalar(day);
    col('ground', this.ground);
    worldU.uLamp.value = num('lamp');
    farU.uLampOn.value = THREE.MathUtils.smoothstep(num('lamp'), 0.3, 1);
    // the eye opens a little under a grey sky
    this.envIntensity = num('env') * (1 + cloud * 0.1);
    this.exposure = num('exposure') * (1 + cloud * 0.25);
    const f = (id: SkyId, p: Phase, q: 'top' | 'low' | 'level', c: THREE.Color) =>
        c
          .set(p.tint)
          .multiply(new THREE.Color(...(SKIES[id][q] as [number, number, number])))
          .multiplyScalar(p.gain),
      lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722,
      [top, low] = [u.uZenith.value, u.uHorizon.value];
    f(a, A, 'top', top).lerp(f(b, B, 'top', c2), k);
    f(a, A, 'low', low).lerp(f(b, B, 'low', c2), k);
    this.light = lum(f(a, A, 'level', c1).lerp(f(b, B, 'level', c2), k));
    if (cloud > 0) {
      // clouds are as bright as the hour allows, by night and by day
      const S = PHASE.storm,
        light = (lum(top) + lum(low)) / (lum(f('storm', S, 'top', c1)) + lum(f('storm', S, 'low', c2)));
      u.uTintC.value.multiplyScalar(light * 0.85);
      this.light += (lum(f('storm', S, 'level', c1)) * light * 0.85 - this.light) * cloud;
      top.lerp(f('storm', S, 'top', c1).multiplyScalar(light * 0.85), cloud);
      low.lerp(f('storm', S, 'low', c1).multiplyScalar(light * 0.85), cloud);
      const fog = u.uFogCol.value;
      fog.lerp(c1.set(S.fog).multiplyScalar((lum(fog) / lum(c2.set(PHASE.day.fog))) * 0.9), cloud * 0.8);
    }
    this.fog.color.copy(u.uFogCol.value);
    this.fog.density = 1 / (num('view') * (1 - cloud * 0.3));
  }
  /** Where shadows are wanted: around `p`, and sharper ones in front of the camera; further away when it looks through a scope. */
  follow(p: THREE.Vector3, cam: THREE.PerspectiveCamera) {
    const { shadow } = this,
      D = worldU.uSunDir.value,
      zoom = Math.min(4, Math.max(1, 0.364 / Math.tan((cam.fov * Math.PI) / 360)));
    shadow.reach = this.shadowRadius;
    cam.getWorldDirection(this.ahead).multiplyScalar((this.shadowRadius / shadow.fine) * 0.6 * zoom);
    shadow.aim(D, p, this.ahead.add(cam.position));
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(D, 200);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
  }
  /** Reflections and soft light from the sky itself; made again when the sky has changed enough to notice. */
  environment(r: THREE.WebGLRenderer, scene: THREE.Scene, force = false) {
    const u = this.u,
      key = `${u.uSkyA.value?.uuid}${u.uSkyB.value?.uuid}${Math.round(u.uMix.value * 24)}${Math.round(u.uCloud.value * 12)}`;
    // in between, the light that was collected last grows and fades with the sky, so that dawn does not come in steps
    scene.environmentIntensity = (this.envIntensity * this.light) / this.envLight;
    if (!force && key === this.envKey) return;
    this.envKey = key;
    this.envLight = this.light;
    scene.environmentIntensity = this.envIntensity;
    // kept for the next time: its shaders take long to make
    const e = (this.env ??= {
        maker: new THREE.PMREMGenerator(r),
        scene: new THREE.Scene(),
        dome: this.dome.clone(),
        ground: new THREE.Mesh(new THREE.CircleGeometry(800, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()),
      }),
      tm = r.toneMapping,
      disc = u.uSunDisc.value;
    e.scene.add(e.dome, e.ground);
    e.dome.material = this.dome.material;
    e.dome.position.copy(this.dome.position);
    e.ground.position.y = -40;
    // sunlight that the ground throws back up
    e.ground.material.color.copy(this.ground).multiplyScalar(0.35 + (this.sun.intensity * worldU.uSunDir.value.y) / Math.PI);
    u.uSunDisc.value = 0;
    r.toneMapping = THREE.NoToneMapping;
    const t = e.maker.fromScene(e.scene, 0, 1, 2000);
    r.toneMapping = tm;
    u.uSunDisc.value = disc;
    scene.environment = t.texture;
    this.envTarget?.dispose();
    this.envTarget = t;
  }
}
