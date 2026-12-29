"""Lays the surface of gear and weapons out in a picture, hundreds of small pieces with as few pixels wasted as possible.

Blender's own packer leaves two thirds of the picture empty here. This one knows how large the picture is and keeps the
pieces exactly GAP pixels apart. Rings, such as the edge of a strap, and what is too long are cut into short straight pieces,
and all faces of a material that nobody can see (backs of pouches, undersides of straps) share one small patch.
"""
import math
import bpy
import numpy as np
from bpy_extras import mesh_utils
from mathutils.bvhtree import BVHTree

GAP, PATCH = 3, 24  # pixels between two pieces, and across the patch for hidden faces
FULL = .36  # a piece is cut in two as long as it fills less of its box than this


def hidden(me, others=(), rays=18, reach=.12, close=.012):
    """→ faces that are covered on all sides, so that next to no ray gets away from them, and those of them that lie right on something"""
    u, turn = (np.arange(rays) + .5) / rays, np.arange(rays) * 2.39996
    way = np.stack([np.sqrt(u) * np.cos(turn), np.sqrt(u) * np.sin(turn), np.sqrt(1 - u)], -1).tolist()
    trees = [BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons]), *others]
    out, lies = np.zeros(len(me.polygons), bool), np.zeros(len(me.polygons), bool)
    for p in me.polygons:
        n = p.normal
        if n.length < .5: continue
        t = n.orthogonal().normalized(); b = n.cross(t); c = p.center
        spots = [c] + [c.lerp(me.vertices[v].co, .8) for v in p.vertices]
        free, few = 0, .05 * rays * len(spots)
        for s in spots:
            o = s + n * .0012
            for x, y, z in way:
                d = t * x + b * y + n * z
                if not any(q.ray_cast(o, d, reach)[0] for q in trees):
                    free += 1
                    if free > few: break
            if free > few: break
        out[p.index] = free <= few
        lies[p.index] = free <= few and all(any(q.ray_cast(s + n * .0012, n, close)[0] for q in trees) for s in spots)
    return out, lies


def _upright(q):
    """the turn that makes a piece's box smallest, long side across"""
    p = np.unique(q, axis=0)
    if len(p) > 3:
        from scipy.spatial import ConvexHull, QhullError
        try: p = p[ConvexHull(p).vertices]
        except QhullError: pass
    e = np.roll(p, -1, 0) - p; e = e[np.linalg.norm(e, axis=1) > 1e-9]
    if not len(e): return np.eye(2)
    a = np.arctan2(e[:, 1], e[:, 0]); best = None
    for t in np.unique((a % (math.pi / 2)).round(4)):
        c, s = math.cos(t), math.sin(t); R = np.array(((c, -s), (s, c)))
        w, h = np.ptp(p @ R, axis=0)
        if best is None or w * h < best[0]: best = (w * h, R @ np.array(((0, 1), (-1, 0))) if h > w else R)
    return best[1]


def _place(sizes, W, H):
    """boxes (sorted, highest first) set down one by one where the skyline is lowest → corners, or None if one does not fit"""
    line, out = [(0, 0, W)], []  # x, height, width
    for w, h in sizes:
        best = None
        for i, (x, y, _) in enumerate(line):
            if x + w > W: break
            top, left, j, waste = y, w, i, 0
            while left > 0:
                if line[j][1] > top: waste += (line[j][1] - top) * (w - left); top = line[j][1]
                left -= line[j][2]; j += 1
            if top + h > H: continue
            s = (top + h, waste, x)
            if best is None or s < best[0]: best = (s, i, x, top)
        if best is None: return None
        _, i, x, y = best
        out.append((x, y))
        new, end = [(x, y + h, w)], x + w
        while i < len(line) and line[i][0] < end:
            a, b, c = line.pop(i)
            if a + c > end: line.insert(i, (end, b, a + c - end)); break
        line[i:i] = new
        k = max(0, i - 1)
        while k < len(line) - 1 and k <= i + 1:
            if line[k][1] == line[k + 1][1]: line[k] = (line[k][0], line[k][1], line[k][2] + line[k + 1][2]); line.pop(k + 1)
            else: k += 1
    return out


