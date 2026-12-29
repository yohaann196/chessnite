"""Every look in the game: whose scans it is made of, what is worn on top, and how it is painted.

take:  pieces of scans, see Person.take
gear:  what is modelled on top, see gear.py
paint: colours, camouflage, patches and dirt, see paint.py
"""
import numpy as np
from mathutils import Matrix, Vector
from paint import patch, rgb, step, tape, wreath

LOOKS = {}


def look(name, *take, **more):
    def add(fn):
        LOOKS[name] = dict(take=take, paint=fn, **more)
        return fn
    return add


def scan(avatar, kinds=None, **k):
    return {'from': avatar, 'kinds': kinds, **k}


def upper(y):
    """arms and trunk above a waistline"""
    return lambda f, k: np.isin(f.reg, ['upperarm', 'forearm', 'hand', 'neck', 'head']) | (np.isin(f.reg, ['torso', 'pelvis']) & (f.c[:, 1] > y))


def lower(y):
    return lambda f, k: np.isin(f.reg, ['thigh', 'calf', 'foot']) | (np.isin(f.reg, ['torso', 'pelvis']) & (f.c[:, 1] < y))


def hood(woman=False, k=1.06, dy=0., dz=0.):
    """the hood of a scanned sweater, made to fit over another head"""
    a = Vector((0, 1.587, .008))
    b = Vector((0, 1.522, -.056)) if woman else a
    M = Matrix.Translation(b + Vector((0, dy, dz))) @ Matrix.Scale(k, 4) @ Matrix.Translation(-a)
    return scan('Male_Adult_18', ['body'], name='hood', move=M, size={'body': 420}, keep=lambda f, kind: np.isin(f.reg, ['head', 'neck']) | ((f.reg == 'torso') & (f.c[:, 1] > 1.485) & (np.hypot(f.c[:, 0], f.c[:, 2] + .02) < .125)))


CLOTH = ('torso', 'pelvis', 'upperarm', 'forearm', 'thigh', 'calf', 'neck')
LEGS = ('pelvis', 'thigh', 'calf')
TOP = ('torso', 'upperarm', 'forearm', 'neck')
BLACK = 'webbing#1f2022'


def fatigues(c, cloth, gear=None, gloves='#2b2a25', boots='#4a3b2a', piece=('body', 'equipment')):
    """a uniform that was printed in three colours"""
    c.cloth(c.on(*CLOTH, piece=piece), cloth, blur=1, tones=3, folds=1.15)
    if gear:
        c.cloth(c.on(piece='equipment'), gear, blur=1, tones=3, folds=1.1)
    c.cloth(c.on('hand', piece='body'), gloves, folds=1.2, rough=.75)
    c.cloth(c.on('foot', piece='body'), boots, folds=1.1, rough=.75)


def badges(c, name=None, back='#3e4031', fore='#b9b293', arm=True, chest=None, kind='north'):
    """name tape on the chest, the unit's patch on the sleeve"""
    t = c.marks.get('tape')
    if t and name:
        c.decal(tape(name, back, fore), t[0], t[1], .105, .024, reach=.03)
    elif chest and name:
        c.decal(tape(name, back, fore), chest, (0, .05, 1), .105, .024, reach=.08)
    if arm and 'sleeve' in c.marks:  # where the scan has a panel for it
        p, n, up = c.marks['sleeve']
        c.decal(patch(kind, back, fore), p, n, .056, .064, up=up, reach=.03)
    elif arm:
        a, b = c.joints['L UpperArm'], c.joints['L Forearm']
        p = a + (b - a) * .42
        out = np.array((.62, .55, .25)); out /= np.linalg.norm(out)
        c.decal(patch(kind, back, fore), p + out * .06, out, .058, .067, up=-(b - a), reach=.05)


# ================================================================ HOOD, recon, bow
def hood_gear(cloth, face, leather, pads, fletch=('feather#4c5a37', 'feather#8a8367'), ghillie=False, nvg=None):
    def make(g):
        web = 'webbing' + cloth[cloth.index('#'):]
        g.gaiter(mat=face, top=g.J['LEye'].y - .046, on=('=head',), low=.0, folds=.002)
        g.belt('webbing#332f24')
        t = g.J['Spine2'].y - .020
        g.carrier(cloth, w=.31, h=.150, top=t, back=False, side=False, strap=False, t=.010, bare=True)
        for i, x in enumerate((-.114, -.038, .038, .114)):
            g.wear('pouch'); g.spot(1, x, t - .080).mag_pouch(.070, .125, .034, 1, cloth, flap=i in (0, 3), seed=i + 1); g.off()
        bk = g.plate_face(-1, .26, g.J['Neck'].y - .05, .3)
        g.wear('strap', near=('Bip01 Spine1', 'Bip01 Spine2', 'Bip01 L Clavicle', 'Bip01 R Clavicle'))
        for s in (1, -1):
            g.over(s * .126, g.fr(s * .100, t - .010, .008)[0], bk(-s * .02, g.J['Spine2'].y - .02, .004)[0], .036, .006, web, on=('torso', 'upperarm'))
        g.wear('vest', near=('Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2'))
        g.band([t - .130, t - .100], np.linspace(50, 310, 21), .004, .004, web, soft=3)
        g.quiver(-1, mat=leather, fletch=fletch)
        g.sling(-1, leather, w=.030, on=('torso', 'pelvis'))
        for s in (1, -1): g.kneepad(s, pads, 'webbing#332f24', cloth)
        for a in (112, -118): g.side_spot(g.belt_y - .02, a, -.004, tag='pouch').utility(.10, .12, .045, cloth, zipper=a < 0); g.off()
        if nvg: g.nvg(nvg, up=True, tubes=2)
        if ghillie:
            g.strips(lambda p, n: (p[1] > 1.18) * (.10 + .90 * (n[2] < .2 or p[1] > 1.40)), 420, (.013, .085), regions=('torso', 'upperarm', '=body'))
            g.strips(lambda p, n: 1. * (n[2] < .50) * (p[1] > 1.56), 170, (.011, .070), regions=('head', 'neck', '=body'), seed=3)
    return make


