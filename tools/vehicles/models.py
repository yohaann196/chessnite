"""The vehicles themselves. x to the left, y up, z forward; wheels stand on y = 0."""
import math, os
from mathutils import Matrix
from shop import arc, bend, soft
from rails import boxcar, flatcar, shunter, tanker  # noqa: F401
from field import mg, mortar, sam, target, uav  # noqa: F401
from wrecks import carwreck, tankwreck  # noqa: F401

tau = math.tau


def axle(s, z, r, w, track, rim='body', n=1, **o):
    for k in (1, -1): s.wheel(k * track, r, z, r, w, rim, **o)
    s.cyl(.055, (-track + w * .4, r, z), (track - w * .4, r, z), 'dark', 10, lod=1); s.ball(.16, (.06, r, z), 'dark', 12, lod=1, squash=(1, 1, .9))
    with s.sides():
        # leaf springs and a damper
        for i in range(3): s.box((.06, .014, 1.1 - i * .28), (.46, r + .10 + i * .016, z), 'dark', bevel=0, lod=0)
        s.cyl(.028, (.62, r + .02, z + .12), (.56, r + .42, z + .2), 'dark', 8, lod=0)


def rear_lamps(s, x, y, z):
    """a cluster of three behind a guard, looking back"""
    with s.at(x, y, z, ry=180):
        s.box((.30, .11, .06), (0, 0, .02), 'dark', bevel=.01, lod=1)
        for i, g in enumerate(('lamp_red', 'lamp_amber', 'lamp')):
            s.lathe([(.040, 0), (.040, .012), (.030, .020), (0, .022)], ((i - 1) * .092, 0, .05), g, 'z', 14, smooth=70, lod=2 if i == 0 else 1)
        s.tube(bend([(-.17, -.07, .03), (-.17, -.07, .10), (.17, -.07, .10), (.17, -.07, .03)], .02, 2), .006, 'dark', 5, lod=0)


def cover(s, z0, z1, x, y0, y1, y2, hoops, role='canvas'):
    """canvas over hoops: it hangs a little between them and is laced to the side"""
    n = hoops - 1; R = .42
    prof = [(x, y0), (x, y0 + (y1 - y0) * .5), (x, y1)] + [(x - R + R * math.cos(a), y1 + (y2 - .10 - y1) * math.sin(a)) for a in (.35, .75, 1.15, 1.5)] + [(x * .33, y2 - .02), (0, y2)]
    line = prof + [(-a, b) for a, b in reversed(prof[:-1])]
    m = len(line) - 1

    def at(u, v):
        i = min(m - 1, int(u * m)); f = u * m - i; (ax, ay), (bx, by) = line[i], line[i + 1]
        px, py = ax + (bx - ax) * f, ay + (by - ay) * f
        q = v * n; g = abs(math.sin(q * math.pi)); top = max(0, min(1, (py - y0) / (y2 - y0)))
        sag = g * (.018 + .035 * top ** 2) + .010 * math.sin(px * 5 + q * 9) * g * top
        fold = .010 * (1 - top) * math.sin(q * 31 + math.sin(q * 5) * 2)
        l = math.hypot(px, py - y0) or 1
        return (px - math.copysign(sag * abs(px) / l + fold, px), py - sag * (py - y0) / l, z0 + (z1 - z0) * v)
    s.sheet(at, 26, n * 6, role, smooth=70)
    # front wall and the open back with the flap rolled up
    ring = line
    s.plate([(a, b) for a, b in ring], .012, (0, 0, z1 - .012), role, bevel=0)
    s.plate([(a * .985, b - .01) for a, b in ring], .01, (0, 0, z0 + .10), 'black', bevel=0)
    s.tube([(x * .97 * math.sin(t), y1 + (y2 - .06 - y1) * math.cos(t) ** .7, z0 - .03) for t in [(-1.25 + 2.5 * i / 12) for i in range(13)]], .055, role, 8, lod=1)
    with s.sides():
        for i in range(3): s.box((.035, .30, .012), (x * (.18 + i * .30), y2 - .20 - i * i * .055, z0 - .095), 'canvas2', bevel=.003, lod=0)
        s.tube([(x + .012, y0 + .035, z0 + .02), (x + .012, y0 + .035, z1 - .02)], .009, 'canvas2', 5, lod=1)
        k = int((z1 - z0) / .3)
        for i in range(k): s.tube([(x + .006, y0 + .05, z0 + .15 + i * .3), (x + .028, y0 - .16, z0 + .15 + i * .3)], .0045, 'rope', 4, lod=0)