def _together(faces, me):
    """groups of faces that hang together"""
    at, group = {}, {f: f for f in faces}

    def root(f):
        while group[f] != f: group[f] = group[group[f]]; f = group[f]
        return f
    for f in faces:
        for e in me.polygons[f].edge_keys:
            if e in at: group[root(f)] = root(at[e])
            else: at[e] = f
    out = {}
    for f in faces: out.setdefault(root(f), []).append(f)
    return list(out.values())


def lay_out(me, unseen, W, H, these, layer='bake', finest=.0009):
    """turns, scales and packs these faces, which are cut into pieces already, for a picture of W by H pixels that each cover
    `finest` metres at least"""
    uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[layer].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2).astype(float)
    loops = [np.arange(p.loop_start, p.loop_start + p.loop_total) for p in me.polygons]
    flat = np.array([abs(float((uv[l, 0] * np.roll(uv[l, 1], -1) - uv[l, 1] * np.roll(uv[l, 0], -1)).sum())) / 2 for l in loops])
    area = np.array([p.area for p in me.polygons]); stuff = np.array([p.material_index for p in me.polygons])
    pieces, covered, long = [], [], .7 * W * max(finest, math.sqrt(area[these & ~unseen].sum() / (.6 * W * H)))
    todo = [list(f) for f in mesh_utils.mesh_linked_uv_islands(me) if these[f[0]]]
    while todo:
        faces = todo.pop(); l = np.concatenate([loops[f] for f in faces]); a, b = area[faces].sum(), flat[faces].sum()
        if a < 1e-10 or b < 1e-12: uv[l] = 0; continue
        q = uv[l] * math.sqrt(a / b); R = _upright(q); q = q @ R; low = q.min(0); q -= low; w, h = q.max(0)
        if unseen[faces].all(): covered.append((l, q, stuff[faces[0]])); continue
        if len(faces) > 1 and (a < FULL * w * h or w > long):
            # along its longer side, which leaves two or more pieces that each lie straighter
            x = np.array([(uv[loops[f]] @ R)[:, 0].mean() for f in faces]); m = np.median(x); one = x < m
            if one.any() and not one.all():
                some = np.array(faces); todo += _together(some[one].tolist(), me) + _together(some[~one].tolist(), me); continue
        pieces.append((l, q, stuff[faces[0]]))
    kinds = sorted({c[2] for c in covered}); size = np.array([p[1].max(0) for p in pieces] + [(0, 0)] * len(kinds)); kind = np.array([p[2] for p in pieces] + kinds)

    def boxes(d):
        s = np.ceil(size * d).astype(int) + 1; s[len(pieces):] = PATCH; return s + GAP

    def attempt(d):
        s = boxes(d); o = np.lexsort((-s[:, 0], kind, -s[:, 1]))
        r = _place(s[o].tolist(), W + GAP, H + GAP) if s[:, 0].max() <= W + GAP else None
        return r and dict(zip(o.tolist(), r))
    lo, hi, got = 0., 1 / finest, attempt(1 / finest)
    if got: lo = hi
    else:
        lo = math.sqrt(W * H / max(1e-9, size.prod(1).sum())) * .5
        got = attempt(lo)
        while not got: hi = lo; lo *= .8; got = attempt(lo)
        for _ in range(9):
            mid = (lo + hi) / 2 if hi < 1 / finest or lo * 1.35 > hi else lo * 1.35
            r = attempt(mid)
            if r: lo, got = mid, r
            else: hi = mid
    for i, (l, q, _) in enumerate(pieces): uv[l] = (q * lo + got[i] + .5) / (W, H)
    for l, q, k in covered: uv[l] = (q * min(lo, (PATCH - 1) / q.max()) + got[len(pieces) + kinds.index(k)] + .5) / (W, H)
    me.uv_layers[layer].data.foreach_set('uv', uv.astype(np.float32).ravel())
    return 1 / lo