def hood_paint(top, legs, boots, gloves, dim=.72):
    def paint(c):
        b = c.on(piece='body') & ~c.on('hand', 'foot', piece='body')
        shirt = b & (c.src.min(-1) > .17) & c.on(*TOP, 'head', 'pelvis', 'thigh', piece='body')
        c.cloth(shirt, top, folds=1.1)
        c.cloth(b & ~shirt, legs, folds=1.1, seed=2).grade(b & ~shirt, dim)
        c.cloth(c.on('foot', piece='body'), boots, folds=1.0, rough=.7)
        c.cloth(c.on('hand', piece='body'), gloves, folds=1.3, rough=.72)
        badges(c, 'THORNE')
        c.mud(.45, .55)
    return paint


look('hood', scan('Male_Adult_18'), gear=hood_gear('cordura#5b5239', 'scarf#373b2c', 'leather#3a2a1c', 'olive_polymer'))(hood_paint('forest', 'ranger', '#3a3026', '#2a2a24'))
look('hood_2', scan('Male_Adult_18'), gear=hood_gear('cordura#26282b', 'scarf#17181a', 'black_leather', 'polymer', ('feather#2a2c2e', 'feather#6a1f1a'), nvg='lens_green'))(hood_paint('night', 'black', '#1c1b1a', '#19191a', 1.))
look('hood_3', scan('Male_Adult_18'), gear=hood_gear('cordura#7a6a48', 'scarf#6a5d42', 'leather#4a3520', 'tan_polymer', ('feather#7a4a28', 'feather#c0b08a'), ghillie=True), gear_size=(1100, 640))(hood_paint('arid', 'coyote', '#4a3a28', '#4a3d2a', .85))


# ================================================================ MULAN, assault, rifle
def mulan_gear(g):
    g.headset('olive_polymer')


def mulan2_gear(g):
    g.gaiter(mat='scarf#4b5153', top=g.J['LEye'].y - .115, on=('=head',), low=.004, folds=.005)


def mulan3_gear(g):
    g.gaiter(mat='scarf#17181a', top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.002, under=64)
    g.nvg('lens_green', tubes=2)


def lashes(f, k):
    """no loose strips of hair: their edges are ragged, and they throw hard shadows"""
    return (k != 'opacity') | ((f.c[:, 2] > .036) & (np.abs(f.c[:, 1] - 1.611) < .012))


def mulan_hair(c):
    """combed at the back, where the scan is stretched; the collar of the T-shirt that she was scanned in is gone"""
    neck = c.on(piece='head', y=(1.36, 1.54), z=(-.30, -.03))
    c.paint(c.grow(neck & (c.lum > .17), 2) & neck, '#2a2420', rough=.8)
    x, y, z = np.moveaxis(c.m.pos, -1, 0)
    hair = c.on(piece='head') & (c.lum < .17) & ~((z > .02) & (y < 1.65) & (np.abs(x) < .064))
    c.strands(hair * (.35 + .65 * step(.03, -.05, z)), (0, 0, -.06), lean=lambda y: 1.1 * step(1.50, 1.36, y))


look('mulan', scan('Military_Female_02', ['body', 'equipment']), scan('Female_Adult_03', ['head', 'opacity'], keep=lashes), gear=mulan_gear, gear_size=(384, 256))(
    lambda c: (mulan_hair(c), fatigues(c, 'mtp', '#6a6146'), badges(c, 'LIN', chest=(-.075, 1.345, .13)), c.mud(.4, .5)))
look('mulan_2', scan('Military_Female_02', ['body', 'equipment', 'helmet']), scan('Female_Adult_03', ['head']), gear=mulan2_gear, gear_size=(384, 256))(
    lambda c: (mulan_hair(c), fatigues(c, 'urban', '#3c4144', '#232527', '#26272a'), c.cloth(c.on(piece='helmet') & (c.lum > .2), 'urban', blur=1, tones=3), badges(c, 'LIN', '#2f3335', '#a9adad', chest=(-.075, 1.345, .13)), c.mud(.4, .4)))
look('mulan_3', scan('Military_Female_02', ['body', 'equipment']), scan('Female_Adult_03', ['head', 'opacity'], keep=lashes), gear=mulan3_gear, gear_size=(512, 384))(
    lambda c: (mulan_hair(c), fatigues(c, 'night', '#1d1f22', '#151617', '#17181a'), badges(c, 'LIN', '#1f2123', '#7d8488', chest=(-.075, 1.345, .13)), c.mud(.35, .35)))


# ================================================================ RED, breacher, shotgun
def red_gear(k, scarf, shells='#6f1f18', pads='polymer', goggles=None, pack=False):
    def make(g):
        g.carrier(k)
        g.scarf(scarf, fat=.034, bib=.12)
        v = g.vest
        for x in (-.062, .062):
            g.wear('pouch'); g.spot(1, x, v['top'] - .232).shell_row(5, shells, mat=k); g.off()
        g.wear('pouch'); g.spot(1, 0, v['top'] - .158).shell_row(7, shells, mat=k); g.off()
        g.wear('tape'); g.spot(-1, 0, v['top'] - .06).mark('tape'); g.off()
        g.belt('webbing#232323')
        g.holster(-1, drop=.10); g.thigh_strap(-1, .26, mat='webbing#232323')
        for a in (62, 100): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.105, .13, .05, k); g.off()
        for s in (1, -1): g.kneepad(s, pads, 'webbing#232323', k)
        if goggles: g.goggles(True, goggles)
    return make


