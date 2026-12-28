"""Weapons on stands, the launcher, the drone and the range target."""
import math
from shop import arc, bend, soft

tau = math.tau


def mg(s):
    """heavy machine gun on a tripod with its cans"""
    H = .95
    with s.at(0, H, 0): s.mg()
    s.lathe([(.060, 0), (.075, .02), (.075, .10), (.050, .12), (.050, .16), (0, .16)], (0, .52, -.08), 'dark', seg=16, lod=1)
    for i, (a, l) in enumerate(((180, .86), (52, .62), (-52, .62))):
        x, z = math.sin(math.radians(a)), math.cos(math.radians(a)); top = (x * .05, .60, -.08 + z * .05); end = (x * l, .035, -.08 + z * l)
        mid = tuple(p + (q - p) * .52 for p, q in zip(top, end))
        s.cyl(.024, top, mid, 'body2', 10); s.cyl(.017, mid, end, 'dark', 8); s.lathe([(.027, -.012), (.027, .012)], mid, 'dark', seg=10, lod=0)
        s.lathe([(.045, 0), (.05, .012), (.02, .03), (0, .03)], (end[0], .005, end[2]), 'dark', seg=10, lod=1); s.box((.05, .10, .012), (end[0], -.03, end[2]), 'dark', rot=(0, a, 0), bevel=0, lod=0)
    # traversing bar with its screw
    s.tube([(-.26, .30, -.42), (.26, .30, -.42)], .012, 'dark', 7, lod=1); s.cyl(.011, (0, .30, -.42), (0, .88, -.38), 'steel', 7, lod=1); s.lathe([(.030, 0), (.034, .01), (.034, .02), (.030, .03), (0, .03)], (0, .46, -.41), 'dark', seg=12, lod=0)
    for x, z, a in ((.52, -.30, 24), (.62, -.02, 80)):
        with s.at(x, 0, z, ry=a):
            s.box((.155, .175, .28), (0, .0875, 0), 'can', bevel=.008, seg=1, lod=1); s.box((.168, .022, .295), (0, .182, 0), 'can', bevel=.006, lod=1); s.tube(bend([(0, .19, -.06), (0, .215, -.06), (0, .215, .06), (0, .19, .06)], .015, 2), .006, 'dark', 5, lod=0); s.box((.03, .07, .012), (0, .150, .146), 'dark', bevel=.003, lod=0)
    if s.lod == 0:
        for i in range(16):
            a = i * 2.4; r = .20 + .06 * math.sqrt(i) * 1.6; x, z = -.10 + r * math.cos(a) * .8, -.10 + r * math.sin(a) * .8
            d = i * 1.7; s.cyl(.0085, (x, .010, z), (x + .085 * math.cos(d), .010, z + .085 * math.sin(d)), 'brass', 6, r2=.0065)


