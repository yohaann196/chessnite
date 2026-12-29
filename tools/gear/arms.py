"""Weapons, tools and things that fly. Axes: x right, y up, z forward; the right hand holds the origin.

Guns point along z, the spade stands along y. Projectiles fly along z.
"""
import math, os
import bpy, bmesh
from mathutils import Matrix, Vector
from forge import Forge, material
import guns
from guns import BLACK, carbine, compound, found, heavy, lmg, once, pictures, scanned, seeker, six, smg, sniper

RB = os.environ.get('ROCKETBOX', '/home/user/microsoft/microsoft-rocketbox')
PH = os.environ.get('PH_MODELS', '/home/user/thatxliner/sniper-pro-max/public/models')
S = math.sin
C = math.cos


def bend(pts, n):
    """Catmull-Rom through points"""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1], *P, P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = P[i - 1:i + 3]
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]


def handle(f, y0, y1, r, mat, swell=1.25, sweep=.0, flat=(.8, 1.12)):
    pts = [(0, y0 + (y1 - y0) * k / 10, sweep * S(k / 10 * math.pi) - sweep * .3) for k in range(11)]
    rad = [r * (swell if k == 0 else 1.12 if k == 1 else 1 + .1 * S(k / 10 * math.pi)) for k in range(11)]
    f.tube(pts, rad, mat, 12, flat=flat, bevel=.002)


# ---------------------------------------------------------------- what is thrown, set down and fired
def arrow(f, tip='steel', shaft='black', vane='feather#6a6f45', charge=None):
    """a carbon hunting arrow; `charge`: colour of the band on an explosive or burning tip"""
    f.lathe([(0, -.37)] + [(.0036, -.37 + .70 * k / 6) for k in range(7)] + [(0, .33)], (0, 0, 0), shaft, 'z', 8)  # short lengths make a sharper picture
    if charge:
        f.lathe([(.0036, .285), (.0105, .296), (.0112, .305), (.0112, .372), (.0085, .386), (.0030, .398), (0, .399)], (0, 0, 0), 'gunmetal', 'z', 14)
        for z in (.318, .350): f.lathe([(.0113, -.0035), (.0116, 0), (.0113, .0035)], (0, 0, z), charge, 'z', 14)
    else:
        f.lathe([(.0036, .318), (.0052, .324), (.0048, .350), (.0020, .398), (0, .402)], (0, 0, 0), tip, 'z', 8)
        for a in (0, 120, 240): f.plate([(.330, .003), (.338, .0155), (.346, .0150), (.392, .0020), (.392, 0), (.330, 0)], .0009, (0, 0, 0), tip, rot=(0, 0, a), bevel=0)
    for a in (0, 120, 240): f.plate([(-.350, .003), (-.352, .0145), (-.330, .0160), (-.262, .0050), (-.255, .003)], .0010, (0, 0, 0), vane, rot=(0, 0, a), bevel=0)
    f.lathe([(0, -.386), (.0036, -.385), (.0044, -.372), (.0036, -.360)], (0, 0, 0), 'red#8a2a1c', 'z', 8)


def shell(f):
    """40 mm round"""
    f.lathe([(0, -.049), (.0205, -.049), (.0215, -.045), (.0215, -.042), (.0203, -.040), (.0203, .002), (.0190, .006), (.0195, .022), (.0190, .030), (.0150, .042), (.0070, .049), (0, .050)], (0, 0, 0), 'tin#8f8a78', 'z', 18)
    f.lathe([(.0197, .008), (.0200, .010), (.0200, .020), (.0197, .022)], (0, 0, 0), 'brass#8a6b34', 'z', 18)