def lorry(s, load):
    """six wheels, cab over the engine"""
    r, w, tr = .62, .40, 1.03
    F, R1, R2 = 2.42, -1.42, -2.86
    # chassis
    with s.sides(): s.box((.09, .24, 7.5), (.42, .98, -.28), 'dark', bevel=.012)
    for z in (3.3, .9, -.4, -2.14, -3.9): s.box((.80, .16, .10), (0, .98, z), 'dark', bevel=.01, lod=1)
    axle(s, F, r, w, tr); axle(s, R1, r, w, tr); axle(s, R2, r, w, tr)
    s.cyl(.05, (0, .74, F - .1), (0, .70, R1 + .1), 'dark', 10, lod=1); s.box((.5, .42, 1.0), (0, .92, .95), 'dark', bevel=.04, lod=1)
    # ---- cab
    X = 1.21
    arch = arc(F, r, .80, 149, 31, 9)
    low = [(1.46, 1.06), (F + .80 * math.cos(math.radians(149)), 1.06)] + arch[1:-1] + [(F + .80 * math.cos(math.radians(31)), 1.06), (3.40, 1.06), (3.47, 1.13), (3.47, 2.06), (1.46, 2.06)]
    s.prism(low, -X, X, 'body', .035, 3)
    up = [(1.48, 2.05), (3.465, 2.05), (3.27, 2.88), (3.14, 2.99), (1.60, 3.03), (1.48, 2.94)]
    s.prism(up, -X, X, 'body', .045, 3, wide=lambda z, y: 1 - .085 * (y - 2.05))
    s.tube(bend([(-X - .004, 2.055, 1.5), (-X - .004, 2.055, 3.475), (X + .004, 2.055, 3.475), (X + .004, 2.055, 1.5)], .06, 3), .011, 'body', 6, lod=1)
    # windscreen in two panes
    a = math.degrees(math.atan2(3.465 - 3.27, .83))
    for k in (1, -1):
        s.pane([(k * x, y) for x, y in ([(.035, .075), (1.06, .075), (.99, .70), (.96, .725), (.035, .725)] if k > 0 else [(.035, .725), (.96, .725), (.99, .70), (1.06, .075), (.035, .075)])], (0, 2.055, 3.465), rot=(-a, 0, 0), seal=.028)
        with s.at(0, 2.055, 3.465, rx=-a):
            s.tube([(k * .50, .02, .02), (k * .50, .05, .045), (k * .20, .40, .040)], .006, 'dark', 5, lod=0); s.box((.012, .44, .012), (k * .20, .36, .030), 'rubber', rot=(0, 0, k * 8), bevel=0, lod=0)
    with s.sides():
        # door: a pressed skin with a window in it
        tilt = math.degrees(math.atan(.085 * X))
        door = [(1.63, 2.02), (1.63, 1.50), (1.74, 1.47), (2.02, 1.445), (2.86, 1.445), (3.08, 1.36), (3.22, 1.36), (3.24, 1.40), (3.24, 2.02)]
        s.prism(door, X - .02, X + .016, 'body', .012, 2)
        s.prism([(1.69, 1.92), (1.69, 1.60), (3.16, 1.60), (3.16, 1.92)], X, X + .024, 'body', .012, 1, lod=1)
        with s.at(X, 2.05, 0, ry=90, rz=0, rx=0):
            with s.at(rx=-tilt):
                s.plate([(-3.235, .02), (-1.63, .02), (-1.63, .885), (-3.07, .885)], .016, (0, 0, -.004), 'body', bevel=.008, lod=1)
                s.pane([(-3.13, .10), (-1.98, .10), (-1.98, .79), (-3.005, .79)], (0, 0, .010), seal=.024)
                s.pane([(-1.93, .10), (-1.70, .10), (-1.70, .79), (-1.93, .79)], (0, 0, .010), seal=.020, lod=1)
                s.tube([(-1.955, .10, .02), (-1.955, .80, .02)], .010, 'body', 5, lod=0)
        s.handle((X + .022, 1.76, 1.82), (0, 90, 0), .13)
        for y in (1.62, 1.90): s.hinge((X + .014, y, 3.25), (0, 90, 0), .10)
        s.grab((X * .985, 2.18, 1.545), (X * .95, 2.72, 1.545), (.06, 0, 0))
        s.mirror((X + .0, 2.32, 3.30), (X + .30, 2.42, 3.52), turn=-6)
        # mudguard lip, steps, splash apron
        s.tube([(X + .008, y, z) for z, y in arch], .020, 'body', 6, lod=1)
        for y, z in ((.62, 1.60), (.98, 1.60)): s.box((.28, .035, .34), (X - .16, y, z), 'grid', bevel=.006, lod=1)
        for z in (1.45, 1.75): s.box((.02, .52, .03), (X - .28, .84, z), 'dark', bevel=.004, lod=0)
        s.lamp((X + .0, 1.30, 3.30), .035, (0, 90, 0), 'lamp_amber', deep=.02)
        # front: lamps in the bumper, shackles
        s.box((.40, .24, .05), (.92, 1.24, 3.475), 'body2', bevel=.015, lod=1); s.lamp((.86, 1.24, 3.51), .085, cage=True, deep=.03); s.lamp((1.04, 1.24, 3.505), .038, glass='lamp_amber', deep=.02)
        s.eye((.56, .92, 3.80), (90, 0, 0), .055, .018)
        s.box((.07, .16, .22), (.56, .92, 3.70), 'dark', bevel=.008, lod=1)
    s.prism([(3.42, .78), (3.62, .74), (3.70, .80), (3.70, 1.02), (3.64, 1.07), (3.42, 1.07)], -1.24, 1.24, 'body2', .014, 2)
    s.bolts([(x, .90, 3.70) for x in (-1.1, -.8, -.3, .3, .8, 1.1)], .013, .012, axis='z')
    s.slats(1.10, .46, 8, (0, 1.60, 3.47), 'body', deep=.045)
    s.plate(soft(1.24, .60, .04), .035, (0, 1.60, 3.466), 'body', bevel=.010, seg=2, hole=soft(1.10, .46, .02))
    # brush guard
    for x in (-.42, .42): s.tube(bend([(x, 1.02, 3.62), (x, 1.12, 3.70), (x, 1.92, 3.70), (x, 1.98, 3.49)], .07, 3), .021, 'dark', 8, lod=1)
    for y in (1.28, 1.60, 1.90): s.tube([(-.66, y, 3.70), (.66, y, 3.70)], .015, 'dark', 7, lod=1)
    # roof: hatch, marker lamps, horn, aerial
    s.lathe([(.44, 0), (.46, .02), (.46, .07), (.40, .09), (.38, .055), (0, .062)], (.42, 2.995, 2.35), 'body', seg=26)
    s.hinge((.42, 3.07, 1.90), (-90, 0, 0), .16); s.box((.10, .02, .02), (.42, 3.07, 2.62), 'dark', bevel=.004, lod=0)
    for x in (-.62, -.31, 0, .31, .62): s.box((.10, .045, .05), (x, 3.005, 3.08), 'lamp_amber', bevel=.012, seg=2, lod=0)
    s.lathe([(.012, 0), (.014, .22), (.045, .34), (.050, .345)], (-.35, 3.045, 2.62), 'dark', 'z', 12, lod=0); s.antenna((-.95, 3.0, 1.66), 2.3, 6)
    # ---- behind the cab: spare wheel, air intake, exhaust
    s.wheel(.62, 1.80, 1.17, .60, .36, turn=90); s.box((1.2, .10, .30), (.62, 1.16, 1.18), 'dark', bevel=.01, lod=1); s.box((.09, .95, .07), (.62, 1.62, .97), 'dark', bevel=.008, lod=1)
    s.tube(bend([(-.95, 1.15, 1.10), (-.95, 1.55, 1.10), (-.95, 3.10, 1.10), (-.95, 3.24, .98)], .10, 4), .052, 'dark', 12); s.lathe([(.085, 0), (.09, .02), (.09, .92), (.085, .94)], (-.95, 1.62, 1.10), 'steel', seg=16, lod=1)
    for i in range(9): s.lathe([(.0915, 0), (.0915, .022)], (-.95, 1.68 + i * .095, 1.10), 'black', seg=16, lod=0)
    s.cyl(.17, (-.52, 1.30, 1.15), (-.52, 2.35, 1.15), 'body2', 18, edge=.03); s.tube(bend([(-.52, 2.33, 1.15), (-.52, 2.72, 1.15), (-.52, 2.72, 1.32)], .10, 4), .075, 'dark', 12, lod=1)
    # ---- under the bed
    s.cyl(.27, (1.02, .86, -.02), (1.02, .86, .86), 'body2', 22, edge=.03)
    for z in (.14, .70): s.lathe([(.276, -.025), (.276, .025)], (1.02, .86, z), 'dark', 'z', 22, lod=1); s.box((.10, .30, .05), (.86, 1.10, z), 'dark', bevel=.005, lod=1)
    s.cyl(.045, (1.10, 1.10, .42), (1.13, 1.16, .42), 'dark', 12, lod=0)
    s.box((.50, .46, .86), (-1.0, .84, .42), 'body2', bevel=.02, seg=2); s.box((.012, .40, .78), (-1.254, .84, .42), 'body2', bevel=.008, lod=1); s.handle((-1.262, .96, .42), (0, -90, 0), .10)
    with s.sides():
        s.sheet(lambda u, v: (.82 + .44 * v, .62 + .76 * math.sin(math.radians(20 + 140 * u)), R1 + .02 + .76 * math.cos(math.radians(20 + 140 * u))), 10, 1, 'body2', thick=.012, lod=1)
        s.sheet(lambda u, v: (.82 + .44 * v, .62 + .76 * math.sin(math.radians(20 + 140 * u)), R2 - .02 + .76 * math.cos(math.radians(20 + 140 * u))), 10, 1, 'body2', thick=.012, lod=1)
        s.box((.42, .46, .012), (1.04, .60, R2 - .80), 'rubber', rot=(-4, 0, 0), bevel=.003, lod=1)
        rear_lamps(s, .92, 1.10, -4.12)
        s.eye((.42, 1.0, -4.08), (-90, 0, 0), .05, .016)
    s.box((2.30, .09, .10), (0, .98, -4.05), 'body2', bevel=.01); s.lathe([(.05, 0), (.05, .07), (.09, .08), (.09, .12), (.05, .13)], (0, .92, -4.05), 'dark', 'z', 14, rot=(0, 180, 0), lod=1)
    # ---- bed
    Z0, Z1, Y, B = -4.02, .86, 1.36, 1.23
    s.box((2 * B, .07, Z1 - Z0), (0, Y, (Z0 + Z1) / 2), 'planks', bevel=.006)
    with s.sides(): s.prism([(Z0, Y - .10), (Z1, Y - .10), (Z1, Y + .045), (Z0, Y + .045)], B - .05, B + .015, 'body', .010, 1)
    for i in range(8): s.box((2.30, .11, .07), (0, Y - .09, Z0 + .35 + i * .60), 'dark', bevel=.006, lod=1)
    H = .58
    with s.sides():
        # drop side: frame, pressed ribs, latches, hinges
        s.box((.035, H, Z1 - Z0 - .02), (B - .012, Y + .05 + H / 2, (Z0 + Z1) / 2), 'body', bevel=.006)
        for y in (.045, H / 2, H - .03): s.box((.05, .055, Z1 - Z0 - .04), (B + .012, Y + .05 + y, (Z0 + Z1) / 2), 'body', bevel=.014, seg=2, lod=1)
        for i in range(7): s.box((.056, H, .075), (B + .012, Y + .05 + H / 2, Z0 + .10 + i * .78), 'body', bevel=.016, seg=2, lod=1)
        for i in range(6): s.hinge((B + .03, Y + .05, Z0 + .49 + i * .78), (0, 90, 90), .14)
        for z in (Z0 + .035, Z1 - .035): s.box((.03, .10, .05), (B + .035, Y + .48, z), 'dark', bevel=.006, lod=0)
    for z, d in ((Z0 + .02, -1), (Z1 - .02, 1)):
        s.box((2 * B - .06, H, .035), (0, Y + .05 + H / 2, z), 'body', bevel=.006)
        for x in (-.95, -.475, 0, .475, .95): s.box((.075, H, .05), (x, Y + .05 + H / 2, z + d * .02), 'body', bevel=.014, lod=1)
        for y in (.045, H - .03): s.box((2 * B - .08, .055, .05), (0, Y + .05 + y, z + d * .02), 'body', bevel=.014, lod=1)
    with s.sides(): s.tube(bend([(.70, Y + .30, Z0 - .02), (.70, Y + .30, Z0 - .07), (.40, Y + .30, Z0 - .07), (.40, Y + .30, Z0 - .02)], .03, 2), .010, 'dark', 6, lod=0)
    top = Y + .05 + H
    if load == 'cover': cover(s, Z0 + .01, Z1 - .01, B + .012, top - .03, 2.62, 3.18, 6)
    else:
        for z in (Z0 + .08, -2.4, -.78, Z1 - .08):
            s.tube(bend([(-B + .02, top - .2, z), (-B + .02, top + .16, z)], .1, 3), .018, 'dark', 6, lod=1); s.tube([(B - .02, top - .2, z), (B - .02, top + .16, z)], .018, 'dark', 6, lod=1)
        # bows of the taken-off cover, tied together behind the cab
        for i in range(3): s.tube(bend([(-B + .04, top - .1, Z1 - .10 - i * .05), (-B + .04, 2.75, Z1 - .10 - i * .05), (B - .04, 2.75, Z1 - .10 - i * .05), (B - .04, top - .1, Z1 - .10 - i * .05)], .35, 5), .016, 'dark', 6, lod=1)


