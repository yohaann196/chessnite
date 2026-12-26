"""Shared helpers for the Blender (bpy) asset scripts.

RAW  : folder holding the unpacked source packs (see tools/README.md)
OUT  : public/assets
"""
import math, os
import bpy, bmesh
from mathutils import Matrix, Vector

RAW = os.environ.get('CHESSNITE_RAW', '')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets')
TMP = os.environ.get('CHESSNITE_TMP', os.path.join(RAW, '..', 'tmp'))
os.makedirs(TMP, exist_ok=True)

# Material slots understood by src/actors/pieceMaterial.ts
TEX, SKIN, HEAD, CLOTH_A, CLOTH_B, LEATHER, METAL, CAPE, ACCENT = range(9)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    for o in list(new):
        if o.name.startswith('Icosphere'):
            bpy.data.objects.remove(o, do_unlink=True); new.remove(o)
    return new


def select_only(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def apply_transform(o):
    select_only(o)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def float_attr(me, name, value=None):
    a = me.attributes.get(name) or me.attributes.new(name, 'FLOAT', 'POINT')
    if value is not None:
        a.data.foreach_set('value', [float(value)] * len(me.vertices))
    return a


def new_object(name, verts, faces, smooth=True, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    uv = me.uv_layers.new(name='UVMap')
    if uvs:
        for p in me.polygons:
            for li in p.loop_indices:
                uv.data[li].uv = uvs[me.loops[li].vertex_index]
    return o


def lathe(name, profile, segments=28, start=0.0, sweep=math.tau, sx=1.0, sy=1.0, wave=None, thickness=0.0):
    """Revolve (radius, height) points around z. Chess pieces are turned on a lathe, so most trim is too."""
    closed = abs(sweep - math.tau) < 1e-5
    cols = segments if closed else segments + 1
    verts, uvs, faces = [], [], []
    for i, (r, z) in enumerate(profile):
        for j in range(cols):
            a = start + sweep * j / segments
            rr = r * (1 + (wave(a, i / max(1, len(profile) - 1)) if wave else 0))
            verts.append((math.sin(a) * rr * sx, -math.cos(a) * rr * sy, z))
            uvs.append((j / segments, i / max(1, len(profile) - 1)))
    for i in range(len(profile) - 1):
        for j in range(segments):
            a, b = i * cols + j, i * cols + (j + 1) % cols
            faces.append((a, b, b + cols, a + cols))
    o = new_object(name, verts, faces, uvs=uvs)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()
    if thickness:
        m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = thickness; m.offset = 0
        select_only(o); bpy.ops.object.modifier_apply(modifier='s')
    return o


def box(name, size, center=(0, 0, 0), bevel=0.0, segments=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0] + center[0], v.co.y * size[1] + center[1], v.co.z * size[2] + center[2]))
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segments, affect='EDGES', profile=0.7)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        p.use_smooth = True
    return o


def sphere(name, r, center=(0, 0, 0), scale=(1, 1, 1), u=20, v=12):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
    for w in bm.verts:
        w.co = Vector((w.co.x * scale[0] + center[0], w.co.y * scale[1] + center[1], w.co.z * scale[2] + center[2]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        p.use_smooth = True
    return o


def transform(o, m):
    o.data.transform(m)
    if m.determinant() < 0:
        o.data.flip_normals()
    o.data.update()
    return o


def decimate(o, ratio):
    if ratio >= 1:
        return o
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    select_only(o); bpy.ops.object.modifier_apply(modifier='d')
    return o


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def join(name, objs):
    select_only(*objs)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    return o


def smooth_by_angle(o, deg=42):
    for p in o.data.polygons:
        p.use_smooth = True
    o.data.set_sharp_from_angle(angle=math.radians(deg))


def export_glb(path, objs, skins=False, animations=False):
    select_only(*objs)
    bpy.ops.export_scene.gltf(
        filepath=path, use_selection=True, export_attributes=True, export_skins=skins,
        export_animations=animations, export_apply=False, export_materials='EXPORT', export_yup=True,
        export_tangents=False, export_def_bones=False, export_morph=False)
