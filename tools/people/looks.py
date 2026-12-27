"""Every look in the game: whose scans it is made of, what is worn on top, and how it is painted.

take:  pieces of scans, see Person.take
gear:  what is modelled on top, see gear.py
paint: colours, camouflage, patches and dirt, see paint.py
"""
import math
import numpy as np
from mathutils import Matrix, Vector
from paint import patch, rgb, tape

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
    return scan('Male_Adult_18', ['body'], name='hood', move=M, size={'body': 420}, keep=lambda f, kind: np.isin(f.reg, ['head', 'neck']) | ((f.reg == 'torso') & (f.c[:, 1] > 1.485)))


CLOTH = ('torso', 'pelvis', 'upperarm', 'forearm', 'thigh', 'calf')
LEGS = ('pelvis', 'thigh', 'calf')
TOP = ('torso', 'upperarm', 'forearm', 'neck')


# ---------------------------------------------------------------- Hood
def hood_gear(g):
    cloth = 'cordura#5b5239'
    g.gaiter(mat='scarf#373b2c', top=g.J['LEye'].y - .046, on=('=head',), low=.0, folds=.002)
    g.belt('webbing#332f24')
    t = g.J['Spine2'].y - .020
    g.carrier(cloth, w=.31, h=.150, top=t, back=False, side=False, strap=False, t=.010, bare=True)
    for i, x in enumerate((-.114, -.038, .038, .114)):
        g.wear('pouch'); g.spot(1, x, t - .080).mag_pouch(.070, .125, .034, 1, cloth, flap=i in (0, 3), seed=i + 1); g.off()
    for s in (1, -1):
        g.wear('strap', near=('Bip01 Spine1', 'Bip01 Spine2', 'Bip01 L Clavicle', 'Bip01 R Clavicle'))
        bk = g.plate_face(-1, .26, g.J['Neck'].y - .05, .3)
        g.over(s * .095, g.fr(s * .095, t - .010, .008)[0], bk(-s * .02, g.J['Spine2'].y - .02, .004)[0], .036, .006, 'webbing#4d4632')
    g.wear('vest', near=('Bip01 Spine', 'Bip01 Spine1', 'Bip01 Spine2'))
    g.band([t - .130, t - .100], [*np.linspace(50, 310, 21)], .004, .004, 'webbing#4d4632', soft=3)
    g.quiver(-1, mat='leather#3a2a1c')
    g.sling(-1, 'leather#3a2a1c', w=.030)
    for s in (1, -1): g.kneepad(s, 'olive_polymer', 'webbing#332f24', 'cordura#4a4a35')
    g.side_spot(g.belt_y - .02, 120, .012, tag='pouch').utility(.10, .12, .045, cloth, zipper=False); g.off()
    g.side_spot(g.belt_y - .02, -128, .012, tag='pouch').utility(.10, .12, .045, cloth); g.off()


@look('hood', scan('Male_Adult_18'), gear=hood_gear)
def _(c):
    b = c.body()
    c.cloth(c.on(*TOP, 'head', piece='body') & (c.src.min(-1) > .16), 'forest', folds=1.1)
    c.cloth(c.on(*LEGS, piece='body', y=(0, 1.0)) & (c.lum < .3), 'ranger', folds=1.1, seed=2).grade(c.on(*LEGS, piece='body', y=(0, 1.0)) & (c.lum < .3), .72)
    c.cloth(c.on('foot', piece='body'), '#3a3026', folds=1.0, rough=.7)
    c.cloth(c.on('hand', piece='body'), '#2a2a24', folds=1.3, rough=.72)
    c.mud(.45, .55)


# ---------------------------------------------------------------- Mulan
def mulan_gear(g):
    g.headset('olive_polymer', tag='headset')


@look('mulan', scan('Military_Female_02', ['body', 'equipment']), scan('Female_Adult_03', ['head', 'opacity']), gear=mulan_gear, gear_size=(384, 256))
def _(c):
    c.cloth(c.on(*CLOTH, piece=('body', 'equipment')), 'mtp', blur=1, tones=3, folds=1.15)
    c.cloth(c.on('hand', piece='body'), '#33322b', folds=1.2, rough=.75)
    c.cloth(c.on('foot', piece='body'), '#5d4c36', folds=1.1, rough=.75)
    c.mud(.4, .5)


# ---------------------------------------------------------------- Red
def red_gear(g):
    k = 'cordura#2b2a29'
    g.carrier(k)
    g.scarf('scarf#701f1b', fat=.036, bib=.13)
    v = g.vest
    for i, x in enumerate((-.062, .062)):
        g.wear('pouch'); g.spot(1, x, v['top'] - .225).shell_row(5, mat=k); g.off()
    g.wear('pouch'); g.spot(1, 0, v['top'] - .150).shell_row(7, mat=k); g.off()
    g.belt('webbing#232323')
    g.holster(-1, drop=.10); g.thigh_strap(-1, .26, mat='webbing#232323')
    for a in (62, 100): g.side_spot(g.belt_y - .03, a, .012, tag='pouch').utility(.105, .13, .05, k); g.off()
    for s in (1, -1): g.kneepad(s, 'polymer', 'webbing#232323', k)


@look('red', scan('Medical_Female_03'), gear=red_gear)
def _(c):
    b = c.on(piece='body') & ~c.on('hand', 'foot', piece='body')
    coat = b & (c.on(*TOP, piece='body') | c.on('pelvis', 'thigh', piece='body', y=(.80, 1.2)) & ~c.on('thigh', piece='body', y=(0, .86)))
    blue = c.hue('#2045b5', .12) & c.on(piece='body')
    c.cloth(coat | (blue & c.on('hand', piece='body')), '#4d1f1c', folds=1.2, blur=1, tones=3)
    c.cloth((b & ~coat) | (blue & c.on('foot', piece='body')), '#2b2a2a', folds=1.2, blur=1, tones=3)
    c.cloth(c.on('hand', piece='body') & ~blue, '#232220', folds=1.3, rough=.7)
    c.mud(.4, .5)


