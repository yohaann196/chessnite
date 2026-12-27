import * as THREE from 'three';
import { fogU } from './fog';
import { worldU } from './materials';

interface Key {
  t: number;
  sun: string;
  int: number;
  zen: string;
  hor: string;
  fog: string;
  glow: string;
  hemi: number;
  gnd: string;
  lamp: number;
  env: number;
  exp: number;
}
/** Colours through the day. Hours 0-24. */
const KEYS: Key[] = [
  {
    t: 0,
    sun: '#8fb0ff',
    int: 1.1,
    zen: '#0b1640',
    hor: '#2b4a86',
    fog: '#22396b',
    glow: '#1b2c55',
    hemi: 0.9,
    gnd: '#27304a',
    lamp: 1,
    env: 0.35,
    exp: 1.12,
  },
  {
    t: 5,
    sun: '#8fb0ff',
    int: 0.8,
    zen: '#142457',
    hor: '#5b6aa6',
    fog: '#46558c',
    glow: '#40406a',
    hemi: 0.9,
    gnd: '#303650',
    lamp: 1,
    env: 0.35,
    exp: 1.1,
  },
  {
    t: 6.6,
    sun: '#ffb27a',
    int: 2.2,
    zen: '#3f6ac0',
    hor: '#ffc79a',
    fog: '#d7a894',
    glow: '#a85a24',
    hemi: 0.95,
    gnd: '#6a5a50',
    lamp: 0.55,
    env: 0.55,
    exp: 1.04,
  },
  {
    t: 9,
    sun: '#ffe9c4',
    int: 3.5,
    zen: '#2f7fe0',
    hor: '#b5dcf7',
    fog: '#a6cdec',
    glow: '#4a3c20',
    hemi: 1.05,
    gnd: '#8a8358',
    lamp: 0.25,
    env: 0.7,
    exp: 1,
  },
  {
    t: 13,
    sun: '#fff4dc',
    int: 3.8,
    zen: '#2a78de',
    hor: '#aedaf8',
    fog: '#9fcbee',
    glow: '#2e2a1a',
    hemi: 1.1,
    gnd: '#8f8a5c',
    lamp: 0.2,
    env: 0.75,
    exp: 1,
  },
  {
    t: 17,
    sun: '#ffd793',
    int: 3.6,
    zen: '#3b78cf',
    hor: '#ffdfb0',
    fog: '#dcc3a4',
    glow: '#7a4a1c',
    hemi: 1.0,
    gnd: '#8a7450',
    lamp: 0.35,
    env: 0.68,
    exp: 1.02,
  },
  {
    t: 19,
    sun: '#ff9a5a',
    int: 2.6,
    zen: '#4a56a8',
    hor: '#ffa877',
    fog: '#c98a86',
    glow: '#b04e1e',
    hemi: 0.95,
    gnd: '#6a5050',
    lamp: 0.8,
    env: 0.55,
    exp: 1.05,
  },
  {
    t: 20.4,
    sun: '#b0a0ff',
    int: 1.0,
    zen: '#1b2560',
    hor: '#7a5fa0',
    fog: '#54508a',
    glow: '#40305a',
    hemi: 0.9,
    gnd: '#383858',
    lamp: 1,
    env: 0.4,
    exp: 1.1,
  },
  {
    t: 24,
    sun: '#8fb0ff',
    int: 1.1,
    zen: '#0b1640',
    hor: '#2b4a86',
    fog: '#22396b',
    glow: '#1b2c55',
    hemi: 0.9,
    gnd: '#27304a',
    lamp: 1,
    env: 0.35,
    exp: 1.12,
  },
];
const c1 = new THREE.Color(),
  c2 = new THREE.Color();

