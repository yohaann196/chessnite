"""Rolling stock. The top of the rails is at y .42, buffers reach 0.5 m beyond the frame."""
import math
from shop import arc, bend, soft

tau = math.tau
L = 10.6


def wheelset(s, z):
    y = .84
    s.cyl(.072, (-.86, y, z), (.86, y, z), 'rust', 12, lod=1)
    with s.sides():
        s.lathe([(.455, -.075), (.462, -.055), (.450, -.035), (.424, -.028), (.420, .062), (.405, .072), (.355, .070), (.335, .030), (.16, .012), (.13, .055), (.09, .060), (0, .060)], (.735, y, z), 'rust', 'x', 28, smooth=34)
        s.lathe([(.4215, -.026), (.4175, .060)], (.735, y, z), 'steel', 'x', 28, lod=1)
        s.lathe([(0, .0), (.335, .0), (.455, -.0)][::-1], (.655, y, z), 'rust', 'x', 20, lod=1)


def bogie(s, z):
    for d in (-.90, .90): wheelset(s, z + d)
    with s.sides():
        out = [(-1.28, .74), (-1.28, .98), (-1.14, 1.06), (-.62, 1.06), (-.40, 1.14), (.40, 1.14), (.62, 1.06), (1.14, 1.06), (1.28, .98), (1.28, .74), (1.08, .74), (1.04, .92), (.76, .92), (.72, .74), (.44, .62), (-.44, .62), (-.72, .74), (-.76, .92), (-1.04, .92), (-1.08, .74)]
        s.prism(out, .915, .985, 'frame', .012, 1, at=(0, 0, z))
        for d in (-.90, .90):
            s.box((.20, .24, .26), (.965, .84, z + d), 'frame', bevel=.025, seg=2, lod=1); s.lathe([(.105, 0), (.105, .02), (.075, .045), (0, .05)], (1.065, .84, z + d), 'frame', 'x', 16, lod=1); s.bolts([(1.068, .84 + .085 * math.cos(a), z + d + .085 * math.sin(a)) for a in (.8, 2.4, 3.9, 5.5)], .012, .012, axis='x')
        for d in (-.20, 0, .20): s.lathe([(q, h) for i in range(6) for q, h in ((.058, i * .045), (.076, i * .045 + .022))] + [(.058, .27)], (.955, .70, z + d), 'dark', seg=10, lod=1)
        s.box((.24, .10, .72), (.95, 1.02, z), 'frame', bevel=.015, lod=1)
        for d in (-1.40, 1.40): s.tube([(.55, .70, z + d), (.95, .74, z + d)], .025, 'dark', 6, lod=0)
        for d in (-.42, .42): s.box((.10, .34, .05), (.735, .82, z + d), 'dark', rot=(0, 0, 0), bevel=.006, lod=0)
    s.box((1.86, .20, .46), (0, 1.02, z), 'frame', bevel=.02, lod=1); s.lathe([(.22, 0), (.22, .10), (0, .10)], (0, 1.10, z), 'dark', seg=16, lod=1)


def ladder(s, a, b, w=(.36, 0, 0), n=8, r=.013, role='frame'):
    """two rails from a to b, rungs between them"""
    A, B = a, tuple(p + q for p, q in zip(a, w)); d = [q - p for p, q in zip(a, b)]
    for P in (A, B): s.tube([P, tuple(p + q for p, q in zip(P, d))], r, role, 6, lod=1)
    for i in range(n): t = (i + .5) / n; s.tube([tuple(p + q * t for p, q in zip(P, d)) for P in (A, B)], r * .8, role, 5, lod=0)


