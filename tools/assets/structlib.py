"""Prefab builder used by build_structures.py. Positions are given y-up (x right, y up, z front), like the game."""
import json, math, os
from common import *

LAYERS = json.load(open(os.path.join(ROOT, 'src', 'data', 'layers.json')))
KIT = os.path.join(RAW, 'village', 'x', 'glTF'); PROPS = os.path.join(RAW, 'props', 'x', 'Exports', 'glTF')
WOOD_L, WOOD_D, SLAB = (.71, .99), (.40, .68), (.43, .66)      # strips inside the trim sheets
MAT = {'Plaster': 'plaster', 'Brick': 'brick', 'RedBrick': 'redbrick', 'UnevenBrick': 'unevenbrick', 'RockTrim': 'rocktrim', 'RoundTiles': 'rooftiles', 'WoodTrim_Wear': 'woodtrim', 'WoodTrim': 'woodtrim',
       'MetalOrnaments': ('flat', (.16, .15, .17), 0), 'WindowGlass': ('flat', (1, .78, .42), .55), 'Vine': ('flat', (.20, .36, .12), 0),
       'Trim_Furniture': 'propfurniture', 'Trim_Metal_Vertex': 'propmetal', 'Trim_Metal': 'propmetal', 'Trim_Cloth': 'propcloth', 'Trim_Props_Vertex': 'propmisc', 'Trim_Props': 'propmisc', 'Banner': 'propcloth', 'Page_Empty': ('flat', (.9, .85, .7), 0)}
_cache = {}


def yup(x, y, z, ry=0.0, s=1.0):
    sc = s if isinstance(s, (tuple, list)) else (s, s, s)
    return Matrix.Translation((x, -z, y)) @ Matrix.Rotation(ry, 4, 'Z') @ Matrix.Diagonal((sc[0], sc[2], sc[1], 1))


def paint(o, layer, tint=(1, 1, 1), glow=0.0):
    me = o.data; n = len(me.vertices)
    d = me.attributes.get('_DATA') or me.attributes.new('_DATA', 'FLOAT_VECTOR', 'POINT'); t = me.attributes.get('_TINT') or me.attributes.new('_TINT', 'FLOAT_VECTOR', 'POINT')
    d.data.foreach_set('vector', [float(LAYERS.index(layer)), float(glow), 0.0] * n); t.data.foreach_set('vector', list(map(float, tint)) * n); me.materials.clear()
    return o


def load_piece(name, src):
    """Import a kit piece once and turn its materials into per-vertex layers."""
    if name in _cache: return _cache[name]
    objs = [o for o in import_glb(os.path.join(src, name + '.gltf'))]; meshes = [o for o in objs if o.type == 'MESH']
    for o in meshes:
        m = o.matrix_world.copy(); o.parent = None; o.matrix_world = m; apply_transform(o)
    for o in objs:
        if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
    o = join(name, meshes) if len(meshes) > 1 else meshes[0]; me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].material_index != e.link_faces[1].material_index]); bm.to_mesh(me); bm.free()
    names = [m.name.split('.')[0].replace('MI_', '') for m in me.materials]; idx = [p.material_index for p in me.polygons]
    cols = [a for a in me.color_attributes if a.domain in ('POINT', 'CORNER')]; vc = None
    if cols and any('Vertex' in n for n in names):
        ca = cols[0]; vc = [(1, 1, 1)] * len(me.vertices)
        for l in me.loops: vc[l.vertex_index] = tuple(ca.data[l.index if ca.domain == 'CORNER' else l.vertex_index].color[:3]); vc[l.vertex_index] = tuple(max(0, k) ** (1 / 2.2) for k in vc[l.vertex_index])
    paint(o, 'flat'); d, t = me.attributes['_DATA'], me.attributes['_TINT']
    for p, mi in zip(me.polygons, idx):
        k = MAT.get(names[mi] if names else '', 'flat'); lay, tint, glow = k if isinstance(k, tuple) else (k, (1, 1, 1), 0)
        for v in p.vertices:
            d.data[v].vector = (LAYERS.index(lay), glow, 0); t.data[v].vector = vc[v] if vc and 'Vertex' in names[mi] else tint
    while len(me.uv_layers) > 1: me.uv_layers.remove(me.uv_layers[-1])
    if me.uv_layers: me.uv_layers[0].name = 'UVMap'
    else: me.uv_layers.new(name='UVMap')
    for a in list(me.color_attributes): 
        if a.name not in ('_DATA', '_TINT'): me.color_attributes.remove(a)
    bpy.context.scene.collection.objects.unlink(o) if o.name in bpy.context.scene.collection.objects else None
    _cache[name] = o
    return o


