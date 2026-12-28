"""What is left after a fire: bare plates, warped sheet metal, rims without tyres."""
import math
from shop import arc, bend, soft

tau = math.tau
noise = lambda a, b=0., c=0.: math.sin(a * 5.1 + b * 3.7 + c) * .5 + math.sin(a * 11.3 - b * 7.9 + c * 2.1) * .3 + math.sin(a * 2.3 + b * 13.1 - c) * .2


def track(s, x, w, path, role='track', slack=False):
    """links laid along a line of (z, y); far away a plain band"""
    P = [path[0]]; seg = []
    for a, b in zip(path, path[1:]): seg.append((a, b, math.dist(a, b)))
    total = sum(q[2] for q in seg)
    if s.lod:
        s.strip(path[::1 if s.lod == 1 else 2], x - w / 2, x + w / 2, .045, role, 0); return
    n = round(total / .152); i = 0; done = 0.
    for k in range(n):
        d = (k + .5) / n * total
        while d > done + seg[i][2] and i < len(seg) - 1: done += seg[i][2]; i += 1
        a, b, l = seg[i]; t = (d - done) / l; z, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        ang = math.degrees(math.atan2(-(b[1] - a[1]), b[0] - a[0])) + (noise(k) * 5 if slack else 0)
        with s.at(x + (noise(k * .3) * .05 if slack else 0), y, z, rx=ang, ry=noise(k * .21) * 7 if slack else 0):
            s.box((w * .92, .034, .118), role=role, bevel=0); s.box((w * .40, .020, .050), (w * .22, -.026, 0), role, bevel=0); s.box((w * .40, .020, .050), (-w * .22, -.026, 0), role, bevel=0)
            s.box((.045, .075, .06), (0, .05, 0), role, bevel=0)
            for e in (-1, 1): s.box((.05, .05, .150), (e * w * .47, 0, 0), role, bevel=0)