def under(s, tank=False):
    """frame on two bogies with buffers, hooks and brakes"""
    for e in (1, -1): bogie(s, e * (L / 2 - 1.9))
    with s.sides():
        s.prism([(-L / 2, 1.14), (-L / 2, 1.42), (L / 2, 1.42), (L / 2, 1.14), (1.5, 1.14), (1.1, 1.04), (-1.1, 1.04), (-1.5, 1.14)], 1.14, 1.20, 'frame', .008, 1)
        for y in (1.415, 1.145): s.box((.12, .022, L if y > 1.3 else L / 2 - 1.6), (1.18, y, 0 if y > 1.3 else L / 4 + .75), 'frame', bevel=0, lod=1)
        for z in (-3.6, -2.6, -1.5, 0, 1.5, 2.6, 3.6): s.box((.022, .24, .05), (1.205, 1.28, z), 'frame', bevel=0, lod=0)
        for e in (1, -1):
            with s.at(.88, 1.28, e * (L / 2 + .04), ry=0 if e > 0 else 180):
                s.box((.34, .34, .03), (0, 0, .012), 'frame', bevel=.006, lod=1); s.bolts([(x, y, .028) for x in (-.13, .13) for y in (-.13, .13)], .016, .014, axis='z')
                s.lathe([(.125, .02), (.115, .05), (.100, .27), (.108, .28), (.108, .30), (.075, .30), (.075, .41), (.10, .42), (.225, .435), (.232, .45), (.20, .478), (.10, .496), (0, .50)], role='frame', axis='z', seg=22, smooth=34)
            # shunter's step and grab rail
            z = e * (L / 2 - .22)
            s.box((.30, .025, .36), (1.10, .62, z), 'grid', bevel=.004, lod=1)
            for d in (-.15, .15): s.tube([(1.16, 1.14, z + d), (1.16, .62, z + d)], .014, 'frame', 5, lod=1)
    for e in (1, -1):
        s.prism([(0, 1.08), (0, 1.46), (.05, 1.46), (.05, 1.08)], -1.26, 1.26, 'frame', .008, 1, at=(0, 0, e * L / 2 - (.05 if e < 0 else 0)))
        with s.at(0, 1.22, e * (L / 2 + .05), ry=0 if e > 0 else 180):
            s.box((.20, .24, .04), (0, 0, .01), 'dark', bevel=.008, lod=1)
            s.prism([(0, -.05), (.18, -.05), (.26, .0), (.27, .09), (.22, .11), (.20, .04), (.14, .03), (0, .05)], -.028, .028, 'dark', .008, 1, lod=1)
            s.tube(bend([(-.05, .02, .16), (-.06, -.28, .20), (.06, -.28, .20), (.05, .02, .16)], .05, 3), .016, 'dark', 6, lod=0); s.cyl(.026, (-.07, -.16, .185), (.07, -.16, .185), 'dark', 8, lod=0)
            for x in (.32, -.32): s.tube(bend([(x, -.06, .0), (x, -.02, .10), (x * 1.05, -.40, .16), (x * .9, -.52, .10)], .10, 4), .022, 'rubber', 7, lod=1); s.lathe([(.022, 0), (.034, .02), (.034, .06), (0, .07)], (x * .9, -.54, .10), 'dark', 'y', 8, lod=0)
    for z in (-1.5, 0, 1.5): s.box((2.28, .20, .08), (0, 1.28, z), 'frame', bevel=.008, lod=1)
    s.cyl(.17, (-.46, .98, -.62), (-.46, .98, .10), 'frame', 18, edge=.03, lod=1); s.cyl(.14, (.40, .96, -.30), (.40, .96, .80), 'frame', 16, edge=.03, lod=1); s.cyl(.022, (-.46, .98, .1), (-.46, .94, 1.9), 'dark', 6, lod=1); s.cyl(.020, (-.46, .98, -.62), (-.46, .94, -2.1), 'dark', 6, lod=0)
    # brake wheel on the side
    with s.sides(): s.lathe([(.17, -.012), (.185, 0), (.17, .012), (.155, 0), (.17, -.012)], (1.27, 1.12, .62), 'red', 'x', 20, lod=1); s.cyl(.016, (.9, 1.12, .62), (1.27, 1.12, .62), 'dark', 6, lod=1); s.tube([(1.27, .96, .62), (1.27, 1.28, .62)], .010, 'red', 5, lod=0); s.tube([(1.27, 1.12, .46), (1.27, 1.12, .78)], .010, 'red', 5, lod=0)


