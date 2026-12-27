"""Present-day weapons of no particular make, put together from a small set of parts.

Axes: x right, y up, z forward; the origin lies in the web of the right hand, the bore above it. Metres.
A `kit` says which material the parts are made of: r receiver, b barrel, p furniture, a accents.
"""
import glob, math, os
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
import forge
from forge import MATS, _N, _base, _pair, _value

RB = os.environ.get('ROCKETBOX', '/home/user/microsoft/microsoft-rocketbox')
PH = os.environ.get('PH_MODELS', '/home/user/thatxliner/sniper-pro-max/public/models')
MATS.update({
    'gun': dict(col=(.040, .041, .044), rough=.50, metal=1, wear=.55, bare=(.36, .36, .37), noise=.22, dirt=.5),
    'gunsteel': dict(col=(.10, .10, .104), rough=.38, metal=1, wear=.5, bare=(.5, .5, .5), noise=.25, dirt=.5),
    'coat': dict(col=(.05, .055, .035), rough=.56, noise=.2, wear=.42, bare=(.24, .235, .225), bare_metal=1, dirt=.45),
    'poly': dict(col=(.020, .020, .021), rough=.66, pores=.6, wear=.18, fade=2.2, bare=(.06, .06, .06), dirt=.4),
    'grip': dict(col=(.016, .016, .016), rough=.82, pores=1, wear=.12, bare=(.05, .05, .05), dirt=.4),
    'glass': dict(col=(.006, .007, .010), rough=.05, noise=.02, dirt=0),
    'glass_amber': dict(col=(.16, .055, .008), rough=.05, noise=.02, dirt=0),
    'glass_red': dict(col=(.30, .010, .006), rough=.05, noise=.02, dirt=0),
    'glass_blue': dict(col=(.02, .05, .13), rough=.05, noise=.02, dirt=0),
    'screen': dict(col=(.02, .10, .06), rough=.10, noise=.02, dirt=0),
    'wrap': dict(col=(.30, .29, .26), rough=.95, tex='cloth', m=.08, grain=.6, bump=.7, dirt=.6),
    'fibre': dict(col=(.022, .022, .024), rough=.34, tex='cloth', m=.045, grain=.7, bump=.12, dirt=.2, wear=.1, bare=(.05, .05, .05)),
})
S, C = math.sin, math.cos
BLACK = dict(r='gun', b='gun', p='poly', a='gunsteel')


def curve(pts, n):
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1], *P, P[-1] * 2 - P[-2]]; out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = P[i - 1:i + 3]
            out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [P[-2]]


# ---------------------------------------------------------------- shapes
def oct_(w, h, c, dy=0.):
    """a rectangle with cut corners"""
    x, y = w / 2, h / 2
    return [(x - c, -y + dy), (x, -y + c + dy), (x, y - c + dy), (x - c, y + dy), (-x + c, y + dy), (-x, y - c + dy), (-x, -y + c + dy), (-x + c, -y + dy)]


