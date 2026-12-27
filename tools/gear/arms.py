"""Weapons, tools and things that fly. Axes: x right, y up, z forward; the right hand holds the origin.

Guns point along z. Axes, hammers and the pickaxe stand along y with the working side to +z. Projectiles fly along z.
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


# ---------------------------------------------------------------- hero weapons
def axe(f):
    handle(f, -.24, .60, .0165, 'ash', 1.35, .022)
    e = [(-.052, -.036), (-.052, .036), (-.01, .038), (.035, .034), (.075, .05), (.108, .084), (.126, .05), (.133, .008), (.131, -.034), (.121, -.074), (.108, -.1), (.075, -.06), (.035, -.036), (-.01, -.038)]
    f.plate(e, .04, (0, .56, 0), 'iron', bevel=.0012, thin=lambda z, y: 1 if z < .02 else max(.06, 1 - (z - .02) / .105))
    f.plate([(z, y) for z, y in [(.098, .068), (.108, .084), (.126, .05), (.133, .008), (.131, -.034), (.121, -.074), (.108, -.1), (.1, -.084), (.112, -.036), (.115, .006), (.11, .044)]], .0075, (0, .56, 0), 'steel', bevel=0, thin=lambda z, y: 1 if z < .116 else .12)
    f.cyl(.013, .012, (0, .602, 0), 'ash', 'y', 12)


def hammer(f):
    handle(f, -.26, .62, .0175, 'ash', 1.2)
    f.lathe([(0, -.1), (.034, -.1), (.04, -.094), (.04, -.055), (.033, -.045), (.033, .045), (.04, .055), (.04, .094), (.034, .1), (0, .1)], (0, .6, 0), 'iron', 'z', 8, .002)
    f.box((.074, .062, .072), (0, .6, 0), 'iron', bevel=.004)
    f.cyl(.0165, .01, (0, .635, 0), 'ash', 'y', 12)
    f.box((.004, .004, .026), (0, .641, 0), 'steel', bevel=0)
    f.lathe([(.0205, -.02), (.0215, -.016), (.0215, .016), (.0205, .02)], (0, .545, 0), 'leather', 'y', 14)


def mjolnir(f):
    handle(f, -.17, .34, .0165, 'leather', 1.15)
    for i in range(9): f.tube([(math.cos(a / 10 * math.tau) * .0185, -.15 + i * .03 + a / 10 * .012, math.sin(a / 10 * math.tau) * .021) for a in range(11)], .0022, 'string', 5)
    f.cyl(.024, .03, (0, -.18, 0), 'iron', 'y', 10)
    o = f.box((.1, .115, .2), (0, .36, 0), 'iron#6b6862', bevel=.012)
    f.box((.106, .02, .206), (0, .315, 0), 'brass', bevel=.003); f.box((.106, .02, .206), (0, .405, 0), 'brass', bevel=.003)


def bow(f):
    """held in the left hand; the string is drawn by the game between (0, ±.66, -.14)"""
    limb = lambda s: bend([(0, s * .085, .0), (0, s * .2, .012), (0, s * .36, .004), (0, s * .5, -.05), (0, s * .6, -.115), (0, s * .655, -.142), (0, s * .69, -.128)], 5)
    for s in (1, -1):
        P = limb(s); n = len(P)
        f.tube(P, [.0165 * (1 - .55 * i / (n - 1)) for i in range(n)], 'walnut', 10, flat=(1.15, .42), bevel=.001)
        f.tube([p + Vector((0, 0, .0065 * (1 - .5 * i / n))) for i, p in enumerate(P[:-3])], [.0145 * (1 - .55 * i / (n - 1)) for i in range(n - 3)], 'ash', 8, flat=(1.1, .18))
        f.lathe([(.017, -.012), (.0185, 0), (.017, .012)], (0, s * .1, .002), 'black_leather', 'y', 12)
    f.tube(bend([(0, -.1, .0), (0, -.05, .008), (0, 0, -.004), (0, .05, .008), (0, .1, .0)], 4), [.0175, .0175, .018, .0185, .0195, .02, .0205, .021, .021, .021, .0205, .02, .0195, .0185, .018, .0175, .0175], 'leather', 12, flat=(.85, 1.15))
    f.box((.02, .006, .02), (.012, .062, .006), 'black_leather', bevel=.001)


def longbow(f):
    limb = lambda s: bend([(0, s * .07, .0), (0, s * .3, -.012), (0, s * .55, -.06), (0, s * .72, -.125), (0, s * .8, -.17)], 6)
    for s in (1, -1):
        P = limb(s); n = len(P)
        f.tube(P, [.0165 * (1 - .6 * i / (n - 1)) for i in range(n)], 'walnut#5b3a20', 10, flat=(1.05, .85), bevel=.001)
        f.lathe([(.007, -.02), (.0085, -.01), (.0075, .01), (.003, .026)], P[-1], 'bone', 'y', 10)
    f.cyl(.0195, .17, (0, 0, 0), 'black_leather', 'y', 12)
    for y in (-.088, .088): f.cyl(.0205, .009, (0, y, 0), 'string#8a1f1a', 'y', 12)


def crossbow(f):
    f.plate([(-.3, -.045), (-.3, .01), (-.2, .02), (-.08, .012), (0, .02), (.3, .022), (.34, .012), (.34, -.012), (.1, -.018), (.02, -.02), (-.02, -.055), (-.045, -.1), (-.075, -.1), (-.07, -.05), (-.12, -.02), (-.2, -.05), (-.28, -.09)], .036, (0, 0, .02), 'walnut', bevel=.004)
    for s in (1, -1): f.tube(bend([(0, .018, .33), (s * .13, .018, .32), (s * .24, .018, .27), (s * .31, .018, .2)], 5), [.013 - .006 * i / 15 for i in range(16)], 'iron', 8, up=(0, 1, 0), flat=(.9, 1.3))
    f.tube([(-.31, .02, .2), (0, .024, .03), (.31, .02, .2)], .0022, 'string', 6, up=(0, 1, 0))
    f.box((.016, .006, .3), (0, .023, .18), 'gunmetal', bevel=.001)
    f.tube([(0, -.02, .02), (0, -.05, .02), (0, -.055, -.02), (0, -.04, -.045)], .0035, 'gunmetal', 6)
    f.cyl(.016, .06, (0, .055, -.03), 'gunmetal', 'z', 16); f.box((.01, .025, .02), (0, .035, -.03), 'gunmetal')


def harpoon_gun(f):
    # walnut stock, brass action, an air flask underneath and a harpoon that sticks out in front
    f.plate([(-.44, -.115), (-.445, .0), (-.42, .012), (-.26, .012), (-.16, .03), (-.05, .032), (-.05, -.012), (-.085, -.035), (-.1, -.085), (-.12, -.1), (-.155, -.095), (-.15, -.05), (-.19, -.03), (-.3, -.06), (-.42, -.12)], .038, (0, .0, .11), 'walnut', bevel=.006)
    f.plate([(-.012, -.062), (-.012, .063), (.0, .063), (.0, -.062)], .036, (0, -.055, -.338), 'brass', bevel=.002)
    f.box((.042, .062, .2), (0, .018, .13), 'brass', bevel=.004)
    f.cyl(.0165, .66, (0, .036, .52), 'gunmetal', 'z', 18)
    f.lathe([(.0165, 0), (.022, .004), (.022, .05), (.0165, .056)], (0, .036, .8), 'brass', 'z', 18)
    for z in (.3, .47, .64): f.lathe([(.0168, -.009), (.0198, -.006), (.0198, .006), (.0168, .009)], (0, .036, z), 'brass', 'z', 18)
    f.plate([(0, -.012), (0, .016), (.26, .012), (.3, .0), (.27, -.018)], .034, (0, .012, .24), 'walnut', bevel=.005)
    # air flask with straps and a gauge
    f.lathe([(0, -.115), (.018, -.112), (.032, -.095), (.036, -.07), (.036, .07), (.032, .095), (.018, .112), (.011, .118), (.011, .135), (0, .135)], (0, -.045, .4), 'copper', 'z', 20)
    for z in (.335, .465): f.lathe([(.0365, -.006), (.0385, -.004), (.0385, .004), (.0365, .006)], (0, -.045, z), 'gunmetal', 'z', 20)
    f.tube(bend([(0, -.045, .275), (.0, -.05, .245), (.018, -.035, .225), (.02, .0, .215)], 5), .0045, 'copper', 8)
    f.cyl(.019, .012, (.026, .03, .16), 'brass', 'x', 20); f.cyl(.0155, .0135, (.0262, .03, .16), 'white', 'x', 20)
    f.box((.001, .011, .0016), (.0335, .034, .161), 'black', rot=(35, 0, 0), bevel=0)
    f.tube(bend([(0, -.012, .085), (0, -.045, .08), (0, -.052, .045), (0, -.035, .012), (0, -.01, .01)], 4), .0035, 'brass', 6)
    f.tube(bend([(0, -.01, .055), (0, -.026, .05), (0, -.036, .056)], 4), .0032, 'steel', 6)
    f.box((.007, .02, .006), (0, .072, .19), 'gunmetal', bevel=.001); f.box((.003, .02, .003), (0, .068, .83), 'gunmetal', bevel=.0006)
    harpoon_head(f, .84, .036)


def harpoon_head(f, z, y):
    f.cyl(.0075, .12, (0, y, z + .06), 'steel', 'z', 10)
    f.lathe([(.0075, .1), (.0125, .112), (.012, .14), (.0025, .215), (0, .219)], (0, y, z), 'steel', 'z', 6)
    for a in (0, 120, 240):
        t = math.radians(a); d = Vector((C(t), S(t), 0))
        P = [Vector((0, y, z + .155)) + d * .004, Vector((0, y, z + .115)) + d * .02, Vector((0, y, z + .078)) + d * .034]
        f.tube(P, [.0035, .003, .0006], 'steel', 6)


def harpoon(f):
    f.cyl(.0075, .8, (0, 0, -.08), 'steel', 'z', 10)
    for a in (0, 120, 240): f.box((.0015, .03, .1), (0, 0, -.42), 'brass', rot=(0, 0, a), bevel=0)
    harpoon_head(f, .31, 0)


def torpedo(f):
    f.lathe([(0, .24), (.02, .235), (.038, .215), (.047, .18), (.05, .13), (.05, -.12), (.042, -.2), (.022, -.25), (.0, -.252)], (0, 0, 0), 'steel', 'z', 22)
    f.lathe([(.0505, .1), (.0515, .098), (.0515, .078), (.0505, .076)], (0, 0, 0), 'brass', 'z', 22); f.lathe([(.0505, -.08), (.0515, -.082), (.0515, -.1), (.0505, -.102)], (0, 0, 0), 'brass', 'z', 22)
    f.lathe([(.0212, .2352), (.039, .2162), (.0478, .181), (.0508, .135)], (0, 0, 0), 'red', 'z', 22)
    for a in (45, 135, 225, 315):
        t = math.radians(a); f.plate([(-.26, .02), (-.16, .044), (-.2, .085), (-.255, .085)], .003, (0, 0, 0), 'brass', rot=(0, 0, a), bevel=0)
    for a in range(3): f.box((.012, .06, .003), (0, 0, -.265), 'brass', rot=(0, 25, a * 60), bevel=0)


def shotgun_double(f):
    for s in (-1, 1):
        f.lathe([(.0125, 0), (.0118, .06), (.0102, .3), (.0098, .68), (.0082, .68), (.0082, .64), (0, .64)], (s * .0112, .036, .13), 'gunmetal', 'z', 18)
        f.lathe([(0, -.004), (.006, -.004), (.007, .004), (.0, .006)], (s * .012, .062, .068), 'steel', 'x', 10)
        f.tube(bend([(s * .012, .05, .055), (s * .013, .068, .046), (s * .013, .078, .032)], 4), [.004, .004, .0038, .0036, .0036, .0034, .003, .0026, .002], 'steel', 6)
    f.box((.007, .004, .66), (0, .046, .46), 'gunmetal', bevel=.0006); f.ball(.003, (0, .051, .8), 'brass', 8)
    f.plate([(-.02, -.012), (-.02, .046), (.0, .052), (.075, .052), (.085, .046), (.085, .008), (.05, -.002), (.02, -.006)], .044, (0, .0, .05), 'steel', bevel=.004)
    f.box((.046, .034, .05), (0, .014, .145), 'steel', bevel=.003)
    f.plate([(0, .0), (0, .026), (.2, .026), (.215, .014), (.2, .002), (.06, -.006)], .042, (0, .002, .165), 'walnut', bevel=.007)
    f.plate([(.0, -.014), (.0, .046), (-.03, .045), (-.07, .028), (-.12, .012), (-.33, -.006), (-.335, -.136), (-.325, -.142), (-.2, -.082), (-.12, -.052), (-.075, -.058), (-.055, -.075), (-.035, -.07), (-.03, -.03)], .038, (0, .0, .035), 'walnut', bevel=.007, thin=lambda z, y: .82 if -.13 < z < -.02 else 1.08)
    f.plate([(-.0, -.068), (-.0, .066), (-.012, .066), (-.012, -.068)], .04, (0, -.071, -.3), 'black_leather', bevel=.002)
    f.tube(bend([(0, -.004, .115), (0, -.034, .105), (0, -.044, .065), (0, -.036, .03), (0, -.012, .012)], 5), [.003] * 21, 'gunmetal', 6)
    for z in (.052, .078): f.tube(bend([(0, -.004, z), (0, -.018, z - .004), (0, -.03, z + .004)], 3), .0026, 'steel', 6)
    f.box((.006, .004, .024), (0, .054, .035), 'steel', bevel=.001)


def blunderbuss(f):
    f.lathe([(.017, 0), (.0165, .12), (.014, .3), (.0155, .42), (.024, .52), (.034, .56), (.0315, .56), (.02, .5), (.0, .44)], (0, .036, .1), 'brass', 'z', 22)
    for z in (.0, .13, .3): f.lathe([(.0175, -.005), (.0192, -.003), (.0192, .003), (.0175, .005)], (0, .036, .115 + z), 'brass', 'z', 20)
    f.plate([(.34, .012), (.34, .034), (.0, .038), (-.05, .03), (-.12, .01), (-.31, -.012), (-.32, -.13), (-.31, -.137), (-.19, -.075), (-.11, -.05), (-.075, -.06), (-.05, -.07), (-.03, -.03), (.02, -.006), (.2, .004)], .04, (0, 0, .05), 'walnut', bevel=.007, thin=lambda z, y: .84 if -.13 < z < -.02 else 1)
    f.plate([(-.055, -.012), (-.05, .02), (.05, .022), (.075, .008), (.05, -.012)], .046, (0, .012, .08), 'steel', bevel=.002)
    f.tube(bend([(.026, .02, .04), (.028, .055, .03), (.028, .075, .05)], 4), .005, 'steel', 7); f.box((.012, .014, .012), (.028, .078, .055), 'bone', bevel=.002)
    f.plate([(0, 0), (0, .03), (.008, .03), (.014, .0)], .014, (.028, .025, .09), 'steel', bevel=.001)
    f.tube(bend([(0, -.004, .105), (0, -.034, .095), (0, -.044, .06), (0, -.036, .03), (0, -.012, .012)], 5), .003, 'brass', 6)
    f.tube(bend([(0, -.004, .06), (0, -.018, .056), (0, -.03, .064)], 3), .0026, 'steel', 6)
    f.plate([(-.0, -.06), (-.0, .06), (-.008, .06), (-.008, -.06)], .042, (0, -.07, -.268), 'brass', bevel=.002)


def rifle(f, furniture='tan_polymer'):
    """a present-day service rifle of no particular make"""
    M, G = furniture, 'gunmetal'
    f.box((.036, .05, .2), (0, .03, .09), G, bevel=.003)  # upper
    f.box((.038, .034, .17), (0, -.006, .075), G, bevel=.003)  # lower
    f.plate([(-.03, -.02), (-.02, .012), (.03, .012), (.03, -.02)], .034, (0, -.01, .0), G, bevel=.002)
    f.box((.02, .008, .4), (0, .06, .19), G, bevel=.001)  # rail
    for i in range(24): f.box((.0215, .005, .0075), (0, .0655, .0 + i * .0165), G, bevel=.0006)
    f.box((.046, .05, .24), (0, .03, .31), M, bevel=.007)  # handguard
    for s in (-1, 1):
        for i in range(5): f.box((.002, .012, .03), (s * .0232, .032, .222 + i * .043), 'black', bevel=.0005)
    f.box((.02, .006, .15), (0, .003, .33), G, bevel=.001)
    f.cyl(.0095, .19, (0, .032, .515), G, 'z', 16)
    f.lathe([(.0095, 0), (.0135, .003), (.0135, .05), (.0115, .058), (.006, .058), (.006, .03), (0, .03)], (0, .032, .6), G, 'z', 16)
    for a in (0, 90, 180, 270): f.box((.028, .004, .012), (0, .032, .632), 'black', rot=(0, 0, a), bevel=0)
    f.box((.012, .026, .016), (0, .056, .43), G, bevel=.002); f.box((.0025, .03, .003), (0, .083, .43), G, bevel=.0005)
    # magazine
    f.plate([(.03, .0), (.09, .0), (.098, -.07), (.114, -.15), (.056, -.163), (.038, -.075)], .024, (0, -.02, .02), G, bevel=.003)
    for i in range(3): f.plate([(.046 + i * .017, -.02), (.05 + i * .017, -.02), (.059 + i * .018, -.09), (.072 + i * .018, -.145), (.068 + i * .018, -.145), (.055 + i * .018, -.09)], .027, (0, -.02, .02), G, bevel=.0008)
    # grip, guard, trigger
    f.plate([(.014, .0), (-.036, .0), (-.052, -.055), (-.066, -.1), (-.028, -.108), (-.012, -.06), (.004, -.03)], .03, (0, -.018, .012), M, bevel=.006)
    f.tube([(0, -.022, .058), (0, -.048, .052), (0, -.05, .022), (0, -.04, .008)], .003, G, 6)
    f.tube(bend([(0, -.02, .034), (0, -.032, .032), (0, -.042, .038)], 3), .0028, 'steel', 6)
    # stock
    f.cyl(.0145, .15, (0, .026, -.08), G, 'z', 16)
    f.plate([(-.1, -.01), (-.1, .046), (-.13, .05), (-.25, .046), (-.252, -.08), (-.232, -.085), (-.17, -.03), (-.14, -.012)], .034, (0, .0, .0), M, bevel=.007)
    f.box((.036, .13, .014), (0, -.018, -.257), 'rubber', bevel=.004)
    # bolt, port, sight
    f.box((.003, .02, .055), (-.0185, .034, .1), 'steel', bevel=.001); f.box((.02, .012, .02), (0, .054, -.018), G, bevel=.002)
    f.box((.034, .008, .05), (0, .073, .1), G, bevel=.002)
    f.lathe([(.019, -.022), (.021, -.02), (.021, .02), (.019, .022), (.0165, .022), (.0165, -.022)], (0, .098, .1), G, 'z', 20)
    f.cyl(.0166, .002, (0, .098, .112), 'glass_green#5a2a18', 'z', 20, bevel=0); f.box((.012, .016, .03), (0, .08, .1), G, bevel=.001)
    f.cyl(.007, .012, (.024, .1, .1), G, 'x', 12)


def rifle_black(f): rifle(f, 'polymer')
def rifle_olive(f): rifle(f, 'olive_polymer')


def pickaxe(f):
    handle(f, -.2, .52, .0165, 'ash', 1.1)
    for s in (1, -1):
        P = bend([(0, .5, s * .0), (0, .512, s * .06), (0, .5, s * .14), (0, .462, s * .225), (0, .435, s * .262)], 4)
        n = len(P); f.tube(P, [.0165 * (1 - .75 * (i / (n - 1)) ** 1.4) + (.0 if s > 0 else .001) for i in range(n)], 'iron', 8, flat=(1, 1) if s > 0 else (1.5, .6), bevel=.001)
    f.box((.044, .05, .05), (0, .503, 0), 'iron', bevel=.004)


# ---------------------------------------------------------------- guns that lie about
def borrowed_gun(path, turn, scale, at, keep):
    def make(f): f.model(path, turn=turn, scale=scale, at=at, keep=keep)
    return make


# ---------------------------------------------------------------- pumpkins and other things that fly
def carve(f, r, face=True, open_top=False):
    ribs = lambda a, i: 1 - .075 * abs(S(a * 5)) ** .55 + .02 * S(a * 3 + 1)
    prof = [(0, -.70), (.22, -.745), (.52, -.70), (.80, -.50), (.965, -.2), (1, .06), (.94, .34), (.76, .6), (.5, .74), (.24, .745), (.09, .69), (0, .66)]
    o = f.lathe([(x * r, y * r) for x, y in prof], (0, 0, 0), 'pumpkin', 'y', 50, 0, ribs=ribs)
    if face:
        s = o.modifiers.new('shell', 'SOLIDIFY'); s.thickness = r * .13; s.offset = -1; s.use_rim = True
        o.data.materials.append(material('flesh')); s.material_offset = 1
        cut = Forge()
        eye = [(-.2, -.11), (.17, -.13), (.06, .19)]
        for k in (-1, 1): cut.parts and None
        def hole(pts, name):
            bm = bmesh.new(); a = [bm.verts.new((x * r, y * r, r * .45)) for x, y in pts]; b = [bm.verts.new((x * r * 1.25, y * r * 1.25, r * 1.4)) for x, y in pts]
            bm.faces.new(a); bm.faces.new(b)
            for i in range(len(pts)):
                j = (i + 1) % len(pts); bm.faces.new((a[i], a[j], b[j], b[i]))
            bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); q = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(q)
            me.materials.append(material('flesh'))
            m = o.modifiers.new(name, 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = q; m.solver = 'EXACT'; q.hide_render = True
        hole([(-.42, .1), (-.14, .12), (-.2, .38)], 'e1'); hole([(.14, .12), (.42, .1), (.2, .38)], 'e2'); hole([(-.07, -.06), (.07, -.06), (0, .08)], 'n')
        hole([(-.52, -.12), (-.36, -.2), (-.28, -.12), (-.2, -.24), (-.06, -.26), (0, -.17), (.06, -.26), (.2, -.24), (.28, -.12), (.36, -.2), (.52, -.12), (.4, -.36), (.26, -.44), (.18, -.36), (.08, -.48), (-.08, -.48), (-.16, -.36), (-.26, -.44), (-.4, -.36)], 'm')
    f.tube(bend([(0, r * .62, 0), (0, r * .8, r * .02), (r * .06, r * .98, r * .06), (r * .16, r * 1.08, r * .1)], 4), [r * .13, r * .11, r * .095, r * .085, r * .08, r * .075, r * .07, r * .068, r * .066, r * .066, r * .07, r * .075, r * .08], 'stem', 7)


def pumpkin(f):
    carve(f, .15)
    f.tube(bend([(-.1, .1, 0), (-.07, .2, 0), (0, .245, 0), (.07, .2, 0), (.1, .1, 0)], 5), .003, 'iron', 6)
    for o in f.parts: o.data.transform(Matrix.Translation((0, -.27, 0)))


def pumpkin_small(f): carve(f, .09)
def cannonball(f): f.ball(.085, (0, 0, 0), 'iron', 28, wob=lambda d: 1 + .006 * S(d.x * 9) * S(d.y * 11 + 1) * S(d.z * 8)); f.lathe([(.0852, -.003), (.0862, 0), (.0852, .003)], (0, 0, 0), 'iron', 'y', 28)


def arrow(f, head='steel', shaft='ash', vane='feather'):
    f.cyl(.0042, .74, (0, 0, -.02), shaft, 'z', 8, bevel=0)
    f.plate([(.33, .0045), (.352, .017), (.42, 0), (.352, -.017), (.33, -.0045)], .003, (0, 0, 0), head, bevel=0, thin=lambda z, y: 1 if abs(y) < .01 else .2)
    f.lathe([(.0045, .315), (.0062, .322), (.0045, .35)], (0, 0, 0), head, 'z', 8)
    for a in (0, 120, 240): f.plate([(-.36, .003), (-.365, .02), (-.32, .024), (-.24, .006), (-.235, .003)], .0012, (0, 0, 0), vane, rot=(0, 0, a), bevel=0)
    f.cyl(.0052, .016, (0, 0, -.385), 'bone', 'z', 8, bevel=0)


def arrow_black(f):
    arrow(f, 'gunmetal', 'black', 'black_leather')
    f.lathe([(.005, .22), (.017, .235), (.017, .3), (.005, .315)], (0, 0, 0), 'black', 'z', 10); f.cyl(.0175, .006, (0, 0, .285), 'red', 'z', 10, bevel=0)


def arrow_red(f): arrow(f, 'steel', 'ash', 'string#8f1a16')


def bat(f):
    """wings spread; the game folds them along x"""
    f.ball(.034, (0, 0, 0), 'black_leather#2a221f', 12, (.8, .85, 1.5)); f.ball(.021, (0, .012, .055), 'black_leather#2a221f', 12)
    for s in (-1, 1):
        f.plate([(-.012, 0), (.012, 0), (.0, .034)], .006, (s * .012, .026, .058), 'black_leather#2a221f', rot=(0, 0, -s * 18), bevel=0)
        P = [(.02, .045), (.13, .085), (.2, .02), (.31, -.03), (.235, -.035), (.215, -.085), (.15, -.05), (.115, -.1), (.075, -.05), (.03, -.075), (.02, -.02)]
        bm = bmesh.new(); vs = [bm.verts.new((s * x, .006 + .02 * S(x * 9), z)) for x, z in P]
        fc = bm.faces.new(vs); bmesh.ops.triangulate(bm, faces=[fc]); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1)
        f._done(bm, 'black_leather#33241f', (0, 0, 0), (0, 0, 0), 0, 60)
        for q in ((.2, .02, .31, -.03), (.13, .085, .215, -.085), (.13, .085, .115, -.1), (.02, .045, .13, .085), (.13, .085, .2, .02)):
            f.tube([(s * q[0], .009 + .02 * S(q[0] * 9), q[1]), (s * q[2], .008 + .02 * S(q[2] * 9), q[3])], .0022, 'black_leather#2a221f', 5)


def sawblade(f):
    n = 26; P = []
    for i in range(n):
        a = i / n * math.tau
        P += [(C(a) * .125, S(a) * .125), (C(a + .05) * .152, S(a + .05) * .152), (C(a + .19) * .13, S(a + .19) * .13)]
    o = f.plate(P, .0035, (0, 0, 0), 'steel', bevel=0)
    f.lathe([(.0, -.004), (.034, -.004), (.036, 0), (.034, .004), (0, .004)], (0, 0, 0), 'red', 'x', 24); f.cyl(.011, .011, (0, 0, 0), 'black', 'x', 16)
    for a in range(4): f.cyl(.007, .0045, (0, S(a * 1.571 + .4) * .08, C(a * 1.571 + .4) * .08), 'black', 'x', 12, bevel=0)


def grenade(f):
    f.lathe([(0, -.045), (.02, -.044), (.029, -.034), (.0315, -.01), (.0315, .012), (.028, .032), (.018, .042), (.012, .044)], (0, 0, 0), 'olive_polymer', 'y', 20)
    for y in (-.026, -.008, .01, .026): f.lathe([(.0295 if abs(y) > .02 else .0318, -.002), (.0325 if abs(y) < .02 else .0305, 0), (.0295 if abs(y) > .02 else .0318, .002)], (0, y, 0), 'olive_polymer', 'y', 20)
    f.cyl(.0115, .026, (0, .055, 0), 'gunmetal', 'y', 14); f.tube(bend([(.0, .07, .0), (.018, .068, 0), (.034, .045, 0), (.036, .0, 0), (.034, -.02, 0)], 4), .0035, 'gunmetal', 6, flat=(2.2, .5), up=(0, 0, 1))
    f.tube([(-.014 + C(a / 12 * math.tau) * .012 - .01, .058 + S(a / 12 * math.tau) * .012, 0) for a in range(12)], .0014, 'steel', 5, close=True, up=(0, 0, 1))


def bottle(f):
    f.lathe([(0, -.11), (.034, -.11), (.037, -.103), (.037, .02), (.034, .045), (.017, .08), (.0135, .1), (.0135, .135), (.0165, .137), (.0165, .147), (.0125, .148), (0, .146)], (0, 0, 0), 'glass_green', 'y', 22)
    f.lathe([(.0373, -.07), (.0375, -.069), (.0375, .0), (.0373, .001)], (0, 0, 0), 'paper', 'y', 22)
    f.tube(bend([(0, .14, 0), (.004, .175, .004), (.022, .19, .008), (.04, .165, .004)], 4), [.0115, .012, .0115, .012, .013, .0135, .013, .014, .0135, .013, .012, .009, .004], 'canvas', 8, flat=(1, .7))


def rocket(f):
    f.lathe([(0, .16), (.006, .155), (.016, .12), (.0165, .1), (.0165, -.06), (.013, -.065), (.0, -.05)], (0, 0, 0), 'red', 'z', 14)
    f.cyl(.0168, .03, (0, 0, .03), 'paper', 'z', 14, bevel=0); f.cyl(.0035, .5, (0, -.019, -.16), 'ash', 'z', 6, bevel=0)
    for z in (-.03, .08): f.lathe([(.0172, -.003), (.0185, 0), (.0172, .003)], (0, 0, z), 'string', 'z', 14)


def shell_red(f): f.cyl(.01, .05, (0, 0, .008), 'red', 'z', 12, bevel=.001); f.lathe([(0, -.03), (.0112, -.03), (.0112, -.026), (.0102, -.025), (.0102, -.012)], (0, 0, 0), 'brass', 'z', 12)


def parachute(f):
    """a ram-air canopy, two metres above the hands"""
    cells = 9
    def top(u, v):
        a = (u - .5) * 1.75; r = 2.05; b = .055 * abs(S(u * cells * math.pi)) ** .6
        x, y = S(a) * r, C(a) * r - r + 2.55
        z = .62 - v * 1.35; h = .17 * S(min(1, v * 1.12 + .12) * math.pi) ** .7
        return (x + S(a) * (h + b), y + C(a) * (h + b), z)
    def low(u, v):
        a = (u - .5) * 1.75; r = 2.05; return (S(a) * r, C(a) * r - r + 2.55, .58 - v * 1.31)
    f.grid(top, 54, 8, 'canvas#b9ad92'); f.grid(low, 18, 3, 'canvas#8d846f')
    f.grid(lambda u, v: tuple(Vector(top(u, 0)).lerp(Vector(low(u, 0)), v)), 18, 1, 'canvas#3a3630'); f.grid(lambda u, v: tuple(Vector(top(u, 1)).lerp(Vector(low(u, 1)), v)), 18, 1, 'canvas#8d846f')
    for s in (0, 1): f.grid(lambda u, v: tuple(Vector(top(s, u)).lerp(Vector(low(s, u)), v)), 8, 1, 'canvas#7a2a20')
    for i in range(0, 7):
        u = i / 6
        for v in (.12, .8):
            p = Vector(low(u, v)); q = Vector((.2 if u > .5 else -.2 if u < .5 else 0, .62, 0)); f.tube([p, q], .0035, 'string', 4)
    for s in (-1, 1): f.tube([(s * .2, .62, 0), (s * .22, .02, 0)], .008, 'black_leather', 6, flat=(1.8, .5)); f.tube([(s * .19, 0, 0), (s * .25, 0, 0)], .011, 'red', 8)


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
    'lmg': (lambda f: lmg(f, dict(BLACK, c='#5f5137')), 1024), 'lmg_2': (lambda f: lmg(f, dict(NIGHT, r='gun')), 1024), 'lmg_3': (lambda f: lmg(f, OD), 1024),
    'launcher': (lambda f: six(f, dict(BLACK, a='brass')), 1024), 'launcher_2': (lambda f: six(f, BARE), 1024), 'launcher_3': (lambda f: six(f, OD), 1024),
    'seeker': (lambda f: seeker(f, dict(GREY, a='coat#8a2a1c')), 1024), 'seeker_2': (lambda f: seeker(f, NIGHT), 1024), 'seeker_3': (lambda f: seeker(f, FDE), 1024),
    'axe': (axe, 512), 'hammer': (hammer, 512), 'recurve': (bow, 512), 'longbow': (longbow, 512), 'crossbow': (crossbow, 512),
    'harpoon_gun': (harpoon_gun, 768), 'harpoon': (harpoon, 256), 'torpedo': (torpedo, 256),
    'shotgun_double': (shotgun_double, 768), 'blunderbuss': (blunderbuss, 768),
    'pickaxe': (pickaxe, 512), 'pumpkin': (pumpkin, 512), 'pumpkin_small': (pumpkin_small, 256), 'cannonball': (cannonball, 256),
    'arrow': (arrow, 256), 'arrow_black': (arrow_black, 256), 'arrow_red': (arrow_red, 256),
    'bat': (bat, 256), 'sawblade': (sawblade, 256), 'grenade': (grenade, 256), 'bottle': (bottle, 256), 'rocket': (rocket, 256), 'shell': (shell_red, 128),
    'parachute': (parachute, 512),
}