def mortar(s):
    """a medium mortar with its bombs laid out"""
    a = 62; c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); B = (0, .09, -.40); at = lambda t: (0, B[1] + q * t, B[2] + c * t)
    # base plate: ribbed dish dug in at the heel
    s.lathe([(.30, .035), (.31, .05), (.30, .062), (.20, .085), (.07, .11), (.055, .14), (0, .14)], (0, 0, -.40), 'dark', seg=22)
    for i in range(6): s.prism([(.05, .06), (.05, .135), (.17, .098), (.28, .068), (.28, .05)], -.007, .007, 'dark', 0, 1, at=(0, 0, -.40), rot=(0, i * 60, 0), lod=0)
    with s.sides(): s.tube(bend([(.24, .07, -.48), (.33, .10, -.48), (.33, .10, -.32), (.24, .07, -.32)], .04, 3), .011, 'dark', 6, lod=1)
    # tube with cooling ribs over its lower half, muzzle funnel
    with s.at(*B, rx=-a):
        s.lathe([(0, -.05), (.030, -.05), (.040, -.02), (.052, .0), (.052, .06), (.047, .07), (.047, 1.24), (.056, 1.26), (.070, 1.36), (.066, 1.37), (.043, 1.27), (.0405, .9), (0, .9)], role='gun', axis='z', seg=20)
        for i in range(15): s.lathe([(.047, -.006), (.056, -.003), (.056, .003), (.047, .006)], (0, 0, .12 + i * .030), 'gun', 'z', 16, lod=0)
        if s.lod: s.lathe([(.054, .10), (.054, .56)], role='gun', axis='z', seg=16)
        s.box((.17, .13, .09), (0, .0, .86), 'dark', bevel=.014, seg=2, lod=1); s.lathe([(.062, -.055), (.062, .055)], (0, 0, .86), 'dark', 'z', 18, lod=1); s.cyl(.016, (0, -.09, .86), (0, .09, .86), 'steel', 8, lod=0)
        s.box((.08, .05, .07), (.12, .02, .80), 'dark', bevel=.008, lod=1); s.box((.055, .09, .10), (.15, .07, .80), 'dark', bevel=.010, seg=2, lod=1); s.lathe([(.018, 0), (.020, .035), (.015, .035), (0, .03)], (.15, .085, .85), 'glass', 'z', 10, lod=0)
    # bipod: gear case, legs with feet, chain, hand wheels
    K = at(.86); G = (0, .66, .44)
    s.cyl(.030, (0, G[1] - .16, G[2] + .04), (0, G[1] + .16, G[2] - .03), 'dark', 12, edge=.006, lod=1); s.cyl(.018, (0, G[1] + .14, G[2] - .03), (K[0], K[1] - .03, K[2] - .01), 'steel', 9, lod=1); s.cyl(.014, (-.13, K[1] - .02, K[2]), (.13, K[1] - .02, K[2]), 'steel', 8, lod=1); s.lathe([(.034, -.012), (.038, 0), (.034, .012), (0, .014)], (-.15, K[1] - .02, K[2]), 'dark', 'x', 12, lod=0)
    with s.sides():
        s.cyl(.019, (.02, .56, .46), (.36, .035, .66), 'body2', 9); s.lathe([(.05, 0), (.05, .012), (.02, .03), (0, .03)], (.37, .004, .665), 'dark', seg=10, lod=1)
    s.tube([(-.24 + i * .06, .23 - .03 * math.sin(i / 8 * math.pi), .59) for i in range(9)], .007, 'steel', 4, lod=1)
    s.cyl(.010, (.03, .60, .47), (.15, .60, .50), 'dark', 7, lod=0); s.lathe([(.045, -.008), (.05, 0), (.045, .008), (0, .010)], (.16, .60, .50), 'dark', 'x', 14, lod=1)
    # bombs on a mat, an opened box
    s.sheet(lambda u, v: (.48 + u * .86, .010 + .006 * math.sin(u * 14 + v * 5), .0 - v * .62), 12, 6, 'canvas', lod=1)
    for i in range(6):
        with s.at(.60 + i * .125, .052, -.34 + (i % 2) * .02, ry=180 + (i * 37 % 9) - 4):
            s.lathe([(0, .29), (.010, .285), (.016, .24), (.024, .235), (.040, .17), (.0405, .09), (.034, .03), (.016, -.04), (.013, -.05), (.013, -.17), (0, -.17)], role='can', axis='z', seg=12); s.lathe([(.017, .240), (.011, .285), (0, .292)], role='brass', axis='z', seg=10, lod=0); s.lathe([(.0412, .125), (.0412, .14)], role='yellow', axis='z', seg=12, lod=0)
            if s.lod < 2:
                for f in range(4): s.box((.080, .003, .055), (0, 0, -.140), 'dark', rot=(0, 0, f * 45), bevel=0, lod=1)