def missile(f):
    f.lathe([(0, .172), (.0080, .168), (.0150, .154), (.0185, .132), (.0190, .120), (.0190, -.110), (.0165, -.128), (.0120, -.134), (.0110, -.128), (0, -.120)], (0, 0, 0), 'coat#5d6146', 'z', 18)
    f.lathe([(.0151, .1535), (.0187, .1315), (.0191, .121)], (0, 0, 0), 'glass_amber', 'z', 18)
    for z, m in ((.086, 'brass#8a6b34'), (-.020, 'black')): f.lathe([(.0192, -.005), (.0194, 0), (.0192, .005)], (0, 0, z), m, 'z', 18)
    for a in range(4):
        f.plate([(-.126, .016), (-.120, .052), (-.092, .052), (-.060, .018)], .0016, (0, 0, 0), 'gunmetal', rot=(0, 0, 45 + a * 90), bevel=0)
        f.plate([(.050, .018), (.044, .034), (.058, .034), (.080, .018)], .0014, (0, 0, 0), 'gunmetal', rot=(0, 0, 45 + a * 90), bevel=0)


def smoke(f, band='coat#8b8d88'):
    """smoke canister"""
    f.lathe([(0, -.060), (.0270, -.060), (.0300, -.057), (.0300, .048), (.0270, .054), (.0120, .056), (0, .056)], (0, 0, 0), 'coat#4c5140', 'y', 24)
    for y in (-.046, .040): f.lathe([(.0302, -.0022), (.0312, 0), (.0302, .0022)], (0, y, 0), 'coat#4c5140', 'y', 24)
    f.lathe([(.0302, -.014), (.0304, -.013), (.0304, .013), (.0302, .014)], (0, .012, 0), band, 'y', 24)
    f.cyl(.0110, .026, (0, .068, 0), 'gunmetal', 'y', 14); f.box((.014, .012, .020), (0, .084, .002), 'gunmetal', bevel=.002)
    f.tube(bend([(0, .092, .002), (0, .090, .018), (0, .072, .033), (0, .030, .036), (0, -.022, .0345)], 4), .0042, 'gunmetal', 6, flat=(1.8, .45), up=(1, 0, 0))
    f.tube([(-.016 + C(a / 14 * math.tau) * .0135 - .008, .084 + S(a / 14 * math.tau) * .0135, 0) for a in range(14)], .0011, 'steel', 5, close=True, up=(0, 0, 1))


def claymore(f):
    """directional mine on two pairs of legs, looks to +z"""
    n = 12; P = [(math.sin(a) * .20, math.cos(a) * .20 - .165) for a in np_lin(-.56, .56, n)]
    def face(t, out): return lambda u, v: (math.sin((u - .5) * 1.12) * (.20 + out), .052 + v * .082 + .004 * math.sin(v * math.pi), math.cos((u - .5) * 1.12) * (.20 + out) - .175)
    f.grid(face(0, .016), 18, 4, 'olive_polymer'); f.grid(lambda u, v: face(0, -.016)(1 - u, v), 18, 4, 'olive_polymer')
    for v in (0, 1): f.grid(lambda u, w: tuple(Vector(face(0, .016)(u if v else 1 - u, v)).lerp(Vector(face(0, -.016)(u if v else 1 - u, v)), w)), 18, 1, 'olive_polymer')
    for u in (0, 1): f.grid(lambda w, v: tuple(Vector(face(0, -.016)(u, v if u else 1 - v)).lerp(Vector(face(0, .016)(u, v if u else 1 - v)), w)), 1, 4, 'olive_polymer')
    for y in (.066, .120): f.tube([Vector(face(0, .017)(k / 14, (y - .052) / .082)) for k in range(15)], .0022, 'olive_polymer', 6)
    f.box((.050, .012, .022), (0, .142, .020), 'olive_polymer', bevel=.003); f.box((.030, .003, .006), (0, .150, .020), 'black', bevel=0)
    for s in (1, -1): f.cyl(.0060, .020, (s * .062, .146, .008), 'black', 'y', 10); f.tube(bend([(s * .062, .156, .008), (s * .070, .168, -.004), (s * .085, .120, -.040), (s * .100, .010, -.090)], 4), .0014, 'black', 5)
    for s in (1, -1):
        for z in (.045, -.040): f.tube([(s * .058, .056, .004), (s * .070, 0, z)], .0030, 'gunmetal', 6, flat=(1.7, .5))


