"""
Small things that fly about, and what bullets leave behind.
Usage: python bits.py <out folder>     (needs numpy, pillow)
Writes bits.npy: 64 pictures of 128 x 128 x 4 (light from above, glow, light from the right, cover), and holes.png.
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

N = 128
rng = np.random.default_rng(4)
Y, X = np.mgrid[0:N, 0:N]
x, y = (X + .5) / N * 2 - 1, 1 - (Y + .5) / N * 2
R, A = np.hypot(x, y), np.arctan2(y, x)
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))


def noise(n, seed, wrap=False, octaves=4, size=N):
    """smooth noise, 0..1"""
    r = np.random.default_rng(seed); out = np.zeros((size, size)); amp = 1; tot = 0
    for o in range(octaves):
        g = r.random((n * 2 ** o + 1,) * 2)
        if wrap: g[-1] = g[0]; g[:, -1] = g[:, 0]
        t = np.linspace(0, n * 2 ** o, size, endpoint=False); i = t.astype(int); f = t - i; f = f * f * (3 - 2 * f)
        a = g[i][:, i] * (1 - f)[:, None] + g[i + 1][:, i] * f[:, None]; b = g[i][:, i + 1] * (1 - f)[:, None] + g[i + 1][:, i + 1] * f[:, None]
        out += (a * (1 - f)[None] + b * f[None]) * amp; tot += amp; amp *= .5
    return out / tot


def cell(top=0., glow=0., right=0., cover=0.):
    return np.stack([np.broadcast_to(np.asarray(v, float), (N, N)) for v in (top, glow, right, cover)], -1)


def lump(scale, planes, seed, rough=.25, spin=None, fit=True):
    """a broken piece of something: the space inside a few random planes"""
    r = np.random.default_rng(seed)
    d = np.concatenate([r.normal(size=(planes, 3)), np.eye(3), -np.eye(3)]); d /= np.linalg.norm(d, axis=1)[:, None]; w = .62 + .3 * r.random(planes + 6)
    n = d / np.array(scale); l = np.linalg.norm(n, axis=1); n /= l[:, None]; w = w / l
    a = spin if spin is not None else r.random() * 6.28; c, s = np.cos(a), np.sin(a)
    u, v = x * c + y * s, -x * s + y * c
    front, back, f_n = np.full((N, N), 9.), np.full((N, N), -9.), np.zeros((N, N, 3))
    k = (noise(9, seed + 50) - .5) * rough * min(scale)
    for q, e in zip(n, w):
        z = e + k * .3 - q[0] * u - q[1] * v
        if abs(q[2]) < 1e-3: front[z < 0] = -9; continue
        z = z / q[2]
        if q[2] > 0: m = z < front; front[m] = z[m]; f_n[m] = q
        else: back = np.maximum(back, z)
    gx, gy = np.gradient(noise(14, seed + 9), axis=1) * 9, -np.gradient(noise(14, seed + 9), axis=0) * 9
    m = np.stack([f_n[..., 0] + gx * rough, f_n[..., 1] + gy * rough, f_n[..., 2]], -1); m /= np.linalg.norm(m, axis=-1)[..., None]
    wx, wy = m[..., 0] * c - m[..., 1] * s, m[..., 0] * s + m[..., 1] * c
    cover = ss(-.01, .03, front - back)
    if fit and (cover[:3].max() > .1 or cover[-3:].max() > .1 or cover[:, :3].max() > .1 or cover[:, -3:].max() > .1): return lump([v * .9 for v in scale], planes, seed, rough, spin)
    g = .75 + .5 * noise(20, seed + 3)
    lit = lambda q: np.clip((.42 + .58 * q) * g, 0, 1)
    return cell(lit(wy), 0, lit(wx), cover)


def star(seed, lobes):
    """a muzzle flash from the front"""
    r = np.random.default_rng(seed); a0 = r.random() * 6.28; reach = np.full((N, N), .16)
    for i in range(lobes):
        a = a0 + i * 6.283 / lobes + r.normal() * .16; d = np.abs((A - a + np.pi) % (2 * np.pi) - np.pi)
        reach = np.maximum(reach, (.50 + .42 * r.random()) * np.exp(-(d / (.13 + .1 * r.random())) ** 2))
    n = noise(7, seed + 1); reach = reach * (.72 + .56 * n) + .05
    g = np.clip(1 - R / np.maximum(reach, .02), 0, 1) ** .8 * (.7 + .6 * noise(11, seed + 2)); g = g + np.exp(-(R / .15) ** 2) * 1.2
    g *= ss(1, .86, R)
    return cell(.5, np.clip(g, 0, 1), .5, np.clip(g * 1.3, 0, 1) * .55)


def jet(seed, wide):
    """a muzzle flash from the side: the barrel is at the bottom"""
    r = np.random.default_rng(seed); t = (y + 1) / 2; n = noise(5, seed + 1); m = noise(12, seed + 2)
    top = .62 + .3 * r.random(); w = wide * (np.sin(np.clip(t / top, 0, 1) ** .62 * np.pi) ** .8 + .10 * (t < .1)) * (.7 + .6 * n)
    q = np.abs(x + (n - .5) * .35 * t) / np.maximum(w, .004); g = np.clip(1.15 - q, 0, 1) ** .75 * ss(0, .015, t) * (.62 + .7 * m)
    for i in range(3):  # tongues to the sides from the brake
        a = r.normal() * .4 + (1 if i % 2 else -1) * (.95 + .3 * r.random()); u, v = x * np.cos(a) - (y + .9) * np.sin(a), x * np.sin(a) + (y + .9) * np.cos(a)
        g += np.clip(1 - np.abs(u) / (.055 + .05 * n), 0, 1) * ss(.0, .06, v) * ss(.34 + .3 * r.random(), .05, v) * .9
    g *= ss(1.0, .8, np.abs(x)) * ss(top, top * .84, t)
    return cell(.5, np.clip(g, 0, 1), .5, np.clip(g * 1.2, 0, 1) * .5)


def leaf(seed):
    a = seed * 1.1; u, v = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a); t = np.clip((u + .8) / 1.6, 0, 1)
    w = np.sin(t ** .8 * np.pi) * .34 * (1 + .12 * np.sin(u * 40)); vein = np.exp(-(v / .02) ** 2) + .4 * (np.sin((np.abs(v) * 1.2 - u) * 30) > .8)
    l = np.clip(.62 + v * .9 + vein * .12, 0, 1)
    return cell(l, 0, np.clip(.62 + u * .3, 0, 1), ss(0, .03, w - np.abs(v)) * (np.abs(u) < .8))


def main(out):
    c = [cell()] * 64
    for i in range(4): c[i] = star(20 + i, [5, 6, 4, 7][i]); c[4 + i] = jet(40 + i, [.20, .26, .17, .30][i])
    c[8] = cell(1, np.exp(-(R / .36) ** 2) * ss(1, .7, R), 1, np.exp(-(R / .36) ** 2) * ss(1, .7, R))                    # soft light
    c[9] = cell(1, np.exp(-(x / .10) ** 2) * ss(1, .2, np.abs(y)) ** 1.4, 1, np.exp(-(x / .10) ** 2) * ss(1, .2, np.abs(y)))  # spark
    r = np.exp(-((R - .84) / .035) ** 2) + .16 * ss(.3, .84, R) * ss(.9, .84, R); c[10] = cell(1, r, 1, r * .6)          # pressure wave
    d = ss(.42, .30, np.hypot(x, y * .72 + .02)); c[11] = cell(np.clip(.35 + y + .9 * np.exp(-(np.hypot(x + .1, y - .16) / .1) ** 2), 0, 1), 0, np.clip(.4 + x, 0, 1), d * .8)  # drop
    for i in range(4):
        c[12 + i] = lump((.62, .55 + .1 * i, .6), 16, 100 + i, .55)          # clod
        c[16 + i] = lump((.70, .46 + .08 * i, .5), 9, 120 + i, .18)          # stone
        c[20 + i] = lump((.90, .10 + .03 * i, .12), 12, 140 + i, .35)        # splinter
    c[24], c[25] = leaf(1), leaf(3)
    f = sum(np.exp(-((x * np.sin(a) - y * np.cos(a)) / .035) ** 2) * ss(.8, .7, R) for a in np.arange(3) * np.pi / 3); c[26] = cell(1, 0, 1, np.clip(f + np.exp(-(R / .2) ** 2), 0, 1) * .8)  # flake
    e = np.exp(-(R / .24) ** 2); c[27] = cell(1, np.clip(e * 1.6, 0, 1), 1, e)                                          # ember
    for i in range(4):                                                                                                 # spray of dirt, thrown upward from the bottom
        n1, n2 = noise(6, 200 + i), noise(18, 210 + i); t = (y + 1) / 2; w = .10 + .62 * t ** .8
        g = np.clip(1.1 - np.abs(x + (n1 - .5) * .5 * t) / w, 0, 1) * ss(.0, .06, t) * ss(1., .35 + .3 * n1, t) * ss(.36, .62, n2 * .7 + n1 * .3 + (1 - t) * .24)
        c[28 + i] = cell(np.clip(.35 + .7 * n2, 0, 1), 0, np.clip(.4 + .3 * n1 + x * .3, 0, 1), np.clip(g * 1.5, 0, 1))
    for i in range(4):                                                                                                 # thin wisps
        n1, n2 = noise(3, 230 + i), noise(9, 240 + i); g = ss(1, .15, R + (n1 - .5) * .9) * ss(.30, .75, n1 * .6 + n2 * .4) * .8
        c[32 + i] = cell(np.clip(.6 + .4 * (n2 - .5) + .2 * y, 0, 1), 0, np.clip(.6 + .4 * (n1 - .5) + .2 * x, 0, 1), g)
    np.save(os.path.join(out, 'bits'), np.stack(c).astype(np.float16))

    # holes: twice this times what is behind it, so .5 changes nothing
    S = 256; Yy, Xx = np.mgrid[0:S, 0:S]; u, v = (Xx + .5) / S * 2 - 1, 1 - (Yy + .5) / S * 2; rr, aa = np.hypot(u, v), np.arctan2(v, u)
    def ring(seed, k): return noise(4, seed, False, 4, S) if k is None else k
    out_im = np.full((S * 2, S * 4), .5)
    def put(i, im): out_im[(i // 4) * S:(i // 4 + 1) * S, (i % 4) * S:(i % 4 + 1) * S] = np.clip(im, 0, 1)
    for i in range(2):   # masonry: a pale, chipped crater around a dark hole
        n1, n2 = noise(5, 300 + i, False, 5, S), noise(22, 310 + i, False, 3, S); q = rr / (.62 + .7 * (n1 - .5))
        im = .5 + .20 * ss(1, .72, q) * (.55 + .9 * n2) - .12 * ss(.9, .5, q) * (n2 < .5) - .10 * np.exp(-((q - 1) / .08) ** 2)
        im = im * (1 - ss(.34, .20, q)) + .03 * ss(.34, .20, q); im -= .10 * ss(1, .4, rr) * n1; put(i, .5 + (im - .5) * ss(1, .86, rr))
    n1 = noise(5, 320, False, 5, S); q = rr / (.34 + .10 * (n1 - .5))   # sheet metal: bright bent lip
    im = .5 + .42 * np.exp(-((q - 1.12) / .12) ** 2) * (.55 + .45 * np.sin(aa + 2.2)) - .16 * np.exp(-((q - 1.7) / .5) ** 2); im = im * (1 - ss(1.02, .9, q)) + .012 * ss(1.02, .9, q); put(2, .5 + (im - .5) * ss(1, .8, rr))
    n1 = noise(4, 330, False, 5, S); g = noise(30, 331, False, 2, S)      # wood: torn along the grain
    q = np.hypot(u * 1.15, v / (1.7 + 1.4 * noise(12, 332, False, 2, S)[S // 2][None, :])) / .34
    im = .5 + .26 * ss(1.6, .9, q) * (.4 + .9 * g) ; im = im * (1 - ss(.95, .62, q)) + .03 * ss(.95, .62, q); put(3, .5 + (im - .5) * ss(1, .84, rr))
    for i in range(2):   # soot
        n1, n2 = noise(4, 340 + i, False, 5, S), noise(16, 350 + i, False, 3, S)
        ray = noise(7, 360 + i, True, 3, S)[((aa / 6.2832 + .5) * (S - 1)).astype(int), (rr * 24).astype(int) % S]
        k = ss(1.02, .12, rr / (.62 + .52 * ray) + (n1 - .5) * .45); put(4 + i, .5 - .455 * np.clip(k * (.85 + .4 * n2), 0, 1) * ss(1, .84, rr))
    n1, n2 = noise(6, 370, False, 5, S), noise(20, 371, False, 3, S); q = rr / (.72 + .4 * (n1 - .5)); put(6, .5 - .22 * ss(1, .3, q) * (.6 + .8 * n2) + .12 * np.exp(-((q - .95) / .12) ** 2) * n2)  # turned earth
    w = 9; ce = np.random.default_rng(9).random((w, w, 2)); d1, d2 = np.full((S, S), 9.), np.full((S, S), 9.)
    for i in range(w):
        for j in range(w):
            d = np.hypot((u + 1) / 2 * w - i - ce[i, j, 0], (v + 1) / 2 * w - j - ce[i, j, 1]); m = d < d1; d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1)
    put(7, .5 - .4 * ss(.07, .0, (d2 - d1) * (.4 + rr)) * ss(.98, .4, rr) + .18 * ss(.5, 0, rr) * noise(12, 372, False, 3, S))   # cracks
    Image.fromarray((out_im * 255 + .5).astype(np.uint8)).save(os.path.join(out, 'holes.png'))


main(sys.argv[1])
