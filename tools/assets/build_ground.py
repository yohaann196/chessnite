"""Ground layers for the terrain shader: public/assets/world/ground_{color,nh}.webp (one 512 px square per layer, top to bottom).

    CHESSNITE_RAW=<packs> python tools/assets/build_ground.py

Colours are flattened on purpose: big soft shapes, little contrast, so characters stay readable on top.
"""
import json, os
import numpy as np
from PIL import Image, ImageFilter

RAW = os.environ['CHESSNITE_RAW']; ROOT = os.path.join(os.path.dirname(__file__), '../..'); OUT = os.path.join(ROOT, 'public/assets/world'); S = 512
G, ST, HP = f'{RAW}/ground/grass', f'{RAW}/ground/style', f'{RAW}/ground/hp4'


def load(p, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((S, S), Image.LANCZOS), np.float32) / 255
def blur(a, r):
    pad = int(r * 3) + 1; b = np.pad(a, ((pad, pad), (pad, pad)) + ((0, 0),) * (a.ndim - 2), mode='wrap'); lo, hi = b.min(), b.max(); q = ((b - lo) / max(1e-6, hi - lo) * 255).astype(np.uint8)
    im = Image.fromarray(q).filter(ImageFilter.GaussianBlur(r)); return (np.asarray(im, np.float32) / 255 * (hi - lo) + lo)[pad:-pad, pad:-pad]
def soften(c, detail=.6, sat=1.0, mean=None):
    """Keep `detail` of the contrast around the average colour and optionally move the average."""
    m = c.reshape(-1, 3).mean(0); d = (c - m) * detail; lum = d.mean(-1, keepdims=True); d = lum + (d - lum) * sat; return np.clip((m if mean is None else np.array(mean, np.float32)) + d, 0, 1)
