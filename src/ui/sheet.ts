import { POIS } from '../data/world';

/** Lines and shapes of the map sheet, drawn up by tools/world/sheet.ts. Half metres, each point relative to the last. */
interface Data {
  half: [number, number];
  contours: [number, number[][]][];
  spots: [number, number, number][];
  water: number[][];
  woods: number[][];
  roads: number[][];
  streams: number[][];
  river: number[];
  rails: number[][];
  walls: number[][];
  paved: number[][];
  houses: number[][];
  bridges: number[][];
}
/** What is in the middle, and how many pixels a metre has. */
export interface View {
  x: number;
  z: number;
  k: number;
}
export const FACE = "'Archivo', 'Helvetica Neue', Arial, sans-serif";
const INK = {
  land: [30, 33, 28],
  high: [58, 57, 50],
  water: '#17232b',
  shore: '#4b6f86',
  half: 'rgba(205,184,142,.12)',
  contour: 'rgba(205,184,142,.24)',
  index: 'rgba(212,190,146,.5)',
  figure: 'rgba(214,194,152,.62)',
  wood: 'rgba(86,110,66,.2)',
  road: '#b3ab95',
  casing: 'rgba(10,11,9,.8)',
  house: '#d3cdbb',
  wall: 'rgba(211,205,187,.6)',
  paved: 'rgba(179,171,149,.24)',
  grid: 'rgba(232,232,226,.075)',
};
/** Names of water and hills, which are not places one can go to. */
const NAMES: { text: string; x: number; z: number; kind: 'water' | 'hill'; turn?: number; size?: number }[] = [
  { text: 'Loch Carrow', x: 258, z: 92, kind: 'water', turn: -14 },
  { text: 'River Harrow', x: 60, z: -84, kind: 'water', turn: 24, size: 0.8 },
  { text: 'Loch Gair', x: 370, z: -262, kind: 'water', size: 0.8, turn: -60 },
  { text: 'Dunmore Fell', x: 486, z: -110, kind: 'hill' },
  { text: 'The Saddle', x: -470, z: -120, kind: 'hill' },
  { text: 'Brannoc Edge', x: -500, z: 160, kind: 'hill', turn: -68 },
  { text: 'Ben Harrow', x: 560, z: 300, kind: 'hill' },
];

/** Where a name stands if there is no room for it above, metres. */
const LABEL: Record<string, number> = { airfield: 62, gair: 62, dam: -58, harrow: -78 };

const smoothed = (l: number[], ring = false) => {
  const p = new Path2D();
  let x = l[0] / 2,
    y = l[1] / 2;
  p.moveTo(x, y);
  for (let i = 2; i < l.length; i += 2) {
    const a = x + l[i] / 2,
      b = y + l[i + 1] / 2;
    // through the middle of every stretch, bent at the points
    if (i + 2 < l.length) {
      const c = a + l[i + 2] / 4,
        d = b + l[i + 3] / 4;
      p.quadraticCurveTo(a, b, c, d);
    } else p.lineTo(a, b);
    x = a;
    y = b;
  }
  if (ring) p.closePath();
  return p;
};
const straight = (l: number[], ring = false) => {
  const p = new Path2D();
  let x = 0,
    y = 0;
  for (let i = 0; i < l.length; i += 2) {
    x += l[i] / 2;
    y += l[i + 1] / 2;
    if (i) p.lineTo(x, y);
    else p.moveTo(x, y);
  }
  if (ring) p.closePath();
  return p;
};
/** Like a road: straight, with a bend where the points are. */
const rounded = (l: number[]) => {
  const p = new Path2D(),
    q: [number, number][] = [];
  let x = 0,
    y = 0;
  for (let i = 0; i < l.length; i += 2) q.push([(x += l[i] / 2), (y += l[i + 1] / 2)]);
  p.moveTo(...q[0]);
  for (let i = 1; i < q.length - 1; i++) {
    const [b, c] = [q[i], q[i + 1]],
      [ux, uy, vx, vy] = [q[i - 1][0] - b[0], q[i - 1][1] - b[1], c[0] - b[0], c[1] - b[1]],
      [u, v] = [Math.hypot(ux, uy), Math.hypot(vx, vy)],
      wide = Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (u * v))));
    // each bend keeps to its own half of the two pieces that meet in it, or the line would double back
    p.arcTo(...b, ...c, Math.min(26, (Math.min(u, v) / 2) * Math.tan(wide / 2)));
  }
  p.lineTo(...q[q.length - 1]);
  return p;
};
const all = (l: number[][], f: (l: number[], ring?: boolean) => Path2D, ring = false) => {
  const p = new Path2D();
  for (const q of l) p.addPath(f(q, ring));
  return p;
};

