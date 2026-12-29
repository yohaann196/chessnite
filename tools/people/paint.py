"""Paint for finished people. Every dot of the picture knows where on the body it lies, so cloth, camouflage, mud and
patches are laid on in metres instead of pixels, and patterns run on across seams.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

REG = ['none', 'head', 'neck', 'torso', 'pelvis', 'upperarm', 'forearm', 'hand', 'thigh', 'calf', 'foot']
FONT = os.environ.get('GEAR_FONT', '')  # a condensed bold face for name tapes


def region(bone):
    b = bone.lower()
    for key, r in (('finger', 'hand'), ('hand', 'hand'), ('forearm', 'forearm'), ('foretwist', 'forearm'), ('upperarm', 'upperarm'), ('armtwist', 'upperarm'),
                   ('clavicle', 'torso'), ('toe', 'foot'), ('foot', 'foot'), ('calf', 'calf'), ('thigh', 'thigh'), ('spine', 'torso'), ('neck', 'neck'), ('pelvis', 'pelvis')):
        if key in b:
            return REG.index(r)
    return REG.index('head') if any(k in b for k in ('head', 'eye', 'jaw', 'mouth', 'lip', 'cheek', 'brow', 'nose', 'tongue')) else 0


# ---------------------------------------------------------------- noise
_r = np.random.default_rng(11)
_PERM = np.concatenate([_p := _r.permutation(256), _p]).astype(np.int32)
_G = _r.normal(size=(256, 3)).astype(np.float32)
_G /= np.linalg.norm(_G, axis=1, keepdims=True)


def noise(p, seed=0):
    """smooth 3D noise, about -1…1, one bump per unit"""
    p = np.asarray(p, np.float32) + np.float32(seed * 17.31)
    i = np.floor(p).astype(np.int32)
    f = p - i
    i &= 255
    u = f * f * f * (f * (f * 6 - 15) + 10)
    out = np.zeros(p.shape[:-1], np.float32)
    for c in range(8):
        d = np.array([c & 1, c >> 1 & 1, c >> 2 & 1], np.int32)
        h = _PERM[_PERM[_PERM[(i[..., 0] + d[0]) & 255] + ((i[..., 1] + d[1]) & 255) & 255] + ((i[..., 2] + d[2]) & 255) & 255]
        w = np.prod(np.where(d == 1, u, 1 - u), -1)
        out += w * np.einsum('...k,...k->...', _G[h], f - d)
    return out * 1.7


def fbm(p, octaves=3, gain=.5, seed=0):
    p = np.asarray(p, np.float32)
    a, s, t = 1., 0., 0.
    for k in range(octaves):
        s = s + a * noise(p * (2.03 ** k), seed + k * 3)
        t += a
        a *= gain
    return s / t


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(c):
    c = c.lstrip('#')
    return np.array([int(c[i:i + 2], 16) / 255 for i in (0, 2, 4)], np.float32)


# ---------------------------------------------------------------- camouflage: a ground colour and layers of (metres, stretch, threshold, softness, colour, strength)
CAMO = {
    'mtp': ('#8a8063', [(.26, (1, .8, 1), -.02, .30, '#74744f', .8), (.105, (.75, 1.7, .75), .16, .035, '#5f6543', 1), (.085, (.7, 1.9, .7), .24, .03, '#5a4631', 1), (.055, (.8, 1.5, .8), .30, .03, '#3f4130', 1),
                        (.032, (.5, 2.4, .5), .36, .04, '#b3a684', 1)]),
    'woodland': ('#7c7452', [(.17, (.8, 1.35, .8), .02, .02, '#4d5a34', 1), (.15, (.8, 1.4, .8), .15, .02, '#4a3826', 1), (.095, (.7, 1.9, .7), .27, .02, '#23241c', 1)]),
    'ranger': ('#565a44', [(.2, (1, 1.2, 1), 0, .5, '#4b4f3a', .8), (.05, (1, 1, 1), .1, .5, '#646750', .4)]),
    'forest': ('#4f5a3c', [(.14, (.8, 1.5, .8), .04, .03, '#39442c', 1), (.1, (.7, 1.8, .7), .2, .03, '#5d5236', 1), (.05, (.6, 2, .6), .3, .03, '#20251a', 1), (.028, (1, 1, 1), .38, .04, '#7d8259', .8)]),
    'fleck': ('#77775a', [(.07, (1, 1, 1), .02, .05, '#53603d', 1), (.055, (1, 1, 1), .16, .04, '#5a4632', 1), (.045, (1, 1, 1), .24, .04, '#2f3728', 1), (.02, (1, 1, 1), .34, .05, '#53603d', 1), (.018, (1, 1, 1), .38, .05, '#23231d', 1)]),
    'arid': ('#a08c69', [(.22, (1, .9, 1), 0, .3, '#8f7c5b', .8), (.1, (.75, 1.6, .75), .2, .03, '#7b684a', 1), (.07, (.6, 2, .6), .28, .03, '#67563f', 1), (.035, (.5, 2.2, .5), .36, .04, '#bfae8a', 1)]),
    'snow': ('#c9cac5', [(.3, (1, 1, 1), 0, .4, '#b9bbb8', .8), (.06, (.7, 1.8, .7), .32, .03, '#8f948f', 1), (.03, (.7, 1.8, .7), .38, .03, '#6b7069', 1)]),
    'night': ('#24272b', [(.2, (1, 1.2, 1), 0, .4, '#1c1e22', .9), (.1, (.7, 1.7, .7), .2, .04, '#15161a', 1), (.05, (.7, 1.8, .7), .3, .05, '#343a40', .7)]),
    'black': ('#1f2022', [(.2, (1, 1, 1), 0, .5, '#191a1c', .8)]),
    'urban': ('#6b6f70', [(.16, (.8, 1.3, .8), .03, .03, '#4f5456', 1), (.11, (.7, 1.8, .7), .18, .03, '#36393b', 1), (.045, (.7, 1.8, .7), .32, .03, '#8b8f8f', 1)]),
    'wolf': ('#565a5d', [(.22, (1, 1, 1), 0, .5, '#4b4f53', .8)]),
    'slate': ('#3f464b', [(.22, (1, 1, 1), 0, .5, '#363c41', .9), (.05, (1, 1, 1), .1, .5, '#4c5458', .4)]),
    'navy': ('#262f3a', [(.2, (1, 1, 1), 0, .5, '#1e2630', .9), (.05, (1, 1, 1), .1, .5, '#313c48', .4)]),
    'coyote': ('#86714f', [(.22, (1, 1, 1), 0, .5, '#7a6646', .8)]),
    'tan': ('#9c8a69', [(.22, (1, 1, 1), 0, .5, '#8f7d5e', .8)]),
    'white': ('#cfcfca', [(.25, (1, 1, 1), 0, .5, '#bfc0bc', .8)]),
    'olive': ('#575a3c', [(.22, (1, 1, 1), 0, .5, '#4c4f34', .8)]),
    'maroon': ('#5d211f', [(.2, (1, 1, 1), 0, .5, '#4c1a19', .9), (.05, (1, 1, 1), .1, .5, '#6b2b27', .4)]),
}


def camo(name, p, seed=0):
    """colour of a cloth at the points p (metres); a plain '#rrggbb' works as well"""
    if name.startswith('#'):
        return np.broadcast_to(rgb(name), p.shape).copy()
    ground, layers = CAMO[name]
    c = np.broadcast_to(rgb(ground), p.shape).copy()
    for k, (size, stretch, thr, soft, colour, strength) in enumerate(layers):
        n = fbm(p * np.array(stretch, np.float32) / size, 3 if size > .06 else 2, .5, seed + 5 * k)
        c += (rgb(colour) - c) * (step(thr - soft, thr + soft, n) * strength)[..., None]
    return c


# ---------------------------------------------------------------- where every dot lies
def garments(tv, uv, P, reg):
    """gloves, boots, sleeves and trousers end where their pieces of the photograph end, not where a bone does"""
    n = len(tv)
    key = np.stack([tv.ravel(), *(np.round(uv.reshape(-1, 2) * 4).astype(np.int64).T)], 1)
    _, ids = np.unique(key, axis=0, return_inverse=True)
    up = np.arange(ids.max() + 1)

    def root(i):
        while up[i] != i:
            up[i] = up[up[i]]; i = up[i]
        return i
    for a, b, c in ids.reshape(n, 3):
        ra, rb, rc = root(a), root(b), root(c)
        up[rb] = ra; up[root(rc)] = ra
    isle = np.array([root(a) for a in ids.reshape(n, 3)[:, 0]])
    area = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1) + 1e-9
    hand, fore, foot, calf = (REG.index(r) for r in ('hand', 'forearm', 'foot', 'calf'))
    reg = reg.copy()
    for k in np.unique(isle):
        t = isle == k; r = reg[t]; a = area[t] / area[t].sum()
        share = lambda *q: a[np.isin(r, q)].sum()
        if share(hand) > .5: reg[t] = hand
        elif 0 < share(hand) < .28 and share(hand, fore) < .995:
            h = t & (reg == hand)
            # only a cuff, not a sleeve that has the whole hand on its end
            if np.ptp(P[h].reshape(-1, 3), axis=0).max() < .13: reg[h] = fore
        if share(foot, calf) > .98 and P[t][..., 1].max() < .42: reg[t] = foot
        elif 0 < share(foot) < .28: reg[t & (reg == foot)] = calf
    return reg


class Maps:
    """pos, normal, region, piece for each dot of a W x H picture"""
    def __init__(self, mesh, W, H, turn):
        me = mesh.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        tl = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('loops', tl)
        tv = np.empty(n * 3, np.int32); me.loop_triangles.foreach_get('vertices', tv)
        tp = np.empty(n, np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
        no = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('normal', no)
        T = np.array(turn, np.float32)
        co, no = co.reshape(-1, 3) @ T.T, no.reshape(-1, 3) @ T.T
        uv = uv.reshape(-1, 2)[tl].reshape(n, 3, 2) * (W, -H) + (0, H)
        tv = tv.reshape(n, 3)
        groups = [region(g.name) for g in mesh.vertex_groups]
        w = np.zeros((len(me.vertices), len(REG)), np.float32)
        for v in me.vertices:
            for g in v.groups:
                w[v.index, groups[g.group]] += g.weight
        reg = w[tv].sum(1).argmax(1)
        pa = me.attributes.get('piece')
        piece = np.zeros(len(me.polygons), np.int32)
        if pa:
            pa.data.foreach_get('value', piece)
        piece = piece[tp]
        reg = garments(tv, uv, co[tv], reg)
        self.pos = np.zeros((H, W, 3), np.float32); self.nor = np.zeros((H, W, 3), np.float32)
        self.reg = np.zeros((H, W), np.uint8); self.piece = np.zeros((H, W), np.int16); self.ok = np.zeros((H, W), bool)
        P, N = co[tv], no[tv]
        lo = np.floor(uv.min(1) - .5).astype(int); hi = np.ceil(uv.max(1) + .5).astype(int)
        a, b, c = uv[:, 0], uv[:, 1], uv[:, 2]
        det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
        for i in np.flatnonzero(np.abs(det) > 1e-9):
            x0, y0 = max(lo[i, 0], 0), max(lo[i, 1], 0)
            x1, y1 = min(hi[i, 0], W), min(hi[i, 1], H)
            if x1 <= x0 or y1 <= y0:
                continue
            X = np.arange(x0, x1, dtype=np.float32)[None] + .5 - a[i, 0]
            Y = np.arange(y0, y1, dtype=np.float32)[:, None] + .5 - a[i, 1]
            e1, e2 = b[i] - a[i], c[i] - a[i]
            u = (X * e2[1] - e2[0] * Y) / det[i]
            v = (e1[0] * Y - X * e1[1]) / det[i]
            s = (u > -.03) & (v > -.03) & (u + v < 1.03)
            if not s.any():
                continue
            u, v = u[s][:, None], v[s][:, None]
            box = np.s_[y0:y1, x0:x1]
            self.pos[box][s] = P[i, 0] * (1 - u - v) + P[i, 1] * u + P[i, 2] * v
            self.nor[box][s] = N[i, 0] * (1 - u - v) + N[i, 1] * u + N[i, 2] * v
            self.reg[box][s] = reg[i]
            self.piece[box][s] = piece[i]
            self.ok[box][s] = True


def _box(a, r):
    """mean over (2r+1)² dots"""
    k = 2 * r + 1
    for ax in (0, 1):
        p = [(0, 0)] * a.ndim; p[ax] = (r + 1, r)
        c = np.cumsum(np.pad(a, p, mode='edge'), ax, dtype=np.float64)
        n = a.shape[ax]
        a = ((np.take(c, range(k, n + k), ax) - np.take(c, range(0, n), ax)) / k).astype(np.float32)
    return a


class Canvas:
    def __init__(self, col, nor, rough, maps, names=()):
        self.a = np.asarray(col, np.float32) / 255  # sRGB, alpha: .4 hole, .7 solid, 1 metal
        self.nor = np.asarray(nor, np.float32) / 255
        self.rough = np.asarray(rough, np.float32) / 255
        self.m = maps
        self.names = list(names)  # what the piece numbers mean
        self.src = self.a[..., :3].copy()
        self.lum = self.src @ np.array([.3, .55, .15], np.float32)
        self._ok = maps.ok.astype(np.float32)

    # ------------------------------------------------------------ choosing
    def on(self, *regions, y=None, x=None, z=None, side=None, piece=None):
        m = self.m
        s = m.ok.copy()
        if regions:
            s &= np.isin(m.reg, [REG.index(r) for r in regions])
        if piece is not None:
            want = [i for i, n in enumerate(self.names) if any(n == q or n.startswith(q + '.') for q in ([piece] if isinstance(piece, str) else piece))]
            s &= np.isin(m.piece, want)
        for v, k in ((x, 0), (y, 1), (z, 2)):
            if v is not None:
                s &= (m.pos[..., k] >= v[0]) & (m.pos[..., k] <= v[1])
        if side:
            s &= m.pos[..., 0] * (1 if side == 'l' else -1) > 0
        return s

    def like(self, colour, far=.12):
        """dots whose original colour is near this one"""
        return np.linalg.norm(self.src - rgb(colour), axis=-1) < far

    def hue(self, colour, far=.1, dark=.03):
        """dots of the same hue, however light or dark"""
        t = rgb(colour); t = t / t.sum()
        q = self.src / np.maximum(self.src.sum(-1, keepdims=True), 1e-3)
        return self.m.ok & (np.linalg.norm(q - t, axis=-1) < far) & (self.lum > dark)

    def tex(self, piece, *boxes):
        """dots of a piece inside boxes (x0, y0, x1, y1) of its photograph, 0…1 from the top left"""
        (x, y, w, h), (u0, v0, u1, v1) = self.rects[piece]
        H, W = self.m.ok.shape
        px = u0 + (np.arange(W) + .5 - x) / w * (u1 - u0); py = 1 - v1 + (np.arange(H) + .5 - y) / h * (v1 - v0)
        s = np.zeros((H, W), bool)
        for a, b, c, d in boxes:
            s |= ((py >= b) & (py < d))[:, None] & ((px >= a) & (px < c))[None]
        return s & self.on(piece=piece)

    def body(self):
        return self.on(piece='body')

    def grow(self, sel, r=2):
        return _box(sel.astype(np.float32), r) > 1e-3

    def _around(self, v, s, wide):
        """a channel with s filled in from around it, however large it is"""
        v = v.copy(); known = self.m.ok & ~s; left = s & self.m.ok
        while left.any() and wide < 600:
            k = known.astype(np.float32); w = _box(k, wide); near = left & (w > .08)
            v[near] = (_box(v * k, wide) / np.maximum(w, 1e-4))[near]
            left &= ~near; wide *= 2
        ok = self.m.ok.astype(np.float32); w = np.maximum(_box(ok, 4), 1e-4)
        for _ in range(6): v[s] = (_box(v * ok, 4) / w)[s]
        return v

    def panel(self, piece, u, v, w, h, deg=0., oval=False):
        """dots of a turned rectangle, or the oval inside it, in a piece's photograph: centre, width and height, 0…1 from the top left"""
        (x, y, W, H), (u0, v0, u1, v1) = self.rects[piece]
        px = u0 + (np.arange(self.m.ok.shape[1]) + .5 - x) / W * (u1 - u0) - u
        py = (1 - v1 + (np.arange(self.m.ok.shape[0]) + .5 - y) / H * (v1 - v0) - v)[:, None]
        a, b = np.cos(np.radians(deg)), np.sin(np.radians(deg)); s, t = np.abs(px * a + py * b) * 2 / w, np.abs(py * a - px * b) * 2 / h
        return ((s * s + t * t < 1) if oval else (s < 1) & (t < 1)) & self.on(piece=piece)

    def place(self, piece, u, v, deg=0.):
        """where such a rectangle is on the body → centre, direction outwards, direction up; None if that part was cut away"""
        a, b = np.cos(np.radians(deg)), np.sin(np.radians(deg))
        s, t = self.panel(piece, u, v, .02, .02, deg), self.panel(piece, u + .02 * b, v - .02 * a, .02, .02, deg)
        if min(s.sum(), t.sum()) < 9: return None
        n = self.m.nor[s].mean(0); p = self.m.pos[s].mean(0)
        return p, n / np.linalg.norm(n), self.m.pos[t].mean(0) - p

    def erase(self, sel, r=2, wide=14):
        """print and badges out of the photograph: filled in from around them"""
        s = self.grow(sel, r) & self.m.ok
        for i in range(3): self.src[..., i] = self._around(self.src[..., i], s, wide)
        self.a[s, :3] = self.src[s]
        self.lum = self.src @ np.array([.3, .55, .15], np.float32)
        return self

    def iron(self, sel, r=2, wide=14):
        """the same for what is embroidered: its relief goes"""
        s = self.grow(sel, r) & self.m.ok
        for i in (0, 1): self.nor[..., i] = self._around(self.nor[..., i], s, wide)
        return self

    # ------------------------------------------------------------ laying on
    def shade(self, sel, blur=0, wide=40):
        """light and dark of the folds in the photograph, free of its own colour"""
        s = sel.astype(np.float32)
        L = self.lum * s
        big = _box(L, wide) / np.maximum(_box(s, wide), 1e-3)
        f = _box(L, blur) / np.maximum(_box(s, blur), 1e-3) if blur else self.lum
        return np.clip((f + .03) / (big + .03), .42, 1.7)

    def tones(self, sel, n, blur=0, wide=40):
        """like shade, for cloth that was printed or striped in n colours: every colour is measured against itself"""
        f = _box(self.src, 1)[sel]
        rng = np.random.default_rng(4)
        some = f[rng.choice(len(f), min(len(f), 24000), replace=False)]
        order = np.argsort(some @ np.array([.3, .55, .15]))
        mid = some[order[((np.arange(n) + .5) / n * len(some)).astype(int)]]
        for _ in range(12):
            who = ((some[:, None] - mid[None]) ** 2).sum(-1).argmin(1)
            mid = np.stack([some[who == i].mean(0) if (who == i).any() else mid[i] for i in range(n)])
        who = np.zeros(sel.shape, np.int8); who[sel] = ((f[:, None] - mid[None]) ** 2).sum(-1).argmin(1)
        out = np.ones(sel.shape, np.float32); sure = np.zeros(sel.shape, np.float32)
        for i in range(n):
            m = sel & (who == i)
            if m.any():
                out[m] = self.shade(m, blur, wide)[m]
                sure[m] = np.clip(_box(m.astype(np.float32), 1)[m] * 2 - 1, 0, 1)
        w = _box(sure, 2)
        soft = _box(out * sure, 2) / np.maximum(w, 1e-3)
        soft[w < .02] = 1
        return out * sure + soft * (1 - sure)

    def cloth(self, sel, what, folds=1., blur=0, rough=.88, seed=0, grain=.05, keep=0., wide=40, tones=1):
        """new cloth in the old folds; `keep` leaves some of the photograph's own colour; tones: how many colours the old one had"""
        if not sel.any():
            return self
        p = self.m.pos[sel]
        c = camo(what, p, seed)
        k = (self.tones(sel, tones, blur, wide) if tones > 1 else self.shade(sel, blur, wide))[sel] ** folds
        c *= k[:, None] * (1 + grain * np.random.default_rng(3).normal(size=len(k)).astype(np.float32))[:, None]
        self.a[sel, :3] = np.clip(c * (1 - keep) + self.a[sel, :3] * keep, 0, 1)
        self.a[sel, 3] = .7
        if rough is not None:
            self.rough[sel] = np.clip(rough + (self.rough[sel] - self.rough[sel].mean()) * .5, .2, .98)
        return self

    def tint(self, sel, colour, k=1.):
        self.a[sel, :3] = np.clip(self.a[sel, :3] * (1 - k + k * rgb(colour) * 2), 0, 1)
        return self

    def grade(self, sel, gain=1., sat=1., gamma=1.):
        c = self.a[sel, :3]
        g = c.mean(-1, keepdims=True)
        self.a[sel, :3] = np.clip(((g + (c - g) * sat) * gain) ** gamma, 0, 1)
        return self

    def mud(self, top=.5, strength=.7, colour='#7b6a50', seed=2):
        """splashes from the ground up, a little on knees and elbows"""
        sel = self.m.ok & (self.m.pos[..., 1] < top)
        p = self.m.pos[sel]
        n = fbm(p / .06, 4, .55, seed) * .5 + .5
        h = 1 - p[:, 1] / top
        k = step(.62, 1.05, h * .75 + n * .62) * strength
        self.a[sel, :3] += (camo(colour, p) * (.75 + .5 * n)[:, None] - self.a[sel, :3]) * k[:, None]
        self.rough[sel] = self.rough[sel] * (1 - k) + .95 * k
        return self

    def dust(self, sel, colour='#9a8f7a', strength=.25, seed=6):
        """dust on whatever looks up"""
        p, up = self.m.pos[sel], np.clip(self.m.nor[sel][:, 1], 0, 1)
        k = strength * (.3 + .7 * up) * step(-.3, .6, fbm(p / .09, 3, .5, seed))
        self.a[sel, :3] += (rgb(colour) - self.a[sel, :3]) * k[:, None]
        return self

    def paint(self, sel, colour, k=1., rough=None):
        self.a[sel, :3] += (rgb(colour) - self.a[sel, :3]) * k
        if rough is not None:
            self.rough[sel] = rough
        return self

    def _part(self, sel):
        """the part of the picture around a selection, as a slice"""
        y, x = np.flatnonzero(sel.any(1)), np.flatnonzero(sel.any(0))
        return np.s_[max(0, y[0] - 20):y[-1] + 21, max(0, x[0] - 20):x[-1] + 21]

    def comb(self, sel, k=1, wide=.016):
        """wild hair of a photograph calmed down: its colours run into each other on the head itself, so across the seams of the picture, and
        its relief goes; sel may be a weight"""
        s = (sel > .02) & self.m.ok; w = sel[s].astype(np.float32); P = self.m.pos[s]
        g = (P - P.min(0)) / wide + 3; i = np.floor(g).astype(int); f = g - i; dims = i.max(0) + 5
        near = [(np.ravel_multi_index((i + q).T, dims), np.prod(np.where(q, f, 1 - f), 1)) for q in np.ndindex(2, 2, 2)]

        def run(v):  # into cells of the space around the head, over their neighbours and back
            b = sum(np.bincount(j, v * t, dims.prod()) for j, t in near).reshape(dims)
            for ax in (0, 1, 2) * 2: b = (np.roll(b, 1, ax) + np.roll(b, -1, ax) + 2 * b) / 4
            return sum(b.ravel()[j] * t for j, t in near)
        n = run(w)
        for v in range(3): self.a[s, v] += (run(self.a[s, v] * w) / n - self.a[s, v]) * w * k
        self.nor[s, :2] += (.5 - self.nor[s, :2]) * w[:, None] * k
        return self

    def strands(self, sel, at, way=(0, 1, 0), lean=None, width=.0026, deep=.0003, k=.34, gain=.7, rough=.68, seed=4):
        """hair, strand by strand: colour, gloss and relief. It falls around the axis through `at` in the direction `way`: upright for
        loose hair, through a bun for hair that is tied back; lean(height): by how many radians it is swept round there. sel may be a
        weight between 0 and 1."""
        here = self._part(sel > 0); w = sel[here].astype(np.float32); P = self.m.pos[here]; q = P - np.array(at, np.float32)
        u = np.array(way, np.float32); u /= np.linalg.norm(u)
        a = np.cross((0, 0, -1) if abs(u[2]) < .95 else (0, 1, 0), u); a /= np.linalg.norm(a); b = np.cross(u, a)
        y = q @ u + at[1]; s = (np.arctan2(q @ a, q @ b) - (lean(y) if lean else 0)) * .09
        lock = lambda wide, tall, o: noise(np.stack([s / wide + .5 * noise(np.stack([s / .016, y / .05, np.full_like(y, o)], -1), seed), y / tall, np.full_like(y, o)], -1), seed)
        far = step(.09, .16, np.linalg.norm(q - (q @ u)[..., None] * u, axis=-1))  # further out they would get broader
        fine, slope, h, left = np.zeros_like(s), [], 0, 1
        for i in (1, 0): fine = np.maximum(fine, np.minimum(np.abs(np.roll(s, -1, i) - s), np.abs(np.roll(s, 1, i) - s)) / width)
        for q in (1, 2.2, 4.8):  # broader where the picture is too coarse for them
            shown = left * (1 - step(.3, .6, fine / q)); left = left - shown
            h = h + shown * np.clip(.62 * (lock(width * q, .10, 1.3) * (1 - far) + lock(width * q / 2, .10, 7.7) * far) + .5 * lock(width * q * 2.7, .16, 5.1), -1, 1)
        for i in (1, 0):  # from dot to dot, on the near side only where the picture has a seam
            f, b = (np.linalg.norm(np.roll(P, o, i) - P, axis=-1) + 1e-5 for o in (-1, 1))
            hf, hb = (np.roll(h, -1, i) - h) / f, (h - np.roll(h, 1, i)) / b
            slope.append(np.where(np.maximum(f, b) < 3 * np.minimum(f, b), (hf + hb) / 2, np.where(f < b, hf, hb)) * deep)
        w = w * self.m.ok[here]
        n, c, r = self.nor[here], self.a[here], self.rough[here]
        n[..., 0] = np.clip(n[..., 0] - slope[0] * w * .5, 0, 1)
        n[..., 1] = np.clip(n[..., 1] + slope[1] * w * .5, 0, 1)
        c[..., :3] = np.clip(c[..., :3] * (1 + w * (gain * (1 + k * h) - 1))[..., None], 0, 1)
        r += (np.clip(rough - .10 * h, .2, .95) - r) * w
        return self

    def decal(self, img, at, look, w, h, up=(0, 1, 0), reach=.05, k=1., sel=None):
        """a picture stuck on from outside: centre `at`, seen along -look"""
        n = np.array(look, np.float32); n /= np.linalg.norm(n)
        x = np.cross(np.array(up, np.float32), n); x /= np.linalg.norm(x)
        y = np.cross(n, x)
        d = self.m.pos - np.array(at, np.float32)
        u, v = d @ x / w + .5, .5 - d @ y / h
        s = self.m.ok & (np.abs(d @ n) < reach) & (u >= 0) & (u < 1) & (v >= 0) & (v < 1) & (self.m.nor @ n > .15)
        if sel is not None:
            s &= sel
        # no finer than the surface it goes on, or the letters fall apart; then eased from one dot to the next
        gaps = [np.median(np.linalg.norm(np.diff(self.m.pos, axis=q), axis=-1)[(s[1:] & s[:-1]) if q == 0 else (s[:, 1:] & s[:, :-1])]) for q in (0, 1)] if s.sum() > 40 else [.001]
        fine = max(1e-4, .75 * float(np.nanmean(gaps)))
        img = img.convert('RGBa'); img = img.resize((min(img.width, max(8, round(w / fine))), min(img.height, max(6, round(h / fine)))), Image.LANCZOS).convert('RGBA')
        im = np.asarray(img, np.float32) / 255
        fy, fx = np.clip(v[s] * im.shape[0] - .5, 0, im.shape[0] - 1.001), np.clip(u[s] * im.shape[1] - .5, 0, im.shape[1] - 1.001)
        y0, x0 = fy.astype(int), fx.astype(int); fy, fx = (fy - y0)[:, None], (fx - x0)[:, None]
        px = (im[y0, x0] * (1 - fx) + im[y0, x0 + 1] * fx) * (1 - fy) + (im[y0 + 1, x0] * (1 - fx) + im[y0 + 1, x0 + 1] * fx) * fy
        al = px[:, 3:] * k
        f = self.shade(self.m.ok)[s][:, None] * .5 + .5
        self.a[s, :3] = self.a[s, :3] * (1 - al) + px[:, :3] * f * al
        return self

    def stamp(self, piece, img, u, v, w, h, raised=.0, rough=None):
        """a picture laid straight into a piece's photograph: centre, width and height, 0…1 from the top left. raised: by how many
        metres it stands out, like embroidery"""
        (x, y, W, H), (u0, v0, u1, v1) = self.rects[piece]; kx, ky = W / (u1 - u0), H / (v1 - v0)
        size = max(2, round(w * kx)), max(2, round(h * ky)); l, t = round(x + (u - w / 2 - u0) * kx), round(y + (v - h / 2 - 1 + v1) * ky)
        im = np.asarray(img.convert('RGBa').resize(size, Image.LANCZOS).convert('RGBA'), np.float32) / 255
        here = np.s_[t:t + size[1], l:l + size[0]]; al = im[..., 3:]
        self.a[here][..., :3] = self.a[here][..., :3] * (1 - al) + im[..., :3] * al
        if rough is not None: self.rough[here] += (rough - self.rough[here]) * al[..., 0]
        if raised:
            P = self.m.pos[here]; fine = np.median(np.linalg.norm(np.diff(P, axis=1), axis=-1)) + 1e-6
            hy, hx = np.gradient(al[..., 0] * (.5 + im[..., :3].mean(-1)) * raised / fine)
            self.nor[here][..., 0] = np.clip(self.nor[here][..., 0] - hx * .5, 0, 1); self.nor[here][..., 1] = np.clip(self.nor[here][..., 1] + hy * .5, 0, 1)
        return self

    # ------------------------------------------------------------ done
    def pictures(self, ao=None, gather=.65):
        a, r, ok = self.a.copy(), self.rough.copy(), self.m.ok.copy()
        if ao is not None:
            a[..., :3] *= (1 - gather + gather * ao)[..., None]
        # colours run on a few dots past every seam
        nr = self.nor.copy()
        for _ in range(8):
            grown = ok.copy()
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                o2 = np.roll(ok, (dy, dx), (0, 1)) & ~grown
                for t in (a, r, nr):
                    t[o2] = np.roll(t, (dy, dx), (0, 1))[o2]
                grown |= o2
            ok = grown
        to = lambda t: (np.clip(t, 0, 1) * 255 + .5).astype(np.uint8)
        return Image.fromarray(to(a), 'RGBA'), Image.fromarray(to(nr), 'RGB'), Image.fromarray(to(r), 'L')


