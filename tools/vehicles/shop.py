"""A body shop on top of Blender: sheet metal with rounded edges, pipes, windows, wheels.

Everything stands in the game's own axes: x to the left, y up, z forward, in metres. A part has a role (body, dark,
glass, tyre ...) instead of a material; the game decides later what colour that is. `lod` 0 is the finest of three.
"""
import base64, gzip, math
import bpy, bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

tau = math.tau
rad = math.radians


def bend(pts, r, n=4, close=False):
    """a line with rounded corners"""
    P = [Vector(p) for p in pts]; out = []
    N = len(P)
    for i, p in enumerate(P):
        if not close and i in (0, N - 1): out.append(p); continue
        a, b = P[i - 1], P[(i + 1) % N]
        u, v = (a - p), (b - p)
        k = min(r, u.length * .45, v.length * .45)
        q0, q1 = p + u.normalized() * k, p + v.normalized() * k
        for j in range(n + 1):
            t = j / n
            out.append(q0 * (1 - t) ** 2 + p * 2 * t * (1 - t) + q1 * t * t)
    return [tuple(p) for p in out]


def arc(cx, cy, r, a0, a1, n):
    """points on a circle, degrees"""
    return [(cx + r * math.cos(rad(a0 + (a1 - a0) * i / n)), cy + r * math.sin(rad(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def soft(w, h, r, n=3):
    """a rectangle with round corners, centred"""
    r = min(r, w / 2 - 1e-4, h / 2 - 1e-4); o = []
    for cx, cy, a in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        o += arc(cx, cy, r, a, a + 90, n)
    return o


class Shop:
    def __init__(self, lod):
        self.lod = lod; self.parts = []; self.M = Matrix.Identity(4); self.both = False; self.count = None

    # ------------------------------------------------------------ frames
    def at(self, x=0, y=0, z=0, ry=0, rx=0, rz=0):
        """with s.at(...): work in a moved and turned frame"""
        s = self
        class F:
            def __enter__(f): f.old = s.M; s.M = s.M @ Matrix.Translation((x, y, z)) @ Euler((rad(rx), rad(ry), rad(rz)), 'ZXY').to_matrix().to_4x4()
            def __exit__(f, *_): s.M = f.old
        return F()

    def sides(self):
        """with s.sides(): everything is made twice, mirrored"""
        s = self
        class F:
            def __enter__(f): f.old = s.both; s.both = True
            def __exit__(f, *_): s.both = f.old
        return F()

    # ------------------------------------------------------------ every part ends here
    def put(self, bm, role, at=(0, 0, 0), rot=(0, 0, 0), bevel=0., seg=2, smooth=38, lod=2, fix=True):
        if self.lod > lod: bm.free(); return
        if fix: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
        T = self.M @ Matrix.Translation(Vector(at)) @ Euler([rad(a) for a in rot], 'ZXY').to_matrix().to_4x4()
        me.transform(T)
        o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
        n = seg if self.lod == 0 else 1 if self.lod == 1 and bevel >= .014 else 0
        if bevel and n:
            m = o.modifiers.new('b', 'BEVEL'); m.width = bevel; m.segments = n; m.limit_method = 'ANGLE'; m.angle_limit = rad(28); m.use_clamp_overlap = True; m.miter_outer = 'MITER_ARC' if n > 1 else 'MITER_SHARP'
        dg = bpy.context.evaluated_depsgraph_get()
        done = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bpy.data.objects.remove(o, do_unlink=True); bpy.data.meshes.remove(me)
        done.polygons.foreach_set('use_smooth', [True] * len(done.polygons))
        done.set_sharp_from_angle(angle=rad(smooth if n or not bevel else 20))
        q = bpy.data.objects.new('q', done); bpy.context.scene.collection.objects.link(q)
        w = q.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 60
        ev = q.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = ev.to_mesh(); me.calc_loop_triangles()
        nv, nl, nt = len(me.vertices), len(me.loops), len(me.loop_triangles)
        co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co)
        vi = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', vi)
        no = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', no)
        tr = np.empty(nt * 3, np.int32); me.loop_triangles.foreach_get('loops', tr)
        P, N = co.reshape(-1, 3)[vi], no.reshape(-1, 3)
        ev.to_mesh_clear(); bpy.data.objects.remove(q, do_unlink=True); bpy.data.meshes.remove(done)
        self.parts.append((role, P, N, tr.reshape(-1, 3)))
        if self.count is not None:  # who makes how many triangles
            import sys
            f = sys._getframe(1)
            while f.f_code.co_filename.endswith('shop.py'): f = f.f_back
            k = (f.f_lineno, role); self.count[k] = self.count.get(k, 0) + len(tr) // 3 * (2 if self.both else 1)
        if self.both:
            f = np.array([-1, 1, 1], np.float32)
            self.parts.append((role, P * f, N * f, tr.reshape(-1, 3)[:, ::-1]))

    # ------------------------------------------------------------ shapes
    def box(self, size, at=(0, 0, 0), role='body', rot=(0, 0, 0), bevel=.008, seg=1, lod=2, taper=None):
        """taper: (x, z) scale at the top"""
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = v.co.y > 0
            v.co = Vector((v.co.x * size[0] * (taper[0] if taper and k else 1), v.co.y * size[1], v.co.z * size[2] * (taper[1] if taper and k else 1)))
        self.put(bm, role, at, rot, min(bevel, min(size) * .32), seg, lod=lod)

    def prism(self, out, x0, x1, role='body', bevel=.02, seg=2, lod=2, wide=None, at=(0, 0, 0), rot=(0, 0, 0), smooth=38):
        """a side view (z, y) pushed across from x0 to x1. wide(z, y): scales x there"""
        bm = bmesh.new(); w = wide or (lambda z, y: 1)
        A = [bm.verts.new((x0 * w(z, y), y, z)) for z, y in out]; B = [bm.verts.new((x1 * w(z, y), y, z)) for z, y in out]
        n = len(out); caps = [bm.faces.new(A), bm.faces.new(B[::-1])]
        for i in range(n):
            j = (i + 1) % n; bm.faces.new((A[i], B[i], B[j], A[j]))
        self.put(bm, role, at, rot, bevel, seg, lod=lod, smooth=smooth)

    def strip(self, path, x0, x1, t=.02, role='body2', bevel=.006, seg=1, lod=2):
        """sheet metal bent along a side view (z, y), t thick, from x0 to x1"""
        out = []; n = len(path)
        for i, (z, y) in enumerate(path):
            a, b = path[max(0, i - 1)], path[min(n - 1, i + 1)]; d = math.hypot(b[0] - a[0], b[1] - a[1]) or 1
            out.append((z - (b[1] - a[1]) / d * t, y + (b[0] - a[0]) / d * t))
        self.prism(list(path) + out[::-1], x0, x1, role, bevel, seg, lod=lod)

    def plate(self, out, t, at=(0, 0, 0), role='body', rot=(0, 0, 0), bevel=.005, seg=1, lod=2, hole=None):
        """a front view (x, y) of thickness t, from z = 0 to z = t. hole: another outline cut out of it, same number of points"""
        bm = bmesh.new()
        def ring(o, z): return [bm.verts.new((x, y, z)) for x, y in o]
        a, b = ring(out, 0), ring(out, t); n = len(out)
        for i in range(n):
            j = (i + 1) % n; bm.faces.new((a[i], a[j], b[j], b[i]))
        if hole:
            c, d = ring(hole, 0), ring(hole, t)
            for i in range(n):
                j = (i + 1) % n
                bm.faces.new((c[j], c[i], d[i], d[j])); bm.faces.new((b[i], b[j], d[j], d[i])); bm.faces.new((a[j], a[i], c[i], c[j]))
        else:
            bm.faces.new(a[::-1]); bm.faces.new(b)
        self.put(bm, role, at, rot, bevel, seg, lod=lod)

    def loft(self, secs, role='body', bevel=.02, seg=2, lod=2, caps=True, smooth=38):
        """cross-sections along z, back to front: (z, [(x, y) from the keel round to the middle of the roof]); mirrored"""
        bm = bmesh.new(); rows = []
        for z, h in secs:
            full = list(h) + [(-x, y) for x, y in reversed(h) if abs(x) > 1e-5]
            rows.append([bm.verts.new((x, y, z)) for x, y in full])
        n = len(rows[0])
        for a, b in zip(rows, rows[1:]):
            for i in range(n):
                j = (i + 1) % n; bm.faces.new((a[i], a[j], b[j], b[i]))
        if caps: bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
        bmesh.ops.dissolve_limit(bm, angle_limit=rad(.4), verts=bm.verts, edges=bm.edges)
        self.put(bm, role, bevel=bevel, seg=seg, lod=lod, smooth=smooth)

    def rings(self, rows, role='body', bevel=.02, seg=2, lod=2, caps=True, smooth=38, at=(0, 0, 0), rot=(0, 0, 0)):
        """closed outlines of equally many points, one after the other"""
        bm = bmesh.new(); V = [[bm.verts.new(p) for p in r] for r in rows]; n = len(V[0])
        for a, b in zip(V, V[1:]):
            for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
        if caps: bm.faces.new(V[0][::-1]); bm.faces.new(V[-1])
        self.put(bm, role, at, rot, bevel, seg, lod=lod, smooth=smooth)

    def stack(self, secs, role='body', **o):
        """plans one above the other: (y, [(x, z) from the front round the left side to the back]); mirrored"""
        self.rings([[(x, y, z) for x, z in h] + [(-x, y, z) for x, z in reversed(h) if abs(x) > 1e-5] for y, h in secs], role, **o)

    def lathe(self, prof, at=(0, 0, 0), role='dark', axis='y', seg=20, rot=(0, 0, 0), lod=2, smooth=38, cap=False):
        """(radius, distance along the axis) from one end to the other"""
        n = max(5, [seg, round(seg * .6), round(seg * .36)][self.lod])
        bm = bmesh.new(); rings = []
        for r, h in prof:
            if r < 1e-5: rings.append([bm.verts.new((0, h, 0))])
            else: rings.append([bm.verts.new((r * math.sin(k / n * tau), h, r * math.cos(k / n * tau))) for k in range(n)])
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                q = (k + 1) % n
                if len(a) == 1 and len(b) == 1: continue
                if len(a) == 1: bm.faces.new((a[0], b[q], b[k]))
                elif len(b) == 1: bm.faces.new((a[k], a[q], b[0]))
                else: bm.faces.new((a[k], a[q], b[q], b[k]))
        if cap:
            for e in (rings[0], rings[-1]):
                if len(e) > 2: bm.faces.new(e)
        T = {'y': (0, 0, 0), 'x': (0, 0, -90), 'z': (90, 0, 0)}[axis]
        bmesh.ops.transform(bm, matrix=Euler([rad(a) for a in T], 'XYZ').to_matrix().to_4x4(), verts=bm.verts)
        self.put(bm, role, at, rot, lod=lod, smooth=smooth, fix=len(rings[0]) == 1 or cap)

    def cyl(self, r, a, b, role='dark', seg=16, lod=2, edge=0., r2=None):
        """a round bar from a to b with chamfered ends"""
        A, B = Vector(a), Vector(b); d = B - A; L = d.length; e = min(edge, L * .3, r * .5); q = r if r2 is None else r2
        prof = [(0, 0), (r - e, 0), (r, e), (q, L - e), (q - e, L), (0, L)] if e else [(0, 0), (r, 0), (q, L), (0, L)]
        R = d.normalized().rotation_difference(Vector((0, 1, 0))).inverted().to_matrix().to_4x4()
        old = self.M; self.M = self.M @ Matrix.Translation(A) @ R
        self.lathe(prof, role=role, seg=seg, lod=lod); self.M = old

    def tube(self, pts, r, role='dark', seg=8, lod=2, close=False, flat=None):
        """a pipe along points"""
        n = max(3, [seg, 5, 3][self.lod]); P = [Vector(p) for p in pts]; N = len(P)
        if self.lod and N > 6: P = [p for i, p in enumerate(P) if i % (2 * self.lod) == 0 or (not close and i == N - 1)]; N = len(P)
        bm = bmesh.new(); rings = []; u = None
        for i, p in enumerate(P):
            a, b = P[i - 1] if (i or close) else p, P[(i + 1) % N] if (i < N - 1 or close) else p
            d = (b - a).normalized()
            if u is None: u = Vector((1, 0, 0)) if abs(d.x) < .8 else Vector((0, 1, 0))
            u = (u - d * u.dot(d)).normalized(); w = d.cross(u); fx, fy = flat or (1, 1)
            rings.append([bm.verts.new(p + u * (math.cos(k / n * tau) * r * fx) + w * (math.sin(k / n * tau) * r * fy)) for k in range(n)])
        for a, b in list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if close else []):
            for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
        if not close: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        self.put(bm, role, lod=lod, smooth=62)

    def sheet(self, fn, nu, nv, role='canvas', lod=2, thick=0., smooth=60):
        """a surface from fn(u, v), both 0 to 1"""
        d = [1, 2, 3][self.lod]; nu, nv = max(2, round(nu / d)), max(2, round(nv / d))
        bm = bmesh.new(); V = [[bm.verts.new(fn(i / nu, j / nv)) for i in range(nu + 1)] for j in range(nv + 1)]
        for j in range(nv):
            for i in range(nu): bm.faces.new((V[j][i], V[j][i + 1], V[j + 1][i + 1], V[j + 1][i]))
        if thick: bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
        self.put(bm, role, lod=lod, smooth=smooth, fix=bool(thick))

    def ball(self, r, at, role='dark', seg=12, lod=2, squash=(1, 1, 1)):
        n = max(6, [seg, 8, 6][self.lod]); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=max(4, n // 2), radius=r)
        for v in bm.verts: v.co = Vector((v.co.x * squash[0], v.co.z * squash[1], v.co.y * squash[2]))
        self.put(bm, role, at, lod=lod, smooth=80)

    def model(self, path, T, roles, keep=None, thin=(1, .5, .3), bevel=0.):
        """a finished model from a file: T turns it into our axes, roles names each material's part, keep(material, centre) picks faces"""
        old = set(bpy.data.objects); bpy.ops.import_scene.fbx(filepath=path)
        new = [o for o in bpy.data.objects if o not in old]
        for o in new:
            if o.type != 'MESH': continue
            for i, m in enumerate(o.data.materials):
                role = roles.get(m.name)
                if not role: continue
                bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(T @ o.matrix_world)
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != i or (keep and not keep(role, f.calc_center_median()))], context='FACES')
                if not bm.faces: bm.free(); continue
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0008)
                k = thin[self.lod]
                if k < 1:
                    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); q = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(q)
                    d = q.modifiers.new('d', 'DECIMATE'); d.ratio = k; ev = q.evaluated_get(bpy.context.evaluated_depsgraph_get())
                    bm = bmesh.new(); bm.from_mesh(ev.to_mesh()); bpy.data.objects.remove(q, do_unlink=True)
                self.put(bm, role, bevel=bevel if role == 'body' else 0, seg=1, fix=False)
        for o in new: bpy.data.objects.remove(o, do_unlink=True)

    # ------------------------------------------------------------ things that every vehicle has
    def bolts(self, pts, r=.011, h=.009, role='dark', axis='y'):
        for p in pts: self.lathe([(r, 0), (r * .92, h), (0, h * 1.05)], p, role, axis, 6, lod=0, smooth=20)

    def pane(self, out, at, rot=(0, 0, 0), seal=.022, deep=.014, proud=.012, frame='rubber', glass='glass', lod=2, k=None):
        """a window lying on a surface: outline (x, y), facing +z. `k` scales the hole"""
        cx = sum(p[0] for p in out) / len(out); cy = sum(p[1] for p in out) / len(out)
        w = max(p[0] for p in out) - min(p[0] for p in out); h = max(p[1] for p in out) - min(p[1] for p in out)
        kx, ky = 1 - 2 * seal / w, 1 - 2 * seal / h
        hole = [(cx + (x - cx) * kx, cy + (y - cy) * ky) for x, y in out]
        self.plate(out, proud + .01, at=at, role=frame, rot=rot, bevel=.005, lod=min(lod, 1), hole=hole) if self.lod < 2 else None
        o = out if self.lod == 2 else hole
        bm = bmesh.new(); bm.faces.new([bm.verts.new((x, y, proud + .012 - deep)) for x, y in o])
        self.put(bm, glass, at, rot, fix=False, lod=lod)

    def slats(self, w, h, n, at, role='body', rot=(0, 0, 0), deep=.03, tilt=35, back='black', t=.006):
        """louvres in front of a dark opening"""
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            self.box((w, h, .004), (0, 0, .002), back, bevel=0)
            if self.lod < 2:
                for i in range(n): self.box((w, h / n * .92, t), (0, -h / 2 + (i + .5) * h / n, deep * .45), role, rot=(-tilt, 0, 0), bevel=.002, lod=1)

    def handle(self, at, rot=(0, 0, 0), l=.14, role='dark'):
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            self.box((l + .03, .05, .008), (0, 0, .004), role, bevel=.003, lod=0)
            self.tube(bend([(-l / 2, 0, 0), (-l / 2, 0, .035), (l / 2, 0, .035), (l / 2, 0, 0)], .018, 3), .0075, role, 6, lod=0)

    def grab(self, a, b, out=(0, 0, .05), r=.009, role='dark', lod=1):
        """a bar to hold on to, standing off by `out`"""
        A, B, O = Vector(a), Vector(b), Vector(out)
        self.tube(bend([A, A + O, B + O, B], .03, 3), r, role, 6, lod=lod)

    def hinge(self, at, rot=(0, 0, 0), l=.1, r=.012, role='dark', leaf=.05):
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            self.cyl(r, (0, -l / 2, r * .7), (0, l / 2, r * .7), role, 7, lod=0)
            self.box((leaf * 2, l * .8, .009), (0, 0, .003), role, bevel=0, lod=0)

    def lamp(self, at, r=.09, rot=(0, 0, 0), glass='lamp', ring='dark', deep=.05, cage=False):
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            big = r > .06; n = 20 if big else 12
            self.lathe([(r * 1.08, -deep), (r * 1.16, .010), (r * 1.09, .02), (r * .97, .004)], role=ring, axis='z', seg=n, lod=1)
            self.lathe([(r * 1.0, .004), (r * .6, .020), (0, .025)] if big else [(r, .004), (0, .02)], role=glass, axis='z', seg=n, smooth=80)
            if cage:
                for x in (-.45, .45): self.tube([(x * r * 2, -r * 1.2, .01), (x * r * 2, -r * .9, .055), (x * r * 2, r * .9, .055), (x * r * 2, r * 1.2, .01)], .006, 'dark', 4, lod=0)
                for y in (-.45, .45): self.tube([(-r * 1.2, y * r * 2, .055), (r * 1.2, y * r * 2, .055)], .006, 'dark', 4, lod=0)

    def mirror(self, at, arm, size=(.17, .30), role='dark', turn=0):
        """on two bars, from the point `at` on the body to the mirror at `arm`"""
        a, b = Vector(at), Vector(arm)
        for dy in (.10, -.10): self.tube(bend([a + Vector((0, dy, 0)), Vector((a.x + (b.x - a.x) * .75, a.y + dy, a.z + (b.z - a.z) * .4)), b + Vector((0, dy, 0))], .05, 3), .009, role, 6, lod=1)
        with self.at(*arm, ry=turn):
            self.plate(soft(*size, .03), .045, (0, 0, -.02), role, bevel=.012, seg=2)
            if self.lod < 2:
                bm = bmesh.new(); bm.faces.new([bm.verts.new((-x, y, -.0215)) for x, y in soft(size[0] - .03, size[1] - .03, .02)]); self.put(bm, 'mirror', fix=False)

    def antenna(self, at, h=2.2, lean=4, role='dark'):
        with self.at(*at, rx=-lean):
            self.lathe([(.045, 0), (.045, .02), (.026, .035), (.024, .09), (0, .09)], role=role, seg=12, lod=1)
            if self.lod == 0: self.tube([(.017 * math.cos(i * 1.2), .09 + i * .004, .017 * math.sin(i * 1.2)) for i in range(26)], .005, 'steel', 4, lod=0)
            f = 1.7 if self.lod else 1.15  # thicker from far away, or it would break up into dashes
            self.cyl(.009 * f, (0, .1, 0), (0, h * .55, 0), role, 6, lod=1)
            self.cyl(.0062 * f, (0, h * .55, 0), (0, h, -.02), role, 5, lod=1)

    def can(self, at, ry=0, role='body2'):
        """a jerrycan"""
        with self.at(*at, ry=ry):
            self.plate(soft(.34, .46, .05), .15, (0, .24, -.075), role, bevel=.02, seg=2)
            for s in (-1, 1): self.tube([(s * .12, .10, .078), (-s * .12, .37, .078)], .012, role, 5, lod=0, flat=(1, .6))
            for x in (-.05, 0, .05): self.tube(bend([(.02, .45, x), (.02, .505, x), (-.14, .505, x), (-.14, .45, x)], .02, 2), .008, role, 5, lod=0)
            self.cyl(.028, (.11, .455, 0), (.13, .50, 0), role, 10, lod=1)

    def spade(self, at, rot=(0, 0, 0)):
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            self.cyl(.016, (0, 0, -.55), (0, 0, .32), 'wood', 8, lod=1)
            self.box((.13, .025, .025), (0, 0, -.56), 'wood', bevel=.008, lod=0)
            self.sheet(lambda u, v: ((u - .5) * .21 * (1 - .25 * v * v), .012 - .03 * math.sin(u * math.pi), .32 + v * .27), 6, 4, 'dark', lod=1, thick=.004)
            for z in (-.35, .15): self.box((.05, .012, .03), (0, .016, z), 'dark', bevel=.003, lod=0)

    def eye(self, at, rot=(0, 0, 0), r=.045, t=.014, role='dark', lod=1):
        """a shackle or lifting eye standing on a surface"""
        with self.at(*at, ry=rot[1], rx=rot[0], rz=rot[2]):
            self.tube([(r * math.cos(a), r * .6 + r * math.sin(a), 0) for a in np.linspace(-.6, math.pi + .6, 12)], t, role, 6, lod=lod)

    def strap(self, pts, w=.045, role='canvas2', t=.004, lod=1):
        self.tube(pts, w / 2, role, 4, lod=lod, flat=(1, t / w * 2))

    def wheel(self, x, y, z, r, w, rim='body', turn=0, lugs=20, hub=1.):
        """a cross-country tyre on a dished rim; the outside looks away from the middle"""
        s = 1 if x >= 0 else -1; L = self.lod
        with self.at(x, y, z, ry=turn + (90 if s > 0 else -90)):
            # here +z looks outwards
            if L == 0: prof = [(q * r, h * w) for q, h in ((.60, -.36), (.68, -.485), (.92, -.47), (.955, -.41), (.958, .41), (.945, .455), (.89, .49), (.78, .505), (.66, .485), (.60, .43), (.585, .36))]
            elif L == 1: prof = [(q * r, h * w) for q, h in ((.60, -.36), (.70, -.5), (.985, -.42), (.985, .42), (.90, .49), (.70, .5), (.585, .40))]
            else: prof = [(q * r, h * w) for q, h in ((.60, -.44), (1, -.46), (1, .46), (.585, .44))]
            self.lathe(prof, role='tyre', axis='z', seg=26 if L == 0 else 30, smooth=50)
            if L == 0:
                bm = bmesh.new()
                for i in range(lugs):
                    for e in (-1, 1):
                        a = (i + (.5 if e > 0 else 0)) / lugs * tau; d = tau / lugs * .30; tilt = .55 * tau / lugs * e
                        # a lug from the middle over the shoulder down the side: (along the axle, radius, twist, half width)
                        path = [(.02, 1.0, 0, .8), (.44, 1.0, .85, 1.05), (.513, .90, 1.0, .9)]; inner = [(.02, .95), (.43, .94), (.495, .88)]
                        up, dn = [], []
                        for (h, q, tw, hw), (h2, q2) in zip(path, inner):
                            for lst, hh, qq in ((up, h, q), (dn, h2, q2)):
                                lst.append([bm.verts.new((r * qq * math.cos(a + tilt * tw + g * d * hw), r * qq * math.sin(a + tilt * tw + g * d * hw), e * hh * w)) for g in (-1, 1)])
                        for q in range(2):
                            bm.faces.new((up[q][0], up[q][1], up[q + 1][1], up[q + 1][0]))
                            for g in (0, 1): bm.faces.new((up[q][g], up[q + 1][g], dn[q + 1][g], dn[q][g]))
                        bm.faces.new((up[0][0], up[0][1], dn[0][1], dn[0][0]))
                self.put(bm, 'tyre', smooth=30)
            # rim: lip, well, disc, hub
            R = r * .60
            if L == 2: self.lathe([(R * 1.0, .42 * w), (R * .84, .16 * w), (R * .40, .25 * w), (0, .36 * w)], role=rim, axis='z', seg=26); return
            self.lathe([(R * 1.0, .40 * w), (R * 1.01, .45 * w), (R * .94, .44 * w), (R * .90, .20 * w), (R * .82, .14 * w), (R * .60, .20 * w), (R * .36, .26 * w)] if L == 0 else [(R * 1.01, .44 * w), (R * .92, .42 * w), (R * .84, .14 * w), (R * .36, .26 * w)], role=rim, axis='z', seg=24, smooth=40)
            self.lathe([(R * .37, .22 * w), (R * .35, .32 * w), (R * .24, .34 * w), (R * .22, (.36 + .11 * hub) * w), (0, (.38 + .11 * hub) * w)], role='dark', axis='z', seg=16, smooth=36)
            self.lathe([(R * .92, -.40 * w), (R * .88, .16 * w)], role='black', axis='z', seg=16, lod=0)
            if L == 0:
                for i in range(8):
                    a = i / 8 * tau; self.lathe([(.017, 0), (.016, .018), (0, .020)], (R * .52 * math.cos(a), R * .52 * math.sin(a), .222 * w), 'dark', 'z', 6, smooth=20)
                for i in range(6):
                    a = (i + .5) / 6 * tau; self.lathe([(.032, 0), (0, .001)], (R * .72 * math.cos(a), R * .72 * math.sin(a), .176 * w), 'black', 'z', 9)
            self.lathe([(0, -.30 * w), (R * 1.01, -.36 * w)], role='dark', axis='z', seg=26 if L == 0 else 30, lod=1)

    def mg(self, shield=None):
        """a heavy machine gun on its cradle, muzzle to +z, trunnion at the origin"""
        self.box((.10, .13, .46), (0, .02, -.16), 'gun', bevel=.010)
        self.box((.115, .035, .38), (0, .098, -.18), 'gun', bevel=.008, lod=1)
        self.box((.06, .06, .10), (0, .0, -.43), 'gun', bevel=.01, lod=1)
        for s in (-1, 1):
            self.cyl(.012, (s * .045, -.045, -.46), (s * .045, .075, -.50), 'gun', 8, lod=1); self.box((.016, .012, .10), (s * .045, .015, -.42), 'gun', bevel=.003, lod=0)
        self.cyl(.038, (0, .03, .07), (0, .03, .40), 'gun', 12, edge=.008)
        for i in range(6): self.box((.079, .012, .022), (0, .03, .12 + i * .045), 'black', bevel=0, lod=0)
        self.cyl(.0205, (0, .03, .40), (0, .03, 1.05), 'gun', 10); self.lathe([(.022, 0), (.034, .02), (.034, .09), (.026, .11), (.014, .11)], (0, .03, 1.03), 'gun', 'z', 12, lod=1)
        self.box((.008, .05, .012), (0, .15, .02), 'gun', bevel=.002, lod=0); self.box((.03, .035, .012), (0, .135, -.30), 'gun', bevel=.002, lod=0)
        # ammunition
        self.box((.17, .19, .30), (.17, -.055, -.13), 'body2', bevel=.008, lod=1); self.box((.18, .015, .31), (.17, .045, -.13), 'body2', bevel=.004, lod=0)
        if self.lod == 0:
            for i in range(9):
                t = i / 8; self.cyl(.0075, (.155 - t * .10, .055 + math.sin(t * math.pi) * .035, -.21), (.155 - t * .10, .055 + math.sin(t * math.pi) * .035, -.08), 'brass', 6)
        self.box((.14, .05, .30), (0, -.075, -.10), 'dark', bevel=.008, lod=1); self.cyl(.032, (0, -.34, -.08), (0, -.08, -.08), 'dark', 12)
        if shield:
            for s in (-1, 1): self.plate([(0, -.22), (.29, -.18), (.34, .04), (.27, .31), (0, .34)] if s > 0 else [(-.29, -.18), (0, -.22), (0, .34), (-.27, .31), (-.34, .04)], .012, (s * .055, -.02, .16), shield, rot=(0, s * 14, 0), bevel=.004)

    # ------------------------------------------------------------ out
    def data(self):
        """→ {role: (corners × 6 floats, triangles)}, welded"""
        out = {}
        for role in sorted({p[0] for p in self.parts}):
            P, N, T, n = [], [], [], 0
            for r, p, q, t in self.parts:
                if r != role: continue
                P.append(p); N.append(q); T.append(t + n); n += len(p)
            P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
            key = np.concatenate([np.round(P * 1000), np.round(N * 126)], 1).astype(np.int32)
            uni, inv = np.unique(key, axis=0, return_inverse=True); T = inv.reshape(-1)[T]
            T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
            out[role] = (uni, T)
        return out


def pack(lods):
    """one string per model: base64 of gzip of, for every level and part, int16 positions in mm, int8 normals and uint16 triangles"""
    head, raw = [], b''
    for d in lods:
        h = {}
        for role, (v, t) in d.items():
            assert len(v) < 65536, (role, len(v))
            h[role] = [len(v), len(t)]
            for a in (v[:, :3].T.astype('<i2'), v[:, 3:].T.astype(np.int8), t.astype('<u2')):
                b = a.tobytes(); raw += b + b'\0' * (len(b) % 2)
        head.append(h)
    return dict(lods=head, z=base64.b64encode(gzip.compress(raw, 9, mtime=0)).decode())