def tanker(s):
    under(s)
    R, Y, H = 1.20, 2.82, 4.72
    dome = [(R * math.cos(a), H - .34 + .34 * math.sin(a)) for a in [i / 6 * math.pi / 2 for i in range(6)]]
    prof = [(r, -z) for r, z in reversed(dome)] + [(R, z) for z in (-2.9, -1.45, 0, 1.45, 2.9)] + dome
    s.lathe([(0, -H)] + prof + [(0, H)], (0, Y, 0), 'tank', 'z', 40, smooth=60)
    for z in (-(H - .34), -2.9, -1.45, 1.45, 2.9, H - .34): s.lathe([(R - .002, -.022), (R + .007, -.010), (R + .007, .010), (R - .002, .022)], (0, Y, z), 'tank', 'z', 40, lod=1, smooth=60)
    # saddles and straps
    for z in (-3.35, 3.35):
        a = arc(0, Y, R + .01, 215, 325, 10); s.plate([(-1.08, 1.40)] + a + [(1.08, 1.40)], .05, (0, 0, z - .025), 'frame', bevel=.006); s.plate([(-1.08, 1.40)] + a + [(1.08, 1.40)], .05, (0, 0, z + .225), 'frame', bevel=.006, lod=1)
        for x in (-.8, -.3, .3, .8): s.box((.03, .30, .24), (x, 1.60 + (abs(x) > .5) * .10, z + .12), 'frame', bevel=0, lod=0)
        s.tube([(x, y, z + .12) for x, y in arc(0, Y, R + .012, 210, -30, 24)], .045, 'frame', 4, lod=1, flat=(1, .22))
    s.box((.18, .20, 9.0), (0, 1.52, 0), 'frame', bevel=.012, lod=1)
    # manhole, valves, walkway with rails
    top = Y + R
    s.lathe([(.30, -.12), (.30, .16), (.36, .17), (.36, .21), (.33, .24), (.10, .29), (0, .29)], (0, top, 0), 'tank', seg=26); s.bolts([(.33 * math.cos(a), top + .24, .33 * math.sin(a)) for a in [i * tau / 12 for i in range(12)]], .016, .018)
    s.tube(bend([(-.12, top + .28, 0), (-.12, top + .36, 0), (.12, top + .36, 0), (.12, top + .28, 0)], .03, 2), .012, 'dark', 6, lod=0)
    for z in (-1.15, 1.15): s.lathe([(.08, -.06), (.08, .06), (.12, .07), (.12, .11), (.06, .13), (.06, .24), (.09, .25), (0, .29)], (0, top, z), 'dark', seg=14, lod=1)
    with s.sides():
        s.box((.44, .03, 4.2), (.58, top - .06, 0), 'grid', bevel=.004); s.box((.02, .07, 4.2), (.79, top - .06, 0), 'frame', bevel=0, lod=1)
        for z in (-1.9, -.65, .65, 1.9): s.tube([(.42, Y + 1.12, z), (.50, top - .08, z)], .018, 'frame', 5, lod=1); s.tube([(.78, top - .30, z), (.78, top + .92, z)], .017, 'frame', 6, lod=1)
        for y in (.48, .92): s.tube([(.78, top + y, -1.9), (.78, top + y, 1.9)], .015, 'frame', 6, lod=1)
        with s.at(0, 0, 2.02): ladder(s, (1.34, 1.42, 0), (.80, top + .02, 0), (0, 0, .38), 9)
        # discharge pipes with a valve wheel
        s.tube(bend([(0, 1.62, -.70), (0, 1.22, -.70), (1.22, 1.16, -.70)], .10, 4), .055, 'dark', 10, lod=1); s.lathe([(.055, 0), (.095, .01), (.095, .05), (.07, .07), (0, .07)], (1.20, 1.16, -.70), 'dark', 'x', 14, lod=1); s.lathe([(.085, -.01), (.095, 0), (.085, .01), (.075, 0), (.085, -.01)], (.98, 1.34, -.70), 'red', seg=14, lod=0); s.cyl(.010, (.98, 1.17, -.70), (.98, 1.34, -.70), 'dark', 6, lod=0)
        s.box((.015, .34, .42), (1.215, 1.92, 1.05), 'frame', rot=(0, 0, 24), bevel=.004, lod=0)
    # platform with a rail at one end
    s.box((2.3, .03, .62), (0, 1.47, L / 2 - .34), 'grid', bevel=.004, lod=1)
    s.tube(bend([(-1.16, 1.44, L / 2 - .06), (-1.16, 2.46, L / 2 - .06), (1.16, 2.46, L / 2 - .06), (1.16, 1.44, L / 2 - .06)], .10, 3), .018, 'frame', 7, lod=1); s.tube([(-1.16, 1.98, L / 2 - .06), (1.16, 1.98, L / 2 - .06)], .013, 'frame', 6, lod=1)
    for x in (-.4, .4): s.tube([(x, 1.46, L / 2 - .06), (x, 2.46, L / 2 - .06)], .012, 'frame', 5, lod=0)


