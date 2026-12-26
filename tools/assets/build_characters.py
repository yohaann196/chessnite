"""Build the six chess heroes: a real chess-piece head on a modular outfit, plus lathe-turned trim.

Every vertex carries `_DATA` = (slot, cape weight, atlas detail). The game shader colours slots from the skin
definition, so one mesh serves every skin. Output: public/assets/characters/<piece>.glb with LOD0..2 and faces.json.
"""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import *

CH = os.path.join(OUT, 'characters'); os.makedirs(CH, exist_ok=True)
PEASANT, RANGER = 'peasant', 'ranger'
ONLY = [a for a in sys.argv[1:] if not a.startswith('-')]


def fresh(sex):
    """Load one sex's outfits on a single armature and return (armature, parts)."""
    reset(); parts = {}; arm = None
    for kit in (PEASANT, RANGER):
        new = import_glb(os.path.join(RAW, 'outfits', f'{sex}_{kit}.glb'))
        a = next(o for o in new if o.type == 'ARMATURE')
        for o in new:
            if o.type != 'MESH':
                continue
            o.parent = None
            for m in list(o.modifiers):
                o.modifiers.remove(m)
            apply_transform(o)
            parts[f'{kit}:{o.name.split(".")[0]}'] = o
        if arm is None:
            arm = a
        else:
            bpy.data.objects.remove(a, do_unlink=True)
    return arm, parts


def data_attr(o, slot, cape=0.0, detail=0.0):
    me = o.data
    a = me.attributes.get('_DATA') or me.attributes.new('_DATA', 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', [float(slot), float(cape), float(detail)] * len(me.vertices))


MAT_SLOT = {'skin': SKIN, 'trim': METAL, 'strap': LEATHER, 'lining': CLOTH_B, 'oath_Peasant_Arms': CLOTH_B}


def take(parts, key, ratio=1.0, force=None, mirror=False):
    """Copy an outfit part, move its UVs into the shared sheet and tag slots by source material."""
    src = parts[key]; o = src.copy(); o.data = src.data.copy(); bpy.context.scene.collection.objects.link(o)
    kit = key.split(':')[0]; me = o.data
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    uv = me.uv_layers[0]; uv.name = 'UVMap'
    for l in list(me.uv_layers)[1:]:
        me.uv_layers.remove(l)
    off = 0.0 if kit == PEASANT else 0.5
    for d in uv.data:
        d.uv = ((d.uv[0] % 1.0 if not 0 <= d.uv[0] <= 1 else d.uv[0]) * 0.5 + off, d.uv[1])
    data_attr(o, TEX if force is None else force, 0, 1)
    a = me.attributes['_DATA']; names = [m.name.split('.')[0] if m else '' for m in me.materials]
    if key.endswith('_Arms') and force is None:
        # sleeves are one cloth, gloves are leather
        for p in me.polygons:
            u, v = uv.data[p.loop_indices[0]].uv; u = (u - off) * 2
            slot = CLOTH_B if kit == PEASANT or (.26 < u < .47 and .37 < v < .65) else LEATHER
            for vi in p.vertices: a.data[vi].vector = (slot, 0, 1)
    for p in me.polygons:
        n = names[p.material_index] if names else ''
        if n in MAT_SLOT:
            for vi in p.vertices:
                a.data[vi].vector = (MAT_SLOT[n], 0, 0)
    me.materials.clear()
    if mirror:
        transform(o, Matrix.Scale(-1, 4, (1, 0, 0)))
        for g in o.vertex_groups:
            if g.name.endswith('_l'): g.name = g.name[:-2] + '_TMP'
        for g in o.vertex_groups:
            if g.name.endswith('_r'): g.name = g.name[:-2] + '_l'
        for g in o.vertex_groups:
            if g.name.endswith('_TMP'): g.name = g.name[:-4] + '_r'
    return decimate(o, ratio)


def skin_to(o, weights):
    """weights: bone name, or function(co) -> {bone: w}"""
    fn = weights if callable(weights) else (lambda co, b=weights: {b: 1.0})
    groups = {}
    for v in o.data.vertices:
        for b, w in fn(v.co).items():
            if w > 0.001:
                g = groups.get(b) or o.vertex_groups.new(name=b); groups[b] = g
                g.add([v.index], w, 'REPLACE')
    return o


def custom(o, slot, weights, cape=0.0, deg=42):
    data_attr(o, slot, cape, 0); o.data.materials.clear(); skin_to(o, weights); smooth_by_angle(o, deg)
    return o


def chess_head(piece, cut, scale, z, y=0.0, stretch=1.0, ratio=0.6, bone='Head'):
    """Cut the top off a CC0 chess piece and seat it on the neck."""
    n = import_glb(os.path.join(RAW, 'chess_styl', 'x', 'GLTF', piece.capitalize() + '_White.glb'))
    o = next(x for x in n if x.type == 'MESH'); o.parent = None; apply_transform(o)
    for x in n:
        if x is not o:
            bpy.data.objects.remove(x, do_unlink=True)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True)
    edges = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
    if edges:
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bm.to_mesh(o.data); bm.free()
    transform(o, Matrix.Translation((0, y, z)) @ Matrix.Diagonal((scale, scale, scale * stretch, 1)) @ Matrix.Translation((0, 0, -cut)))
    for l in list(o.data.uv_layers)[1:]:
        o.data.uv_layers.remove(l)
    if o.data.uv_layers: o.data.uv_layers[0].name = 'UVMap'
    else: o.data.uv_layers.new(name='UVMap')
    decimate(o, ratio)
    return custom(o, HEAD, bone, deg=50)


