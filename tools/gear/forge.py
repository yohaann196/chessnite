"""A small workshop on top of Blender: build an object from simple parts, dress it in photographed materials, and bake
the lot (rounded edges, wear, dirt, contact shadows) into two small pictures.

Everything is built in the game's own axes: x right, y up, z forward, in metres.
"""
import math, os
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector, Euler
from PIL import Image
import unwrap


def source(name):
    """the folder that an environment variable points to; tools/README.md lists them"""
    if name not in os.environ: raise SystemExit(f'Set {name} first. tools/README.md says what it points to.')
    return os.path.abspath(os.environ[name])


# colour is linear. tex: photograph, m: metres it covers, grain: how strongly it colours, bump: how deep it is
MATS = {
    'gunmetal': dict(col=(.030, .031, .034), rough=.42, metal=1, wear=.75, bare=(.42, .42, .43), noise=.25),
    'steel': dict(col=(.46, .465, .47), rough=.34, metal=1, wear=.35, bare=(.7, .7, .7), noise=.35, dirt=.5),
    'iron': dict(col=(.115, .11, .108), rough=.58, metal=1, wear=.7, bare=(.45, .44, .43), noise=.5, tex='rust', m=.5, grain=.3, bump=.25),
    'brass': dict(col=(.56, .36, .12), rough=.36, metal=1, wear=.5, bare=(.85, .62, .28), noise=.5, dirt=.8),
    'copper': dict(col=(.50, .22, .11), rough=.38, metal=1, wear=.5, bare=(.8, .42, .26), noise=.6, dirt=.8),
    'tin': dict(col=(.52, .53, .54), rough=.45, metal=1, wear=.4, bare=(.8, .8, .8), noise=.6, dirt=.7),
    'walnut': dict(col=(.115, .052, .024), rough=.42, tex='woodLight', m=.32, grain=1, bump=.18, wear=.35, bare=(.24, .13, .07)),
    'ash': dict(col=(.40, .25, .125), rough=.52, tex='woodLight', m=.36, grain=.9, bump=.15, wear=.25, bare=(.5, .34, .19), dirt=.7),
    'oak': dict(col=(.23, .125, .062), rough=.6, tex='wood', m=.6, grain=1, bump=.4, wear=.4, bare=(.34, .21, .12)),
    'leather': dict(col=(.105, .046, .022), rough=.52, pores=1, wear=.45, bare=(.27, .15, .085)),
    'black_leather': dict(col=(.016, .015, .015), rough=.48, pores=1, wear=.4, bare=(.07, .06, .055)),
    'polymer': dict(col=(.018, .018, .019), rough=.62, pores=.5, wear=.2, bare=(.06, .06, .06)),
    'tan_polymer': dict(col=(.21, .16, .10), rough=.62, pores=.5, wear=.25, bare=(.3, .25, .18), dirt=.6),
    'olive_polymer': dict(col=(.062, .066, .034), rough=.62, pores=.5, wear=.25, bare=(.14, .14, .09), dirt=.6),
    'rubber': dict(col=(.022, .021, .021), rough=.8, noise=.3),
    'canvas': dict(col=(.42, .37, .27), rough=.92, tex='cloth', m=.5, grain=.7, bump=.5, dirt=.6),
    'wool': dict(col=(.05, .05, .055), rough=.95, tex='cloth', m=.35, grain=.6, bump=.5),
    'string': dict(col=(.55, .50, .40), rough=.8),
    'white': dict(col=(.72, .71, .68), rough=.5, dirt=.5),
    'red': dict(col=(.36, .022, .018), rough=.42, wear=.6, bare=(.4, .39, .38), bare_metal=1, dirt=.6),
    'black': dict(col=(.012, .012, .013), rough=.4, wear=.5, bare=(.35, .35, .35), bare_metal=1),
    'bone': dict(col=(.58, .5, .37), rough=.5, noise=.4, dirt=.8),
    'feather': dict(col=(.62, .59, .53), rough=.8),
    'pumpkin': dict(col=(.52, .135, .012), rough=.46, noise=.35, dirt=.5, veins=1),
    'stem': dict(col=(.11, .12, .045), rough=.8, tex='bark', m=.3, grain=.6, bump=.6),
    'flesh': dict(col=(.62, .33, .055), rough=.7, noise=.4, bump=.2),
    'glass_green': dict(col=(.018, .06, .025), rough=.08),
    'paper': dict(col=(.62, .56, .43), rough=.8, noise=.2),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


class Forge:
    def __init__(self):
        self.parts = []
        self.bevel = {}

    # ------------------------------------------------------------ shapes
    def _done(self, bm, mat, at, rot, bevel, smooth, name='part', fix=True):
        me = bpy.data.meshes.new(name)
        if fix: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        M = Matrix.Translation(Vector(at)) @ Euler([math.radians(a) for a in rot], 'XYZ').to_matrix().to_4x4()
        me.transform(M)
        me.materials.append(material(mat))
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if bevel:
            m = o.modifiers.new('bevel', 'BEVEL'); m.width = bevel; m.segments = 1; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(40)
        me.update()
        o['sharp'] = smooth
        self.parts.append(o)
        return o

    def box(self, size, at=(0, 0, 0), mat='steel', rot=(0, 0, 0), bevel=.0025, taper=None, shear=None):
        """taper: (x, y) scale at the +z end; shear: (x, y) shift of the +z end"""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = v.co.z > 0
            v.co = Vector((v.co.x * size[0] * (taper[0] if taper and k else 1) + (shear[0] if shear and k else 0),
                           v.co.y * size[1] * (taper[1] if taper and k else 1) + (shear[1] if shear and k else 0), v.co.z * size[2]))
        return self._done(bm, mat, at, rot, bevel, 40)

    def cyl(self, r, l, at=(0, 0, 0), mat='steel', axis='z', seg=20, r2=None, bevel=.0015, rot=(0, 0, 0)):
        """centred on `at`, along an axis; r2 is the radius at the far end"""
        r2 = r if r2 is None else r2
        return self.lathe([(0, -l / 2), (r, -l / 2), (r2, l / 2), (0, l / 2)], at, mat, axis, seg, bevel, rot)

    def lathe(self, prof, at=(0, 0, 0), mat='steel', axis='z', seg=24, bevel=0, rot=(0, 0, 0), ribs=None):
        """profile of (radius, distance along the axis); ribs(angle, i) scales the radius"""
        bm = bmesh.new(); rings = []
        for i, (r, z) in enumerate(prof):
            if r < 1e-6:
                rings.append([bm.verts.new((0, 0, z))])
            else:
                rings.append([bm.verts.new((r * (ribs(k / seg * math.tau, i) if ribs else 1) * math.cos(k / seg * math.tau),
                                            r * (ribs(k / seg * math.tau, i) if ribs else 1) * math.sin(k / seg * math.tau), z)) for k in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                q = (k + 1) % seg
                if len(a) == 1 and len(b) == 1:
                    continue
                if len(a) == 1:
                    bm.faces.new((a[0], b[k], b[q]))
                elif len(b) == 1:
                    bm.faces.new((a[k], a[q], b[0]))
                else:
                    bm.faces.new((a[k], a[q], b[q], b[k]))
        if axis == 'x':
            bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
        elif axis == 'y':
            bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(-math.pi / 2, 3, 'X'))
        return self._done(bm, mat, at, rot, bevel, 40)

    def plate(self, pts, t, at=(0, 0, 0), mat='steel', rot=(0, 0, 0), bevel=.002, thin=None):
        """an outline in the y/z plane, given as (z, y), with thickness t along x; thin(z, y) scales the thickness"""
        bm = bmesh.new()
        side = []
        for s in (-1, 1):
            side.append([bm.verts.new((s * t / 2 * (thin(z, y) if thin else 1), y, z)) for z, y in pts])
        n = len(pts)
        for s in side:
            f = bm.faces.new(s)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((side[0][i], side[0][j], side[1][j], side[1][i]))
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
        return self._done(bm, mat, at, rot, bevel, 40)

    def tube(self, pts, r, mat='steel', seg=10, close=False, flat=None, up=(1, 0, 0), bevel=0):
        """a round bar along points; r may be a list; flat: (sx, sy) squash of the section"""
        P = [Vector(p) for p in pts]; n = len(P)
        R = r if isinstance(r, (list, tuple)) else [r] * n
        bm = bmesh.new(); rings = []
        u = Vector(up)
        for i, p in enumerate(P):
            a, b = P[(i - 1) % n] if (i or close) else P[i], P[(i + 1) % n] if (i < n - 1 or close) else P[i]
            d = (b - a).normalized()
            x = (u - d * u.dot(d)).normalized(); y = d.cross(x)
            sx, sy = flat or (1, 1)
            if R[i] < 1e-6:
                rings.append([bm.verts.new(p)])
                continue
            rings.append([bm.verts.new(p + x * (math.cos(k / seg * math.tau) * R[i] * sx) + y * (math.sin(k / seg * math.tau) * R[i] * sy)) for k in range(seg)])
        pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if close else [])
        for a, b in pairs:
            for k in range(seg):
                q = (k + 1) % seg
                if len(a) == 1 and len(b) == 1: continue
                if len(a) == 1: bm.faces.new((a[0], b[q], b[k]))
                elif len(b) == 1: bm.faces.new((a[k], a[q], b[0]))
                else: bm.faces.new((a[k], a[q], b[q], b[k]))
        if not close:
            for e in (rings[0], rings[-1]):
                if len(e) > 2: bm.faces.new(e)
        return self._done(bm, mat, (0, 0, 0), (0, 0, 0), bevel, 50)

    def grid(self, fn, nu, nv, mat='canvas', at=(0, 0, 0), rot=(0, 0, 0), thick=0, close_u=False):
        """a sheet from fn(u, v) → (x, y, z), u and v 0…1"""
        bm = bmesh.new()
        V = [[bm.verts.new(fn(i / nu, j / nv)) for i in range(nu if close_u else nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu):
                k = (i + 1) % nu if close_u else i + 1
                bm.faces.new((V[j][i], V[j][k], V[j + 1][k], V[j + 1][i]))
        if thick:
            g = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
        return self._done(bm, mat, at, rot, 0, 60)

    def ball(self, r, at=(0, 0, 0), mat='steel', seg=20, squash=(1, 1, 1), rot=(0, 0, 0), wob=None):
        bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg // 2), radius=1)
        for v in bm.verts:
            d = v.co.copy(); k = wob(d) if wob else 1
            v.co = Vector((d.x * r * squash[0] * k, d.y * r * squash[1] * k, d.z * r * squash[2] * k))
        return self._done(bm, mat, at, rot, 0, 60)

    def model(self, path, mat=None, turn=None, scale=1, at=(0, 0, 0), keep=None, drop=None):
        """a finished model with its own pictures (glTF or FBX), turned into the game's axes"""
        before = set(bpy.data.objects)
        if path.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=path)
        else: bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        out = []
        M = Matrix.Translation(Vector(at)) @ (turn or Matrix.Identity(4)) @ Matrix.Scale(scale, 4)
        for o in new:
            if o.type != 'MESH' or (keep and not keep(o)) or (drop and drop(o)):
                continue
            me = o.data.copy(); me.transform(M @ o.matrix_world)
            q = bpy.data.objects.new('model', me); bpy.context.scene.collection.objects.link(q)
            for i, s in enumerate(me.materials): me.materials[i] = borrowed(s) if s else material('steel')
            q['sharp'] = 40; out.append(q)
        for o in new:
            bpy.data.objects.remove(o, do_unlink=True)
        self.parts += out
        return out

    # ------------------------------------------------------------ finishing
    def join(self, name, size, near=(), close=.012, finest=.0009):
        """All parts as one, unwrapped for a picture of this size in pixels. near: what the gear lies on, as BVH trees; faces
        that lie on something, `close` metres at most, go; finest: metres that a pixel covers at least."""
        for o in bpy.data.objects: o.select_set(False)
        dg = bpy.context.evaluated_depsgraph_get()
        for o in self.parts:
            me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
            o.modifiers.clear(); o.data = me
            o.select_set(True)
        bpy.context.view_layer.objects.active = self.parts[0]
        # one name for the pictures of borrowed models and for our own unwrapping
        for o in self.parts:
            u = o.data.uv_layers
            if not u: u.new(name='own')
            else: u[0].name = 'own'
            for extra in list(u)[1:]: u.remove(extra)
        if len(self.parts) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = name
        me = o.data
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(38))
        for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
        _soften(me)
        me.uv_layers.new(name='bake'); me.uv_layers.active = me.uv_layers['bake']; me.uv_layers['bake'].active_render = True
        # hundreds of like strips lie on top of each other in one patch per material, everything else gets a place of its own
        shared = [i for i, m in enumerate(me.materials) if m.name.startswith('burlap')]
        ids = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', ids); tied = np.isin(ids, shared)
        bpy.context.tool_settings.mesh_select_mode = (False, False, True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        # what lies on something is never seen, what only hangs in front of it sometimes, and not from afar
        unseen, lies = unwrap.hidden(me, near, close=close); stay = ~lies | tied
        bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.flatnonzero(~stay)], context='FACES'); bm.to_mesh(me); bm.free()
        ids, tied, unseen = ids[stay], tied[stay], unseen[stay]
        spare = unseen.astype(np.float32); a = me.attributes.get('lining')
        if a: inside = np.empty(len(ids), np.int32); a.data.foreach_get('value', inside); spare = np.maximum(spare, inside); me.attributes.remove(a)
        me.attributes.new('_spare', 'FLOAT', 'FACE').data.foreach_set('value', spare.astype(np.float32))
        for some in (~tied & ~unseen, ~tied & unseen):
            if not some.any(): continue
            me.polygons.foreach_set('select', some)
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.006, area_weight=.2, correct_aspect=False)
            bpy.ops.object.mode_set(mode='OBJECT')
        band = 48 * tied.any()
        unwrap.lay_out(me, unseen, size[0], size[1] - band, ~tied, finest=finest)
        if tied.any():
            band /= size[1]
            n = len(me.loops); uv = np.empty(n * 2, np.float32); own = uv.copy(); total = np.empty(len(ids), np.int32); me.polygons.foreach_get('loop_total', total)
            me.uv_layers['bake'].data.foreach_get('uv', uv); me.uv_layers['own'].data.foreach_get('uv', own); uv, own = uv.reshape(-1, 2), own.reshape(-1, 2)
            of = np.repeat(ids, total)
            uv[~np.repeat(tied, total), 1] *= 1 - band
            for k, i in enumerate(shared):
                l = of == i; uv[l, 0] = (k + .03 + .94 * own[l, 0]) / len(shared); uv[l, 1] = 1 - band + .008 + (band - .016) * own[l, 1]
            me.uv_layers['bake'].data.foreach_set('uv', uv.ravel())
        self.parts = [o]
        return o

    def bake(self, o, w, h, samples=3, gather=.65):
        """→ colour (alpha .7 cloth, wood, skin … 1 metal) and normal x, y + roughness, as two pictures"""
        sc = bpy.context.scene
        sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
        if not sc.world: sc.world = bpy.data.worlds.new('w')
        sc.render.bake.margin = 10; sc.render.bake.use_clear = True
        sc.render.bake.normal_space = 'TANGENT'
        for q in bpy.data.objects: q.select_set(q == o)
        bpy.context.view_layer.objects.active = o
        _calm(o, w, h)
        got = {}
        for kind in ('col', 'surf', 'normal', 'ao'):
            img = bpy.data.images.new(kind, w, h, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color'
            for m in o.data.materials:
                nt = m.node_tree; n = nt.nodes['BAKE']; n.image = img; nt.nodes.active = n
                out = nt.nodes['OUT']
                src = nt.nodes['BSDF' if kind in ('normal', 'ao') else 'EMIT']
                nt.links.new(src.outputs[0], out.inputs['Surface'])
                if kind in ('col', 'surf'):
                    nt.links.new(nt.nodes[f'v_{kind}'].outputs[0], nt.nodes['EMIT'].inputs['Color'])
            sc.cycles.samples = {'ao': 20, 'normal': 6}.get(kind, samples)
            bpy.ops.object.bake(type={'normal': 'NORMAL', 'ao': 'AO'}.get(kind, 'EMIT'))
            px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px)
            got[kind] = px.reshape(h, w, 4)[::-1, :, :3].copy()
            bpy.data.images.remove(img)
        col = np.clip(got['col'], 0, 1) * (1 - gather + gather * got['ao'][..., :1])
        srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.power(np.maximum(col, 1e-6), 1 / 2.4) - .055)
        metal = np.clip(got['surf'][..., 1:2], 0, 1)
        c = np.concatenate([srgb, .7 + .3 * metal], -1)
        n = np.concatenate([got['normal'][..., :2], np.clip(got['surf'][..., :1], .05, 1)], -1)
        to = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
        return Image.fromarray(to(c), 'RGBA'), Image.fromarray(to(n), 'RGB')