/** The printed map of the glen, in an edition for the night. It is drawn again for every scale, so lines stay sharp. */
export class Sheet {
  readonly half: [number, number];
  private between: Path2D;
  private minor: Path2D;
  private major: Path2D;
  private spots: Data['spots'];
  private water: Path2D;
  private stream: Path2D;
  private woods: Path2D;
  private roads: Path2D;
  private rails: Path2D;
  private walls: Path2D;
  private paved: Path2D;
  private houses: Path2D;
  private bridges: Path2D;
  private relief: HTMLCanvasElement;

  constructor(d: Data, light: ImageBitmap | HTMLImageElement) {
    this.half = d.half;
    this.between = new Path2D();
    this.minor = new Path2D();
    this.major = new Path2D();
    for (const [y, l] of d.contours) for (const q of l) (y % 10 ? this.between : y % 50 ? this.minor : this.major).addPath(smoothed(q));
    this.spots = d.spots;
    this.water = all(d.water, smoothed, true);
    this.stream = all(d.streams, smoothed);
    this.woods = all(d.woods, smoothed, true);
    this.roads = all(d.roads, rounded);
    this.rails = all(d.rails, straight);
    this.walls = all(d.walls, straight);
    this.paved = all(d.paved, straight, true);
    this.houses = all(d.houses, straight, true);
    this.bridges = all(d.bridges, straight);
    // the light on the hills becomes the colour of the paper
    const c = (this.relief = document.createElement('canvas'));
    c.width = light.width;
    c.height = light.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(light, 0, 0);
    const px = g.getImageData(0, 0, c.width, c.height);
    for (let i = 0; i < px.data.length; i += 4) {
      const s = px.data[i] / 128,
        t = Math.min(1, Math.abs(s - 1) * 0.6);
      for (let n = 0; n < 3; n++) px.data[i + n] = (INK.land[n] + (INK.high[n] - INK.land[n]) * t) * (0.32 + 0.68 * s);
    }
    g.putImageData(px, 0, 0);
  }

  private static wait: Promise<Sheet> | null = null;
  static load() {
    return (Sheet.wait ??= (async () => {
      const img = new Image();
      img.src = './assets/world/sheet.webp';
      const [d] = await Promise.all([fetch('./assets/world/sheet.json').then((r) => r.json() as Promise<Data>), img.decode()]);
      return new Sheet(d, img);
    })().catch((e) => {
      Sheet.wait = null;
      throw e;
    }));
  }