def ear(side, center, h=.125, r=.034):
    o = lathe('ear', [(0, -.01), (r * .7, 0), (r, h * .28), (r * .82, h * .62), (0, h)], 12, sy=.5)
    for v in o.data.vertices:       # scoop the front so it reads as an ear
        if v.co.y < 0: v.co.y *= .25
        v.co.x += side * .03 * (v.co.z / h) ** 2
    transform(o, Matrix.Translation(center) @ Matrix.Rotation(side * .28, 4, 'Y') @ Matrix.Rotation(-.12, 4, 'X'))
    return custom(o, HEAD, 'Head', deg=60)


def neck(slot=SKIN, r=0.062, z0=1.44, z1=1.64, y=0.022):
    o = lathe('neck', [(r * 1.25, z0), (r, z0 + 0.06), (r, z1)], 16)
    transform(o, Matrix.Translation((0, y, 0)))
    return custom(o, slot, lambda c: {'neck_01': 1.0} if c.z > z0 + 0.03 else {'spine_03': 1.0})


def ring(r, z, tube, slot, bone, y=0.0, sy=1.0, seg=28, flat=0.75):
    pts = [(r + math.cos(a) * tube, z + math.sin(a) * tube * flat) for a in [math.tau * i / 10 for i in range(11)]]
    o = lathe('ring', pts, seg, sy=sy); transform(o, Matrix.Translation((0, y, 0)))
    return custom(o, slot, bone, deg=80)


def skirt_weights(top, bottom, amount=0.6):
    def f(c):
        t = max(0.0, min(1.0, (top - c.z) / (top - bottom))) ** 0.8 * amount
        s = max(0.0, min(1.0, 0.5 + c.x / 0.22))
        return {'pelvis': 1 - t, 'thigh_l': t * s, 'thigh_r': t * (1 - s)}
    return f