def np_lin(a, b, n): return [a + (b - a) * i / (n - 1) for i in range(n)]


def spade(f):
    """folding shovel: the tool everybody carries"""
    f.cyl(.0125, .36, (0, .06, 0), 'gunmetal', 'y', 14); f.lathe([(.0128, -.10), (.0152, -.098), (.0152, .02), (.0128, .022)], (0, .0, 0), 'rubber', 'y', 14)
    f.tube([(-.045, -.215, 0), (-.050, -.165, 0), (-.014, -.125, 0), (.014, -.125, 0), (.050, -.165, 0), (.045, -.215, 0)], .0080, 'gunmetal', 8, close=True, up=(0, 0, 1))
    f.lathe([(.0128, -.018), (.0185, -.016), (.0185, .016), (.0128, .018)], (0, .245, 0), 'gunsteel', 'y', 14)
    e = [(-.078, .275), (-.082, .300), (-.080, .395), (-.060, .440), (0, .478), (.060, .440), (.080, .395), (.082, .300), (.078, .275)]
    f.plate([(x, y) for x, y in e], .0030, (0, 0, .004), 'coat#4a4e3a', rot=(0, 90, 0), bevel=0)
    f.plate([(-.012, .255), (-.014, .400), (0, .425), (.014, .400), (.012, .255)], .0070, (0, 0, .008), 'coat#4a4e3a', rot=(0, 90, 0), bevel=.001)


def parachute(f):
    """a ram-air canopy, two metres above the hands"""
    cells = 9; A, B, D = 'canvas#6a6a52', 'canvas#565743', 'canvas#2f3028'

    def top(u, v):
        a = (u - .5) * 1.75; r = 2.05; b = .055 * abs(S(u * cells * math.pi)) ** .6
        x, y = S(a) * r, C(a) * r - r + 2.55
        z = .62 - v * 1.35; h = .17 * S(min(1, v * 1.12 + .12) * math.pi) ** .7
        return (x + S(a) * (h + b), y + C(a) * (h + b), z)

    def low(u, v):
        a = (u - .5) * 1.75; r = 2.05; return (S(a) * r, C(a) * r - r + 2.55, .58 - v * 1.31)
    f.grid(top, 54, 8, A); f.grid(low, 18, 3, B)
    f.grid(lambda u, v: tuple(Vector(top(u, 0)).lerp(Vector(low(u, 0)), v)), 18, 1, D); f.grid(lambda u, v: tuple(Vector(top(u, 1)).lerp(Vector(low(u, 1)), v)), 18, 1, B)
    for s in (0, 1): f.grid(lambda u, v: tuple(Vector(top(s, u)).lerp(Vector(low(s, u)), v)), 8, 1, B)
    for i in range(0, 7):
        u = i / 6
        for v in (.12, .8):
            p = Vector(low(u, v)); q = Vector((.2 if u > .5 else -.2 if u < .5 else 0, .62, 0)); f.tube([p, q], .0035, 'string', 4)
    for s in (-1, 1): f.tube([(s * .2, .62, 0), (s * .22, .02, 0)], .008, 'black_leather', 6, flat=(1.8, .5)); f.tube([(s * .19, 0, 0), (s * .25, 0, 0)], .011, 'black', 8)


def case(f, color='diffus_green.tga', tint=None):
    """long weapon case, opens to the back; foam inside"""
    d = f'{guns.OGA}/weapon-box-pack/weapon_box_0'
    found(f, f'{d}/weapon_box.obj', '-y', '+z', 1, height=.37, grip=(0, -.185, 0), dress=once(lambda: pictures('case', d, color, 'normal.tga', spec='specular.tga', tint=tint)))
    f.box((1.02, .020, .40), (0, .222, 0), 'rubber', bevel=.004)
    for x, w in ((-.27, .36), (.12, .30), (.39, .14)): f.box((w, .012, .26), (x, .236, 0), 'grip', bevel=.004)


