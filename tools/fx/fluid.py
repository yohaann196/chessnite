"""
Fire, smoke and dust as moving pictures: a small gas simulation, seen from the side.
Usage: python fluid.py <out folder> blast|puff|flame [cells]     (needs numpy, scipy, numba, pillow)
Writes <name>.npy, 64 frames of size x size x 4:
  blast, flame: light from the sky, fire, light from the right, cover        puff: light from above, right, left, cover
"""
import math, os, sys, time
from types import SimpleNamespace
import numpy as np
from numba import njit, prange
from scipy.fft import dctn, idctn, fft2, ifft2

F = np.float32


@njit(parallel=True, fastmath=True, cache=True)
def back(q, u, v, w, dt, ox, oy, oz, out):
    """value of q where each cell's air came from; velocities sit on the faces, ox.. = 0 on a face, .5 in the middle"""
    X, Y, Z = q.shape
    for i in prange(X):
        for j in range(Y):
            for k in range(Z):
                def at(a, di, dj, dk):
                    return a[(i + di) % X, min(max(j + dj, 0), Y - 1), (k + dk) % Z]
                if ox == 0:
                    uu = u[i, j, k]; vv = .25 * (at(v, 0, 0, 0) + at(v, -1, 0, 0) + at(v, 0, 1, 0) + at(v, -1, 1, 0)); ww = .25 * (at(w, 0, 0, 0) + at(w, -1, 0, 0) + at(w, 0, 0, 1) + at(w, -1, 0, 1))
                elif oy == 0:
                    vv = v[i, j, k]; uu = .25 * (at(u, 0, 0, 0) + at(u, 1, 0, 0) + at(u, 0, -1, 0) + at(u, 1, -1, 0)); ww = .25 * (at(w, 0, 0, 0) + at(w, 0, 0, 1) + at(w, 0, -1, 0) + at(w, 0, -1, 1))
                elif oz == 0:
                    ww = w[i, j, k]; uu = .25 * (at(u, 0, 0, 0) + at(u, 1, 0, 0) + at(u, 0, 0, -1) + at(u, 1, 0, -1)); vv = .25 * (at(v, 0, 0, 0) + at(v, 0, 1, 0) + at(v, 0, 0, -1) + at(v, 0, 1, -1))
                else:
                    uu = .5 * (at(u, 0, 0, 0) + at(u, 1, 0, 0)); vv = .5 * (at(v, 0, 0, 0) + at(v, 0, 1, 0)); ww = .5 * (at(w, 0, 0, 0) + at(w, 0, 0, 1))
                x = i - uu * dt; y = min(max(j - vv * dt, 0.), Y - 1.001); z = k - ww * dt
                a = int(math.floor(x)); b = int(y); c = int(math.floor(z)); fx = x - a; fy = y - b; fz = z - c
                a0 = a % X; a1 = (a + 1) % X; c0 = c % Z; c1 = (c + 1) % Z
                out[i, j, k] = ((q[a0, b, c0] * (1 - fx) + q[a1, b, c0] * fx) * (1 - fy) + (q[a0, b + 1, c0] * (1 - fx) + q[a1, b + 1, c0] * fx) * fy) * (1 - fz) + \
                               ((q[a0, b, c1] * (1 - fx) + q[a1, b, c1] * fx) * (1 - fy) + (q[a0, b + 1, c1] * (1 - fx) + q[a1, b + 1, c1] * fx) * fy) * fz


@njit(parallel=True, fastmath=True, cache=True)
def correct(q, f, b, out):
    """MacCormack: add back what the first pass smoothed away, without new extremes"""
    X, Y, Z = q.shape
    for i in prange(X):
        for j in range(Y):
            for k in range(Z):
                r = f[i, j, k] + .5 * (q[i, j, k] - b[i, j, k])
                lo = 1e9; hi = -1e9
                for di in (-1, 0, 1):
                    for dk in (-1, 0, 1):
                        for dj in (-1, 0, 1):
                            s = f[(i + di) % X, min(max(j + dj, 0), Y - 1), (k + dk) % Z]
                            lo = min(lo, s); hi = max(hi, s)
                out[i, j, k] = min(max(r, lo), hi)