def skirt(top, bottom, r0, r1, slot, gap=0.0, folds=10, depth=0.035, sy=0.82, y=0.03, seg=48, hem=METAL, power=1.5, amount=0.6):
    """Flared, softly pleated skirt echoing a chess base. `gap` opens the front (radians)."""
    rows = 9
    prof = [(r0 + (r1 - r0) * (i / rows) ** power, top - (top - bottom) * i / rows) for i in range(rows + 1)]
    wave = lambda a, t: math.sin(a * folds) * depth * t
    out = []
    kw = dict(segments=seg, start=gap / 2, sweep=math.tau - gap, sy=sy, wave=wave) if gap else dict(segments=seg, sy=sy, wave=wave)
    o = lathe('skirt', prof, thickness=0.012, **kw); transform(o, Matrix.Translation((0, y, 0)))
    out.append(custom(o, slot, skirt_weights(top, bottom, amount)))
    if hem is not None:
        rb, zb = prof[-1]; ra, za = prof[-2]
        band = lathe('hem', [(rb * 0.985 - (rb - ra) * .32, zb + (za - zb) * .32), (rb * 1.03 - (rb - ra) * .3, zb + (za - zb) * .3), (rb * 1.03, zb - 0.004), (rb * 0.98, zb - 0.012)], **kw)
        transform(band, Matrix.Translation((0, y, 0)))
        out.append(custom(band, hem, skirt_weights(top, bottom, amount)))
    return out


def cape(width, length, top, y, slot=CAPE, flare=1.35, rows=10, cols=10, trim=None, border=.03):
    """Cloak panel; the trim is its own strip so colours never share a triangle."""
    def point(s, t):
        w = width * (1 + (flare - 1) * t)
        wrap = (1 - s * s) * 0.05 + 0.02 * math.cos(s * math.pi * 3.0) * t
        return (s * w / 2, y + wrap + 0.05 * t * t - (0.075 * abs(s) ** 3) * (1 - t), top - length * t)
    def panel(ss, ts, sl):
        verts = [point(a, t) for t in ts for a in ss]; uvs = [((a + 1) / 2, 1 - t) for t in ts for a in ss]; n = len(ss)
        faces = [(i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1) for i in range(len(ts) - 1) for j in range(n - 1)]
        o = new_object('cape', verts, faces, uvs=uvs); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = 0.014; m.offset = 0
        select_only(o); bpy.ops.object.modifier_apply(modifier='s'); custom(o, sl, 'spine_03', deg=60)
        d = o.data.attributes['_DATA']
        for v in o.data.vertices: d.data[v.index].vector = (sl, max(0.0, min(1.0, (top - v.co.z) / length)), 0)
        return o
    lin = lambda a, b, n: [a + (b - a) * i / n for i in range(n + 1)]
    if trim is None: return [panel(lin(-1, 1, cols), lin(0, 1, rows), slot)]
    e = 1 - border * 2 / width * 1.1; b = 1 - border * 1.2 / length
    return [panel(lin(-e, e, cols), lin(0, b, rows), slot), panel([-1, -e], lin(0, b, rows), trim), panel([e, 1], lin(0, b, rows), trim), panel([-1] + lin(-e, e, cols) + [1], [b, 1], trim)]


def battlement(r_out, r_in, z0, z1, merlons=6, fill=.62, segs=5, bevel=.006):
    """Ring of curved merlons."""
    out = []
    for k in range(merlons):
        c = math.tau * (k + .5) / merlons; half = math.tau / merlons * fill / 2; verts = []
        for i in range(segs + 1):
            a = c - half + 2 * half * i / segs
            for r, z in ((r_in, z0), (r_out, z0), (r_out * 1.015, z1), (r_in, z1)): verts.append((math.sin(a) * r, -math.cos(a) * r, z))
        faces = [(4 * i + j, 4 * (i + 1) + j, 4 * (i + 1) + (j + 1) % 4, 4 * i + (j + 1) % 4) for i in range(segs) for j in range(4)] + [(3, 2, 1, 0), tuple(4 * segs + j for j in range(4))]
        o = new_object('merlon', verts, faces); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle() > .9]
        if bevel: bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=2, affect='EDGES', profile=.6)
        bm.to_mesh(o.data); bm.free(); out.append(o)
    return out


