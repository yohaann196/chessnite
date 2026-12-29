"""What somebody wears, unpainted and from all sides:  python tools/people/preview.py <rocketbox> <look> <picture.png> [height] [span]

Takes a few seconds instead of a minute, for working on gear. The scan is grey, gear green, scarves and capes red.
height: middle of the picture above the ground, span: how much it shows, both in metres.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Matrix, Vector
from PIL import Image
import assemble
from gear import GAME, Gear
from looks import LOOKS

SIZE, ANGLES, UP = 480, (25, 140, 215, 300), 14
root, name, out = sys.argv[1:4]
height, span = float(sys.argv[4]) if len(sys.argv) > 4 else 1.40, float(sys.argv[5]) if len(sys.argv) > 5 else .75

look, p = LOOKS[name], assemble.Person(root)
for piece in look['take']:
    piece = dict(piece); p.take(piece.pop('from'), **piece)
assemble.inside(p)
g = Gear(p.mesh, p.arm, p.names)
if look.get('gear'): look['gear'](g)
for tree, centre in g.covers: g._tuck(p.mesh, tree, centre)


def plain(name, colour):
    m = bpy.data.materials.new(name); m.use_nodes = True
    s = m.node_tree.nodes['Principled BSDF']; s.inputs['Base Color'].default_value = (*colour, 1); s.inputs['Roughness'].default_value = .8
    return m


def dress(o, m):
    o.data.materials.clear(); o.data.materials.append(m)
    o.data.polygons.foreach_set('material_index', np.zeros(len(o.data.polygons), np.int32))


scan, cloth, gear = plain('scan', (.22, .20, .18)), plain('cloth', (.24, .07, .06)), plain('gear', (.12, .13, .11))
p.mesh.modifiers.clear(); p.mesh.parent = None; p.mesh.matrix_world = Matrix([list(map(float, r)) for r in GAME]).to_4x4()
p.mesh.data.polygons.foreach_set('use_smooth', [True] * len(p.mesh.data.polygons)); dress(p.mesh, scan)
tris = 0
for o in g.parts:
    tris += sum(len(f.vertices) - 2 for f in o.data.polygons)
    dress(o, cloth if any(m.name.startswith(('scarf', 'smock')) for m in o.data.materials) else gear)

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 20; sc.cycles.use_denoising = False
sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.view_settings.view_transform = 'AgX'
sc.world = sc.world or bpy.data.worlds.new('sky'); sc.world.use_nodes = True
sky = sc.world.node_tree.nodes['Background'].inputs; sky[0].default_value = (.55, .62, .70, 1); sky[1].default_value = .55
sun, cam = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')), bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
sun.data.energy, sun.data.angle = 4.2, .03
sc.collection.objects.link(sun); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens_unit = 'FOV'; cam.data.angle = math.radians(12)
middle = Vector((0, height, -.01))


def aim(o, way, far):
    d = Vector(way).normalized(); r = Vector((0, 1, 0)).cross(d).normalized()
    m = Matrix((r, d.cross(r), d)).transposed().to_4x4(); m.translation = middle + d * far; o.matrix_world = m


sheet = Image.new('RGB', (SIZE * len(ANGLES), SIZE))
for i, angle in enumerate(ANGLES):
    a, e = math.radians(angle), math.radians(UP)
    aim(cam, (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)), span / 2 / math.tan(math.radians(6)))
    aim(sun, (math.sin(a + .75) * .75, .62, math.cos(a + .75) * .75), 3)
    sc.render.filepath = out + '.part.png'; bpy.ops.render.render(write_still=True)
    sheet.paste(Image.open(sc.render.filepath).convert('RGB'), (i * SIZE, 0))
os.remove(sc.render.filepath); sheet.save(out)
print('PREVIEW', name, tris, 'triangles of gear')