# ---------------------------------------------------------------- materials
def _image(name, data=True):
    im = bpy.data.images.load(f'{source("POLYHAVEN")}/{name}.webp', check_existing=True)
    if data: im.colorspace_settings.name = 'Non-Color'
    return im


def _soften(me):
    """folded cloth has no hard edges, except at its hem"""
    soft = {i for i, m in enumerate(me.materials) if m.name.startswith(('scarf', 'smock'))}
    if not soft: return
    bm = bmesh.new(); bm.from_mesh(me)
    for e in bm.edges:
        if len(e.link_faces) == 2 and all(f.material_index in soft for f in e.link_faces) and e.calc_face_angle(0) < 1.35: e.smooth = True
    bm.to_mesh(me); bm.free()


def _calm(o, w, h):
    """Relief no finer than the picture: weave and pores that fall between two of its pixels would only be noise in it."""
    me = o.data; me.calc_loop_triangles(); n = len(me.loop_triangles)
    v, uv = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.loops) * 2, np.float32)
    iv, il = np.empty(n * 3, np.int32), np.empty(n * 3, np.int32)
    me.vertices.foreach_get('co', v); me.uv_layers['bake'].data.foreach_get('uv', uv)
    me.loop_triangles.foreach_get('vertices', iv); me.loop_triangles.foreach_get('loops', il)
    p, q = v.reshape(-1, 3)[iv].reshape(-1, 3, 3), (uv.reshape(-1, 2) * (w, h))[il].reshape(-1, 3, 2)
    a, b, c, d = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0], q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    area, seen = np.linalg.norm(np.cross(a, b), axis=1), np.abs(c[:, 0] * d[:, 1] - c[:, 1] * d[:, 0])
    ratio = area / np.maximum(seen, 1e-9); by = np.argsort(ratio); total = np.cumsum(seen[by])
    pixel = math.sqrt(ratio[by[np.searchsorted(total, total[-1] / 2)]])  # metres, for the usual pixel
    for m in me.materials:
        t, k = m.node_tree.nodes.get('HEIGHT'), m.node_tree.nodes.get('PORES')
        if k: k.outputs[0].default_value *= min(1, max(0, (.0016 - pixel) / .0010))
        if not t or t.image.size[0] * pixel * 1.6 <= t['metres']: continue
        side = max(8, int(t['metres'] / pixel / 1.6)); name = f"{t['picture']} {side}"
        if name not in bpy.data.images:
            pic = Image.open(f"{source('POLYHAVEN')}/{t['picture']}.webp").convert('RGB').resize((side, side), Image.BOX)
            px = np.dstack([np.asarray(pic, np.float32)[::-1] / 255, np.ones((side, side), np.float32)])
            bpy.data.images.new(name, side, side).pixels.foreach_set(px.ravel())
        t.image = bpy.data.images[name]