# ---------------------------------------------------------------- patches
def tape(text, back='#4a4b39', fore='#c9c3a5', w=256, h=52):
    """name tape as it is sewn above a pocket"""
    im = Image.new('RGBA', (w, h), back + 'ff')
    d = ImageDraw.Draw(im)
    d.rectangle((2, 2, w - 3, h - 3), outline=tuple(int(v * 255) for v in rgb(back) * .7) + (255,), width=2)
    f = ImageFont.truetype(FONT, int(h * .74)) if FONT else ImageFont.load_default(int(h * .7))
    d.text((w / 2, h / 2 - 1), text, font=f, fill=fore, anchor='mm')
    return im


def wreath(gold='#b98a34', s=96, leaves=9, around=(.52, .55)):
    """a laurel wreath, open at the top below a star, for a cap badge; around: share of it that stays free in the middle"""
    k = 4; im = Image.new('RGBA', (s * k, int(s * 1.60) * k), (0, 0, 0, 0)); W, H = s * k, int(s * 1.16) * k; top = im.size[1] - H
    light, dark = (tuple(int(np.clip(q * g, 0, 1) * 255) for q in rgb(gold)) for g in (1.25, .55))
    for side in (-1, 1):
        for i in range(leaves):
            a = np.radians(8 + i * 150 / leaves)  # from the bottom up
            for o in (-1, 1):
                r = 1 + o * .10; p = np.array((W / 2 + side * np.sin(a) * W * .40 * r, top + H * .50 + np.cos(a) * H * .40 * r))
                if (abs(p[0] - W / 2) / (W * around[0] / 2)) ** 2 + (abs(p[1] - top - H / 2) / (H * around[1] / 2)) ** 2 < 1: continue
                go = np.array((side * np.cos(a), -np.sin(a))); out = np.array((side * np.sin(a), np.cos(a))) * o
                go = go * .86 + out * .5; go /= np.linalg.norm(go); q = np.array((-go[1], go[0])); L, B = W * .105, W * .034
                line = [(t, np.sin(np.pi * t ** .8)) for t in np.linspace(0, 1, 13)]
                for c, d in ((light, -1), (dark, 1)):  # its two halves
                    ImageDraw.Draw(im).polygon([tuple(p + go * L * (2 * t - 1) + q * B * b * d) for t, b in line], fill=c + (255,))
    tips = [(W / 2 + np.sin(i * np.pi / 5) * W * (.05 if i % 2 else .125), W * .37 - np.cos(i * np.pi / 5) * W * (.05 if i % 2 else .125)) for i in range(10)]
    for i in range(10):  # each point of the star has a light and a dark half
        ImageDraw.Draw(im).polygon([(W / 2, W * .37), tips[i], tips[(i + 1) % 10]], fill=(light if i % 2 else dark) + (255,))
    return im.resize((im.width // k, im.height // k), Image.LANCZOS)


def patch(kind='north', back='#3b3f33', fore='#c4bfa4', edge=None, s=160):
    """a sleeve patch. north: a compass needle over a ridge line; meridian: a globe with its meridian"""
    im = Image.new('RGBA', (s, int(s * 1.15)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    W, H = im.size
    pts = [(.06, .05), (.94, .05), (.94, .62), (.5, .97), (.06, .62)]
    q = [(x * W, y * H) for x, y in pts]
    if kind == 'meridian':
        d.ellipse((W * .04, H * .10, W * .96, H * .90), fill=back, outline=edge or fore, width=max(3, s // 24))
        d.ellipse((W * .32, H * .10, W * .68, H * .90), outline=fore, width=max(3, s // 24))
        d.line([(W * .08, H * .5), (W * .92, H * .5)], fill=fore, width=max(3, s // 24))
        return im
    d.polygon(q, fill=back)
    d.line(q + q[:1], fill=edge or fore, width=max(3, s // 30))
    c = W / 2
    d.polygon([(c, H * .11), (c + W * .13, H * .50), (c, H * .42), (c - W * .13, H * .50)], fill=fore)
    d.line([(W * .15, H * .66), (W * .35, H * .56), (W * .50, H * .67), (W * .66, H * .57), (W * .85, H * .66)], fill=fore, width=max(3, s // 20), joint='curve')
    return im