def mini_tower(center, r, slot, bone, tilt=0.0, h=0.12, merlons=6):
    """A little rook top used as a shoulder plate."""
    o = lathe('tower', [(0, -.02), (r * .86, -.02), (r * .90, 0), (r * .84, h * .10), (r * .84, h * .38), (r, h * .50), (r, h * .72), (r * .72, h * .72), (r * .72, h * .6), (0, h * .6)], 28)
    t = join('tower', [o] + battlement(r, r * .72, h * .70, h * 1.12, merlons, .6, 3, .004))
    transform(t, Matrix.Translation(center) @ Matrix.Rotation(tilt, 4, 'Y'))
    return custom(t, slot, bone, deg=35)


def rook_head(z, s=1.0):
    """Turned tower head: the pack's rook is too soft at this size, so this one is cut crisp."""
    prof = [(0, 0), (.150, 0), (.163, .010), (.165, .030), (.158, .046), (.132, .058), (.122, .074), (.124, .092), (.138, .100), (.141, .112), (.136, .122), (.137, .20), (.142, .262), (.160, .288), (.184, .302), (.190, .312), (.190, .358), (.146, .358), (.146, .334), (0, .334)]
    o = join('head', [lathe('drum', prof, 40)] + battlement(.190, .146, .352, .432, 6, .60, 5, .007))
    transform(o, Matrix.Translation((0, .015, z)) @ Matrix.Scale(s, 4))
    return custom(o, HEAD, 'Head', deg=38)


def gem(center, r, bone, slot=ACCENT, sy=0.55):
    o = sphere('gem', r, center, (1, sy, 1), 14, 9)
    return custom(o, slot, bone)


def belt(z, r, slot=LEATHER, sy=0.78, y=0.02, h=0.045, bone='pelvis', buckle=True):
    o = lathe('belt', [(r, z - h / 2), (r + .012, z - h / 2 + .004), (r + .012, z + h / 2 - .004), (r, z + h / 2)], 28, sy=sy); transform(o, Matrix.Translation((0, y, 0)))
    out = [custom(o, slot, bone)]
    if buckle:
        out.append(custom(box('buckle', (0.075, 0.02, 0.065), (0, y - (r + .016) * sy, z), 0.008), METAL, bone))
    return out


def scale_limbs(objs, axis_bones, arm, amount):
    """Fatten limbs around their bones for heavier builds."""
    segs = [(arm.matrix_world @ arm.data.bones[a].head_local, arm.matrix_world @ arm.data.bones[b].head_local) for a, b in axis_bones]
    for o in objs:
        for v in o.data.vertices:
            best = None
            for a, b in segs:
                ab = b - a; t = max(0, min(1, (v.co - a).dot(ab) / ab.dot(ab))); p = a + ab * t; d = (v.co - p).length
                if best is None or d < best[0]: best = (d, p)
            if best[0] < 0.17:
                v.co = best[1] + (v.co - best[1]) * amount


def pawn():
    arm, P = fresh('m')
    parts = [take(P, 'peasant:Peasant_Body', .30), take(P, 'peasant:Peasant_Arms', .32), take(P, 'peasant:Peasant_Legs', .6, CLOTH_B), take(P, 'peasant:Peasant_Feet', .34, LEATHER), neck()]
    parts += [chess_head('pawn', .372, 1.72, 1.585, .01, stretch=1.13)]
    parts += [mini_dome((.2, .055, 1.475), .105, METAL, 'upperarm_l', .5), mini_dome((-.2, .055, 1.475), .105, METAL, 'upperarm_r', -.5)]
    return arm, parts, dict(center=[0, 1.585 + .148 * 1.72 * 1.13, .19], size=.112, mode='front')


def mini_dome(center, r, slot, bone, tilt):
    o = lathe('dome', [(r * 1.08, -.03), (r * 1.12, -.018), (r * 1.08, 0), (r * .98, r * .3), (r * .72, r * .62), (r * .36, r * .82), (0, r * .88)], 20)
    transform(o, Matrix.Translation(center) @ Matrix.Rotation(tilt, 4, 'Y'))
    return custom(o, slot, bone, deg=50)


