"""Particle atlas: 8x8 cells of 128 px, one brightness channel. Kenney's CC0 Particle Pack plus a few drawn shapes.
    CHESSNITE_RAW=<packs> python tools/assets/build_fx.py"""
import json, math, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

K = os.environ['CHESSNITE_RAW'] + '/tex/kp/PNG/'; ROOT = os.path.join(os.path.dirname(__file__), '../..'); C = 128; cells = {}


def kenney(name, f, pad=4):
    im = Image.open(K + f + '.png').convert('RGBA'); a = np.asarray(im, np.float32) / 255; g = Image.fromarray((a[..., :3].max(-1) * a[..., 3] * 255).astype(np.uint8)); s = C - pad * 2; o = Image.new('L', (C, C), 0); o.paste(g.resize((s, s), Image.LANCZOS), (pad, pad)); cells[name] = o


for n, f in dict(spark='star_01', star='star_07', flare='star_09', ring='circle_02', ring2='circle_03', smoke='smoke_04', smoke2='smoke_07', smoke3='smoke_08', wisp='smoke_01', flame='flame_05', flame2='flame_06', fire='fire_01', muzzle='muzzle_02', magic='magic_03', rune='magic_02', twirl='twirl_02', slash='slash_03', dirt='dirt_01', dirt2='dirt_02', streak='trace_07', bolt='spark_05', zap='spark_02', zap2='spark_04', burst='scorch_01', heart='symbol_01', donut='smoke_10', aura='light_03', cross='star_08', tiles='window_04').items(): kenney(n, f)
B = 4; Z = C * B
def draw(name, fn, blur=1.0):
    im = Image.new('L', (Z, Z), 0); fn(ImageDraw.Draw(im)); cells[name] = im.filter(ImageFilter.GaussianBlur(blur * B)).resize((C, C), Image.LANCZOS)
def poly(pts, v=255): return lambda d: d.polygon([(x * Z, y * Z) for x, y in pts], fill=v)
y, x = np.mgrid[0:C, 0:C]; r = np.hypot(x - 63.5, y - 63.5) / 62; cells['glow'] = Image.fromarray((np.clip(1 - r, 0, 1) ** 2 * 255).astype(np.uint8)); cells['disc'] = Image.fromarray((np.clip((1 - r) * 12, 0, 1) * 255).astype(np.uint8))
cells['orb'] = Image.fromarray((np.clip(np.clip(1 - r, 0, 1) ** 1.4 * .75 + np.clip(1 - r * 2.4, 0, 1) * 1.2, 0, 1) * 255).astype(np.uint8))
draw('shard', poly([(.5, .05), (.68, .55), (.5, .95), (.34, .5)])); draw('tri', poly([(.5, .12), (.88, .84), (.12, .84)])); draw('square', poly([(.12, .12), (.88, .12), (.88, .88), (.12, .88)]), .5)
draw('leaf', poly([(.5 + math.sin(t / 20 * math.pi) * .24 * (1 if k == 0 else -1), .06 + (t if k == 0 else 20 - t) / 20 * .88) for k in (0, 1) for t in range(21)])); draw('coin', lambda d: (d.ellipse([Z * .08, Z * .08, Z * .92, Z * .92], fill=235), d.ellipse([Z * .17, Z * .17, Z * .83, Z * .83], fill=150), d.rectangle([Z * .44, Z * .28, Z * .56, Z * .72], fill=255)))
def flake(d):
    for k in range(6):
        a = k * math.pi / 3; e = lambda q, l, b=0: (Z * (.5 + math.sin(q) * l + math.sin(q + b) * 0), Z * (.5 + math.cos(q) * l)); d.line([(Z / 2, Z / 2), e(a, .44)], fill=255, width=Z // 18)
        for l in (.2, .32):
            for s in (-1, 1): p = e(a, l); d.line([p, (p[0] + math.sin(a + s) * Z * .12, p[1] + math.cos(a + s) * Z * .12)], fill=255, width=Z // 24)
draw('flake', flake); draw('drop', lambda d: (d.ellipse([Z * .28, Z * .44, Z * .72, Z * .88], fill=255), d.polygon([(Z * .5, Z * .08), (Z * .71, Z * .6), (Z * .29, Z * .6)], fill=255)))
draw('bubble', lambda d: (d.ellipse([Z * .08, Z * .08, Z * .92, Z * .92], outline=230, width=Z // 16), d.ellipse([Z * .24, Z * .2, Z * .42, Z * .38], fill=200)))
draw('hexagon', lambda d: d.polygon([(Z * (.5 + .44 * math.sin(k * math.pi / 3)), Z * (.5 + .44 * math.cos(k * math.pi / 3))) for k in range(6)], outline=255, width=Z // 12)); draw('ngon', lambda d: d.polygon([(Z * (.5 + .44 * math.sin(k * math.pi / 3)), Z * (.5 + .44 * math.cos(k * math.pi / 3))) for k in range(6)], fill=255))
draw('chip', poly([(.2, .3), (.55, .12), (.85, .42), (.7, .85), (.3, .8)])); draw('ell', lambda d: (d.rectangle([Z * .3, Z * .08, Z * .48, Z * .92], fill=255), d.rectangle([Z * .3, Z * .74, Z * .82, Z * .92], fill=255))); draw('puff', lambda d: [d.ellipse([Z * (a - s), Z * (b - s), Z * (a + s), Z * (b + s)], fill=v) for a, b, s, v in ((.5, .56, .3, 215), (.32, .55, .2, 200), (.68, .55, .2, 200), (.45, .36, .21, 245), (.62, .4, .17, 235))], 2.5)
DJ = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def glyph(name, ch, size=.84, font='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
    f = ImageFont.truetype(font, int(Z * size)); im = Image.new('L', (Z, Z), 0); d = ImageDraw.Draw(im); b = d.textbbox((0, 0), ch, font=f); d.text(((Z - b[2] - b[0]) / 2, (Z - b[3] - b[1]) / 2), ch, font=f, fill=255); cells[name] = im.resize((C, C), Image.LANCZOS)
for n, ch in zip(('pawn', 'knight', 'bishop', 'rook', 'queen', 'king'), '♟♞♝♜♛♚'): glyph(n, ch, 1.05)
glyph('note', '♪'); glyph('note2', '♫'); glyph('skull', '☠', 1.0); glyph('sun', '☀', 1.0); glyph('plus', '+', 1.2, DJ); glyph('blunder', '??', .72, DJ); glyph('brill', '!!', .8, DJ); glyph('check', '#', .9, DJ)
names = list(cells); assert len(names) <= 64, len(names); at = Image.new('L', (C * 8, C * 8), 0)
for i, n in enumerate(names): at.paste(cells[n], ((i % 8) * C, (i // 8) * C))
json.dump({n: i for i, n in enumerate(names)}, open(os.path.join(ROOT, 'src/data/sprites.json'), 'w')); p = os.path.join(ROOT, 'public/assets/fx/sprites.webp'); at.convert('RGB').save(p, quality=88, method=6); print(len(names), os.path.getsize(p))