# ---------------------------------------------------------------- Nemo
def nemo_gear(g):
    g.dive_mask(True)
    g.rebreather(straps=False)
    g.belt('webbing#1a1d1f')
    for i, a in enumerate((58, -58, 95, -95)): g.side_spot(g.belt_y - .005, a, .010, tag='pouch').pillow((.075, .085, .034), (0, 0, .017), 'rubber', soft=.3); g.off()


@look('nemo', scan('Fire_Male_07', ['body', 'mask']), scan('Male_Adult_17', ['head']), gear=nemo_gear)
def _(c):
    b = c.on(piece='body')
    c.cloth(b & ~c.on('hand', 'foot', piece='body'), '#22292e', folds=1.15, blur=1, tones=4, rough=.7)
    c.cloth(c.on('hand', 'foot', piece='body'), '#17191a', folds=1.2, rough=.7)


# ---------------------------------------------------------------- Drac
def drac_gear(g):
    g.nvg('lens_red')
    g.cape('smock#141315', length=.80)
    g.scarf('scarf#191819', fat=.030)


@look('drac', scan('Police_Male_02', ['body', 'head', 'equipment']), hood(k=1.09, dz=-.004), gear=drac_gear)
def _(c):
    c.erase(c.on('torso', piece='body') & (c.src[..., 0] - c.src[..., 2] > .12), 3)
    c.cloth(c.on(piece='hood'), '#1c1b1d')


# ---------------------------------------------------------------- Frost
def frost_gear(g):
    g.goggles(True, 'lens_amber', 'white', 'webbing#d8d8d4')
    g.scarf('scarf#b9bab6', fat=.030)


@look('frost', scan('Military_Female_01', ['body', 'head', 'equipment']), hood(True, .99), gear=frost_gear, gear_size=(640, 512))
def _(c):
    c.cloth(c.on(*CLOTH, piece='body'), 'snow', blur=1, tones=3)
    c.cloth(c.on(piece='hood'), 'snow')
    c.cloth(c.on(piece='equipment'), '#6f736c', blur=1, tones=3)
    c.cloth(c.on('hand', piece='body'), '#3f4345', folds=1.2, rough=.8)


# ---------------------------------------------------------------- Henry
def henry_gear(g):
    lea = 'leather#3a2417'
    g.bandolier40(1, lea, 8, ('brass', 'brass', 'red'))
    g.shoulder_pad(1, 'paintmetal#3b3d3c', 'leather#33231a')
    g.goggles(True, 'lens', 'brass', 'leather#33231a')
    for s in (1, -1): g.kneepad(s, 'paintmetal#3b3d3c', lea, lea)


@look('henry', scan('Construction_Male_03', ['body', 'head', 'tools']), gear=henry_gear)
def _(c):
    b = c.on(piece='body') & (c.hue('#1a4a86', .14) | c.on(*CLOTH, piece='body'))
    c.cloth(b & ~c.hue('#8a5a3a', .10), '#3b3a36', folds=1.2)
    c.cloth(c.on('foot', piece='body') & ~c.hue('#1a4a86', .14), '#33271d', folds=1.1, rough=.7)
    c.mud(.5, .5)


# ---------------------------------------------------------------- Bunyan
def bunyan_gear(g):
    k = 'cordura#5f5137'
    g.carrier(k)
    v = g.vest
    for i, x in enumerate((-.082, 0, .082)):
        g.wear('pouch'); g.spot(1, x, v['top'] - .225).mag_pouch(.078, .14, .040, 1, k, flap=True, seed=i + 1); g.off()
    g.wear('pouch'); g.spot(1, -.055, v['top'] - .100).utility(.12, .075, .026, k, webbing=False); g.off()
    g.wear('radio'); g.spot(1, .100, v['top'] - .085).radio(antenna=.30, mat=k); g.off()
    g.belt('leather#4a3020', buckle='brass')
    g.holster(-1, 0, 'leather#4a3020')
    g.backpack(.27, .36, .13, k)


@look('bunyan', scan('Delivery_Male_01'), gear=bunyan_gear)
def _(c):
    c.cloth(c.on('hand', piece='body'), '#5c4630', folds=1.3, rough=.8)
    c.grade(c.on(*TOP, piece='body'), .72, .85)
    c.grade(c.on(*LEGS, piece='body', y=(0, 1.0)), .55, .8)
    c.mud(.5, .5)


# ---------------------------------------------------------------- Icarus
def icarus_gear(g):
    k = 'cordura#4b4a40'
    g.headset('polymer#50524f', tag='headset')
    g.drone_pack(k)
    g.belt('webbing#2f2d28')
    g.holster(-1, .10); g.thigh_strap(-1, .26, mat='webbing#2f2d28')
    g.scarf('scarf#8b7f66', fat=.026)


@look('icarus', scan('Military_Female_01', ['body'], name='legs', keep=lower(1.03), size={'body': 700}), scan('Female_Adult_04', keep=lambda f, k: (k != 'body') | upper(.985)(f, k), size={'body': 860}), gear=icarus_gear)
def _(c):
    c.cloth(c.on(*CLOTH, piece='legs'), '#5a5240', blur=1, tones=3, folds=1.15)
    c.cloth(c.on('foot', piece='legs'), '#3b2d20', folds=1.1, rough=.7)
    c.cloth(c.on('hand', piece='body'), '#2b2823', folds=1.3, rough=.7)
    c.grade(c.on(*TOP, piece='body'), .8, .9)
    c.mud(.4, .5)