def sam(s):
    """four launch tubes on a trailer"""
    r, w = .46, .28
    for z in (-.55, -1.62):
        for k in (1, -1): s.wheel(k * 1.02, r, z, r, w, hub=.4)
        s.cyl(.05, (-.9, r, z), (.9, r, z), 'dark', 10, lod=1)
    # frame, deck, drawbar
    with s.sides():
        s.box((.10, .22, 5.2), (.62, .88, 0), 'body2', bevel=.012); s.strip([(.02, .52), (-.02, .98), (-.20, 1.04), (-1.96, 1.04), (-2.14, .98), (-2.18, .60)], .84, 1.20, .016, 'body2')
        s.tube([(.60, .88, 2.50), (.07, .84, 4.05)], .060, 'body2', 4, lod=2)
        for z in (2.32, -2.32):
            s.box((1.15, .13, .17), (1.38, .88, z), 'body2', bevel=.014, seg=2); s.box((.20, .30, .22), (1.92, .88, z), 'body2', bevel=.02, seg=2, lod=1)
            s.cyl(.065, (1.92, .42, z), (1.92, 1.22, z), 'body2', 14, edge=.012); s.cyl(.042, (1.92, .07, z), (1.92, .46, z), 'steel', 12, lod=1); s.lathe([(.21, 0), (.22, .02), (.18, .05), (.06, .08), (0, .08)], (1.92, 0, z), 'dark', seg=18)
            s.tube(bend([(1.92, 1.14, z), (2.10, 1.14, z), (2.10, 1.32, z)], .02, 2), .011, 'dark', 6, lod=0)
        rear = -2.63; s.box((.30, .11, .05), (.92, .84, rear), 'dark', bevel=.01, lod=1); s.lathe([(.040, 0), (.03, .018), (0, .02)], (1.0, .84, rear - .025), 'lamp_red', 'z', 12, rot=(0, 180, 0), lod=1); s.lathe([(.040, 0), (.03, .018), (0, .02)], (.86, .84, rear - .025), 'lamp_amber', 'z', 12, rot=(0, 180, 0), lod=1)
    s.box((2.10, .06, 5.2), (0, 1.0, 0), 'grid', bevel=.006); s.box((2.16, .16, .08), (0, .92, 2.60), 'body2', bevel=.01, lod=1); s.box((2.16, .16, .08), (0, .92, -2.60), 'body2', bevel=.01, lod=1)
    s.box((.22, .16, .34), (0, .84, 4.10), 'body2', bevel=.02, lod=1); s.tube([(.075 * math.cos(a), .84, 4.36 + .075 * math.sin(a)) for a in [i / 14 * tau for i in range(14)]], .024, 'dark', 7, lod=1, close=True); s.cyl(.030, (.26, .06, 3.7), (.26, 1.16, 3.7), 'steel', 10, lod=1); s.lathe([(.09, 0), (.09, .012), (.03, .04), (0, .04)], (.26, .02, 3.7), 'dark', seg=14, lod=1)
    # turntable and tilting frame with rams
    s.lathe([(.86, 1.03), (.86, 1.10), (.80, 1.12), (.80, 1.17), (.62, 1.20), (0, 1.20)], (0, 0, -.62), 'body2', seg=32); s.bolts([(.83 * math.cos(a), 1.12, -.62 + .83 * math.sin(a)) for a in [i * tau / 18 for i in range(18)]], .018, .016)
    with s.sides():
        s.prism([(-1.50, 1.18), (-.30, 1.18), (-.55, 1.42), (-1.10, 1.78), (-1.36, 1.78)], .74, .80, 'body2', .012, 2); s.lathe([(.11, -.04), (.11, .09), (0, .10)], (.80, 1.58, -1.22), 'dark', 'x', 16, lod=1)
        s.cyl(.085, (.52, 1.22, .30), (.52, 2.05, .27), 'body2', 14, edge=.012); s.cyl(.050, (.52, 2.0, .27), (.52, 2.86, .24), 'steel', 12)
    with s.at(0, 1.58, -1.22, rx=-38):
        for x in (-.52, .52): s.box((.12, .16, 3.5), (x, .02, 1.35), 'body2', bevel=.014, seg=2)
        for z in (-.2, .9, 2.0, 3.0): s.box((1.30, .10, .12), (0, .04, z), 'body2', bevel=.010, lod=1)
        for x, y in ((-.47, .52), (.47, .52), (-.47, 1.36), (.47, 1.36)):
            with s.at(x, y, 1.20):
                s.rings([[(a, b, z) for a, b in soft(.80, .72, .06, 2)] for z in (-2.05, 2.05)], 'body', .0, 1, smooth=50)
                for z in (-2.02, -1.1, -.1, .9, 1.95): s.rings([[(a * k, b * k, z + d) for a, b in soft(.80, .72, .06, 2)] for d, k in ((-.05, 1.0), (-.035, 1.045), (.035, 1.045), (.05, 1.0))], 'body2', 0, 1, smooth=30, caps=False, lod=1)
                s.rings([[(a * k, b * k, z) for a, b in soft(.74, .66, .05, 2)] for z, k in ((2.05, 1.0), (2.09, .98), (2.13, .80))], 'cover', 0, 1, smooth=50); s.rings([[(a * k, b * k, z) for a, b in reversed(soft(.74, .66, .05, 2))] for z, k in ((-2.05, 1.0), (-2.10, .92))], 'body2', 0, 1, smooth=50)
                s.eye((0, .36, 1.4), r=.035, t=.011, lod=0); s.eye((0, .36, -1.4), r=.035, t=.011, lod=0)
        s.box((1.80, .06, .10), (0, .94, .4), 'body2', bevel=0, lod=1); s.box((1.80, .06, .10), (0, .94, 2.2), 'body2', bevel=0, lod=1)
        for i in range(4): s.tube(bend([(-.6 + i * .4, .90, -.86), (-.6 + i * .4, .80, -1.10), (-.3 + i * .2, .10, -.95), (-.2 + i * .13, -.10, -.4)], .18, 5), .022, 'rubber', 7, lod=1)
    # power unit
    s.box((1.66, .92, .86), (0, 1.50, 2.02), 'body', bevel=.030, seg=3); s.box((1.70, .05, .90), (0, 1.99, 2.02), 'body2', bevel=.014, seg=2, lod=1)
    s.slats(.62, .46, 8, (-.42, 1.56, 2.452), 'body', deep=.024); s.plate(soft(.56, .62, .03), .014, (.42, 1.52, 2.448), 'body', bevel=.005, lod=1); s.handle((.22, 1.54, 2.464), (0, 0, 90), .10); s.slats(.52, .40, 7, (.832, 1.56, 2.02), 'body', (0, 90, 0), .02)
    s.tube(bend([(-.60, 1.98, 1.86), (-.60, 2.30, 1.86), (-.60, 2.36, 1.74)], .06, 3), .038, 'dark', 10, lod=1)
    s.can((-.92, 1.03, 1.22), 90); s.tube(bend([(.5, 1.12, 1.6), (.62, 1.06, .9), (.3, 1.06, .3)], .2, 5), .024, 'rubber', 7, lod=1)