def red_paint(coat, legs, cap, gloves='#232220', boots='#26211c', name=('#2a2a2a', '#a8a49a')):
    def paint(c):
        b = c.on(piece='body')
        skin = c.hue('#c08a70', .09) & c.on('hand', piece='body')
        trousers = c.tex('body', (0, 0, .315, .47), (.69, 0, 1, .47))
        shoes = c.tex('body', (.22, .80, .42, 1), (.60, .80, .78, 1))
        c.cloth(b & ~trousers & ~shoes & ~skin, coat, folds=1.2, blur=1, tones=3)
        c.cloth(trousers, legs, folds=1.2, blur=1, tones=2)
        c.cloth(shoes, boots, folds=1.2, rough=.7)
        c.cloth(skin, gloves, folds=1.3, rough=.7)
        c.cloth(c.on(piece='hood'), cap, folds=1.1)
        badges(c, 'HALE', *name)
        c.mud(.4, .5)
    return paint


def no_bun(f, k):  # her tied hair is under the hood
    return (k != 'opacity') & ~((k == 'head') & (f.c[:, 2] < -.158) & (f.c[:, 1] > 1.48))


RED = (scan('Medical_Female_03', keep=no_bun), hood(True, .985, dz=-.002))
look('red', *RED, gear=red_gear('cordura#27272a', 'scarf#43120f'))(red_paint('#2a2a2b', '#242425', '#3d100e'))
look('red_2', *RED, gear=red_gear('cordura#4d4a35', 'scarf#43120f', '#2f4a2a', 'olive_polymer'))(red_paint('forest', 'ranger', '#3d100e', '#33302a', '#3a2f24', ('#3e4031', '#b9b293')))
look('red_3', *RED, gear=red_gear('cordura#8b8c88', 'scarf#4a1310', '#2b2d30', 'white', 'lens_amber'))(red_paint('snow', 'snow', '#4a1310', '#3a3b3c', '#4a4642', ('#8d8f8b', '#2c2d2c')))


# ================================================================ NEMO, heavy, anti-materiel rifle
def nemo_gear(k, web, down=False, straps=False, metal='paintmetal#4c5048', glass='lens_blue'):
    def make(g):
        g.dive_mask(not down, glass)
        g.rebreather(k, straps=straps, metal=metal)
        g.belt(web)
        for a in (58, -58, 95, -95): g.side_spot(g.belt_y - .005, a, .010, tag='pouch').pillow((.075, .085, .034), (0, 0, .017), 'rubber', soft=.3); g.off()
    return make


def nemo_paint(suit, hands='#17191a', tank=None, cap='#1b1d1e'):
    def paint(c):
        c.cloth(c.tex('head', (.2, .8, 1, 1), (.28, .7, 1, .8)), cap, folds=.9, blur=3)
        cyl = c.tex('body', (.27, .12, .38, .46), (.61, .12, .73, .46))
        b = c.on(piece='body') & ~c.on('hand', 'foot', piece='body')
        c.cloth(b & ~cyl, suit, folds=1.15, blur=1, tones=4, rough=.7)
        c.cloth(cyl, tank or suit, folds=1.0, tones=3, rough=.5)
        c.cloth(c.on('hand', 'foot', piece='body'), hands, folds=1.2, rough=.7)
        badges(c, 'RAO', '#22282b', '#9aa3a4')
    return paint


def no_peak(f, k):  # the cap without its peak, or it pokes through the mask; the peak has two corners of the picture to itself
    return ~((k == 'head') & (f.c[:, 2] > .07) & (f.uv[:, 1] > .71) & ((f.uv[:, 0] < .31) | (f.uv[:, 0] > .67)))


NEMO = (scan('Fire_Male_07', ['body', 'mask']), scan('Male_Adult_17', ['head'], keep=no_peak))
look('nemo', *NEMO, gear=nemo_gear('cordura#23282b', 'webbing#1a1d1f'))(nemo_paint('#20272c', tank='#565a50'))
look('nemo_2', *NEMO, gear=nemo_gear('cordura#33302b', 'webbing#2a2622', True, metal='paintmetal#7d7a70', glass='lens_amber'))(nemo_paint('#6e3b22', '#26231f', '#8a8578'))
look('nemo_3', scan('Fire_Male_07', ['body']), scan('Male_Adult_17', ['head'], keep=no_peak), gear=nemo_gear('cordura#17181a', 'webbing#141516'))(nemo_paint('#141618', '#0f1011', '#1f2123'))


# ================================================================ DRAC, infiltrator, silenced SMG
def drac_gear(glow, cape, scarf, length=.80, ragged=.05, gaiter=None):
    def make(g):
        g.nvg(glow)
        if cape: g.cape(cape, length=length, ragged=ragged)
        g.scarf(scarf, fat=.030)
        if gaiter: g.shoulder_pad(1, 'polymer', 'cordura#1c1c1e', rivets=False)
    return make


def drac_paint(cap, cloth=None, gear=None):
    def paint(c):
        c.erase(c.on('torso', piece='body') & (c.src[..., 0] - c.src[..., 2] > .12), 3)
        c.cloth(c.on(piece='hood'), cap)
        if cloth:
            vest = c.on('torso', 'pelvis', piece='body') & c.tex('body', (.30, 0, .70, 1))
            c.cloth(c.on(*CLOTH, piece='body') & ~vest, cloth, folds=1.15, blur=1)
            if gear:
                c.cloth(vest, gear, folds=1.1)
                c.cloth(c.on(piece='equipment'), gear, folds=1.05, keep=.2)
        badges(c, 'IONESCU', '#1b1b1c', '#7a7672')
        c.mud(.4, .35)
    return paint


DRAC = (scan('Police_Male_02', ['body', 'head', 'equipment']), hood(k=1.09, dz=-.004))
look('drac', *DRAC, gear=drac_gear('lens_red', 'smock#121113', 'scarf#191819'))(drac_paint('#1c1b1d'))
look('drac_2', *DRAC, gear=drac_gear('lens_green', 'smock#4a4334', 'scarf#3a3529', .92, .16))(drac_paint('#4a4334', 'ranger', '#3a382c'))
look('drac_3', *DRAC, gear=drac_gear('lens_red', None, 'scarf#3f100f', gaiter=True))(drac_paint('#3a100f', '#33191a', '#1f1d1d'))