def boxcar(s):
    """steel frame, doors and roof; the plank walls are built by the kit so that one can walk in"""
    under(s)
    X, y0, y1 = 1.38, 1.46, 3.95
    with s.sides():
        s.box((.09, .10, L + .04), (X + .035, y0 + .03, 0), 'steelwork', bevel=.010); s.box((.09, .10, L + .04), (X + .035, y1 + .02, 0), 'steelwork', bevel=.010)
        for z in (-4.36, -3.40, -2.40, 2.40, 3.40, 4.36):
            s.box((.055, y1 - y0, .10), (X + .045, (y0 + y1) / 2, z), 'steelwork', bevel=.012, lod=1); s.box((.012, y1 - y0, .19), (X + .022, (y0 + y1) / 2, z), 'steelwork', bevel=0, lod=1)
        for z in (-1.36, 1.36): s.box((.08, y1 - y0, .10), (X + .04, (y0 + y1) / 2, z), 'steelwork', bevel=.010)
        for a, b in ((-4.36, -3.40), (3.40, 4.36)): s.tube([(X + .035, y0 + .1, a if a < 0 else b), (X + .035, y1 - .05, b if a < 0 else a)], .030, 'steelwork', 4, lod=1, flat=(.35, 1))
        # vents, hooks, card frame
        for z in (-3.9, 3.9): s.box((.03, .30, .56), (X + .02, 3.60, z), 'steelwork', bevel=.006, lod=1); s.slats(.48, .22, 4, (X + .034, 3.60, z), 'steelwork', (0, 90, 0), .016)
        for z in (-4.9, -2.9, 2.9, 4.9): s.tube(bend([(X + .06, 1.60, z - .06), (X + .12, 1.58, z - .06), (X + .12, 1.58, z + .06), (X + .06, 1.60, z + .06)], .03, 2), .010, 'dark', 5, lod=0)
        s.plate([(-.17, -.13), (.17, -.13), (.17, .13), (-.17, .13)], .014, (X + .03, 2.02, 2.90), 'steelwork', rot=(0, 90, 0), bevel=0, lod=1)
        # corner posts, ladder and grab rails
        for e in (1, -1): s.box((.13, y1 - y0 + .06, .13), (X - .02, (y0 + y1) / 2, e * (L / 2 - .02)), 'steelwork', bevel=.016, seg=2); s.grab((X + .03, 1.72, e * (L / 2 - .28)), (X + .03, 2.50, e * (L / 2 - .28)), (.07, 0, 0), .011, 'frame')
        # door rails with hangers
        s.box((.05, .09, 5.6), (X + .115, 3.90, 0), 'dark', bevel=.008, lod=1); s.box((.10, .03, 5.6), (X + .10, 3.96, 0), 'steelwork', bevel=0, lod=1); s.box((.05, .05, 5.6), (X + .115, 1.50, 0), 'dark', bevel=.006, lod=1)
    for k in (1, -1):  # one leaf on each side, pushed half open
        with s.at(0, 0, 0, ry=0 if k > 0 else 180):
            z = 1.42; D = X + .125
            s.box((.045, 2.28, 2.62), (D, 2.72, z), 'siding', bevel=0)
            for e in (-1.28, -.43, .43, 1.28): s.box((.05, 2.30, .09), (D + .035, 2.72, z + e), 'steelwork', bevel=.012, lod=1)
            for y in (1.62, 2.72, 3.82): s.box((.05, .09, 2.64), (D + .035, y, z), 'steelwork', bevel=.012, lod=1)
            for e in (-1, 1): s.lathe([(.07, -.02), (.07, .02), (0, .025)], (D + .02, 3.90, z + e), 'dark', 'x', 14, lod=1); s.box((.03, .20, .10), (D + .05, 3.84, z + e), 'dark', bevel=.006, lod=0)
            s.tube(bend([(D + .06, 2.30, z - 1.16), (D + .15, 2.30, z - 1.16), (D + .15, 2.86, z - 1.16), (D + .06, 2.86, z - 1.16)], .04, 3), .013, 'dark', 6, lod=1); s.box((.03, .12, .30), (D + .06, 2.12, z - 1.22), 'dark', bevel=.006, lod=1)
    # ends: ribs, lamps brackets; roof with standing seams and a running board
    for e in (1, -1):
        with s.at(0, 0, e * L / 2, ry=0 if e > 0 else 180):
            for x in (-.72, 0, .72): s.box((.10, 2.44, .055), (x, 2.70, .045), 'steelwork', bevel=.012, lod=1)
            s.box((2.7, .10, .06), (0, 3.93, .045), 'steelwork', bevel=.012, lod=1); s.box((2.7, .10, .06), (0, 1.52, .045), 'steelwork', bevel=.012, lod=1)
            if e > 0:
                with s.at(-1.16, 0, .06): ladder(s, (0, 1.55, .06), (0, 4.30, .06), (.36, 0, 0), 9, role='frame')
    edge = [(1.47, 3.93), (1.40, 4.06), (1.16, 4.20), (.62, 4.33), (0, 4.38)]; full = edge + [(-x, y) for x, y in reversed(edge[:-1])]
    s.sheet(lambda u, v: (lambda q: (q[0], q[1], -L / 2 - .12 + v * (L + .24)))((lambda t: tuple(a + (b - a) * (t % 1) for a, b in zip(full[int(t)], full[int(t) + 1])))(min(u * 8, 7.9999))), 8, 2, 'roof', smooth=40)
    n = 11
    for i in range(n + 1): s.tube([(x, y + .012, -L / 2 - .10 + i * (L + .2) / n) for x, y in full], .022, 'roof', 4, lod=1)
    with s.sides(): s.tube([(1.47, 3.925, -L / 2 - .12), (1.47, 3.925, L / 2 + .12)], .022, 'roof', 5, lod=1); s.box((.20, .03, L), (.13, 4.44, 0), 'planks', bevel=0, lod=1)
    for i in range(6): s.box((.52, .05, .05), (0, 4.405, -L / 2 + .5 + i * (L - 1) / 5), 'frame', bevel=0, lod=0)
    for z in (-2.6, 2.6): s.lathe([(.09, -.05), (.09, .10), (.15, .11), (.15, .16), (.05, .20), (0, .20)], (.75, 4.31, z), 'roof', seg=14, lod=1)