def uav(s):
    """reconnaissance drone with a pusher propeller"""
    def sec(z, w, y0, y1, k=.5):
        c, h = (y0 + y1) / 2, (y1 - y0) / 2; n = 9
        return (z, [(0, y0)] + [(w * math.sin(a) ** .75, c - h * (1 if math.cos(a) > 0 else -1) * abs(math.cos(a)) ** .8) for a in [i / n * math.pi for i in range(1, n)]] + [(0, y1)])
    s.loft([sec(-4.0, .16, 1.24, 1.52), sec(-3.5, .27, 1.10, 1.62), sec(-2.4, .33, 1.02, 1.66), sec(0, .36, .97, 1.69), sec(1.5, .38, .96, 1.72), sec(2.3, .42, .97, 1.88), sec(2.9, .43, .98, 1.97), sec(3.5, .38, 1.02, 1.93), sec(3.95, .27, 1.12, 1.80), sec(4.22, .12, 1.28, 1.60), sec(4.28, .04, 1.38, 1.50)], 'body', 0, 1, smooth=70)
    foil = lambda c, t: [(c * (.5 - q), t * h) for q, h in ((0, .1), (.06, .55), (.2, .95), (.38, 1), (.65, .62), (1, .04), (1, -.04), (.65, -.28), (.3, -.45), (.08, -.35))]
    with s.sides():
        s.rings([[(x, y + b, z + a) for a, b in foil(c, t)] for x, y, z, c, t in ((.24, 1.58, .10, 1.32, .105), (1.4, 1.62, .10, 1.16, .085), (8.0, 1.86, .06, .52, .035), (8.10, 1.89, .02, .30, .015))], 'body', 0, 1, smooth=50)
        s.rings([[(x - b * .72, y + b * .70, z + a) for a, b in foil(c, t)] for x, y, z, c, t in ((.10, 1.46, -3.42, .74, .05), (1.22, 2.60, -3.66, .44, .03))], 'body', 0, 1, smooth=50)
        s.box((.02, .02, .9), (4.4, 1.70, -.28), 'dark', bevel=0, lod=0)
        # pylon and store
        s.prism([(-.32, 1.36), (.42, 1.36), (.52, 1.62), (-.42, 1.62)], 2.27, 2.33, 'body', .008, 1, lod=1); s.lathe([(0, -.86), (.055, -.84), (.085, -.70), (.088, .55), (.075, .72), (.04, .84), (0, .87)], (2.30, 1.27, .06), 'body2', 'z', 14, smooth=50)
        for a in (45, 135): s.box((.34, .008, .16), (2.30, 1.27, -.70), 'body2', rot=(0, 0, a), bevel=0, lod=1); s.box((.26, .008, .10), (2.30, 1.27, .34), 'body2', rot=(0, 0, a), bevel=0, lod=1)
        # main leg
        s.tube([(.26, 1.04, -.55), (.86, .62, -.62), (1.22, .30, -.66)], .034, 'steel', 8); s.tube([(.30, 1.02, -.15), (.90, .60, -.60)], .018, 'steel', 6, lod=1); s.wheel(1.29, .24, -.66, .24, .13, 'body2', lugs=0, hub=.2)
    s.wheel(.02, .22, 2.70, .22, .11, 'body2', lugs=0, hub=.2); s.tube([(-.05, .30, 2.70), (-.05, .62, 2.68), (0, 1.02, 2.62)], .032, 'steel', 8); s.box((.02, .30, .34), (.16, .92, 2.42), 'body', bevel=.004, lod=1); s.box((.02, .30, .34), (-.16, .92, 2.42), 'body', bevel=.004, lod=1)
    # sensor ball with two eyes
    s.lathe([(.17, 0), (.17, -.07), (.15, -.09)][::-1], (0, 1.02, 3.28), 'dark', seg=20, lod=1); s.ball(.175, (0, .80, 3.28), 'dark', 20); s.lathe([(.075, 0), (.075, .02), (.062, .022), (0, .018)], (.05, .80, 3.43), 'glass', 'z', 16, lod=1); s.lathe([(.042, 0), (.042, .02), (.034, .022), (0, .018)], (-.085, .80, 3.415), 'glass', 'z', 12, lod=1)
    s.lathe([(.10, 0), (.11, -.10), (.07, -.24), (0, -.30)][::-1], (0, 1.38, -4.0), 'dark', 'z', 16)
    for a in (24, 144, 264):
        with s.at(0, 1.38, -4.14, rz=a): s.rings([[(b + (.012 if y > .4 else .02) * (1 if i in (0, 1) else -1), y, z) for i, (b, z) in enumerate(((c, t), (c, -t), (-c, -t), (-c, t)))] for y, c, t in ((.06, .035, .022), (.35, .065, .012), (.80, .045, .006))], 'dark', 0, 1, smooth=40)
    s.antenna((0, 1.68, .9), .34, 25); s.box((.02, .15, .20), (0, 1.76, -1.2), 'body', bevel=.004, lod=1); s.box((.30, .10, .42), (0, .95, -1.6), 'body2', bevel=.03, seg=2, lod=1)
    for x, g in ((8.10, 'lamp'), (-8.10, 'lamp_red')): s.ball(.028, (x, 1.89, .02), g, 8, lod=1)