# ---------------------------------------------------------------- signature weapons: one kit per outfit
OD = dict(r='coat#4a4e3a', b='gun', p='olive_polymer', a='coat#5d6146')
FDE = dict(r='coat#8a7552', b='gun', p='tan_polymer', a='coat#6e5a3c', l='coat#8a7552')
SNOW = dict(r='coat#b9bab4', b='coat#a9aaa5', p='poly#a3a49e', a='gunsteel', o='coat#a9aaa5')
GREY = dict(r='coat#5a6064', b='gun', p='poly#3a3e41', a='gunsteel', l='coat#3a3e41')
NIGHT = dict(r='coat#1f2123', b='gun', p='poly', a='coat#5a1c18', l='coat#1f2123', c='#26282b')
RUST = dict(r='coat#5b3a26', b='gunsteel', p='poly#33302b', a='brass')
BARE = dict(r='gunsteel', b='gunsteel', p='leather', a='brass')
BRUSH = dict(r='coat#4b5534', b='coat#3b4229', p='olive_polymer', a='coat#6a6a45', o='coat#3b4229')


def shotgun(tint=None): return lambda f: scanned(f, 'Police_Female_01', 'shotgun', (0, -.020, .262), (-2.5, 0, 180), tint)
def machine_pistol(f): scanned(f, 'Police_Female_01', 'machinegun', (0, .020, .085), (-4.6, 0, 0))
def pistol(f): scanned(f, 'Police_Male_04', 'pistol', (0, -.030, .080), (-21.8, 0, 0))
def pistol_army(f): scanned(f, 'Military_Male_03', 'pistol', (0, -.030, .070), (-19, 0, 0))


def m4(f):
    d = f'{guns.OGA}/m4a1-assault-rifle/m4a1_0/M4A1'
    found(f, f'{d}/M4A1.fbx', '+y', '+z', .84, (0, .005, -.165), once(lambda: pictures('m4', d, 'M4A1_Base_Color.png', 'M4A1_Normal.png', 'M4A1_Roughness.png', 'M4A1_Metallic.png')))
def akm(f): found(f, 'akm/akm54.blend', '+y', '+z', .88, (0, .045, -.155))
def lever(f):
    d = f'{guns.OGA}/hunting-rifle/Hunting_Rifle_New__Spec_0'
    found(f, f'{d}/Hunting Rifle.fbx', '-x', '+z', .95, (0, .030, -.170), once(lambda: pictures('lever', d, 'Hunting Rifle.png', 'Hunting Rifle_NRM.png', spec='Hunting Rifle SPEC.png')))
def flamer(f):
    d = f'{guns.OGA}/flamethrower-pbrunity-cc0/Flamethrower'
    found(f, f'{d}/Flamethrower.fbx', '+x', '+z', 1.0, (0, .045, -.225), once(lambda: pictures('flame', d, 'Flamethrower.png', 'Flamethrower NRM.png', metal='Flamethrower MET.png')))
def sidearm(f): found(f, 'pistol-5/pistolfbxgltftexturesblend_1/GLTF/Pistol.gltf', '+x', '+z', .22, (0, .028, -.078), drop=lambda o: 'ag' in o.name)
def frag(f): found(f, 'mk2-grenade/mk2_grenade/mk2_grenade.glb', '+y', '+z', height=.115)
def knife(f):
    d = f'{guns.OGA}/m9-knife-pbr/m9_knife'; box = {}

    def dress(o, m, c):
        k = 'Handle' if 'andle' in m + o else 'Knife'
        if k not in box: box[k] = pictures(k, f'{d}/Textures', f'{k}_albedo.png', f'{k}_nm.png', f'{k}_roughness.png', f'{k}_metallic.png')
        return box[k]
    found(f, f'{d}/m9_knife.blend', '+x', '+z', .30, dress=dress, levels=0)
