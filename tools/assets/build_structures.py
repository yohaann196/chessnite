"""Compose every building and prop on the island from CC0 kit pieces plus lathe-turned chess landmarks.

Output: $CHESSNITE_TMP/structures.glb (packed into LODs by pack_structures.mjs)
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from structlib import *

reset(); OUTS = []; ONLY = [a for a in sys.argv[1:] if not a.startswith('-')]; DEFS = {}
def prefab(f): DEFS[f.__name__] = f; return f
WHITE, STONE, DARK, GOLD, RED, BLUE, PURPLE, IVORY = (1, 1, 1), (.92, .90, .86), (.27, .245, .33), (.95, .68, .22), (.72, .12, .16), (.16, .30, .66), (.42, .16, .52), (1, .97, .88)


# ------------------------------------------------------------------ houses
def house(P, w, l, floors, base='UnevenBrick', upper='Plaster', chimney=None, stairs=True, balcony=False, back=True, win='Wide', open_front=0, porch=False, tint_roof=None, tint_wall=None, seed=0):
    hw, hl = w / 2, l / 2; rnd = lambda *k: (hash((seed,) + k) & 0xffff) / 0xffff
    P.box((w + .5, 2.2, l + .5), (0, -1.1, 0), 'unevenbrick', STONE, uv=.5, col=True)
    for f in range(floors):
        y = 3.0 * f; mat = base if f == 0 else upper; tw = tint_wall if mat == 'Plaster' else None
        for side, n, ry in (('F', w // 2, 0), ('B', w // 2, 180), ('R', l // 2, 90), ('L', l // 2, -90)):
            for i in range(n):
                off = -(n - 1) + 2 * i; mid = (n - 1) / 2; is_mid = abs(i - mid) < .6 and (n % 2 == 1 or i == n // 2)
                x, z = {'F': (off, hl), 'B': (-off, -hl), 'R': (hw, -off), 'L': (-hw, off)}[side]
                door = (f == 0 and is_mid and (side == 'F' or (side == 'B' and back))) or (f == 1 and balcony and side == 'F' and is_mid)
                if f == 0 and open_front and side in 'FB' and abs(off) < open_front: continue
                if door:
                    P.kit(f'Wall_{mat}_Door_Round', x, y, z, ry, tint=tw); P.kit('DoorFrame_Round_WoodDark', x, y, z, ry)
                    r = math.radians(ry); hx, hz = x + math.cos(r) * -.5 + math.sin(r) * -.12, z + math.sin(r) * .5 + math.cos(r) * -.12
                    P.kit('Door_1_Round', hx, y, hz, ry + 105)
                    for s in (-1, 1): P.cbox((.45, 3, .3), (x + math.cos(r) * s * .78 - math.sin(r) * .12, y + 1.5, z - math.sin(r) * s * .78 - math.cos(r) * .12), ry)
                    P.cbox((1.2, .5, .3), (x - math.sin(r) * .12, y + 2.78, z - math.cos(r) * .12), ry); continue
                window = (is_mid if n % 2 else True) if n < 3 else i % 2 == (1 if n % 2 else 0) or n == 2
                if side in 'LR' and f == 0 and stairs and floors > 1 and i == (n // 2) and side == 'R': window = False
                if window:
                    P.kit(f'Wall_{mat}_Window_{win}_Round', x, y, z, ry, tint=tw); P.kit(f'Window_{win}_Round1', x, y, z, ry)
                    if mat == 'Plaster' or rnd(f, side, i) > .5: P.kit(f'WindowShutters_{win}_Round_Open', x, y, z, ry)
                elif mat == 'Plaster' and rnd(f, side, i) > .4: P.kit('Wall_Plaster_WoodGrid', x, y, z, ry, tint=tw)
                else: P.kit(f'Wall_{mat}_Straight', x, y, z, ry, tint=tw)
                r = math.radians(ry); P.cbox((2, 3.1, .34), (x - math.sin(r) * .12, y + 1.55, z - math.cos(r) * .12), ry)
        for sx in (-1, 1):
            for sz in (-1, 1): P.kit('Corner_Exterior_Wood', sx * hw, y, sz * hl, 0, s=1.25 if mat != 'Plaster' else 1.1)
        hole = [(2 if (f % 2) else w // 2 - 1, j) for j in ((1, 2) if l >= 8 else (0, 1))] if False else []
        nx, nz = w // 2, l // 2; sx = hw - 1 if f % 2 else hw - 1
        up = stairs and floors > 1
        for i in range(nx):
            for j in range(nz):
                x, z = -hw + 1 + 2 * i, -hl + 1 + 2 * j; skip = up and f > 0 and i == (nx - 1 if f % 2 == 1 else 0) and ((l >= 8 and -hl + 2 < z < hl - 2 + .1 and z < 1.5) or (l < 8 and -hl + 1.5 < z < 1.5))
                if skip: continue
                P.kit('Floor_WoodDark' if f else 'Floor_WoodLight', x, y + .03, z); P.cbox((2, .16, 2), (x, y - .05, z)) if f else None
        if up and f < floors - 1:
            x = hw - 1.05 if f % 2 == 0 else -hw + 1.05; z0 = (2.4 if l >= 8 else 1.9); P.kit('Stair_Interior_Simple', x, y, z0, 0); P.ramp(1.7, x, z0 + .2, y, z0 - 4.25, y + 3.03)
    top = 3.0 * floors
    for i in range(w // 2):
        for j in range(l // 2): P.kit('Floor_WoodDark', -hw + 1 + 2 * i, top + .02, -hl + 1 + 2 * j)
    P.cbox((w, .16, l), (0, top - .05, 0))
    P.kit(f'Roof_RoundTiles_{w}x{l}', 0, top, 0, 0, roof=tint_roof)
    rh = {4: 3.0, 6: 4.2, 8: 5.2}[w]; eave = {4: 2.6, 6: 3.95, 8: 4.8}[w]; drop = {4: .45, 6: .7, 8: .7}[w]
    for s in (-1, 1): P.cpoly([(s * eave, top - drop, -hl - .7), (s * eave, top - drop, hl + .7), (0, top + rh, hl + .7), (0, top + rh, -hl - .7)], [(0, 1, 2, 3)])
    for sgn, ry in ((1, 0), (-1, 180)): P.kit(f'Roof_Front_Brick{w}', 0, top, sgn * hl, ry, tint=tint_wall); P.cpoly([(-hw, top, sgn * hl), (hw, top, sgn * hl), (0, top + rh, sgn * hl)], [(0, 1, 2)])
    if chimney: P.kit('Prop_Chimney', chimney[0], top + chimney[2], chimney[1], 0); P.cbox((.9, 3, .9), (chimney[0], top + chimney[2] + 1.5, chimney[1]))
    if balcony:
        for i in range(-1, 2):
            P.kit('Floor_WoodDark', 2 * i, 3.0, hl + 1); P.kit('Balcony_Simple_Straight', 2 * i, 3.05, hl + 1)
        for s in (-1, 1): P.kit('Balcony_Simple_Straight', s * 2, 3.05, hl + 1, 90 * s); P.kit('Prop_Support', s * 2.6, 0, hl, 0)
        P.cbox((6, .16, 2), (0, 2.95, hl + 1)); P.cbox((6, 1.1, .12), (0, 3.6, hl + 1.98))
        for s in (-1, 1): P.cbox((.12, 1.1, 2), (s * 2.98, 3.6, hl + 1))
    if porch:
        for i in range(-(w // 4), w // 4 + 1): P.kit('Roof_Wooden_2x1_Center', 2 * i, 2.55, hl + .05)
        for s in (-1, 1): P.box((.16, 2.6, .16), (s * (w / 2 - .3), 1.3, hl + 1.35), 'woodtrim', strip=WOOD_D)


def furnish(P, items):
    for it in items: P.prop(*it)


@prefab
def cottage(P):
    house(P, 4, 6, 1, chimney=(-1.1, -1.4, .9), seed=1); furnish(P, [('Table_Large', -1.0, .03, -1.5, 90, .7), ('Stool', 0, .03, -1.4), ('Bookcase_2', 1.6, .03, -1.6, -90, .9)])


@prefab
def house2(P):
    house(P, 6, 8, 2, chimney=(1.6, -2.2, 1.8), seed=2); furnish(P, [('Table_Large', -1.6, .03, -1.8, 90), ('Chair_1', -.4, .03, -1.6, -90), ('Bookcase_2', -2.6, .03, 1.2, 90), ('Barrel', -2.4, .03, 3.3), ('Bed_Twin1', -1.7, 3.05, -2.6), ('Cabinet', -2.6, 3.05, 1.2, 90)])


@prefab
def townhouse(P):
    house(P, 6, 6, 2, base='Plaster', balcony=True, seed=3, back=False, tint_wall=(1, .96, .92), tint_roof=(.30, .44, .78)); furnish(P, [('Workbench', -1.9, .03, -2.1), ('Shelf_Simple', -2.6, 1.5, .6, 90), ('Bed_Twin2', -1.7, 3.05, -1.5), ('Nightstand_Shelf', -2.6, 3.05, .8, 90)])


@prefab
def shop(P):
    house(P, 8, 8, 1, base='Plaster', chimney=(-2.4, -2.0, 1.6), porch=True, seed=4, tint_wall=(1, .97, .9), tint_roof=(.26, .58, .46))
    furnish(P, [('Table_Large', 0, .03, -1.2, 0, 1.15), ('Bookcase_2', -3.6, .03, -1.5, 90), ('Bookcase_2', -3.6, .03, .2, 90), ('Shelf_Small_Bottles', 0, 1.3, -3.7), ('Shelf_Simple', 1.6, 1.5, -3.75), ('WeaponStand', 3.0, .03, -2.6, -40), ('Barrel_Apples', 3.2, .03, 2.8), ('Crate_Wooden', -3.0, .03, 2.8, 15), ('Potion_4', -.6, .97, -1.2, 0, 1.3), ('Potion_1', .1, .97, -1.1, 0, 1.4), ('Coin_Pile_2', .7, .97, -1.1, 0, 1.6)])
    P.box((2.6, .9, .10), (0, 3.55, 5.0), 'woodtrim', strip=WOOD_D, bevel=.02); P.lathe([(0, 0), (.17, 0), (.17, .05), (.09, .12), (.06, .30), (.11, .33), (.06, .36), (0, .36)], (0, 3.25, 5.12), 'flat', GOLD, 14); P.lathe([(.0, 0), (.09, .03), (.12, .11), (.09, .19), (0, .22)], (0, 3.60, 5.12), 'flat', GOLD, 14)


@prefab
def barn(P):
    house(P, 8, 12, 1, base='Plaster', stairs=False, open_front=2, seed=5, win='Thin', tint_wall=(1, .80, .72), tint_roof=(.52, .50, .54))
    for s in (-1, 1):
        for z in (-3.6, 0, 3.6): P.kit('Prop_WoodenFence_Extension1', s * 2.9, 0, z); P.cbox((2, .9, .15), (s * 2.9, .45, z))
        P.box((1.5, .7, 1.0), (s * 3.0, .35, -4.8), 'flat', (.86, .68, .28), 8 * s, bevel=.08); P.box((1.4, .7, 1.0), (s * 3.0, .35, 2.0), 'flat', (.82, .62, .24), -6 * s, bevel=.08)


@prefab
def inn(P):
    house(P, 8, 12, 2, base='UnevenBrick', chimney=(2.4, -3.0, 1.8), porch=True, seed=6, tint_wall=(1, .96, .84)); furnish(P, [('Table_Large', -2, .03, 0), ('Bench', -2, .03, 1), ('Bench', -2, .03, -1), ('Table_Large', -2, .03, -4), ('Barrel_Holder', 1, .03, -5.4), ('Barrel_Holder', -.6, .03, -5.4), ('Bed_Twin1', -2.6, 3.05, -4.4), ('Bed_Twin2', -2.6, 3.05, 0), ('Bookcase_2', 1, 3.05, -5.7), ('Chandelier', -2, 2.95, 0, 0, .8)])


@prefab
def towerhouse(P):
    for f in range(3):
        y = 3 * f
        for ry in (0, 90, 180, -90):
            r = math.radians(ry)
            for off in (-1, 1):
                x, z = math.cos(r) * off + math.sin(r) * 2, -math.sin(r) * off + math.cos(r) * 2
                if f == 0 and ry == 0 and off == 1: P.kit('Wall_UnevenBrick_Door_Round', x, y, z, ry); P.kit('DoorFrame_Round_WoodDark', x, y, z, ry); P.kit('Door_1_Round', x - .5, y, z - .05, 8); 
                elif f and off == (1 if f % 2 else -1): P.kit('Wall_UnevenBrick_Window_Thin_Round', x, y, z, ry); P.kit('Window_Thin_Round1', x, y, z, ry)
                else: P.kit('Wall_UnevenBrick_Straight', x, y, z, ry)
    P.cbox((4.2, 9.6, 4.2), (0, 4.5, 0)); P.box((4.6, 2.2, 4.6), (0, -1.0, 0), 'unevenbrick', STONE, col=True); P.kit('Roof_Tower_RoundTiles', 0, 9, 0, 0, roof=(.30, .44, .78)); P.cpoly([(-2.7, 8.6, -2.7), (2.7, 8.6, -2.7), (2.7, 8.6, 2.7), (-2.7, 8.6, 2.7), (0, 14.5, 0)], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)])


# ------------------------------------------------------------------ chess landmarks
def tower_profile(r, h): return [(r * 1.34, -3), (r * 1.34, .5), (r * 1.26, .9), (r * 1.20, 1.0), (r * 1.18, 1.6), (r * 1.04, 2.3), (r * .98, 3.0), (r * .93, h * .5), (r * .95, h - 3.0), (r * 1.02, h - 2.3), (r * 1.16, h - 1.4), (r * 1.22, h - 1.1), (r * 1.22, h + .15), (r * 1.08, h + .15), (r * 1.08, h - .1), (0, h - .1)]


@prefab
def rooktower(P):
    """A walkable rook: stairs wind up the outside to the battlement."""
    r, h = 4.6, 16; P.lathe(tower_profile(r, h), (0, 0, 0), 'unevenbrick', IVORY, 40, .5, col=True, deg=30)
    for y in (3.0, h - 2.35): P.lathe([(r * 1.0, y - .22), (r * 1.06, y - .16), (r * 1.06, y + .16), (r * 1.0, y + .22)], (0, 0, 0), 'marble', IVORY, 40, .4)
    n = 47; rise = (h + .05) / n; step = .175; r0 = r * 1.0; a0 = .35
    end = a0 + n * step; gap = lambda a: abs((a - end + math.pi) % math.tau - math.pi) < .42
    P.merlons(r * 1.22, .62, h + .1, 1.35, 9, 'marble', IVORY, .58, gap=gap)
    for i in range(n):
        a = a0 + i * step; rr = r0 + (.35 if i > n - 9 else 0) + .72; x, z = math.sin(a) * rr, math.cos(a) * rr
        P.box((r * step * 1.38, .26, 1.7), (x, (i + 1) * rise - .13, z), 'marble', (.96, .93, .88), math.degrees(a), .5, bevel=.03)
        if i % 4 == 0: P.box((.2, 1.05, .2), (math.sin(a) * (rr + .76), (i + 1) * rise + .5, math.cos(a) * (rr + .76)), 'woodtrim', WHITE, math.degrees(a), strip=WOOD_D)
    vs, fs = [], []
    for i in range(n + 1):
        a = a0 + (i - .5) * step; o = .35 if i > n - 9 else 0
        for rr in (r0 - .25, r0 + o + 1.62): vs.append((math.sin(a) * rr, min(h + .05, i * rise + .02), math.cos(a) * rr))
    for i in range(n): fs.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    P.cpoly(vs, fs); rail = [((math.sin(a0 + i * step) * (r0 + .72 + .76), (i + 1) * rise + 1.0, math.cos(a0 + i * step) * (r0 + .72 + .76))) for i in range(0, n - 8, 2)]
    for a, b in zip(rail, rail[1:]):
        d = [b[i] - a[i] for i in range(3)]; L = math.hypot(d[0], d[2]); P.box((.10, .12, math.dist(a, b) + .05), tuple((a[i] + b[i]) / 2 for i in range(3)), 'woodtrim', WHITE, math.degrees(math.atan2(d[0], d[2])), strip=WOOD_L, rx=-math.degrees(math.atan2(d[1], L)) if False else 0)
    for k, y in ((0, 6), (2, 9.5), (4, 12.4), (3, 5.2), (1, 11.5)):
        a = k * 1.25 + .4; P.box((.55, 1.5, .3), (math.sin(a) * r * .95, y, math.cos(a) * r * .95), 'flat', (1, .74, .36), math.degrees(a), glow=.6); P.box((.85, .25, .45), (math.sin(a) * r * .96, y + .9, math.cos(a) * r * .96), 'marble', IVORY, math.degrees(a)); P.box((.85, .2, .5), (math.sin(a) * r * .96, y - .85, math.cos(a) * r * .96), 'marble', IVORY, math.degrees(a))
    P.kit('DoorFrame_Round_Brick', 0, 0, r * 1.28, 0, 1.25); P.box((1.6, 2.7, .3), (0, 1.35, r * 1.24), 'woodtrim', strip=WOOD_D)


@prefab
def lighthouse(P):
    """A white pawn that guides ships to the Sicilian Shore."""
    prof = [(4.6, -3), (4.6, .6), (4.3, 1.0), (4.2, 1.2), (4.2, 1.8), (3.4, 2.5), (3.1, 3.0), (2.5, 3.6), (1.9, 5.0), (1.6, 7.0), (1.55, 9.0), (1.9, 10.6), (2.6, 11.2), (2.7, 11.4), (2.6, 11.7), (1.7, 12.0)]
    P.lathe(prof, (0, 0, 0), 'marble', WHITE, 40, .3, col=True)
    for y0, y1 in ((3.6, 5.0), (7.0, 9.0)):
        rr = lambda y: next((a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) for a, b in zip(prof, prof[1:]) if a[1] <= y <= b[1]), 2); P.lathe([(rr(y0) * 1.012, y0), (rr((y0 + y1) / 2) * 1.02, (y0 + y1) / 2), (rr(y1) * 1.012, y1)], (0, 0, 0), 'flat', RED, 40)
    P.lathe([(2.72, 11.45), (2.72, 12.3), (2.62, 12.3), (2.62, 11.5)], (0, 0, 0), 'flat', (.2, .2, .24), 24); P.lathe([(0, 12.0)] + [(math.sin(a) * 2.25, 14.1 - math.cos(a) * 2.15) for a in [math.pi * i / 14 for i in range(2, 14)]] + [(0, 16.25)], (0, 0, 0), 'flat', (1, .86, .55), 32, glow=.9, col=True, deg=80)
    P.kit('DoorFrame_Round_WoodDark', 0, 1.2, 3.6, 0, 1.1); P.box((1.5, 2.6, .3), (0, 2.4, 3.4), 'woodtrim', strip=WOOD_D)
    for i in range(4): P.box((2.6, .3, .5), (0, 1.05 - .3 * i, 4.35 + .45 * i), 'marble', IVORY)
    P.ramp(2.6, 0, 6.0, -.1, 4.2, 1.2)


@prefab
def windmill(P):
    prof = [(3.6, -2), (3.6, .4), (3.3, .8), (3.0, 1.6), (2.5, 5.0), (2.15, 8.0), (2.35, 8.4), (2.35, 8.9), (2.0, 9.1)]; P.lathe(prof, (0, 0, 0), 'plaster', (1, .97, .92), 28, .5, col=True)
    for y in (1.6, 5.0): P.lathe([(2.55 if y == 5 else 3.05, y - .14), (2.62 if y == 5 else 3.12, y), (2.52 if y == 5 else 3.0, y + .14)], (0, 0, 0), 'woodtrim', (.5, .4, .34), 28)
    P.lathe([(2.6, 8.9), (2.75, 9.1), (1.7, 11.2), (.7, 12.8), (.3, 13.4), (.45, 13.7), (0, 14.1)], (0, 0, 0), 'rooftiles', WHITE, 28, .5, col=True); P.lathe([(.35, 0), (.35, 1.4), (0, 1.5)], (0, 8.3, 1.9), 'woodtrim', WHITE, 12, tilt=Matrix.Rotation(math.pi / 2, 4, 'X'))
    P.kit('DoorFrame_Round_WoodDark', 0, .1, 3.35, 0, 1.1); P.box((1.4, 2.5, .3), (0, 1.3, 3.15), 'woodtrim', strip=WOOD_D)
    for a in (.9, -1.0, 2.6): P.box((.8, 1.1, .3), (math.sin(a) * 2.45, 5.9, math.cos(a) * 2.45), 'flat', (1, .8, .45), math.degrees(a), glow=.5)


@prefab
def windmill_blades(P):
    P.lathe([(0, -.2), (.45, -.2), (.45, .25), (0, .4)], (0, 0, 0), 'woodtrim', WHITE, 14, tilt=Matrix.Rotation(math.pi / 2, 4, 'X'))
    for k in range(4):
        a = 90 * k; c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); P.box((.18, 6.4, .14), (-s * 3.2, c * 3.2, 0), 'woodtrim', strip=WOOD_D, rz=a)
        for i in range(4):
            for j in range(2):
                u, v = .35 + .5 * j, 1.7 + i * 1.15; P.box((.5, 1.15, .05), (c * u - s * v, s * u + c * v, .02), 'flat', (.96, .93, .86) if (i + j) % 2 else (.20, .30, .55), rz=a)


@prefab
def basilica(P):
    """Nave with coloured windows between two mitre-topped towers."""
    W, L, H = 14, 26, 9; w = 'brick'; t = (1, .97, .9)
    P.box((W + 3, 3, L + 3), (0, -1.45, 0), 'unevenbrick', STONE, col=True); P.box((W, .08, L), (0, .06, 0), 'checker', WHITE, uv=.25)
    for s in (-1, 1):
        P.box((.9, H, L), (s * W / 2, H / 2, 0), w, t, col=True); P.box((1.3, .5, L + .6), (s * W / 2, H + .1, 0), 'marble', IVORY)
        for i in range(6):
            z = -L / 2 + 2.6 + i * 4.2; P.box((.9, H * .8, 1.0), (s * (W / 2 + .75), H * .4, z - 2.1), w, (.9, .87, .8), col=True); P.box((1.0, .5, 1.1), (s * (W / 2 + .75), H * .8 + .2, z - 2.1), 'marble', IVORY)
            glass(P, s * (W / 2), 4.9, z, 1.5, 4.6, 90 if s > 0 else -90, i)
            if 0 < i < 6: P.lathe([(.75, 0), (.75, .35), (.55, .6), (.42, .9), (.38, 5.6), (.5, 6.2), (.7, 6.5), (.7, 6.9)], (s * 3.9, .1, z - 2.1), 'marble', IVORY, 16, .4, col=True)
    P.box((W, H + 1, .9), (0, H / 2, -L / 2), w, t, col=True); glass(P, 0, 6.2, -L / 2, 4.2, 4.2, 0, 7, True)
    vs = [(-W / 2 - .9, H, -L / 2 - .8), (0, H + 6.5, -L / 2 - .8), (W / 2 + .9, H, -L / 2 - .8), (-W / 2 - .9, H, L / 2 + .8), (0, H + 6.5, L / 2 + .8), (W / 2 + .9, H, L / 2 + .8)]
    for a, b in ((0, 1), (1, 2)):
        q = [vs[a], vs[b], vs[b + 3], vs[a + 3]]; P.poly(q + [(x, y - .35, z) for x, y, z in q], [(0, 1, 2, 3), (7, 6, 5, 4)], 'slate', (.42, .36, .78), uvs=[(0, 0), (0, 4), (L / 2, 4), (L / 2, 0)] * 2, col=True)
    for z in (-L / 2, L / 2): P.poly([(-W / 2, H, z), (W / 2, H, z), (0, H + 6, z)], [(0, 1, 2) if z > 0 else (2, 1, 0), (2, 1, 0) if z > 0 else (0, 1, 2)], w, t, col=True)
    arch(P, 0, 0, L / 2, W, H + .1, .9, 4.4, 6.4, w, t)
    for s in (-1, 1):
        x = s * (W / 2 + 1.4); z = L / 2 + .6; P.box((4, 13, 4), (x, 6.5, z), w, t, col=True)
        for y in (.4, 6.2, 12.9): P.box((4.4, .6, 4.4), (x, y, z), 'marble', IVORY)
        glass(P, x, 9.4, z + 1.75, 1.2, 3.6, 0, 3 + s, depth=.5); P.lathe([(2.4, 0), (2.5, .5), (1.5, .9), (1.4, 1.4), (2.0, 2.2), (2.25, 3.4), (1.9, 5.0), (1.0, 6.6), (.35, 7.5), (.35, 7.6), (.6, 8.0), (.35, 8.4), (0, 8.5)], (x, 13, z), 'marble', IVORY, 28, .35, col=True); P.box((.30, 2.9, 4.4), (x + 1.35, 17.3, z), 'flat', (.16, .12, .22), rz=-34)
    P.box((3.6, .5, 2.4), (0, .3, -L / 2 + 3), 'marble', IVORY, bevel=.05, col=True); P.box((2.4, 1.1, 1.0), (0, 1.0, -L / 2 + 3), 'marble', IVORY, bevel=.04, col=True)
    for i in range(4):
        for s in (-1, 1): P.prop('Bench', s * 1.9, .1, 5.5 - i * 2.4, 180, 1.05)
    P.ramp(5, 0, L / 2 + 5.0, -.6, L / 2 + 1.4, .06)
    for i in range(4): P.box((6 - .2 * i, .25, .8), (0, -.45 + .17 * i, L / 2 + 4.2 - .8 * i), 'marble', IVORY)


def glass(P, x, y, z, w, h, ry, seed, rose=False, depth=1.0):
    """Leaded window: small glowing panes in a pointed frame."""
    r = math.radians(ry); cols, rows = max(3, round(w / .45)), max(5, round(h / .5)); pal = [(.95, .25, .35), (.25, .5, 1), (1, .75, .2), (.35, .85, .5), (.75, .3, .95), (.2, .8, .95)]
    for side in (-1, 1):
        d = side * depth * .5 + side * .03; vs, fs, tint = [], [], []
        for i in range(rows):
            for j in range(cols):
                a, b = (j + .5) / cols * 2 - 1, (i + .5) / rows
                if rose:
                    if a * a + (b * 2 - 1) ** 2 > 1.0: continue
                elif b > .7 and abs(a) > math.sqrt(max(0, 1 - ((b - .7) / .3) ** 2)) + .08: continue
                u, v = a * w / 2, (b - .5) * h; pw, ph = w / cols * .44, h / rows * .44; c = pal[(i * 7 + j * 3 + seed * 5 + (i * j) % 4) % 6]
                pts = [(u - pw, v - ph), (u + pw, v - ph), (u + pw, v + ph), (u - pw, v + ph)]; pts = pts if side > 0 else pts[::-1]
                P.poly([(p[0], p[1], d) for p in pts], [(0, 1, 2, 3)], 'flat', c, glow=.75, at=(x, y, z), ry=ry)
        P.box((w + .25, .16, .16), (x + math.sin(r) * d, y - h / 2 - .08, z + math.cos(r) * d), 'marble', IVORY, ry)
        for s in (-1, 1): P.box((.16, h * (.72 if not rose else .5), .16), (x + math.sin(r) * d + math.cos(r) * s * (w / 2 + .06), y - h * (.14 if not rose else 0), z + math.cos(r) * d - math.sin(r) * s * (w / 2 + .06)), 'marble', IVORY, ry)


def arch(P, x, y, z, W, H, T, ow, oh, layer, tint, ry=0.0, uv=.5, trim=True, seg=10):
    """Wall with an arched opening."""
    r = ow / 2; spring = oh - r; pts = [(r, 0)] + [(math.cos(math.pi * i / seg) * r, spring + math.sin(math.pi * i / seg) * r) for i in range(seg + 1)] + [(-r, 0)]
    out = [(W / 2, 0)] + [(W / 2, spring + (H - spring) * min(1, i / (seg * .3))) if i <= seg * .3 else ((W / 2 - W * (i - seg * .3) / (seg * .4)), H) if i < seg * .7 else (-W / 2, H - (H - spring) * min(1, (i - seg * .7) / (seg * .3))) for i in range(seg + 1)] + [(-W / 2, 0)]
    n = len(pts); vs = [(a, b, T / 2) for a, b in pts] + [(a, b, T / 2) for a, b in out] + [(a, b, -T / 2) for a, b in pts] + [(a, b, -T / 2) for a, b in out]; fs = []
    for i in range(n - 1):
        fs += [(i, n + i, n + i + 1, i + 1), (2 * n + i + 1, 3 * n + i + 1, 3 * n + i, 2 * n + i), (i + 1, 2 * n + i + 1, 2 * n + i, i), (n + i, 3 * n + i, 3 * n + i + 1, n + i + 1)]
    P.poly(vs, fs, layer, tint, uv, at=(x, y, z), ry=ry, col=True)
    if trim:
        q = math.radians(ry)
        for i in range(seg + 1):
            a = math.pi * i / seg; u, v = math.cos(a) * (r + .22), spring + math.sin(a) * (r + .22); P.box((.5, 2 * math.pi * r / seg / 2 * 1.02, T + .3), (x + math.cos(q) * u, y + v, z - math.sin(q) * u), 'marble', IVORY if tint != DARK else (.5, .46, .58), ry, rz=math.degrees(a), bevel=.03)


@prefab
def palace(P):
    """Domed rotunda for the queen: eight columns, a coronet and a sunken dance floor."""
    P.lathe([(0, .5), (10.4, .5), (10.4, .25), (11.2, .25), (11.2, 0), (12, 0), (12, -3)], (0, 0, 0), 'marble', WHITE, 48, .3, col=False); P.lathe([(0, .53), (8.4, .53)], (0, 0, 0), 'checker', WHITE, 48, .25); P.lathe([(0, .5), (10.3, .5), (12.6, -.1), (12.6, -3)], (0, 0, 0), 'flat', WHITE, 32, col=True); o = P.parts.pop(); bpy.data.objects.remove(o)
    for k in range(10):
        a = math.tau * k / 10; x, z = math.sin(a) * 9.2, math.cos(a) * 9.2; P.lathe([(1.05, 0), (1.05, .4), (.8, .7), (.62, 1.0), (.56, 6.0), (.7, 6.5), (.98, 6.9), (.98, 7.3)], (x, .5, z), 'marble', WHITE, 18, .4, col=True); P.lathe([(.60, 1.02), (.66, 1.1), (.60, 1.2)], (x, .5, z), 'flat', GOLD, 18); P.lathe([(.60, 5.95), (.68, 6.05), (.62, 6.2)], (x, .5, z), 'flat', GOLD, 18)
    P.lathe([(8.3, 7.8), (10.3, 7.8), (10.3, 8.7), (10.6, 8.9), (10.6, 9.3), (9.2, 9.4), (8.9, 11.0), (7.9, 13.0), (6.0, 14.9), (3.4, 16.1), (1.6, 16.5), (1.6, 16.2), (3.2, 15.8), (5.7, 14.6), (7.5, 12.8), (8.5, 10.9), (8.3, 9.0), (8.3, 7.8)], (0, 0, 0), 'marble', WHITE, 48, .3, col=True)
    P.lathe([(10.3, 8.05), (10.38, 8.15), (10.38, 8.35), (10.3, 8.45)], (0, 0, 0), 'flat', GOLD, 48); P.lathe([(9.05, 10.1), (9.16, 10.3), (8.95, 10.7)], (0, 0, 0), 'flat', GOLD, 48)
    for k in range(12):
        a = math.tau * k / 12; P.lathe([(.34, 0), (.38, .5), (.22, 1.5), (.36, 1.9), (0, 2.3)], (math.sin(a) * 9.9, 9.3, math.cos(a) * 9.9), 'flat', GOLD, 10)
    P.lathe([(1.5, 0), (1.7, .3), (.9, .8), (.7, 1.5), (1.3, 2.2), (1.7, 3.2), (1.2, 3.3), (0, 2.9)], (0, 16.3, 0), 'flat', GOLD, 24); P.lathe([(0, 0), (.6, .3), (.75, .8), (.5, 1.3), (0, 1.5)], (0, 19.2, 0), 'flat', (1, .55, .95), 18, glow=.9)
    for k in range(5):
        a = math.tau * (k * 2 + .5) / 10; x, z = math.sin(a) * 9.35, math.cos(a) * 9.35; P.box((3.4, 3.6, .06), (x, 6.0, z), 'flat', PURPLE, math.degrees(a)); P.box((3.5, .18, .1), (x, 4.2, z), 'flat', GOLD, math.degrees(a))


@prefab
def throne_court(P):
    """The final board: an 8x8 arena, 4.5 m to a square, with a throne on the back rank."""
    S = 36; P.box((S + 6, 3, S + 6), (0, -1.5, 0), 'unevenbrick', DARK, col=True)
    for i in range(8):
        for j in range(8): P.box((4.5, .12, 4.5), ((i - 3.5) * 4.5, .05, (j - 3.5) * 4.5), 'marble', (.93, .90, .84) if (i + j) % 2 else (.13, .11, .17), uv=.22)
    P.box((S + 1.2, .3, .6), (0, .05, S / 2 + .3), 'flat', GOLD); P.box((S + 1.2, .3, .6), (0, .05, -S / 2 - .3), 'flat', GOLD)
    for s in (-1, 1):
        P.box((.6, .3, S + 1.2), (s * (S / 2 + .3), .05, 0), 'flat', GOLD)
        for i in range(5):
            z = -S / 2 + 1 + i * 8.5; x = s * (S / 2 + 1.9); P.lathe([(1.5, 0), (1.5, .6), (1.1, 1.0), (.85, 1.5), (.78, 8.0), (1.0, 8.8), (1.45, 9.3), (1.45, 9.9)], (x, 0, z), 'unevenbrick', DARK, 18, .5, col=True); P.merlons(1.5, .4, 9.8, .7, 6, 'unevenbrick', DARK, at=(x, 0, z), col=False); P.lathe([(0, 0), (.45, .1), (.35, .8), (.12, 1.5), (0, 1.9)], (x, 10.0, z), 'flat', (.75, .25, 1), 10, glow=1.0)
            if i < 4: P.box((.7, 1.0, 7.0), (x + s * .5, 9.3, z + 4.25), 'unevenbrick', DARK); P.box((.08, 4.6, 2.6), (x - s * .1, 6.6, z + 4.25), 'flat', (.30, .05, .12)); P.box((.1, .18, 2.7), (x - s * .1, 4.3, z + 4.25), 'flat', GOLD)
    for i in range(4): P.box((12 - i * 1.6, .45, 6 - i * 1.0), (0, .22 + i * .45, -S / 2 - 1.2 - i * .3), 'marble', (.30, .27, .36), bevel=.04)
    P.ramp(9, 0, -S / 2 + 3.4, .05, -S / 2 - .2, 1.8); P.cbox((7.2, 1.8, 3.2), (0, .9, -S / 2 - 2))
    z = -S / 2 - 2.2; P.box((2.6, .9, 1.8), (0, 2.25, z), 'marble', (.16, .13, .2), bevel=.05, col=True); P.box((2.6, 5.4, .5), (0, 4.6, z - .9), 'marble', (.16, .13, .2), bevel=.05, col=True)
    for s in (-1, 1): P.box((.4, 1.0, 1.8), (s * 1.3, 3.0, z), 'marble', (.16, .13, .2), bevel=.05); P.lathe([(0, 0), (.3, 0), (.32, .15), (.18, .4), (.14, 1.0), (.3, 1.2), (.12, 1.45), (0, 1.6)], (s * 1.3, 7.2, z - .9), 'flat', GOLD, 12)
    P.box((1.9, 3.4, .1), (0, 4.6, z - .62), 'flat', (.45, .07, .14)); P.box((.35, 1.5, .4), (0, 8.2, z - .9), 'flat', GOLD); P.box((1.2, .35, .4), (0, 8.4, z - .9), 'flat', GOLD)
    P.box((S + 6, 11, 1.6), (0, 5.5, -S / 2 - 5.6), 'unevenbrick', DARK, col=True)
    for i in range(11): P.box((2.2, 1.4, 1.6), (-S / 2 - 2 + i * 4.0, 11.7, -S / 2 - 5.6), 'unevenbrick', DARK)
    glass(P, 0, 9.0, -S / 2 - 5.6, 5.4, 5.4, 0, 2, True, 1.6)
    for s in (-1, 1): glass(P, s * 9, 6.2, -S / 2 - 5.6, 2.2, 6.4, 0, 4, False, 1.6)


# ------------------------------------------------------------------ fortifications
def fort(P, tint, trim): return tint, trim
def wall_part(P, tint, trim):
    P.box((12, 8, 2.2), (0, 2, 0), 'unevenbrick', tint, col=True); P.box((12, .45, 3.0), (0, 5.9, 0), 'marble', trim, col=True)
    for i in range(6): P.box((1.15, 1.25, .5), (-5 + 2 * i, 6.7, 1.2), 'unevenbrick', tint, bevel=.04, col=True)
    for x in (-6, 0): P.box((1.4, 7.4, 3.0), (x + 0, 1.6, .2), 'unevenbrick', tint)
def gate_part(P, tint, trim):
    arch(P, 0, 0, 0, 8, 6.1, 2.2, 4.6, 5.0, 'unevenbrick', tint); P.box((8, .45, 3.0), (0, 5.9, 0), 'marble', trim, col=True)
    for i in range(3): P.box((1.15, 1.25, .5), (-2 + 2 * i, 6.7, 1.2), 'unevenbrick', tint, bevel=.04, col=True)
    for s in (-1, 1):
        x = s * 5.2; P.lathe([(2.3, -3), (2.3, .5), (2.0, .9), (1.85, 1.4), (1.78, 7.6), (2.1, 8.4), (2.4, 8.8), (2.4, 9.8), (2.1, 9.8), (2.1, 9.5), (0, 9.5)], (x, 0, 0), 'unevenbrick', tint, 24, .5, col=True); P.merlons(2.4, .45, 9.75, .9, 6, 'unevenbrick', tint, at=(x, 0, 0), col=False)
        P.box((.08, 3.4, 1.3), (s * 5.2, 5.6, 1.98), 'flat', RED if tint == DARK else BLUE, 90); P.box((.1, .14, 1.4), (s * 5.2, 3.9, 2.0), 'flat', GOLD, 90)
def bastion_part(P, tint, trim):
    r, h = 4.2, 9; P.lathe(tower_profile(r, h), (0, 0, 0), 'unevenbrick', tint, 32, .5, col=True, deg=30); P.merlons(r * 1.22, .6, h + .1, 1.2, 8, 'unevenbrick', tint)
    P.lathe([(r * 1.0, 5.7), (r * 1.07, 5.8), (r * 1.07, 6.1), (r * 1.0, 6.2)], (0, 0, 0), 'marble', trim, 32)
    for k in range(5): a = k * 1.256; P.box((.45, 1.3, .3), (math.sin(a) * r * .95, 4.6, math.cos(a) * r * .95), 'flat', (1, .66, .3) if tint != DARK else (.8, .35, 1), math.degrees(a), glow=.6)
def steps_part(P, tint, trim):
    n = 18
    for i in range(n): h = 6.1 * (i + 1) / n; P.box((2.4, h + 2, .5), (0, h / 2 - 1, 4.2 - i * .5), 'unevenbrick' if i % 6 else 'marble', tint if i % 6 else trim)
    P.ramp(2.4, 0, 4.6, 0, -4.6, 6.12); P.cbox((2.4, 5.6, .3), (0, 2.8, -4.6))
    for s in (-1, 1): P.cpoly([(s * 1.2, 0, 4.4), (s * 1.2, 0, -4.6), (s * 1.2, 6.1, -4.6)], [(0, 1, 2)])
for nm, tint, trim in (('w', IVORY, (.98, .95, .88)), ('b', DARK, (.5, .46, .58))):
    for part in ('wall', 'gate', 'bastion', 'steps'):
        DEFS[f'{part}_{nm}'] = (lambda f, a, b: lambda P: f(P, a, b))(globals()[part + '_part'], tint, trim)


# ------------------------------------------------------------------ bridges, camps, small things
@prefab
def bridge(P):
    L, w = 30, 5.2; hgt = lambda t: 1.9 * (1 - (2 * t - 1) ** 2); n = 14; vs, fs = [], []
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n; z0, z1 = (t0 - .5) * L, (t1 - .5) * L; y0, y1 = hgt(t0), hgt(t1); a = math.degrees(math.atan2(y1 - y0, z1 - z0)); m = (0, (y0 + y1) / 2 - .3, (z0 + z1) / 2)
        P.box((w, .6, math.hypot(z1 - z0, y1 - y0) + .04), m, 'brick', STONE, rx=a, col=True)
        for s in (-1, 1):
            P.box((.45, .95, math.hypot(z1 - z0, y1 - y0) + .04), (s * (w / 2 - .1), m[1] + .7, m[2]), 'unevenbrick', IVORY, rx=a, col=True); P.box((.65, .2, math.hypot(z1 - z0, y1 - y0) + .04), (s * (w / 2 - .1), m[1] + 1.25, m[2]), 'marble', IVORY, rx=a)
    for s in (-1, 1): P.lathe([(.42, -.4), (.42, .9), (.3, 1.1), (.22, 1.4), (.34, 1.5), (.22, 1.6), (.1, 1.65)], (s * 2.5, 1.6, 0), 'marble', IVORY, 16); P.lathe([(0, 0), (.24, .08), (.33, .32), (.24, .56), (0, .64)], (s * 2.5, 3.2, 0), 'marble', IVORY, 16)
    for z in (-7.5, 0, 7.5): P.box((w - .6, 9, 1.6), (0, -3.4 + (.6 if z else 0), z), 'unevenbrick', STONE)
    for z in (-11.3, -3.75, 3.75, 11.3):
        r = 2.9; vs = []; m = 8
        for i in range(m + 1): a = math.pi * i / m; vs += [(-w / 2 + .3, -1.6 + math.sin(a) * r * .75, z + math.cos(a) * r), (w / 2 - .3, -1.6 + math.sin(a) * r * .75, z + math.cos(a) * r)]
        P.poly(vs, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(m)] + [(2 * i + 2, 2 * i + 3, 2 * i + 1, 2 * i) for i in range(m)], 'brick', STONE)


@prefab
def dock(P):
    for i in range(14): P.box((3.4, .14, .78), (0, .02 + .01 * (i % 2), -5.4 + i * .84), 'woodtrim', (.92, .88, .84), strip=WOOD_L, uv=.35)
    for s in (-1, 1):
        P.box((.2, .22, 11.6), (s * 1.3, -.18, 0), 'woodtrim', strip=WOOD_D)
        for z in (-5.2, -1.7, 1.8, 5.3): P.lathe([(.17, -5), (.17, .75), (.2, .8), (.12, .95), (0, .98)], (s * 1.62, 0, z), 'woodtrim', (.8, .7, .62), 10, .4)
    P.cbox((3.4, .3, 11.8), (0, -.06, .06))


@prefab
def boat(P):
    n = 9; L = 4.4; vs, fs = [], []
    for i in range(n):
        t = i / (n - 1) * 2 - 1; w = .82 * (1 - abs(t) ** 2.6) + .03; lift = .32 * t * t
        for x, y in ((-w, .62 + lift), (-w * .82, .22 + lift * .8), (0, .0 + lift * .6), (w * .82, .22 + lift * .8), (w, .62 + lift)): vs.append((x, y, t * L / 2))
    for i in range(n - 1):
        for j in range(4): a = i * 5 + j; fs += [(a, a + 5, a + 6, a + 1), (a + 1, a + 6, a + 5, a)]
    P.poly(vs, fs, 'woodtrim', (.95, .88, .8), uv=.14, col=True, uvs=[((i // 5) * .28, .72 + (i % 5) * .06) for i in range(len(vs))])
    for z in (-.9, .5): P.box((1.4, .07, .3), (0, .45, z), 'woodtrim', strip=WOOD_L)
    P.box((.07, .07, 2.6), (.5, .62, .2), 'woodtrim', strip=WOOD_D, rx=6)


@prefab
def shrine(P):
    """Puzzle board. One tile is one metre; the board is centred on the origin."""
    P.box((10.4, 2.4, 10.4), (0, -1.0, 0), 'marble', (.80, .78, .84), uv=.3, bevel=.06, col=True); P.box((8.5, .12, 8.5), (0, .22, 0), 'flat', GOLD)
    for i in range(8):
        for j in range(8): P.box((.985, .12, .985), (i - 3.5, .25, j - 3.5), 'marble', (.95, .92, .86) if (i + j) % 2 else (.15, .13, .2), uv=.4)
    for sx in (-1, 1):
        for sz in (-1, 1): P.lathe([(.5, 0), (.5, .3), (.34, .5), (.26, .8), (.22, 2.4), (.34, 2.7), (.5, 2.9), (.5, 3.05)], (sx * 4.75, .2, sz * 4.75), 'marble', IVORY, 14, col=True); P.lathe([(0, 0), (.26, .15), (.3, .5), (.18, .85), (0, 1.0)], (sx * 4.75, 3.25, sz * 4.75), 'flat', (.45, .85, 1), 10, glow=1.0)
    for ry in (0, 90, 180, 270): r = math.radians(ry); P.box((3, .3, .8), (math.sin(r) * 5.5, -.05, math.cos(r) * 5.5), 'marble', IVORY, ry); P.ramp(3, 0, 6.2, -.3, 5.1, .22, ry)


@prefab
def tent(P):
    w, l, h = 3.4, 4.2, 2.6
    for s in (-1, 1):
        for i in range(4):
            z0, z1 = -l / 2 + l * i / 4, -l / 2 + l * (i + 1) / 4; q = [(s * w / 2, 0, z0), (s * w / 2, 0, z1), (0, h, z1), (0, h, z0)]; q = q if s > 0 else q[::-1]; c = (.16, .13, .18) if i % 2 else (.62, .12, .16); P.poly(q, [(0, 1, 2, 3)], 'flat', c); P.poly([(x * .97, y - .03, z) for x, y, z in q][::-1], [(0, 1, 2, 3)], 'flat', tuple(k * .6 for k in c))
        P.cpoly([(s * w / 2, 0, -l / 2), (s * w / 2, 0, l / 2), (0, h, l / 2), (0, h, -l / 2)], [(0, 1, 2, 3)])
    P.poly([(-w / 2, 0, -l / 2), (w / 2, 0, -l / 2), (0, h, -l / 2)], [(0, 1, 2), (2, 1, 0)], 'flat', (.2, .16, .22), col=True)
    for z in (-l / 2, l / 2): P.box((.1, 3.0, .1), (0, 1.5, z), 'woodtrim', strip=WOOD_D)
    P.box((.1, .1, l + .4), (0, h + .02, 0), 'woodtrim', strip=WOOD_D); P.lathe([(0, 0), (.09, .04), (.12, .13), (.09, .22), (0, .26)], (0, 2.98, l / 2), 'flat', GOLD, 10); P.box((1.0, .16, 2.2), (.7, .08, -.6), 'propcloth', (.8, .5, .45))


@prefab
def watchtower(P):
    for sx in (-1, 1):
        for sz in (-1, 1): P.box((.24, 6.6, .24), (sx * 1.6, 3.3 - .6, sz * 1.6), 'woodtrim', strip=WOOD_D, col=True)
    P.box((4, .2, 4), (0, 4.0, 0), 'woodtrim', strip=WOOD_L, col=True)
    for ry in (0, 90, 270): r = math.radians(ry); P.box((4, .14, .12), (math.sin(r) * 1.9, 5.0, math.cos(r) * 1.9), 'woodtrim', ry=ry, strip=WOOD_L); P.box((4, .5, .1), (math.sin(r) * 1.9, 4.4, math.cos(r) * 1.9), 'woodtrim', ry=ry, strip=WOOD_D); P.cbox((4, 1.1, .12), (math.sin(r) * 1.9, 4.6, math.cos(r) * 1.9), ry)
    for i in range(12): P.box((1.5, .1, .5), (0, .33 * (i + 1) - .06, -7.0 + i * .45), 'woodtrim', strip=WOOD_L)
    for s in (-1, 1): P.box((.12, .2, 6.9), (s * .7, 1.95, -4.5), 'woodtrim', strip=WOOD_D, rx=-36.5 if False else 36.3)
    P.ramp(1.6, 0, -7.4, 0, -1.9, 4.1); P.poly([(-2.3, 6.2, -2.3), (2.3, 6.2, -2.3), (2.3, 6.2, 2.3), (-2.3, 6.2, 2.3), (0, 7.9, 0)], [(0, 4, 1), (1, 4, 2), (2, 4, 3), (3, 4, 0), (0, 1, 2, 3)], 'flat', (.62, .12, .16))


@prefab
def palisade(P):
    for i in range(9): h = 2.5 + .3 * ((i * 7) % 3) / 2; P.lathe([(.23, -1), (.23, h), (0, h + .45)], (-2 + i * .5, 0, .04 * ((i * 5) % 3 - 1)), 'bark', (.95, .85, .78), 8, .5)
    P.box((4.4, .16, .12), (0, 1.7, .26), 'woodtrim', strip=WOOD_D); P.box((4.4, .16, .12), (0, .7, .26), 'woodtrim', strip=WOOD_D); P.cbox((4.4, 3, .5), (0, 1.5, 0))


@prefab
def lamp(P):
    P.lathe([(.28, -.3), (.28, .15), (.16, .3), (.09, .5), (.065, 2.7), (.12, 2.8), (.05, 2.9)], (0, 0, 0), 'flat', (.16, .15, .19), 12); P.lathe([(.10, 0), (.20, .08), (.23, .42), (.10, .5)], (0, 2.9, 0), 'flat', (1, .78, .42), 10, glow=1.0); P.lathe([(.28, 0), (.12, .16), (.05, .22), (.09, .3), (0, .4)], (0, 3.36, 0), 'flat', (.16, .15, .19), 12); P.cbox((.2, 3.6, .2), (0, 1.8, 0))


@prefab
def signpost(P):
    P.box((.16, 2.9, .16), (0, 1.2, 0), 'woodtrim', strip=WOOD_D, col=True)
    for y, ry, s in ((2.3, 20, 1), (1.85, -35, -1), (1.4, 70, 1)):
        r = math.radians(ry); P.box((1.3, .32, .07), (math.cos(r) * .45 * s, y, -math.sin(r) * .45 * s), 'woodtrim', ry=ry, strip=WOOD_L, bevel=.02)
    P.lathe([(0, 0), (.13, 0), (.13, .04), (.05, .12), (.08, .15), (.05, .18)], (0, 2.62, 0), 'marble', IVORY, 12); P.lathe([(0, 0), (.09, .04), (.1, .1), (.07, .17), (0, .2)], (0, 2.8, 0), 'marble', IVORY, 12)


def banner(P, cloth, trim):
    P.lathe([(.2, -.3), (.2, .1), (.08, .2), (.06, 5.4), (.1, 5.5), (0, 5.9)], (0, 0, 0), 'woodtrim', (.7, .6, .55), 10); P.box((1.6, .08, .08), (0, 5.2, .1), 'woodtrim', strip=WOOD_D); n = 6
    vs = [((j / 4 - .5) * 1.4, 5.15 - 3.4 * i / n - (.5 * (1 - abs(j / 2 - 1)) if i == n else 0), .12 + .06 * math.sin(i * 1.1 + j)) for i in range(n + 1) for j in range(5)]
    P.poly(vs, [(i * 5 + j, (i + 1) * 5 + j, (i + 1) * 5 + j + 1, i * 5 + j + 1) for i in range(n) for j in range(4)] + [(i * 5 + j + 1, (i + 1) * 5 + j + 1, (i + 1) * 5 + j, i * 5 + j) for i in range(n) for j in range(4)], 'flat', cloth, smooth=True)
    for z in (.21, .02): P.box((.62, .62, .02), (0, 3.9, z), 'flat', trim, rz=45); 
    P.cbox((.2, 5.5, .2), (0, 2.7, 0))
DEFS['banner_w'] = lambda P: banner(P, (.93, .90, .82), BLUE); DEFS['banner_b'] = lambda P: banner(P, (.13, .11, .16), RED)


@prefab
def fountain(P):
    P.lathe([(3.4, -.5), (3.4, .55), (3.1, .7), (2.9, .7), (2.9, .2), (0, .2)], (0, 0, 0), 'marble', IVORY, 32, .4, col=True); P.lathe([(0, .5), (2.9, .5)], (0, 0, 0), 'flat', (.25, .62, .85), 32, glow=.25); P.lathe([(.7, .2), (.5, .8), (.32, 1.4), (.4, 1.8), (1.5, 2.2), (1.55, 2.35), (1.35, 2.35), (0, 2.1)], (0, 0, 0), 'marble', IVORY, 24, .4, col=True); P.lathe([(0, 2.28), (1.36, 2.28)], (0, 0, 0), 'flat', (.25, .62, .85), 24, glow=.25)
    P.lathe([(.42, 0), (.44, .12), (.2, .35), (.16, .8), (.32, .92), (.18, 1.0)], (0, 2.1, 0), 'marble', IVORY, 18); P.lathe([(0, 0), (.24, .08), (.33, .32), (.24, .56), (0, .64)], (0, 3.05, 0), 'marble', IVORY, 18)


@prefab
def well(P):
    P.lathe([(1.05, -1), (1.05, .8), (.78, .8), (.78, -1)], (0, 0, 0), 'unevenbrick', IVORY, 20, .6, col=True); P.lathe([(0, .3), (.78, .3)], (0, 0, 0), 'flat', (.1, .25, .32), 20)
    for s in (-1, 1): P.box((.14, 2.4, .14), (s * .95, 1.4, 0), 'woodtrim', strip=WOOD_D)
    for s in (-1, 1): P.box((2.6, .08, 1.0), (0, 2.75, s * .38), 'woodtrim', strip=WOOD_L, rx=38 * s)
    P.box((1.9, .1, .1), (0, 2.2, 0), 'woodtrim', strip=WOOD_D); P.prop('Bucket_Wooden_1', .1, 1.4, 0)


@prefab
def hedge(P):
    P.box((4, 1.3, 1.1), (0, .55, 0), 'flat', (.20, .40, .16), bevel=.18, col=True)
    for i in range(3): P.box((1.1, .5, 1.0), (-1.3 + i * 1.3, 1.3, .02 * i), 'flat', (.24, .46, .18), bevel=.18)


@prefab
def column_ruin(P):
    P.lathe([(.9, -.5), (.9, .35), (.65, .6), (.52, .9), (.48, 3.6), (0, 3.9)], (0, 0, 0), 'marble', (.9, .87, .82), 16, .4, col=True); P.lathe([(.48, 0), (.5, 2.2), (0, 2.3)], (1.7, .42, 1.0), 'marble', (.9, .87, .82), 14, .4, tilt=Matrix.Rotation(math.pi / 2, 4, 'Y'), col=True)


@prefab
def ruin_arch(P):
    arch(P, 0, 0, 0, 6.4, 5.4, 1.0, 3.2, 4.3, 'unevenbrick', IVORY); P.box((1.6, 1.0, 1.1), (3.6, .4, 1.2), 'unevenbrick', IVORY, 24, bevel=.05, col=True)


@prefab
def campfire(P):
    for i in range(9): a = math.tau * i / 9; P.kit(f'Prop_Brick{1 + i % 4}', math.sin(a) * .62, .06, math.cos(a) * .62, math.degrees(a) + 20 * i)
    for i in range(4): P.lathe([(.075, -.6), (.07, .6), (0, .62)], (0, .2, 0), 'bark', (.5, .4, .36), 8, .6, ry=45 * i, tilt=Matrix.Rotation(math.radians(72), 4, 'X'))


@prefab
def haybale(P): P.lathe([(0, -.6), (.68, -.6), (.75, -.5), (.75, .5), (.68, .6), (0, .6)], (0, .7, 0), 'flat', (.88, .70, .30), 18, tilt=Matrix.Rotation(math.pi / 2, 4, 'Y'), col=True)


@prefab
def airship(P):
    """Royale drop ship: a rook tower under a chequered balloon."""
    cols, rows = 16, 12
    prof = lambda t: (math.sin(math.pi * min(1, t * 1.02)) ** .72 * 7.2 * (1 - .22 * (1 - t)) , 6 + 15.5 * t); 
    for i in range(rows):
        for parity in (0, 1):
            vs, fs = [], []
            for j in range(cols):
                if (i + j) % 2 != parity: continue
                b = len(vs)
                for q in range(4):
                    a = math.tau * (j + (q in (1, 2)) * 1.0) / cols; r, y = prof((i + (q > 1)) / rows); vs.append((math.sin(a) * r, y, math.cos(a) * r))
                fs.append((b, b + 1, b + 2, b + 3))
            P.poly(vs, fs, 'flat', (.96, .93, .86) if parity else (.18, .22, .48), smooth=False)
    P.lathe([(2.6, -1), (2.6, -.6), (2.2, -.2), (2.0, .4), (2.0, 1.2), (2.3, 1.7), (2.55, 1.9), (2.55, 2.6), (2.25, 2.6), (2.25, .3), (0, .3)], (0, 0, 0), 'woodtrim', (1, .92, .84), 28, .35); P.merlons(2.55, .32, 2.55, .7, 8, 'woodtrim', (1, .92, .84), col=False)
    for k in range(8): a = math.tau * k / 8; P.poly([(math.sin(a) * 2.3 - .04, 2.6, math.cos(a) * 2.3), (math.sin(a) * 2.3 + .04, 2.6, math.cos(a) * 2.3), (math.sin(a) * 2.7 + .04, 7.6, math.cos(a) * 2.7), (math.sin(a) * 2.7 - .04, 7.6, math.cos(a) * 2.7)], [(0, 1, 2, 3), (3, 2, 1, 0)], 'flat', (.55, .42, .28))
    P.lathe([(.5, 0), (.6, .5), (.3, .9), (0, 1)], (0, 4.4, 0), 'flat', (1, .6, .2), 14, glow=1.0); P.box((.3, .3, 4.0), (0, .4, -3.6), 'woodtrim', strip=WOOD_D); P.box((.12, 2.4, 2.0), (0, 1.0, -5.4), 'flat', RED)


@prefab
def airdrop(P):
    P.box((1.7, 1.4, 1.7), (0, .7, 0), 'flat', (.22, .30, .62), bevel=.08, col=True)
    for s in (-1, 1):
        P.box((.16, 1.46, 1.76), (s * .5, .7, 0), 'flat', GOLD, bevel=.02); P.box((1.74, .16, 1.76), (0, .7 + s * .5, 0), 'flat', GOLD, bevel=.02)
    P.lathe([(0, 0), (.3, 0), (.3, .06), (.12, .2), (.08, .5), (.2, .56), (.1, .62)], (0, 1.42, 0), 'marble', IVORY, 14); P.lathe([(0, 0), (.16, .05), (.22, .2), (.16, .36), (0, .42)], (0, 2.0, 0), 'marble', IVORY, 14)


@prefab
def pedestal(P): P.lathe([(0, 1.2), (1.5, 1.2), (1.6, 1.0), (1.35, .8), (1.3, .35), (1.65, .2), (1.75, 0), (1.75, -1)], (0, 0, 0), 'marble', (.88, .85, .80), 28, .4, col=True)


@prefab
def crystal(P):
    for x, z, h, r, t in ((0, 0, 3.2, .55, 4), (.7, .2, 2.0, .38, 22), (-.6, .35, 1.7, .34, -24), (.1, -.7, 1.5, .3, 12), (-.3, .8, 1.1, .26, -10)): P.lathe([(r * .8, -.4), (r, h * .5), (r * .85, h * .72), (0, h)], (x, 0, z), 'flat', (.58, .28, .95), 6, glow=.55, deg=10, tilt=Matrix.Rotation(math.radians(t), 4, 'Y'))
    P.cbox((1.4, 2.4, 1.2), (0, 1.1, 0))


for piece in ('Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'):
    def statue(P, piece=piece):
        n = import_glb(os.path.join(RAW, 'chess_styl', 'x', 'GLTF', piece + '_White.glb')); o = next(x for x in n if x.type == 'MESH'); o.parent = None; apply_transform(o)
        for x in n:
            if x is not o: bpy.data.objects.remove(x, do_unlink=True)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
        for l in list(o.data.uv_layers): o.data.uv_layers.remove(l)
        o.data.uv_layers.new(name='UVMap'); decimate(o, min(1, 3000 / tris(o))); uv = o.data.uv_layers[0]
        for p in o.data.polygons:
            for li in p.loop_indices: c = o.data.vertices[o.data.loops[li].vertex_index].co; n_ = p.normal; uv.data[li].uv = (c.x * 3.2, c.z * 3.2) if abs(n_.y) > abs(n_.x) else (c.y * 3.2, c.z * 3.2)
        smooth_by_angle(o, 45); paint(o, 'marble', WHITE); P.add(o); c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c); decimate(c, .12); P.cmesh(c); bpy.data.objects.remove(c)
    DEFS[f'statue_{piece.lower()}'] = statue

# ------------------------------------------------------------------ single props (name: piece, scale, collision box)
SINGLES = dict(barrel=('Barrel', 1.15, (.7, 1.0, .7)), crate=('Crate_Wooden', 1, (1.05, 1.15, 1.1)), cart=('Stall_Cart_Empty', 1.1, (2.4, 1.1, 1.1)), stall=('Stall_Empty', 1.25, (2.2, 1.2, 1.1)), dummy=('Dummy', 1.05, None), anvil=('Anvil_Log', 1.1, (.8, 1, .8)), cauldron=('Cauldron', 1.2, (1, .9, 1)), weaponstand=('WeaponStand', 1.1, (1.3, 1, .8)),
               bench=('Bench', 1.1, (2.8, .55, .5)), table=('Table_Large', 1.05, (2.8, .85, 1.1)), applecrate=('FarmCrate_Apple', 1.2, None), carrotcrate=('FarmCrate_Carrot', 1.2, None), sack=('Bag', 1.2, (.6, .7, .6)), workbench=('Workbench', 1.1, (2, .95, 1)), vase=('Vase_2', 1.3, (.7, .6, .7)), chestbase=('Chest_Wood', 1.25, (1.6, .85, .95)),
               potion_mini=('Potion_1', 2.2, None), potion_big=('Potion_4', 2.4, None), potion_red=('Potion_2', 2.0, None), coin=('Coin', 9, None), coinpile=('Coin_Pile', 3.4, None), key=('Key_Gold', 6, None), scroll=('Scroll_1', 2.6, None), bucket=('Bucket_Wooden_1', 1.2, None), torch=('Torch_Metal', 1.4, None), cage=('Cage_Small', 1.5, None), chandelier=('Chandelier', 1.2, None), stool=('Stool', 1.1, None))
for nm, (piece, s, col) in SINGLES.items():
    def one(P, piece=piece, s=s, col=col):
        P.prop(piece, 0, 0, 0, 0, s)
        if col: P.cbox(col, (0, col[1] / 2, 0))
    DEFS[nm] = one
@prefab
def fence(P): P.kit('Prop_WoodenFence_Extension1', -1, 0, 0, 0, (1, 1.25, 1.2)); P.kit('Prop_WoodenFence_Extension2', 1, 0, 0, 0, (1, 1.25, 1.2)); P.cbox((4, 1.1, .16), (0, .55, 0))
@prefab
def wagon(P): P.kit('Prop_Wagon', 0, 0, 1.0, 0, 1.1); P.cbox((1.9, 1.2, 2.6), (0, .75, 1), 0)
@prefab
def ironfence(P): P.kit('Prop_MetalFence_Simple', 0, 0, 0, 0, (1.02, .7, 1)); P.cbox((2, 2, .14), (0, 1, 0))

# loot has to read from thirty metres away, so it gets its own bright shapes instead of the kit's dark glass
def flask(P, body, col, h):
    P.lathe(body, (0, 0, 0), 'flat', col, 20, glow=.38, deg=60); r = body[-1][0]; P.lathe([(r * 1.25, h - .03), (r * 1.3, h + .02), (r * 1.1, h + .06), (r * .9, h + .06)], (0, 0, 0), 'flat', (.95, .92, .84), 16); P.lathe([(r * .78, h), (r * .92, h + .16), (0, h + .17)], (0, 0, 0), 'flat', (.62, .40, .22), 12)
def potion_mini(P): flask(P, [(0, 0), (.13, 0), (.19, .05), (.21, .14), (.17, .24), (.08, .31), (.07, .36)], (.30, .80, 1.0), .36)
def potion_big(P): flask(P, [(0, 0), (.19, 0), (.27, .07), (.30, .19), (.26, .32), (.13, .42), (.10, .47), (.10, .56)], (.16, .42, 1.0), .56)
def potion_red(P): flask(P, [(0, 0), (.24, 0), (.27, .05), (.15, .36), (.09, .46), (.09, .58)], (.22, .95, .52), .58)
def coins(P, stacks):
    for x, z, n in stacks:
        for k in range(n): P.lathe([(0, 0), (.13, 0), (.145, .012), (.145, .038), (.13, .05), (.10, .05), (.095, .042), (0, .042)], (x + math.sin(k * 5 + x * 9) * .012, k * .052, z + math.cos(k * 7) * .012), 'flat', (1.0, .76, .20), 16, glow=.12, deg=25)
def coinpile(P): coins(P, ((0, 0, 7), (.27, .08, 4), (-.2, .22, 3), (.05, -.27, 5), (-.24, -.12, 2)))
def coin(P): P.lathe([(0, -.03), (.26, -.03), (.29, -.015), (.29, .015), (.26, .03), (.2, .03), (.19, .018), (0, .018)], (0, .3, 0), 'flat', (1.0, .76, .20), 22, glow=.15, deg=25, tilt=Matrix.Rotation(math.pi / 2, 4, 'X'))
DEFS.update(potion_mini=potion_mini, potion_big=potion_big, potion_red=potion_red, coinpile=coinpile, coin=coin)

# ------------------------------------------------------------------ player builds: 4 m cells, 3.2 m floors, checkered like a board
BUILD = dict(w=(('woodtrim', (1.12, 1.02, .86), WOOD_L), ('woodtrim', (.72, .58, .50), WOOD_D), ('woodtrim', (.92, .74, .58), WOOD_D)),
             s=(('brick', (1.12, 1.10, 1.06), None), ('brick', (.52, .52, .60), None), ('rocktrim', (1.0, .98, .95), None)),
             m=(('marble', (1.0, .97, .90), None), ('marble', (.20, .18, .26), None), ('flat', (.86, .60, .18), None)))
for key, (lt, dk, fr) in BUILD.items():
    def bx(P, size, at, st, **k): P.box(size, at, st[0], st[1], strip=st[2], uv=.45, **k)
    def wall(P, lt=lt, dk=dk, fr=fr):
        for i in range(4):
            for j in range(3): bx(P, (.93, 1.0, .17), (-1.39 + i * .927, .60 + j * .99, 0), lt if (i + j) % 2 else dk)
        for y in (.06, 3.13): bx(P, (4, .16, .32), (0, y, 0), fr)
        for x in (-1.92, 1.92): bx(P, (.17, 3.2, .32), (x, 1.6, 0), fr)
    def floor(P, lt=lt, dk=dk, fr=fr):
        for i in range(4):
            for j in range(4): bx(P, (.93, .16, .93), (-1.39 + i * .927, -.09, -1.39 + j * .927), lt if (i + j) % 2 else dk)
        for q in (-1.93, 1.93): bx(P, (4, .24, .15), (0, -.12, q), fr); bx(P, (.15, .24, 4), (q, -.12, 0), fr)
    def ramp(P, lt=lt, dk=dk, fr=fr):
        n = 8; l = math.hypot(4, 3.2); a = math.degrees(math.atan2(3.2, 4))
        for j in range(n):
            for i in range(4): bx(P, (.93, .17, 4 / n + .10), (-1.39 + i * .927, 3.2 * (j + 1) / n - .13, 2 - 4 * (j + .5) / n), lt if (i + j) % 2 else dk)
        bx(P, (3.75, .10, l - .1), (0, 1.6 - .26, 0), fr, rx=a)
        for x in (-1.93, 1.93): bx(P, (.15, .40, l), (x, 1.6 - .06, 0), fr, rx=a)
    DEFS['bwall_' + key] = wall; DEFS['bfloor_' + key] = floor; DEFS['bramp_' + key] = ramp

# ------------------------------------------------------------------ masonry the rook conjures
def conj_tower(P):
    st = (1.10, 1.05, .96)
    P.lathe([(1.12, -1), (1.12, .22), (1.0, .42), (.88, .58), (.80, .95), (.76, 2.0), (.84, 2.28), (1.0, 2.46), (1.05, 2.56), (1.05, 2.92), (.72, 2.92), (.72, 2.72), (0, 2.72)], (0, 0, 0), 'unevenbrick', st, 24, .5)
    P.lathe([(1.0, .40), (1.06, .46), (1.0, .56), (.86, .60)], (0, 0, 0), 'marble', IVORY, 24, .5); P.lathe([(.80, 2.14), (.92, 2.20), (.94, 2.30), (.86, 2.36)], (0, 0, 0), 'marble', IVORY, 24, .5); P.merlons(1.06, .34, 2.86, .46, 6, 'unevenbrick', st, col=False)
def conj_rampart(P):
    st, lt, dk = (1.08, 1.03, .95), (1.0, .97, .90), (.20, .18, .26)
    P.box((7.4, 2.7, .66), (0, .75, 0), 'unevenbrick', st, uv=.45)
    for i in range(16): P.box((.47, .44, .74), (-3.525 + i * .47, 1.78, 0), 'marble', lt if i % 2 else dk, uv=.6)
    P.box((7.7, .16, .98), (0, 2.08, 0), 'rocktrim', (1.0, .98, .95), uv=.5)
    for k in range(-2, 3): P.box((.92, .72, .62), (k * 1.55, 2.5, 0), 'unevenbrick', st, uv=.45); P.box((1.02, .10, .74), (k * 1.55, 2.9, 0), 'rocktrim', (1.0, .98, .95), uv=.5)
    for s in (-1, 1):
        P.lathe([(.78, -1), (.78, .2), (.68, .36), (.60, .7), (.58, 2.5), (.70, 2.72), (.76, 2.8), (.76, 3.06), (.52, 3.06), (.52, 2.94), (0, 2.94)], (s * 4.0, 0, 0), 'unevenbrick', st, 18, .5); P.merlons(.77, .26, 3.02, .36, 5, 'unevenbrick', st, at=(s * 4.0, 0, 0), col=False)
DEFS.update(conj_tower=conj_tower, conj_rampart=conj_rampart)

for name, fn in DEFS.items():
    if ONLY and name not in ONLY: continue
    P = Prefab(name); fn(P); OUTS += P.build(ao=None if name in ('airship', 'windmill_blades', 'coin', 'key', 'scroll') or name.startswith('potion') else (.8, 1.4))
for o in OUTS:
    if o.name.endswith('_col'): continue
    o.data.materials.clear(); o.data.materials.append(bpy.data.materials.get('S') or bpy.data.materials.new('S'))
for o in OUTS:
    if o.name not in bpy.context.scene.collection.objects: bpy.context.scene.collection.objects.link(o)
export_glb(os.path.join(TMP, 'structures.glb'), OUTS); print('DONE', len(OUTS), os.path.getsize(os.path.join(TMP, 'structures.glb')))