# ================================================================ FROST, sniper, bolt action
def frost_gear(scarf, goggles=('lens_amber', 'white', 'webbing#d8d8d4'), ghillie=None, face=None):
    def make(g):
        if goggles: g.goggles(True, *goggles)
        g.scarf(scarf, fat=.030)
        if face: g.gaiter(mat=face, top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.002)
        if ghillie:
            g.strips(lambda p, n: (p[1] > 1.12) * (.12 + .88 * (n[2] < .2 or p[1] > 1.34)), 430, (.013, .085), ghillie, regions=('torso', 'upperarm', '=body'))
            g.strips(lambda p, n: 1. * (n[2] < .55) * (p[1] > 1.50), 190, (.011, .070), ghillie, regions=('head', 'neck', '=hood.body'), seed=3)
    return make


def frost_paint(cloth, gear, gloves, boots, tag):
    def paint(c):
        fatigues(c, cloth, gear, gloves, boots, piece='body')
        c.cloth(c.on(piece='hood'), cloth)
        badges(c, 'VINTER', *tag, chest=(-.075, 1.345, .13))
        c.mud(.3, .3)
    return paint


FROST = (scan('Military_Female_01', ['body', 'head', 'equipment']), hood(True, .99))
look('frost', *FROST, gear=frost_gear('scarf#b9bab6'), gear_size=(640, 512))(frost_paint('snow', '#6f736c', '#3f4345', '#77736c', ('#8d8f8b', '#2c2d2c')))
look('frost_2', *FROST, gear=frost_gear('scarf#434a30', None, ('burlap#7f8a52', 'burlap#5f6c3e', 'burlap#a09866', 'burlap#4c5236')), gear_size=(1000, 640))(frost_paint('fleck', '#4d5038', '#33342a', '#42382a', ('#3e4031', '#b9b293')))
look('frost_3', *FROST, gear=frost_gear('scarf#262b31', ('lens_blue', 'polymer', 'webbing#26272a'), face='scarf#1d2126'), gear_size=(720, 512))(frost_paint('slate', '#2c3135', '#1c1e20', '#232527', ('#2b3034', '#98a1a5')))


# ================================================================ HENRY, grenadier, six-shot launcher
def henry_gear(lea, steel, pads, goggles=('lens', 'brass#6b5326'), down=False, apron=False, second=False, tips=('brass#8a6b34', 'brass#8a6b34', 'red#5e1a14')):
    def make(g):
        g.bandolier40(1, lea, 8, tips)
        if second: g.bandolier40(-1, lea, 7, tips)
        g.shoulder_pad(1, steel, lea)
        if goggles: g.goggles(not down, *goggles, lea)
        if apron: g.gaiter(mat='scarf#2f2a24', top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.003)
        for s in (1, -1): g.kneepad(s, pads, lea, lea)
    return make


def henry_paint(cloth, boots, name, sleeves=True):
    def paint(c):
        blue = c.hue('#1a4a86', .14)
        b = c.on(piece='body') & (blue | c.on(*CLOTH, piece='body')) & ~c.hue('#8a5a3a', .10)
        c.cloth(b, cloth, folds=1.2)
        c.cloth(c.on('foot', piece='body') & ~blue, boots, folds=1.1, rough=.7)
        c.grade(c.on(piece='tools'), .62, .8)
        badges(c, 'CARTER', *name)
        c.dust(c.on(*CLOTH, piece='body'), '#5b554b', .3)
        c.mud(.5, .5)
    return paint


HENRY = scan('Construction_Male_03', ['body', 'head', 'tools'])
look('henry', HENRY, gear=henry_gear('leather#3a2417', 'paintmetal#3b3d3c', 'paintmetal#3b3d3c'))(henry_paint('#34332f', '#33271d', ('#2b2a27', '#a8a49a')))
look('henry_2', HENRY, gear=henry_gear('leather#2a211a', 'steel#8c8d8c', 'steel#8c8d8c', ('lens', 'iron'), True, True))(henry_paint('#5a4630', '#2b221a', ('#40331f', '#c0ae84')))
look('henry_3', HENRY, gear=henry_gear('cordura#4a4a35', 'olive_polymer', 'olive_polymer', ('lens_amber', 'polymer'), second=True, tips=('tin', 'brass')))(henry_paint('ranger', '#3a3026', ('#3e4031', '#b9b293')))


# ================================================================ BUNYAN, engineer, light machine gun
def bunyan_gear(k, belt='leather#4a3020', pads=None):
    def make(g):
        g.carrier(k)
        v = g.vest
        for i, x in enumerate((-.082, 0, .082)):
            g.wear('pouch'); g.spot(1, x, v['top'] - .225).mag_pouch(.078, .14, .040, 1, k, flap=True, seed=i + 1); g.off()
        g.wear('pouch'); g.spot(1, -.055, v['top'] - .100).utility(.12, .075, .026, k, webbing=False); g.off()
        g.spot(1, -.055, v['top'] - .045).mark('tape'); g.off()
        g.wear('radio'); g.spot(1, .100, v['top'] - .085).radio(mat=k); g.off()
        g.belt(belt, buckle='brass')
        g.holster(-1, 0, belt)
        g.backpack(.27, .36, .13, k)
        if pads:
            for s in (1, -1): g.kneepad(s, pads, 'webbing#26241f', k)
    return make