def satchel(f):
    d = f'{guns.OGA}/low-poly-sticky-bomb/Sticky_Bomb'
    found(f, f'{d}/Sticky Bomb.blend', '+x', '+z', .24, dress=once(lambda: pictures('satchel', d, 'Sticky Bomb.png')))


T = lambda *r: Matrix.Rotation(math.radians(r[1]), 4, 'Y') @ Matrix.Rotation(math.radians(r[0]), 4, 'X') @ Matrix.Rotation(math.radians(r[2]), 4, 'Z')
ARMS = {
    'bow': (lambda f: compound(f, OD), 640), 'bow_2': (lambda f: compound(f, NIGHT), 640), 'bow_3': (lambda f: compound(f, dict(FDE, p='leather')), 640),
    'rifle': (lambda f: carbine(f, FDE, 'holo'), 1024), 'rifle_2': (lambda f: carbine(f, GREY, 'scope', .30, .12), 1024), 'rifle_3': (lambda f: carbine(f, NIGHT, 'dot', .24, .13, end='can', front=None), 1024),
    'shotgun': (shotgun(), 768), 'shotgun_2': (shotgun('#5c6047'), 768), 'shotgun_3': (shotgun('#b4b5b0'), 768),
    'heavy': (lambda f: heavy(f, dict(GREY, r='coat#3f4a50', p='coat#3f4a50')), 1024), 'heavy_2': (lambda f: heavy(f, dict(RUST, p='coat#5b3a26')), 1024), 'heavy_3': (lambda f: heavy(f, NIGHT, 'glass_red'), 1024),
    'smg': (lambda f: smg(f, NIGHT), 1024), 'smg_2': (lambda f: smg(f, dict(NIGHT, s='coat#4b4a35', p='olive_polymer'), '#54523c', 'glass_amber'), 1024), 'smg_3': (lambda f: smg(f, dict(NIGHT, s='coat#4a1613'), '#5a1f1c'), 1024),
    'm4': (m4, 1024), 'akm': (akm, 1024), 'machine_pistol': (machine_pistol, 768), 'lever': (lever, 768), 'flamer': (flamer, 1024), 'pistol': (pistol, 512), 'pistol_army': (pistol_army, 512), 'sidearm': (sidearm, 512),
    'frag': (frag, 384), 'knife': (knife, 384), 'satchel': (satchel, 384),
    'sniper': (lambda f: sniper(f, SNOW, ('wrap#c9c9c2', 'wrap#b3b4ae', 'wrap#d6d6d0')), 1024), 'sniper_2': (lambda f: sniper(f, BRUSH, ('wrap#5a6238', 'wrap#77704a', 'wrap#3f4a2a'), 'glass'), 1024), 'sniper_3': (lambda f: sniper(f, GREY, None, 'glass_blue'), 1024),
    'lmg': (lambda f: lmg(f, dict(BLACK, r='coat#34362f', p='poly#2c2d29', c='#5f5137')), 1024), 'lmg_2': (lambda f: lmg(f, dict(RUST, r='coat#4a3a2a', c='#3a3b30')), 1024), 'lmg_3': (lambda f: lmg(f, OD), 1024),
    'launcher': (lambda f: six(f, dict(BLACK, a='brass')), 1024), 'launcher_2': (lambda f: six(f, BARE), 1024), 'launcher_3': (lambda f: six(f, OD), 1024),
    'seeker': (lambda f: seeker(f, dict(GREY, a='coat#8a2a1c')), 1024), 'seeker_2': (lambda f: seeker(f, NIGHT), 1024), 'seeker_3': (lambda f: seeker(f, FDE), 1024),
    'arrow': (arrow, 256), 'arrow_2': (lambda f: arrow(f, charge='red#8a2a1c'), 256), 'arrow_3': (lambda f: arrow(f, charge='brass#a8641c'), 256),
    'shell': (shell, 128), 'missile': (missile, 256), 'smoke': (smoke, 256), 'claymore': (claymore, 256), 'spade': (spade, 256),
    'parachute': (parachute, 512), 'case': (case, 1024),
}
