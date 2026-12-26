"""Stack the CC0 kit textures into two strips that the game uploads as texture arrays.

layers_color.webp  : albedo, one 512px square per layer (order in src/data/layers.json)
layers_nr.webp     : normal x, normal y, roughness
"""
import json, os
import numpy as np
from PIL import Image

RAW = os.environ['CHESSNITE_RAW']; ROOT = os.path.join(os.path.dirname(__file__), '..', '..'); S = 512
V, P, N = (os.path.join(RAW, *p) for p in (('village', 'x', 'Textures'), ('props', 'x', 'Textures'), ('nature', 'x', 'Textures')))
OUT = os.path.join(ROOT, 'public', 'assets', 'world'); os.makedirs(OUT, exist_ok=True)


def img(p): return np.asarray(Image.open(p).convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255
def opt(p, d): return img(p) if os.path.exists(p) else np.full((S, S, 3), d, np.float32)


def tile_noise(freqs, seed):
    """Periodic value noise so generated layers tile."""
    r = np.random.default_rng(seed); out = np.zeros((S, S)); amp = 1.0; tot = 0
    for f in freqs:
        g = r.random((f, f)); x = np.arange(S) / S * f; i = np.floor(x).astype(int); t = x - i; t = t * t * (3 - 2 * t); j = (i + 1) % f
        a = g[np.ix_(i, i)]; b = g[np.ix_(i, j)]; c = g[np.ix_(j, i)]; d = g[np.ix_(j, j)]
        out += amp * ((a * (1 - t)[None] + b * t[None]) * (1 - t)[:, None] + (c * (1 - t)[None] + d * t[None]) * t[:, None]); tot += amp; amp *= .55
    return out / tot


def marble():
    n = tile_noise([3, 6, 12, 24, 48], 4); w = tile_noise([4, 8, 16, 32], 9); v = np.abs(np.sin((n * 2.2 + w * .9) * np.pi * 2)); k = np.clip(1 - v * 5.5, 0, 1) ** 1.6
    c = np.array([.95, .93, .88]) * (1 - .10 * (n[..., None] - .5) * 2) ; c = c * (1 - k[..., None] * .22 * np.array([.8, .9, 1.0])); return np.clip(c, 0, 1), .32 + .12 * w


def checker():
    m, _ = marble(); g = (np.arange(S) * 2 // S); q = (g[:, None] + g[None]) % 2; d = np.array([.17, .15, .20]) * (1 + .5 * (tile_noise([5, 11, 23], 3)[..., None] - .5)); c = np.where(q[..., None] == 0, m * .97, d)
    e = np.minimum(np.arange(S) % (S // 2), S // 2 - 1 - np.arange(S) % (S // 2)); e = np.minimum(e[:, None], e[None]); c = c * np.clip(.62 + e / 7, 0, 1)[..., None]; h = np.clip(e / 5, 0, 1)
    return np.clip(c, 0, 1), np.where(q == 0, .28, .2), h


def normal_from_height(h, k):
    gx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; l = np.sqrt(gx ** 2 + gy ** 2 + 1); return np.stack([gx / l * .5 + .5, gy / l * .5 + .5], -1)


FLAT = np.full((S, S, 2), .5, np.float32)
def paint_nr(c, k=2.2, r=.85): return np.concatenate([normal_from_height(c.mean(-1), k), np.full((S, S, 1), r)], -1)
def nr(n, r): return np.concatenate([n[..., :2], r[..., None] if r.ndim == 2 else r], -1)


def village(t, orm=True):
    n = opt(f'{V}/T_{t}_Normal.png', .5); r = opt(f'{V}/T_{t}_ORM.png', .85)[..., 1] if os.path.exists(f'{V}/T_{t}_ORM.png') else opt(f'{V}/T_{t}_Roughness.png', .85)[..., 0]; return img(f'{V}/T_{t}_BaseColor.png'), nr(n, r)
def prop(t): return img(f'{P}/T_Trim_{t}_BaseColor.png'), nr(img(f'{P}/T_Trim_{t}_Normal.png'), img(f'{P}/T_Trim_{t}_ORM.png')[..., 1])


mc, mr = marble(); cc, cr, ch = checker(); fl = np.repeat((.97 + .03 * (tile_noise([24, 48, 96], 8) - .5) * 2)[..., None], 3, -1)
bn = lambda b: nr(opt(f'{N}/{b}_Normal.png', .5), np.full((S, S), .92))
red = img(f'{V}/T_RedBrick_BaseColor.png'); dark = img(f'{N}/Bark_DeadTree.png'); bark = img(f'{N}/Bark_TwistedTree.png') if not os.path.exists(f'{N}/Bark_NormalTree.png') else img(f'{N}/Bark_NormalTree.png')
rk, rd, mu, pr = (img(f'{N}/{f}.png') for f in ('Rocks_Diffuse', 'Rocks_Desert_Diffuse', 'Mushrooms', 'PathRocks_Diffuse'))
L = dict(brick=village('Brick'), plaster=village('Plaster'), redbrick=(red, village('Brick')[1]), rocktrim=village('RockTrim'), rooftiles=village('RoundTiles'), unevenbrick=village('UnevenBrick'), woodtrim=village('WoodTrim'),
         propcloth=prop('Cloth'), propfurniture=prop('Furniture'), propmetal=prop('Metal'), propmisc=prop('Props'), barkdark=(dark, bn('Bark_DeadTree')), bark=(bark, bn('Bark_NormalTree')),
         rock=(rk, paint_nr(rk, 1.6)), rockdesert=(rd, paint_nr(rd, 1.6)), mushroom=(mu, paint_nr(mu, 1.2, .6)), pathrock=(pr, paint_nr(pr, 1.6)), marble=(mc, nr(FLAT, mr)), checker=(cc, nr(normal_from_height(ch, 2.5), cr)), flat=(fl, nr(FLAT, np.full((S, S), .85))))
tl, tn = village('RoundTiles'); lum = np.clip((tl @ np.array([.45, .40, .15]))[..., None] * 1.75, 0, 1); L['slate'] = (np.repeat(lum, 3, -1), tn)   # slate=
for k in ('brick', 'unevenbrick'):   # paler stone: castles should read as ivory, and dark tints still work
    c, nr = L[k]; m = c.reshape(-1, 3).mean(0); g = c.mean(-1, keepdims=True); L[k] = (np.clip((g + (c - g) * .55) * (.70 / m.mean()), 0, 1), nr)
order = json.load(open(os.path.join(ROOT, 'src', 'data', 'layers.json')))
for i, name in ((0, 'layers_color'), (1, 'layers_nr')):
    strip = np.concatenate([np.clip(L[k][i], 0, 1) for k in order], 0); im = Image.fromarray((strip * 255 + .5).astype(np.uint8)); p = os.path.join(OUT, name + '.webp'); im.save(p, quality=84 if i == 0 else 80, method=6); print(name, im.size, os.path.getsize(p))

# ---- foliage: colour on the left, coverage on the right (so transparent pixels keep their colour)
LEAF = ['Leaves_NormalTree', 'Leaves_TwistedTree', 'Leaf_Pine', 'Leaves', 'Flowers']; rows = []
var = tile_noise([4, 9, 20, 44], 21)
for f in LEAF:
    a = np.asarray(Image.open(f'{N}/{f}.png').convert('RGBA').resize((S, S), Image.LANCZOS), np.float32) / 255; rgb, al = a[..., :3].copy(), a[..., 3]
    if f in ('Leaves', 'Flowers'):
        w = (al > .5).astype(np.float32); c = rgb * w[..., None]
        for r in (2, 4, 8, 16, 32):
            from PIL import ImageFilter
            bl = lambda x: np.asarray(Image.fromarray((np.clip(x, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
            cw, cc_ = bl(w), np.stack([bl(c[..., i]) for i in range(3)], -1); fill = cc_ / np.maximum(cw, 1e-3)[..., None]; miss = (w < .5) & (cw > .02); c[miss] = np.clip(fill[miss], 0, 1); w[miss] = 1
        rgb = np.where(w[..., None] > 0, c, .5)
    else: rgb = np.repeat((.80 + .28 * var)[..., None], 3, -1)
    rows.append(np.concatenate([np.clip(rgb, 0, 1), np.repeat(al[..., None], 3, -1)], 1))
im = Image.fromarray((np.concatenate(rows, 0) * 255 + .5).astype(np.uint8)); p = os.path.join(OUT, 'leaves.webp'); im.save(p, quality=86, method=6); print('leaves', im.size, os.path.getsize(p))
