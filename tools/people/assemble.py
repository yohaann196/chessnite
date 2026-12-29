"""Builds the raw model and texture atlas of each look:  python assemble.py <rocketbox-repo> <out-dir> <look...>

Run it with Blender's Python (the `bpy` package). pack.mjs turns the result into what the game loads.

A look takes pieces of one or more scanned people (all men share one skeleton, all women another), adds gear from
gear.py, and is then painted as a whole. See looks.py.
"""
import os, sys, time
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rocketbox as rb
from gear import Gear
from looks import LOOKS
from paint import REG, Canvas, Maps, _box, region

ATLAS = (1792, 1536)
GAME = np.array(((1, 0, 0), (0, 0, 1), (0, -1, 0)), np.float32)  # Blender's axes to the game's
WANT = {'body': 1024, 'head': 768, 'helmet': 480, 'mask': 420, 'equipment': 440, 'opacity': 288, 'hat': 300, 'flashlight': 96, 'pistol': 200}


# where the eye lies in the picture of a head: left, top, right, bottom
EYE = {'Male_Adult_17': (.115, .64, .265, .79), 'Police_Female_01': (.43, 0, .57, .11), 'Police_Male_02': (.43, 0, .57, .11)}


def rough(spec):
    s = np.asarray(spec.convert('L'), np.float32) / 255
    return np.clip(0.96 - 0.92 * np.sqrt(np.clip(s, 0, 1)), .16, .95)


class Faces:
    """what a look can choose faces by"""
    def __init__(self, mesh):
        me = mesh.data
        n = len(me.polygons)
        co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ GAME.T
        tot = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', tot)
        lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
        own = np.repeat(np.arange(n), tot)
        self.c = np.stack([np.bincount(own, co[lv, k], n) for k in range(3)], 1) / tot[:, None]
        self.far = np.full(n, -9., np.float32); np.maximum.at(self.far, own, co[lv, 2])  # how far a face reaches to the front
        nrm = np.empty(n * 3, np.float32); me.polygons.foreach_get('normal', nrm)
        self.n = nrm.reshape(-1, 3) @ GAME.T
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        self.uv = np.stack([np.bincount(own, uv[:, k], n) for k in range(2)], 1) / tot[:, None]
        g = [region(x.name) for x in mesh.vertex_groups]
        w = np.zeros((len(me.vertices), len(REG)), np.float32)
        for v in me.vertices:
            for q in v.groups:
                w[v.index, g[q.group]] += q.weight
        fw = np.zeros((n, len(REG)), np.float32)
        np.add.at(fw, own, w[lv])
        self.reg = np.array(REG)[fw.argmax(1)]
        # connected pieces of the surface (seams are welded, so uv islands do not count)
        key = np.unique(np.round(co, 4), axis=0, return_inverse=True)[1].reshape(-1)
        p = np.arange(key.max() + 1)

        def root(i):
            while p[i] != i:
                p[i] = p[p[i]]
                i = p[i]
            return i
        for e in me.edges:
            a, b = root(key[e.vertices[0]]), root(key[e.vertices[1]])
            if a != b:
                p[a] = b
        first = lv[np.cumsum(tot) - tot]
        self.part = np.unique([root(k) for k in key[first]], return_inverse=True)[1].reshape(-1)
        self.size = np.bincount(self.part)[self.part]

    def of_part(self, mask):
        """all faces of the connected pieces that `mask` touches"""
        return np.isin(self.part, np.unique(self.part[mask]))