def _base(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    new = nt.nodes.new
    out = new('ShaderNodeOutputMaterial'); out.name = 'OUT'
    b = new('ShaderNodeBsdfDiffuse'); b.name = 'BSDF'
    e = new('ShaderNodeEmission'); e.name = 'EMIT'
    k = new('ShaderNodeTexImage'); k.name = 'BAKE'
    uv = new('ShaderNodeUVMap'); uv.uv_map = 'bake'; nt.links.new(uv.outputs[0], k.inputs[0])
    return m, nt, new


def _value(nt, new, kind, socket):
    r = new('NodeReroute'); r.name = f'v_{kind}'; nt.links.new(socket, r.inputs[0])


def _pair(nt, new, rough, metal):
    c = new('ShaderNodeCombineColor'); nt.links.new(rough, c.inputs[0]); nt.links.new(metal, c.inputs[1]); return c.outputs[0]


class _N:
    """arithmetic on sockets, to keep the graphs below readable"""
    def __init__(self, nt, new): self.nt, self.new = nt, new
    def math(self, op, a, b=0., c=None, clamp=False):
        n = self.new('ShaderNodeMath'); n.operation = op; n.use_clamp = clamp
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: self.nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    def mix(self, a, b, f):
        n = self.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.clamp_factor = True
        for s, v in ((n.inputs[6], a), (n.inputs[7], b), (n.inputs[0], f)):
            if isinstance(v, (int, float)): s.default_value = v
            elif isinstance(v, tuple): s.default_value = (*v, 1)
            else: self.nt.links.new(v, s)
        return n.outputs[2]
    def step(self, v, a, b):
        n = self.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; self.nt.links.new(v, n.inputs[0])
        n.inputs[1].default_value = a; n.inputs[2].default_value = b
        return n.outputs[0]
    def noise(self, scale, detail=4, co=None):
        n = self.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail
        self.nt.links.new(co or self.pos(), n.inputs['Vector'])
        return n.outputs[0]
    def pos(self):
        if not hasattr(self, '_p'): self._p = self.new('ShaderNodeNewGeometry')
        return self._p.outputs['Position']
    def edge(self, r):
        """how much the surface turns within r metres"""
        b = self.new('ShaderNodeBevel'); b.samples = 8; b.inputs[0].default_value = r
        d = self.new('ShaderNodeVectorMath'); d.operation = 'DOT_PRODUCT'
        self.pos(); self.nt.links.new(self._p.outputs['Normal'], d.inputs[0]); self.nt.links.new(b.outputs[0], d.inputs[1])
        return self.math('SUBTRACT', 1., d.outputs['Value'])
    def cave(self, r):
        a = self.new('ShaderNodeAmbientOcclusion'); a.samples = 8; a.inputs['Distance'].default_value = r
        return a.outputs['AO']


_cache = {}


def material(name):
    """`steel`, or `steel#7a2b20` for the same thing in another colour"""
    if name in _cache and _cache[name].name in bpy.data.materials: return _cache[name]
    key, _, tint = name.partition('#')
    s = dict(MATS[key])
    if tint:
        c = [int(tint[i:i + 2], 16) / 255 for i in (0, 2, 4)]
        s['col'] = tuple(v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4 for v in c)
    if s.get('fade'):  # worn cloth goes paler
        s['bare'] = tuple(min(1, v * s['fade'] + .006) for v in s['col'])
    m, nt, new = _base(name); N = _N(nt, new)
    col = s['col']; rough = s['rough']; height = None
    base = None
    if s.get('tex'):
        im = new('ShaderNodeTexImage'); im.image = _image(f"{s['tex']}_diff", False); im.projection = 'BOX'; im.projection_blend = .25
        mp = new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = [1 / s['m']] * 3
        nt.links.new(N.pos(), mp.inputs[0]); nt.links.new(mp.outputs[0], im.inputs[0])
        bw = new('ShaderNodeRGBToBW'); nt.links.new(im.outputs[0], bw.inputs[0])
        px = np.empty(im.image.size[0] * im.image.size[1] * 4, np.float32); im.image.pixels.foreach_get(px)
        mean = float((px.reshape(-1, 4)[::97, :3] ** 2.2).mean())
        lum = N.math('DIVIDE', bw.outputs[0], max(.02, mean))
        k = N.math('ADD', N.math('MULTIPLY', lum, s.get('grain', 1)), 1 - s.get('grain', 1))
        base = N.mix((0, 0, 0), col, N.math('MULTIPLY', k, .5))  # factor .5 = the colour itself after doubling below
        dbl = new('ShaderNodeMix'); dbl.data_type = 'RGBA'; dbl.blend_type = 'ADD'; dbl.inputs[0].default_value = 1
        nt.links.new(base, dbl.inputs[6]); nt.links.new(base, dbl.inputs[7]); base = dbl.outputs[2]
        t = new('ShaderNodeTexImage'); t.name = 'HEIGHT'; t.image = im.image; t.projection = 'BOX'; t.projection_blend = .25
        t['picture'], t['metres'] = f"{s['tex']}_diff", s['m']
        grey = new('ShaderNodeRGBToBW'); nt.links.new(mp.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], grey.inputs[0])
        height = N.math('DIVIDE', grey.outputs[0], max(.02, mean))
    n1 = N.noise(38, 5); n2 = N.noise(9, 4)
    if base is None: base = N.mix(tuple(c * .92 for c in col), tuple(min(1, c * 1.08) for c in col), n2)
    if s.get('veins'):  # pumpkin: paler towards the bottom of the grooves
        base = N.mix(base, tuple(min(1, c * 1.5 + .02) for c in col), N.math('MULTIPLY', N.noise(24, 6), .35))
    rgh = N.math('ADD', rough, N.math('MULTIPLY', N.math('SUBTRACT', n1, .5), s.get('noise', .2)))
    met = float(s.get('metal', 0)); mets = None
    if s.get('wear'):
        w = N.step(N.math('ADD', N.edge(.0035), N.math('MULTIPLY', N.math('SUBTRACT', N.noise(70, 6), .52), .30)), .035, .16)
        scr = N.step(N.noise(160, 2), .72, .8)
        w = N.math('MULTIPLY', N.math('MAXIMUM', w, N.math('MULTIPLY', scr, .25)), s['wear'], clamp=True)
        base = N.mix(base, s['bare'], w)
        rgh = N.math('SUBTRACT', rgh, N.math('MULTIPLY', w, .14))
        if s.get('bare_metal'): mets = N.math('MAXIMUM', met, w)
    dirt = s.get('dirt', .4)
    cav = N.math('MULTIPLY', N.math('SUBTRACT', 1., N.step(N.cave(.02), .25, .95)), dirt, clamp=True)
    base = N.mix(base, (.022, .017, .012), N.math('MULTIPLY', cav, .85))
    rgh = N.math('ADD', rgh, N.math('MULTIPLY', cav, .3), clamp=True)
    if mets is None:
        v = new('ShaderNodeValue'); v.outputs[0].default_value = met; mets = v.outputs[0]
    mets = N.math('MULTIPLY', mets, N.math('SUBTRACT', 1., N.math('MULTIPLY', cav, .8)))
    bv = new('ShaderNodeBevel'); bv.samples = 12; bv.inputs[0].default_value = s.get('round', .0022)
    if s.get('pores'):
        vo = new('ShaderNodeTexVoronoi'); vo.inputs['Scale'].default_value = 420; nt.links.new(N.pos(), vo.inputs['Vector'])
        deep = new('ShaderNodeValue'); deep.name = 'PORES'; deep.outputs[0].default_value = s['pores']
        height = N.math('ADD', N.math('MULTIPLY', vo.outputs[0], deep.outputs[0]), n1)
    bump = new('ShaderNodeBump'); bump.inputs['Strength'].default_value = s.get('bump', .12); bump.inputs['Distance'].default_value = .004
    nt.links.new(height if height is not None else n1, bump.inputs['Height']); nt.links.new(bv.outputs[0], bump.inputs['Normal'])
    nt.links.new(bump.outputs[0], nt.nodes['BSDF'].inputs['Normal'])
    _value(nt, new, 'col', base); _value(nt, new, 'surf', _pair(nt, new, rgh, mets))
    _cache[name] = m
    return m


