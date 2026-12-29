"""Builds weapons and gear:  python tools/gear/build.py <out-dir> [name…]   (Blender's Python)

Writes <name>.glb with three levels of detail and its two pictures; tools/gear/pack.mjs makes the game's files of them.
"""
import os, sys, time
sys.path.insert(0, os.path.dirname(__file__))
import bpy
import forge
from arms import ARMS

out, *names = sys.argv[1:]
os.makedirs(out, exist_ok=True)
for name in names or ARMS:
    t = time.time()
    make, size = ARMS[name][:2]
    forge.reset(); forge._cache.clear()
    f = forge.Forge(); make(f)
    if os.environ.get('DRAFT'): size //= 2  # a quick look while working on a piece
    o = f.join(name, (size, size), close=.004, finest=.0004)
    c, n = f.bake(o, size, size)
    c.save(f'{out}/{name}_c.png', compress_level=1); n.save(f'{out}/{name}_n.png', compress_level=1)
    o.data.uv_layers.remove(o.data.uv_layers['own'])
    o.data.materials.clear(); o.data.materials.append(bpy.data.materials.new('gear')); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
    for q in bpy.data.objects: q.select_set(q == o)
    bpy.context.view_layer.objects.active = o
    bpy.ops.export_scene.gltf(filepath=f'{out}/{name}.glb', export_format='GLB', use_selection=True, export_yup=False, export_animations=False, export_materials='PLACEHOLDER', export_apply=True)
    print('GEAR', name, len(o.data.vertices), 'verts', sum(len(p.vertices) - 2 for p in o.data.polygons), 'tris', round(time.time() - t, 1), 's', flush=True)