def bunyan_paint(shirt=None, legs=None, swap=False, name=('#4a4029', '#c4b78e'), beanie=None):
    def paint(c):
        c.cloth(c.on('hand', piece='body'), '#5c4630', folds=1.3, rough=.8)
        top = c.tex('body', (.31, 0, .69, .82), (0, .40, .31, .86), (.69, .40, 1, .86)) & ~c.on('hand', 'calf', 'foot', piece='body')
        if swap: c.a[top, :3] = c.a[top][:, [2, 1, 0]] * (.72, .86, .62)
        if shirt: c.cloth(top, shirt, folds=1.0, tones=3, blur=1)
        else: c.grade(top, .72, .85)
        legs_ = c.tex('body', (0, 0, .31, .41), (.69, 0, 1, .41))
        if legs: c.cloth(legs_, legs, folds=1.15, blur=1)
        else: c.grade(legs_, .55, .8)
        badges(c, 'LINDAHL', *name)
        c.mud(.5, .5)
    return paint


BUNYAN = scan('Delivery_Male_01')
look('bunyan', BUNYAN, gear=bunyan_gear('cordura#5f5137'))(bunyan_paint())
look('bunyan_2', BUNYAN, gear=bunyan_gear('cordura#2a2b2d', 'black_leather', 'polymer'))(bunyan_paint(None, '#26272a', True, ('#26272a', '#9aa0a3')))
look('bunyan_3', BUNYAN, gear=bunyan_gear('cordura#4d4f38', 'webbing#3a3a2b', 'olive_polymer'))(bunyan_paint('mtp', '#4c4a38', False, ('#3e4031', '#b9b293')))


# ================================================================ ICARUS, drones
def icarus_gear(k, scarf, headset='polymer#50524f', web='webbing#2f2d28'):
    def make(g):
        g.headset(headset)
        g.drone_pack(k)
        g.belt(web)
        g.holster(-1, .10); g.thigh_strap(-1, .26, mat=web)
        g.scarf(scarf, fat=.024)
    return make


def tied(f, k):
    """without the loose strips around the bun and the earrings of the scan"""
    x, y, z = np.abs(f.c[:, 0]), f.c[:, 1], f.c[:, 2]
    return ((k != 'opacity') | (z > .03)) & ~((k == 'body') & (x > .062) & (x < .070) & (y > 1.52) & (y < 1.58))


def icarus_hair(c):
    """tied back tightly: from the hairline to the bun, and wound around it"""
    line = np.array(((0, 1.706, .033), (.034, 1.709, .015), (.054, 1.698, -.007), (.071, 1.676, -.032), (.077, 1.654, -.044), (.074, 1.630, -.056),
                     (.069, 1.605, -.066), (.060, 1.584, -.077), (.041, 1.564, -.095), (.023, 1.549, -.098), (0, 1.536, -.101)), np.float32)
    s = c.on(piece='head', y=(1.50, 2)); p = c.m.pos[s].copy(); p[:, 0] = np.abs(p[:, 0]); y, way = p[:, 1], np.full(len(p), 9., np.float32)
    for a, b in zip(line, line[1:]):
        t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]; way = np.minimum(way, np.linalg.norm(p - a - (b - a) * t, axis=1))
    behind = (p[:, 2] < np.interp(y, line[::-1, 1], line[::-1, 2])) | (y > 1.709)
    hair = np.zeros(s.shape, np.float32); hair[s] = behind * step(.002, .030, way)
    bun = c.tex('head', (.66, .62, 1, 1)) & c.on(piece='head', y=(1.6, 2)); hair[bun] = 1
    c.comb(hair)
    c.strands(hair * ~bun, (0, 1.70, -.165), (0, .5, -.86), k=.42, gain=.74, rough=.62)
    c.strands(bun, (0, 1.705, -.165), (1, 0, 0), width=.0052, deep=.0007, k=.5, gain=.70, rough=.62, seed=9)


def icarus_paint(jacket, legs, boots='#3b2d20', gloves='#2b2823', shirt='#3a3c34'):
    def paint(c):
        c.cloth(c.on(*CLOTH, piece='legs'), legs, blur=1, tones=3, folds=1.15)
        c.cloth(c.on('foot', piece='legs'), boots, folds=1.1, rough=.7)
        hands = c.tex('body', (0, 0, .21, .24), (.79, 0, 1, .24))
        chest = c.grow(c.tex('body', (.44, .45, .56, .53)) & c.hue('#d09a80', .14, .36), 1) & c.on(piece='body')
        c.cloth(hands, gloves, folds=1.3, rough=.7)
        c.cloth(chest | c.on(piece='head', y=(1.3, 1.462)), shirt, folds=.8)
        coat = c.on(piece='body') & ~hands & ~chest & ~(c.tex('body', (.41, .30, .59, .53)) & (c.lum < .03))
        if jacket: c.cloth(coat, jacket, folds=1.15, rough=.5)
        else: c.grade(coat, .8, .9)
        icarus_hair(c)
        badges(c, 'KALLAS')
        c.mud(.4, .5)
    return paint


ICARUS = (scan('Military_Female_01', ['body'], name='legs', keep=lower(1.03), size={'body': 700}), scan('Female_Adult_04', keep=lambda f, k: ((k != 'body') | upper(.985)(f, k)) & tied(f, k), size={'body': 860}))
look('icarus', *ICARUS, gear=icarus_gear('cordura#4b4a40', 'scarf#8b7f66'))(icarus_paint(None, '#5a5240'))
look('icarus_2', *ICARUS, gear=icarus_gear('cordura#222426', 'scarf#3a4046', 'polymer', BLACK))(icarus_paint('#1c1c1e', '#2a2c2f', '#1c1b1b', '#17181a', '#26282a'))
look('icarus_3', *ICARUS, gear=icarus_gear('cordura#7a6a48', 'scarf#5d6350', 'tan_polymer', 'webbing#6a5c40'))(icarus_paint('#6b5a3c', 'arid', '#5a4630', '#4a3d2a', '#4a4536'))


# ================================================================ Meridian Group: the other side
SLATE, STEEL = 'wolf', 'cordura#2b2e31'


def meridian(c):
    badges(c, back='#212427', fore='#9aa1a4', kind='meridian')


def rifleman_gear(g):
    g.gaiter(mat='scarf#26292c', top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.002)