export class Sky {
  readonly dome: THREE.Mesh;
  readonly sun = new THREE.DirectionalLight('#fff', 3);
  readonly hemi = new THREE.HemisphereLight('#fff', '#888', 1);
  readonly fog = new THREE.FogExp2('#9fcbee', 1 / 900);
  hour = -1;
  exposure = 1;
  envIntensity = 0.7;
  readonly u = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: worldU.uSunDir,
    uSunColor: worldU.uSunColor,
    uTime: worldU.uTime,
    uNight: { value: 0 },
    uNoise: { value: null as THREE.Texture | null },
    uFogCol: { value: new THREE.Color() },
    uGlow: fogU.uFogGlow,
  };
  shadowRadius = 64;
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private env: {
    maker: THREE.PMREMGenerator;
    scene: THREE.Scene;
    dome: THREE.Mesh;
    ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  } | null = null;
  private envHour = -99;
  constructor(noise: THREE.Texture, shadowSize: number) {
    this.u.uNoise.value = noise;
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.u,
      vertexShader:
        'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: /* glsl */ `varying vec3 vD; uniform vec3 uZenith, uHorizon, uSunDir, uSunColor, uFogCol, uGlow; uniform float uTime, uNight; uniform sampler2D uNoise;\n#include <common>
      void main() { vec3 d = normalize(vD); float y = max(d.y, 0.); float s = max(dot(d, uSunDir), 0.); vec3 col = mix(uHorizon, uZenith, pow(smoothstep(0., .72, y), .62)); col = mix(col, uFogCol + uGlow * pow(s, 6.), exp(-y * 13.));
        col += uSunColor * (pow(s, 900.) * 9. + pow(s, 90.) * .35 * (1. - uNight * .6) + pow(s, 9.) * .10);
        if (uNight > .01) { vec3 q = floor(d * 190.); float h = fract(sin(dot(q, vec3(12.9898, 78.233, 45.164))) * 43758.5453); vec3 f = fract(d * 190.) - .5; col += step(.9955, h) * smoothstep(.42, .05, length(f)) * uNight * (.5 + .5 * sin(uTime * 2. + h * 9e3)) * smoothstep(.02, .25, y) * 1.4; }
        if (d.y > .015) { vec2 p = d.xz / (d.y + .16) * .34; float t = uTime * .0022; float a = texture(uNoise, p * .33 + vec2(t, t * .4)).r, b = texture(uNoise, p * .92 + vec2(t * 1.7, -t)).g, c = texture(uNoise, p * 2.4 + vec2(-t * 2., t)).g; float dn = a * .64 + b * .27 + c * .13; float cl = smoothstep(.50, .74, dn) * smoothstep(.015, .16, d.y); float lit = texture(uNoise, (p + uSunDir.xz * .05) * .33 + vec2(t, t * .4)).r * .64 + b * .27 + c * .13; float sh = clamp((dn - lit) * 5. + .62, 0., 1.); vec3 cc = mix(mix(uHorizon, uZenith, .45) * .92, vec3(1.) * (.42 + .30 * uSunColor * 2.2), sh); cc = mix(cc, uHorizon * 1.05, .25); cc *= mix(1., .32, uNight); col = mix(col, cc, cl * .88); }
        gl_FragColor = vec4(col, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    const s = this.sun;
    s.castShadow = shadowSize > 0;
    s.shadow.mapSize.set(shadowSize || 512, shadowSize || 512);
    s.shadow.bias = -0.00035;
    s.shadow.normalBias = 0.05;
    s.shadow.radius = 2.2;
    this.setHour(10.4);
  }
  setHour(h: number) {
    h = ((h % 24) + 24) % 24;
    if (Math.abs(h - this.hour) < 0.002) return;
    this.hour = h;
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].t <= h) i++;
    const a = KEYS[i],
      b = KEYS[i + 1],
      t = (h - a.t) / (b.t - a.t);
    const mix = (k: 'sun' | 'zen' | 'hor' | 'fog' | 'glow' | 'gnd', o: THREE.Color) => o.copy(c1.set(a[k])).lerp(c2.set(b[k]), t),
      num = (k: 'int' | 'hemi' | 'lamp' | 'env' | 'exp') => a[k] + (b[k] - a[k]) * t;
    // the sun travels east to west and stays south; at night the moon takes over
    const day = h > 6 && h < 19.7,
      f = day ? (h - 6) / 13.7 : ((h + 24 - 19.7) % 24) / 10.3;
    const az = Math.PI * (0.06 + 0.88 * f),
      el = 0.16 + Math.sin(Math.PI * f) * 0.92;
    const D = worldU.uSunDir.value.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el) * 0.85).normalize();
    const fade = Math.min(1, Math.abs(h - 6) * 2.5, Math.abs(h - 19.7) * 2.5);
    mix('sun', this.sun.color);
    this.sun.intensity = num('int') * 1.12 * fade;
    worldU.uSunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity / 3.6);
    mix('zen', this.u.uZenith.value);
    mix('hor', this.u.uHorizon.value);
    mix('fog', this.u.uFogCol.value);
    this.fog.color.copy(this.u.uFogCol.value);
    mix('glow', fogU.uFogGlow.value);
    fogU.uFogSun.value.copy(D);
    this.hemi.color.copy(this.u.uZenith.value).lerp(this.u.uHorizon.value, 0.62);
    mix('gnd', this.hemi.groundColor);
    this.hemi.intensity = num('hemi') * 1.75;
    worldU.uLamp.value = num('lamp');
    this.u.uNight.value = h < 5 || h > 21 ? 1 : h < 6.6 ? (6.6 - h) / 1.6 : h > 19.4 ? (h - 19.4) / 1.6 : 0;
    this.envIntensity = num('env');
    this.exposure = num('exp') * 1.12;
  }
  /** Keep the shadow box around a point, moving in whole texels so edges do not crawl. */
  follow(p: THREE.Vector3) {
    const s = this.sun,
      R = this.shadowRadius,
      D = worldU.uSunDir.value,
      c = s.shadow.camera;
    if (c.right !== R) {
      c.left = -R;
      c.right = R;
      c.top = R;
      c.bottom = -R;
      c.near = 1;
      c.far = 420;
      c.updateProjectionMatrix();
    }
    this.right.set(0, 1, 0).cross(D).normalize();
    this.up.crossVectors(D, this.right);
    const tx = (2 * R) / s.shadow.mapSize.x,
      a = Math.round(p.dot(this.right) / tx) * tx,
      b = Math.round(p.dot(this.up) / tx) * tx,
      d = p.dot(D);
    s.target.position.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(D, d);
    s.position.copy(s.target.position).addScaledVector(D, 200);
    s.target.updateMatrixWorld();
    s.updateMatrixWorld();
  }
  /** Reflections and soft light from the sky itself; refreshed when the hour has moved enough. */
  environment(r: THREE.WebGLRenderer, scene: THREE.Scene, force = false) {
    scene.environmentIntensity = this.envIntensity;
    if (!force && Math.abs(this.hour - this.envHour) < 0.7) return;
    this.envHour = this.hour;
    // kept for the next time: its shaders take long to make
    const e = (this.env ??= {
        maker: new THREE.PMREMGenerator(r),
        scene: new THREE.Scene(),
        dome: this.dome.clone(),
        ground: new THREE.Mesh(new THREE.CircleGeometry(800, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()),
      }),
      tm = r.toneMapping;
    e.scene.add(e.dome, e.ground);
    e.dome.material = this.dome.material;
    e.dome.position.copy(this.dome.position);
    e.ground.position.y = -60;
    e.ground.material.color.copy(this.hemi.groundColor);
    r.toneMapping = THREE.NoToneMapping;
    const t = e.maker.fromScene(e.scene, 0.02, 1, 2000);
    r.toneMapping = tm;
    scene.environment = t.texture;
    this.envTarget?.dispose();
    this.envTarget = t;
  }
}