def prism(f, sec, stations, mat, bevel=.0012, at=(0, 0, 0), rot=(0, 0, 0)):
    """a section (x, y) drawn along z; stations: z or (z, scale x, scale y, shift y)"""
    bm = bmesh.new(); rings = []
    for s in stations:
        z, sx, sy, dy = (s, 1, 1, 0) if isinstance(s, (int, float)) else (*s, *(1, 1, 0)[len(s) - 1:])
        rings.append([bm.verts.new((x * sx, y * sy + dy, z)) for x, y in sec])
    for a, b in zip(rings, rings[1:]):
        for i in range(len(sec)):
            k = (i + 1) % len(sec); bm.faces.new((a[i], a[k], b[k], b[i]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return f._done(bm, mat, at, rot, bevel, 40)


def pin(f, x, y, z, r=.0032, mat='gunsteel', w=.002):
    for s in (1, -1): f.cyl(r, w, (s * x, y, z), mat, 'x', 10, bevel=.0004)


def screw(f, at, axis='x', r=.0034, mat='gunsteel'):
    f.cyl(r, .0016, at, mat, axis, 10, bevel=.0004)


def rail(f, z0, z1, y, mat='gun', x=0., side=0, w=.0212, pitch=.0104):
    """accessory rail; side 0 on top, 90 left/right, 180 below"""
    M = Matrix.Translation(Vector((x, y, 0))) @ Matrix.Rotation(math.radians(side), 4, 'Z')
    q = []
    q.append(f.box((w * .74, .0050, z1 - z0), (0, .0010, (z0 + z1) / 2), mat, bevel=.0006))
    n = int((z1 - z0) / pitch)
    for i in range(n): q.append(f.box((w, .0042, pitch * .52), (0, .0052, z0 + (i + .5) * (z1 - z0) / n), mat, bevel=.0007))
    for o in q: o.data.transform(M)


def slots(f, xs, y, z0, z1, n, mat='grip', h=.0068, side=1):
    """long cut-outs along a handguard"""
    L = (z1 - z0) / n
    for x in xs:
        for i in range(n): f.box((.0016, h, L * .66), (x, y, z0 + (i + .5) * L), mat, bevel=.0008)


def barrel(f, z0, z1, y, r, mat, r2=None, flutes=0, muzzle=None):
    f.lathe([(0, z0), (r, z0), (r, z0 + (z1 - z0) * .22), (r2 or r, z0 + (z1 - z0) * .26), (r2 or r, z1), (0, z1)], (0, y, 0), mat, 'z', 20)
    for k in range(flutes):
        a = k / flutes * math.tau
        f.box((.0020, .0036, (z1 - z0) * .52), (C(a) * (r2 or r) * .97, y + S(a) * (r2 or r) * .97, z0 + (z1 - z0) * .60), 'grip', rot=(0, 0, math.degrees(a)), bevel=0)


def flash_hider(f, z, y, mat, r=.0112, l=.050):
    f.lathe([(r * .8, 0), (r, .003), (r, l * .3), (r * .92, l * .34), (r, l * .4), (r, l), (r * .55, l), (r * .5, l * .5), (0, l * .5)], (0, y, z), mat, 'z', 18)
    for k in range(6):
        a = k / 6 * math.tau; f.box((.0030, r * .7, l * .42), (C(a) * r * .86, y + S(a) * r * .86, z + l * .72), 'grip', rot=(0, 0, math.degrees(a) + 90), bevel=0)


def brake(f, z, y, mat, w=.034, h=.030, l=.085, n=3):
    """big muzzle brake with side ports"""
    prism(f, oct_(w, h, .006), [(0, .66, .72), (l * .16, 1, 1), (l * .94, 1, 1), (l, .92, .9)], mat, .001, (0, y, z))
    for s in (1, -1):
        for i in range(n): f.box((.004, h * .62, l * .15), (s * w * .485, y, z + l * (.30 + i * .235)), 'grip', rot=(0, s * -16, 0), bevel=.001)
    f.cyl(.0095, .004, (0, y, z + l), 'grip', 'z', 16, bevel=0)


def suppressor(f, z, y, mat='coat#1b1c1e', r=.0190, l=.185):
    f.lathe([(r * .62, 0), (r * .8, .004), (r, .012), (r, l - .010), (r * .93, l - .002), (r * .36, l), (r * .34, l * .8), (0, l * .8)], (0, y, z), mat, 'z', 24)
    for k in (.10, .16, .84): f.lathe([(r, k * l - .0016), (r * 1.045, k * l - .0008), (r * 1.045, k * l + .0008), (r, k * l + .0016)], (0, y, z), mat, 'z', 24)


def grip(f, mat='poly', z=0., y=-.012, tilt=17., l=.098, w=.030):
    """pistol grip under the receiver"""
    pts = [(.018, .0), (.016, -.012), (.0195, -.026), (.0155, -.040), (.0185, -.054), (.0145, -.068), (.0165, -.082), (.013, -l), (-.030, -l - .004), (-.034, -.085), (-.031, -.045), (-.034, -.014), (-.041, .0)]
    f.plate(pts, w, (0, y, z), mat, rot=(tilt, 0, 0), bevel=.0055)
    f.box((w * .72, .005, .038), (0, y - (l + .004) * C(math.radians(tilt)), z - .008 - l * S(math.radians(tilt)) * 1.02), 'grip', rot=(tilt + 5, 0, 0), bevel=.002)
    for s in (1, -1): f.plate([(.008, -.022), (.006, -.080), (-.024, -.082), (-.026, -.024)], .0022, (s * w * .5, y, z), 'grip', rot=(tilt, 0, 0), bevel=.0008)


def trigger(f, z=.030, y=-.018, mat='gun', l=.052):
    f.tube(curve([(0, y, z - .024), (0, y - .022, z - .020), (0, y - .028, z), (0, y - .027, z + l * .45), (0, y - .004, z + l * .58)], 4), 1, mat, 6, flat=(.0052, .0019))
    f.tube(curve([(0, y + .004, z + .004), (0, y - .009, z + .001), (0, y - .021, z + .005)], 4), 1, 'gunsteel', 6, flat=(.0040, .0022))


def magazine(f, z, y, mat, bend=.018, l=.165, t=.0235, d=.062, tilt=0., ribs=3, base='poly'):
    """curved box magazine hanging from y"""
    n = 7; F, B = [], []
    for i in range(n):
        k = i / (n - 1); s = bend * k * k
        F.append((d / 2 + s, -k * l)); B.append((-d / 2 + s, -k * l - .0))
    f.plate(F + B[::-1], t, (0, y, z), mat, rot=(tilt, 0, 0), bevel=.0025)
    for r in range(ribs):
        q = (-.32 + .64 * r / max(1, ribs - 1)) * d
        P = [(q - .0032 + bend * (i / 6) ** 2, -.022 - (l - .036) * i / 6) for i in range(7)]; Q = [(a + .0064, b) for a, b in P]
        f.plate(P + Q[::-1], t + .0024, (0, y, z), mat, rot=(tilt, 0, 0), bevel=.0006)
    a = math.radians(tilt); e = Vector((0, y, z)) + Vector((0, -l * C(a) - bend * S(a), -l * S(a) + bend * C(a)))
    f.box((t + .005, .010, d + .008), e, base, rot=(tilt + 10, 0, 0), bevel=.003)


def stock_m(f, z, y, kit, l=.19, tube=True):
    """collapsible stock on a buffer tube"""
    p = kit['p']
    if tube: f.cyl(.0145, l * .95, (0, y, z - l * .46), kit['r'], 'z', 18, bevel=.001); f.lathe([(.0148, 0), (.0195, .001), (.0195, .008), (.0148, .009)], (0, y, z - .012), kit['r'], 'z', 12)
    e = z - l
    f.plate([(e + .110, y + .021), (e + .012, y + .023), (e, y + .018), (e - .004, y - .112), (e + .010, y - .117), (e + .030, y - .098), (e + .064, y - .046), (e + .112, y - .023)], .037, (0, 0, 0), p, bevel=.0065, thin=lambda q, v: .86 if v < y - .05 else 1.02)
    f.box((.038, .134, .011), (0, y - .047, e - .008), 'grip', bevel=.004)
    for k in range(6): f.box((.0386, .0025, .0116), (0, y - .100 + k * .021, e - .0085), 'poly', bevel=0)
    f.plate([(e + .098, y - .026), (e + .052, y - .030), (e + .050, y - .044), (e + .094, y - .034)], .016, (0, 0, 0), kit['r'], bevel=.001)
    for s in (1, -1): f.box((.003, .010, .042), (s * .0185, y + .001, e + .062), 'grip', bevel=.001)


def red_dot(f, z, y, mat='gun', glass='glass_red'):
    f.box((.030, .025, .048), (0, y + .009, z), mat, bevel=.0025)
    f.cyl(.0055, .036, (0, y + .008, z - .010), 'gunsteel', 'x', 10)
    prism(f, oct_(.036, .036, .010), [(-.017, .86, .86), (-.013, 1, 1), (.015, 1, 1), (.019, .90, .90)], mat, .0008, (0, y + .034, z))
    for s, k in ((1, .0195), (-1, -.0175)): f.cyl(.0138, .0012, (0, y + .034, z + k), glass if s > 0 else 'glass', 'z', 20, bevel=0)
    f.cyl(.0055, .010, (.0205, y + .034, z), mat, 'x', 10); f.cyl(.0055, .007, (0, y + .054, z), mat, 'y', 10)


def holo(f, z, y, mat='gun', glass='glass_blue'):
    f.box((.032, .018, .085), (0, y + .010, z), mat, bevel=.003)
    for s in (1, -1): f.plate([(-.012, 0), (-.018, .034), (-.010, .040), (.026, .040), (.030, .034), (.024, 0)], .003, (s * .0165, y + .018, z + .008), mat, bevel=.0008)
    f.box((.035, .004, .040), (0, y + .058, z + .012), mat, bevel=.0012); f.box((.029, .033, .0015), (0, y + .038, z + .028), glass, bevel=0)
    f.box((.006, .010, .020), (.018, y + .010, z - .024), 'gunsteel', bevel=.001)


def scope(f, z, y, l=.30, r=.0165, bell=.029, mat='gun', glass='glass_amber', up=.030, caps=False):
    """telescopic sight on two rings, y is the top of the rail"""
    h = y + up
    f.lathe([(r * .92, -l * .50), (r * 1.18, -l * .495), (r * 1.25, -l * .47), (r * 1.25, -l * .33), (r * .92, -l * .27), (r * .92, -l * .05), (r * 1.10, -l * .045), (r * 1.10, l * .045), (r * .92, l * .05), (r * .92, l * .20), (bell * .97, l * .33), (bell, l * .345), (bell, l * .49), (bell * .93, l * .50), (bell * .88, l * .49), (bell * .86, l * .44), (0, l * .44)], (0, h, z), mat, 'z', 26)
    f.cyl(bell * .87, .001, (0, h, z + l * .455), glass, 'z', 24, bevel=0); f.cyl(r * .98, .001, (0, h, z - l * .492), 'glass', 'z', 20, bevel=0)
    f.lathe([(0, 0), (r * .78, 0), (r * .80, .003), (r * .80, .019), (r * .70, .022), (0, .022)], (0, h + r * .95, z), mat, 'y', 16)
    f.lathe([(0, 0), (r * .74, 0), (r * .76, .003), (r * .76, .016), (r * .66, .019), (0, .019)], (r * .95, h, z), mat, 'x', 16)
    f.lathe([(r * 1.02, -.010), (r * 1.22, -.009), (r * 1.22, .009), (r * 1.02, .010)], (0, h, z - l * .20), mat, 'z', 14)
    for q in (-l * .15, l * .13):
        f.box((.026, up - r * .2, .018), (0, y + (up - r * .8) / 2, z + q), mat, bevel=.002)
        f.lathe([(r * .93, -.009), (r * 1.18, -.0085), (r * 1.18, .0085), (r * .93, .009)], (0, h, z + q), mat, 'z', 20)
        for s in (1, -1): f.cyl(.0024, .006, (s * r * 1.12, h + .001, z + q), 'gunsteel', 'y', 8, bevel=0)
    if caps:  # lens cover, folded up on its hinge
        f.cyl(bell * 1.03, .003, (0, h + bell * 2.02, z + l * .50 + .004), 'poly', 'z', 22, rot=(-6, 0, 0)); f.box((.016, .008, .010), (0, h + bell * 1.03, z + l * .495), 'poly', bevel=.002)


def worn_scope(f, z, y, l=.34, up=.030):
    """a telescopic sight that has seen years of use (CC0 model by LonesomeDucky)"""
    h = y + up
    found(f, 'rifle-scope/scope.blend', '+y', '+z', l, (0, -h, -z))
    for q in (-l * .16, l * .10):
        f.box((.026, up - .008, .018), (0, y + (up - .010) / 2, z + q), 'gun', bevel=.002)
        f.lathe([(.0165, -.009), (.0200, -.0085), (.0200, .0085), (.0165, .009)], (0, h, z + q), 'gun', 'z', 20)


def foregrip(f, z, y, mat, l=.082, lean=0):
    f.lathe([(0, 0), (.0150, 0), (.0150, -.010), (.0125, -.016), (.0138, -.034), (.0128, -.056), (.0142, -l + .008), (.0125, -l), (0, -l)], (0, y, z), mat, 'y', 14, rot=(lean, 0, 0))
    f.box((.026, .010, .040), (0, y + .002, z), mat, bevel=.002)
    for i in range(3): f.lathe([(.0131, -.0012), (.0146, 0), (.0131, .0012)], (0, y - .030 - i * .012, z), 'grip', 'y', 14)


def laser(f, z, y, x=0., mat='coat#6b5d44', roll=0):
    f.box((.046, .022, .072), (x, y + .013, z), mat, bevel=.003); f.box((.030, .012, .020), (x, y + .028, z - .018), mat, bevel=.002)
    for s in (-1, 0, 1): f.cyl(.0068 if s else .0052, .008, (x + s * .0145, y + .013, z + .038), 'gun', 'z', 14); f.cyl(.0048, .001, (x + s * .0145, y + .013, z + .0425), 'glass_red' if s > 0 else 'glass', 'z', 12, bevel=0)


def torch(f, z, y, x=.030, mat='gun'):
    f.lathe([(0, -.052), (.0108, -.051), (.0112, -.040), (.0112, .018), (.0148, .030), (.0148, .044), (.0130, .045), (.0120, .036), (0, .036)], (x, y, z), mat, 'z', 18)
    f.cyl(.0125, .001, (x, y, z + .038), 'glass', 'z', 16, bevel=0); f.box((abs(x) * .7, .012, .020), (x * .62, y, z - .012), mat, bevel=.002)


def bipod(f, z, y, mat='gun', folded=True, l=.20, spread=.030):
    f.box((.034, .014, .032), (0, y - .004, z), mat, bevel=.003); f.cyl(.0065, .054, (0, y - .012, z), 'gunsteel', 'x', 12)
    for s in (1, -1):
        a = Vector((s * .024, y - .013, z)); b = a + (Vector((s * spread * .35, -.010, l)) if folded else Vector((s * spread * 2.4, -l, .028)))
        f.tube([a, a.lerp(b, .55)], .0068, mat, 10); f.tube([a.lerp(b, .50), b], .0050, 'gunsteel', 10)
        d = (b - a).normalized(); f.tube([b - d * .004, b + d * .010], [.0085, .0095], 'rubber', 10)
        for k in (.18, .26, .34, .42): p = a.lerp(b, k); f.tube([p - d * .0012, p + d * .0012], .0076, 'gunsteel', 10)


def sling_loop(f, at, rot=(0, 0, 0)):
    f.tube([(at[0] + C(a / 10 * math.tau) * .010, at[1] + S(a / 10 * math.tau) * .007, at[2]) for a in range(10)], .0018, 'gunsteel', 6, close=True, up=(0, 0, 1))


def wraps(f, z0, z1, y, r, mats, n=10, seed=1, sag=.0):
    """cloth tape wound around a barrel or handguard"""
    rng = np.random.default_rng(seed); z = z0
    while z < z1:
        w = rng.uniform(.016, .030); t = rng.uniform(.0008, .0022); lean = rng.uniform(-.10, .10)
        pts = []
        for q in (-.5, -.42, .42, .5):
            pts.append((r + (t if abs(q) < .5 else 0), q * w))
        f.lathe(pts, (0, y, z), mats[rng.integers(len(mats))], 'z', 14, rot=(lean * 60, lean * 40, 0))
        z += w * rng.uniform(.62, .95)
    # a loose end
    a = Vector((r * .9, y - r * .3, (z0 + z1) / 2)); f.tube(curve([a, a + Vector((.008, -.018, .004)), a + Vector((.004, -.042, .010)), a + Vector((.010, -.060, .006))], 3), 1, mats[0], 6, flat=(.009, .0008), up=(0, 0, 1))


# ---------------------------------------------------------------- rifles
def carbine(f, kit=BLACK, sight='holo', guard=.27, tube=.205, mag=None, end='hider', stock=True, front='foregrip', light=True):
    r, b, p = kit['r'], kit['b'], kit['p']; Y = .034; m = mag or kit.get('m', p)
    # receivers
    prism(f, oct_(.0345, .046, .006, .0), [(-.018, .9, .92, 0), (-.012, 1, 1, 0), (.158, 1, 1, 0), (.163, .94, .95, 0)], r, .0012, (0, Y - .001, 0))
    f.plate([(-.030, .014), (-.036, -.004), (-.018, -.016), (.034, -.018), (.078, -.018), (.084, -.030), (.156, -.030), (.160, .013)], .0285, (0, 0, 0), r, bevel=.0022)
    f.plate([(.082, -.012), (.084, -.034), (.158, -.034), (.160, -.012)], .0325, (0, 0, 0), r, bevel=.0024)  # magazine well
    for s in (1, -1): f.plate([(.092, -.016), (.094, -.030), (.148, -.030), (.150, -.016)], .0015, (s * .0168, 0, 0), 'grip', bevel=.0005)
    f.box((.0015, .0165, .054), (.0176, Y + .001, .098), 'gunsteel', bevel=.0008); f.box((.0032, .006, .064), (.0182, Y - .011, .098), r, bevel=.001)  # port and cover
    f.plate([(.056, .006), (.040, .012), (.040, -.002)], .006, (.0186, Y - .003, 0), r, bevel=.0012); f.cyl(.0062, .016, (.0205, Y + .006, .030), r, 'z', 12, rot=(0, 24, 0))
    for z, y in ((-.010, .002), (.150, -.004), (.014, -.006)): pin(f, .0152 if z < .1 else .0170, y, z)
    f.box((.0035, .0085, .0165), (-.0162, .000, .020), 'gunsteel', rot=(28, 0, 0), bevel=.0008); f.cyl(.0042, .004, (-.0165, .0, .008), 'gunsteel', 'x', 10)
    f.box((.030, .005, .018), (0, Y + .020, -.024), r, bevel=.0014); f.box((.0095, .008, .024), (0, Y + .016, -.030), r, bevel=.002)
    rail(f, -.012, .163, Y + .0235, r)
    # handguard
    g0, g1 = .166, .166 + guard
    prism(f, oct_(.0400, .0470, .0095), [(g0, .97, .97), (g0 + .006, 1, 1), (g1 - .006, 1, 1), (g1, .95, .95)], kit.get('h', p), .0012, (0, Y, 0))
    slots(f, (.0203, -.0203), Y, g0 + .020, g1 - .012, max(2, int(guard / .045)))
    for a in (45, -45, 135, -135):
        for i in range(max(2, int(guard / .05))): f.box((.0014, .0060, .026), (S(math.radians(a)) * .0216, Y + C(math.radians(a)) * .0238, g0 + .034 + i * .046), 'grip', rot=(0, 0, -a + 90), bevel=.0006)
    rail(f, g0, g1, Y + .0235, r); f.box((.024, .010, .010), (0, Y - .020, g0 + .008), r, bevel=.002)
    # barrel
    e = g1 + tube
    barrel(f, .16, e, Y, .0105, b, .0084)
    if end == 'hider': flash_hider(f, e - .004, Y, b)
    else: suppressor(f, e - .055, Y, kit.get('s', 'coat#1b1c1e'))
    f.box((.018, .020, .022), (0, Y + .004, g1 + .016), b, bevel=.002)
    # sights
    for z, t in ((g1 - .018, 1), (.004, 0)):  # folded iron sights
        f.box((.022, .006, .030), (0, Y + .0335, z), r, bevel=.0015); f.box((.012, .005, .024), (0, Y + .0375, z - .002), r, bevel=.0012)
    if sight == 'holo': holo(f, .088, Y + .0325, 'gun')
    elif sight == 'dot': red_dot(f, .080, Y + .0325, 'gun')
    elif sight == 'scope': scope(f, .078, Y + .0325, .215, .0148, .0215, 'gun', 'glass_blue', .026)
    if light: laser(f, g1 - .070, Y + .031, 0, kit.get('l', 'coat#6b5d44')); torch(f, g1 - .045, Y, .0335)
    if front == 'foregrip': foregrip(f, g0 + .105, Y - .025, p)
    elif front == 'bipod': bipod(f, g1 - .030, Y - .024)
    magazine(f, .121, -.022, m)
    grip(f, p); trigger(f)
    if stock: stock_m(f, -.022, Y - .001, kit)
    sling_loop(f, (-.018, .004, -.040)); f.box((.004, .010, .006), (-.0150, .004, -.036), r, bevel=.001)
    return e


def sniper(f, kit=BLACK, wrap=None, glass='glass_amber'):
    """bolt action in a chassis, folding stock, bipod"""
    r, b, p = kit['r'], kit['b'], kit['p']; Y = .040
    f.lathe([(0, -.060), (.0160, -.058), (.0172, -.050), (.0172, .175), (.0160, .180), (0, .181)], (0, Y, 0), 'gun', 'z', 22)
    f.box((.0155, .0185, .080), (.0095, Y + .004, .080), 'gunsteel', bevel=.001)
    rail(f, -.040, .180, Y + .0190, 'gun')
    # chassis
    f.plate([(-.062, .026), (-.068, -.004), (-.036, -.018), (.054, -.018), (.060, -.030), (.142, -.030), (.150, -.014), (.215, -.012), (.440, .002), (.446, .020), (.440, .034), (.18, .034)], .038, (0, 0, 0), p, bevel=.0045)
    prism(f, oct_(.0440, .0400, .010), [(.200, .95, .95), (.210, 1, 1), (.430, 1, .92), (.442, .9, .84)], p, .0012, (0, Y - .012, 0))
    slots(f, (.0222, -.0222), Y - .012, .225, .430, 4)
    for z in (-.044, .168): screw(f, (.0195, .004, z)); screw(f, (-.0195, .004, z))
    # bolt
    f.tube(curve([(.012, Y, -.010), (.030, Y - .004, -.014), (.048, Y - .020, -.022), (.052, Y - .030, -.026)], 4), .0046, 'gunsteel', 10); f.ball(.0098, (.054, Y - .036, -.028), 'grip', 14)
    f.lathe([(0, 0), (.0150, 0), (.0150, -.020), (.0120, -.030), (0, -.032)], (0, Y, -.056), 'gunsteel', 'z', 18)
    # barrel
    barrel(f, .175, .800, Y, .0148, b, .0112, 6)
    brake(f, .790, Y, b, .030, .027, .078)
    if wrap: wraps(f, .46, .745, Y, .0118, wrap, seed=3); wraps(f, .235, .405, Y - .012, .0232, wrap, seed=5)
    worn_scope(f, .066, Y + .0285, .36)
    bipod(f, .425, .012, 'gun', True, .215)
    # magazine
    f.plate([(.066, -.020), (.140, -.020), (.140, -.082), (.070, -.086)], .0225, (0, 0, 0), 'gun', bevel=.003); f.box((.027, .008, .082), (0, -.086, .105), 'poly', rot=(-3, 0, 0), bevel=.002)
    grip(f, p); trigger(f, .030, -.018, 'gun', .048)
    # skeleton stock with cheek rest
    f.box((.030, .040, .014), (0, .012, -.072), 'gun', bevel=.003); f.cyl(.0062, .050, (-.013, .012, -.080), 'gunsteel', 'y', 12)
    f.plate([(-.078, .028), (-.078, -.004), (-.135, -.012), (-.165, .004), (-.165, .028)], .030, (0, 0, 0), p, bevel=.004)
    f.plate([(-.150, .030), (-.150, .006), (-.290, .010), (-.290, .032)], .028, (0, 0, 0), p, bevel=.004)
    f.plate([(-.120, -.002), (-.140, -.014), (-.205, -.052), (-.290, -.080), (-.290, -.052), (-.210, -.028), (-.160, .006)], .026, (0, 0, 0), p, bevel=.004)
    f.plate([(-.268, .030), (-.268, -.068), (-.299, -.078), (-.299, .032)], .032, (0, 0, 0), p, bevel=.005)
    f.plate([(-.120, .034), (-.128, .056), (-.140, .061), (-.245, .061), (-.254, .054), (-.254, .034)], .036, (0, 0, 0), p, bevel=.006); f.cyl(.0045, .040, (0, .030, -.160), 'gunsteel', 'y', 8); f.cyl(.0045, .040, (0, .030, -.225), 'gunsteel', 'y', 8)
    f.box((.034, .130, .016), (0, -.022, -.305), 'grip', bevel=.005); f.box((.010, .030, .014), (.019, -.030, -.290), 'gunsteel', bevel=.002)


def heavy(f, kit=BLACK, lens='glass_amber'):
    """semi-automatic rifle for hard targets"""
    r, b, p = kit['r'], kit['b'], kit['p']

    def dress(name, _, c):
        x, y, z = c
        if name.startswith('Cube.003'): return 'gun'  # sight
        if name.startswith(('Cube.004', 'Cube.001')): return b  # magazine, bipod
        if z > .468 or (z > .30 and abs(x) < .012 and y > .03 and z > .47): return b
        if -.075 < z < .035 and y < -.004: return 'grip'
        if z < -.17 and y > .078: return 'poly'
        return r if z > -.165 else p
    found(f, 'sniper-rifle-ksr-29/ksr-29.blend', '+x', '+z', 1.32, (0, .002, -.235), dress, drop=lambda o: o.name == 'Plane')
    f.cyl(.0235, .002, (0, .176, .262), lens, 'z', 22, bevel=0); f.cyl(.0150, .002, (0, .176, -.128), 'glass', 'z', 20, bevel=0)
    for z in (-.150, -.02, .215, .43):
        for s in (1, -1): screw(f, (s * .0245, .050, z), 'x', .0040)


def smg(f, kit=BLACK, tint=None, optic='glass_red'):
    """short sub-machine gun with suppressor, red dot and a folding stock"""
    scanned(f, 'Police_Female_01', 'machinegun', (0, .020, .085), (-4.6, 0, 0), tint); Y = .066
    f.cyl(.0088, .040, (0, Y - .001, .262), 'gun', 'z', 16); suppressor(f, .268, Y - .001, kit.get('s', 'coat#1b1c1e'), .0205, .190)
    f.box((.026, .008, .105), (0, .1085, .060), 'gun', bevel=.002); rail(f, .010, .112, .1125, 'gun'); red_dot(f, .058, .1200, 'gun', optic)
    # stock: two rails and a curved butt
    f.box((.034, .046, .014), (0, Y - .004, -.082), 'gun', bevel=.003)
    for y in (.012, -.018): f.cyl(.0052, .185, (0, Y + y, -.172), 'gunsteel', 'z', 12)
    f.plate([(-.252, Y + .026), (-.262, Y + .030), (-.274, Y + .022), (-.282, Y - .030), (-.276, Y - .078), (-.262, Y - .092), (-.254, Y - .084), (-.262, Y - .040), (-.258, Y - .010)], .026, (0, 0, 0), kit['p'], bevel=.005); f.box((.024, .044, .016), (0, Y - .003, -.246), 'gun', bevel=.003)
    sling_loop(f, (-.018, Y - .012, -.084)); laser(f, .170, .036, .030, kit.get('l', 'coat#1f2123'))


def lmg(f, kit=BLACK):
    """belt-fed, with a cloth box of 200"""
    r, b, p = kit['r'], kit['b'], kit['p']; Y = .040
    f.plate([(-.110, .056), (-.116, .000), (-.096, -.018), (.040, -.020), (.048, -.010), (.250, -.010), (.256, .056)], .050, (0, 0, 0), r, bevel=.0030)
    prism(f, oct_(.056, .030, .007), [(-.060, .94, .8), (-.046, 1, 1), (.180, 1, 1), (.196, .92, .75)], r, .0015, (0, Y + .032, 0))  # top cover
    for i in range(3): f.box((.040, .0024, .008), (0, Y + .0475, -.020 + i * .020), r, bevel=.0008)
    rail(f, .020, .180, Y + .0470, r)
    f.box((.074, .012, .070), (-.006, Y + .012, .120), 'gunsteel', bevel=.002)  # feed tray
    f.box((.003, .020, .070), (.0262, Y + .002, .100), 'grip', bevel=.001); f.cyl(.0056, .030, (.036, Y - .010, .030), 'gunsteel', 'x', 10); f.box((.014, .012, .012), (.050, Y - .010, .030), 'grip', bevel=.003)
    for z in (-.080, .020, .230): pin(f, .0255, .004, z, .0045)
    # belt from the box into the tray
    pts = curve([(-.066, -.034, .118), (-.072, .000, .118), (-.064, Y + .008, .118), (-.044, Y + .023, .118), (-.022, Y + .024, .118)], 5)
    for i, q in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized(); q = Vector(q)
        f.lathe([(0, -.030), (.0048, -.030), (.0048, .010), (.0030, .015), (.0028, .020)], q, 'brass', 'z', 8); f.lathe([(.0028, .018), (.0028, .023), (.0008, .034), (0, .034)], q, 'copper', 'z', 8)
        f.box((.0105, .0070, .012), q - Vector((0, 0, .004)), 'gunsteel', rot=(0, 0, math.degrees(math.atan2(d.y, d.x))), bevel=.0008)
    f.plate([(.050, -.012), (.186, -.012), (.190, -.108), (.182, -.116), (.054, -.116), (.046, -.106)], .098, (-.012, -.004, 0), 'canvas' + kit.get('c', '#4d4f38'), bevel=.012)
    f.box((.102, .004, .130), (-.012, -.022, .118), 'gun', bevel=.001); f.box((.020, .060, .004), (-.012, -.050, .189), 'webbing' + kit.get('c', '#4d4f38') if 'webbing' in MATS else 'canvas', bevel=0)
    # handguard and barrel
    prism(f, oct_(.050, .042, .009), [(.254, .94, .94), (.262, 1, 1), (.430, 1, .94), (.440, .9, .84)], p, .0015, (0, Y - .010, 0))
    slots(f, (.0252, -.0252), Y - .010, .275, .430, 3); rail(f, .270, .430, Y - .0330, 'gun', side=180)
    barrel(f, .235, .700, Y + .010, .0150, b, .0112)
    f.plate([(.262, .016), (.258, .030), (.455, .030), (.460, .016)], .028, (0, Y - .004, 0), 'gun', bevel=.003)
    for i in range(6): f.box((.0290, .0060, .014), (0, Y + .0215, .285 + i * .029), 'grip', bevel=.002)
    f.cyl(.0088, .300, (0, Y - .016, .540), 'gunsteel', 'z', 14); f.box((.026, .044, .022), (0, Y - .003, .560), 'gun', bevel=.003)
    flash_hider(f, .690, Y + .010, b, .0125, .062); f.box((.004, .030, .008), (0, Y + .034, .640), 'gun', bevel=.001); f.box((.016, .014, .016), (0, Y + .018, .640), 'gun', bevel=.002)
    f.tube(curve([(0, Y + .022, .238), (-.024, Y + .056, .236), (-.030, Y + .070, .250), (-.030, Y + .070, .310)], 4), .0050, 'gun', 8); f.cyl(.0105, .074, (-.030, Y + .070, .300), 'grip', 'z', 12, bevel=.003)
    bipod(f, .478, Y - .018, 'gun', True, .200, .034); foregrip(f, .330, Y - .040, p)
    holo(f, .070, Y + .0560, 'gun')
    grip(f, p); trigger(f, .032, -.020, 'gun')
    # stock
    for y in (.040, .004): f.cyl(.0064, .150, (0, y, -.180), 'gunsteel', 'z', 12)
    f.plate([(-.168, .052), (-.172, .030), (-.236, .024), (-.262, -.060), (-.290, -.074), (-.298, -.066), (-.298, .052), (-.290, .058)], .036, (0, 0, 0), p, bevel=.007); f.box((.038, .132, .014), (0, -.006, -.304), 'grip', bevel=.005)
    sling_loop(f, (-.026, .020, -.100))


# ---------------------------------------------------------------- launchers
def six(f, kit=BLACK):
    """40 mm launcher with a drum of six"""
    r, b, p = kit['r'], kit['b'], kit['p']; Y = .052; D = Y - .002
    f.lathe([(0, 0), (.058, 0), (.064, .004), (.064, .022), (.0615, .026), (.0615, .090), (.064, .094), (.064, .112), (.058, .116), (0, .116)], (0, D - .010, .062), r, 'z', 36)
    for k in range(6):
        a = k / 6 * math.tau + math.pi / 6; x, y = C(a) * .0395, S(a) * .0395 + D - .010
        f.cyl(.0208, .003, (x, y, .180), 'grip', 'z', 18, bevel=0); f.lathe([(.0208, 0), (.0232, .001), (.0232, .004), (.0208, .005)], (x, y, .176), r, 'z', 18)
        f.lathe([(0, .0), (.0195, 0), (.0195, -.003), (0, -.003)], (x, y, .062), 'brass', 'z', 16); f.cyl(.0042, .002, (x, y, .0580), 'copper', 'z', 10, bevel=0)
        q = a + math.pi / 6; f.box((.0060, .0200, .064), (C(q) * .0615, S(q) * .0615 + D - .010, .120), 'grip', rot=(0, 0, math.degrees(q)), bevel=.003)
    f.cyl(.0090, .150, (0, D - .010, .120), 'gunsteel', 'z', 14)
    # frame
    f.plate([(-.050, .040), (-.052, -.004), (-.034, -.018), (.052, -.018), (.056, .110), (.040, .128), (.012, .118), (-.020, .064)], .044, (0, 0, 0), r, bevel=.004)
    f.plate([(.030, .112), (.030, .132), (.330, .132), (.336, .124), (.330, .112)], .026, (0, 0, 0), r, bevel=.0025); rail(f, .040, .320, .1345, r)
    f.plate([(.180, -.012), (.180, .118), (.200, .118), (.214, .100), (.214, .006), (.204, -.012)], .046, (0, 0, 0), r, bevel=.004)
    f.plate([(.040, -.036), (.044, -.018), (.186, -.018), (.196, -.012), (.198, -.030), (.188, -.036)], .024, (0, .0, 0), r, bevel=.003)
    for z, y in ((-.030, .020), (.030, .100), (.196, .100), (.196, .004)): pin(f, .0225, y, z, .0042)
    # barrel over the topmost chamber
    B = D + .0295
    f.lathe([(.0190, 0), (.0245, 0), (.0245, .020), (.0228, .024), (.0228, .185), (.0250, .189), (.0250, .206), (.0200, .206), (.0195, .15), (0, .15)], (0, B, .205), b, 'z', 24)
    for i in range(3): f.lathe([(.0230, -.0015), (.0242, 0), (.0230, .0015)], (0, B, .270 + i * .035), b, 'z', 24)
    prism(f, oct_(.044, .040, .010), [(.214, .9, .9), (.222, 1, 1), (.330, 1, 1), (.338, .88, .88)], p, .0015, (0, B - .030, 0)); foregrip(f, .280, B - .050, p)
    red_dot(f, .110, .1440, 'gun', 'glass_amber')
    f.plate([(0, 0), (0, .034), (.006, .034), (.008, 0)], .020, (0, .140, .300), 'gun', bevel=.001)
    grip(f, p); trigger(f, .030, -.018, 'gun', .046)
    # folding stock
    for y in (.030, .002): f.cyl(.0060, .190, (0, y, -.140), 'gunsteel', 'z', 12)
    f.box((.030, .050, .016), (0, .016, -.056), 'gun', bevel=.003); f.plate([(-.205, .050), (-.210, .000), (-.222, -.070), (-.244, -.076), (-.250, -.066), (-.250, .048), (-.242, .054)], .034, (0, 0, 0), p, bevel=.006); f.box((.036, .130, .014), (0, -.010, -.256), 'grip', bevel=.005)


def seeker(f, kit=BLACK):
    """launcher for small guided munitions: four tubes, a seeker head and a screen"""
    r, b, p = kit['r'], kit['b'], kit['p']; Y = .066
    prism(f, oct_(.112, .104, .016), [(-.120, .86, .86), (-.106, .97, .97), (-.100, 1, 1), (.268, 1, 1), (.274, 1.04, 1.04), (.300, 1.04, 1.04), (.306, .98, .98)], r, .002, (0, Y, 0))
    for sx in (1, -1):
        for sy in (1, -1):
            x, y = sx * .0255, Y + sy * .0235
            f.lathe([(.0180, 0), (.0218, .001), (.0218, .012), (.0190, .014), (.0180, .012), (.0180, -.020), (0, -.020)], (x, y, .304), b, 'z', 20)
            f.lathe([(0, 0), (.0172, 0), (.0150, .010), (.0060, .018), (0, .019)], (x, y, .288), kit['a'], 'z', 18); f.cyl(.0062, .001, (x, y, .3075), 'glass', 'z', 12, bevel=0)
    for z in (-.060, .060, .180): prism(f, oct_(.118, .110, .017), [(z - .006, .985, .985), (z - .004, 1, 1), (z + .004, 1, 1), (z + .006, .985, .985)], r, .0008, (0, Y, 0))
    for s in (1, -1):
        for i in range(3): f.box((.0020, .040, .070), (s * .0562, Y, -.000 + i * .120 - .002), 'grip' if i == 1 else r, bevel=.0012)
        for i in range(5): f.box((.0030, .0040, .058), (s * .0566, Y - .016 + i * .008, .118), 'gun', bevel=0)
    rail(f, -.080, .262, Y + .0540, 'gun')
    # sensor on the left side, screen at the back
    f.plate([(.050, -.026), (.050, .030), (.062, .036), (.196, .036), (.208, .026), (.208, -.022), (.198, -.030), (.060, -.030)], .044, (-.080, Y + .008, 0), p, bevel=.005)
    f.lathe([(.0150, 0), (.0185, .001), (.0185, .016), (.0165, .018), (.0150, .012), (0, .012)], (-.080, Y + .020, .206), 'gun', 'z', 20); f.ball(.0148, (-.080, Y + .020, .212), 'glass_amber', 18, (1, 1, .55))
    for x, y in ((-.090, Y - .010), (-.070, Y - .010)): f.cyl(.0064, .010, (x, y, .208), 'gun', 'z', 12); f.cyl(.0050, .001, (x, y, .2135), 'glass_red' if x < -.08 else 'glass', 'z', 12, bevel=0)
    f.box((.074, .050, .012), (-.040, Y + .078, -.060), 'gun', rot=(-14, 0, 0), bevel=.003); f.box((.062, .038, .002), (-.040, Y + .0765, -.0668), 'screen', rot=(-14, 0, 0), bevel=0); f.box((.016, .036, .012), (-.040, Y + .050, -.052), 'gun', bevel=.002)
    # grips, shoulder rest
    f.plate([(-.030, .018), (-.034, -.012), (.060, -.016), (.066, .018)], .032, (0, 0, 0), r, bevel=.003); grip(f, p); trigger(f, .030, -.016, 'gun', .046)
    foregrip(f, .205, Y - .060, p); f.plate([(-.118, .110), (-.118, .008), (-.128, -.040), (-.160, -.050), (-.170, -.040), (-.166, .096), (-.152, .112)], .050, (0, 0, 0), p, bevel=.008); f.box((.054, .150, .014), (0, .030, -.172), 'grip', bevel=.005)
    f.box((.030, .010, .110), (0, Y + .066, .120), 'gun', bevel=.003)
    red_dot(f, .030, Y + .0635, 'gun', 'glass_amber')


# ---------------------------------------------------------------- compound bow, held in the left hand
def compound(f, kit=BLACK, cams=.375, back=-.165):
    r, b, a = kit['r'], kit['b'], kit['a']
    # riser: a milled frame, the grip in the middle, arrow shelf above it
    for s in (1, -1):
        out = curve([(s * .020, .058), (s * .070, .040), (s * .135, .044), (s * .200, .050), (s * .262, .028)], 4); inn = curve([(s * .262, -.006), (s * .205, .014), (s * .140, .010), (s * .080, .004), (s * .020, .012)], 4)
        n = len(out); back = inn[::-1]
        front = [(q[1], q[0]) for q in out] + [(q[1] - .0125, q[0]) for q in out[::-1]]; rear = [(q[1], q[0]) for q in back] + [(q[1] + .0110, q[0]) for q in back[::-1]]
        f.plate(front, .0185, (0, 0, 0), r, bevel=.0022); f.plate(rear, .0170, (0, 0, 0), r, bevel=.0022)
        for k, w in ((.04, .018), (.30, .010), (.50, .010), (.70, .010), (.97, .022)):  # ribs between the two
            i = min(n - 1, int(k * (n - 1))); a_, b_ = out[i], back[min(len(back) - 1, int(min(1, k + .06) * (len(back) - 1)))]
            m = ((a_[0] + b_[0]) / 2, (a_[1] + b_[1]) / 2); L = math.hypot(a_[0] - b_[0], a_[1] - b_[1])
            f.box((.0150, w, max(.01, L - .012)), (0, m[0], m[1]), r, rot=(math.degrees(math.atan2(-(a_[0] - b_[0]), a_[1] - b_[1])), 0, 0), bevel=.0018)
        # limb pocket and split limbs
        f.box((.050, .040, .030), (0, s * .262, .012), r, rot=(s * -38, 0, 0), bevel=.004); f.cyl(.0062, .056, (0, s * .258, .014), 'gunsteel', 'x', 12)
        tip = Vector((0, s * cams, -.085))
        for x in (.0165, -.0165):
            P = curve([(x, s * .245, .022), (x, s * .300, .018), (x, s * .345, -.022), (x, tip.y, tip.z)], 5)
            f.tube(P, [.0125 - .0035 * i / (len(P) - 1) for i in range(len(P))], kit.get('limb', b), 8, flat=(.95, .42))
        # cam
        f.lathe([(.0, -.004), (.0400, -.004), (.0425, -.0022), (.0385, 0), (.0425, .0022), (.0400, .004), (0, .004)], tip + Vector((0, 0, -.012)), a, 'x', 32)
        for k in range(3): q = k * 2.094 + .5; f.cyl(.0095, .0096, tip + Vector((0, S(q) * .023, C(q) * .023 - .012)), 'grip', 'x', 14, bevel=0)
        f.lathe([(0, -.0034), (.0265, -.0034), (.0290, -.0014), (.0262, 0), (.0290, .0014), (.0265, .0034), (0, .0034)], tip + Vector((.0088, s * .004, -.006)), a, 'x', 26)
        f.cyl(.0050, .048, tip, 'gunsteel', 'x', 12)
    # cables run beside the string, held aside by a rod
    for x, z0 in ((.0088, -.072), (.0060, -.110)): f.tube([(x, cams - .004, z0), (.0190, .06, z0 + .006), (.0190, -.06, z0 + .006), (x, -cams + .004, z0)], .0016, 'string#2b2b2d', 6)
    f.tube([(.0100, .075, .020), (.0200, .072, -.045), (.0215, .070, -.098)], .0036, 'gunsteel', 8); f.box((.014, .010, .012), (.0200, .070, -.090), 'poly', bevel=.002)
    # grip and arrow shelf
    f.plate(curve_([(.052, .046), (.056, .010), (.052, -.040), (.030, -.056), (.004, -.050), (-.004, -.010), (.002, .030), (.020, .046)]), .0240, (0, 0, 0), kit['p'], bevel=.0065)
    f.box((.026, .006, .030), (-.004, .055, .026), r, bevel=.002); f.tube(curve([(.012, .060, .010), (.004, .066, .004), (-.004, .064, .000)], 3), .0020, 'gunsteel', 6); f.box((.010, .004, .012), (.0, .0625, .012), 'rubber', bevel=.001)
    # sight with three pins
    f.box((.010, .012, .070), (.0145, .108, .070), 'gun', bevel=.002); f.box((.012, .040, .012), (.0145, .098, .104), 'gun', bevel=.002)
    f.lathe([(.0235, -.007), (.0265, -.006), (.0265, .006), (.0235, .007)], (-.010, .098, .108), 'gun', 'z', 26)
    for i, c in enumerate(('glass_red', 'glass_amber', 'screen')): f.tube([(.014, .106 - i * .008, .108), (-.010, .106 - i * .008, .108)], .0009, 'gunsteel', 5); f.ball(.0018, (-.010, .106 - i * .008, .107), c, 8)
    # stabiliser
    f.cyl(.0062, .165, (0, -.070, .135), b, 'z', 14); f.lathe([(0, 0), (.0115, 0), (.0135, .004), (.0135, .030), (.0115, .034), (0, .034)], (0, -.070, .212), 'rubber', 'z', 18); f.cyl(.0100, .014, (0, -.070, .055), r, 'z', 14)
    f.tube([(-.006, -.045, .002), (-.034, -.060, -.012), (-.034, -.004, -.016), (-.006, .030, .004)], 1, 'webbing#26272a' if 'webbing' in MATS else 'black_leather', 6, flat=(.010, .0012), up=(0, 0, 1))


def curve_(pts):
    """closed outline (z, y), eased"""
    P = [Vector((0, *q)) for q in pts]; n = len(P); out = []
    for i in range(n):
        a, b, c, d = P[i - 1], P[i], P[(i + 1) % n], P[(i + 2) % n]
        for k in range(4):
            t = k / 4; q = .5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3); out.append((q.y, q.z))
    return out


# ---------------------------------------------------------------- guns that were scanned with the people
def photo(name, color, normal, spec, tint=None, metal=.7):
    """a material from a scan's own pictures, optionally repainted"""
    m, nt, new = _base(name); N = _N(nt, new)

    def tex(path, data):
        t = new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
        if data: t.image.colorspace_settings.name = 'Non-Color'
        uv = new('ShaderNodeUVMap'); uv.uv_map = 'own'; nt.links.new(uv.outputs[0], t.inputs[0])
        return t.outputs[0]
    c = tex(color, False)
    if tint:
        bw = new('ShaderNodeRGBToBW'); nt.links.new(c, bw.inputs[0])
        k = N.math('MULTIPLY', bw.outputs[0], 9., clamp=True)
        t = [int(tint[1 + i:3 + i], 16) / 255 for i in (0, 2, 4)]; t = tuple(v / 12.92 if v < .04045 else ((v + .055) / 1.055) ** 2.4 for v in t)
        c = N.mix(tuple(v * .35 for v in t), tuple(min(1, v * 1.45) for v in t), k)
        w = N.math('MULTIPLY', N.step(N.math('ADD', N.edge(.003), N.math('MULTIPLY', N.math('SUBTRACT', N.noise(70, 6), .52), .3)), .04, .18), .5)
        c = N.mix(c, (.26, .26, .25), w)
    sp = new('ShaderNodeRGBToBW'); nt.links.new(tex(spec, True), sp.inputs[0])
    rgh = N.math('SUBTRACT', .74, N.math('MULTIPLY', N.math('POWER', sp.outputs[0], .5), .62), clamp=True)
    v = new('ShaderNodeValue'); v.outputs[0].default_value = metal if not tint else .15
    nm = new('ShaderNodeNormalMap'); nm.uv_map = 'own'; nt.links.new(tex(normal, True), nm.inputs['Color']); nt.links.new(nm.outputs[0], nt.nodes['BSDF'].inputs['Normal'])
    _value(nt, new, 'col', c); _value(nt, new, 'surf', _pair(nt, new, rgh, v.outputs[0]))
    return m


def scanned(f, avatar, kind, at, spin=(0, 0, 0), tint=None, metal=.7, keep=None):
    """a gun out of an avatar file, its long side along z"""
    d = glob.glob(f'{RB}/Assets/Avatars/*/{avatar}')[0]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=f'{d}/Export/{avatar}.fbx')
    new = [o for o in bpy.data.objects if o not in before]
    src = next(o for o in new if o.type == 'MESH')
    for o in new: o.animation_data_clear()
    me = src.data.copy(); me.transform(src.matrix_world)
    ids = [i for i, m in enumerate(me.materials) if m and kind in m.name.lower()]
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.material_index not in ids], context='FACES')
    co = np.array([v.co for v in bm.verts]); c = (co.min(0) + co.max(0)) / 2
    _, _, vt = np.linalg.svd(co - co.mean(0), full_matrices=False)
    z, y = Vector(vt[0]), Vector(vt[1]); x = y.cross(z)
    M = Matrix((x, y, z)).to_4x4() @ Matrix.Translation(-Vector(c))
    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(spin[2]), 4, 'Z') @ Matrix.Rotation(math.radians(spin[1]), 4, 'Y') @ Matrix.Rotation(math.radians(spin[0]), 4, 'X') @ M
    bm.transform(M)
    if keep: bmesh.ops.delete(bm, geom=[q for q in bm.faces if not keep(q.calc_center_median())], context='FACES')
    q = bpy.data.meshes.new(kind); bm.to_mesh(q); bm.free()
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    q.materials.clear()
    files = os.listdir(f'{d}/Textures'); g = lambda w: f'{d}/Textures/' + next(n for n in files if f'{kind}_{w}' in n)
    q.materials.append(photo(f'{avatar}_{kind}{tint or ""}', g('color'), g('normal'), g('specular'), tint, metal)); q.polygons.foreach_set('material_index', [0] * len(q.polygons))
    if len(q.uv_layers): q.uv_layers[0].name = 'own'
    for a in list(q.attributes):
        if a.name.startswith('.') or a.name in ('position', 'own', 'material_index', 'sharp_face', 'sharp_edge'): continue
    o = bpy.data.objects.new(kind, q); bpy.context.scene.collection.objects.link(o); o['sharp'] = 40
    f.parts.append(o)
    lo, hi = np.array([v.co for v in q.vertices]).min(0), np.array([v.co for v in q.vertices]).max(0)
    print('SCAN', kind, 'from', np.round(lo, 3), 'to', np.round(hi, 3))
    return o