class Gas:
    def __init__(s, X, Y, Z, seed=1):
        s.n = (X, Y, Z); s.rng = np.random.default_rng(seed)
        z = lambda: np.zeros(s.n, F)
        s.u, s.v, s.w, s.rho, s.T, s.fuel = z(), z(), z(), z(), z(), z()
        s.t1, s.t2, s.t3 = z(), z(), z()
        a = 2 * np.cos(2 * np.pi * np.arange(X) / X) - 2; c = 2 * np.cos(2 * np.pi * np.arange(Z) / Z) - 2; b = 2 * np.cos(np.pi * np.arange(Y) / Y) - 2
        s.lam = (a[:, None, None] + b[None, :, None] + c[None, None, :]).astype(F); s.lam[0, 0, 0] = 1
        gx, gy, gz = np.meshgrid(np.arange(X) + .5, np.arange(Y) + .5, np.arange(Z) + .5, indexing='ij')
        s.gx, s.gy, s.gz = gx.astype(F), gy.astype(F), gz.astype(F)
        # calm air near the sides
        e = np.minimum(np.minimum(gx, X - gx), np.minimum(gz, Z - gz)); s.calm = np.clip(e / (X * .06), 0, 1).astype(F)

    def noise(s, scale, seed=0):
        """smooth random numbers, about -1..1"""
        r = np.random.default_rng(seed).standard_normal(s.n).astype(F)
        k = np.fft.fftfreq(s.n[0])[:, None, None] ** 2 + np.fft.fftfreq(s.n[1])[None, :, None] ** 2 + np.fft.rfftfreq(s.n[2])[None, None, :] ** 2
        q = np.fft.irfftn(np.fft.rfftn(r) * np.exp(-k * (scale * 2.6) ** 2), s.n, (0, 1, 2)).astype(F)
        return q / (q.std() * 2)

    def advect(s, name, dt, off, sharp=True):
        q = getattr(s, name); a = np.empty_like(q)
        back(q, s.u, s.v, s.w, dt, *off, a)
        if sharp:
            b = np.empty_like(q); back(a, s.u, s.v, s.w, -dt, *off, b)
            c = np.empty_like(q); correct(q, a, b, c); a = c
        return a

    def project(s, source=None):
        """take the divergence out; `source` is how much each cell wants to grow"""
        d = np.roll(s.u, -1, 0) - s.u + np.roll(s.w, -1, 2) - s.w
        d[:, :-1] += s.v[:, 1:] - s.v[:, :-1]; d[:, -1] += -s.v[:, -1]
        if source is not None: d -= source; d -= d.mean()
        h = fft2(dctn(d, 2, axes=1, workers=2), axes=(0, 2), workers=2)
        h /= s.lam; h[0, 0, 0] = 0
        p = idctn(ifft2(h, axes=(0, 2), workers=2).real, 2, axes=1, workers=2).astype(F)
        s.u -= p - np.roll(p, 1, 0); s.w -= p - np.roll(p, 1, 2); s.v[:, 1:] -= p[:, 1:] - p[:, :-1]; s.v[:, 0] = 0

    def swirl(s, eps, dt):
        """vorticity confinement keeps small eddies alive"""
        c = lambda a, ax: .5 * (np.roll(a, -1, ax) - np.roll(a, 1, ax))
        U, V, W = .5 * (s.u + np.roll(s.u, -1, 0)), s.v.copy(), .5 * (s.w + np.roll(s.w, -1, 2)); V[:, :-1] = .5 * (s.v[:, :-1] + s.v[:, 1:])
        ox, oy, oz = c(W, 1) - c(V, 2), c(U, 2) - c(W, 0), c(V, 0) - c(U, 1)
        m = np.sqrt(ox * ox + oy * oy + oz * oz)
        nx, ny, nz = c(m, 0), c(m, 1), c(m, 2); l = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-4
        nx, ny, nz = nx / l, ny / l, nz / l
        s.u += eps * dt * (ny * oz - nz * oy); s.v += eps * dt * (nz * ox - nx * oz); s.w += eps * dt * (nx * oy - ny * ox)

    def step(s, dt, lift, weight, cool, burn=0, grow=0, eps=.25, fade=0, drag=0, heat=1., soot=.9):
        r = None
        if burn:
            b = np.minimum(s.fuel, burn * dt * (s.T > .12)); s.fuel -= b; s.T += b * heat; s.rho += b * soot; r = b * grow
        s.v[:, 1:] += dt * (lift * .5 * (s.T[:, 1:] + s.T[:, :-1]) - weight * .5 * (s.rho[:, 1:] + s.rho[:, :-1]))
        if eps: s.swirl(eps, dt)
        k = s.calm * (1 - drag * dt); s.u *= k; s.v *= k; s.w *= k
        s.project(r)
        a, b, c = s.advect('u', dt, (0, .5, .5)), s.advect('v', dt, (.5, 0, .5)), s.advect('w', dt, (.5, .5, 0))
        h = (.5, .5, .5); q = [np.maximum(s.advect(n, dt, h), 0) for n in ('rho', 'T', 'fuel')]
        s.u, s.v, s.w = a, b, c; s.rho, s.T, s.fuel = q
        s.T -= s.T * np.minimum(1, cool * dt * (.25 + np.minimum(s.T, 2) ** 2)); s.rho *= 1 - fade * dt