class Person:
    def __init__(self, root):
        self.root, self.arm, self.mesh = root, None, None
        self.names, self.src = [], []

    def take(self, avatar, kinds=None, keep=None, name=None, move=None, size=None):
        """faces of a scan. kinds: which of its materials; keep(Faces) → mask; name: what to call them when painting;
        move: 4x4 in the game's axes; size: {kind: dots on the longer side}"""
        import bmesh
        from mathutils import Matrix
        arm, mesh, folder = rb.load(self.root, avatar)
        me = mesh.data
        mats = [rb.kind(m.name) for m in me.materials]
        mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
        ok = np.isin(mi, [i for i, (k, _) in enumerate(mats) if kinds is None or k in kinds])
        if keep:
            ok &= keep(Faces(mesh), np.array([k for k, _ in mats])[mi])
        ids = np.zeros(len(mi), np.int32)
        base = len(self.names)
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
        for i, (k, b) in enumerate(mats):
            s = (mi == i) & ok
            if not s.any():
                continue
            ids[s] = len(self.names)
            l = np.repeat(s, tot)
            u = uv[l]
            box = [*np.clip(u.min(0) - .006, 0, 1), *np.clip(u.max(0) + .006, 0, 1)]
            if box[2] - box[0] > .93: box[0], box[2] = 0, 1
            if box[3] - box[1] > .93: box[1], box[3] = 0, 1
            self.names.append(f'{name}.{k}' if name else k)
            self.src.append(dict(kind=k, avatar=avatar, base=b, folder=folder, box=box, want=(size or {}).get(k, WANT.get(k, 256))))
        a = me.attributes.new('piece', 'INT', 'FACE'); a.data.foreach_set('value', ids)
        if not ok.all():
            bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[f for f, o in zip(bm.faces, ok) if not o], context='FACES')
            bm.to_mesh(me); bm.free()
        if move is not None:
            T = Matrix([list(map(float, r)) for r in GAME]).to_4x4()
            me.transform(T.inverted() @ move @ T)
        me.uv_layers[0].name = 'UVMap'
        for extra in list(me.uv_layers)[1:]:
            me.uv_layers.remove(extra)
        me.materials.clear()
        if self.arm is None:
            self.arm, self.mesh = arm, mesh
        else:
            for m in list(mesh.modifiers):
                mesh.modifiers.remove(m)
            rb.select(mesh, self.mesh)
            bpy.ops.object.join()
            bpy.data.objects.remove(arm, do_unlink=True)
        return base

    # ------------------------------------------------------------ one atlas
    def layout(self, extra=()):
        """a place for every picture; extra: [(name, w, h)] of own gear, which takes whatever shape gives it most room"""
        k = 1.
        while True:
            items, best = [], (0, None)
            for i, s in enumerate(self.src):
                bw, bh = (s['box'][2] - s['box'][0]) * s.get('aspect', 1), s['box'][3] - s['box'][1]
                f = s['want'] / max(bw, bh) * (1 if s['kind'] == 'body' and s['want'] == 1024 else k)
                items.append((i, max(16, int(bw * f) // 4 * 4), max(16, int(bh * f) // 4 * 4)))
            if not extra:
                best = (1, self._fit(items))
            for _, w, h in extra:
                for shape in (w / h, 3.5, 3., 2.5, 2., 1.7, 1.4, 1.2, 1., .85, .7, .6, .5):
                    for more in (3., 2.75, 2.5, 2.25, 2., 1.8, 1.6, 1.45, 1.3, 1.15, 1.):
                        a = w * h * k * k * more; gw, gh = int((a * shape) ** .5) // 4 * 4, int((a / shape) ** .5) // 4 * 4
                        if gw * gh <= best[0]: break
                        r = self._fit(items + [(len(self.src), gw, gh)])
                        if r: best = (gw * gh, r); break
            if best[1]:
                return best[1]
            k *= .955

    @staticmethod
    def _fit(items):
        W, H = ATLAS
        free, out = [(0, 0, W, H)], {}
        for i, w, h in sorted(items, key=lambda t: (-max(t[1], t[2]), -t[1] * t[2])):
            best = None
            for x, y, fw, fh in free:
                if w <= fw and h <= fh:
                    s = (min(fw - w, fh - h), y, x)
                    if best is None or s < best[0]:
                        best = (s, x, y)
            if best is None:
                return None
            _, x, y = best
            out[i] = (x, y, w, h)
            nf = []
            for fx, fy, fw, fh in free:
                if x >= fx + fw or x + w <= fx or y >= fy + fh or y + h <= fy:
                    nf.append((fx, fy, fw, fh)); continue
                if x > fx: nf.append((fx, fy, x - fx, fh))
                if x + w < fx + fw: nf.append((x + w, fy, fx + fw - x - w, fh))
                if y > fy: nf.append((fx, fy, fw, y - fy))
                if y + h < fy + fh: nf.append((fx, y + h, fw, fy + fh - y - h))
            free = [a for a in nf if not any(a != b and a[0] >= b[0] and a[1] >= b[1] and a[0] + a[2] <= b[0] + b[2] and a[1] + a[3] <= b[1] + b[3] for b in nf)]
            free = list(dict.fromkeys(free))
        return out

    def pictures(self, where):
        W, H = ATLAS
        col = Image.new('RGBA', ATLAS, (0, 0, 0, 178)); nor = Image.new('RGB', ATLAS, (128, 128, 255)); rgh = Image.new('L', ATLAS, 215)
        for i, s in enumerate(self.src):
            r = where[i]
            f = lambda what: rb.find(s['folder'], s['base'], what)
            c = Image.open(f('color')).convert('RGBA')
            if s['kind'] != 'opacity':
                c.putalpha(255)
            x0, y0, x1, y1 = s['box']
            crop = lambda im: im.crop((int(x0 * im.width), int((1 - y1) * im.height), int(x1 * im.width), int((1 - y0) * im.height)))
            spec = f('specular')
            ro = Image.fromarray((rough(Image.open(spec)) * 255).astype(np.uint8), 'L') if spec else Image.new('L', c.size, 204)
            c = crop(c)
            if s['kind'] == 'opacity':  # hair colour runs on under the clear parts, or edges turn black
                v = np.asarray(c, np.float32); a = v[..., 3:] / 255; hair = v[..., :3].copy(); have = a.copy()
                s['hair'] = (a < .2).mean() > .2
                for rad in (3, 9, 27, 81):
                    b = np.maximum(_box(have, rad), 1e-4); g = _box(hair * have, rad) / b
                    hair = np.where(have > .5, hair, np.where(b > .01, g, hair)); have = np.maximum(have, (b > .01) * .6)
                c = Image.fromarray(np.concatenate([hair, v[..., 3:]], -1).astype(np.uint8), 'RGBA')
            al = c.getchannel('A').point(lambda v: int(v * .7)).resize(r[2:], Image.LANCZOS)
            c = c.convert('RGB').resize(r[2:], Image.LANCZOS)
            c.putalpha(al)
            col.paste(c, r[:2])
            n = f('normal')
            if n:
                nor.paste(crop(Image.open(n).convert('RGB')).resize(r[2:], Image.LANCZOS), r[:2])
            rgh.paste(crop(ro).resize(r[2:], Image.LANCZOS), r[:2])
        # move the uvs into the atlas
        me = self.mesh.data
        uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        ids = self._ids(me)
        for i, s in enumerate(self.src):
            x0, y0, x1, y1 = s['box']
            x, y, w, h = where[i]
            q = ids == i
            uv[q, 0] = (x + (uv[q, 0] - x0) / (x1 - x0) * w) / W
            uv[q, 1] = 1 - (y + (y1 - uv[q, 1]) / (y1 - y0) * h) / H
        me.uv_layers[0].data.foreach_set('uv', uv.ravel())
        return col, nor, rgh

    @staticmethod
    def _ids(me):
        p = np.empty(len(me.polygons), np.int32); me.attributes['piece'].data.foreach_get('value', p)
        tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
        return np.repeat(p, tot)


def inside(p):
    """the head stays inside a hood that is worn over it, tied hair and all"""
    if 'hood.body' not in p.names:
        return
    me = p.mesh.data
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    piece = np.empty(len(me.polygons), np.int32); me.attributes['piece'].data.foreach_get('value', piece)
    over = p.names.index('hood.body')
    tree = BVHTree.FromPolygons([Vector(v) for v in co], [tuple(f.vertices) for f in me.polygons if piece[f.index] == over])
    eye = p.arm.data.bones['Bip01 LEye'].head_local
    c = Vector((0, eye.y + .085, eye.z + .01))
    faces = [tuple(f.vertices) for f in me.polygons if p.names[piece[f.index]] in ('head', 'opacity')]

    def excess(q, room):
        """how much too far out a point is"""
        d = Vector(q) - c; r = d.length
        h = tree.ray_cast(c, d / r, r + room)
        return 0. if h[0] is None else r - max(.03, h[3] - room)
    for i in {v for f in faces for v in f}:
        e = excess(co[i], .008)
        if e > 0: d = Vector(co[i]) - c; co[i] = c + d * (1 - e / d.length)
    for _ in range(4):  # a face between two points can still cut a fold
        for f in faces:
            q = co[list(f)]; e = max(excess(m, .005) for m in (q.mean(0), *((q + np.roll(q, 1, 0)) / 2)))
            if e > 0:
                for i in f: d = Vector(co[i]) - c; co[i] = c + d * (1 - e / d.length)
    me.vertices.foreach_set('co', co.ravel()); me.update()


def over(p, air=.004):
    """the straps of a mask lie on top of a cap, not half inside it"""
    if not {'mask', 'head'} <= set(p.names):
        return
    me = p.mesh.data
    piece = np.empty(len(me.polygons), np.int32); me.attributes['piece'].data.foreach_get('value', piece)
    head = [tuple(f.vertices) for f in me.polygons if piece[f.index] == p.names.index('head')]
    tree = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], head)
    top = p.arm.data.bones['Bip01 LEye'].head_local.z + .035
    faces = [tuple(f.vertices) for f in me.polygons if piece[f.index] == p.names.index('mask') and min(me.vertices[v].co.z for v in f.vertices) > top]
    for _ in range(5):
        lift = {}
        for f in faces:
            q = [me.vertices[v].co for v in f]
            for m in (*q, sum(q, Vector()) / len(q), *((a + b) / 2 for a, b in zip(q, q[1:] + q[:1]))):
                at, n, _, _ = tree.find_nearest(m, .03)
                deep = air - (m - at).dot(n) if at else 0
                for v in f:
                    if deep > lift.get(v, (0,))[0]: lift[v] = deep, n
        for v, (deep, n) in lift.items(): me.vertices[v].co += n * deep
    me.update()


def comb(p):
    """strips of hair face outwards and are lit like the hair they lie on"""
    hair = [i for i, s in enumerate(p.src) if s.get('hair')]
    if not hair:
        return
    me = p.mesh.data
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    piece = np.empty(len(me.polygons), np.int32); me.attributes['piece'].data.foreach_get('value', piece)
    vn = np.empty(len(me.vertices) * 3, np.float32); me.vertex_normals.foreach_get('vector', vn); vn = vn.reshape(-1, 3)
    head = p.names.index('head')
    faces = [f for f in me.polygons if piece[f.index] == head]
    tree = BVHTree.FromPolygons([Vector(v) for v in co], [tuple(f.vertices) for f in faces])

    def out(q):
        at, n, k, _ = tree.find_nearest(Vector(q))
        w = np.array([1 / ((Vector(co[v]) - at).length + 1e-3) for v in faces[k].vertices])
        m = Vector((vn[list(faces[k].vertices)] * w[:, None]).sum(0)); return m.normalized() if m.length > 1e-6 else n
    turn = [f.index for f in me.polygons if piece[f.index] in hair and f.normal.dot(out(f.center)) < 0]
    if turn:
        import bmesh
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.reverse_faces(bm, faces=[bm.faces[i] for i in turn]); bm.to_mesh(me); bm.free()
    cn = np.empty(len(me.loops) * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
    tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
    known = {}
    for l in np.flatnonzero(np.isin(np.repeat(piece, tot), hair)):
        v = lv[l]
        if v not in known: known[v] = out(co[v])
        cn[l] = known[v]
    me.normals_split_custom_set(cn.tolist())


def contact(person, w, h, samples=20, reach=.35):
    """how much sky every dot sees (shadows under straps, pouches, in folds); loose hair keeps nothing from it"""
    whole = person.mesh
    mesh = whole.copy(); mesh.data = whole.data.copy(); bpy.context.scene.collection.objects.link(mesh); whole.hide_render = True
    hair = [i for i, s in enumerate(person.src) if s.get('hair')]
    if hair:
        import bmesh
        bm = bmesh.new(); bm.from_mesh(mesh.data); of = bm.faces.layers.int['piece']
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[of] in hair], context='FACES'); bm.to_mesh(mesh.data); bm.free()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = reach
    sc.render.bake.margin = 6; sc.render.bake.use_clear = True
    m = bpy.data.materials.new('ao'); m.use_nodes = True
    n = m.node_tree.nodes.new('ShaderNodeTexImage')
    img = bpy.data.images.new('ao', w, h, alpha=False, float_buffer=True); n.image = img; m.node_tree.nodes.active = n
    me = mesh.data
    me.materials.clear(); me.materials.append(m)
    me.polygons.foreach_set('material_index', np.zeros(len(me.polygons), np.int32))
    for o in bpy.data.objects: o.select_set(o == mesh)
    bpy.context.view_layer.objects.active = mesh
    me.uv_layers.active = me.uv_layers[0]; me.uv_layers[0].active_render = True
    bpy.ops.object.bake(type='AO')
    px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px)
    bpy.data.objects.remove(mesh, do_unlink=True); whole.hide_render = False
    return px.reshape(h, w, 4)[::-1, :, 0].copy()


