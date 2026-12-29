"""Things people wear, modelled to fit the body they are put on: plate carriers, rigs, belts, packs, scarves, headsets …

Built in the game's axes (x to the character's left, y up, z forward, metres) on top of the workshop in tools/gear.
Every part follows the bones under it: stiff parts as a whole, cloth vertex by vertex.
"""
import math, os, sys
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../gear'))
import forge
from forge import Forge, MATS
from paint import REG, fbm, region

GAME = np.array(((1, 0, 0), (0, 0, 1), (0, -1, 0)), np.float32)
MATS.update({
    'cordura': dict(col=(.10, .095, .06), rough=.92, tex='cloth', m=.13, grain=.45, bump=.45, dirt=.45, wear=.32, fade=1.75),
    'webbing': dict(col=(.10, .095, .06), rough=.9, tex='cloth', m=.07, grain=.5, bump=.6, dirt=.35, wear=.35, fade=1.7),
    'knit': dict(col=(.05, .05, .05), rough=.97, tex='cloth', m=.10, grain=.7, bump=.8, dirt=.3),
    'scarf': dict(col=(.10, .09, .06), rough=.96, tex='cloth', m=.24, grain=.35, bump=.35, dirt=.55),
    'smock': dict(col=(.10, .09, .06), rough=.93, tex='cloth', m=.3, grain=.25, bump=.25, dirt=.45, wear=.15, fade=1.4),
    'burlap': dict(col=(.10, .085, .05), rough=.98, tex='cloth', m=.09, grain=.8, bump=.9, dirt=.3),
    'neoprene': dict(col=(.016, .017, .019), rough=.72, noise=.15, dirt=.3, wear=.15, bare=(.05, .05, .052)),
    'hose': dict(col=(.013, .013, .014), rough=.6, noise=.2, dirt=.3),
    'paintmetal': dict(col=(.05, .055, .035), rough=.5, noise=.3, wear=.55, bare=(.30, .295, .28), bare_metal=1, dirt=.5),
    'lens': dict(col=(.006, .007, .009), rough=.06, noise=.02, dirt=0),
    'lens_amber': dict(col=(.10, .040, .006), rough=.07, noise=.02, dirt=0),
    'lens_green': dict(col=(.008, .085, .026), rough=.05, noise=.02, dirt=0),
    'lens_red': dict(col=(.155, .004, .003), rough=.05, noise=.02, dirt=0),
    'lens_blue': dict(col=(.015, .035, .085), rough=.06, noise=.02, dirt=0),
})
TORSO = ('torso', 'pelvis')
SPINE = ('Bip01 Pelvis', 'Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2')
CHEST = ('Bip01 Spine1', 'Bip01 Spine2')
NECK = ('Bip01 Neck', 'Bip01 Head', 'Bip01 Spine2')


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Gear(Forge):
    def __init__(self, mesh, arm, names=()):
        super().__init__()
        forge._cache.clear()
        me = mesh.data
        me.calc_loop_triangles()
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
        self.V = co.reshape(-1, 3) @ GAME.T
        t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t)
        self.tri = t.reshape(-1, 3)
        self.bones = [g.name for g in mesh.vertex_groups]
        self.W = np.zeros((len(self.V), len(self.bones)), np.float32)
        for v in me.vertices:
            for g in v.groups:
                self.W[v.index, g.group] += g.weight
        self.W /= np.maximum(self.W.sum(1, keepdims=True), 1e-6)
        reg = np.array([region(b) for b in self.bones])
        rw = np.zeros((len(self.V), len(REG)), np.float32)
        for i, r in enumerate(reg):
            rw[:, r] += self.W[:, i]
        self.treg = rw[self.tri].sum(1).argmax(1)
        ids = np.empty(len(me.polygons), np.int32); me.attributes['piece'].data.foreach_get('value', ids)
        tp = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('polygon_index', tp)
        self.tpiece = ids[tp]
        self.names = list(names)
        self._trees = {}
        self.J = {b.name.replace('Bip01 ', ''): Vector(GAME @ np.array(b.head_local, np.float32)) for b in arm.data.bones}
        self.frame = None
        self.marks, self.covers, self.capes, self.moved = {}, [], [], False
        self.slings, self.rounds = [], []  # surfaces of straps, (centre, parts) of rounds on them
        self.tags, self.rules = [], []
        self.female = self.J['Head'].y < 1.55
        self.wear('gear', near=SPINE)

    # ------------------------------------------------------------ book-keeping
    def wear(self, tag, bone=None, near=None, stiff=False, on=None):
        """what follows is called `tag` and moves with one bone, or like the body near it (of the bones `near`)"""
        if tag not in self.tags:
            self.tags.append(tag)
        self._rule = dict(tag=self.tags.index(tag), bone=bone, near=near, stiff=stiff, on=on)
        return self

    def _done(self, bm, mat, at, rot, bevel, smooth, name='part', fix=True):
        o = super()._done(bm, mat, at, rot, bevel, smooth, name, fix)
        me = o.data
        if self.frame is not None:
            me.transform(self.frame)
        self.rules.append(dict(self._rule))
        a = me.attributes.new('piece', 'INT', 'FACE'); a.data.foreach_set('value', [self._rule['tag']] * len(me.polygons))
        a = me.attributes.new('unit', 'INT', 'POINT'); a.data.foreach_set('value', [len(self.rules) - 1] * len(me.vertices))
        return o

    def pick(self, regions):
        """triangles of some regions; '+l' or '+r' keeps one side, '=head' only that piece of the scan"""
        s = np.ones(len(self.tri), bool)
        reg = [r for r in regions if r[0] not in '+=']
        if reg:
            s &= np.isin(self.treg, [REG.index(r) for r in reg])
        for r in regions:
            if r[0] == '+':
                s &= (self.V[self.tri].mean(1)[:, 0] * (1 if r == '+l' else -1)) > 0
        names = [r[1:] for r in regions if r[0] == '=']
        if names:
            s &= np.isin(self.tpiece, [i for i, n in enumerate(self.names) if n in names])
        return self.tri[s]

    def tree(self, *regions):
        if regions not in self._trees:
            self._trees[regions] = BVHTree.FromPolygons([Vector(v) for v in self.V], [tuple(map(int, q)) for q in self.pick(regions)])
        return self._trees[regions]

    def cast(self, o, d, *regions, far=1.2):
        """first hit → (point, normal) or None"""
        h = self.tree(*regions).ray_cast(Vector(o), Vector(d).normalized(), far)
        return None if h[0] is None else (h[0], h[1])

    # ------------------------------------------------------------ surfaces of the body
    def mid(self, y):
        """centre of the trunk at a height (z)"""
        a, b = self.cast((0, y, .6), (0, 0, -1), *TORSO), self.cast((0, y, -.6), (0, 0, 1), *TORSO)
        return (a[0].z + b[0].z) / 2 if a and b else self.J['Spine2'].z

    def field(self, ys, angs, on=TORSO, soft=2, centre=None, far=.6):
        """distance from the axis at heights × angles (0 = front, 90 = left), eased over hollows"""
        ys, angs = np.asarray(ys, float), np.radians(np.asarray(angs, float))
        full = abs(abs(angs[-1] - angs[0]) - 2 * math.pi) < 1e-3
        c = [Vector((0, y, self.mid(y))) if centre is None else (centre(y) if callable(centre) else Vector((centre[0], y, centre[1]))) for y in ys]
        R = np.full((len(ys), len(angs)), np.nan)
        for j in range(len(ys)):
            for i, a in enumerate(angs):
                d = Vector((math.sin(a), 0, math.cos(a)))
                h = self.cast(c[j] + d * far, -d, *on, far=far)
                if h:
                    R[j, i] = (h[0] - c[j]).dot(d)
        for ax in (1, 0):  # fill gaps from the neighbours
            for line in (R if ax else R.T):
                bad = np.isnan(line)
                if bad.any() and not bad.all():
                    k = np.arange(len(line)); line[bad] = np.interp(k[bad], k[~bad], line[~bad])
        R = np.nan_to_num(R, nan=.15)

        def blur(a, ax):
            b, f = np.roll(a, 1, ax), np.roll(a, -1, ax)
            if not (ax == 1 and full):
                s0, s1 = [slice(None)] * 2, [slice(None)] * 2
                s0[ax], s1[ax] = 0, -1
                b[tuple(s0)], f[tuple(s1)] = a[tuple(s0)], a[tuple(s1)]
            elif full:  # first and last column are the same place
                b[:, 0], f[:, -1] = a[:, -2], a[:, 1]
            return (a * 2 + b + f) / 4
        for _ in range(soft):
            R = np.maximum(R, blur(R, 1))
            if len(ys) > 2:
                R = np.maximum(R, blur(R, 0) - .001)
        return R, c, angs

    def band(self, ys, angs, d=.004, t=.004, mat='cordura', on=TORSO, soft=2, centre=None, fold=None, ease=0, hem=.0):
        """cloth wrapped around: heights × angles; fold(u, v, angle, y) adds to the distance; d may be a function of v"""
        R, c, a = self.field(ys, angs, on, soft, centre)
        P = np.zeros((*R.shape, 3))
        for j in range(R.shape[0]):
            v = j / max(1, R.shape[0] - 1)
            for i in range(R.shape[1]):
                u = i / (R.shape[1] - 1)
                r = R[j, i] + (d(u, v) if callable(d) else d) + (fold(u, v, a[i], ys[j]) if fold else 0)
                P[j, i] = (c[j].x + math.sin(a[i]) * r, ys[j], c[j].z + math.cos(a[i]) * r)
        full = abs(abs(a[-1] - a[0]) - 2 * math.pi) < 1e-3
        return self.sheet(P, t, mat, close=full, hem=hem)

    @staticmethod
    def _field(bm, o, i):
        """one field of a thick cloth, both sides split along the same diagonal: otherwise the lining pokes through where the cloth is twisted"""
        if (o[0].co - o[2].co).length > (o[1].co - o[3].co).length:
            o, i = o[1:] + o[:1], i[1:] + i[:1]
        lining = bm.faces.layers.int.get('lining') or bm.faces.layers.int.new('lining')
        for a, b, c in ((0, 1, 2), (0, 2, 3)):
            bm.faces.new((o[a], o[b], o[c])); bm.faces.new((i[c], i[b], i[a]))[lining] = 1

    def sheet(self, P, t, mat, close=False, hem=0., out=None, bevel=0, cut=None):
        """a thick cloth from a grid of points on its outer side; hem: how far the rim curls in (share of t); cut: fields that are left out"""
        P = np.asarray(P, float)
        if close:
            P = P[:, :-1]
        nv, nu = P.shape[:2]
        du = (np.roll(P, -1, 1) - np.roll(P, 1, 1)) if close else np.gradient(P, axis=1)
        dv = np.gradient(P, axis=0) if nv > 1 else np.zeros_like(P) + (0, 1, 0)
        N = np.cross(du, dv)
        if cut is not None:  # from the fields that are there
            N, X = np.zeros_like(P), np.cross(P[1:, 1:] - P[:-1, :-1], P[1:, :-1] - P[:-1, 1:]) * ~cut[..., None]
            N[:-1, :-1] += X; N[:-1, 1:] += X; N[1:, :-1] += X; N[1:, 1:] += X
        N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        ref = P - (P.mean((0, 1)) if out is None else np.array(out, float))
        ref[..., 1] = 0
        if (N * ref).sum() < 0:
            N = -N
        O, I = P.copy(), P - N * t
        if hem:
            rim = np.zeros((nv, nu)); rim[0] = rim[-1] = 1
            if not close:
                rim[:, 0] = rim[:, -1] = 1
            O = O - N * (t * hem * rim)[..., None]
        bm = bmesh.new()
        vo = [[bm.verts.new(p) for p in r] for r in O]
        vi = [[bm.verts.new(p) for p in r] for r in I]
        m = nu if close else nu - 1
        there = lambda j, i: 0 <= j < nv - 1 and (close or 0 <= i < m) and (cut is None or not cut[j, i])
        fields = [(j, i, (i + 1) % nu) for j in range(nv - 1) for i in range(m) if there(j, i)]
        for j, i, k in fields:
            self._field(bm, [vo[j][i], vo[j][k], vo[j + 1][k], vo[j + 1][i]], [vi[j][i], vi[j][k], vi[j + 1][k], vi[j + 1][i]])
        for j, i, k in fields:  # its edges
            if not there(j - 1, i): bm.faces.new((vi[j][i], vi[j][k], vo[j][k], vo[j][i]))
            if not there(j + 1, i): bm.faces.new((vo[j + 1][i], vo[j + 1][k], vi[j + 1][k], vi[j + 1][i]))
            if not there(j, i - 1): bm.faces.new((vo[j][i], vo[j + 1][i], vi[j + 1][i], vi[j][i]))
            if not there(j, i + 1): bm.faces.new((vi[j][k], vi[j + 1][k], vo[j + 1][k], vo[j][k]))
        if cut is not None: bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        return self._done(bm, mat, (0, 0, 0), (0, 0, 0), bevel, 50)

    def pillow(self, size, at=(0, 0, 0), mat='cordura', rot=(0, 0, 0), soft=.35, cuts=2, taper=None, sag=0, seed=0):
        """a stuffed box: pouches, packs, pads"""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
        if cuts:
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
        for v in bm.verts:
            q = v.co.copy()
            s = Vector((q.x * math.sqrt(max(0, 1 - q.y ** 2 / 2 - q.z ** 2 / 2 + q.y ** 2 * q.z ** 2 / 3)), q.y * math.sqrt(max(0, 1 - q.x ** 2 / 2 - q.z ** 2 / 2 + q.x ** 2 * q.z ** 2 / 3)),
                        q.z * math.sqrt(max(0, 1 - q.y ** 2 / 2 - q.x ** 2 / 2 + q.y ** 2 * q.x ** 2 / 3)))) * 1.12
            p = q.lerp(s, soft)
            tx, ty = taper or (1, 1)
            k = (q.z + 1) / 2
            p.x *= lerp(1, tx, k); p.y *= lerp(1, ty, k)
            if sag:
                p.z += sag * (1 - q.x ** 2) * (.5 - .5 * q.y) * (1 if q.z > 0 else 0)
            n = float(fbm(np.array([p.x + seed * 3.1, p.y, p.z]) * 1.3, 2)) if seed else 0
            v.co = Vector((p.x * size[0] / 2, p.y * size[1] / 2, p.z * size[2] / 2)) * (1 + .05 * n)
        return self._done(bm, mat, at, rot, 0, 60)

    def on(self, at, n, up=(0, 1, 0), roll=0):
        """from here on build in a frame on a surface: x right, y up, z outwards"""
        n = Vector(n).normalized(); u = Vector(up); x = u.cross(n).normalized(); u = n.cross(x)
        M = Matrix((x, u, n)).transposed().to_4x4(); M.translation = Vector(at)
        self.frame = M @ Matrix.Rotation(math.radians(roll), 4, 'Z')
        return self

    def off(self):
        self.frame = None
        return self

    # ------------------------------------------------------------ stiff panel on chest or back
    def plate_face(self, side, w, top, h, d=.004, bend=1.):
        """a smooth surface over the trunk: at(x, y, out) → point, normal"""
        xs, ys, zs = [], [], []
        for y in np.linspace(top - h, top, 9):
            for x in np.linspace(-w / 2, w / 2, 9):
                q = self.cast((x, y, side * .7), (0, 0, -side), *TORSO)
                if q and abs(q[1].z) > .15:
                    xs.append(x); ys.append(y - top + h / 2); zs.append(q[0].z * side)
        xs, ys, zs = map(np.array, (xs, ys, zs))
        A = np.stack([np.ones_like(xs), xs ** 2, ys, ys ** 2], 1)
        k = np.linalg.lstsq(A, zs, rcond=None)[0]
        k[1] = min(0, max(k[1], -2.6)) * bend
        k[3] = min(0, k[3])
        A[:, 1:] = A[:, 1:]
        k[0] += np.percentile(zs - A @ k, 92)

        def at(x, y, out=0.):
            v = y - top + h / 2
            z = k[0] + k[1] * x * x + k[2] * v + k[3] * v * v + d
            n = Vector((-2 * k[1] * x, -(k[2] + 2 * k[3] * v), 1)).normalized()
            p = Vector((x, y, z)) + n * out
            return Vector((p.x, p.y, p.z * side)), Vector((n.x, n.y, n.z * side))
        return at

    def panel(self, at, w, h, top, t=.026, cut=.24, neck=.62, mat='cordura', nu=10, nv=10, hem=.75):
        """the plate pocket itself, on a face made by plate_face"""
        P = np.zeros((nv + 1, nu + 1, 3))
        for j in range(nv + 1):
            v = j / nv
            hw = w / 2 * (1 if v < 1 - cut else lerp(1, neck, ((v - 1 + cut) / cut) ** 1.15)) * (1 - .10 * max(0, 1 - v / .07) ** 2)
            for i in range(nu + 1):
                u = i / nu * 2 - 1
                y = top - h + h * v
                # corners a little rounded
                p, n = at(u * hw, y + (0 if v > .5 else .016 * max(0, abs(u) - .8) / .2 * (1 - v)), t)
                P[j, i] = p
        return self.sheet(P, t, mat, hem=hem, out=(0, top - h / 2, 0))

    def rows(self, at, x0, x1, ys, out, mat='webbing', w=.024, step=.038):
        """webbing sewn on in loops"""
        n = max(2, round((x1 - x0) / step) * 2)
        for y in ys:
            P = np.zeros((2, n + 1, 3))
            for i in range(n + 1):
                x = lerp(x0, x1, i / n)
                for j in range(2):
                    p, _ = at(x, y + (j - .5) * w, out + (.0045 if i % 2 else .0012))
                    P[j, i] = p
            self.sheet(P, .0022, mat, out=(0, y, 0))

    # ------------------------------------------------------------ pouches (in the frame of `on`)
    def mag_pouch(self, w=.078, h=.12, t=.032, mags=1, mat='cordura', mag='polymer', flap=False, seed=1):
        self.pillow((w, h, t), (0, 0, t / 2), mat, soft=.22, cuts=1, seed=seed)
        for i in range(mags):
            x = (i - (mags - 1) / 2) * w / max(1, mags)
            if not flap:
                self.box((min(.026, w / mags * .8) if mags > 1 else .03, .058, .058 if t > .055 else t * .8), (x, h / 2 + .012, t / 2), mag, rot=(-4, 0, 0), bevel=.003)
        if flap:
            self.pillow((w * 1.04, h * .46, .010), (0, h * .30, t + .002), mat, soft=.2, cuts=1)
            self.box((w * 1.02, .010, t * .96), (0, h / 2 + .003, t / 2), mat, bevel=.003)
            self.box((.020, h * .62, .0035), (0, h * .12, t + .008), 'webbing' + (mat[mat.index('#'):] if '#' in mat else ''), bevel=0)
            self.box((.026, .022, .007), (0, -h * .10, t + .008), 'polymer', bevel=.002)
        else:
            self.box((w * 1.03, .014, t * 1.05), (0, h * .28, t / 2), 'webbing' + (mat[mat.index('#'):] if '#' in mat else ''), bevel=.002)
        return self

    def utility(self, w, h, t, mat='cordura', zipper=True, webbing=True, seed=2):
        self.pillow((w, h, t), (0, 0, t / 2), mat, soft=.34, cuts=2, seed=seed, sag=.004)
        web = 'webbing' + (mat[mat.index('#'):] if '#' in mat else '')
        if zipper:
            self.tube([(-w * .47, h * .16, t * .80), (-w * .40, h * .40, t * .82), (0, h * .455, t * .84), (w * .40, h * .40, t * .82), (w * .47, h * .16, t * .80)], .0032, 'polymer', seg=5)
            self.box((.005, .028, .003), (-w * .44, h * .06, t * .98), 'polymer', bevel=0)
        if webbing:
            for k in range(max(1, int(h / .05))):
                self.box((w * .82, .022, .003), (0, h * .16 - k * .042, t * 1.02), web, bevel=.0008)
        return self

    def radio(self, h=.125, antenna=.165, tint='polymer', mat='cordura', side=1):
        """hand-held radio in an open pouch"""
        web = 'webbing' + (mat[mat.index('#'):] if '#' in mat else '')
        self.pillow((.066, h * .8, .042), (0, -h * .1, .021), mat, soft=.2, cuts=1)
        self.box((.056, h, .034), (0, h * .10, .020), tint, bevel=.004)
        self.box((.070, .016, .046), (0, h * .02, .021), web, bevel=.002)
        for x, l in ((-.014, .018), (.004, .013)):
            self.cyl(.0065, l, (x, h * .6 + l / 2, .02), 'polymer', 'y', seg=10)
        if antenna:
            # short, and leaning away from the face
            self.tube([(.019, h * .6, .02), (.019, h * .6 + .05, .02)], .0068, 'rubber', seg=8)
            self.tube([(.019, h * .6 + .05, .02), (.026 * side, h * .6 + antenna * .6, .021), (.040 * side, h * .6 + antenna, .024)], [.0056, .0050, .0042], 'rubber', seg=7)
        return self

    def tourniquet(self, tint='#6a2a1c'):
        self.tube([(-.05, .010, .010), (0, .011, .013), (.05, .010, .010)], .014, 'webbing' + tint, seg=8, flat=(1, .6), up=(0, 1, 0))
        self.box((.10, .009, .009), (0, -.004, .022), 'polymer', bevel=.002)
        self.box((.018, .034, .008), (.02, .004, .021), 'polymer', bevel=.002)
        return self

    def grenade40(self, at=(0, 0, 0), tip='brass', up=True):
        """one 40 mm round"""
        s = 1 if up else -1
        x, y, z = at
        self.lathe([(0, -.032), (.0205, -.032), (.0215, -.028), (.0205, -.025), (.0205, .0092), (.0198, .0102), (.0186, .0102)], (x, y, z), 'tin#8f8a78', 'y', 14)
        self.lathe([(.0193, .008), (.0193, .024), (.0158, .040), (.0083, .049), (0, .051)], (x, y, z), tip, 'y', 14)
        return self

    # ------------------------------------------------------------ whole things
    def carrier(self, mat='cordura', web=None, w=None, h=None, top=None, back=True, side=True, strap=True, t=.026, bare=False):
        """plate carrier → faces of front and back for pouches"""
        web = web or ('webbing' + (mat[mat.index('#'):] if '#' in mat else ''))
        w = w or (.245 if self.female else .275)
        h = h or (.285 if self.female else .315)
        top = top or self.J['Neck'].y - (.045 if self.female else .070)
        self.wear('vest', near=CHEST + ('Bip01 Spine',))
        fr, bk = self.plate_face(1, w * .9, top, h), self.plate_face(-1, w * .9, top + .012, h)
        self.panel(fr, w, h, top, t, mat=mat)
        if back:
            self.panel(bk, w * 1.02, h, top + .012, t, mat=mat, cut=.2, neck=.7)
        if not bare:
            self.rows(fr, -w * .42, w * .42, [top - h * k for k in (.36, .50, .64, .78, .92)], t, web)
            if back:
                self.rows(bk, -w * .43, w * .43, [top - h * k for k in (.30, .44, .58, .72, .86)], t, web)
        if side:  # cummerbund
            y0, y1 = top - h * .98, top - h * .56
            for s in (1, -1):
                a0 = math.degrees(math.atan2(w * .40, abs(fr(w * .40, top - h * .8)[0].z - self.mid(y0))))
                a1 = 180 - math.degrees(math.atan2(w * .40, abs(bk(w * .40, top - h * .8)[0].z - self.mid(y0))))
                self.band([y0, lerp(y0, y1, .33), lerp(y0, y1, .66), y1], [s * a for a in np.linspace(a0, a1, 9)], .010, .010, mat, soft=4, hem=.6)
                for k in (.24, .74):
                    self.band([lerp(y0, y1, k) - .012, lerp(y0, y1, k) + .012], [s * a for a in np.linspace(a0 + 6, a1 - 6, 11)], lambda u, v: .0125 + .0024 * abs(math.sin(u * 5 * math.pi)), .002, web, soft=4)
        if strap:
            self.wear('strap', near=CHEST + ('Bip01 L Clavicle', 'Bip01 R Clavicle'))
            for s in (1, -1):
                self.over(s * w * .285, fr(s * w * .285, top - .012, t * .75)[0], bk(s * w * .30, top + .000, t * .75)[0], .052, .013, mat)
            self.wear('vest', near=CHEST + ('Bip01 Spine',))
        self.fr, self.bk, self.vest = fr, bk, dict(w=w, h=h, top=top, t=t, mat=mat, web=web, back=back)
        return fr, bk

    def strap(self, c, u, v, w, t, mat, d=.004, n=26, ends=None, on=('torso', 'neck', '=body'), more=None, below=()):
        """a taut strap in the plane through c spanned by u and v: stretched over the highest points of the body and lying flat on it across its width.
        ends: from one point to another by way of u, otherwise closed; more(direction): how much else lies below it; below: surfaces that it crosses
        → (points of its outer side, their directions)"""
        c, u, v = Vector(c), Vector(u).normalized(), Vector(v).normalized()
        side, cross = u.cross(v), lambda a, b: a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]
        flat = lambda p: math.atan2((p - c).dot(v), (p - c).dot(u))
        fine = np.linspace(flat(ends[0]), flat(ends[1]), 73) if ends else np.linspace(0, math.tau, 97)[:-1]
        D = [u * math.cos(q) + v * math.sin(q) for q in fine]

        def taut(o, q):
            """how far the strap is from c in the directions q, for the plane shifted by o"""
            r = np.full(len(fine), np.nan)
            for i, k in enumerate(D):
                h = self.cast(c + side * o + k * .7, -k, *on, far=.7)
                if h: r[i] = (h[0] - c - side * o).dot(k) + (more(k) if more else 0)
                for x in below:
                    h = x.ray_cast(c + side * o + k * .7, -k, .7)
                    if h[0]: r[i] = np.nanmax((r[i], (h[0] - c - side * o).dot(k) - d + .001))
            i, bad = np.arange(len(r)), np.isnan(r)
            r[bad] = np.interp(i[bad], i[~bad], r[~bad], period=None if ends else len(r))
            if ends: r[0], r[-1] = ((e - c).length - d for e in ends)
            # the outline without its hollows: in every direction the farthest chord between two of its points
            P = np.stack([r * np.cos(fine), r * np.sin(fine)], 1); A, B = P[:, None], P[None]
            wide = (fine[None] - fine[:, None]) % math.tau; pair = (wide > 0) & (wide < math.pi - .02)
            m, out = cross(A, B), np.interp(q, fine, r, period=None if ends else math.tau)
            for i, x in enumerate(q):
                e = np.array((math.cos(x), math.sin(x))); at = (x - fine) % math.tau
                between = pair & (at[:, None] < wide)
                out[i] = max(out[i], (m[between] / cross(e, B - A)[between]).max(initial=0))
            return out + d
        # steps of the same length
        r = taut(0, fine); L = np.stack([r * np.cos(fine), r * np.sin(fine)], 1)
        l = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(L if ends else np.concatenate([L, L[:1]]), axis=0), axis=1))])
        q = np.interp(np.linspace(0, l[-1], n + 1), l, fine if ends else np.append(fine, math.tau))
        if not ends: q = q[:-1]
        R = np.stack([taut(o * w, q) for o in (-.5, 0, .5)])
        R[1] = np.maximum(R[1], (R[0] + R[2]) / 2); R[[0, 2]] = np.clip(R[[0, 2]], R[1] - .10 * w, R[1] + .30 * w)
        K = np.stack([np.array(u) * math.cos(x) + np.array(v) * math.sin(x) for x in q])
        I = np.stack([np.array(c + side * o * w) + K * R[j][:, None] for j, o in enumerate((-.5, 0, .5))])
        go = np.gradient(I[1], axis=0) if ends else np.roll(I[1], -1, 0) - np.roll(I[1], 1, 0)
        out = np.cross(go, I[2] - I[0]); out /= np.linalg.norm(out, axis=1, keepdims=True); out *= np.sign((out * K).sum(1, keepdims=True))
        across = lambda x: I[1] + (I[2] - I[1]) * x if x > 0 else I[1] + (I[1] - I[0]) * x
        rings = np.stack([across(x) + out * (h * t) for x, h in ((-1, .35), (-.90, .95), (0, 1), (.90, .95), (1, .35), (.92, 0), (0, 0), (-.92, 0))], 1)
        bm = bmesh.new(); vs = [[bm.verts.new(p) for p in ring] for ring in rings]
        for e0, e1 in list(zip(vs, vs[1:])) + ([] if ends else [(vs[-1], vs[0])]):
            for k in range(8): bm.faces.new((e0[k], e0[(k + 1) % 8], e1[(k + 1) % 8], e1[k]))
        if ends:
            bm.faces.new(vs[0]); bm.faces.new(vs[-1])
        self._done(bm, mat, (0, 0, 0), (0, 0, 0), 0, 50)
        return [Vector(p) for p in I[1] + out * t], [Vector(k) for k in K]

    def over(self, x, a, b, w, t, mat, d=.004, on=('torso', 'neck', '=body')):
        """a strap over the shoulder from a in front to b behind"""
        ridge = [h[0] for z in np.linspace(-.09, .05, 15) if (h := self.cast((x, a.y + .4, lerp(a.z, b.z, .5) + z), (0, -1, 0), *on))]
        top, c = max(ridge, key=lambda p: p.y), a.lerp(b, .5)
        u = (top - c).normalized(); v = (b - a) - u * (b - a).dot(u)
        return self.strap(c, u, v, w, t, mat, d, ends=(a, b), on=on)[0]

    def bare_chest(self, top=None):
        """stand on the clothes themselves, without a carrier on top"""
        top = top or self.J['Spine2'].y + .10
        self.fr = self.plate_face(1, .30, top, .30); self.bk = self.plate_face(-1, .28, top, .30)
        self.vest = dict(t=.002, top=top)

    def shoulder_rig(self, mat='leather#2a1c12'):
        """a harness over both shoulders: pistol under the left arm, magazines under the right"""
        self.bare_chest()
        y = self.J['Spine2'].y - .045
        self.wear('rig', near=('Bip01 Spine1', 'Bip01 Spine2', 'Bip01 L Clavicle', 'Bip01 R Clavicle'))
        # four straps meet on the back, sewn into one piece of leather
        p, n = self.bk(0, y + .050, .004)
        for s in (1, -1):
            self.over(s * .115, self.fr(s * .138, y, .006)[0], self.bk(s * .016, y + .068, .004)[0], .026, .004, mat)
            a, b = self.fr(s * .138, y - .004, .006)[0], self.bk(s * .018, y + .036, .004)[0]
            c = Vector((0, (a.y + b.y) / 2, (a.z + b.z) / 2)); u = Vector((s, 0, -.25)); v = (b - a) - u.normalized() * (b - a).dot(u.normalized())
            self.strap(c, u, v, .026, .004, mat, .004, ends=(a, b), on=('torso', '=body'))
        self.on(p + n * .003, n)
        self.pillow((.072, .078, .0055), (0, 0, .001), mat, rot=(0, 0, 45), soft=.35, cuts=2)
        for q in range(4): self.ball(.0040, (math.sin(q * math.pi / 2 + .785) * .027, math.cos(q * math.pi / 2 + .785) * .027, .0040), 'brass', 10, (1, 1, .5))
        self.off(); self.wear('rig', near=('Bip01 Spine1', 'Bip01 Spine2', 'Bip01 L Clavicle', 'Bip01 R Clavicle'))
        self.side_spot(y - .035, 82, .012, tag='rig')
        self.pillow((.055, .150, .034), (0, -.02, .017), mat, rot=(0, 0, 8), soft=.2, cuts=1, taper=(.9, 1))
        self.box((.026, .040, .026), (.004, .068, .018), 'gunmetal', rot=(0, 0, 8), bevel=.003)
        self.box((.028, .090, .036), (.045, .060, .018), 'polymer', rot=(0, 0, 80), bevel=.006)
        self.off()
        self.side_spot(y - .030, -82, .012, tag='rig')
        for x in (-.017, .017):
            self.pillow((.030, .095, .024), (x, -.01, .012), mat, soft=.2, cuts=1); self.box((.022, .02, .018), (x, .045, .012), 'polymer', bevel=.002)
        return self.off()

    def spot(self, side, x, y, out=None, roll=0):
        """stand on the carrier (side 1 front, -1 back) for the next pouch"""
        p, n = (self.fr if side > 0 else self.bk)(x, y, self.vest['t'] if out is None else out)
        self.wear(self.tags[self._rule['tag']], near=CHEST + ('Bip01 Spine',), stiff=True)
        return self.on(p, n, roll=roll)

    def side_spot(self, y, ang, d=.012, on=TORSO, near=SPINE, tag=None, roll=0):
        """stand on the trunk itself"""
        a = math.radians(ang)
        R, c, _ = self.field([y - .03, y, y + .03], [ang - 8, ang, ang + 8], on, 1)
        n = Vector((math.sin(a), 0, math.cos(a)))
        # the surface's own direction, from the neighbours
        P = [c[1] + Vector((math.sin(math.radians(q)), 0, math.cos(math.radians(q)))) * R[1, i] for i, q in enumerate((ang - 8, ang, ang + 8))]
        tan = (P[2] - P[0]).normalized(); m = Vector((0, 1, 0)).cross(tan)
        if m.dot(n) < 0: m = -m
        self.wear(tag or self.tags[self._rule['tag']], near=near, stiff=True)
        return self.on(P[1] + m * d, m, roll=roll)

    def belt(self, mat='webbing', y=None, w=.046, d=.006, t=.006, buckle='polymer', tag='belt'):
        y = y or self.J['Pelvis'].y + (.085 if self.female else .075)
        self.wear(tag, near=('Bip01 Pelvis', 'Bip01 Spine'))
        self.band([y - w / 2, y, y + w / 2], np.linspace(-180, 180, 29), d, t, mat, on=('torso', 'pelvis', 'thigh'), soft=4)
        self.belt_y = y
        self.side_spot(y, 0, d + .002, ('torso', 'pelvis', 'thigh'), ('Bip01 Pelvis', 'Bip01 Spine'))
        self.box((.066, .044, .010), (0, 0, .004), buckle, bevel=.004)
        self.off()
        return y

    def holster(self, side=-1, drop=.0, mat='polymer', ang=88, gun=True, tag='belt', tint='polymer'):
        """pistol at the hip; side -1 is the character's right"""
        y = self.belt_y - .055 - drop
        on = ('torso', 'pelvis', 'thigh')
        self.side_spot(y, side * ang, .010, on, ('Bip01 Pelvis',) if drop < .06 else ('Bip01 L Thigh' if side > 0 else 'Bip01 R Thigh',), tag)
        self.pillow((.062, .150, .040), (0, -.015, .022), mat, soft=.18, cuts=1, taper=(.92, 1))
        self.box((.040, .062, .010), (0, .045, .002), mat, bevel=.002)
        if gun:
            k = 1 if side < 0 else -1
            self.box((.026, .045, .030), (0, .075, .022), tint, bevel=.003)
            self.box((.030, .098, .042), (k * .044, .068, .022), tint, rot=(0, 0, k * 72), bevel=.006)
            self.box((.024, .012, .024), (k * .016, .098, .022), 'gunmetal', bevel=.002)
        return self.off()

    def headset(self, mat='olive_polymer', band=True, mic=True, tag='headset', r=1.):
        """ear defenders with a microphone; follows the head"""
        e = self.J['LEye']; head = self.J['Head']
        self.wear(tag, bone='Bip01 Head')
        zc, yc = e.z - .092, e.y - .012
        for s in (1, -1):
            h = self.cast((s * .3, yc, zc), (-s, 0, 0), 'head')
            x = h[0].x if h else s * .078
            self.on((x - s * .004, yc, zc), (s, 0, 0))
            self.pillow((.060 * r, .080 * r, .016), (0, 0, .008), 'rubber', soft=.55, cuts=1)
            self.pillow((.056 * r, .076 * r, .026), (0, 0, .026), mat, soft=.42, cuts=2)
            self.pillow((.034 * r, .050 * r, .008), (0, -.002, .040), mat, soft=.3, cuts=1)
            self.box((.012, .024, .006), (0, .040, .026), 'polymer', bevel=.002)
            self.off()
            if s > 0 and mic:
                m = Vector((x - .008, e.y - .092, e.z + .012)); a = Vector((x + .024, yc - .020, zc + .022))
                self.tube([a, a.lerp(m, .35) + Vector((.012, -.012, 0)), a.lerp(m, .75) + Vector((.012, -.008, .004)), m], .0024, 'polymer', seg=6)
                self.pillow((.013, .014, .022), m, 'rubber', soft=.6, cuts=1)
        if band:
            top = self.cast((0, e.y + .5, zc), (0, -1, 0), 'head')
            ty = (top[0].y if top else e.y + .13)
            pts = []
            for i in range(17):
                a = lerp(-80, 80, i / 16)
                d = Vector((math.sin(math.radians(a)), math.cos(math.radians(a)), 0))
                c = Vector((0, yc + .01, zc))
                h = self.cast(c + d * .4, -d, 'head')
                pts.append(c + d * ((h[0] - c).length + .005 if h else .1))
            self.tube(pts, 1, 'cordura#26272a', seg=6, flat=(.016, .005), up=(0, 0, 1))
        return self

    def gaiter(self, top=None, bottom=None, mat='scarf', d=.0035, folds=.004, tag='gaiter', seed=3, n=30, low=.03, on=('head', 'neck', 'torso'), under=None):
        """a tube of cloth over chin and nose, bunched around the neck, inside collar and hood; under: from this angle on (degrees) it runs below long hair"""
        e, nk = self.J['LEye'], self.J['Neck']
        top = top if top is not None else e.y - .040
        bottom = bottom if bottom is not None else nk.y - .015
        jaw = self.J['MJaw']
        self.wear(tag, near=NECK, on=on)
        ys = np.array([lerp(bottom, top, k) for k in (0, .10, .2, .3, .42, .54, .66, .78, .9, 1)])
        ang = np.linspace(-180, 180, n + 1)
        cz = lambda y: Vector((0, y, lerp(nk.z - .004, e.z - .075, smooth(nk.y, e.y - .05, y))))
        f = lambda u, v, a, y: folds * (1 - v) ** .8 * (1.2 + float(fbm(np.array([math.sin(a) * 1.3, y * 26 + math.sin(a * 2) * .8, math.cos(a) * 1.3 + seed]), 3)) * 2.2) + low * (1 - v) ** 5
        # the cloth lies on the highest points between two of its rows: nose, lips, chin
        fine = np.linspace(bottom, top, 40); wide = np.linspace(-180, 180, 2 * n + 1); F, _, _ = self.field(fine, wide, on, 1, cz); gap = np.diff(ys).max()
        # it passes below the ears, not over them
        ear, up, lobe = (np.abs(wide) > 58) & (np.abs(wide) < 118), fine > e.y - .062, int(np.argmin(np.abs(fine - e.y + .062)))
        F[np.ix_(up, ear)] = np.minimum(F[np.ix_(up, ear)], F[lobe][ear] + .003)
        R = np.array([F[np.abs(fine - y) <= gap].max(0) for y in ys]); R = np.maximum(R, np.maximum(np.roll(R[:, :-1], 1, 1), np.roll(R[:, :-1], -1, 1))[:, list(range(2 * n)) + [0]])[:, ::2]
        c, a = [cz(y) for y in ys], np.radians(ang)
        self.marks['gaiter'] = (top - .007, '#' + mat.split('#')[1] if '#' in mat else '#2a2c2e', under or 180)
        P, over = np.zeros((*R.shape, 3)), self.tree('=body', '=hood.body')
        for j in range(R.shape[0]):
            v = j / (R.shape[0] - 1)
            for i in range(R.shape[1]):
                # the upper rim runs down behind the ears
                back = .5 - .5 * math.cos(a[i])
                y = ys[j] - v * v * (.012 * back + .011 * math.sin(a[i]) ** 4)
                r = R[j, i] + d + f(i / n, v, a[i], ys[j])
                k = Vector((math.sin(a[i]), 0, math.cos(a[i])))
                skin = self.cast(Vector((0, y, c[j].z)) + k * .3, -k, *on, far=.3)  # there is none below the hood of a scan
                at = R[j, i] + .001 if skin else .045
                h = over.ray_cast(Vector((0, y, c[j].z)) + k * at, k, max(.03, r - at))
                if h[0] is not None: r = min(r, max(at, at + h[3] - lerp(.022, .005, min(1, v * 2.2))))
                if under: r = lerp(r, R[j, i] - .018, smooth(under, under + 14, abs(ang[i])))
                P[j, i] = (c[j].x + k.x * r, y, c[j].z + k.z * r)
        return self.sheet(P, .003, mat, close=True)

    WRAPS = ((.026, .000, .013, .024, .014, 6), (.008, .013, .014, .025, .028, 24), (.022, .020, .012, .017, .046, 18), (-.010, .025, .015, .023, .040, 42))

    def scarf(self, mat='scarf', y=None, fat=.034, tag='scarf', seed=5, bib=.0, n=40, m=14, folds=.0052, lean=.035, gap=.003):
        """a shemagh wound around the neck: wraps lying over each other, gathered into folds along their length, lower in front; bib: a corner hanging on the chest"""
        nk, k = self.J['Neck'], fat / .034
        y = y if y is not None else nk.y + .012
        self.wear(tag, near=('Bip01 Neck', 'Bip01 Spine2'), on=('neck', 'torso'))
        cz = nk.z + .006
        R, _, a = self.field([y + .03], np.linspace(-180, 180, n + 1), ('head', 'neck', 'torso'), 4, (0, cz))
        a, r0 = a[:-1], np.minimum(R[0, :-1], .098 if self.female else .108) + gap
        for _ in range(3): r0 = (np.roll(r0, 1) + np.roll(r0, -1) + 2 * r0) / 4
        rng, q = np.random.default_rng(seed), np.linspace(0, math.tau, m, endpoint=False)[:, None]
        worn = [BVHTree.FromPolygons([v.co for v in o.data.vertices], [tuple(f.vertices) for f in o.data.polygons]) for o in self.parts if o not in self.capes] + [self.tree('neck', 'torso', '=equipment')]

        def reach(trees, t, h, most):
            """how far collar and straps come out at this angle and height"""
            o, d, far = Vector((0, h, cz)), Vector((math.sin(t), 0, math.cos(t))), 0.
            for tree in trees:
                at = 0.
                while True:
                    hit = tree.ray_cast(o + d * at, d, most - at)
                    if hit[0] is None: break
                    at += hit[3] + .001; far = max(far, at)
            return far
        # from the neck outwards: height, way out, half its thickness, half its height, drop in front, how far the foot stands out (degrees)
        for w, (up, out, thick, high, drop, tip) in enumerate(self.WRAPS):
            p = rng.uniform(0, math.tau, 5)
            fr = .5 + .5 * np.cos(a - .45 * math.sin(p[4]))
            yy = y + k * (up + .005 * np.sin(a + p[0]) + .003 * np.sin(2 * a + p[1])) - (.014 + (drop - .014) * k) * (lean / .035) * fr ** 1.7
            tw, th = k * thick * (1 + .16 * np.sin(2 * a + p[2])), k * high * (1 + .15 * np.sin(2 * a + p[1]) + .10 * np.sin(3 * a + p[0]))
            T = np.radians(tip) + .16 * np.sin(a + p[3])
            f = np.abs(np.sin(1.5 * q + p[0] + .8 * np.sin(a + p[1]))) ** .7 * .65 + np.abs(np.sin(2.5 * q + p[2] - 1.1 * np.sin(a + p[3]) + .4 * np.sin(3 * a))) ** .7 * .5 - .62
            c, s = np.cos(q), np.sin(q)
            nx, ny = c / tw, s / th; l = np.hypot(nx, ny)
            ex = tw * np.sign(c) * np.abs(c) ** .85 + nx / l * f * folds * k; ey = th * np.sign(s) * np.abs(s) ** .9 + ny / l * f * folds * k
            # over straps all around, over the collar in front; behind and at the sides it sinks into the shoulders
            over = lambda trees: np.maximum(np.array([max(reach(trees, t, h - b * i, e + .06) for i in (-.6, 0, .6)) - e for t, h, b, e in zip(a, yy, th, r0 + k * out)]) + .004, 0)
            lift = np.maximum(over(worn), over([self.tree('neck', 'torso', '=body')]) * np.clip((np.cos(a) - .1) / .4, 0, 1))
            for _ in range(2): lift = np.maximum(lift, np.maximum(np.roll(lift, 1), np.roll(lift, -1)))  # one buckle lifts the cloth around it
            for _ in range(3): lift = (np.roll(lift, 1) + np.roll(lift, -1) + 2 * lift) / 4
            r = r0 + lift + k * (out + thick) + ex * np.cos(T) - ey * np.sin(T)
            P = np.stack([np.sin(a) * r, yy + ex * np.sin(T) + ey * np.cos(T), cz + np.cos(a) * r], -1)
            bm = bmesh.new(); vs = [[bm.verts.new(v) for v in ring] for ring in P]
            for j in range(m):
                if w and abs((j + .5) / m - .5) < .16: continue  # lies on the wrap below
                for i in range(n):
                    bm.faces.new((vs[j][i], vs[j][(i + 1) % n], vs[(j + 1) % m][(i + 1) % n], vs[(j + 1) % m][i]))
            for v in [v for v in bm.verts if not v.link_faces]: bm.verts.remove(v)
            self._done(bm, mat, (0, 0, 0), (0, 0, 0), 0, 50, fix=not w)
        if bib:
            v0 = getattr(self, 'vest', None)
            at = getattr(self, 'fr', None) or self.plate_face(1, .24, nk.y - .06, .3)
            out = (v0['t'] if v0 else 0) + .012
            Q = np.zeros((8, 11, 3))
            for j in range(8):
                v = j / 7; w = .105 * (1 - v) ** .8 + .006
                for i in range(11):
                    u = i / 5 - 1
                    x = u * w; yy = y - lean - .012 - bib * v * (1 - .18 * abs(u))
                    p, nn = at(x, yy, out + .012 * (1 - v) + .006 * math.sin(u * 7 + seed) * (.4 + v) + .004 * math.sin(v * 9 + u * 3))
                    Q[j, i] = p
            self.wear(tag, near=CHEST, on=('torso',))
            self.sheet(Q, .003, mat)
        return self

    def limb(self, a, b, t, ang, regions, d=0., soft=None):
        """point and normal on an arm or leg: t along bone a→b, ang around it (0 = front)"""
        A, B = self.J[a], self.J[b]
        ax = (B - A).normalized(); c = A.lerp(B, t)
        f = Vector((0, 0, 1)); f = (f - ax * f.dot(ax)).normalized(); s = Vector((1, 0, 0)); s = (s - ax * s.dot(ax)).normalized()
        r = math.radians(ang); dd = (f * math.cos(r) + s * math.sin(r)).normalized()
        h = self.cast(c + dd * .3, -dd, *regions, '+l' if a[0] == 'L' else '+r', far=.3)
        rr = (h[0] - c).dot(dd) if h else .06
        return c + dd * (rr + d), dd, ax

    def limb_band(self, a, b, t0, t1, regions, d=.003, t=.004, mat='webbing', n=16, nv=2, tag=None, bone=None, near=None, pads=None, most=.3):
        self.wear(tag or self.tags[self._rule['tag']], bone=bone, near=near)
        P = np.zeros((nv, n + 1, 3))
        for j in range(nv):
            r = []
            for i in range(n):
                p, dd, ax = self.limb(a, b, lerp(t0, t1, j / (nv - 1)), i / n * 360, regions)
                c = self.J[a].lerp(self.J[b], lerp(t0, t1, j / (nv - 1)))
                r.append((min((p - c).length, most), dd, c))
            rr = np.array([q[0] for q in r])
            for _ in range(2):
                rr = np.maximum(rr, (np.roll(rr, 1) + np.roll(rr, -1)) / 2)
            for i in range(n + 1):
                q = r[i % n]
                P[j, i] = q[2] + q[1] * (rr[i % n] + d + (pads(i / n, j / (nv - 1)) if pads else 0))
        o = np.mean(P, (0, 1))
        return self.sheet_round(P, t, mat, o)

    def sheet_round(self, P, t, mat, o):
        """like sheet, for rings whose axis is not upright"""
        P = np.asarray(P, float)[:, :-1]
        nv, nu = P.shape[:2]
        C = P.mean(1, keepdims=True)
        N = P - C; N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9)
        bm = bmesh.new()
        vo = [[bm.verts.new(p) for p in r] for r in P]; vi = [[bm.verts.new(p) for p in r] for r in P - N * t]
        for j in range(nv - 1):
            for i in range(nu):
                k = (i + 1) % nu
                self._field(bm, [vo[j][i], vo[j][k], vo[j + 1][k], vo[j + 1][i]], [vi[j][i], vi[j][k], vi[j + 1][k], vi[j + 1][i]])
        for i in range(nu):
            k = (i + 1) % nu
            bm.faces.new((vi[0][i], vi[0][k], vo[0][k], vo[0][i])); bm.faces.new((vo[-1][i], vo[-1][k], vi[-1][k], vi[-1][i]))
        return self._done(bm, mat, (0, 0, 0), (0, 0, 0), 0, 50)

    def kneepad(self, side, mat='polymer', strap='webbing', soft_mat='cordura', tag='kneepad'):
        s = 'L' if side > 0 else 'R'
        th, ca, ft = f'{s} Thigh', f'{s} Calf', f'{s} Foot'
        legs = ('thigh', 'calf')
        self.wear(tag, bone=f'Bip01 {s} Calf')
        k = self.J[ca]
        p, n, ax = self.limb(ca, ft, .02, 0, legs)
        self.on(p + n * .000, n, up=-ax)
        self.pillow((.128, .175, .030), (0, 0, .008), soft_mat, soft=.5, cuts=2, taper=(.8, .85))
        self.pillow((.098, .118, .034), (0, .004, .022), mat, soft=.62, cuts=3, taper=(.72, .78))
        self.box((.060, .010, .010), (0, .012, .042), mat, bevel=.004)
        self.box((.052, .010, .010), (0, -.014, .041), mat, bevel=.004)
        self.off()
        for t0, on in ((.09, legs), ):
            self.limb_band(ca, ft, t0, t0 + .055, on, .003, .003, strap, n=14, tag=tag, near=(f'Bip01 {s} Calf', f'Bip01 {s} Thigh'))
        self.limb_band(th, ca, .90, .955, legs, .004, .003, strap, n=14, tag=tag, near=(f'Bip01 {s} Thigh', f'Bip01 {s} Calf'))
        return self

    def thigh_strap(self, side, t=.30, w=.04, mat='webbing', tag='belt'):
        s = 'L' if side > 0 else 'R'
        L = (self.J[f'{s} Calf'] - self.J[f'{s} Thigh']).length
        return self.limb_band(f'{s} Thigh', f'{s} Calf', t, t + w / L, ('thigh', 'pelvis'), .003, .003, mat, n=16, tag=tag, near=(f'Bip01 {s} Thigh',))

    def backpack(self, w=.27, h=.38, t=.13, mat='cordura', y=None, tag='pack', pocket=True, rolls=0, seed=4, d=.0, straps=True, top=None):
        """an assault pack on the back (or on the back plate, if there is one)"""
        y = y or self.J['Spine2'].y - .015
        web = 'webbing' + (mat[mat.index('#'):] if '#' in mat else '')
        face = getattr(self, 'bk', None)
        if face:
            p, n = face(0, y, self.vest['t'] + d)
        else:
            face = self.plate_face(-1, w * .8, y + h / 2, h); p, n = face(0, y, d)
        self.wear(tag, near=CHEST, stiff=True)
        n = Vector((0, n.y * .3, n.z)).normalized()
        self.on(p, n)
        self.pillow((w, h, t), (0, 0, t / 2 - .004), mat, soft=.30, cuts=3, taper=(.90, .94), seed=seed, sag=.018)
        self.pillow((w * .96, h * .30, t * .92), (0, h * .42, t * .44), mat, soft=.42, cuts=2, taper=(.88, .9), seed=seed + 1)
        if pocket:
            self.pillow((w * .78, h * .46, .050), (0, -h * .16, t + .012), mat, soft=.36, cuts=2, taper=(.9, .9), seed=seed + 2)
            self.tube([(-w * .36, h * -.02, t + .026), (-w * .3, h * .055, t + .028), (w * .3, h * .055, t + .028), (w * .36, h * -.02, t + .026)], .003, 'polymer', seg=5)
            for k in range(3):
                self.box((w * .66, .023, .003), (0, -h * .08 - k * .040, t + .038), web, bevel=.0008)
        for s in (1, -1):  # compression straps
            for yy in (.20, -.26):
                self.tube([(s * w * .50, h * yy, .01), (s * w * .505, h * yy, t * .5), (s * w * .44, h * yy, t * .98)], 1, web, seg=6, flat=(.012, .002), up=(0, 1, 0))
                self.box((.026, .030, .008), (s * w * .502, h * yy, t * .55), 'polymer', rot=(0, 90, 0), bevel=.002)
        self.off()
        if straps:
            self.wear('strap', near=CHEST + ('Bip01 L Clavicle', 'Bip01 R Clavicle'))
            fr = getattr(self, 'fr', None) or self.plate_face(1, .24, self.J['Neck'].y - .07, .3)
            tt = self.vest['t'] if hasattr(self, 'vest') else 0
            for s in (1, -1):
                a = fr(s * .105, self.J['Neck'].y - .10, tt + .006)[0]; b = face(s * .095, y + h * .36, tt + .006)[0]
                self.over(s * .105, a, b, .056, .016, mat, d=.012)
                # down and back under the arm
                pts = [a]
                for i, (yy, an) in enumerate(((-.05, 44), (-.11, 66), (-.17, 92), (-.21, 120))):
                    yq = a.y + yy
                    R, c, _ = self.field([yq], [s * an], TORSO, 0)
                    pts.append(c[0] + Vector((math.sin(math.radians(s * an)), 0, math.cos(math.radians(an)))) * (R[0, 0] + .022 + tt * .5))
                pts.append(p + Vector((s * w * .46, -h * .44, -.022)))  # sewn to the foot of the pack
                self.tube(pts, 1, web, seg=6, flat=(.014, .0025), up=(0, 1, 0))
        return p, n

    def quiver(self, side=-1, arrows=9, mat='leather', tag='quiver', fletch=('feather#4c5a37', 'feather#8a8367'), tilt=20, tip=None):
        """on the back, feathers over the shoulder"""
        self.wear(tag, bone='Bip01 Spine2')
        y = self.J['Spine2'].y + .03
        p = self.cast((side * .03, y, -.7), (0, 0, 1), *TORSO)[0]
        z = -.052 - (self.vest['t'] if hasattr(self, 'bk') and self.vest.get('back') else 0)
        M = Matrix.Translation(Vector((side * .035, y, p.z + z))) @ Matrix.Rotation(math.radians(-side * tilt), 4, 'Z') @ Matrix.Rotation(math.radians(-13), 4, 'X')
        self.frame = M
        self.lathe([(0, -.27), (.044, -.27), (.050, -.262), (.053, -.1), (.057, .14), (.060, .20), (.0615, .205), (.0615, .212), (.054, .214), (.052, .1), (.0, .08)], (0, 0, 0), mat, 'y', 20)
        for yy, r in ((-.20, .0535), (.02, .0565), (.17, .0605)):
            self.lathe([(r, yy - .012), (r + .003, yy - .011), (r + .003, yy + .011), (r, yy + .012)], (0, 0, 0), 'webbing#3b352a', 'y', 20)
        self.pillow((.075, .15, .034), (0, -.09, -.062), mat, soft=.3, cuts=1)
        rng = np.random.default_rng(5)
        for i in range(arrows):
            a = i * 2.4; r = .036 * math.sqrt((i + .5) / arrows)
            x, zz = r * math.cos(a), r * math.sin(a); top = .40 + rng.uniform(-.028, .028)
            lean = Vector((x * .25, 0, zz * .25))
            a0, a1 = Vector((x, .1, zz)), Vector((x, top, zz)) + lean
            self.tube([a0, a1], .0031, 'black' if tip is None else 'black', seg=6)
            self.tube([a1, a1 + Vector((0, .009, 0))], .0042, 'red' if i % 3 else 'white', seg=6)
            for k in range(3):
                ang = k * 2.094 + i
                o = Vector((math.cos(ang), 0, math.sin(ang)))
                b = a1 - Vector((0, .018, 0))
                bm = bmesh.new()
                q = [b, b - Vector((0, .070, 0)), b - Vector((0, .060, 0)) + o * .010, b - Vector((0, .008, 0)) + o * .0135]
                v = [bm.verts.new(c) for c in q]; bm.faces.new(v)
                g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.0009)
                self._done(bm, fletch[0] if k else fletch[1], (0, 0, 0), (0, 0, 0), 0, 60)
        self.frame = None
        # the strap across the chest
        self.wear(tag, near=CHEST + ('Bip01 Spine',))
        return self

    def sling(self, side=1, mat='leather', w=.036, y_top=None, y_low=None, d=.006, tag='sling', t=.004, on=('torso', 'pelvis', 'neck', '=body')):
        """a strap across the body: over one shoulder (side), under the other arm, closed"""
        self.wear(tag, near=SPINE + ('Bip01 L Clavicle', 'Bip01 R Clavicle'))
        nk = self.J['Neck']
        hi = Vector((side * .105, y_top or nk.y - .02, self.mid(nk.y - .1)))
        lo = Vector((-side * .155, y_low or self.J['Spine1'].y - .02, self.mid(self.J['Spine1'].y)))
        ax = (lo - hi).normalized(); f = Vector((0, 0, 1)); f = (f - ax * f.dot(ax)).normalized()
        v = getattr(self, 'vest', None); vt = v['t'] if v and v.get('back') else 0
        pts, dirs = self.strap(hi.lerp(lo, .5), ax, f, w, t, mat, d, n=40, on=on, more=lambda k: vt * (abs(k.z) > .4), below=self.slings)
        o = self.parts[-1].data; self.slings.append(BVHTree.FromPolygons([v.co for v in o.vertices], [tuple(p.vertices) for p in o.polygons]))
        self.sling_at = lambda a: (pts[int(a / 9) % 40], dirs[int(a / 9) % 40], ax.cross(f))
        self.sling_points = pts
        return self

    def cape(self, mat='smock', length=.62, spread=.07, tag='cape', a0=62, behind=124, seed=7, d=.014, y=None, n=44, rows=15, folds=.026, t=.003, ragged=.05):
        """a mantle over the shoulders that lies on the upper arms, and from it a cloth that hangs free behind them; the game moves it (_sway)"""
        nk = self.J['Neck']
        y = y or nk.y + .012
        cz = nk.z - .010
        self.wear(tag, near=CHEST + ('Bip01 Spine', 'Bip01 L Clavicle', 'Bip01 R Clavicle', 'Bip01 L UpperArm', 'Bip01 R UpperArm'), on=('torso', 'upperarm'))
        ang = np.linspace(a0, 360 - a0, n + 1); beside = np.minimum(ang, 360 - ang)
        ys = np.concatenate([np.linspace(y, y - .20, 7), np.linspace(y - .20, y - length, rows - 6)[1:]])
        K = 6; cut = np.zeros((rows - 1 + 1, n), bool); cut[K + 1:] = np.maximum(beside[:-1], beside[1:]) <= behind  # one row more for its start below the scarf
        # the lower edge of the mantle: shortest on the arm
        edge = np.array([.105 + (.045 * smooth(90, a0, q) if q < 90 else .095 * smooth(96, behind + 8, q)) for q in beside])
        tall = lambda j, i: y - edge[i] * j / K if j <= K else ys[j]
        R, c, a = self.field(np.maximum(ys, 1.0), ang, ('torso', 'pelvis', 'neck'), 4, (0, cz))
        arm = np.stack([self.field([y - q * j / K for j in range(K + 1)], [b - 4, b, b + 4], ('torso', 'neck', 'upperarm'), 0, (0, cz))[0].max(1) for b, q in zip(ang, edge)], 1)
        for _ in range(3): arm = np.maximum(arm, sum(np.pad(arm, ((1, 1), (1, 1)), 'edge')[1 + p:K + 2 + p, 1 + q:n + 2 + q] for p, q in ((0, 0), (0, 1), (0, -1), (1, 0), (-1, 0))) / 5)
        vt = getattr(self, 'vest', dict(t=0))['t'] * .6
        P = np.zeros((*R.shape, 3)); lifts = np.zeros(n + 1)
        far = R[0] * 0
        rng = np.random.default_rng(seed)
        jag = np.convolve(rng.uniform(0, 1, n + 7), np.ones(3) / 3, 'same')[3:n + 4]
        for j in range(R.shape[0]):
            v = (y - ys[j]) / length
            side = np.abs(np.sin(a))
            far = np.maximum(far, np.minimum(R[j], .235 - .055 * (1 - side)))
            for i in range(R.shape[1]):
                u = i / n
                f = folds * smooth(.10, .8, v) * (math.sin(u * 6.3 * math.tau + seed + 1.2 * math.sin(u * 9 + seed)) + float(fbm(np.array([u * 8, v * 1.4, seed]), 2)) * .7)
                r = far[i] + d + spread * v ** 1.2 + f + vt * smooth(.02, .2, v) * (.4 + .6 * (1 - side[i]))
                if j <= K: r = lift = max(r, arm[j, i] + d); lifts[i] = lift - (far[i] + d)
                else: r += max(0, lifts[i]) * .6 ** (j - K)
                P[j, i] = (math.sin(a[i]) * r, tall(j, i) - ragged * jag[i] * smooth(.75, 1, v), cz + math.cos(a[i]) * r)
        # it comes out from under the scarf
        top, _, _ = self.field([y + .022], ang, ('torso', 'neck'), 4, (0, cz))
        r = np.minimum(np.minimum(top[0], .092) + .004, np.linalg.norm(P[0][:, [0, 2]] - (0, cz), axis=1) - .006)
        P = np.concatenate([np.stack([np.sin(a) * r, 0 * a + y + .022, cz + np.cos(a) * r], -1)[None], P])
        o = self.sheet(P, t, mat, out=(0, 0, 0), cut=cut); self.capes.append(o)
        inner = P - np.stack([np.sin(a), 0 * a, np.cos(a)], -1)[None] * (t + .004)
        quads = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(P.shape[0] - 1) for i in range(n) if not cut[j, i]]
        self.covers.append((BVHTree.FromPolygons([Vector(q) for q in inner.reshape(-1, 3)], quads), lambda p: Vector((0, p.y, cz))))
        sw = o.data.attributes.new('_sway', 'FLOAT', 'POINT')
        co = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', co)
        sw.data.foreach_set('value', np.clip((y - .24 - co.reshape(-1, 3)[:, 1]) / (length - .24), 0, 1) ** 1.3)
        fr = o.data.attributes.new('_free', 'FLOAT', 'POINT'); fr.data.foreach_set('value', np.clip((y - .185 - co.reshape(-1, 3)[:, 1]) / .05, 0, 1))
        return o

    def strips(self, where, count=160, size=(.016, .085), mats=('burlap#8d8660', 'burlap#6f7346', 'burlap#a08f68', 'burlap#5a5638'), regions=TORSO, seed=9, tag='ghillie', near=None, d=.004, down=1.):
        """ghillie strips tied all over: where(p, n) → chance 0…1"""
        rng = np.random.default_rng(seed)
        self.wear(tag, near=near or SPINE + ('Bip01 L Clavicle', 'Bip01 R Clavicle', 'Bip01 Neck', 'Bip01 Head', 'Bip01 L UpperArm', 'Bip01 R UpperArm'), on=regions)
        T = self.pick(regions)
        A, B, C = self.V[T[:, 0]], self.V[T[:, 1]], self.V[T[:, 2]]
        ar = np.linalg.norm(np.cross(B - A, C - A), axis=1)
        N = np.cross(B - A, C - A); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        got = {m: [] for m in mats}
        tries = 0
        while sum(map(len, got.values())) < count and tries < count * 40:
            tries += 1
            i = rng.choice(len(T), p=ar / ar.sum()); r1, r2 = rng.random(2)
            if r1 + r2 > 1: r1, r2 = 1 - r1, 1 - r2
            p = A[i] + (B[i] - A[i]) * r1 + (C[i] - A[i]) * r2
            if rng.random() > where(p, N[i]): continue
            got[mats[rng.integers(len(mats))]].append((Vector(p), Vector(N[i])))
        arm = {k: (self.J[k + ' UpperArm'], (self.J[k + ' Hand'] - self.J[k + ' UpperArm']).normalized()) for k in 'LR'}
        for m, L in got.items():
            if not L: continue
            bm = bmesh.new(); uvl = bm.loops.layers.uv.new('own')
            for p, n in L:
                l = size[1] * rng.uniform(.6, 1.35); w = size[0] * rng.uniform(.6, 1.3)
                sh, along = arm['L' if p.x > 0 else 'R']; on_arm = (p - sh).dot(along) > .02 and abs(p.x) > abs(sh.x) - .01
                # on the sleeves they follow the arm, elsewhere they hang
                dn = (along + Vector((0, -.25, 0)) + Vector(rng.normal(size=3)) * .22) if on_arm else Vector((rng.normal() * .35, -down, rng.normal() * .35)); dn = (dn - n * dn.dot(n) * .8).normalized()
                s = dn.cross(n).normalized(); s = (s + n * rng.normal() * .5).normalized()
                q = p + n * d; rows = []
                for k in range(4):
                    t = k / 3
                    c = q + dn * l * t + n * (.010 * math.sin(t * 2.6) + rng.normal() * .003) + s * rng.normal() * .003
                    rows.append((c, w * (1 - .55 * t * t)))
                up = s.cross(dn).normalized(); up = up if up.dot(n) > 0 else -up
                for face in (1, -1):  # both sides, each with its own half of the patch
                    row = [(bm.verts.new(c - s * ww / 2 + up * face * .0006), bm.verts.new(c + s * ww / 2 + up * face * .0006)) for c, ww in rows]
                    for k, (a, b) in enumerate(zip(row, row[1:])):
                        q4 = [(a[0], 0, k), (a[1], 1, k), (b[1], 1, k + 1), (b[0], 0, k + 1)]
                        fc = bm.faces.new([v for v, _, _ in q4]); fc.normal_update()
                        if fc.normal.dot(up) * face < 0: fc.normal_flip()
                        for lo in fc.loops:
                            u, v = next((u, v) for w4, u, v in q4 if w4 == lo.vert); lo[uvl].uv = ((u if face > 0 else u + 1.06) / 2.06, v / 3)
            self._done(bm, m, (0, 0, 0), (0, 0, 0), 0, 60, fix=False)
        return self

    # ------------------------------------------------------------ on the head
    def face(self, y=0.):
        """front of the face at eye height + y"""
        e = self.J['LEye']
        h = self.cast((0, e.y + y, .6), (0, 0, -1), 'head')
        return Vector((0, e.y + y, h[0].z if h else e.z + .02))

    def head_strap(self, y=.05, w=.026, mat='webbing#26272a', d=.003, tag=None, dip=.0, t=.0025):
        """a band around the head (over hood or hair)"""
        e = self.J['LEye']
        self.wear(tag or self.tags[self._rule['tag']], bone='Bip01 Head')
        cz, n, v = e.z - .085, 40, np.linspace(-.5, .5, 5)[:, None]
        a = np.radians(np.linspace(-180, 180, n + 1))[None]
        Y = e.y + y - dip * (.5 - .5 * np.cos(a)) + v * w
        R = np.full(Y.shape, np.nan)
        for j, i in np.ndindex(*Y.shape):
            k, o = Vector((math.sin(a[0, i]), 0, math.cos(a[0, i]))), Vector((0, Y[j, i], cz))
            h = self.cast(o + k * .4, -k, 'head', 'neck', far=.4)
            if h: R[j, i] = (h[0] - o).dot(k)
        R[np.isnan(R)] = np.nanmean(R)
        # it bridges hollows, is straight across and lies on whatever stands out
        lean = (R * v).sum(0) / (v ** 2).sum()
        for _ in range(3): lean[:-1] = (np.roll(lean[:-1], 1) + np.roll(lean[:-1], -1) + 2 * lean[:-1]) / 4
        r = (R - v * lean).max(0)
        for _ in range(4): r[:-1] = np.maximum(r[:-1], (np.roll(r[:-1], 1) + np.roll(r[:-1], -1) + 2 * r[:-1]) / 4)
        lean[-1], r[-1] = lean[0], r[0]
        r = (r + v[[0, -1]] * lean + d)[..., None]
        P = np.concatenate([np.sin(a)[..., None] * r, Y[[0, -1]][..., None], cz + np.cos(a)[..., None] * r], -1)
        return self.sheet(P, t, mat, close=True)

    def visor(self, rx, ry, R, notch=.012, glass='lens', frame='polymer', skirt='rubber', deep=.030, fr=.006, power=2.6, bars=False, n=32):
        """glass in a frame, bent around the face; in the frame of `on`"""
        path = []
        for i in range(n):
            t = i / n * math.tau
            c, s = math.cos(t), math.sin(t)
            x = rx * math.copysign(abs(c) ** (2 / power), c); y = ry * math.copysign(abs(s) ** (2 / power), s)
            if y < 0: y += notch * math.exp(-(x / .017) ** 2)
            path.append(Vector((x, y, -x * x / (2 * R))))
        self.tube(path, 1, frame, seg=6, close=True, flat=(fr, fr * 1.7), up=(0, 0, 1))
        bm = bmesh.new()
        rings = [[bm.verts.new((q.x * k, q.y * k, -(q.x * k) ** 2 / (2 * R) + .0015)) for q in path] for k in (1, .55)]
        mid = bm.verts.new((0, 0, .002))
        for i in range(n):
            k = (i + 1) % n
            bm.faces.new((rings[0][i], rings[0][k], rings[1][k], rings[1][i])); bm.faces.new((rings[1][i], rings[1][k], mid))
        self._done(bm, glass, (0, 0, 0), (0, 0, 0), 0, 80)
        if skirt:
            P = [[(q.x * k, q.y * k, q.z - z) for q in path + path[:1]] for k, z in ((1.02, .002), (1.05, deep * .5), (.99, deep))]
            self.sheet_round(np.array(P), .003, skirt, None)
        if bars:
            self.box((.006, ry * 1.8, .006), (0, notch * .3, .003), frame, bevel=.001)
        return self

    def _press(self, rx, ry, R, on, strap, air=.004):
        """cap, hood and the strap over them give way behind a lens"""
        M = np.array(self.frame); T = np.linalg.inv(M)

        def back(p, air):
            q = p @ T[:3, :3].T + T[:3, 3]; z = -q[:, 0] ** 2 / (2 * R) - air
            s = (np.abs(q[:, 0]) < rx) & (np.abs(q[:, 1]) < ry * 1.15) & (q[:, 2] > z)
            q[s, 2] = z[s]; return np.where(s[:, None], q @ M[:3, :3].T + M[:3, 3], p)
        if on: v = np.unique(self.pick(on)); self.V[v] = back(self.V[v], air); self.moved = True
        co = np.empty(len(strap.data.vertices) * 3, np.float32); strap.data.vertices.foreach_get('co', co)
        strap.data.vertices.foreach_set('co', back(co.reshape(-1, 3), air * .6).astype(np.float32).ravel()); strap.data.update()

    def collar(self, air=.015):
        """the neck stays inside the shirt's collar, with room to bend"""
        v = np.unique(self.pick(('=head',))); low = self.J['Neck'].y - .02; v = v[(self.V[v, 1] < low + .11) & (self.V[v, 2] < self.J['Neck'].z + .03)]
        c = self.J['Neck']; q = self.V[v] - (c.x, 0, c.z); r = np.hypot(q[:, 0], q[:, 2])
        for i, (x, y, z) in enumerate(q):
            k = Vector((x, 0, z)).normalized(); near = [h[0] for d in (-.012, -.006, 0, .006) if (h := self.cast(Vector((c.x, y + d, c.z)) + k * .3, -k, '=body', far=.3))]
            if near: r[i] = min(r[i], min((h - Vector((c.x, h.y, c.z))).length for h in near) - air)
        self.V[v, 0], self.V[v, 2] = c.x + q[:, 0] / np.hypot(q[:, 0], q[:, 2]) * r, c.z + q[:, 2] / np.hypot(q[:, 0], q[:, 2]) * r; self.moved = True

    def goggles(self, up=True, glass='lens_amber', frame='polymer', strap='webbing#26272a', tag='goggles', y=None, size=1.):
        e = self.J['LEye']
        y = y if y is not None else (.066 if up else .002)
        p = self.face(y)
        band = self.head_strap(y + (.004 if up else .0), .030, strap, tag=tag, dip=.012 if up else -.004)
        self.wear(tag, bone='Bip01 Head')
        self.on(p + Vector((0, 0, .020 if up else .017)), (0, .42 if up else -.06, 1))
        self.visor(.086 * size, .036 * size, .085, .010, glass, frame, 'rubber', .026, .0055, 3.2)
        self._press(.086 * size, .036 * size, .085, ('=hood.body', '=head') if up else ('=hood.body',), band)
        for s in (1, -1):
            self.box((.012, .034, .020), (s * .088 * size, 0, -.048), frame, rot=(0, s * 45, 0), bevel=.002)
        return self.off()

    def dive_mask(self, up=True, glass='lens_blue', tag='divemask', y=None, frame='polymer'):
        y = y if y is not None else (.078 if up else -.004)
        p = self.face(y)
        band = self.head_strap(y - .002, .024, 'rubber', tag=tag, dip=.014 if up else 0, t=.004)
        self.wear(tag, bone='Bip01 Head')
        self.on(p + Vector((0, 0, .040)), (0, .55 if up else 0, 1))
        self.visor(.078, .048, .16, .020, glass, frame, 'rubber', .044, .0062, 2.7)
        self._press(.078, .048, .16, ('=hood.body', '=head') if up else (), band)
        return self.off()

    def nvg(self, glow='lens_green', tag='nvg', strap='webbing#1f2022', up=False, tubes=4):
        """night vision with two or four tubes"""
        self.wear(tag, bone='Bip01 Head')
        e = self.J['LEye']
        f = self.face(.0)
        z = f.z + .012
        base = Matrix.Translation(Vector((0, e.y + .004, z)))
        if up:  # flipped onto the forehead
            base = Matrix.Translation(Vector((0, e.y + .118, z - .010))) @ Matrix.Rotation(math.radians(-68), 4, 'X')
        spots = ((.031, 0), (-.031, 0), (.074, 24), (-.074, -24))[:tubes]
        for x, yaw in spots:
            self.frame = base @ Matrix.Translation(Vector((x, 0, -abs(yaw) * .0007))) @ Matrix.Rotation(math.radians(yaw), 4, 'Y')
            self.lathe([(0, 0), (.0150, 0), (.0165, .004), (.0165, .018), (.0190, .021), (.0190, .040), (.0210, .043), (.0210, .060), (.0186, .060), (.0180, .053), (0, .051)], (0, 0, 0), 'polymer', 'z', 18)
            self.lathe([(0, .0590), (.0110, .0575), (.0181, .0535), (0, .0530)], (0, 0, 0), glow, 'z', 18)
            self.lathe([(.0212, .047), (.0222, .048), (.0222, .055), (.0212, .056)], (0, 0, 0), 'gunmetal', 'z', 18)
        self.frame = base
        self.box((.165 if tubes > 2 else .085, .014, .026), (0, .024, .020), 'polymer', bevel=.004)
        self.box((.034, .020, .034), (0, .034, .018), 'polymer', bevel=.004)
        self.box((.022, .060, .012), (0, .066, .004), 'polymer', rot=(8, 0, 0), bevel=.003)
        self.frame = None
        if not up:
            h = self.face(.082)
            self.on(h + Vector((0, 0, .004)), (0, .35, 1)); self.box((.046, .044, .014), (0, 0, .004), 'polymer', bevel=.003); self.off()
        if strap:
            self.head_strap(.078, .030, strap, tag=tag, dip=.0)
        return self

    def shell_row(self, n=6, tint='#6f1f18', pitch=.0245, mat='cordura'):
        """shotgun shells in loops; in the frame of `on`"""
        w = n * pitch
        self.box((w + .008, .060, .005), (0, 0, .002), mat, bevel=.001)
        for i in range(n):
            x = (i - (n - 1) / 2) * pitch
            self.lathe([(0, -.036), (.0112, -.036), (.0112, -.034), (.0104, -.033), (.0104, -.022)], (x, 0, .013), 'brass', 'y', 12)
            self.lathe([(.0102, -.022), (.0102, .028), (.0088, .031), (0, .031)], (x, 0, .013), 'tan_polymer' + tint, 'y', 12)
        self.tube([((i / (n * 4) - .5) * w, -.004, .0125 + .0125 * abs(math.sin(i / 4 * math.pi)) ** .6) for i in range(n * 4 + 1)], 1, mat, seg=6, flat=(.0125, .0012), up=(0, 1, 0))
        return self

    def bandolier40(self, side=1, mat='leather', n=8, tips=('brass',), w=.055, y_low=None):
        """40 mm rounds on a strap across the chest; where two straps cross, only the upper one carries any"""
        self.sling(side, mat, w, tag='bandolier', d=.008, y_low=y_low)
        pts = self.sling_points
        for r in [r for r in self.rounds if min((r[0] - p).length for p in pts) < w / 2 + .024]:
            self.rounds.remove(r)
            for o in r[1]: self.parts.remove(o); bpy.data.objects.remove(o)
        front = [i for i in range(len(pts)) if pts[i].z > self.J['Spine2'].z + .055]
        front.sort(key=lambda i: -pts[i].y)
        P = [pts[i] for i in front]
        L = np.concatenate([[0], np.cumsum([(b - a).length for a, b in zip(P, P[1:])])])
        self.wear('bandolier', near=CHEST + ('Bip01 Spine',), stiff=True)
        for k in range(n):
            s = (k + .7) / (n + .4) * L[-1]
            i = int(np.searchsorted(L, s)) or 1; i = min(i, len(P) - 1)
            t = (s - L[i - 1]) / max(1e-6, L[i] - L[i - 1]); p = P[i - 1].lerp(P[i], t); d = (P[i] - P[i - 1]).normalized()
            h = self.cast(p + Vector((p.x * .6, 0, .3)), -Vector((p.x * .6, 0, .3)), 'torso')
            nn = Vector((p.x * 1.1, .05, .16)).normalized(); nn = (nn - d * nn.dot(d)).normalized()
            at, first = p + nn * .028, len(self.parts)
            if any((at - r[0]).length < .047 for r in self.rounds): continue
            self.on(p + nn * .004, nn, up=nn.cross(d) * (1 if nn.cross(d).y > 0 else -1))
            self.grenade40((0, -.004, .024), tips[k % len(tips)])
            self.lathe([(.0212, -.016), (.0228, -.015), (.0228, .003), (.0212, .004)], (0, -.004, .024), mat, 'y', 14)
            self.off(); self.rounds.append((at, self.parts[first:]))
        return self

    def rebreather(self, mat='cordura#23282b', y=None, tag='rebreather', hose='hose', metal='paintmetal#4c5048', straps=True):
        """closed-circuit set on the chest with two corrugated hoses"""
        y = y or self.J['Spine2'].y - .035
        web = 'webbing#1c1f21'
        at = self.plate_face(1, .24, y + .12, .24)
        p, n = at(0, y, .0)
        self.wear(tag, near=CHEST, stiff=True)
        self.on(p, n)
        self.pillow((.262, .215, .078), (0, 0, .034), mat, soft=.42, cuts=4, taper=(.90, .90), seed=3, sag=.010)
        for x in (-.066, .066):
            self.box((.026, .200, .004), (x, -.002, .076), web, bevel=.001)
            self.box((.034, .026, .010), (x, .046, .080), 'polymer', bevel=.003)
        self.pillow((.100, .070, .018), (0, -.046, .076), mat, soft=.3, cuts=1); self.box((.080, .012, .003), (0, -.028, .087), web, bevel=0)
        self.cyl(.026, .016, (0, .040, .078), 'polymer', 'z', 20, bevel=.003); self.lathe([(.024, 0), (.0265, .003), (.0265, .014), (.020, .017), (0, .017)], (0, .040, .086), 'gunmetal', 'z', 12)
        # two bottles across the bottom
        for yy, r, c in ((-.128, .0265, metal), ):
            self.lathe([(0, -.120), (.012, -.119), (r, -.104), (r, .092), (.013, .112), (.010, .116), (.010, .132), (0, .132)], (0, yy, .040), c, 'x', 18)
            for x in (-.055, .045): self.lathe([(r, x - .012), (r + .003, x - .011), (r + .003, x + .011), (r, x + .012)], (0, yy, .040), web, 'x', 18)
            self.box((.018, .034, .020), (.140, yy, .040), 'brass', bevel=.003); self.cyl(.012, .012, (.156, yy, .040), 'polymer', 'x', 8)
        self.tube([(.150, -.115, .046), (.166, -.060, .060), (.150, .000, .072), (.118, .020, .076)], .0042, 'rubber', seg=7)
        for s in (1, -1):
            self.cyl(.0225, .026, (s * .082, .106, .038), 'polymer', 'y', 16, bevel=.002)
        self.off()
        # hoses meet at a mouthpiece hanging below the chin
        nk = self.J['Neck']
        mouth = Vector((0, nk.y - .050, p.z + .062))
        self.wear(tag, near=CHEST + ('Bip01 Neck',))
        for s in (1, -1):
            a = p + Vector((s * .082, .118, .040)); pts, rr = [], []
            q = [a, a + Vector((s * .018, .070, .012)), Vector((s * .110, mouth.y + .020, mouth.z + .016)), mouth + Vector((s * .032, .002, .0))]
            for i in range(41):
                t = i / 40; k = 1 - t
                pts.append(q[0] * k ** 3 + q[1] * 3 * k * k * t + q[2] * 3 * k * t * t + q[3] * t ** 3); rr.append(.0172 if i % 2 else .0136)
            self.tube(pts, rr, hose, seg=10)
        self.wear(tag, near=CHEST + ('Bip01 Neck',), stiff=True)
        self.on(mouth, (0, .1, 1))
        self.cyl(.0205, .070, (0, 0, 0), 'polymer', 'x', 16, bevel=.003); self.cyl(.0165, .030, (0, 0, .018), 'polymer', 'z', 14); self.box((.036, .014, .010), (0, 0, .034), 'rubber', bevel=.004)
        self.off()
        if straps:
            self.wear('strap', near=CHEST + ('Bip01 L Clavicle', 'Bip01 R Clavicle'))
            bk = self.plate_face(-1, .24, y + .12, .24)
            for s in (1, -1):
                self.over(s * .100, at(s * .100, y + .085, .010)[0], bk(s * .080, y + .02, .004)[0], .044, .007, web)
        self.wear(tag, near=SPINE)
        self.band([y - .100, y - .062], np.linspace(-180, 180, 29), .004, .004, web, soft=4)
        return self

    def drone_pack(self, mat='cordura', tag='pack', y=None):
        """a slim pack with a folded quadcopter on it and two aerials"""
        y = y or self.J['Spine2'].y - .02
        p, n = self.backpack(.25, .36, .095, mat, y=y, pocket=False, tag=tag)
        self.wear(tag, near=CHEST, stiff=True)
        self.on(p + Vector((0, 0, -.098)), Vector((0, .02, -1)))
        k = 'polymer#4a4d50'
        self.pillow((.088, .190, .050), (0, .0, .028), k, soft=.38, cuts=3, taper=(.86, .92))
        self.box((.050, .100, .012), (0, .018, .056), 'polymer', bevel=.004)
        self.ball(.018, (0, -.094, .034), 'lens', 14); self.box((.046, .022, .030), (0, -.090, .030), 'polymer', bevel=.004)
        for s in (1, -1):
            for yy, r in ((.070, -168), (-.060, -12)):
                self.box((.018, .135, .013), (s * .064, yy * .25, .022 + (.016 if yy > 0 else 0)), k, bevel=.003)
            for yy, z in ((-.056, .040), (.060, .024)):
                self.cyl(.0145, .022, (s * .064, yy, z + .012), 'gunmetal', 'z', 14)
                self.box((.0165, .118, .0022), (s * .0655, yy + (.05 if yy < 0 else -.05), z + .025), 'polymer', rot=(0, 7 * s, 0), bevel=0)
        for yy in (.062, -.048):
            self.tube([(-.105, yy, .0), (-.092, yy, .046), (0, yy, .068), (.092, yy, .046), (.105, yy, .0)], 1, 'webbing#26272a', seg=6, flat=(.012, .0016), up=(0, 1, 0))
        self.off()
        for s, l in ((1, .42), (-1, .30)):
            a = p + Vector((s * .105, .150, -.055))
            self.tube([a, a + Vector((0, .05, 0))], .008, 'rubber', seg=8)
            self.tube([a + Vector((0, .05, 0)), a + Vector((s * .010, l * .6, -.005)), a + Vector((s * .030, l, -.020))], [.0036, .003, .0022], 'rubber', seg=6)
        return self

    def shoulder_pad(self, side, mat='paintmetal', soft_mat='cordura', tag='pads', rivets=True, plates=3, long=.62, wide=78, d=.012):
        """overlapping plates that follow the upper arm"""
        s = 'L' if side > 0 else 'R'
        up, fo = f'{s} UpperArm', f'{s} Forearm'
        self.wear(tag, bone=f'Bip01 {up}')
        on = ('upperarm', 'torso')
        A, B = self.J[up], self.J[fo]
        angs = [side * (92 + a) for a in np.linspace(-wide, wide, 11)]

        def rad(t):
            c = A.lerp(B, t); r = []
            for a in angs:
                p, dd, _ = self.limb(up, fo, t, a, on)
                r.append((min((p - c).length, .098), dd, c))
            v = np.array([q[0] for q in r])
            for _ in range(3): v[1:-1] = np.maximum(v[1:-1], (v[:-2] + v[2:]) / 2)
            return v, [q[1] for q in r], c

        def shell(t0, t1, out, m, th, flare=0., rows=4, narrow=1.):
            P = np.zeros((rows, 11, 3))
            for j in range(rows):
                v = j / (rows - 1); t = lerp(t0, t1, v)
                r, dd, c = rad(max(.02, t))
                c = A.lerp(B, t)
                for i in range(11):
                    e = abs(i / 5 - 1)
                    dome = .030 * (1 - v) ** 2 if t0 < .05 else 0
                    P[j, i] = c + dd[i] * (r[i] + out + flare * v - dome - .004 * e ** 3)
            return self.sheet_open(P, th, m, A.lerp(B, (t0 + t1) / 2))
        shell(-.06, long * .98, d * .55, soft_mat, .006, rows=6)
        step = long / plates
        for k in range(plates):
            shell(-.04 + k * step, (k + 1.18) * step - .04, d + .0045 * (plates - k), mat, .0035, .006, 3)
            if rivets:
                t = (k + .92) * step - .04
                r, dd, _ = rad(t); c = A.lerp(B, t)
                for i in (1, 5, 9):
                    self.ball(.0048, c + dd[i] * (r[i] + d + .0045 * (plates - k) + .006), 'steel', 8)
        self.limb_band(up, fo, long * .70, long * .70 + .10, ('upperarm',), .0075, .003, 'webbing#26241f', n=20, tag=tag, bone=f'Bip01 {up}', most=.085)
        return self

    def sheet_open(self, P, t, mat, axis):
        """like sheet_round for a part of a ring"""
        P = np.asarray(P, float); nv, nu = P.shape[:2]
        N = P - np.array(axis); C = P.mean((0, 1)) - np.array(axis)
        du, dv = np.gradient(P, axis=1), np.gradient(P, axis=0)
        M = np.cross(du, dv); M /= np.maximum(np.linalg.norm(M, axis=2, keepdims=True), 1e-9)
        if (M * N).sum() < 0: M = -M
        bm = bmesh.new()
        vo = [[bm.verts.new(p) for p in r] for r in P]; vi = [[bm.verts.new(p) for p in r] for r in P - M * t]
        for j in range(nv - 1):
            for i in range(nu - 1):
                self._field(bm, [vo[j][i], vo[j][i + 1], vo[j + 1][i + 1], vo[j + 1][i]], [vi[j][i], vi[j][i + 1], vi[j + 1][i + 1], vi[j + 1][i]])
        for i in range(nu - 1):
            bm.faces.new((vi[0][i], vi[0][i + 1], vo[0][i + 1], vo[0][i])); bm.faces.new((vo[-1][i], vo[-1][i + 1], vi[-1][i + 1], vi[-1][i]))
        for j in range(nv - 1):
            bm.faces.new((vo[j][0], vo[j + 1][0], vi[j + 1][0], vi[j][0])); bm.faces.new((vi[j][-1], vi[j + 1][-1], vo[j + 1][-1], vo[j][-1]))
        return self._done(bm, mat, (0, 0, 0), (0, 0, 0), 0, 50)

    def mark(self, name, dy=0., dx=0.):
        """remember where a patch belongs (used when painting)"""
        M = self.frame
        p = M @ Vector((dx, dy, 0)); n = M.to_3x3() @ Vector((0, 0, 1))
        self.marks[name] = (np.array(p), np.array(n))
        return self

    def boonie(self, mat='cordura', tag='hat', brim=.060, band='webbing#3a3a2c'):
        """a bush hat: soft crown, a band with loops, eyelets and a brim that has seen rain; it sits a little lower behind"""
        e = self.J['LEye']; self.wear(tag, bone='Bip01 Head')
        n, cz = 36, e.z - .086
        a = np.radians(np.linspace(-180, 180, n + 1)); c, s = np.cos(a), np.sin(a)
        top = max(v.y for v in map(Vector, self.V[np.unique(self.pick(('head',)))])) + .010
        low = e.y + .036 + .014 * c

        def far(y, q):
            """how far the head reaches at a height"""
            o, k = Vector((0, y, cz)), Vector((math.sin(q), 0, math.cos(q)))
            h = self.cast(o + k * .4, -k, 'head', far=.4)
            return (h[0] - o).dot(k) if h else 0.
        base = np.array([max(far(y + v, q) for v in (.004, .016, .028, .042)) for y, q in zip(low, a)])
        for _ in range(3): base[:-1] = np.maximum(base[:-1], (np.roll(base[:-1], 1) + np.roll(base[:-1], -1) + 2 * base[:-1]) / 4)
        base[-1] = base[0]

        def crown(t, k, out=0.):
            y = low + (top - low) * t + .0025 * np.sin(3 * a + 1) * t * (1 - t) * 4
            r = np.maximum((base + .004) * k, [far(v, q) + .004 for v, q in zip(y, a)]) + out
            return np.stack([s * r, y, cz + c * r], -1)
        self.sheet(np.stack([crown(t, k) for t, k in ((0, 1), (.2, .997), (.42, .985), (.64, .962), (.81, .91), (.92, .80), (.98, .60), (1, .32), (1.003, .03))]), .0028, mat, close=True)
        r0 = base + .005
        self.sheet(np.stack([np.stack([s * (r0 + brim * k), low + .002 - .017 * k * np.abs(c) + .010 * k * np.abs(s) ** 3 + .004 * np.sin(3 * a + 1) * k, cz + c * (r0 + brim * k)], -1)
                             for k in (0, .3, .65, 1)]), .0028, mat, close=True, out=(0, 0, 0))
        w = np.stack([crown(t, 1, .0042) for t in (.07, .20, .33)]); self.sheet(w, .0024, band, close=True)
        for i in range(0, n, 3):  # the loops are sewn down between
            k = Vector((s[i], 0, c[i])); self.on(Vector(w[1, i]) + k * .0006, k); self.box((.0032, .021, .0018), (0, 0, 0), band, bevel=0); self.off()
        for q in (74, 104, -74, -104):
            i = int(round((q + 180) / 360 * n)); k = Vector((s[i], 0, c[i])); self.on(Vector(crown(.60, .967)[i]) + k * .0004, k)
            self.cyl(.0042, .0016, (0, 0, 0), 'gunmetal', 'z', 8); self.off()
        return self

    # ------------------------------------------------------------ onto the body
    def _tuck(self, mesh, tree, centre):
        """the trunk and what is on it stay below a cape, pouches further than cloth because they do not bend with it"""
        me, T = mesh.data, GAME.T
        trunk = np.zeros(len(self.V), np.float32)
        for i, b in enumerate(self.bones):
            if REG[region(b)] in TORSO + ('neck',): trunk += self.W[:, i]
        V = self.V.copy(); air = np.full(len(V), .002); air[self.pick(('=equipment',))] = .011
        for i in np.flatnonzero(trunk > .5):
            p = Vector(V[i]); c = centre(p); d = p - c; r = d.length
            if r < .02: continue
            h = tree.ray_cast(c, d / r, r + float(air[i]))
            if h[0] is not None: V[i] = c + d / r * max(.02, h[3] - float(air[i]))
        me.vertices.foreach_set('co', (V @ np.linalg.inv(T)).astype(np.float32).ravel()); me.update()

    def _weights(self, me):
        n = len(me.vertices)
        co = np.empty(n * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        unit = np.empty(n, np.int32); me.attributes['unit'].data.foreach_get('value', unit)
        W = np.zeros((n, len(self.bones)), np.float32)
        for u in np.unique(unit):
            r, sel = self.rules[u], np.flatnonzero(unit == u)
            if r['bone']:
                W[sel, self.bones.index(r['bone'])] = 1; continue
            allowed = np.array([b in r['near'] for b in self.bones])
            free = np.zeros(n, np.float32)  # how much of it hangs beside the arm instead of lying on it
            if '_free' in me.attributes: me.attributes['_free'].data.foreach_get('value', free)

            def of(p, off=False):
                on = [q for q in r['on'] or () if not (off and q == 'upperarm')]
                ok = allowed & ~(off & np.array(['UpperArm' in b for b in self.bones])); tree, T = self.tree(*on), self.pick(on)
                loc, _, i, _ = tree.find_nearest(Vector(p))
                a, b, c = (self.V[k] for k in T[i])
                d = np.array([1 / (np.linalg.norm(np.array(loc) - q) + 1e-4) for q in (a, b, c)]); d /= d.sum()
                w = (self.W[T[i]] * d[:, None]).sum(0) * ok
                if w.sum() < 1e-4:
                    # the nearest allowed bone
                    q = min((k for k in np.flatnonzero(ok)), key=lambda k: (self.J[self.bones[k].replace('Bip01 ', '')] - Vector(p)).length)
                    w = np.zeros_like(w); w[q] = 1
                return w / w.sum()
            if r['stiff']:
                W[sel] = of(co[sel].mean(0))
            else:
                for i in sel:
                    W[i] = of(co[i]) if free[i] < 1 else 0
                    if free[i] > 0: W[i] = W[i] * (1 - free[i]) + of(co[i], True) * free[i]
                # both sides of a cloth move as one, or the lining shows through where somebody bends
                near = KDTree(len(sel))
                for k, i in enumerate(sel): near.insert(co[i], k)
                near.balance()
                W[sel] = [W[sel[[k for _, k, _ in near.find_range(co[i], .0045)]]].mean(0) for i in sel]
        return W

    def finish(self, mesh, arm, rect, atlas, col, nor, rgh, base):
        """bake the gear into its rectangle, hang it on the bones, join it to the person → names of its pieces"""
        x, y, w, h = rect
        rules = self.rules
        if self.moved: mesh.data.vertices.foreach_set('co', (self.V @ np.linalg.inv(GAME.T)).astype(np.float32).ravel()); mesh.data.update()
        for tree, centre in self.covers: self._tuck(mesh, tree, centre)
        o = self.join('gear', (w, h), (self.tree(),))
        k = 2 if os.environ.get('DRAFT') else 1  # a quick look while working on a piece
        c, n = self.bake(o, w // k, h // k, gather=.4)
        if k > 1:
            c, n = c.resize((w, h)), n.resize((w, h))
        col.paste(c, (x, y))
        n = np.asarray(n)
        nor.paste(Image.fromarray(n[..., [0, 1, 1]], 'RGB'), (x, y)); rgh.paste(Image.fromarray(n[..., 2], 'L'), (x, y))
        me = o.data
        for l in [q for q in me.uv_layers if q.name != 'bake']:
            me.uv_layers.remove(l)
        me.uv_layers[0].name = 'UVMap'
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        uv[:, 0] = (x + uv[:, 0] * w) / atlas[0]; uv[:, 1] = 1 - (y + (1 - uv[:, 1]) * h) / atlas[1]
        me.uv_layers[0].data.foreach_set('uv', uv.ravel())
        W = self._weights(me)
        for k, b in enumerate(self.bones):
            s = np.flatnonzero(W[:, k] > .002)
            if len(s):
                g = o.vertex_groups.new(name=b)
                for i in s: g.add([int(i)], float(W[i, k]), 'REPLACE')
        me.attributes.remove(me.attributes['unit'])
        p = me.attributes['piece']; v = np.empty(len(me.polygons), np.int32); p.data.foreach_get('value', v); p.data.foreach_set('value', v + base)
        T = Matrix([list(map(float, r)) for r in GAME]).to_4x4()
        me.transform(T.inverted())
        me.materials.clear()
        for q in bpy.data.objects: q.select_set(False)
        o.select_set(True); mesh.select_set(True)
        bpy.context.view_layer.objects.active = mesh
        bpy.ops.object.join()
        return [f'gear.{t}' for t in self.tags]
