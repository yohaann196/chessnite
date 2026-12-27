import * as THREE from 'three';

/** Values that every world material shares, advanced once a frame. */
export const worldU = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector3(0.8, 0.45, 1) }, // direction xz, strength
  uLamp: { value: 0.35 }, // lamps and lit windows, up at dusk
  uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5) },
  uSunColor: { value: new THREE.Color('#fff2d9') },
  /** where terrain blocks the sun, 0..1 over the 1024 m square */
  uSunMask: { value: null as THREE.Texture | null },
};