# what real forces and services left on the scans: flags, crests, names, words. Centre, width and height in the photograph of the body,
# turned by degrees. They are blanked before anything is painted; `sleeve` and `tape` are where the game's own go.
_R, _L, _TAPE, _RANK = (.1687, .577, .056, .090, 13), (.8333, .5745, .048, .088, -8), (.4274, .5561, .050, .012, -2), (.504, .6032, .031, .031)
WORN = {
    'Military_Male_01': dict(blank=(_R, _L), sleeve=(.8352, .5904, -8)), 'Military_Male_04': dict(blank=(_R, _L), sleeve=(.8352, .5904, -8)),
    'Military_Female_01': dict(blank=(_R, _L), sleeve=(.8352, .5904, -8)), 'Military_Female_02': dict(blank=(_R, _L), sleeve=(.8352, .5904, -8)),
    'Military_Male_02': dict(blank=(_R, (.8292, .5745, .048, .088, -7), (.422, .5561, .040, .012, -1), _RANK), sleeve=(.8308, .5955, -7)),
    'Military_Male_03': dict(blank=((.175, .5522, .056, .090, 20), (.8231, .5471, .048, .088, -21)), sleeve=(.8301, .5669, -21)),
    'Military_Male_05': dict(blank=((.168, .5592, .056, .090, 11), (.8314, .5554, .054, .092, -9), _TAPE, _RANK), sleeve=(.8359, .5764, -9), tape=_TAPE),
    'Military_Male_06': dict(blank=((.1706, .5802, .056, .090, 9), (.8314, .5764, .048, .088, -8), _TAPE, _RANK), sleeve=(.834, .5986, -8), tape=_TAPE),
    'Police_Male_02': dict(blank=((.498, .284, .130, .060), (.439, .445, .090, .042))),
    'Police_Male_04': dict(blank=((.420, .517, .075, .034, -8), (.580, .583, .046, .056), (.351, .548, .040, .046), (.642, .548, .040, .046), (.144, .467, .042, .024), (.859, .463, .042, .024))),
    'Police_Male_07': dict(blank=((.501, .290, .120, .052), (.541, .580, .066, .032), (.196, .034, .036, .046))),
    'Police_Female_01': dict(blank=((.477, .445, .086, .036), (.150, .535, .066, .032), (.857, .534, .066, .032), (.541, .903, .066, .150, 8))),
    'Medical_Female_03': dict(blank=((.496, .309, .210, .060, -2), (.572, .514, .050, .058), (.854, .541, .048, .058))),
    'Security_Female_01': dict(blank=((.499, .251, .146, .046, 1), (.407, .482, .062, .034, 10))),
    'Fire_Male_07': dict(blank=((.156, .610, .058, .072), (.852, .6085, .062, .075))),
}