def knight():
    arm, P = fresh('m')
    parts = [take(P, 'ranger:Ranger_Body', .62), take(P, 'ranger:Ranger_Arms', .36), take(P, 'ranger:Ranger_Legs', .6, CLOTH_B), take(P, 'ranger:Warden_Feet', .16, METAL),
             take(P, 'ranger:Warden_Bracers', .55, METAL), take(P, 'ranger:Ranger_Pauldron', 1, METAL), take(P, 'ranger:Ranger_Pauldron', 1, METAL, mirror=True), take(P, 'ranger:Ranger_Belt_2', .5, LEATHER), neck()]
    parts += [chess_head('knight', .345, 1.42, 1.50, .035, ratio=.42), ring(.148, 1.515, .022, METAL, 'neck_01', y=.035), ear(1, (.058, .0, 1.965)), ear(-1, (-.058, .0, 1.965))]
    parts += cape(.40, .98, 1.50, .145, trim=METAL)
    parts += skirt(1.02, .70, .165, .245, CLOTH_A, gap=1.5, folds=6, depth=.03, amount=.75)
    return arm, parts, dict(center=[0, 1.50 + (.640 - .345) * 1.42, .088], size=.082, mode='sides', spread=.105)


def bishop():
    arm, P = fresh('m')
    parts = [take(P, 'peasant:Peasant_Body', .28), take(P, 'peasant:Peasant_Arms', .32), take(P, 'peasant:Peasant_Legs', .4, CLOTH_B), take(P, 'peasant:Peasant_Feet', .3, LEATHER), neck()]
    parts += [chess_head('bishop', .432, 1.78, 1.575, .012), ring(.155, 1.565, .022, METAL, 'neck_01', y=.02)]
    parts += skirt(1.10, .13, .168, .40, CLOTH_A, folds=12, depth=.04, power=1.25, amount=.62)
    # mantle over the shoulders and a stole down the front
    m = lathe('mantle', [(.13, 1.585), (.20, 1.55), (.30, 1.47), (.345, 1.38), (.35, 1.33)], 36, sy=.68, thickness=.014); transform(m, Matrix.Translation((0, .045, 0)))
    def mw(c):
        s = max(0, min(1, (abs(c.x) - .14) / .2)) * .55; b = 'upperarm_l' if c.x > 0 else 'upperarm_r'
        return {'spine_03': 1 - s, b: s}
    parts += [custom(m, CLOTH_B, mw)]
    h = lathe('mhem', [(.340, 1.352), (.362, 1.345), (.364, 1.318), (.346, 1.314)], 36, sy=.68); transform(h, Matrix.Translation((0, .045, 0))); parts += [custom(h, METAL, mw)]
    for s in (-1, 1):
        rows = 14; vs, fs = [], []
        for i in range(rows + 1):
            z = 1.36 - (1.36 - .30) * i / rows; t = max(0, (1.10 - z) / (1.10 - .13)); r = (.168 + (.40 - .168) * t ** 1.25) * .82 if z < 1.1 else .15
            y = .03 - r - .026 - (.05 if z > 1.2 else .03 * max(0, (z - 1.1) / .1)); vs += [(s * .035, y, z), (s * .115, y + .012, z)]
        for i in range(rows): fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) if s < 0 else (2 * i + 1, 2 * i, 2 * i + 2, 2 * i + 3))
        st = new_object('stole', vs, fs); mod = st.modifiers.new('s', 'SOLIDIFY'); mod.thickness = .012; select_only(st); bpy.ops.object.modifier_apply(modifier='s')
        sw = skirt_weights(1.10, .13, .62); parts += [custom(st, METAL, lambda c: sw(c) if c.z < 1.1 else {'spine_02': 1.0} if c.z < 1.22 else {'spine_03': 1.0})]
    parts += [gem((0, -.128, 1.42), .034, 'spine_03')] + belt(1.09, .172)
    return arm, parts, dict(center=[0, 1.575 + (.555 - .432) * 1.78, .17], size=.092, mode='front')