def reach(tau):
    """light that gets this deep: some goes straight, most is passed on from grain to grain"""
    return .55 * np.exp(-tau) + .3 * np.exp(-tau * .28) + .15 * np.exp(-tau * .06)


def look(s, thick, fire=None, wide=None):
    """the gas from the front (+z)"""
    e = s.rho * thick
    cum = lambda a, ax, rev: np.flip(np.cumsum(np.flip(a, ax), ax), ax) if rev else np.cumsum(a, ax)
    top, right, left = (reach(cum(e, ax, rev)) for ax, rev in ((1, True), (0, True), (0, False)))
    tau = cum(e, 2, True); seen = np.exp(-(tau - e)) * (1 - np.exp(-e)); al = 1 - np.exp(-e.sum(2)); n = np.maximum(al, 1e-3)
    if fire is None: ch = [(seen * l).sum(2) / n for l in (top, right, left)]
    else:
        hot = np.clip((s.T - fire[0]) / (fire[1] - fire[0]), 0, 1.6) ** 1.6
        g = (np.exp(-(tau - e) * .55) * hot).sum(2) * fire[2]
        ch = [(seen * (top * .7 + right * .15 + left * .15)).sum(2) / n, 1 - np.exp(-g), (seen * right).sum(2) / n]
        al = np.maximum(al, ch[1] * .9)
    im = np.stack([*ch, al], -1)
    return im[:, ::-1].transpose(1, 0, 2)[::1]


def blast(N, V=dict()):
    s = Gas(N, N, N, 3); c = N / 2; R = N * V.get('R', .105); q0 = N / 64
    d = np.sqrt((s.gx - c) ** 2 + (s.gy - R * .7) ** 2 + (s.gz - c) ** 2)
    k = s.noise(5 * q0, 1) * .45 + s.noise(10 * q0, 2) * .35 + s.noise(2.4 * q0, 5) * .25
    s.fuel = (np.clip((R * (1 + k * .6) - d) / 2 + .5, 0, 1) * 3.4).astype(F); s.T = np.clip((R - d) / 2 + .5, 0, 1).astype(F) * 1.5
    # jets in many directions
    dx, dy, dz = (s.gx - c) / (d + 1), (s.gy - R * .5) / (d + 1), (s.gz - c) / (d + 1)
    f = np.exp(-(d / (R * 1.4)) ** 2) * np.maximum(1 + 1.9 * k, -.3) * N * V.get('jet', 2.2); s.u += dx * f; s.v += np.maximum(dy, -.1) * f * 1.15; s.w += dz * f
    t, times, out = 0., np.concatenate([np.linspace(.012, .34, 26), np.linspace(.39, 3.4, 38)]), []
    for q in times[::V.get('ev', 1)]:
        while t < q - 1e-6:
            dt = min(q - t, .010 if t < .12 else .02 if t < .4 else .045)
            s.step(dt, N * V.get('lift', .62), N * .04, V.get('cool', 1.1) if t < .6 else 1.6, V.get('burn', 15), V.get('grow', 26) if t < .22 else 6, V.get('eps', .8), .10 if t > .8 else 0, 1.6 if t < .3 else .5, soot=V.get('soot', 1.5))
            t += dt
        out.append(look(s, V.get('thick', 14.) / N * 6, (.10, 1.2, 8. / N * 7)))
        if len(out) % 8 == 0: print('blast', len(out), round(time.time() - T0), 's', flush=True)
    return out


