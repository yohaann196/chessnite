import { BlendFunction, Effect } from 'postprocessing';
import { Uniform, type WebGLRenderer } from 'three';

/**
 * The last step from light to picture: exposure, a film curve that lets bright colours fade to white the way film does
 * (AgX by Troy Sobotka, in the short form by Benjamin Wrensch), warm lights and cool shadows, soft corners, and a trace
 * of grain that also hides banding in the sky.
 */
export class Film extends Effect {
  constructor() {
    super(
      'Film',
      /* glsl */ `
      uniform float exposure, contrast, sat, corner, seed, hurt;
      vec3 agxCurve(vec3 x) {
        vec3 x2 = x * x, x4 = x2 * x2;
        return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
      }
      float grainAt(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void mainImage(const in vec4 src, const in vec2 uv, out vec4 dst) {
        vec2 e = uv - .5; float r = dot(e, e);
        vec3 c = max(src.rgb, 0.) * exposure * (1. - corner * smoothstep(.08, .62, r));
        c = mat3(.842479062253094, .0423282422610123, .0423756549057051, .0784335999999992, .878468636469772, .0784336, .0792237451477643, .0791661274605434, .879142973793104) * c;
        c = agxCurve(clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.));
        float l = dot(c, vec3(.2126, .7152, .0722));
        c = pow(max(c * mix(vec3(.985, 1., 1.03), vec3(1.035, 1., .955), smoothstep(.1, .8, l)), 0.), vec3(contrast));
        l = dot(c, vec3(.2126, .7152, .0722));
        c = max(l + (c - l) * sat * (1. - hurt * .8), 0.);
        c = mat3(1.19687900512017, -.0528968517574562, -.0529716355144438, -.0980208811401368, 1.15190312990417, -.0980434501171241, -.0990297440797205, -.0989611768448433, 1.15107367264116) * c;
        c += (grainAt(gl_FragCoord.xy + seed) - .5) * .014;
        dst = vec4(pow(clamp(c, 0., 1.), vec3(2.2)), src.a);
      }`,
      {
        blendFunction: BlendFunction.SRC,
        uniforms: new Map([
          ['exposure', new Uniform(1)],
          ['contrast', new Uniform(1.24)],
          ['sat', new Uniform(1.16)],
          ['corner', new Uniform(0.34)],
          ['seed', new Uniform(0)],
          ['hurt', new Uniform(0)],
        ]),
      },
    );
  }
  set(name: 'exposure' | 'contrast' | 'sat' | 'corner' | 'hurt', v: number) {
    this.uniforms.get(name)!.value = v;
  }
  override update(_r: WebGLRenderer) {
    const s = this.uniforms.get('seed')!;
    s.value = (s.value + 17.13) % 400;
  }
}