def build(root, look):
    t0 = time.time()
    p = Person(root)
    for piece in look['take']:
        piece = dict(piece)
        p.take(piece.pop('from'), **piece)
    inside(p); over(p)
    gear, extra = None, []
    if look.get('gear'):
        gear = Gear(p.mesh, p.arm, p.names)
        look['gear'](gear)
        w, h = look.get('gear_size', (1024, 512))
        extra = [('gear', w, h)]
    # sources that are wider than high
    for s in p.src:
        im = Image.open(rb.find(s['folder'], s['base'], 'color')); s['aspect'] = im.width / im.height
    where = p.layout(extra)
    col, nor, rgh = p.pictures(where)
    t1 = time.time()
    if gear:
        r = where[len(p.src)]
        names = gear.finish(p.mesh, p.arm, r, ATLAS, col, nor, rgh, len(p.names))
        p.names += names
    t2 = time.time()
    me = p.mesh.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    comb(p)
    ao = contact(p, ATLAS[0] // 2, ATLAS[1] // 2)
    ao = np.array(Image.fromarray((np.clip(ao, 0, 1) * 255).astype(np.uint8), 'L').resize(ATLAS, Image.BICUBIC), np.float32) / 255
    for i, s in enumerate(p.src):
        if s.get('hair'):
            x, y, w, h = where[i]; ao[y:y + h, x:x + w] = .8
    t3 = time.time()
    c = Canvas(col, nor, rgh, Maps(p.mesh, *ATLAS, GAME), p.names)
    c.joints = {b.name.replace('Bip01 ', ''): GAME @ np.array(b.head_local) for b in p.arm.data.bones}
    c.marks = gear.marks if gear else {}
    c.rects = {n: (where[i], p.src[i]['box']) for i, n in enumerate(p.names[:len(p.src)])}
    for n, s in zip(p.names, p.src):  # wet eyes
        if s['kind'] == 'head':
            near = np.minimum(*(np.linalg.norm(c.m.pos - c.joints[e], axis=-1) for e in ('LEye', 'REye'))) < .035
            c.rough[c.tex(n, EYE.get(s['avatar'], (.19, .84, .36, 1))) & near] = .16
        elif s['kind'] == 'body' and s['avatar'] in WORN:
            worn = WORN[s['avatar']]
            for q in worn['blank']:
                a = c.panel(n, *q)
                if a.any(): c.erase(a, 1, 5); c.iron(a, 1, 5)
            for k in ('sleeve', 'tape'):
                if k in worn and k not in c.marks and (at := c.place(n, worn[k][0], worn[k][1], worn[k][-1])): c.marks[k] = at
    if look.get('paint'):
        look['paint'](c)
    if 'gaiter' in c.marks:  # the face below a mask of cloth takes its colour, so nothing can shine through
        top, tint, under = c.marks.pop('gaiter')
        s = c.on('head', 'neck', piece='head', y=(1.30, top), z=(-.02, 1)) | c.on('head', 'neck', piece='head', y=(1.30, top - .020))
        s &= np.abs(np.degrees(np.arctan2(c.m.pos[..., 0], c.m.pos[..., 2] - c.joints['LEye'][2] + .075))) < under  # hair that hangs over it stays hair
        c.cloth(s, tint, folds=.4)
    atlas = c.pictures(ao, look.get('gather', .6))
    # which part a vertex belongs to and how much it swings
    part = me.attributes.new('_part', 'FLOAT', 'POINT')
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv)
    ids = p._ids(me)
    pv = np.zeros(len(me.vertices), np.float32)
    code = np.array([3 if n.endswith('opacity') else 2 if n.endswith('head') else 1 if n.endswith('body') else 4 for n in p.names], np.float32)
    pv[lv] = code[ids]
    part.data.foreach_set('value', pv)
    if '_sway' not in me.attributes:
        me.attributes.new('_sway', 'FLOAT', 'POINT')
    me.materials.append(bpy.data.materials.new('person'))
    p.mesh.name = 'body'
    print('TIME', *(f'{v:.1f}' for v in (t1 - t0, t2 - t1, t3 - t2, time.time() - t3)))
    return p, atlas