def puff(N, V=dict()):
    s = Gas(N, N, N, 5); c = N / 2; R = N * .15; q0 = N / 64
    k = s.noise(4 * q0, 1) * .5 + s.noise(9 * q0, 2) * .5 + s.noise(2 * q0, 5) * .3
    d = np.sqrt((s.gx - c) ** 2 + ((s.gy - c * .84) * 1.1) ** 2 + (s.gz - c) ** 2)
    s.rho = np.clip((R * (1 + k * .9) - d) / (3 * q0) + .5, 0, 1).astype(F) * V.get('den', 1.5)
    s.T = s.rho * .10
    f = np.exp(-(d / (R * 1.5)) ** 2) * N * V.get('jet', .8); m = V.get('mess', 1.1)
    mix = lambda i: s.noise(3.2 * q0, i) * .7 * m + s.noise(7 * q0, i + 9) * m
    s.u += ((s.gx - c) / (d + 1) + mix(11)) * f; s.v += ((s.gy - c * .84) / (d + 1) + mix(12)) * f; s.w += ((s.gz - c) / (d + 1) + mix(13)) * f
    t, times, out = 0., .03 + 3.6 * np.linspace(0, 1, 64) ** 1.35, []
    for q in times[::V.get('ev', 1)]:
        while t < q - 1e-6:
            dt = min(q - t, .02 if t < .4 else .04)
            s.step(dt, N * .5, 0, .05, eps=V.get('eps', 1.6), drag=.8 if t < .6 else .4, fade=.10 + .16 * (t > 1.6)); t += dt
        out.append(look(s, 13. / N * 6))
        if len(out) % 8 == 0: print('puff', len(out), round(time.time() - T0), 's', flush=True)
    return out


def flame(N, V=dict()):
    """an open fire; the box is half as high again as the picture, so that nothing gathers under its lid"""
    Y = N * 3 // 2; s = Gas(N, Y, N, 7); c = N / 2; out = []; q0 = N / 64
    d = np.sqrt((s.gx - c) ** 2 + (s.gz - c) ** 2); lid = np.clip((Y * .98 - s.gy) / (N * .2), 0, 1).astype(F); low = SimpleNamespace()
    for i in range(150):
        k = s.noise(V.get('grain', 4.) * q0, 100 + i // 2); base = np.clip((N * V.get('r', .17) * (1 + .7 * k) - d) / (3 * q0) + .5, 0, 1) * (s.gy < N * .045) * np.clip(.75 + .8 * k, 0, 2)
        s.fuel = np.maximum(s.fuel, (base * V.get('fuel', 1.)).astype(F)); s.T = np.maximum(s.T, (base * .5).astype(F))
        for _ in range(2):
            s.step(V.get('dt', .016), N * V.get('lift', 2.6), 0, V.get('cool', 7.), V.get('burn', 4.5), V.get('grow', 4), 1., V.get('eps', 3.), .25, heat=V.get('heat', 1.3), soot=V.get('soot', .35))
            s.T *= lid; s.rho *= lid; s.fuel *= lid; s.v *= .3 + .7 * lid
        if i >= 50 and (i - 50) % V.get('ev', 1) == 0:
            low.rho, low.T = s.rho[:, :N], s.T[:, :N]; out.append(look(low, 5. / N * 6, (V.get('lo', .22), V.get('hi', 1.3), V.get('gain', 3.2) / N * 7)))
        if i % 16 == 0: print('flame', i, round(time.time() - T0), 's', flush=True)
    if len(out) < 100: return out
    # end where it began
    return [out[i + 64] * (1 - i / 36) + out[i] * (i / 36) if i < 36 else out[i] for i in range(64)]


if __name__ == '__main__':
    T0 = time.time(); name = sys.argv[2]; N = int(sys.argv[3]) if len(sys.argv) > 3 else 128
    more = [eval(sys.argv[4])] if len(sys.argv) > 4 else []
    fr = np.clip(np.stack(globals()[name](N, *more)), 0, 1).astype(np.float16)
    np.save(os.path.join(sys.argv[1], name), fr); print('DONE', name, fr.shape, round(time.time() - T0), 's')
