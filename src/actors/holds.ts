/**
 * How each weapon is held. Weapon space: the web between thumb and first finger of the right hand is the origin,
 * the barrel points along +z, y is up and +x is the shooter's left.
 */
export type LeftHand =
  /** round an upright handle */
  | 'handle'
  /** under the fore-end */
  | 'under'
  /** round the other hand */
  | 'cup'
  /** hangs free */
  | 'free';
export type Reload = 'mag' | 'shells' | 'belt' | 'drum' | 'tubes' | 'quiver' | 'side';
export interface Hold {
  style: 'long' | 'short' | 'pistol' | 'bow' | 'side';
  /** where the middle of the left palm goes */ left: [LeftHand, number, number, number];
  /** height of the line of sight */ sight: number;
  /** end and middle of the butt */ butt: [number, number];
  /** lean of the pistol grip, degrees */ tilt: number;
  /** where the right hand is, when not at the origin */ hand: [number, number, number];
  /** where a magazine goes in */ well: [number, number, number];
  reload: Reload;
  /** where empty cases come out */ port?: [number, number, number];
  /** the bolt is worked by hand after each shot */ bolt?: [number, number, number];
  /** 0–1, how slowly it follows */ mass: number;
}
const h = (o: Partial<Hold> & Pick<Hold, 'left' | 'butt' | 'sight'>): Hold => ({
  style: 'long',
  tilt: 17,
  hand: [0, 0, 0],
  well: [0, -0.05, 0.12],
  reload: 'mag',
  mass: 0.35,
  ...o,
});
const HOLD: Record<string, Hold> = {
  rifle: h({ left: ['handle', 0.004, -0.032, 0.271], sight: 0.103, butt: [-0.224, -0.012], port: [-0.02, 0.036, 0.098] }),
  rifle_3: h({ left: ['under', 0, 0.008, 0.315], sight: 0.095, butt: [-0.224, -0.012], port: [-0.02, 0.036, 0.098] }),
  shotgun: h({
    style: 'short',
    left: ['under', 0, -0.012, 0.33],
    sight: 0.115,
    butt: [-0.2, 0],
    tilt: 27,
    well: [0, -0.004, 0.12],
    reload: 'shells',
    port: [-0.02, 0.04, 0.11],
  }),
  heavy: h({
    left: ['under', 0, -0.012, 0.36],
    sight: 0.176,
    butt: [-0.42, 0],
    well: [0, -0.02, 0.2],
    port: [-0.03, 0.06, 0.17],
    mass: 0.8,
  }),
  smg: h({
    style: 'short',
    left: ['handle', 0, -0.045, 0.2],
    sight: 0.1385,
    butt: [-0.28, 0.03],
    tilt: 24,
    well: [0, -0.03, 0.115],
    port: [-0.024, 0.06, 0.1],
    mass: 0.2,
  }),
  sniper: h({
    left: ['under', 0, 0.004, 0.33],
    sight: 0.107,
    butt: [-0.313, -0.02],
    well: [0, -0.05, 0.105],
    port: [-0.02, 0.05, 0.08],
    bolt: [-0.056, 0.004, -0.028],
    mass: 0.6,
  }),
  sniper_3: h({
    left: ['under', 0, 0.004, 0.33],
    sight: 0.107,
    butt: [-0.313, -0.02],
    well: [0, -0.05, 0.105],
    port: [-0.02, 0.05, 0.08],
    mass: 0.6,
  }),
  lmg: h({
    left: ['handle', 0, -0.036, 0.33],
    sight: 0.145,
    butt: [-0.311, -0.008],
    well: [0.02, -0.05, 0.12],
    reload: 'belt',
    port: [-0.03, 0.02, 0.1],
    mass: 0.75,
  }),
  launcher: h({
    left: ['handle', 0, -0.012, 0.28],
    sight: 0.172,
    butt: [-0.263, -0.012],
    well: [0.03, 0.05, 0.08],
    reload: 'drum',
    mass: 0.55,
  }),
  seeker: h({
    left: ['handle', 0, -0.034, 0.205],
    sight: 0.16,
    butt: [-0.176, 0.03],
    well: [0.02, 0.07, 0.32],
    reload: 'tubes',
    mass: 0.55,
  }),
  m4: h({
    left: ['under', 0, 0.03, 0.31],
    sight: 0.112,
    butt: [-0.255, 0.02],
    tilt: 20,
    well: [0, -0.03, 0.125],
    port: [-0.016, 0.07, 0.09],
  }),
  akm: h({
    left: ['under', 0, 0.006, 0.28],
    sight: 0.079,
    butt: [-0.285, -0.015],
    tilt: 14,
    well: [0, -0.03, 0.14],
    port: [-0.014, 0.05, 0.1],
  }),
  machine_pistol: h({
    style: 'short',
    left: ['handle', 0, -0.028, 0.158],
    sight: 0.118,
    butt: [-0.24, 0.03],
    tilt: 28,
    well: [0, -0.04, 0.085],
    port: [-0.018, 0.06, 0.09],
    mass: 0.15,
  }),
  lever: h({
    left: ['under', 0, 0.002, 0.33],
    sight: 0.07,
    butt: [-0.3, -0.03],
    tilt: 34,
    well: [0, 0.02, 0.1],
    reload: 'shells',
    port: [0, 0.05, 0.08],
    mass: 0.4,
  }),
  flamer: h({ left: ['under', 0, 0, 0.3], sight: 0.12, butt: [-0.26, 0], well: [0, -0.06, 0.14], mass: 0.7 }),
  pistol: h({
    style: 'pistol',
    left: ['cup', 0.026, -0.05, 0.03],
    sight: 0.04,
    butt: [0, 0],
    tilt: 20,
    hand: [0, 0.006, 0.03],
    well: [0, -0.1, -0.02],
    port: [-0.012, 0.032, 0.07],
    mass: 0.05,
  }),
  bow: h({
    style: 'bow',
    left: ['handle', 0, 0, 0],
    sight: 0.1,
    butt: [0, 0],
    tilt: 0,
    well: [0, 0, 0],
    reload: 'quiver',
    mass: 0.3,
  }),
};
/** weapons that share a shape share a hold */
const LIKE: Record<string, string> = { rifle_2: 'rifle', pistol_army: 'pistol', mg: 'lmg' };
export function holdOf(id: string): Hold {
  return HOLD[id] ?? HOLD[LIKE[id] ?? id.replace(/_\d$/, '')] ?? HOLD.rifle;
}