def truck(s): lorry(s, 'cover')
def crates(s): lorry(s, 'crates')


def port(s, x, y, z, w, h, tilt, bolts=True, side=1):
    """an armoured window in a bolted frame, on a wall that leans in by `tilt` degrees; faces to the left"""
    with s.at(x, y, z, ry=90 * side):
        with s.at(rx=-tilt):
            s.plate(soft(w + .16, h + .16, .05), .035, (0, 0, -.006), 'body', bevel=.010, seg=2, hole=soft(w, h, .03))
            s.plate(soft(w + .02, h + .02, .03), .010, (0, 0, -.004), 'glass', bevel=0)
            s.plate(soft(w + .005, h + .005, .03), .020, (0, 0, .002), 'rubber', bevel=0, lod=0, hole=soft(w - .04, h - .04, .02))
            if bolts:
                X, Y = w / 2 + .048, h / 2 + .048
                s.bolts([(a, b, .028) for a in (-X, 0, X) for b in (-Y, Y)] + [(a, 0, .028) for a in (-X, X)], .012, .009, axis='z')


def mrap(s):
    """patrol vehicle on two axles with a hull that sheds blast"""
    r, w, tr = .63, .42, 1.06; F, R = 2.08, -1.78
    axle(s, F, r, w, tr); axle(s, R, r, w, tr)
    V = lambda x, y0: [(0, y0), (.36, y0 + .04), (x, 1.40), (x, 1.62), (0, 1.62)]
    s.loft([(-2.90, V(1.02, 1.06)), (-2.35, V(1.02, .78)), (1.22, V(1.02, .74)), (1.40, V(.78, .74)), (2.78, V(.70, .84)), (3.00, V(.66, 1.10))], 'body2', .012, 1)
    # ---- crew compartment
    box = [(0, 1.40), (1.08, 1.40), (1.18, 1.50), (1.20, 1.74), (1.08, 2.74), (.97, 2.84), (0, 2.875)]
    s.loft([(-2.95, box), (.96, box), (1.54, [(0, 1.40), (1.06, 1.40), (1.15, 1.50), (1.16, 1.72), (1.11, 1.94), (1.05, 1.99), (0, 2.0)])], 'body', .030, 3)
    tilt = math.degrees(math.atan(.12))
    X = lambda y: 1.20 - .12 * (y - 1.74)
    # windscreen: two thick panes
    a = math.degrees(math.atan2(1.54 - .96, .875))
    with s.at(0, 1.995, 1.545, rx=-a):
        for k in (1, -1):
            with s.at(k * .50, .52, 0): 
                s.plate(soft(.98, .84, .06), .045, (0, 0, -.012), 'body', bevel=.012, seg=2, hole=soft(.80, .66, .03))
                s.plate(soft(.82, .68, .03), .008, (0, 0, .002), 'glass', bevel=0); s.plate(soft(.805, .665, .03), .018, (0, 0, .004), 'rubber', bevel=0, lod=0, hole=soft(.765, .625, .02))
                s.bolts([(x, y, .032) for x in (-.445, -.15, .15, .445) for y in (-.375, .375)] + [(x, 0, .032) for x in (-.445, .445)], .012, .009, axis='z')
                s.tube([(k * .1, -.43, .05), (k * .1, -.38, .065), (-k * .20, .06, .045)], .007, 'dark', 5, lod=0); s.box((.014, .50, .014), (-k * .20, .02, .034), 'rubber', rot=(0, 0, k * 10), bevel=0, lod=0)
    with s.sides():
        # front door
        with s.at(X(1.74), 1.74, 0, ry=90, rx=-tilt):
            s.plate([(-1.20, -.28), (-.22, -.28), (-.22, .97), (-.98, .97), (-1.20, .52)], .030, (0, 0, -.004), 'body', bevel=.010, seg=2, lod=1)
            for y in (-.10, .30, .74): s.hinge((-.98 - (.22 if y < .6 else .02), y, .012), (0, 0, 0), .16, .020, 'body2', .06)
        port(s, X(2.36), 2.36, .66, .58, .46, tilt)
        s.handle((X(1.86) + .024, 1.86, .34), (-tilt, 90, 0), .17); s.grab((1.17, 1.72, .12), (1.10, 2.42, .12), (.075, 0, 0), .011)
        # rear windows and firing ports
        for z in (-.52, -1.42, -2.32):
            port(s, X(2.36), 2.36, z, .54, .40, tilt)
            with s.at(X(1.98), 1.98, z, ry=90, rx=-tilt): s.lathe([(.085, -.01), (.085, .022), (.06, .030), (.055, .018), (0, .020)], role='body2', axis='z', seg=16, lod=1); s.hinge((0, .085, .012), (0, 0, 90), .07)
        # steps, boxes, tools
        for y, d in ((.62, .02), (.98, 0)): s.box((.30, .035, .46), (1.02 + d, y, .62), 'grid', bevel=.006, lod=1)
        for z in (.42, .82): s.tube([(.90, 1.42, z), (1.06, .98, z), (1.08, .60, z)], .018, 'dark', 6, lod=1)
        s.box((.30, .40, .70), (1.12, 1.16, -.62), 'body2', bevel=.022, seg=2); s.box((.012, .34, .62), (1.272, 1.16, -.62), 'body2', bevel=.004, lod=1); s.handle((1.28, 1.24, -.62), (0, 90, 0), .09)
        s.strip([(R + .72, 1.00), (R + .60, 1.34), (R - .60, 1.34), (R - .74, 1.02)], .84, 1.26, .018, 'body2')
        s.strip([(1.34, 1.02), (1.42, 1.40), (1.70, 1.53), (2.56, 1.50), (2.84, 1.34), (2.90, 1.10)], .76, 1.26, .022, 'body', .008)
        s.box((.40, .40, .012), (1.05, .74, R - .74), 'rubber', rot=(-5, 0, 0), bevel=0, lod=1)
        s.mirror((1.10, 2.10, 1.42), (1.46, 2.16, 1.62), (.20, .34), turn=-8)
        # front lamps in armoured boxes on the wings
        s.box((.34, .24, .22), (1.00, 1.42, 2.86), 'body', bevel=.020, seg=2); s.lamp((.95, 1.43, 2.975), .080, cage=True, deep=.03); s.lamp((1.10, 1.43, 2.973), .036, glass='lamp_amber', deep=.02)
        s.eye((.52, 1.06, 3.30), (90, 0, 0), .06, .020); s.box((.06, .20, .24), (.52, 1.06, 3.16), 'dark', bevel=.008, lod=1)
        rear_lamps(s, .98, 1.50, -2.96); s.eye((.60, 1.16, -2.96), (-90, 0, 0), .055, .018)
        s.antenna((.88, 2.85, -2.70), 2.5, 7)
    # ---- bonnet
    B = lambda x, y0, y1: [(0, y0), (x - .05, y0), (x, y0 + .05), (x, y1 - .16), (x - .10, y1 - .035), (0, y1)]
    s.loft([(1.46, B(.86, 1.36, 1.965)), (2.92, B(.78, 1.28, 1.76)), (3.05, B(.75, 1.30, 1.70))], 'body', .025, 3)
    lean = math.degrees(math.atan2(1.965 - 1.76, 1.46))
    with s.at(0, 1.845, 2.32, rx=-90 + lean): s.slats(.86, .46, 8, (0, .06, .008), 'body', deep=.022, tilt=30)
    with s.sides():
        for z in (1.78, 2.60): s.hinge((.80 + (2.92 - z) * .055, 1.72 + (2.92 - z) * .14, z), (0, 90, 0), .09)
        s.slats(.62, .20, 5, (.835, 1.60, 2.06), 'body', (0, 87, 0), .02); s.tube([(.40, 1.86 - .02, 1.62), (.40, 1.80, 2.86)], .010, 'body', 5, lod=0)
    s.slats(1.16, .30, 5, (0, 1.50, 3.052), 'body', deep=.040); s.plate(soft(1.32, .44, .05), .040, (0, 1.50, 3.040), 'body', bevel=.012, seg=2, hole=soft(1.16, .30, .03))
    s.prism([(3.02, .86), (3.24, .80), (3.34, .88), (3.34, 1.12), (3.26, 1.20), (3.02, 1.20)], -1.22, 1.22, 'body2', .016, 2)
    s.bolts([(x, 1.0, 3.34) for x in (-1.08, -.76, .76, 1.08)], .014, .012, axis='z')
    for x in (-.46, .46): s.tube(bend([(x, 1.18, 3.24), (x, 1.24, 3.32), (x, 1.76, 3.32), (x, 1.80, 3.08)], .07, 3), .024, 'dark', 8, lod=1)
    for y in (1.36, 1.68): s.tube([(-.74, y, 3.32), (.74, y, 3.32)], .018, 'dark', 7, lod=1)
    # exhaust and intake on the right
    s.tube(bend([(-1.00, 1.30, 1.40), (-1.24, 1.42, 1.44), (-1.24, 2.94, 1.30), (-1.24, 3.06, 1.16)], .10, 4), .050, 'dark', 11); s.lathe([(.075, 0), (.08, .02), (.08, .80), (.075, .82)], (-1.24, 1.86, 1.40), 'steel', seg=14, rot=(-5, 0, 0), lod=1)
    s.box((.24, .34, .34), (1.02, 2.08 - .10, 1.76), 'body2', bevel=.03, seg=2, lod=1)
    # ---- back: door, wheel, ladder
    s.plate(soft(1.06, 1.24, .05), .035, (0, 2.06, -2.945), 'body', rot=(0, 180, 0), bevel=.010, seg=2)
    with s.at(-.30, 2.44, -2.985, ry=180): s.plate(soft(.34, .28, .04), .02, (0, 0, 0), 'body', bevel=.006, hole=soft(.24, .18, .02)); s.plate(soft(.25, .19, .02), .006, (0, 0, .001), 'glass', bevel=0)
    for y in (1.62, 2.06, 2.50): s.hinge((.56, y, -2.985), (0, 180, 0), .16, .020, 'body2', .06)
    s.box((.12, .90, .10), (.08, 1.98, -3.03), 'dark', bevel=.01, lod=1); s.wheel(.05, 1.92, -3.22, .52, .28, turn=90)
    s.handle((-.44, 1.92, -2.985), (0, 180, 0), .15)
    s.box((1.30, .05, .34), (0, .96, -3.12), 'grid', bevel=.008, lod=1); s.box((2.30, .20, .16), (0, 1.12, -3.0), 'body2', bevel=.018, seg=2)
    for x in (-.92, -.66): s.tube([(x, 1.60, -2.99), (x, 2.82, -2.99), (x, 2.90, -2.86)], .012, 'dark', 6, lod=1)
    for i in range(4): s.tube([(-.92, 1.72 + i * .30, -2.99), (-.66, 1.72 + i * .30, -2.99)], .010, 'dark', 5, lod=0)
    # ---- roof
    for x, z in ((.48, -2.15), (-.48, -2.15)):
        s.plate(soft(.62, .62, .06), .045, (x, 2.853, z), 'body', rot=(-90, 0, 0), bevel=.012, seg=2, lod=1); s.hinge((x, 2.905, z + .30), (-90, 0, 90), .20); s.handle((x, 2.90, z - .16), (-90, 0, 0), .10)
    s.box((.84, .20, .52), (0, 2.96, .52), 'body2', bevel=.03, seg=2); s.slats(.60, .11, 4, (0, 2.96, .782), 'body2', deep=.012)
    with s.sides():
        for z in (-2.75, -1.5): s.tube(bend([(1.02, 2.80, z), (1.02, 2.93, z), (1.02, 2.93, z + 1.0), (1.02, 2.80, z + 1.0)], .05, 3), .014, 'dark', 6, lod=1)
        for i in range(4): s.lathe([(.040, 0), (.040, .16), (.032, .165), (.030, .10), (0, .10)], (.86, 2.93, .28 - i * .11), 'dark', seg=10, rot=(24, 0, -34 - i * 6), lod=1)
        s.box((.05, .06, .46), (.84, 2.90, .12), 'dark', bevel=.008, lod=1)
    s.lathe([(.70, 0), (.70, .10), (.66, .13), (.56, .13), (.55, .06), (0, .06)], (0, 2.86, -.62), 'body2', seg=30, smooth=30)
    for i in range(8):
        if i == 4: continue
        with s.at(0, 3.0, -.62, ry=i * 45):
            gun = i == 0
            if gun:
                for k in (1, -1): s.plate([(k * x, y) for x, y in ([(.07, 0), (.27, 0), (.31, .56), (.07, .56)] if k > 0 else [(.07, .56), (.31, .56), (.27, 0), (.07, 0)])], .014, (0, 0, .62), 'body', rot=(6, 0, 0), bevel=.004)
            else:
                win = i in (1, 7, 2, 6)
                s.plate([(-.27, 0), (.27, 0), (.31, .56), (-.31, .56)], .014, (0, 0, .62), 'body', rot=(6, 0, 0), bevel=.004)
                if win: s.plate(soft(.34, .26, .03), .016, (0, .33, .672), 'body2', rot=(6, 0, 0), bevel=.005, lod=1, hole=soft(.27, .19, .02)); s.plate(soft(.275, .195, .02), .006, (0, .33, .672), 'glass', rot=(6, 0, 0), bevel=0, lod=1)
    with s.at(0, 3.36, -.14): s.mg()