def rook():
    arm, P = fresh('m')
    body = [take(P, 'ranger:Ranger_Body', .55), take(P, 'ranger:Ranger_Arms', .36), take(P, 'ranger:Ranger_Legs', .6, CLOTH_B), take(P, 'ranger:Warden_Feet', .16, METAL), take(P, 'ranger:Warden_Bracers', .55, METAL)]
    scale_limbs(body, [('upperarm_l', 'hand_l'), ('upperarm_r', 'hand_r'), ('thigh_l', 'foot_l'), ('thigh_r', 'foot_r')], arm, 1.24)
    parts = body + [neck(r=.08)]
    parts += [rook_head(1.525, 1.06)]
    # breastplate shaped like a tower drum
    b = lathe('drum', [(.150, 1.03), (.205, 1.045), (.212, 1.075), (.196, 1.09), (.205, 1.20), (.232, 1.36), (.236, 1.42), (.250, 1.435), (.250, 1.475), (.215, 1.49), (.12, 1.52)], 32, sy=.80); transform(b, Matrix.Translation((0, .03, 0)))
    parts += [custom(b, HEAD, lambda c: {'spine_03': max(0, min(1, (c.z - 1.12) / .16)), 'spine_02': 1 - max(0, min(1, (c.z - 1.12) / .16))}, deg=35)]
    parts += [ring(.214, 1.06, .02, METAL, 'spine_02', y=.03, sy=.80), ring(.252, 1.455, .017, METAL, 'spine_03', y=.03, sy=.80)]
    parts += [mini_tower((.285, .06, 1.445), .135, HEAD, 'upperarm_l', .42, .135), mini_tower((-.285, .06, 1.445), .135, HEAD, 'upperarm_r', -.42, .135)]
    parts += skirt(1.04, .74, .185, .285, METAL, gap=.9, folds=8, depth=.02, amount=.72, hem=CLOTH_A) + belt(1.03, .196, h=.06)
    parts += [gem((0, -.170, 1.30), .042, 'spine_03')]
    return arm, parts, dict(center=[0, 1.525 + .190 * 1.06, .13], size=.098, mode='front')


def queen():
    arm, P = fresh('f')
    parts = [take(P, 'peasant:Peasant_Body', 1), take(P, 'peasant:Peasant_Arms', .8), take(P, 'peasant:Peasant_Legs', 1, CLOTH_B), take(P, 'ranger:Traveller_Cuffed_Boots', .7, METAL), neck(z0=1.40, z1=1.60, r=.05, y=.012)]
    parts += [chess_head('queen', .487, 2.08, 1.515, .0)]
    parts += skirt(1.09, .16, .135, .43, CLOTH_A, gap=1.15, folds=11, depth=.05, power=1.35, sy=.86, y=.025, amount=.6)
    parts += skirt(1.10, .66, .142, .285, CLOTH_B, gap=1.9, folds=9, depth=.05, power=1.2, sy=.86, y=.03, amount=.5)
    # standing collar, open at the throat
    c = lathe('collar', [(.105, 1.42), (.135, 1.50), (.205, 1.60), (.255, 1.655)], 30, start=1.25, sweep=math.tau - 2.5, sy=.86, thickness=.01); transform(c, Matrix.Translation((0, .03, 0)))
    parts += [custom(c, CLOTH_B, 'spine_03')]
    e = lathe('cedge', [(.250, 1.645), (.264, 1.655), (.264, 1.672), (.250, 1.668)], 30, start=1.25, sweep=math.tau - 2.5, sy=.86); transform(e, Matrix.Translation((0, .03, 0))); parts += [custom(e, METAL, 'spine_03')]
    parts += [mini_dome((.165, .05, 1.43), .078, METAL, 'upperarm_l', .55), mini_dome((-.165, .05, 1.43), .078, METAL, 'upperarm_r', -.55)]
    parts += cape(.34, 1.16, 1.44, .135, flare=1.9, trim=METAL) + [gem((0, -.118, 1.36), .026, 'spine_03')] + belt(1.095, .136, METAL, sy=.86, y=.02, h=.03, buckle=False)
    return arm, parts, dict(center=[0, 1.515 + (.612 - .487) * 2.08, .14], size=.094, mode='front')