def normal_from(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; n = np.stack([-gx, gy, np.ones_like(h)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); return n
def noise(freqs, seed, gain=.55):
    r = np.random.default_rng(seed); out = np.zeros((S, S), np.float32); a = 1; t = 0
    for f in freqs:
        g = r.random((f, f)).astype(np.float32); y, x = np.mgrid[0:S, 0:S] / S * f; xi, yi = x.astype(int), y.astype(int); u, v = x - xi, y - yi; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)
        q = g[yi % f, xi % f] * (1 - u) * (1 - v) + g[yi % f, (xi + 1) % f] * u * (1 - v) + g[(yi + 1) % f, xi % f] * (1 - u) * v + g[(yi + 1) % f, (xi + 1) % f] * u * v; out += q * a; t += a; a *= gain
    return out / t
def norm01(h): return (h - h.min()) / (h.max() - h.min() + 1e-6)


L = {}
# grass: only light and dark, the biome tint gives the hue. Blade strokes are drawn so it matches the instanced tufts.
g = load(f'{G}/grass_02.png').mean(-1); g = norm01(g - blur(g, 24)); rng = np.random.default_rng(4); strokes = np.full((S, S), .5, np.float32)
canvas = Image.new('F', (S, S), 0.5)
from PIL import ImageDraw
dr = ImageDraw.Draw(canvas)
for i in range(9000):
    x, y = rng.random(2) * S; a = rng.normal(-np.pi / 2, .55); l = rng.uniform(7, 17); v = float(np.clip(.5 + rng.normal(0, .17), .1, .95)); dx, dy = np.cos(a) * l, np.sin(a) * l
    for ox in (-S, 0, S):
        for oy in (-S, 0, S):
            if -20 < x + ox < S + 20 and -20 < y + oy < S + 20: dr.line([(x + ox, y + oy), (x + ox + dx * .5, y + oy + dy * .5), (x + ox + dx * .9, y + oy + dy)], fill=v, width=2)
strokes = blur(np.asarray(canvas, np.float32), .7); h = norm01(strokes * .8 + g * .3); L['grass'] = (np.repeat(np.clip(.80 + (h - h.mean()) * .52, 0, 1)[..., None], 3, -1), h, normal_from(h, 2.2))
e = load(f'{ST}/hp_earth_ground.png'); eh = load(f'{ST}/hp_earth_ground_height.png', 'L'); L['path'] = (soften(e, .75, .9, (.70, .55, .39)), eh, normal_from(blur(eh, .6), 5))
c = load(f'{HP}/rock_03/rock_03.png'); ch = load(f'{HP}/rock_03/rock_03_h1.png', 'L'); L['cobble'] = (np.clip(soften(c, .9, 1.3, (.72, .69, .66)) * (.55 + .55 * np.clip(ch * 1.5, 0, 1))[..., None], 0, 1), ch, normal_from(blur(ch, 1), 4))
n = noise([3, 7, 15], 7); y, x = np.mgrid[0:S, 0:S] / S; rip = np.sin((y * 9 + (noise([2, 5], 3) - .5) * 1.6 + np.sin(x * 2 * np.pi) * .12) * 2 * np.pi) * .5 + .5; grain = noise([128, 256], 9); h = norm01(rip ** 1.4 * .7 + n * .5 + grain * .12); L['sand'] = (np.repeat(np.clip(.86 + (h - h.mean()) * .20 + (grain - .5) * .07, 0, 1)[..., None], 3, -1), h, normal_from(blur(h, 1.2), 5))
r = load(f'{HP}/rock_02/rock_02.png'); rh = r.mean(-1); rh = norm01(blur(rh, 1.2)); L['rock'] = (np.repeat(np.clip(soften(r, .62).mean(-1) + .26, 0, 1)[..., None], 3, -1) * np.array([1, .99, .97]), rh, normal_from(rh, 6))
h = norm01(noise([3, 6, 12, 24], 11) + noise([90, 200], 12) * .10); L['snow'] = (np.clip(.93 + (h - .5)[..., None] * np.array([.10, .075, .04]), 0, 1), h, normal_from(blur(h, 2), 9))
fur = np.abs(np.sin(y * 6 * np.pi)) ** .8; h = norm01(fur * .8 + eh * .35); L['soil'] = (np.clip(soften(e, .8, .8, (.44, .31, .21)) * (.62 + .5 * fur)[..., None], 0, 1), h, normal_from(blur(h, 1.4), 9))
# forest floor: leaves stamped on earth
base = Image.fromarray((soften(e, .7, .8, (.46, .31, .20)) * 255).astype(np.uint8)); hh = Image.new('L', (S, S), 60); rng = np.random.default_rng(8); pal = [(196, 84, 44), (214, 122, 52), (170, 62, 40), (224, 156, 70), (142, 74, 44), (188, 104, 60)]
for i in range(1500):
    l, w = rng.uniform(13, 24), rng.uniform(6, 11); t = np.linspace(0, 1, 9); o = np.sin(t * np.pi) ** .8 * w / 2; pts = np.concatenate([np.stack([(t - .5) * l, o], -1), np.stack([(t[::-1] - .5) * l, -o[::-1]], -1)]); a = rng.random() * 6.28; pts = pts @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]); p = rng.random(2) * S; col = np.array(pal[rng.integers(len(pal))]) * rng.uniform(.72, 1.05); d1, d2 = ImageDraw.Draw(base), ImageDraw.Draw(hh)
    for ox in (-S, 0, S):
        for oy in (-S, 0, S):
            if -20 < p[0] + ox < S + 20 and -20 < p[1] + oy < S + 20:
                q = [tuple(v) for v in pts + p + (ox, oy)]; d1.polygon([(u + 1.5, v + 2) for u, v in q], fill=(66, 42, 28)); d1.polygon(q, fill=tuple(int(k) for k in col)); d1.line([q[0], q[8]], fill=tuple(int(k * .78) for k in col)); d2.polygon(q, fill=int(110 + 130 * i / 1500))
lc = np.asarray(base, np.float32) / 255; h = blur(np.asarray(hh, np.float32) / 255, .8); L['litter'] = (soften(blur(lc, .6), .8), h, normal_from(h, 3))
k = load(f'{ST}/hp_ground_cracked.png'); kh = load(f'{ST}/hp_ground_cracked_height.png', 'L'); L['ash'] = (soften(blur(k, 1.2), .42, .8, (.40, .36, .47)), kh, normal_from(blur(kh, 1.2), 3.5))

order = ['grass', 'path', 'cobble', 'sand', 'rock', 'snow', 'soil', 'litter', 'ash']; json.dump(order, open(os.path.join(ROOT, 'src/data/ground.json'), 'w'))
col = np.concatenate([np.broadcast_to(L[k][0], (S, S, 3)) for k in order], 0); nh = np.concatenate([np.concatenate([L[k][2][..., :2] * .5 + .5, norm01(L[k][1])[..., None]], -1) for k in order], 0)
for name, a, q in (('ground_color', col, 84), ('ground_nh', nh, 82)):
    p = os.path.join(OUT, name + '.webp'); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, quality=q, method=6); print(name, a.shape, os.path.getsize(p))
if os.environ.get('SHEET'): Image.fromarray(np.concatenate([(np.concatenate([np.tile(np.broadcast_to(L[k][0], (S, S, 3)), (2, 2, 1))[::4, ::4] for k in order], 1) * 255).astype(np.uint8)], 0)).save(os.environ['SHEET'])