def flatcar(s):
    under(s)
    n = 40
    for i in range(n): s.box((2.70, .055, (L - .06) / n - .012), (0, 1.475 + (i * 7 % 5) * .0014, -L / 2 + .03 + (i + .5) * (L - .06) / n), 'planks', bevel=0, lod=0)
    if s.lod: s.box((2.70, .055, L - .06), (0, 1.475, 0), 'planks', bevel=0)
    with s.sides():
        s.box((.06, .14, L + .02), (1.375, 1.45, 0), 'frame', bevel=.010)
        for z in (-4.6, -2.76, -.92, .92, 2.76, 4.6):
            s.box((.07, .22, .20), (1.43, 1.42, z), 'dark', bevel=.012, lod=1)
            s.prism([(-.055, 1.34), (.055, 1.34), (.045, 2.28), (-.045, 2.28)], 1.405, 1.475, 'frame', .010, 1, at=(0, 0, z))
        for z in (-3.7, -1.84, 0, 1.84, 3.7): s.tube(bend([(1.40, 1.40, z - .05), (1.47, 1.36, z - .05), (1.47, 1.36, z + .05), (1.40, 1.40, z + .05)], .02, 2), .011, 'dark', 5, lod=0)
        for e in (1, -1): s.grab((1.40, 1.30, e * (L / 2 - .5)), (1.40, 1.30, e * (L / 2 - .1)), (.07, 0, 0), .011, 'frame')
    for e in (1, -1): s.box((2.7, .20, .06), (0, 1.60, e * (L / 2 - .03)), 'planks', bevel=.008, lod=1)