# ---------------------------------------------------------------- finished models by others (all CC0, see CREDITS.md)
OGA = os.environ.get('OGA_MODELS', '/tmp/claude-0/s/790353872490/scratchpad/ogagun')
AX = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+y': (0, 1, 0), '-y': (0, -1, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}


def pictures(name, folder, color, normal=None, rough=None, metal=None, spec=None, packed=None, gain=1., sat=1., flip=False, dirt=0., tint=None):
    """a material from picture files laid over a model's own unwrapping"""
    m, nt, new = _base(name); N = _N(nt, new)

    def tex(path, data):
        t = new('ShaderNodeTexImage'); t.image = packed[path] if packed else bpy.data.images.load(f'{folder}/{path}', check_existing=True)
        if data: t.image.colorspace_settings.name = 'Non-Color'
        uv = new('ShaderNodeUVMap'); uv.uv_map = 'own'; nt.links.new(uv.outputs[0], t.inputs[0])
        return t.outputs[0]

    def grey(s):
        q = new('ShaderNodeRGBToBW'); nt.links.new(s, q.inputs[0]); return q.outputs[0]

    def const(v):
        q = new('ShaderNodeValue'); q.outputs[0].default_value = v; return q.outputs[0]
    c = tex(color, False)
    if gain != 1 or sat != 1:
        h = new('ShaderNodeHueSaturation'); h.inputs['Saturation'].default_value = sat; h.inputs['Value'].default_value = gain; nt.links.new(c, h.inputs['Color']); c = h.outputs[0]
    if tint: c = N.mix(c, tint, .5)
    r = grey(tex(rough, True)) if rough else N.math('SUBTRACT', .78, N.math('MULTIPLY', N.math('POWER', grey(tex(spec, True)), .5), .6), clamp=True) if spec else const(.55)
    q = grey(tex(metal, True)) if isinstance(metal, str) else const(metal or 0.)
    if normal:
        s = tex(normal, True)
        if flip:
            sp = new('ShaderNodeSeparateColor'); nt.links.new(s, sp.inputs[0]); co = new('ShaderNodeCombineColor')
            nt.links.new(sp.outputs[0], co.inputs[0]); nt.links.new(N.math('SUBTRACT', 1., sp.outputs[1]), co.inputs[1]); nt.links.new(sp.outputs[2], co.inputs[2]); s = co.outputs[0]
        nm = new('ShaderNodeNormalMap'); nm.uv_map = 'own'; nt.links.new(s, nm.inputs['Color']); nt.links.new(nm.outputs[0], nt.nodes['BSDF'].inputs['Normal'])
    _value(nt, new, 'col', c); _value(nt, new, 'surf', _pair(nt, new, r, q))
    return m