def apc(s):
    """eight wheels, a wedge of a bow, a small turret with a cannon"""
    r, w, tr = .58, .38, 1.13; Zs = (2.45, 1.10, -.78, -2.12)
    for z in Zs: axle(s, z, r, w, tr, hub=.7)
    # tub between the wheels, then the armour above them
    T = lambda y0, y1: [(0, y0), (.70, y0), (.84, y0 + .12), (.84, y1), (0, y1)]
    s.loft([(-3.45, T(.86, 1.3)), (-3.1, T(.52, 1.3)), (2.7, T(.52, 1.3)), (3.42, T(.96, 1.3))], 'body2', .012, 1)
    s.loft([
        (-3.52, [(0, 1.20), (1.26, 1.20), (1.36, 1.28), (1.38, 1.46), (1.13, 2.08), (1.06, 2.13), (0, 2.15)]),
        (-3.36, [(0, 1.16), (1.30, 1.16), (1.41, 1.26), (1.43, 1.46), (1.14, 2.18), (1.06, 2.23), (0, 2.26)]),
        (1.62, [(0, 1.16), (1.30, 1.16), (1.41, 1.26), (1.43, 1.46), (1.13, 2.14), (1.05, 2.19), (0, 2.22)]),
        (3.00, [(0, 1.14), (1.26, 1.14), (1.37, 1.22), (1.38, 1.36), (1.12, 1.71), (1.04, 1.75), (0, 1.78)]),
        (3.74, [(0, 1.08), (1.10, 1.08), (1.20, 1.13), (1.21, 1.19), (1.04, 1.32), (.98, 1.34), (0, 1.36)]),
    ], 'body', .022, 2)
    # skirt with an arch over every wheel
    A = .665; out = [(-3.42, 1.42), (-3.42, 1.02)]
    for z in reversed(Zs):
        h = max(.0, 1.02 - r); a = math.degrees(math.asin(h / A)); out += arc(z, r, A, 180 - a, a, 7)
    out += [(3.24, 1.02), (3.40, 1.18), (3.40, 1.34), (3.0, 1.42)]
    out = [q for i, q in enumerate(out) if i == 0 or math.dist(q, out[i - 1]) > .012]
    ok = [out[0]]
    for q in out[1:]:
        if q[0] >= ok[-1][0] - 1e-6 or q[1] > 1.3: ok.append(q)
    with s.sides():
        s.prism(ok, 1.385, 1.425, 'body', .008, 1)
        for z in Zs: s.tube([(1.43, y, q) for q, y in arc(z, r, A, 158, 22, 8)], .016, 'body2', 5, lod=1)
        for z in (-1.45, .16, 1.78): s.bolts([(1.425, 1.34, z + d) for d in (-.30, -.10, .10, .30)], .013, .010, axis='x')
        # side: hatch, exhaust, stowage, tools, vision blocks
        tilt = math.degrees(math.atan2(.29, .72)); P = lambda y: 1.43 - .29 * (y - 1.46) / .72
        with s.at(P(1.80), 1.80, -.20, ry=90, rx=-tilt): s.plate(soft(.74, .50, .07), .035, (0, 0, -.005), 'body', bevel=.010, seg=2, lod=1); s.hinge((-.38, .12, .010), (0, 0, 0), .12, .018); s.hinge((-.38, -.12, .010), (0, 0, 0), .12, .018); s.handle((.20, 0, .028), (0, 0, 0), .14)
        for z in (-1.45, -2.50):
            s.box((.30, .32, .86), (1.40, 1.72, z), 'body2', rot=(0, 0, 20), bevel=.025, seg=2); s.box((.012, .26, .78), (1.555, 1.775, z), 'body2', rot=(0, 0, 20), bevel=.004, lod=1)
            for d in (-.25, .25): s.box((.03, .10, .04), (1.57, 1.80, z + d), 'dark', rot=(0, 0, 20), bevel=.004, lod=0)
        with s.at(P(1.72), 1.72, 1.05, ry=90, rx=-tilt): s.spade((0, .02, .03), (0, 90, 0))
        s.lamp((.96, 1.50, 3.40), .080, (-6, 6, 0), cage=True, deep=.12); s.box((.26, .22, .16), (.97, 1.47, 3.30), 'body', bevel=.02, seg=2, lod=1); s.lamp((1.13, 1.38, 3.47), .032, (0, 14, 0), 'lamp_amber', deep=.06)
        s.eye((.56, 1.05, 3.72), (90, 0, 0), .06, .020); s.eye((.60, 1.10, -3.50), (-90, 0, 0), .06, .020)
        for i in range(3): s.box((.20, .085, .10), (.56 + (i - 1) * .235, 2.02 - abs(i - 1) * .012, 2.13 - abs(i - 1) * .055), 'body2', rot=(0, (i - 1) * 24, 0), bevel=.012, lod=1); s.box((.155, .048, .012), (.56 + (i - 1) * .245, 2.022 - abs(i - 1) * .012, 2.182 - abs(i - 1) * .055), 'glass', rot=(0, (i - 1) * 24, 0), bevel=0, lod=1)
        s.lathe([(.32, 0), (.33, .02), (.33, .055), (.29, .075), (0, .080)], (.56, 2.165, 1.62), 'body', seg=24, rot=(2, 0, 0), lod=1); s.hinge((.56, 2.235, 1.36), (-90, 0, 90), .14)
        s.box((.30, .10, .014), (.98, 1.06, -3.52), 'rubber', bevel=0, lod=1); rear_lamps(s, 1.12, 1.92, -3.44)
        s.antenna((.90, 2.23, -3.15), 2.4, 8)
        # rear doors
        s.plate(soft(.56, .82, .05), .035, (.31, 1.68, -3.50), 'body', rot=(9, 180, 0), bevel=.010, seg=2, lod=1); s.handle((.12, 1.70, -3.53), (9, 180, 90), .13)
        for y in (1.42, 1.92): s.hinge((.60, y, -3.545 + (y - 1.42) * .13), (9, 180, 0), .12, .018)
        s.box((.17, .09, .02), (.31, 1.94, -3.505), 'glass', rot=(9, 0, 0), bevel=0, lod=1)
    s.tube(bend([(-1.36, 1.98, 1.30), (-1.36, 1.98, .10), (-1.36, 1.98, .02), (-1.42, 1.94, -.10)], .08, 3), .075, 'dark', 12); s.box((.04, .20, 1.0), (-1.44, 1.98, .72), 'grid', bevel=.006, lod=1)
    for z in (.30, .72, 1.14): s.box((.10, .05, .04), (-1.32, 1.88, z), 'dark', bevel=.004, lod=0)
    # bow plate folded back, louvres, tow cable
    with s.at(0, 1.56, 3.38, rx=-90 + 30): s.plate(soft(1.30, .52, .05), .022, (0, 0, .012), 'body2', bevel=.006, lod=1); s.tube([(-.5, -.18, .045), (.5, -.18, .045)], .010, 'dark', 5, lod=0)
    lean = math.degrees(math.atan2(2.22 - 1.78, 1.38))
    with s.at(-.42, 1.995, 2.32, rx=-90 + lean): s.slats(.62, .60, 9, (0, 0, .010), 'body', deep=.022, tilt=30); s.plate(soft(.72, .70, .04), .022, (0, 0, 0), 'body', bevel=.006, lod=1, hole=soft(.62, .60, .02))
    s.tube([(-1.02 + math.sin(i * .5) * .02, 2.205 + (.0 if i < 10 else 0), -3.0 + i * .30) for i in range(14)], .016, 'steel', 6, lod=1)
    # ---- turret
    with s.at(0, 2.20, -.55):
        s.lathe([(.86, -.02), (.86, .06), (.80, .08)], role='body2', seg=32, lod=1)
        O = [(-1.12, .46), (-.92, .60), (.30, .80), (.78, .52), (1.02, .26)]
        L = lambda k, y: [(x * k, y, z) for z, x in O]
        s.loft([(z, [(0, .06), (x, .06), (x * 1.02, .20), (x * .80, h - .03), (x * .74, h), (0, h + .015)]) for (z, x), h in zip(O, (.50, .56, .62, .58, .42))], 'body', .018, 2)
        # cannon with sleeve and flash hider
        s.box((.30, .28, .34), (0, .30, .92), 'body2', bevel=.03, seg=2); s.cyl(.072, (0, .31, 1.02), (0, .31, 1.62), 'dark', 14, edge=.012); s.cyl(.040, (0, .31, 1.60), (0, .31, 3.0), 'gun', 12); s.lathe([(.042, 0), (.058, .02), (.058, .20), (.050, .22), (.030, .22), (.028, .10), (0, .10)], (0, .31, 2.98), 'gun', 'z', 14, lod=1)
        for i in range(4): s.lathe([(.060, 0), (.060, .014)], (0, .31, 3.02 + i * .045), 'black', 'z', 14, lod=0)
        s.cyl(.016, (.17, .29, 1.02), (.17, .29, 1.42), 'gun', 8, lod=1)
        # sight, hatches, launchers, basket
        s.box((.30, .30, .36), (-.44, .72, .16), 'body', bevel=.025, seg=2); s.box((.22, .18, .012), (-.44, .74, .345), 'glass', bevel=0); s.box((.32, .03, .12), (-.44, .885, .38), 'body', bevel=.006, lod=1)
        s.lathe([(.27, 0), (.28, .02), (.28, .055), (.24, .07), (0, .075)], (.34, .585, -.18), 'body', seg=22, lod=1); s.hinge((.34, .655, -.42), (-90, 0, 90), .14)
        for i in range(5):
            a = math.radians(-80 + i * 40); s.box((.13, .07, .05), (.34 + .33 * math.sin(a), .635, -.18 + .33 * math.cos(a)), 'dark', rot=(0, math.degrees(a), 0), bevel=.010, lod=0)
        with s.sides():
            for i in range(4):
                with s.at(.78 - i * .012, .30 + (i % 2) * .10, .34 - (i // 2) * .13, ry=52, rx=-30): s.lathe([(.040, -.02), (.040, .19), (.032, .195), (.030, .12), (0, .12)], role='dark', axis='z', seg=10, lod=1)
            for z in (-.35, -.75): s.eye((.60, .50, z), (0, 90, 0), .035, .010, lod=0)
        for y in (.18, .40): s.tube(bend([(-.52, y, -1.05), (-.52, y, -1.52), (.52, y, -1.52), (.52, y, -1.05)], .06, 3), .012, 'dark', 6, lod=1)
        for x in (-.50, -.17, .17, .50): s.tube([(x, .18, -1.50), (x, .40, -1.50)], .010, 'dark', 5, lod=1)
        s.sheet(lambda u, v: ((u - .5) * .98, .22 + .20 * math.sin(v * math.pi) ** .6 + .02 * math.sin(u * 9), -1.06 - v * .42), 12, 6, 'canvas', lod=1, thick=.02)
        s.antenna((-.30, .58, -.85), 1.9, 6)
        s.box((.05, .16, .05), (.0, .66, -.62), 'dark', bevel=.006, lod=1); s.lathe([(.05, 0), (.06, .05), (.02, .09), (0, .09)], (0, .74, -.62), 'dark', seg=12, lod=1)


def howitzer(s):
    """a towed gun with its trails spread, laid at 24 degrees"""
    r, w = .55, .30
    for k in (1, -1): s.wheel(k * 1.08, r, 0, r, w, hub=.6)
    # carriage
    s.cyl(.085, (-.95, r, 0), (.95, r, 0), 'body2', 14, edge=.01); s.prism([(-.55, .42), (.42, .42), (.62, .58), (.62, .74), (.30, .90), (-.45, .90), (-.60, .74)], -.44, .44, 'body', .03, 3)
    s.lathe([(.46, .02), (.50, .05), (.50, .09), (.20, .16), (.12, .30), (.12, .46)], (0, 0, .16), 'body2', seg=26, lod=2)
    for i in range(8): s.box((.022, .055, .34), (.30 * math.sin(i * tau / 8), .115, .16 + .30 * math.cos(i * tau / 8)), 'body2', rot=(0, i * 45, 0), bevel=.004, lod=0)
    s.lathe([(.36, 0), (.36, .10), (.30, .14), (0, .14)], (0, .88, -.08), 'body2', seg=24)
    # cheeks that carry the trunnions
    with s.sides():
        s.prism([(-.48, 1.0), (.34, 1.0), (.30, 1.20), (.04, 1.58), (-.16, 1.64), (-.34, 1.56), (-.46, 1.26)], .25, .31, 'body', .012, 2)
        s.lathe([(.10, 0), (.10, .05), (.07, .07), (0, .07)], (.31, 1.45, -.16), 'dark', 'x', 16, lod=1); s.bolts([(.312, 1.45 + .15 * math.cos(a), -.16 + .15 * math.sin(a)) for a in [i * tau / 6 for i in range(6)]], .012, .010, axis='x')
        # trails: box girders with a spade, a handspike and a towing eye
        with s.at(.40, .62, -.42, ry=180 - 15.5, rx=6.2):
            s.box((.20, .24, 4.3), (0, 0, 2.15), 'body', bevel=.018, seg=2)
            for z in (.25, 1.4, 2.6, 3.8): s.box((.215, .255, .07), (0, 0, z), 'body', bevel=.012, lod=1)
            s.box((.23, .30, .30), (0, 0, .0), 'body2', bevel=.03, seg=2); s.cyl(.045, (0, -.20, 0), (0, .20, 0), 'dark', 12, lod=1)
            with s.at(0, -.02, 4.30, rx=-6.2):
                s.prism([(-.10, .26), (.04, .26), (.12, -.10), (.34, -.42), (.30, -.44), (.02, -.14)], -.42, .42, 'body2', .012, 2)
                for x in (-.28, 0, .28): s.prism([(-.35, .10), (.04, .22), (.08, -.08), (-.02, -.06)], x - .012, x + .012, 'body2', 0, 1, lod=1)
                s.tube(bend([(-.12, .30, -.30), (-.12, .44, -.30), (.12, .44, -.30), (.12, .30, -.30)], .03, 2), .014, 'dark', 6, lod=1)
            s.tube([(-.13, .06, 1.0), (-.13, .06, 3.1)], .020, 'wood', 7, lod=1)
            for z in (1.1, 3.0): s.box((.035, .06, .04), (-.12, .06, z), 'dark', bevel=.004, lod=0)
            s.grab((.06, .12, 3.2), (.06, .12, 3.55), (0, .09, 0), .011)
        # shield
        s.plate([(0, 0), (.62, .02), (.70, .30), (.66, .92), (.48, 1.12), (0, 1.12)], .012, (.30, .80, .46), 'body', rot=(-9, 8, 0), bevel=.004); s.plate([(0, 0), (.58, 0), (.50, .32), (0, .34)], .012, (.32, .45, .48), 'body2', rot=(-3, 8, 0), bevel=.004)
        for x, y in ((.36, 1.0), (.86, 1.0), (.90, 1.55), (.40, 1.80)): s.bolts([(x, y, .475 - (y - .8) * .158 - (x - .3) * .14)], .014, .012, axis='z')
        s.tube([(.70, 1.30, .30), (.40, 1.02, -.10)], .018, 'dark', 6, lod=1); s.tube([(.55, .86, .42), (.40, .72, .20)], .018, 'dark', 6, lod=1)
        # balancing rams
        s.cyl(.060, (.40, .86, .30), (.37, 1.30, .56), 'body2', 14, edge=.012); s.cyl(.034, (.37, 1.28, .55), (.345, 1.68, .78), 'steel', 10, lod=1); s.ball(.055, (.345, 1.70, .79), 'dark', 10, lod=1)
    # ---- the gun itself, about its trunnions
    with s.at(0, 1.45, -.16, rx=-24):
        # cradle and recoil gear
        s.box((.36, .16, 2.9), (0, -.17, .78), 'body', bevel=.025, seg=2); s.box((.30, .06, 2.7), (0, -.075, .80), 'dark', bevel=.008, lod=1)
        for z in (-.55, .20, 1.0, 1.8, 2.18): s.box((.40, .20, .06), (0, -.17, z), 'body', bevel=.012, lod=1)
        with s.sides():
            s.cyl(.075, (.135, .27, -.62), (.135, .27, 2.02), 'body', 16, edge=.014); s.lathe([(.040, 0), (.040, .06), (.030, .07), (0, .07)], (.135, .27, 2.02), 'steel', 'z', 10, lod=1)
            for z in (-.45, .55, 1.7): s.lathe([(.082, -.03), (.082, .03)], (.135, .27, z), 'dark', 'z', 16, lod=1)
        for z in (-.45, .55, 1.70): s.box((.40, .10, .07), (0, .17, z), 'body2', bevel=.014, lod=1)
        # barrel: breech ring, reinforce, tube, brake with two baffles
        s.lathe([(.145, -1.0), (.150, -.98), (.150, 1.55), (.125, 1.62), (.120, 2.6), (.100, 5.05), (.100, 5.10)], (0, .06, 0), 'body2', 'z', 24)
        s.lathe([(.10, 5.08), (.150, 5.13), (.155, 5.22), (.110, 5.26), (.110, 5.36), (.160, 5.42), (.165, 5.54), (.150, 5.60), (.085, 5.60), (.080, 5.30), (0, 5.30)], (0, .06, 0), 'body2', 'z', 24)
        with s.sides():
            for z in (5.17, 5.48): s.box((.10, .15, .055), (.125, .06, z), 'body2', bevel=.012, lod=1); s.box((.012, .10, .035), (.176, .06, z), 'black', bevel=0, lod=1)
        s.box((.44, .46, .46), (0, .05, -1.08), 'body2', bevel=.035, seg=3); s.box((.20, .38, .24), (-.02, .05, -1.34), 'steel', bevel=.02, seg=2); s.lathe([(.10, 0), (.10, .02), (.06, .03), (0, .03)], (0, .06, -1.46), 'dark', 'z', 16, rot=(0, 180, 0), lod=1)
        s.tube(bend([(.22, .12, -1.10), (.32, .14, -1.12), (.34, .42, -1.20)], .04, 3), .016, 'dark', 7, lod=1); s.ball(.030, (.34, .44, -1.21), 'dark', 8, lod=1)
        # loading tray
        s.sheet(lambda u, v: (-.10 + .10 * math.cos(math.pi * (1 + u)) + .10, -.17 + .10 * math.sin(math.pi * (1 + u)) + .02, -1.36 - .62 * v), 8, 2, 'body2', thick=.008, lod=1)
        # sight on the left, elevation quadrant
        s.box((.10, .10, .22), (.40, .20, -.40), 'dark', bevel=.012, lod=1); s.cyl(.032, (.40, .24, -.42), (.40, .56, -.42), 'dark', 12, edge=.006, lod=1); s.box((.085, .12, .10), (.40, .60, -.40), 'dark', bevel=.014, seg=2, lod=1); s.lathe([(.026, 0), (.028, .05), (.022, .05), (0, .045)], (.40, .60, -.35), 'glass', 'z', 12, lod=1)
    # hand wheels
    for x, y, z in ((.52, 1.10, -.62), (-.52, 1.16, -.62)):
        s.lathe([(.145, -.012), (.160, 0), (.145, .012), (.130, 0), (.145, -.012)], (x, y, z), 'dark', 'x', 22, lod=1); s.lathe([(.035, -.02), (.035, .02), (0, .03)], (x, y, z), 'dark', 'x', 10, lod=1)
        for a in (0, 60, 120): s.tube([(x, y - .14 * math.cos(math.radians(a)), z - .14 * math.sin(math.radians(a))), (x, y + .14 * math.cos(math.radians(a)), z + .14 * math.sin(math.radians(a)))], .010, 'dark', 5, lod=0)
        s.cyl(.022, (x * .60, y, z + .02), (x, y, z), 'dark', 8, lod=1); s.cyl(.014, (x + (.03 if x > 0 else -.03), y + .10, z), (x + (.12 if x > 0 else -.12), y + .10, z), 'wood', 8, lod=0)


def jeep(s):
    """four-door field car: the body is artie31's off-road vehicle (CC0), everything bolted to it is ours"""
    k = .68; T = Matrix(((k, 0, 0, 0), (0, 0, k, 0), (0, -k, 0, 0), (0, 0, 0, 1)))
    spare = lambda c: c.z < -2.76 * k and -.86 * k < c.x < .30 * k and 1.06 * k < c.y < 2.28 * k
    s.model(os.environ['OFFROAD'], T, {
        'soviet military vehicle paint': 'body', 'glow orange': 'lamp_amber', 'glow red': 'lamp_red', 'glow yellow': 'lamp', 'black plastic': 'rubber', 'mirror': 'mirror',
        'soviet military black metal': 'dark', 'fake glass': 'glass', 'metal bare': 'steel',
    }, keep=lambda role, c: not (role == 'dark' and (spare(c) or c.z > 9)), bevel=.007)
    r, w, tr = .392, .245, .765
    for z in (1.297, -1.157):
        for e in (1, -1): s.wheel(e * tr, r, z, r, w, hub=.5)
        s.cyl(.040, (-tr + .1, r, z), (tr - .1, r, z), 'dark', 10, lod=1); s.ball(.11, (.05, r, z), 'dark', 10, lod=1)
        with s.sides():
            for i in range(2): s.box((.05, .014, .84 - i * .24), (.42, r + .07 + i * .016, z), 'dark', bevel=0, lod=0)
    s.wheel(-.19, 1.135, -2.06, .385, .225, turn=-90, hub=.3)
    s.box((1.2, .10, 3.3), (0, .50, 0), 'dark', bevel=.02, lod=1); s.tube(bend([(.30, .42, .6), (.30, .42, -1.6), (.62, .40, -1.9)], .15, 3), .028, 'dark', 8, lod=1)
    # hatch in the roof with a gun on its ring
    s.lathe([(.43, -.03), (.43, .045), (.40, .06), (.34, .06), (.335, .02), (0, .02)], (0, 2.0, -.42), 'body2', seg=26, smooth=30)
    s.plate(soft(.62, .56, .10), .030, (0, 2.05, -1.12), 'body', rot=(-86, 0, 0), bevel=.010, seg=2, lod=1); s.hinge((.18, 2.09, -.84), (-90, 0, 90), .12); s.hinge((-.18, 2.09, -.84), (-90, 0, 90), .12)
    with s.at(0, 2.42, .02): s.mg(shield='body')
    s.tube(bend([(-.30, 2.03, -.12), (-.30, 2.16, -.06), (.30, 2.16, -.06), (.30, 2.03, -.12)], .06, 3), .014, 'dark', 6, lod=1)
    # rack over the back with rolls tied to it
    with s.sides():
        s.tube(bend([(.70, 1.95, -.92), (.70, 2.10, -.92), (.70, 2.10, -1.78), (.70, 1.93, -1.78)], .05, 3), .014, 'dark', 6, lod=1)
        for z in (-1.20, -1.50): s.tube([(.70, 2.10, z), (.70, 1.96, z)], .010, 'dark', 5, lod=0)
    for z in (-.92, -1.78): s.tube([(-.70, 2.10, z), (.70, 2.10, z)], .014, 'dark', 6, lod=1)
    for y, z, R, L, role in ((2.115, -1.66, .105, 1.16, 'canvas'), (2.105, -1.46, .095, 1.02, 'canvas2')):
        s.lathe([(0, -L / 2 + .01), (R * .55, -L / 2), (R * .93, -L / 2 + .015), (R, -L / 2 + .05), (R * .90, -L * .22), (R * 1.0, 0), (R * .90, L * .22), (R, L / 2 - .05), (R * .93, L / 2 - .015), (R * .55, L / 2), (0, L / 2 - .01)], (0, y, z), role, 'x', 14, smooth=60)
        for x in (-L * .22, L * .22): s.lathe([(R * .93, -.018), (R * .93, .018)], (x, y, z), 'dark', 'x', 14, lod=0)
    # can on the back, spade along the wing, aerials, intake
    s.box((.38, .05, .20), (.50, .90, -2.00), 'dark', bevel=.006, lod=1); s.can((.50, .92, -2.02), 0)
    s.strap([(.32, 1.18, -1.93), (.32, 1.18, -2.11), (.68, 1.18, -2.11), (.68, 1.18, -1.93)], .035)
    with s.at(.86, 1.115, 1.30, rz=-12): s.spade((0, .03, 0))
    s.antenna((-.80, 1.42, -1.72), 2.3, 9); s.antenna((.80, 1.42, -1.72), 1.5, 5)
    s.tube(bend([(-.72, 1.06, 1.02), (-.90, 1.10, .92), (-.90, 1.32, .80), (-.84, 1.96, .52), (-.84, 2.06, .50)], .08, 3), .036, 'dark', 10, lod=1); s.lathe([(.050, 0), (.066, .03), (.066, .08), (.040, .10), (0, .10)], (-.84, 2.04, .50), 'dark', seg=14, lod=1)
    s.eye((.45, .56, 1.90), (90, 0, 0), .045, .014); s.eye((-.45, .56, 1.90), (90, 0, 0), .045, .014)
