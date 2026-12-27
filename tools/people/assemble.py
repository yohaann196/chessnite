"""Builds the raw model and texture atlas of each look:  python assemble.py <rocketbox-repo> <out-dir> <look...>

Run it with Blender's Python (the `bpy` package). pack.mjs turns the result into what the game loads.
"""
import os, sys
import bpy
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import rocketbox as rb
from looks import LOOKS

ATLAS = (1792, 1024)
#               x, y from the top, w, h
BODY, HEAD = (0, 0, 1024, 1024), (1024, 0, 768, 768)
LOW = (1024, 768, 768, 256)
HALF_A, HALF_B = (1024, 768, 256, 256), (1280, 768, 512, 256)


def rects(kinds):
    """Where each source texture goes. The strip under the head is shared by hair, helmets, belts and own gear."""
    out = {'body': BODY, 'head': HEAD}
    rest = [k for k in kinds if k not in out]
    if len(rest) == 1:
        out[rest[0]] = LOW if rest[0] != 'opacity' else HALF_A
    elif len(rest) == 2:
        rest.sort(key=lambda k: {'opacity': 0, 'helmet': 0, 'hat': 0}.get(k, 1))
        out[rest[0]], out[rest[1]] = HALF_A, HALF_B
    elif len(rest) > 2:
        w = 768 // len(rest)
        for i, k in enumerate(sorted(rest)):
            out[k] = (1024 + i * w, 768, w, 256)
    return out


def rough(spec, k):
    s = np.asarray(spec.convert('L'), np.float32) / 255
    r = 0.96 - 0.92 * np.sqrt(np.clip(s, 0, 1))
    if k == 'head':  # wet eyes
        h, w = r.shape
        r[int(h * .84):, int(w * .19):int(w * .36)] = .12
    return np.clip(r, .16, .95)


def paste(dst, src, r, resample=Image.LANCZOS):
    dst.paste(src.resize((r[2], r[3]), resample), (r[0], r[1]))


def person(root, look):
    """One body as a single mesh plus three atlas images (colour with alpha/metal, normal, roughness)."""
    arm, mesh, folder = rb.load(root, look['avatar'])
    drop = set(look.get('drop', ()))
    kinds = [rb.kind(m.name) for m in mesh.data.materials]
    if drop:
        import bmesh
        bm = bmesh.new(); bm.from_mesh(mesh.data)
        bad = [f for f in bm.faces if kinds[f.material_index][0] in drop]
        bmesh.ops.delete(bm, geom=bad, context='FACES')
        bm.to_mesh(mesh.data); bm.free()
    used = [k for k, _ in kinds if k not in drop]
    if look.get('gear'):
        used.append('gear')
    where = rects(used)
    col = Image.new('RGBA', ATLAS, (0, 0, 0, 0))
    nor = Image.new('RGB', ATLAS, (128, 128, 255))
    rgh = Image.new('L', ATLAS, 215)
    for k, base in kinds:
        if k in drop:
            continue
        r = where[k]
        c = rb.tga(rb.find(folder, base, 'color'), 'RGBA')
        if k != 'opacity':
            c.putalpha(255)
        for fix in look.get('paint', ()):
            c = fix(k, c)
        a = np.asarray(c).astype(np.float32)
        # alpha: under .4 is a hole, .7 is solid, above .75 is metal
        a[..., 3] = a[..., 3] * .7
        n = rb.find(folder, base, 'normal')
        s = rb.find(folder, base, 'specular')
        ro = rough(Image.open(s), k) if s else np.full((c.height, c.width), .8, np.float32)
        for fix in look.get('surface', ()):
            a, ro = fix(k, a, ro)
        ci = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
        # resize colour and alpha apart, or the black behind hair bleeds in
        rgb = ci.convert('RGB').resize((r[2], r[3]), Image.LANCZOS)
        al = ci.getchannel('A').resize((r[2], r[3]), Image.LANCZOS)
        rgb.putalpha(al)
        col.paste(rgb, (r[0], r[1]))
        if n:
            paste(nor, Image.open(n).convert('RGB'), r)
        paste(rgh, Image.fromarray((ro * 255).astype(np.uint8), 'L'), r)
    # move the uvs into the atlas
    me = mesh.data
    nl = len(me.loops)
    uv = np.empty(nl * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi)
    tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot)
    lm = np.repeat(mi, tot)
    W, H = ATLAS
    for i, (k, _) in enumerate(kinds):
        if k in drop:
            continue
        x, y, w, h = where[k]
        sel = lm == i
        uv[sel, 0] = (x + uv[sel, 0] * w) / W
        uv[sel, 1] = 1 - (y + (1 - uv[sel, 1]) * h) / H
    me.uv_layers[0].data.foreach_set('uv', uv.ravel())
    me.uv_layers[0].name = 'UVMap'
    # which part a vertex belongs to (tints) and how much it swings (capes)
    part = me.attributes.new('_part', 'FLOAT', 'POINT')
    pv = np.zeros(len(me.vertices), np.float32)
    lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
    ids = {'body': 1, 'head': 2, 'opacity': 3}
    for i, (k, _) in enumerate(kinds):
        pv[lv[lm == i]] = ids.get(k, 4)
    part.data.foreach_set('value', pv)
    me.attributes.new('_sway', 'FLOAT', 'POINT')
    me.materials.clear()
    me.materials.append(bpy.data.materials.new('person'))
    me.polygons.foreach_set('material_index', np.zeros(len(me.polygons), np.int32))
    mesh.name = 'body'
    return arm, mesh, where, (col, nor, rgh)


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
        look = LOOKS[name]
        rb.reset()
        arm, mesh, where, atlas = person(root, look)
        for make in look.get('gear', ()):
            atlas = make(arm, mesh, where, atlas) or atlas
        finish(out, name, arm, mesh, atlas)
        me = mesh.data
        print('LOOK', name, len(me.vertices), 'verts', sum(len(p.vertices) - 2 for p in me.polygons), 'tris')