look('rifleman', scan('Military_Male_04', ['body', 'head', 'helmet', 'equipment']), gear=rifleman_gear, gear_size=(320, 160))(
    lambda c: (fatigues(c, 'wolf', '#2e3134', '#1f2123', '#26272a'), c.cloth(c.on(piece='helmet') & c.hue('#8a8f86', .06, .28), '#3a3e41', blur=1, tones=3), meridian(c), c.mud(.45, .5)))


def cap(c):
    """the printed field cap on a scanned head"""
    p = c.src; grey = np.ptp(p, axis=-1) < .085
    return c.on('head', piece='head', y=(1.690, 2.)) & (grey | c.on('head', piece='head', y=(1.735, 2.)))


def scout_gear(g):
    g.gaiter(mat='scarf#26292c', top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.003)
    g.belt(BLACK)
    t = g.J['Spine2'].y + .02
    g.carrier(STEEL, w=.31, h=.150, top=t, back=False, side=False, strap=False, t=.010, bare=True)
    for i, x in enumerate((-.114, -.038, .038, .114)):
        g.wear('pouch'); g.spot(1, x, t - .080).mag_pouch(.070, .125, .034, 1, STEEL, flap=False, seed=i + 1); g.off()
    bk = g.plate_face(-1, .26, g.J['Neck'].y - .05, .3)
    g.wear('strap', near=('Bip01 Spine1', 'Bip01 Spine2', 'Bip01 L Clavicle', 'Bip01 R Clavicle'))
    for s in (1, -1): g.over(s * .095, g.fr(s * .095, t - .010, .008)[0], bk(-s * .055, t - .108, .005)[0], .036, .006, 'webbing#2b2e31')
    g.wear('vest', near=('Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2')); g.band([t - .130, t - .100], np.linspace(50, 310, 21), .004, .004, 'webbing#2b2e31', soft=3)
    g.holster(-1, .10); g.thigh_strap(-1, .26, mat=BLACK)
    g.headset('polymer', band=False)


look('scout', scan('Military_Male_05'), gear=scout_gear, gear_size=(800, 480))(
    lambda c: (c.cloth(cap(c), '#33373a', blur=1, tones=3), fatigues(c, 'wolf', None, '#1f2123', '#26272a', 'body'), meridian(c), c.mud(.45, .5)))


def bomber_gear(g):
    g.bandolier40(1, 'webbing#2b2e31', 8, ('tin#6c6f70', 'tin#6c6f70', 'red#5e1a14'))
    g.belt(BLACK)
    for a in (55, 95, -95): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.105, .13, .055, STEEL); g.off()
    g.backpack(.27, .38, .14, STEEL)


look('bomber', scan('Military_Male_02', ['body']), scan('Fire_Male_07', ['mask']), scan('Military_Male_01', ['head', 'helmet']), gear=bomber_gear)(
    lambda c: (fatigues(c, 'wolf', None, '#1f2123', '#26272a', 'body'), c.cloth(c.on(piece='helmet') & c.hue('#8a8f86', .06, .28), '#3a3e41', blur=1, tones=3), c.grade(c.on(piece='mask'), .7, .4), meridian(c), c.mud(.45, .5)))


def bare(f, k):
    """a head without the goggles that were pushed up on its helmet"""
    low = np.full(f.part.max() + 1, 9.); np.minimum.at(low, f.part, f.c[:, 1])
    return low[f.part] < 1.73


def marksman_gear(g):
    m = ('burlap#74786a', 'burlap#5a5e52', 'burlap#8d8f80', 'burlap#454940')
    g.gaiter(mat='scarf#34372f', top=g.J['LEye'].y - .042, on=('=head',), low=.0, folds=.003)
    g.boonie('cordura#41443b')
    g.strips(lambda p, n: (p[1] > 1.08) * (.18 + .82 * (n[2] < .25 or p[1] > 1.36)), 520, (.013, .09), m, regions=('torso', 'upperarm', '=body'))
    g.belt(BLACK)


look('marksman', scan('Military_Male_06', ['body']), scan('Military_Male_01', ['head'], keep=bare), gear=marksman_gear, gear_size=(1100, 640))(lambda c: (fatigues(c, 'urban', None, '#26282a', '#26272a', 'body'), c.mud(.6, .6)))


def heavy_gear(g):
    for s in (1, -1): g.shoulder_pad(s, 'paintmetal#33373a', 'cordura#232527', rivets=False)


def heavy_paint(c):
    c.erase(c.on(piece='body') & (c.lum > .55), 2, 10); c.erase(c.on(piece='head', z=(-1, .02)) & (c.lum > .26), 2)
    c.cloth(c.on(*CLOTH, piece='body') & c.tex('body', (0, 0, .30, .82), (.70, 0, 1, .82)), '#34383b', folds=.75, blur=1)
    c.mud(.45, .4)


look('heavy', scan('Police_Female_01', ['body', 'head', 'helmet', 'equipment', 'opacity']), gear=heavy_gear, gear_size=(512, 384))(heavy_paint)


def officer_gear(g):
    g.belt('black_leather', buckle='brass')


def officer_paint(c):
    c.erase(c.on('torso', piece='body') & (c.lum > .30), 3, 14)
    c.cloth(c.on(*CLOTH, piece='body') & ~c.hue('#c08a70', .08, .2), '#3f4448', folds=1.4)
    c.cloth(c.tex('head', (.54, .62, 1, 1)) & c.hue('#8a1f26', .16), '#1d1f22', folds=1.0)  # the beret, not the ears
    c.mud(.3, .3)


def no_pass(f, k):
    """without what hung on the chest: a pass on a red ribbon"""
    x, y, z = np.abs(f.c[:, 0]), f.c[:, 1], f.c[:, 2]; ribbon = (f.uv[:, 0] > .70) & (f.uv[:, 1] < .30)
    return ~((k == 'equipment') & (((z > .10) & (y > 1.15) & (x < .13)) | ribbon))


