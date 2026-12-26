"""Turn the painted Quaternius outfit atlases into recolourable maps.

mask   RGB = cloth A, cloth B, leather (metal is what is left)
detail RGB = shading detail around mid grey, roughness, occlusion
normal     = tangent-space normal
Left half of each sheet is the Peasant atlas, right half the Ranger atlas.
"""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

RAW = os.environ['CHESSNITE_RAW']
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'characters')
os.makedirs(OUT, exist_ok=True)
T = os.path.join(RAW, 'outfits', 'tex')
S = 1024


def load(name):
    return np.asarray(Image.open(os.path.join(T, name)).convert('RGB').resize((S, S), Image.LANCZOS), np.float32) / 255


def hsv(a):
    mx, mn = a.max(-1), a.min(-1); d = mx - mn + 1e-6
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, d / (mx + 1e-6), mx


def blur(a, r):
    im = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def sheet(kind, region_src, paint_src, orm_src, normal_src):
    region, paint, orm = load(region_src), load(paint_src), load(orm_src)
    h, s, v = hsv(region)
    metal = orm[..., 2] > 0.5
    if kind == 'ranger':
        green = (h > 75) & (h < 175) & (s > 0.35)
        cloth_a = green & (blur(v, 5) > 0.215); cloth_b = green & ~cloth_a
    else:
        cloth_a = (v > 0.45) & (s < 0.36)
        tan = (h > 22) & (h < 50) & (s > 0.55) & (v > 0.30)
        cloth_b = ~cloth_a & ~tan
    cloth_a &= ~metal; cloth_b &= ~metal
    leather = ~(cloth_a | cloth_b | metal)
    # vote in a small window to remove speckles, then soften the seams by a pixel
    votes = np.stack([blur(c.astype(np.float32), 3.0) for c in (cloth_a, cloth_b, leather, metal * 1.6)], -1)
    win = votes.argmax(-1); win = np.where(metal, 3, win)
    mask = np.stack([blur((win == i).astype(np.float32), 0.8) for i in range(3)], -1)
    lum = paint @ np.array([0.3, 0.59, 0.11], np.float32)
    base = np.maximum(blur(lum, 26), 0.05)
    detail = np.clip(0.5 * (lum / base) ** 1.15, 0.12, 0.98)
    det = np.stack([detail, np.clip(orm[..., 1], 0.2, 1), np.clip(orm[..., 0], 0.3, 1)], -1)
    return mask, det, load(normal_src)


P = sheet('peasant', 'f_peasant_T_Peasant_BaseColor.png', 'm_peasant_T_Peasant_BaseColor.png',
          'm_peasant_T_Peasant_ORM.png', 'm_peasant_T_Peasant_Normal.png')
R = sheet('ranger', 'f_ranger_T_Ranger_BaseColor.png', 'm_ranger_T_Ranger_BaseColor.png',
          'm_ranger_T_Ranger_ORM.png', 'm_ranger_T_Ranger_Normal.png')
for i, (name, q) in enumerate([('outfit_mask', 88), ('outfit_detail', 86), ('outfit_normal', 88)]):
    im = Image.fromarray((np.concatenate([P[i], R[i]], 1) * 255).astype(np.uint8))
    im.save(os.path.join(OUT, name + '.webp'), quality=q, method=6)
    im.resize((1024, 512)).save(os.path.join(os.environ.get('CHESSNITE_TMP', '/tmp'), name + '.png'))
    print(name, os.path.getsize(os.path.join(OUT, name + '.webp')))