def borrowed(src):
    """keep the pictures a finished model came with"""
    key = f'borrowed {src.name}'
    if key in _cache and _cache[key].name in bpy.data.materials: return _cache[key]
    m, nt, new = _base(key); N = _N(nt, new)
    p = next((n for n in src.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if src.use_nodes else None

    def trace(sock):
        """image and channel behind a socket"""
        seen = sock
        while seen and seen.is_linked:
            l = seen.links[0]; n = l.from_node
            if n.type == 'TEX_IMAGE': return n.image, None
            if n.type in ('SEPARATE_COLOR', 'SEPRGB'):
                q = n.inputs[0].links[0].from_node if n.inputs[0].is_linked else None
                return (q.image, l.from_socket.name) if q and q.type == 'TEX_IMAGE' else (None, None)
            seen = next((i for i in n.inputs if i.is_linked), None)
        return None, None

    def tex(img, linear):
        t = new('ShaderNodeTexImage'); t.image = img
        if linear: img.colorspace_settings.name = 'Non-Color'
        uv = new('ShaderNodeUVMap'); uv.uv_map = 'own'; nt.links.new(uv.outputs[0], t.inputs[0])
        return t.outputs[0]

    def const(v):
        n = new('ShaderNodeValue'); n.outputs[0].default_value = v; return n.outputs[0]
    ci, _ = trace(p.inputs['Base Color'])
    if ci: col = tex(ci, False)
    else:
        r = new('ShaderNodeRGB'); r.outputs[0].default_value = p.inputs['Base Color'].default_value; col = r.outputs[0]
    vals = {}
    for k, s in (('rough', 'Roughness'), ('metal', 'Metallic')):
        im, ch = trace(p.inputs[s])
        if im:
            sp = new('ShaderNodeSeparateColor'); nt.links.new(tex(im, True), sp.inputs[0]); vals[k] = sp.outputs[ch or ('Green' if k == 'rough' else 'Blue')]
        else: vals[k] = const(p.inputs[s].default_value)
    ni, _ = trace(p.inputs['Normal'])
    if ni:
        nm = new('ShaderNodeNormalMap'); nm.uv_map = 'own'; nt.links.new(tex(ni, True), nm.inputs['Color']); nt.links.new(nm.outputs[0], nt.nodes['BSDF'].inputs['Normal'])
    _value(nt, new, 'col', col); _value(nt, new, 'surf', _pair(nt, new, vals['rough'], vals['metal']))
    _cache[key] = m
    return m
