import * as THREE from 'three';
import { withFog } from './fog';
import { worldU } from './materials';

/** Sea, lake and rivers: one plane at y = 0 coloured by the depth below it. */
export function makeWater(
  height: THREE.DataTexture,
  noise: THREE.Texture,
  sky: { zenith: { value: THREE.Color }; horizon: { value: THREE.Color } },
) {
  const src = height.image.data as unknown as Float32Array,
    half = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i]);
  const n = height.image.width;
  const h16 = new THREE.DataTexture(half as Uint16Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.HalfFloatType);
  h16.minFilter = h16.magFilter = THREE.LinearFilter;
  h16.needsUpdate = true;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) },
    vertexShader: /* glsl */ `varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main() { vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; vFogView = mvPosition.xyz; }`,
    fragmentShader: /* glsl */ `varying vec3 vW; uniform sampler2D uH, uNoise; uniform float uTime; uniform vec3 uSunDir, uSunColor, uZenith, uHorizon;\n#include <common>\n#include <fog_pars_fragment>
      vec3 ripple(vec2 p, float t) { vec2 a = texture(uNoise, p * .031 + vec2(t * .010, t * .006)).rg - .5, b = texture(uNoise, p.yx * .047 - vec2(t * .008, -t * .011)).gr - .5, c = texture(uNoise, p * .173 + vec2(-t * .03, t * .022)).rg - .5; return vec3(a * .9 + b * .7 + c * .35, 0.); }
      void main() {
        vec2 uv = (vW.xz + 512.5) / 1025.; float inside = step(max(abs(vW.x), abs(vW.z)), 511.); float depth = mix(15., max(0., -texture(uH, uv).r), inside); float dist = distance(vW, cameraPosition);
        vec3 rp = ripple(vW.xz, uTime); float calm = exp(-dist / 260.); vec3 N = normalize(vec3(rp.x * .55 * calm + rp.x * .05, 1., rp.y * .55 * calm + rp.y * .05)); vec3 V = normalize(cameraPosition - vW); float fr = pow(1. - max(dot(N, V), 0.), 4.);
        float dd = depth * (1. + rp.x * .5); vec3 shallow = vec3(.10, .62, .60), mid = vec3(.025, .33, .50), deep = vec3(.012, .125, .30); vec3 body = mix(shallow, mid, smoothstep(.2, 3.2, dd)); body = mix(body, deep, smoothstep(2.5, 11., dd)); body *= .35 + .75 * uSunColor * max(.15, uSunDir.y);
        vec3 R = reflect(-V, N); vec3 sky = mix(uHorizon, uZenith, clamp(R.y * 1.6, 0., 1.)); vec3 col = mix(body, sky, clamp(.05 + fr * .82, 0., .9)); float sp = pow(max(dot(R, uSunDir), 0.), 380.) * 3.2 + pow(max(dot(R, uSunDir), 0.), 48.) * .16; col += uSunColor * sp;
        float cells = texture(uNoise, vW.xz * .06 + rp.xy * .10 + vec2(uTime * .006, 0.)).b; float fine = texture(uNoise, vW.xz * .11 - vec2(0., uTime * .012)).g; float wave = sin(depth * 5.2 - uTime * 1.35 + fine * 5.) * .5 + .5; float edge = smoothstep(.42, .06, depth + (fine - .5) * .3); float band = smoothstep(1.7, .1, depth) * smoothstep(.62, .95, wave * (1.25 - cells)); float foam = clamp(edge + band * .7, 0., 1.) * inside; float crest = smoothstep(.72, .92, fine * (1.15 - cells)) * .22 * smoothstep(3., 9., depth) * calm; vec3 fc = vec3(.93, .98, 1.) * (.45 + .6 * uSunColor * max(.2, uSunDir.y)); col = mix(col, fc, foam * .85 + crest);
        float alpha = clamp(smoothstep(.02, .9, depth) * .62 + .26 + fr * .3 + smoothstep(1., 4.5, depth) * .3, 0., 1.); alpha = max(alpha, foam); alpha *= smoothstep(0., .07, depth); gl_FragColor = vec4(applyFog(col, vFogView), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  withFog(m);
  Object.assign(m.uniforms, {
    uH: { value: h16 },
    uNoise: { value: noise },
    uTime: worldU.uTime,
    uSunDir: worldU.uSunDir,
    uSunColor: worldU.uSunColor,
    uZenith: sky.zenith,
    uHorizon: sky.horizon,
  });
  const g = new THREE.PlaneGeometry(1024, 1024, 1, 1).rotateX(-Math.PI / 2);
  const mesh = new THREE.Group();
  const c = new THREE.Mesh(g, m);
  mesh.add(c);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 2, 4, 1), m); // four big strips around the island square
  void ring;
  for (const [x, z, w, d] of [
    [0, -1762, 4548, 2500],
    [0, 1762, 4548, 2500],
    [-1393, 0, 1762, 1024],
    [1393, 0, 1762, 1024],
  ]) {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
    q.position.set(x, 0, z);
    mesh.add(q);
  }
  mesh.children.forEach((q) => {
    q.renderOrder = 5;
  });
  return { mesh, material: m, height16: h16 };
}
