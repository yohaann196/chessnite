"""Weapons, chessmen and small gear, turned on the same lathe and tagged with the same colour slots as the heroes.

Everything points along -y in Blender (+z in glTF) with its grip at the origin.
Output: weapons.glb and chessmen.glb in $CHESSNITE_TMP (packed by pack_gear.mjs).
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from common import *

reset()
FWD = Matrix.Rotation(math.pi / 2, 4, 'X')      # lathe axis z -> forward (-y)


def tag(o, slot, deg=38):
    me = o.data; a = me.attributes.get('_DATA') or me.attributes.new('_DATA', 'FLOAT_VECTOR', 'POINT')
    a.data.foreach_set('vector', [float(slot), 0.0, 0.0] * len(me.vertices)); me.materials.clear(); smooth_by_angle(o, deg)
    return o


def turned(profile, slot, at=(0, 0, 0), seg=20, forward=True, deg=38, sx=1, sy=1):
    o = lathe('part', profile, seg, sx=sx, sy=sy)
    transform(o, Matrix.Translation(at) @ (FWD if forward else Matrix.Identity(4)))
    return tag(o, slot, deg)


def block(size, at, slot, bevel=.006, rot=0.0):
    o = box('part', size, (0, 0, 0), bevel); transform(o, Matrix.Translation(at) @ Matrix.Rotation(rot, 4, 'X')); return tag(o, slot, 40)


def ball(r, at, slot, scale=(1, 1, 1)):
    return tag(sphere('part', r, at, scale, 16, 10), slot, 80)


def merlons(r_out, r_in, z0, z1, n, fill, slot, at, seg=3):
    out = []
    for k in range(n):
        c = math.tau * (k + .5) / n; h = math.tau / n * fill / 2; vs = []
        for i in range(seg + 1):
            a = c - h + 2 * h * i / seg
            for r, z in ((r_in, z0), (r_out, z0), (r_out, z1), (r_in, z1)): vs.append((math.sin(a) * r, -math.cos(a) * r, z))
        fs = [(4 * i + j, 4 * (i + 1) + j, 4 * (i + 1) + (j + 1) % 4, 4 * i + (j + 1) % 4) for i in range(seg) for j in range(4)] + [(3, 2, 1, 0), tuple(4 * seg + j for j in range(4))]
        o = new_object('m', vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
        transform(o, Matrix.Translation(at) @ FWD); out.append(tag(o, slot, 30))
    return out


def grip(slot=LEATHER, at=(0, .0, 0), h=.13, tilt=-.28):
    o = lathe('grip', [(0, -h), (.021, -h), (.024, -h * .92), (.019, -h * .8), (.0175, -h * .4), (.021, 0), (0, .004)], 12, sy=1.25)
    transform(o, Matrix.Translation(at) @ Matrix.Rotation(tilt, 4, 'X')); return tag(o, slot, 60)


def tube(points, r, slot, seg=8):
    """Sweep a circle along points in the y/z plane."""
    vs, fs = [], []
    for i, p in enumerate(points):
        a, b = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]; t = (Vector(b) - Vector(a)).normalized(); s = Vector((1, 0, 0)); u = t.cross(s)
        rr = r[i] if isinstance(r, (list, tuple)) else r
        for j in range(seg):
            q = math.tau * j / seg; v = Vector(p) + s * math.cos(q) * rr + u * math.sin(q) * rr; vs.append(tuple(v))
    for i in range(len(points) - 1):
        for j in range(seg): fs.append((i * seg + j, i * seg + (j + 1) % seg, (i + 1) * seg + (j + 1) % seg, (i + 1) * seg + j))
    fs += [tuple(range(seg - 1, -1, -1)), tuple((len(points) - 1) * seg + j for j in range(seg))]
    o = new_object('tube', vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    return tag(o, slot, 60)


W = {}
# pawn: a stubby repeater whose front sight is a tiny pawn
W['pawn'] = [grip(), block((.046, .20, .062), (0, -.045, .032), LEATHER, .012), block((.052, .12, .03), (0, -.05, .066), METAL, .008),
    turned([(0, .02), (.022, .02), (.022, .20), (.027, .205), (.027, .225), (.021, .232), (.021, .30), (.030, .31), (.034, .335), (.030, .355), (.017, .357), (.017, .33), (0, .33)], METAL, (0, -.02, .058)),
    turned([(.0235, .10), (.026, .104), (.026, .118), (.0235, .122)], ACCENT, (0, -.02, .058)), turned([(.0235, .14), (.026, .144), (.026, .158), (.0235, .162)], ACCENT, (0, -.02, .058)),
    turned([(0, 0), (.013, 0), (.013, .004), (.007, .010), (.005, .024), (.009, .027), (.005, .030), (0, .030)], HEAD, (0, -.345, .088), 12, False), ball(.0095, (0, -.345, .124), HEAD),
    tube([(0, .02, .008), (0, -.012, -.012), (0, -.05, -.014), (0, -.075, .006)], .0045, METAL, 6), ball(.016, (0, .062, .036), METAL), block((.012, .03, .03), (0, .03, .083), METAL, .004, .5)]
# knight: a lance that is also a rifle
W['knight'] = [grip(), block((.044, .22, .055), (0, -.02, .03), LEATHER, .012), block((.034, .20, .075), (0, .17, .012), LEATHER, .014, -.12), block((.04, .02, .09), (0, .265, .0), METAL, .006, -.12),
    turned([(0, .04), (.026, .04), (.028, .10), (.024, .13), (.055, .15), (.085, .162), (.088, .172), (.060, .178), (.034, .19), (.030, .22)], METAL, (0, -.02, .055), 26),
    turned([(.030, .21), (.034, .30), (.026, .55), (.017, .78), (.012, .84)], HEAD, (0, -.02, .055), 18), turned([(.0335, .29), (.037, .295), (.0365, .325), (.033, .33)], METAL, (0, -.02, .055)), turned([(.0275, .52), (.031, .525), (.030, .55), (.026, .555)], METAL, (0, -.02, .055)),
    turned([(.012, .83), (.021, .845), (.021, .86), (.009, .875), (0, .93)], METAL, (0, -.02, .055), 14), turned([(.032, .38), (.0345, .385), (.032, .47), (.029, .475)], ACCENT, (0, -.02, .055)), block((.012, .09, .02), (0, -.06, .085), METAL, .004)]
# bishop: crosier with a split mitre around a light
R = .012
curl = [(0, math.sin(a) * r, 1.16 + -math.cos(a) * r + .0) for a, r in [(math.pi * (1 + t * 1.9), .105 - .06 * t) for t in [i / 22 for i in range(23)]]]
W['bishop'] = [turned([(0, -.78), (.012, -.78), (.018, -.74), (.0125, -.70), (.0125, .50), (.017, .52), (.012, .54), (.012, .88)], LEATHER, forward=False, seg=12), turned([(.0135, -.10), (.0165, -.095), (.0165, .095), (.0135, .10)], CLOTH_B, forward=False, seg=12),
    turned([(.012, .86), (.026, .88), (.030, .90), (.020, .92), (.018, .95), (.034, .97), (.034, .985), (.014, 1.0)], METAL, forward=False, seg=16),
    turned([(.016, .99), (.040, 1.02), (.058, 1.07), (.056, 1.12), (.036, 1.18), (.012, 1.225), (.012, 1.235), (.018, 1.25), (.012, 1.265), (0, 1.268)], HEAD, forward=False, seg=22),
    tag(box('slit', (.14, .016, .10), (0, -.03, 1.15), .002), ACCENT), ball(.024, (0, -.052, 1.085), ACCENT, (1, .7, 1)),
    tube([(0, .055 + .052 * math.cos(a), 1.09 + .16 * math.sin(a)) for a in [math.pi * (-.5 + i / 14) for i in range(15)]], [.007 + .004 * math.sin(math.pi * i / 14) for i in range(15)], METAL, 8)]
# rook: hand cannon with a battlement for a muzzle
W['rook'] = [grip(h=.14), block((.075, .16, .085), (0, -.03, .045), LEATHER, .016), block((.03, .05, .08), (0, .07, .045), METAL, .008),
    turned([(0, .0), (.050, 0), (.062, .012), (.062, .035), (.052, .045), (.050, .20), (.058, .206), (.058, .226), (.050, .232), (.050, .36), (.060, .37), (.078, .40), (.080, .41), (.080, .445), (.050, .445), (.044, .30), (0, .30)], HEAD, (0, -.03, .085), 28),
    turned([(.052, .06), (.0575, .064), (.0575, .084), (.052, .088)], METAL, (0, -.03, .085), 28), turned([(.052, .28), (.0575, .284), (.0575, .304), (.052, .308)], METAL, (0, -.03, .085), 28), turned([(0, .301), (.043, .302), (.043, .306), (0, .306)], ACCENT, (0, -.03, .085), 20),
    turned([(.0525, .115), (.0545, .118), (.0545, .175), (.0525, .178)], ACCENT, (0, -.03, .085), 28), *merlons(.080, .052, .440, .490, 6, .6, HEAD, (0, -.03, .085)), tube([(0, -.02, .15), (0, -.05, .185), (0, -.13, .19), (0, -.165, .15)], .010, METAL, 8)]
# queen: coronet sceptre
W['queen'] = [turned([(0, -.34), (.014, -.335), (.020, -.31), (.012, -.29), (.010, -.27), (.010, .22), (.016, .24), (.010, .26), (.012, .34)], METAL, forward=False, seg=14), turned([(.0115, -.08), (.0145, -.076), (.0145, .076), (.0115, .08)], CLOTH_A, forward=False, seg=12),
    turned([(.012, .33), (.028, .35), (.030, .365), (.018, .38), (.022, .40), (.046, .45), (.052, .47), (.038, .47), (0, .455)], HEAD, forward=False, seg=20), ball(.034, (0, 0, .505), ACCENT),
    *[tag(transform(lathe('spike', [(0, 0), (.0085, .002), (.006, .035), (.0095, .046), (0, .058)], 8), Matrix.Translation((math.sin(a) * .045, -math.cos(a) * .045, .462)) @ Matrix.Rotation(.25, 4, Vector((-math.cos(a), -math.sin(a), 0)))), METAL) for a in [math.tau * i / 8 for i in range(8)]]]
# king: orb-and-cross mace
def cross(z, s, slot): return [block((.030 * s, .030 * s, .13 * s), (0, 0, z + .065 * s), slot, .006 * s), block((.105 * s, .030 * s, .034 * s), (0, 0, z + .078 * s), slot, .006 * s)]
W['king'] = [turned([(0, -.30), (.018, -.295), (.026, -.27), (.016, -.245), (.0135, -.22), (.0135, .34), (.022, .36), (.016, .39)], METAL, forward=False, seg=14), turned([(.0145, -.16), (.0185, -.155), (.0185, .06), (.0145, .065)], LEATHER, forward=False, seg=12),
    turned([(.016, .38), (.046, .40), (.052, .42), (.036, .44), (.040, .46), (.078, .52), (.092, .58), (.092, .595), (.070, .61), (.034, .63), (.024, .645), (0, .645)], HEAD, forward=False, seg=26),
    turned([(.080, .535), (.089, .545), (.0965, .570), (.092, .575)], METAL, forward=False, seg=26), ball(.026, (0, -.078, .545), ACCENT, (1, .6, 1)), ball(.026, (0, .078, .545), ACCENT, (1, .6, 1)), ball(.026, (.078, 0, .545), ACCENT, (.6, 1, 1)), ball(.026, (-.078, 0, .545), ACCENT, (.6, 1, 1)), *cross(.635, 1.0, METAL)]
# harvesting tool: two pawns back to back on a haft
pick = [(.0, -.30 + .60 * i / 20, .50 - .11 * (abs(i / 10 - 1)) ** 2.0) for i in range(21)]
W['pickaxe'] = [turned([(0, -.32), (.016, -.315), (.020, -.29), (.0145, -.26), (.0135, .42), (.0185, .44), (.0185, .56), (0, .565)], LEATHER, forward=False, seg=12, sy=1.25), turned([(.0155, -.20), (.0185, -.195), (.0185, -.02), (.0155, -.015)], CLOTH_B, forward=False, seg=12, sy=1.2),
    tube(pick, [.006 + .024 * (1 - abs(i / 10 - 1)) ** .55 for i in range(21)], METAL, 6), block((.060, .085, .075), (0, 0, .50), HEAD, .012), ball(.018, (.034, 0, .50), ACCENT, (.5, 1, 1)), ball(.018, (-.034, 0, .50), ACCENT, (.5, 1, 1))]
# glider: a chessboard kite with a spar, held overhead
def kite():
    vs, fs, uv = [], [], []; nx, ny = 8, 4
    for i in range(ny + 1):
        for j in range(nx + 1):
            s = j / nx * 2 - 1; t = i / ny; w = 1.55 * (1 - .28 * t); vs.append((s * w, -.55 + 1.15 * t + .55 * s * s * .6, .34 - .34 * s * s - .10 * (t - .4) ** 2)); uv.append((j / nx, i / ny))
    for i in range(ny):
        for j in range(nx): fs.append((i * (nx + 1) + j, i * (nx + 1) + j + 1, (i + 1) * (nx + 1) + j + 1, (i + 1) * (nx + 1) + j))
    out = []
    for parity, slot in ((0, CLOTH_A), (1, CLOTH_B)):
        ff = [f for k, f in enumerate(fs) if (k // nx + k % nx) % 2 == parity]; used = sorted({v for f in ff for v in f}); ix = {v: i for i, v in enumerate(used)}
        o = new_object('sail', [vs[v] for v in used], [tuple(ix[v] for v in f) for f in ff], uvs=[uv[v] for v in used]); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .02; select_only(o); bpy.ops.object.modifier_apply(modifier='s'); out.append(tag(o, slot, 50))
    return out
W['glider'] = kite() + [tube([(0, -.62, .30), (0, .55, .26)], .018, METAL, 8), block((.62, .024, .024), (0, 0, -.02), LEATHER, .006), *[tag(transform(lathe('strut', [(.009, 0), (.009, .36)], 6), Matrix.Translation((s * .26, 0, -.02)) @ Matrix.Rotation(-s * .22, 4, 'Y')), METAL) for s in (-1, 1)],
    turned([(0, 0), (.05, 0), (.05, .012), (.028, .03), (.020, .08), (.034, .088), (.02, .095), (0, .095)], HEAD, (0, 0, .33), 16, False), ball(.038, (0, 0, .455), HEAD)]

objs = []
for name, parts in W.items():
    o = join(name, parts); m = bpy.data.materials.new('w'); o.data.materials.clear(); o.data.materials.append(m); objs.append(o); print('WEAPON', name, tris(o))
export_glb(os.path.join(TMP, 'weapons.glb'), objs)

# full chess pieces: statues, puzzle boards, towers
reset(); objs = []
for piece in ('Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'):
    n = import_glb(os.path.join(RAW, 'chess_styl', 'x', 'GLTF', piece + '_White.glb')); o = next(x for x in n if x.type == 'MESH'); o.parent = None; apply_transform(o)
    for x in n:
        if x is not o: bpy.data.objects.remove(x, do_unlink=True)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    for l in list(o.data.uv_layers)[1:]: o.data.uv_layers.remove(l)
    t = tris(o); decimate(o, min(1, 2600 / t)); tag(o, HEAD, 45); o.name = piece.lower(); l = o.copy(); l.data = o.data.copy(); bpy.context.scene.collection.objects.link(l); l.name = piece.lower() + '_low'; decimate(l, .22)
    m = bpy.data.materials.new('c')
    for q in (o, l): q.data.materials.clear(); q.data.materials.append(m); objs.append(q)
    print('PIECE', piece, t, tris(o), tris(l), [round(v, 3) for v in o.dimensions])
export_glb(os.path.join(TMP, 'chessmen.glb'), objs)