def king():
    arm, P = fresh('m')
    parts = [take(P, 'ranger:Ranger_Body', .6), take(P, 'ranger:Ranger_Arms', .36), take(P, 'ranger:Ranger_Legs', .6, CLOTH_B), take(P, 'ranger:Warden_Feet', .16, LEATHER), take(P, 'ranger:Ranger_Bracers', .55, METAL), neck()]
    parts += [chess_head('king', .497, 1.74, 1.575, .012)]
    parts += skirt(1.08, .20, .172, .385, CLOTH_A, gap=1.0, folds=9, depth=.04, power=1.3, amount=.62)
    # ermine collar
    f = lathe('fur', [(.12, 1.60), (.20, 1.615), (.285, 1.575), (.335, 1.50), (.335, 1.43), (.295, 1.40), (.22, 1.42)], 40, sy=.70, wave=lambda a, t: .035 * math.sin(a * 13)); transform(f, Matrix.Translation((0, .045, 0)))
    def fw(c):
        s = max(0, min(1, (abs(c.x) - .16) / .18)) * .5; b = 'upperarm_l' if c.x > 0 else 'upperarm_r'
        return {'spine_03': 1 - s, b: s}
    parts += [custom(f, CLOTH_B, fw, deg=70)] + cape(.50, 1.22, 1.47, .19, flare=1.6, trim=CLOTH_B, border=.05)
    parts += [gem((0, -.200, 1.455), .04, 'spine_03'), ring(.05, 1.455, .012, METAL, 'spine_03', y=0)] + belt(1.07, .178, METAL, h=.055)
    g = parts[-3]; transform(g, Matrix.Translation((0, -.192, 1.455)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Translation((0, 0, -1.455)))
    return arm, parts, dict(center=[0, 1.575 + (.672 - .497) * 1.74, .16], size=.1, mode='front')


BUILD = dict(pawn=pawn, knight=knight, bishop=bishop, rook=rook, queen=queen, king=king)
faces = {}
fp = os.path.join(CH, 'faces.json')
if os.path.exists(fp):
    faces = json.load(open(fp))

for name in ONLY or BUILD:
    arm, parts, face = BUILD[name]()
    body = join(name, parts)
    keep = {b.name for b in arm.data.bones}
    for g in list(body.vertex_groups):
        if g.name not in keep: body.vertex_groups.remove(g)
    select_only(body); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    for o in list(bpy.data.objects):
        if o not in (body, arm): bpy.data.objects.remove(o, do_unlink=True)
    lods = [body]
    for i, r in ((1, .34), (2, .11)):
        l = body.copy(); l.data = body.data.copy(); bpy.context.scene.collection.objects.link(l); l.name = f'{name}_lod{i}'; decimate(l, r); lods.append(l)
    body.name = f'{name}_lod0'
    mat = bpy.data.materials.new('piece')
    for l in lods:
        l.data.materials.clear(); l.data.materials.append(mat); l.parent = arm
        m = l.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    arm.animation_data_clear()
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    arm.name = 'rig'
    path = os.path.join(TMP, name + '.glb')
    export_glb(path, [arm] + lods, skins=True)
    faces[name] = face
    print('BUILT', name, [tris(l) for l in lods], os.path.getsize(path))
json.dump(faces, open(fp, 'w'), indent=1)