def tankwreck(s):
    """burnt out where it was hit; the left track lies beside it"""
    with s.at(0, -.02, 0, rz=1.3):
        # hull: tub, sponsons, sloping front
        tub = [(0, .44), (.96, .44), (1.02, .54), (1.02, 1.12), (0, 1.12)]
        s.loft([(-3.20, [(0, .66), (.96, .66), (1.02, .74), (1.02, 1.12), (0, 1.12)]), (-2.7, tub), (2.45, tub), (3.36, [(0, .84), (.96, .84), (1.02, .88), (1.02, .93), (0, .95)])], 'plate', .018, 2)
        s.loft([(-3.28, [(0, 1.10), (1.02, 1.10), (1.04, 1.12), (1.04, 1.36), (0, 1.38)]), (1.62, [(0, 1.10), (1.02, 1.10), (1.04, 1.12), (1.04, 1.36), (0, 1.38)]), (3.40, [(0, .88), (1.0, .88), (1.02, .89), (1.02, .93), (0, .95)])], 'plate', .018, 2)
        lean = math.degrees(math.atan2(1.37 - .94, 1.78))
        with s.at(0, 1.16, 2.52, rx=-90 + lean):
            s.box((.46, .012, .0), (0, 0, 0), 'plate', bevel=0, lod=-1)
            for x in (-.62, .62): s.eye((x, -.72, .0), (90, 0, 0), .05, .018); s.box((.20, .16, .12), (x, -.40, .03), 'plate', bevel=.02, lod=1)
            s.plate([(0, -.42), (.60, -.60), (.60, -.56), (0, -.38), (-.60, -.56), (-.60, -.60)], .10, (0, 0, -.02), 'plate', bevel=.006, lod=1)
        s.lathe([(.30, 0), (.31, .02), (.31, .06), (.27, .08), (0, .09)], (.42, 1.355, 1.42), 'plate', seg=22, rot=(5, 0, 0), lod=1)
        for k in (1, -1):
            # mudguards: whole on one side, torn and bent on the other
            if k > 0: s.sheet(lambda u, v: (1.04 + u * .62, 1.09 + .015 * noise(u * 2, v * 6) + (.30 * max(0, v - .80) * u * 3), -3.36 + v * 6.7), 5, 22, 'thin', thick=.012)
            else: s.sheet(lambda u, v: (-1.04 - u * .62 * (1 - .5 * max(0, math.sin(v * 9)) * (v > .55)), 1.09 - .22 * max(0, v - .7) * u * 3 + .03 * noise(u * 3, v * 9), -3.36 + v * 5.5), 5, 20, 'thin', thick=.012)
        # bins, some burst
        for x, z, l, o in ((1.33, -2.5, 1.3, 0), (1.33, -.7, 1.1, 1), (-1.33, -2.2, 1.5, 0), (-1.33, .2, .9, 0)):
            s.box((.50, .24, l), (x, 1.215, z), 'thin', bevel=.018, seg=2)
            if o: s.sheet(lambda u, v: (x + (1.0 - u) * .02 - .24 + .50 * u, 1.34 + .32 * u + .03 * noise(u * 3, v * 4), z - l / 2 + v * l), 5, 6, 'thin', thick=.010, lod=1)
        # engine deck
        for x in (-.50, .50): s.slats(.80, 1.00, 12, (x, 1.375, -2.36), 'plate', (-90, 0, 0), .020, 30)
        s.sheet(lambda u, v: (-.42 + u * .84, 1.39 + .46 * v + .02 * noise(u * 3, v * 3), -1.60 - .30 * v), 6, 4, 'plate', thick=.02, lod=1)
        s.box((.70, .16, .10), (-.5, 1.05, -3.30), 'thin', bevel=.02, lod=1); s.slats(.60, .10, 3, (-.5, 1.05, -3.352), 'thin', (0, 180, 0), .012)
        with s.sides(): s.eye((.66, .84, -3.26), (-90, 0, 0), .055, .020); s.box((.30, .16, .02), (1.32, .98, -3.32), 'rubber', bevel=0, lod=1)
        s.tube([(1.12 + .02 * math.sin(i), 1.40, -2.8 + i * .34) for i in range(7)] + [(1.00, 1.38, -.55), (.92, 1.36, -.30)], .018, 'steel', 6, lod=1)
        # running gear
        for k in (1, -1):
            X = k * 1.36; f = 1 if k > 0 else -1
            for i in range(6):
                z = -2.36 + i * .95
                for d in (-.13, .13): s.lathe([(q, h * f) for q, h in ((.36, -.075), (.405, -.07), (.41, .06), (.36, .07), (.33, .02), (.20, -.005), (.15, .055), (0, .06))][:: 1 if f > 0 else -1], (X + d, .46, z), 'wheel', 'x', 22, smooth=34, lod=2 if d * k > 0 else 1)
                if s.lod == 0:
                    for j in range(6): a = j / 6 * tau; s.lathe([(.030, 0), (0, .001 * f)][:: 1], (X + k * .135, .46 + .265 * math.sin(a), z + .265 * math.cos(a)), 'black', 'x', 8, rot=(0, 0 if k > 0 else 180, 0))
                s.box((.09, .10, .46), (k * 1.08, .50, z + .20), 'plate', rot=(-14, 0, 0), bevel=.015, lod=1)
            for z, y, r in ((2.98, .72, .34), (-3.02, .70, .33)):
                for d in (-.15, .15): s.lathe([(r * .9, -.05), (r, -.04), (r, .04), (r * .9, .05), (r * .5, .02), (0, .03)][:: 1], (X + d, y, z), 'wheel', 'x', 20, lod=1)
                if z < 0 and s.lod == 0:
                    for d in (-.15, .15):
                        for j in range(13): a = j / 13 * tau; s.box((.045, .085, .075), (X + d, y + (r + .02) * math.cos(a), z + (r + .02) * math.sin(a)), 'wheel', rot=(math.degrees(a), 0, 0), bevel=0)
            for z in (-1.6, .1, 1.7): s.lathe([(.10, -.16), (.11, -.10), (.11, .10), (.10, .16), (0, .16)], (X, .95, z), 'wheel', 'x', 14, lod=1)
        up = [(2.42, .03)] + [(2.98 + .38 * math.sin(math.radians(a)), .72 - .38 * math.cos(math.radians(a))) for a in range(32, 181, 25)]
        top = [(z, 1.07 - .035 * math.sin(((z + 1.6) % 1.7) / 1.7 * math.pi)) for z in (2.4, 1.7, 1.2, .8, .1, -.4, -.9, -1.6, -2.2)]
        dn = [(-3.02 - .39 * math.sin(math.radians(a)), .70 + .39 * math.cos(math.radians(a))) for a in range(0, 151, 25)]
        track(s, -1.36, .56, [(-2.60, .03), (-1.2, .03), (.6, .03)] + up + top + dn + [(-2.60, .03)])
        # turret, turned a little to the left, its gun sagging
        with s.at(.06, 1.37, .05, ry=22):
            T = lambda k, d=0: [(0, 1.20 * k + d), (.52 * k, 1.16 * k + d), (1.04 * k, .58 * k + d), (1.14 * k, -.20 * k + d), (.96 * k, -1.02 * k + d), (.78 * k, -1.62 * k + d), (0, -1.66 * k + d)]
            s.lathe([(1.02, -.03), (1.02, .05), (0, .05)], role='plate', seg=30, lod=1)
            s.stack([(.03, T(.93)), (.14, T(1.0)), (.48, T(.95)), (.64, T(.84, -.02)), (.68, T(.74, -.03))], 'turret', bevel=.030, seg=3)
            with s.at(0, .36, 1.05, rx=5.5):
                s.box((.62, .42, .34), (0, 0, .04), 'plate', bevel=.06, seg=3); s.lathe([(.165, .16), (.155, .40), (.105, .44), (.100, 1.5), (.100, 1.52), (.145, 1.56), (.145, 2.10), (.100, 2.14), (.092, 3.55), (.105, 3.56), (.105, 3.66), (.066, 3.66), (.062, 3.2), (0, 3.2)], role='plate', axis='z', seg=20)
                for z in (.9, 2.7, 3.2): s.lathe([(.104, -.03), (.104, .03)], (0, 0, z), 'thin', 'z', 18, lod=0)
            s.lathe([(.38, 0), (.40, .03), (.40, .12), (.35, .16), (.29, .16), (.28, .02), (0, .02)], (.42, .66, -.42), 'plate', seg=26); s.lathe([(.27, 0), (.28, .05), (.24, .07), (0, .08)], (.42, .98, -.80), 'plate', seg=22, rot=(-104, 0, 0), lod=1)
            for i in range(6): a = i / 6 * tau; s.box((.14, .08, .05), (.42 + .36 * math.sin(a), .76, -.42 + .36 * math.cos(a)), 'black', rot=(0, math.degrees(a), 0), bevel=.01, lod=0)
            s.lathe([(.30, 0), (.31, .05), (.26, .07), (0, .075)], (-.42, .67, -.34), 'plate', seg=22, lod=1); s.box((.30, .26, .34), (-.46, .74, .48), 'plate', bevel=.03, seg=2, lod=1); s.box((.20, .14, .02), (-.46, .77, .655), 'black', bevel=0, lod=1)
            for k in (1, -1):
                for i in range(4): s.lathe([(.038, 0), (.038, .20), (.030, .20), (.028, .10), (0, .10)], (k * (1.02 - i * .03), .34 + (i % 2) * .10, .62 + (i // 2) * .13), 'plate', 'z', 9, rot=(-28, k * 48, 0), lod=0)
            # stowage basket, bent
            for y in (.14, .34, .52): s.tube([(-.86, y, -1.30), (-.90, y - .02, -1.98), (-.3, y + .02, -2.06), (.3, y - .05, -2.0), (.86, y - .10, -2.08), (.84, y - .02, -1.34)], .014, 'thin', 6, lod=1)
            for x in (-.88, -.5, 0, .45, .85): s.tube([(x, .12, -2.03), (x + .02, .52, -2.02)], .012, 'thin', 5, lod=0)
            # where it was hit
            with s.at(1.075, .30, .16, ry=84):
                n = 15; s.plate([(math.cos(i / n * tau) * (.125 + .05 * noise(i * 2.7)), math.sin(i / n * tau) * (.11 + .05 * noise(i * 1.9))) for i in range(n)], .02, (0, 0, .005), 'black', bevel=0, lod=1)
                for i in range(9): a = i / 9 * tau; s.box((.05, .075, .012), (.15 * math.cos(a), .14 * math.sin(a), .03), 'plate', rot=(-38 + 12 * noise(i), 0, math.degrees(a) - 90), bevel=0, lod=0)
            s.tube([(-.62, .68, -1.1), (-.66, 1.2, -1.2), (-.92, 1.62, -1.35), (-1.32, 1.70, -1.5)], .009, 'dark', 5, lod=1)
    # the thrown track: from under the wheels out to the front
    track(s, 1.42, .56, [(z, .03 + .012 * noise(z * 1.7)) for z in (-2.9, -2, -1, 0, 1, 2, 2.7, 3.4, 4.1, 4.9, 5.6)], slack=True)


def carwreck(s):
    """a family saloon after a fire"""
    W = .80; F, R = 1.30, -1.28; wide = lambda z, y: (1 - .055 * max(0, (abs(z) - 1.0)) ** 1.5) * (1 - .10 * max(0, y - .55) ** 1.4 - .10 * max(0, .42 - y))
    A = .345; hub = .25
    arch = lambda c: arc(c, hub + .04, A, 172, 8, 8)
    top = [(2.02, .64), (1.55, .74), (.98, .83)]
    with s.at(0, -.05, 0, rz=.8):
        def side(k, door):
            low = [(-2.08, .36), (-1.72, .22)] + arch(R) + [(F - A - .02, .20)] + arch(F) + [(1.74, .22), (2.06, .36), (2.10, .50)] + top
            if not door: out = low + [(.92, .87), (-1.0, .91), (-1.86, .88), (-2.12, .82), (-2.14, .55)]
            else: out = low + [(.92, .87), (.90, .30), (-.12, .30), (-.14, .89), (-1.0, .91), (-1.86, .88), (-2.12, .82), (-2.14, .55)]
            s.prism(out, k * (W - .012), k * W, 'thin', .004, 1, wide=wide)
        side(1, True); side(-1, False)
        X = lambda z, y: W * wide(z, y)
        # wheel housings, sills, floor, bulkheads
        with s.sides():
            for c in (F, R): s.sheet(lambda u, v: (X(c, .5) - .02 - v * .26, hub + .04 + A * math.sin(math.radians(8 + u * 164)), c + A * math.cos(math.radians(8 + u * 164))), 8, 1, 'soot', lod=1)
            s.box((.10, .12, 1.72), (X(0, .25) - .05, .25, .0), 'thin', bevel=.02, lod=1)
        s.box((1.36, .02, 2.9), (0, .24, -.42), 'soot', bevel=0); s.box((1.42, .52, .03), (0, .56, .93), 'soot', bevel=0, lod=1); s.box((1.40, .50, .03), (0, .62, -1.02), 'soot', bevel=0, lod=1); s.box((1.36, .02, .9), (0, .42, -1.56), 'soot', bevel=0, lod=1)
        s.box((1.38, .16, .04), (0, .44, 2.03), 'thin', bevel=.01); s.box((1.42, .07, .06), (0, .66, 2.0), 'thin', bevel=.014, lod=1); s.box((.10, .20, .05), (0, .56, 2.03), 'thin', bevel=0, lod=1)
        with s.sides(): s.lathe([(.12, -.05), (.125, 0), (.10, .01), (.085, -.04), (0, -.05)], (.53, .555, 2.02), 'soot', 'z', 16, lod=1); s.box((.07, .22, .05), (.70, .56, 2.0), 'thin', bevel=0, lod=1)
        s.sheet(lambda u, v: (-.80 + u * 1.60 * (1 - .06 * (2 * u - 1) ** 2), .30 + v * .14 + .015 * noise(u * 4), 2.10 - .06 * (2 * u - 1) ** 2 + .02 * noise(u * 5, v)), 10, 2, 'soot', thick=.012, lod=1)
        s.box((1.46, .34, .03), (0, .66, -2.09), 'thin', bevel=.012); s.sheet(lambda u, v: (-.78 + u * 1.56, .30 + v * .15, -2.17 + .05 * (2 * u - 1) ** 2 + .015 * noise(u * 5, v)), 10, 2, 'soot', thick=.012, lod=1)
        # bonnet sprung open and warped, boot lid up
        s.sheet(lambda u, v: ((-.70 + 1.40 * u) * (1 - .04 * v), .86 + .20 * v + .05 * math.sin(u * math.pi) + .028 * noise(u * 2.2, v * 2), .96 + 1.06 * v), 12, 9, 'thin', thick=.007)
        s.sheet(lambda u, v: (-.68 + 1.36 * u, .92 + .62 * v - .06 * v * v + .025 * noise(u * 2, v * 3, 1), -1.44 - .62 * v), 10, 6, 'thin', thick=.007)
        # engine
        s.box((.44, .30, .50), (.02, .50, 1.42), 'soot', bevel=.03, seg=2, lod=1); s.box((.22, .09, .46), (.02, .69, 1.42), 'plate', bevel=.02, lod=1); s.lathe([(.15, -.03), (.16, 0), (.15, .03), (0, .03)], (.0, .53, 1.72), 'soot', 'z', 16, lod=1); s.box((.98, .36, .03), (0, .50, 1.92), 'soot', bevel=0, lod=1); s.tube(bend([(.26, .62, 1.3), (.44, .66, 1.3), (.46, .5, 1.6)], .06, 3), .025, 'soot', 7, lod=0)
        # greenhouse
        roof = lambda u, v: ((-.58 + 1.16 * u) * (1 - .03 * (2 * v - 1) ** 2), 1.34 + .045 * math.sin(u * math.pi) - .045 * math.sin(v * math.pi) * math.sin(u * math.pi) - .03 * noise(u * 2, v * 2, 2) * math.sin(u * math.pi), .22 - 1.30 * v)
        s.sheet(roof, 12, 10, 'thin', thick=.007)
        with s.sides():
            for p in ([(X(.92, .86) - .02, .85, .94), (.66, 1.12, .56), (.575, 1.335, .22)], [(X(-.14, .88) - .02, .88, -.18), (.675, 1.12, -.22), (.585, 1.33, -.27)], [(X(-1.0, .9) - .01, .90, -1.06), (.66, 1.13, -1.06), (.58, 1.325, -1.02)], [(X(-1.7, .88) - .02, .885, -1.66), (.66, 1.12, -1.36), (.575, 1.32, -1.08)]): s.tube(p, .030, 'thin', 6, flat=(1.0, .55))
            s.tube([(.585, 1.335, .24), (.60, 1.335, -.40), (.585, 1.325, -1.10)], .024, 'thin', 6, lod=1)
        s.tube([(-.56, 1.345, .24), (0, 1.375, .25), (.56, 1.345, .24)], .022, 'thin', 6, lod=1); s.tube([(-.60, .88, .97), (0, .90, 1.0), (.60, .88, .97)], .022, 'thin', 6, lod=1)
        # inside: seat frames, dashboard, wheel
        for x in (-.36, .36):
            s.tube(bend([(x - .22, .34, -.02), (x - .22, .44, -.42), (x - .20, .98, -.62), (x + .20, .98, -.62), (x + .22, .44, -.42), (x + .22, .34, -.02)], .08, 3), .014, 'soot', 6, lod=1); s.tube([(x - .22, .37, .0), (x + .22, .37, .0)], .012, 'soot', 5, lod=1)
            for i in range(5): s.tube([(x - .21, .50 + i * .10, -.45 - i * .036), (x + .21, .50 + i * .10, -.45 - i * .036)], .006, 'soot', 4, lod=0)
            for i in range(4): s.tube([(x - .22, .39 + i * .012, -.06 - i * .09), (x + .22, .39 + i * .012, -.06 - i * .09)], .006, 'soot', 4, lod=0)
        s.tube(bend([(-.60, .34, -.82), (-.60, .50, -.88), (-.56, .92, -1.0), (.56, .92, -1.0), (.60, .50, -.88), (.60, .34, -.82)], .08, 3), .014, 'soot', 6, lod=1)
        s.box((1.34, .10, .16), (0, .78, .82), 'soot', bevel=.03, lod=1); s.cyl(.018, (.36, .72, .80), (.36, .84, .52), 'soot', 7, lod=1); s.lathe([(.165, -.008), (.175, 0), (.165, .008), (.157, 0), (.165, -.008)], (.36, .86, .48), 'soot', 'z', 20, rot=(-26, 0, 0), lod=1); s.box((.30, .02, .016), (.36, .855, .485), 'soot', rot=(-26, 0, 0), bevel=0, lod=0)
        # front door hanging open
        with s.at(X(.9, .55), 0, .91, ry=-58):
            s.prism([(-1.02, .32), (0, .32), (0, .86), (-1.02, .88)], -.03, 0, 'thin', .010, 1); s.tube([(-.015, .86, -.02), (-.10, 1.14, -.38), (-.16, 1.31, -.70), (-.14, 1.28, -.96), (-.015, .88, -1.0)], .018, 'thin', 6, lod=1); s.box((.012, .40, .80), (-.045, .60, -.52), 'soot', bevel=0, lod=1); s.box((.02, .03, .12), (.012, .78, -.86), 'soot', bevel=.004, lod=0)
        for k in (1, -1):
            if k < 0: s.tube([(-X(.9, .6) - .004, .30, .90), (-X(.9, .6) - .004, .86, .92)], .006, 'soot', 4, lod=0)
            s.tube([(k * (X(-.14, .6) + .004), .30, -.13), (k * (X(-.14, .6) + .002), .88, -.15)], .006, 'soot', 4, lod=0); s.box((.02, .03, .12), (k * (X(-1, .78) + .004), .78, -.88), 'soot', bevel=.004, lod=0)
        # rims on the ground, wire of the tyres
        for z in (F, R):
            s.cyl(.03, (-.62, hub, z), (.62, hub, z), 'soot', 8, lod=1)
            with s.sides():
                a = 14 if z > 0 else 0
                with s.at(.67, hub, z, ry=a):
                    s.lathe([(.195, -.085), (.205, -.075), (.165, -.05), (.160, .03), (.205, .070), (.200, .082), (.150, .05), (.120, .015), (.06, .035), (.045, .05), (0, .05)], role='plate', axis='x', seg=22, smooth=36)
                    if s.lod == 0:
                        for i in range(8): q = i / 8 * tau; s.lathe([(.016, 0), (0, .001)], (.030, .105 * math.sin(q), .105 * math.cos(q)), 'black', 'x', 7)
                    for i in range(3): s.tube([(.02 + .04 * math.sin(i * 2 + b * 3), (.215 + .012 * math.sin(b * 5 + i)) * math.sin(b), (.215 + .012 * math.cos(b * 4 + i)) * math.cos(b)) for b in [j / 18 * tau for j in range(18)]], .004, 'dark', 3, lod=0, close=True)
    # what fell off
    s.sheet(lambda u, v: (1.35 + .5 * u - .1 * v, .02 + .05 * abs(noise(u * 3, v * 2)), 1.7 + .42 * v + .2 * u), 6, 5, 'thin', thick=.006, lod=1)