  /** `fine`: how much detail, 0 for the small map in the corner of the screen. */
  draw(
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    v: View,
    o: {
      dpr?: number;
      fine?: 0 | 1 | 2;
      names?: boolean;
      /** what lies on the map, where no name should go: left, top, right, bottom */ under?: number[][];
      grid?: boolean;
    } = {},
  ) {
    const { dpr = 1, fine = 1, names = true, grid = true, under = [] } = o,
      { k } = v,
      px = 1 / k,
      [W, D] = this.half;
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = `rgb(${INK.land.map((c) => Math.round(c * 0.72)).join()})`;
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.scale(k, k);
    g.translate(-v.x, -v.z);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.relief, -W, -D, W * 2, D * 2);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.fillStyle = INK.wood;
    g.fill(this.woods, 'evenodd');
    g.strokeStyle = INK.contour;
    g.lineWidth = Math.min(1, 0.7 + k * 0.08) * px;
    if (fine) g.stroke(this.minor);
    if (fine === 2) {
      g.strokeStyle = INK.half;
      g.stroke(this.between);
    }
    g.strokeStyle = INK.index;
    g.lineWidth = (fine ? 1.15 : 0.9) * px;
    g.stroke(this.major);
    g.fillStyle = INK.water;
    g.fill(this.water, 'evenodd');
    g.strokeStyle = INK.shore;
    g.lineWidth = 1.2 * px;
    g.stroke(this.water);
    g.lineWidth = Math.max(1.4 * px, 2.4);
    g.stroke(this.stream);
    // what has been laid and built
    g.fillStyle = INK.paved;
    g.fill(this.paved);
    g.strokeStyle = INK.casing;
    g.lineWidth = Math.max(4.2 * px, 5.6);
    g.stroke(this.roads);
    g.lineWidth = Math.max(5 * px, 8);
    g.lineCap = 'butt';
    g.stroke(this.bridges);
    g.strokeStyle = INK.road;
    g.lineWidth = Math.max(5 * px, 8) - 2 * px;
    g.stroke(this.bridges);
    g.strokeStyle = INK.casing;
    g.lineWidth = Math.max(3 * px, 5.6);
    g.stroke(this.bridges);
    g.lineCap = 'round';
    g.strokeStyle = INK.road;
    g.lineWidth = Math.max(2 * px, 3.4);
    g.stroke(this.roads);
    g.lineCap = 'butt';
    g.strokeStyle = INK.wall;
    g.lineWidth = Math.max(1.1 * px, 0.7);
    g.stroke(this.walls);
    g.strokeStyle = INK.house;
    g.lineWidth = Math.max(1.3 * px, 0.9);
    g.stroke(this.rails);
    g.setLineDash([Math.max(1 * px, 0.6), Math.max(4 * px, 3)]);
    g.lineWidth = Math.max(5 * px, 3.4);
    g.stroke(this.rails);
    g.setLineDash([]);
    g.fillStyle = INK.house;
    g.fill(this.houses);
    if (k > 1.6) {
      g.strokeStyle = INK.casing;
      g.lineWidth = px;
      g.stroke(this.houses);
    }
    if (grid) {
      g.strokeStyle = INK.grid;
      g.lineWidth = px;
      g.beginPath();
      for (let i = -7; i <= 7; i++) {
        g.moveTo(i * 100, -D);
        g.lineTo(i * 100, D);
        if (Math.abs(i * 100) < D) {
          g.moveTo(-W, i * 100);
          g.lineTo(W, i * 100);
        }
      }
      g.stroke();
    }
    g.restore();
    g.save();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const X = (x: number) => w / 2 + (x - v.x) * k,
      Y = (z: number) => h / 2 + (z - v.z) * k;
    g.textBaseline = 'middle';
    if (fine === 2 && k > 1.05) {
      g.font = `500 ${11}px ${FACE}`;
      g.fillStyle = INK.figure;
      g.textAlign = 'left';
      for (const [x, z, y] of this.spots) {
        const a = X(x),
          b = Y(z);
        if (a < -20 || b < 0 || a > w || b > h) continue;
        // not under the name of a place
        if (
          names &&
          POIS.some((p) => Math.abs(X(p.x) - a - 10) < 24 + p.name.length * 5 && Math.abs(Y(p.z + (LABEL[p.id] ?? -p.r - 9)) - b) < 17)
        )
          continue;
        g.fillRect(a - 1, b - 1, 2, 2);
        g.fillText(String(y), a + 5, b);
      }
    }
    if (names) this.names(g, w, h, X, Y, k, under);
    g.restore();
  }
  /** Places first, the larger ones before the smaller. Where there is no room, a name moves round its place or is left out. */
  private names(
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    X: (x: number) => number,
    Y: (z: number) => number,
    k: number,
    under: number[][],
  ) {
    const s = Math.max(0.86, Math.min(1.5, 0.62 + k * 0.3)),
      taken = [...under],
      free = (x: number, y: number, l: number, t: number) =>
        !taken.some((q) => x - l < q[2] && x + l > q[0] && y - t < q[3] && y + t > q[1]);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = 3.4;
    g.strokeStyle = 'rgba(16,18,14,.82)';
    g.fillStyle = '#e8e4d6';
    for (const p of [...POIS].sort((a, b) => b.r - a.r)) {
      const size = Math.round(14 * s * (p.r > 40 ? 1 : 0.88));
      g.font = `600 ${size}px ${FACE}`;
      const l = g.measureText(p.name).width / 2 + 3,
        x = X(p.x),
        y = Y(p.z),
        r = p.r * k;
      if (x < -90 || y < -90 || x > w + 90 || y > h + 90 || under.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3])) continue;
      const at = [
        [x, Y(p.z + (LABEL[p.id] ?? -p.r - 9))],
        [x, y + r + size * 0.8],
        [x, y - r - size * 0.8],
        [x + r * 0.7 + l, y],
        [x - r * 0.7 - l, y],
      ].find(([a, b]) => free(a, b, l, size * 0.62));
      if (!at) continue;
      const [a, b] = at;
      taken.push([a - l, b - size * 0.62, a + l, b + size * 0.62]);
      g.strokeText(p.name, a, b);
      g.fillText(p.name, a, b);
    }
    for (const n of NAMES) {
      const a = X(n.x),
        b = Y(n.z),
        size = Math.round(14 * s * (n.size ?? 1)),
        turn = ((n.turn ?? 0) * Math.PI) / 180;
      g.font = `italic 500 ${size}px ${FACE}`;
      g.letterSpacing = n.kind === 'hill' ? '3px' : '1px';
      const l = g.measureText(n.text).width / 2,
        t = size * 0.55;
      // whole or not at all: along its line it must meet neither another name nor the edge
      if (
        [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].every((f) => {
          const x = a + f * l * Math.cos(turn),
            y = b + f * l * Math.sin(turn);
          return x > t && y > t && x < w - t && y < h - t && free(x, y, t, t);
        })
      ) {
        g.save();
        g.translate(a, b);
        g.rotate(turn);
        g.fillStyle = n.kind === 'water' ? '#7ba1b8' : 'rgba(214,200,168,.5)';
        g.fillText(n.text, 0, 0);
        g.restore();
      }
      g.letterSpacing = '0px';
    }
  }
}