def finish(out, name, arm, mesh, atlas):
    os.makedirs(out, exist_ok=True)
    col, nor, rgh = atlas
    col.save(f'{out}/{name}_c.png', compress_level=1)
    # normal x, normal y, roughness in one picture
    n = np.asarray(nor).copy()
    n[..., 2] = np.asarray(rgh)
    Image.fromarray(n, 'RGB').save(f'{out}/{name}_n.png', compress_level=1)
    rb.select(mesh, arm)
    mesh.parent = arm
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', use_selection=True, export_animations=False, export_skins=True,
                              export_all_influences=False, export_influence_nb=4, export_attributes=True, export_materials='PLACEHOLDER', export_yup=True, export_tangents=False)


if __name__ == '__main__':
    root, out, *names = sys.argv[1:]
    for name in names or LOOKS:
        rb.reset()
        # raw:Fire_Male_07 shows a scan as it is
        look = dict(take=[{'from': name[4:]}]) if name.startswith('raw:') else LOOKS[name]
        name = name.replace(':', '_')
        p, atlas = build(root, look)
        finish(out, name, p.arm, p.mesh, atlas)
        me = p.mesh.data
        print('LOOK', name, len(me.vertices), 'verts', sum(len(q.vertices) - 2 for q in me.polygons), 'tris', *p.names)