look('officer', scan('Police_Male_04', ['body', 'head', 'equipment'], keep=no_pass), gear=officer_gear, gear_size=(320, 160))(officer_paint)


# ---------------------------------------------------------------- its leaders
def nottingham_gear(g):
    g.belt('black_leather', buckle='steel')
    g.holster(-1, .10, 'black_leather'); g.thigh_strap(-1, .26, mat='black_leather')
    g.headset('polymer', band=False)
    for a in (62, 100): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.095, .12, .045, 'cordura#26282b'); g.off()
    g.bare_chest(); g.wear('radio'); g.spot(1, .098, g.J['Spine2'].y + .02).radio(mat='cordura#26282b'); g.off()


def nottingham_paint(c):
    c.erase(c.on('torso', piece='body') & (c.lum > .5) & c.on('torso', piece='body', y=(1.2, 1.42), z=(.1, 1)), 2, 12)
    c.erase(c.on('pelvis', 'torso', piece='body', y=(.86, 1.02)) & c.hue('#b8902a', .12), 3, 14)
    shirt = c.on(*TOP, 'pelvis', 'hand', piece='body') & (c.lum > .40) & (np.ptp(c.src, axis=-1) < .13)
    c.cloth(shirt | c.on('upperarm', 'forearm', piece='body'), '#2f3337', folds=1.2)
    c.grade(c.on('torso', 'neck', piece='body') & c.hue('#9a2430', .16), .45, .8)
    c.mud(.3, .3)


look('nottingham', scan('Police_Male_07'), gear=nottingham_gear, gear_size=(720, 420))(nottingham_paint)


def bluebeard_gear(g):
    k = 'cordura#26292e'
    g.carrier(k); v = g.vest
    for i, x in enumerate((-.082, 0, .082)):
        g.wear('pouch'); g.spot(1, x, v['top'] - .225).mag_pouch(.078, .14, .040, 1, k, flap=False, seed=i + 1); g.off()
    g.wear('radio'); g.spot(1, .100, v['top'] - .085).radio(mat=k); g.off()
    g.wear('pouch'); g.spot(1, -.050, v['top'] - .100).utility(.12, .075, .026, k, webbing=False); g.off()
    g.belt('black_leather')
    for a in (62, 100, -100): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').grenade40((0, 0, .022), 'tin#6c6f70'); g.off()
    g.holster(-1, .10); g.thigh_strap(-1, .26, mat=BLACK)
    for s in (1, -1): g.shoulder_pad(s, 'paintmetal#2b3440', 'black_leather')


def bluebeard_hair(c):
    """cropped short; the beard has gone the blue of steel"""
    grey = 1 - step(.05, .15, np.ptp(c.src, axis=-1))
    beard = grey * c.tex('head', (.24, .30, .76, .60)); hair = grey * c.tex('head', (0, 0, 1, .42)) * (1 - step(.30, .42, c.lum)) * (beard == 0)
    s = beard > 0; c.tint(s, '#38475c', .72 * beard[s][:, None])
    s = hair > 0; c.tint(s, '#3a4452', .60 * hair[s][:, None])


look('bluebeard', scan('Gardener_Male_01', ['body', 'head']), gear=bluebeard_gear)(
    lambda c: (c.cloth(c.on(*CLOTH, piece='body') & ~c.hue('#b8902a', .1, .3), '#26303c', folds=1.2), c.cloth(c.on('calf', 'foot', piece='body') & c.hue('#b8902a', .14, .25), '#1b1c1e', folds=1.0, rough=.6), c.cloth(c.on('hand', piece='body'), '#1f2022', folds=1.3, rough=.7),
               bluebeard_hair(c), c.mud(.5, .4)))


def mordred_gear(g):
    g.nvg('lens_blue')
    for s in (1, -1): g.shoulder_pad(s, 'black', 'black_leather', rivets=False)
    for s in (1, -1): g.kneepad(s, 'black', BLACK, 'cordura#1b1c1e')
    g.belt(BLACK); g.holster(-1, .10); g.thigh_strap(-1, .26, mat=BLACK)


look('mordred', scan('Police_Male_02', ['body', 'head', 'equipment', 'helmet']), gear=mordred_gear)(
    lambda c: (c.erase(c.on('torso', piece='body') & (c.src[..., 0] - c.src[..., 2] > .12), 3), c.grade(c.on(piece=('body', 'equipment')), .8),
               c.erase(c.on(piece='head', z=(-1, .02)) & (c.lum > .26), 2), c.mud(.35, .3)))


def ahab_gear(g):
    k = 'cordura#23272c'
    g.carrier(k); v = g.vest
    for i, x in enumerate((-.082, 0, .082)):
        g.wear('pouch'); g.spot(1, x, v['top'] - .225).mag_pouch(.078, .14, .040, 1, k, flap=True, seed=i + 1); g.off()
    g.wear('radio'); g.spot(1, .100, v['top'] - .085).radio(mat=k); g.off()
    g.belt('black_leather', buckle='brass#8a6b34'); g.holster(-1, .10, 'black_leather'); g.thigh_strap(-1, .26, mat='black_leather')


def ahab_paint(c):
    shirt = c.on('torso', 'upperarm', 'neck', 'pelvis', piece='body') & (np.ptp(c.src, axis=-1) < .10) & (c.lum > .22)
    c.cloth(shirt, '#1c232e', folds=1.3, blur=1)
    c.grade(c.on(piece='head') & (c.lum > .42) & (np.ptp(c.src, axis=-1) < .09) & c.on('head', piece='head', y=(1.70, 2.)), .74, .7)
    # an anchor in a wreath; the scan's badge was that of a real navy
    x, y = .1762, .6820; badge = c.panel('head', x, y - .010, .108, .118) & ~c.panel('head', x, y, .0415, .0555, oval=True) & (c.lum < .75)
    c.a[badge, :3] = rgb('#111413'); c.nor[badge, :2] = .5; c.rough[badge] = .85
    c.stamp('head', wreath(), x, y - .018, .082, .1312, raised=.0009, rough=.45)
    c.mud(.5, .5)


