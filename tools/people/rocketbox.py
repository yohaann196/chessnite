"""Turns a Microsoft Rocketbox avatar (MIT) into one mesh with one texture atlas.

Atlas, 1536 x 1024:   body 1024 x 1024 at the left, head 512 x 512 top right, gear 512 x 512 bottom right.
Written per look: <id>_c.png (colour + alpha), <id>_n.png (normal, OpenGL), <id>_r.png (occlusion, roughness, metal).
"""
import glob, os
import bpy
import numpy as np
from PIL import Image

W, H = 1536, 1024
#          x, y (from the top), w, h
RECT = {'body': (0, 0, 1024, 1024), 'head': (1024, 0, 512, 512), 'gear': (1024, 512, 512, 512)}

FACE_KEEP = {'Bip01 MJaw', 'Bip01 REye', 'Bip01 LEye', 'Bip01 REyeBlinkTop', 'Bip01 LEyeBlinkTop', 'Bip01 REyeBlinkBottom', 'Bip01 LEyeBlinkBottom'}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def select(*obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[-1]


def load(root, name):
    d = glob.glob(f'{root}/Assets/Avatars/*/{name}')[0]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=f'{d}/Export/{name}.fbx')
    new = [o for o in bpy.data.objects if o not in before]
    mesh = next(o for o in new if o.type == 'MESH')
    arm = next(o for o in new if o.type == 'ARMATURE')
    for o in new:
        o.animation_data_clear()
    for b in arm.pose.bones:
        b.matrix_basis.identity()
    for o in new:
        if o not in (mesh, arm):
            bpy.data.objects.remove(o, do_unlink=True)
    # metres, facing -y, feet on the ground
    mw = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.matrix_world = mw
    select(arm)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    select(mesh)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for m in mesh.modifiers:
        if m.type == 'ARMATURE':
            m.object = arm
    mesh.data.polygons.foreach_set('use_smooth', [True] * len(mesh.data.polygons))
    return arm, mesh, d


def tga(path, mode='RGB'):
    return Image.open(path).convert(mode)


def kind(material):
    base = material.split('.')[0].lower()
    if 'opacity' in base or 'hair' in base:
        return 'opacity', base
    if 'head' in base:
        return 'head', base
    if 'body' in base:
        return 'body', base
    return base.split('_', 1)[1], base


def find(folder, base, what):
    hits = [f for f in glob.glob(f'{folder}/Textures/*.tga') if os.path.basename(f).lower().startswith(f'{base}_{what}')]
    return sorted(hits)[0] if hits else None