def found(f, path, aim, up='+z', length=1., grip=(0, 0, 0), dress=None, keep=None, drop=None, levels=1, turn=(0, 0, 0), sharp=40, faces=None, height=None, move=None):
    """a finished model: `aim` and `up` name the muzzle's and the top's direction in the file, `length` is its real length in metres
    and `grip` the place of the hand after that, measured from the middle of the model. dress(object, material, face centre) → material"""
    path = path if path.startswith('/') else f'{OGA}/{path}'
    before = set(bpy.data.objects); e = path.rsplit('.', 1)[1].lower()
    if e == 'blend':
        with bpy.data.libraries.load(path, link=False) as (a, b): b.objects = a.objects
        for o in b.objects:
            if o is not None: bpy.context.scene.collection.objects.link(o)
    elif e == 'fbx': bpy.ops.import_scene.fbx(filepath=path)
    elif e == 'obj': bpy.ops.wm.obj_import(filepath=path)
    else: bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    use = [o for o in new if o.type == 'MESH' and len(o.data.polygons) and not (keep and not keep(o)) and not (drop and drop(o))]
    for o in use:
        for m in list(o.modifiers):
            if m.type == 'SUBSURF': m.levels = m.render_levels = min(m.levels, levels)
            if m.type == 'BEVEL': o.modifiers.remove(m)  # the bake rounds the edges
        if move and move(o): o.matrix_world = Matrix.Translation(move(o)) @ o.matrix_world
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    z, y = Vector(AX[aim]), Vector(AX[up]); x = y.cross(z); R = Matrix((x, y, z)).to_4x4(); got = []
    for o in use:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(R @ o.matrix_world)
        if (R @ o.matrix_world).determinant() < 0: me.flip_normals()
        got.append((o.name, [m.name if m else '' for m in me.materials], me))
        if not dress:
            for i, m in enumerate(me.materials): me.materials[i] = forge.borrowed(m) if m else forge.material('gun')
    co = np.concatenate([np.array([v.co for v in me.vertices]) for _, _, me in got]); lo, hi = co.min(0), co.max(0); k = height / (hi[1] - lo[1]) if height else length / (hi[2] - lo[2])
    M = Matrix.Translation(-Vector(grip)) @ Euler_(turn) @ Matrix.Scale(k, 4) @ Matrix.Translation(-Vector((lo + hi) / 2)); out = []; tris = 0
    for name, names, me in got:
        me.transform(M); q = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(q); q['sharp'] = sharp
        u = me.uv_layers
        if u: u[0].name = 'own'
        for a in list(u)[1:]: u.remove(a)
        if dress:
            old = [p.material_index for p in me.polygons]; ids = {}; pick = []
            for p in me.polygons:
                m = dress(name, names[p.material_index] if names and p.material_index < len(names) else '', p.center); pick.append(ids.setdefault(m, len(ids)))
            me.materials.clear()
            for m in ids: me.materials.append(m if isinstance(m, bpy.types.Material) else forge.material(m))
            me.polygons.foreach_set('material_index', pick)
        if faces:
            bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[p for p in bm.faces if not faces(p.calc_center_median())], context='FACES'); bm.to_mesh(me); bm.free()
        tris += sum(len(p.vertices) - 2 for p in me.polygons); f.parts.append(q); out.append(q)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    print('FOUND', os.path.basename(path), tris, 'triangles, size', np.round((hi - lo) * k, 3))
    return out


def once(make):
    """one material for the whole model, made after its file has been read"""
    box = []

    def dress(*_):
        if not box: box.append(make())
        return box[0]
    return dress


def Euler_(r):
    return Matrix.Rotation(math.radians(r[2]), 4, 'Z') @ Matrix.Rotation(math.radians(r[1]), 4, 'Y') @ Matrix.Rotation(math.radians(r[0]), 4, 'X')