def target(s):
    """a card figure on two stakes, shot through and patched"""
    for x in (-.26, .26): s.box((.045, 1.16, .022), (x, .52, 0), 'wood', bevel=.004); s.box((.32, .05, .05), (x, .06, 0), 'dark', bevel=.006, lod=1); s.box((.05, .05, .60), (x, .035, 0), 'dark', bevel=.006, lod=1)
    fig = [(-.30, 0), (.30, 0), (.30, .56), (.25, .68), (.12, .74), (.115, .80), (.145, .90), (.12, 1.02), (.05, 1.08), (-.05, 1.08), (-.12, 1.02), (-.145, .90), (-.115, .80), (-.12, .74), (-.25, .68), (-.30, .56)]
    with s.at(0, .74, .014, rx=-2):
        s.plate(fig, .008, role='card', bevel=0)
        for q, h in ((.80, .36), (.52, .24)):
            o = [(x * q, .34 + (y - .30) * h * 1.7) for x, y in soft(.40, .56, .10, 3)]
            s.plate(o, .0012, (0, 0, .008), 'line', bevel=0, hole=[(x * .955, .34 + (y - .34) * .965) for x, y in o], lod=1)
        s.plate(soft(.11, .06, .02), .0012, (0, .90, .008), 'line', bevel=0, lod=1, hole=soft(.098, .048, .016))
        for i, (x, y) in enumerate(((.03, .37), (-.05, .42), (.06, .30), (-.02, .26), (.11, .46), (-.12, .33), (.02, .91), (.19, .22), (-.08, .55), (.05, .48))):
            s.lathe([(.0075, 0), (0, .0006)], (x, y, .0094), 'black', 'z', 7, lod=0, smooth=80)
            if i % 3 == 0: s.box((.034, .034, .0008), (x + .06, y - .05, .0092), 'patch', rot=(0, 0, i * 9), bevel=0, lod=0)
    for x, z, a in ((-.26, .24, 80), (.27, -.22, 96), (.28, .25, 86), (-.27, -.24, 92)):
        with s.at(x, 0, z, ry=a):
            # a filled bag: pillow with a seam along its edge and a gathered mouth
            def bag(u, v, side):
                p, q = u * 2 - 1, v * 2 - 1; r = (1 - abs(p) ** 5) * (1 - abs(q) ** 4)
                return (p * (.23 - .012 * q * q), .055 + side * .052 * max(0, r) ** .42 + .004 * math.sin(p * 9 + q * 4) * (side > 0), -q * (.115 - .010 * p * p) * side)
            s.sheet(lambda u, v: bag(u, v, 1), 12, 8, 'canvas', smooth=75, lod=1); s.sheet(lambda u, v: bag(u, v, -1), 8, 5, 'canvas', smooth=75, lod=1)
