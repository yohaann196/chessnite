"""
Turns the .npy sheets into pictures for the game: the four channels lie side by side in one grey picture.
Usage: python pack.py <folder with blast, puff, flame, bits .npy and holes.png> <public/assets/fx>
"""
import os, sys
import numpy as np
from PIL import Image

src, out = sys.argv[1:3]
for name in ('blast', 'puff', 'flame', 'bits'):
    p = os.path.join(src, name + '.npy')
    if not os.path.exists(p): print(name, 'missing'); continue
    f = np.load(p).astype(np.float32); n, h, w, _ = f.shape
    a = f[..., 3]
    # fade towards the edge of each picture, so that nothing is cut off
    e = np.minimum(np.arange(w), w - 1 - np.arange(w)) / (w * .07); e = np.clip(e, 0, 1); side = np.minimum(e[None, :], 1)
    up = np.clip(np.arange(h) / (h * .06), 0, 1)[:, None] * (1 if name in ('blast', 'flame') else np.clip((h - 1 - np.arange(h)) / (h * .06), 0, 1)[:, None])
    if name != 'bits': f = f * 1.; f[..., 3] = a * side * up; f[..., 1] = f[..., 1] * side * up if name != 'puff' else f[..., 1]
    g = np.zeros((8 * h, 8 * w, 4), np.float32)
    for i in range(64): g[(i // 8) * h:(i // 8 + 1) * h, (i % 8) * w:(i % 8 + 1) * w] = f[i]
    q = np.concatenate([np.concatenate([g[..., 0], g[..., 1]], 1), np.concatenate([g[..., 2], g[..., 3]], 1)], 0)
    im = Image.fromarray((np.clip(q, 0, 1) * 255 + .5).astype(np.uint8)); im.save(os.path.join(out, name + '.webp'), quality=82, method=6)
    print(name, im.size, os.path.getsize(os.path.join(out, name + '.webp')) // 1024, 'KB')
p = os.path.join(src, 'holes.png')
if os.path.exists(p): Image.open(p).save(os.path.join(out, 'holes.webp'), quality=88, method=6); print('holes', os.path.getsize(os.path.join(out, 'holes.webp')) // 1024, 'KB')