look('ahab', scan('Pilot_Male_03'), gear=ahab_gear, gear_size=(900, 480))(ahab_paint)


def moriarty_gear(g):
    g.collar(); g.shoulder_rig()


look('moriarty', scan('Business_Male_04'), gear=moriarty_gear, gear_size=(512, 320))(lambda c: (c.cloth(c.on('hand', piece='body'), '#17171a', folds=1.3, rough=.55), c.grade(c.on(*CLOTH, piece='body'), .8)))


# ================================================================ the base
def uniform(c, cloth, boots):
    """bare hands"""
    skin = c.hue('#c08a70', .075, .10) & c.on('hand', 'forearm', piece='body')
    c.cloth(c.on(*CLOTH, 'hand', piece='body') & ~skin, cloth, blur=1, tones=3, folds=1.15)
    c.cloth(c.on('foot', piece='body'), boots, folds=1.1, rough=.75)


look('control', scan('Military_Male_05'))(lambda c: (uniform(c, 'mtp', '#5d4c36'), c.cloth(cap(c), 'mtp', blur=1, tones=3), badges(c, 'WARD', chest=(-.075, 1.36, .13))))


def quarter_gear(g):
    g.belt('webbing#4a432e')
    for a in (55, 95): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.105, .13, .05, 'cordura#5b5239'); g.off()
    g.holster(-1); g.bare_chest()
    g.wear('radio'); g.spot(1, .090, g.J['Spine2'].y + .03).radio(mat='cordura#5b5239'); g.off()


def quarter_paint(c):
    c.erase(c.on('torso', piece='body', z=(0., 1.)) & (c.lum > .28) & c.tex('body', (.30, .40, .70, .75)) & ~c.on('neck', piece='body'), 4, 18)
    c.erase(c.on(piece='hat') & (c.lum > .28), 4, 16)
    skin = c.hue('#c08a70', .09, .12) & c.on('hand', piece='body')
    trousers = c.on('thigh', 'calf', piece='body') | c.on('pelvis', piece='body', y=(0., .935))
    c.cloth(c.on(*CLOTH, 'hand', piece='body') & ~skin & ~trousers & (c.lum < .30), '#4c4b37', folds=1.0)
    c.cloth(trousers, '#6d6147', folds=1.0)
    c.cloth(c.on('foot', piece='body'), '#4a3b2a', folds=1.0, rough=.75)
    c.cloth(c.on(piece='hat'), '#5b5239', folds=.9)
    badges(c, 'OKAFOR', chest=(-.062, 1.338, .13), arm=False)
    c.mud(.4, .4)


look('quartermaster', scan('Security_Female_01', ['body', 'head', 'hat', 'opacity']), gear=quarter_gear, gear_size=(640, 420))(quarter_paint)


def trooper_gear(g):
    g.belt('webbing#4a4a38')


look('trooper', scan('Military_Male_01', ['body', 'head', 'helmet', 'equipment']), gear=trooper_gear, gear_size=(320, 160))(
    lambda c: (fatigues(c, 'ranger', '#585844', '#3b382c', '#4a3b2a'), c.cloth(c.on(piece='helmet') & c.hue('#8a8f86', .06, .28), '#5a5c45', blur=1, tones=3), badges(c), c.mud(.45, .5)))


def trooper2_paint(c):
    """sleeves rolled up, dark glasses"""
    skin = c.hue('#c08a70', .085, .10) & c.on('upperarm', 'forearm', piece='body')
    was = c.a[skin].copy()
    fatigues(c, 'ranger', '#585844', '#3b382c', '#4a3b2a')
    c.a[skin] = was
    c.cloth(c.on(piece='helmet') & c.hue('#8a8f86', .06, .28), '#5a5c45', blur=1, tones=3)
    badges(c)
    c.mud(.5, .5)


look('trooper_2', scan('Military_Male_03', ['body', 'head', 'helmet', 'equipment', 'opacity']), gear=trooper_gear, gear_size=(320, 160))(trooper2_paint)

look('trooper_3', scan('Military_Female_02', ['body', 'head', 'helmet', 'equipment']), gear=trooper_gear, gear_size=(320, 160))(
    lambda c: (c.cloth(c.tex('head', (.125, .63, .23, .85)), '#1b1917', folds=.4), fatigues(c, 'ranger', '#55543f', '#33312a', '#4a3b2a'), c.cloth(c.on(piece='helmet') & c.hue('#8a8f86', .06, .28), '#5a5c45', blur=1, tones=3), badges(c), c.mud(.45, .5)))


def trooper4_gear(g):
    g.belt('webbing#4a4a38')
    for a in (60, 98): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.10, .13, .05, 'cordura#54523c'); g.off()
    g.side_spot(g.belt_y - .02, -72, .012, tag='radio').radio(mat='cordura#4d4a35'); g.off()


look('trooper_4', scan('Military_Male_02', ['body', 'head']), gear=trooper4_gear, gear_size=(480, 320))(
    lambda c: (uniform(c, 'ranger', '#4a3b2a'), c.cloth(cap(c), 'ranger', blur=1, tones=3), badges(c), c.mud(.5, .55)))


def crew_gear(g):
    k = 'cordura#4d4a35'
    g.headset('olive_polymer'); g.carrier(k, back=True)
    g.wear('radio'); g.spot(1, .09, g.vest['top'] - .10).radio(mat=k); g.off()


look('crew', scan('Male_Adult_17'), gear=crew_gear, gear_size=(800, 480))(lambda c: (c.cloth(c.on(*CLOTH, piece='body'), 'ranger', folds=1.2, tones=3, blur=1), c.cloth(c.on('foot', piece='body'), '#3a3026', tones=2), c.mud(.4, .4)))