def shunter(s):
    """a small diesel on two bogies: long bonnet, cab, short bonnet"""
    G = 9.2
    for e in (1, -1): bogie(s, e * 2.75)
    with s.sides():
        s.box((.08, .34, G), (1.30, 1.30, 0), 'frame', bevel=.012); s.box((.30, .03, G - .1), (1.16, 1.555, 0), 'grid', bevel=0, lod=1)
        for e in (1, -1):
            with s.at(.88, 1.28, e * (G / 2 + .06), ry=0 if e > 0 else 180):
                s.box((.36, .36, .03), (0, 0, .012), 'frame', bevel=.006, lod=1)
                s.lathe([(.125, .02), (.105, .26), (.112, .27), (.112, .29), (.075, .29), (.075, .40), (.225, .425), (.232, .44), (.20, .468), (.10, .486), (0, .49)], role='frame', axis='z', seg=22, smooth=34)
            z = e * (G / 2 - .36)
            for y in (.58, .92, 1.24): s.box((.32, .025, .46), (1.14, y, z), 'grid', bevel=.004, lod=1)
            for d in (-.24, .24): s.box((.30, .82, .02), (1.15, 1.0, z + d), 'frame', bevel=0, lod=1)
            s.tube(bend([(1.30, 1.50, z + .27), (1.30, 2.50, z + .27), (1.30, 2.50, z - .27), (1.30, 1.50, z - .27)], .08, 3), .018, 'yellow', 7, lod=1)
        s.box((.44, .52, 1.7), (.98, .92, .0), 'body2', bevel=.05, seg=2, lod=1); s.cyl(.05, (1.22, 1.02, .4), (1.26, 1.06, .4), 'dark', 12, lod=0)
        # railing along the bonnet
        s.tube([(1.30, 2.52, -.42), (1.30, 2.52, G / 2 - .7)], .017, 'yellow', 7, lod=1); s.tube([(1.30, 2.06, -.42), (1.30, 2.06, G / 2 - .7)], .013, 'yellow', 6, lod=1)
        for i in range(5): s.tube([(1.30, 1.5, -.42 + i * 1.08), (1.30, 2.52, -.42 + i * 1.08)], .016, 'yellow', 6, lod=1)
    s.box((2.5, .10, G - .04), (0, 1.50, 0), 'frame', bevel=.008)
    for e in (1, -1):
        with s.at(0, 0, e * G / 2, ry=0 if e > 0 else 180):
            s.box((2.66, .46, .07), (0, 1.30, .02), 'frame', bevel=.010)
            for i in range(9):
                x = -1.33 + i * .333; o = [(max(-1.33, min(1.33, x + a)), y) for a, y in ((0, 1.08), (.1665, 1.08), (.36, 1.52), (.1935, 1.52))]
                if o[0][0] < o[1][0] or o[2][0] > o[3][0]: s.plate(o, .004, (0, 0, .056), 'yellow', bevel=0, lod=1)
            s.prism([(0, -.05), (.18, -.05), (.26, .0), (.27, .09), (.22, .11), (.20, .04), (.14, .03), (0, .05)], -.028, .028, 'dark', .008, 1, at=(0, 1.22, .06), lod=1)
            for x in (.30, -.30): s.tube(bend([(x, 1.16, .05), (x, 1.20, .16), (x * 1.05, .82, .22), (x * .9, .70, .16)], .10, 4), .022, 'rubber', 7, lod=1)
    H = lambda w, y0, y1, r: [(0, y0), (w, y0), (w, y1 - r), (w - r * .3, y1 - r * .3), (w - r, y1), (0, y1 + .03)]
    s.loft([(-.62, H(.92, 1.56, 3.16, .20)), (4.12, H(.92, 1.56, 3.16, .20)), (4.32, H(.84, 1.60, 3.06, .20))], 'body', .030, 3)
    s.loft([(-4.32, H(.84, 1.60, 2.66, .20)), (-4.12, H(.92, 1.56, 2.76, .20)), (-2.70, H(.92, 1.56, 2.76, .20))], 'body', .030, 3)
    with s.sides():
        # doors with louvres and latches
        for i in range(6):
            z = -.18 + i * .74; s.box((.022, 1.20, .68), (.925, 2.28, z), 'body', bevel=.008, seg=1, lod=1)
            if i not in (2,): s.slats(.52, .44, 7, (.936, 2.52, z), 'body', (0, 90, 0), .018)
            s.box((.03, .06, .03), (.94, 2.18, z - .28), 'dark', bevel=.004, lod=0)
            for y in (1.82, 2.74): s.hinge((.936, y, z + .33), (0, 90, 0), .09)
        for z in (-3.05, -3.75): s.box((.022, .84, .62), (.925, 2.10, z), 'body', bevel=.008, lod=1); s.slats(.46, .30, 5, (.936, 2.22, z), 'body', (0, 90, 0), .018)
        s.lamp((.52, 2.78, 4.330), .115, (4, 0, 0), deep=.05); s.lamp((.52, 2.50, 4.330), .060, (4, 0, 0), 'lamp_red', deep=.05); s.lamp((.52, 2.40, -4.330), .115, (4, 180, 0), deep=.05); s.lamp((.52, 2.14, -4.330), .060, (4, 180, 0), 'lamp_red', deep=.05)
        s.grab((.70, 1.80, 4.33), (.70, 2.24, 4.34), (0, 0, .07), .012, 'yellow')
    s.slats(1.0, .84, 12, (0, 2.10, 4.322), 'dark', (4, 0, 0), .035); s.plate(soft(1.14, .98, .05), .035, (0, 2.10, 4.300), 'body', rot=(4, 0, 0), bevel=.010, seg=2, hole=soft(1.0, .84, .03))
    s.box((1.0, .16, 1.3), (0, 3.22, 3.2), 'body2', bevel=.03, seg=2, lod=1); s.lathe([(.42, 0), (.42, .05), (.38, .06), (.37, .02), (0, .02)], (0, 3.30, 3.2), 'dark', seg=24, lod=1)
    for a in range(4): s.box((.80, .015, .02), (0, 3.352, 3.2), 'dark', rot=(0, a * 45, 0), bevel=0, lod=0)
    s.lathe([(.11, -.1), (.11, .62), (.125, .63), (.125, .67), (.09, .67), (.085, .30), (0, .30)], (.42, 3.18, 1.7), 'dark', seg=16); s.box((.60, .12, .9), (-.2, 3.22, 1.2), 'body2', bevel=.025, seg=2, lod=1)
    # cab
    z0, z1, X, y0, y1 = -2.72, -.60, 1.28, 1.56, 4.0
    s.prism([(z0, y0), (z1, y0), (z1, y1), (z0, y1)], -X, X, 'body', .030, 3)
    s.rings([[(x, 4.0, z) for x, z in ((1.40, z1 + .20), (1.40, z0 - .20), (-1.40, z0 - .20), (-1.40, z1 + .20))], [(x, 4.07, z) for x, z in ((1.40, z1 + .20), (1.40, z0 - .20), (-1.40, z0 - .20), (-1.40, z1 + .20))], [(x, 4.22, z) for x, z in ((.90, z1 + .12), (.90, z0 - .12), (-.90, z0 - .12), (-.90, z1 + .12))]], 'body2', .022, 2)
    with s.sides():
        zm = (z0 + z1) / 2
        s.pane(soft(.80, .84, .06), (X, 3.38, zm + .52), (0, 90, 0), seal=.030); s.pane(soft(.80, .84, .06), (X, 3.38, zm - .52), (0, 90, 0), seal=.030)
        s.plate(soft(.80, 1.26, .04), .018, (X - .002, 2.24, zm - .52), 'body', rot=(0, 90, 0), bevel=.006, lod=1); s.handle((X + .02, 2.52, zm - .22), (0, 90, 0), .12); s.grab((X, 1.80, zm - .98), (X, 3.0, zm - .98), (.07, 0, 0), .013, 'yellow'); s.grab((X, 1.80, zm - .06), (X, 3.0, zm - .06), (.07, 0, 0), .013, 'yellow')
        s.pane(soft(.62, .56, .05), (.82, 3.54, z1), (0, 0, 0), seal=.030); s.pane(soft(.70, .86, .05), (.68, 3.38, z0), (0, 180, 0), seal=.030)
        s.box((.05, .04, 1.9), (X + .05, 3.90, zm), 'body2', bevel=0, lod=0)
        s.lathe([(.012, 0), (.016, .30), (.055, .44), (.06, .445)], (.34, 4.24, zm + .5), 'steel', 'z', 14, lod=1); s.lathe([(.05, 0), (.05, .05), (.045, .10), (0, .12)], (1.1, 4.14, zm), 'lamp_amber', seg=14, lod=1)
    s.pane(soft(.50, .40, .05), (0, 3.62, z1), (0, 0, 0), seal=.030, lod=1)
