/**
 * The cloth of a camouflage net, two metres square: scraps in leaf shapes tied over a coarse net. Drawn, not photographed.
 * No scrap is cut off at the sides, so that several pictures can lie side by side with their edges over one another.
 */
import sharp from 'sharp';

const TONES = ['#6b7046', '#77734e', '#59613d', '#857c5b', '#626a43', '#4d5535', '#7d7a57'];

export async function garnish(S, r) {
  const n = (v) => v.toFixed(1),
    tint = (c, f) => `rgb(${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * f)))).join(',')})`,
    k = S / 512,
    scraps = [];
  const cells = 12;
  for (let j = 0; j < cells; j++)
    for (let i = 0; i < cells; i++) {
      const edge = 46 * k,
        x = edge + ((i + 0.1 + r() * 0.8) / cells) * (S - 2 * edge),
        y = edge + ((j + 0.1 + r() * 0.8) / cells) * (S - 2 * edge),
        a = r() * 6.283,
        L = (58 + r() * 44) * k,
        W = (13 + r() * 9) * k,
        bend = (r() - 0.5) * 0.7,
        lobes = [2 + r() * 2.2, 2 + r() * 2.2],
        off = [r() * 3, r() * 3],
        // points along both sides of a bent spine
        at = (t, side) => {
          const q = (t - 0.5) * bend,
            sx = (t - 0.5) * L * Math.cos(q),
            sy = (t - 0.5) * L * Math.sin(q),
            w = side
              ? side *
                W *
                Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.03)) ** 0.55 *
                (0.5 + 0.5 * Math.abs(Math.sin(lobes[side > 0 ? 0 : 1] * Math.PI * t + off[side > 0 ? 0 : 1])))
              : 0,
            u = sx - Math.sin(q) * w,
            v = sy + Math.cos(q) * w;
          return [x + Math.cos(a) * u - Math.sin(a) * v, y + Math.sin(a) * u + Math.cos(a) * v];
        },
        T = Array.from({ length: 12 }, (_, q) => q / 11),
        path = (pts) => `M${pts.map((p) => p.map(n).join(' ')).join('L')}Z`,
        one = T.map((t) => at(t, 1)),
        two = T.map((t) => at(t, -1)),
        mid = T.map((t) => at(t, 0));
      scraps.push({
        o: r(),
        all: path([...one, ...two.reverse()]),
        half: path([...one, ...[...mid].reverse()]),
        tone: TONES[Math.floor(r() * TONES.length)],
        f: 0.88 + r() * 0.26,
        lit: 1.08 + r() * 0.1,
        fold: r() < 0.5,
        creases: [0.25, 0.45, 0.65, 0.8]
          .filter(() => r() < 0.6)
          .map(
            (t) =>
              `M${at(t, 1).map(n).join(' ')}L${at(t + 0.1, -1)
                .map(n)
                .join(' ')}`,
          ),
      });
    }
  scraps.sort((a, b) => a.o - b.o);
  const cords = (w, c) => {
      let d = '';
      for (let i = 1; i < 20; i++) {
        const q = (i * S) / 20,
          b = () => (r() - 0.5) * 5 * k;
        d += `M${n(q + b())} 0Q${n(q + b())} ${n(S / 3)} ${n(q + b())} ${S}M0 ${n(q + b())}Q${n(S / 3)} ${n(q + b())} ${S} ${n(q + b())}`;
      }
      return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
    },
    open = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">`,
    net = cords(1.7 * k, '#fff'),
    paint = [],
    mask = [];
  for (const s of scraps) {
    paint.push(
      `<path d="${s.all}" transform="translate(${n(2.5 * k)} ${n(3.5 * k)})" fill="#000" opacity=".5" filter="url(#b)"/>`,
      `<path d="${s.all}" fill="${tint(s.tone, s.f * (s.fold ? s.lit : 2 - s.lit))}"/>`,
      `<path d="${s.half}" fill="${tint(s.tone, s.f * (s.fold ? 2 - s.lit : s.lit))}"/>`,
      `<path d="${s.creases.join('')}" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="${n(1.6 * k)}"/>`,
      `<path d="${s.all}" fill="none" stroke="#1c1d10" stroke-opacity=".35" stroke-width="${n(1.3 * k)}"/>`,
    );
    mask.push(`<path d="${s.all}" fill="#fff"/>`);
  }
  const raw = (svg) => sharp(Buffer.from(svg)).resize(S, S).ensureAlpha().raw().toBuffer(),
    [c, m] = await Promise.all([
      raw(
        `${open}<filter id="b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${n(2.6 * k)}"/></filter><rect width="${S}" height="${S}" fill="#4a4735"/>${net.replace('#fff', '#5d583f')}${paint.join('')}</svg>`,
      ),
      raw(`${open}${net}${mask.join('')}</svg>`),
    ]);
  for (let i = 0; i < S * S; i++) {
    // the weave
    const f = 0.95 + r() * 0.1 + (((i % S) + Math.floor(i / S)) % 2 ? 0.02 : -0.02);
    for (let q = 0; q < 3; q++) c[i * 4 + q] = Math.min(255, c[i * 4 + q] * f);
    c[i * 4 + 3] = m[i * 4 + 3];
  }
  return c;
}