class Prefab:
    def __init__(self, name): self.name, self.parts, self.cv, self.cf = name, [], [], []

    # ---- visuals
    def add(self, o): self.parts.append(o); return o

    def kit(self, piece, x=0, y=0, z=0, ry=0.0, s=1.0, tint=None, src=KIT, glow=None, roof=None):
        base = load_piece(piece, src); o = base.copy(); o.data = base.data.copy(); bpy.context.scene.collection.objects.link(o); transform(o, yup(x, y, z, math.radians(ry), s))
        if tint:
            for a in o.data.attributes['_TINT'].data: a.vector = [a.vector[i] * tint[i] for i in range(3)]
        if roof:        # recolour only the tiles
            d, t = o.data.attributes['_DATA'].data, o.data.attributes['_TINT'].data; a, b = LAYERS.index('rooftiles'), LAYERS.index('slate')
            for i in range(len(d)):
                if int(d[i].vector[0]) == a: d[i].vector = (b, 0, 0); t[i].vector = roof
        return self.add(o)

    def prop(self, piece, *a, **k): return self.kit(piece, *a, src=PROPS, **k)

    def box(self, size, at, layer, tint=(1, 1, 1), ry=0.0, uv=.5, strip=None, bevel=0.0, col=False, glow=0.0, rx=0.0, rz=0.0):
        sx, sy, sz = size; o = box('b', (sx, sz, sy), (0, 0, 0), bevel, 1); me = o.data; me.calc_loop_triangles(); luv = me.uv_layers[0].data
        for p in me.polygons:
            n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]; dims = (sx, sz, sy)
            if strip and dims[b] > dims[a]: a, b = b, a
            for li in p.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co; u, v = c[a] * uv + .13, c[b] * uv
                if strip: v = strip[0] + (strip[1] - strip[0]) * min(1, max(0, (c[b] / max(dims[b], 1e-3) + .5) * min(1, dims[b] / .55)))
                luv[li].uv = (u, v)
        for p in me.polygons: p.use_smooth = bevel > 0
        if bevel: smooth_by_angle(o, 50)
        m = yup(*at, math.radians(ry)) @ Matrix.Rotation(math.radians(rx), 4, 'X') @ Matrix.Rotation(-math.radians(rz), 4, 'Y'); transform(o, m); paint(o, layer, tint, glow); self.add(o)
        if col: self.cbox(size, at, ry, rx, rz)
        return o

    def lathe(self, profile, at, layer, tint=(1, 1, 1), seg=24, uv=.5, glow=0.0, ry=0.0, start=0.0, sweep=math.tau, deg=40, col=False, tilt=None, thickness=0.0, wave=None):
        """profile: (radius, height). Texture wraps at `uv` repeats per metre."""
        o = lathe('l', profile, seg, start, sweep, thickness=thickness, wave=wave); me = o.data; rmax = max(r for r, _ in profile); reps = max(1, round(rmax * sweep * uv)); arc = [0]
        for i in range(1, len(profile)): arc.append(arc[-1] + math.dist(profile[i], profile[i - 1]))
        luv = me.uv_layers[0].data
        for l in luv: l.uv = (l.uv[0] * reps, arc[0] + (l.uv[1] * arc[-1]) * uv if False else l.uv[1])
        # v follows real height so masonry courses line up; flat tops use the radius
        for p in me.polygons:
            flat = abs(p.normal.z) > .8
            for li in p.loop_indices:
                c = me.vertices[me.loops[li].vertex_index].co
                luv[li].uv = (c.x * uv, c.y * uv) if flat else (luv[li].uv[0], c.z * uv)
        smooth_by_angle(o, deg); m = yup(*at, math.radians(ry)); m = m @ tilt if tilt else m; transform(o, m); paint(o, layer, tint, glow); self.add(o)
        if col: self.cmesh(o)
        return o

    def poly(self, verts, faces, layer, tint=(1, 1, 1), uv=.5, glow=0.0, uvs=None, col=False, smooth=False, at=(0, 0, 0), ry=0.0):
        """verts are y-up"""
        o = new_object('p', [(x, -z, y) for x, y, z in verts], faces, smooth=smooth, uvs=uvs); me = o.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.update()
        if uvs is None:
            for p in me.polygons:
                n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); a, b = [(1, 2), (0, 2), (0, 1)][ax]
                for li in p.loop_indices: c = me.vertices[me.loops[li].vertex_index].co; me.uv_layers[0].data[li].uv = (c[a] * uv, c[b] * uv)
        transform(o, yup(*at, math.radians(ry))); paint(o, layer, tint, glow); self.add(o)
        if col: self.cmesh(o)
        return o

    def merlons(self, r, thick, y, h, n, layer, tint=(1, 1, 1), fill=.6, at=(0, 0, 0), uv=.5, col=True, gap=None):
        for k in range(n):
            a = math.tau * (k + .5) / n
            if gap and gap(a): continue
            w = math.tau * r / n * fill; x, z = math.sin(a) * (r - thick / 2), math.cos(a) * (r - thick / 2)
            self.box((w, h, thick), (at[0] + x, at[1] + y + h / 2, at[2] + z), layer, tint, math.degrees(a), uv, bevel=.05, col=col)

    # ---- collision (plain triangles)
    def cbox(self, size, at, ry=0.0, rx=0.0, rz=0.0):
        m = yup(*at, math.radians(ry)) @ Matrix.Rotation(math.radians(rx), 4, 'X') @ Matrix.Rotation(-math.radians(rz), 4, 'Y'); s = size; b = len(self.cv)
        for i in range(8): self.cv.append(tuple(m @ Vector(((i & 1) - .5, ((i >> 1) & 1) - .5, ((i >> 2) & 1) - .5)) * 1 if False else m @ Vector((((i & 1) - .5) * s[0], (((i >> 1) & 1) - .5) * s[2], (((i >> 2) & 1) - .5) * s[1]))))
        for f in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)): self.cf.append(tuple(b + i for i in f))

    def cmesh(self, o):
        b = len(self.cv); self.cv += [tuple(v.co) for v in o.data.vertices]; self.cf += [tuple(b + i for i in p.vertices) for p in o.data.polygons]

    def cpoly(self, verts, faces, at=(0, 0, 0), ry=0.0):
        m = yup(*at, math.radians(ry)); b = len(self.cv); self.cv += [tuple(m @ Vector((x, -z, y))) for x, y, z in verts]; self.cf += [tuple(b + i for i in f) for f in faces]

    def ramp(self, w, x, z0, y0, z1, y1, ry=0.0, at=(0, 0, 0)):
        """walkable slope of width w from (z0,y0) to (z1,y1)"""
        h = w / 2; self.cpoly([(x - h, y0, z0), (x + h, y0, z0), (x + h, y1, z1), (x - h, y1, z1)], [(0, 1, 2, 3)], at, ry)

    # ---- output
    def build(self, ao=(.80, 1.4)):
        o = join(self.name, self.parts); me = o.data
        if ao:
            t = me.attributes['_TINT']; d = me.attributes['_DATA']
            for v in me.vertices:
                if d.data[v.index].vector[1] > 0: continue
                k = ao[0] + (1 - ao[0]) * max(0, min(1, v.co.z / ao[1])); t.data[v.index].vector = [c * k for c in t.data[v.index].vector]
        out = [o]
        if self.cf:
            c = new_object(self.name + '_col', self.cv, self.cf, smooth=False); bm = bmesh.new(); bm.from_mesh(c.data); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(c.data); bm.free(); out.append(c)
        print('PREFAB', self.name, tris(o), 'col', len(self.cf)); return out
