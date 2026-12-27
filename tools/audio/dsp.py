"""Small offline audio toolkit used by build_sfx.py: loading, filters, synthesis, loudness."""
import os, subprocess
import numpy as np

SR = 44100
RNG = np.random.default_rng(64)


def db(g):
    return 10 ** (g / 20)


def index(root):
    """Map 'pack/name' to a path. Packs are the folders directly under root."""
    out = {}
    for pack in sorted(os.listdir(root)):
        for r, _, files in os.walk(os.path.join(root, pack)):
            if '__MACOSX' in r:
                continue
            for f in sorted(files):
                n, e = os.path.splitext(f)
                if e.lower() in ('.wav', '.ogg', '.mp3', '.flac') and not n.startswith('._'):
                    out.setdefault(f'{pack}/{n}'.lower(), os.path.join(r, f))
    return out


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    e = np.abs(a)
    on = np.nonzero(e > e.max() * 0.03)[0]
    return a[max(0, on[0] - 60):on[-1] + 400] / (e.max() + 1e-9)


# ---------------------------------------------------------------- shaping
def spectrum(a, gain):
    """Multiply the spectrum by gain(frequency)."""
    n = len(a) + 2048
    f = np.fft.rfftfreq(n, 1 / SR)
    return np.fft.irfft(np.fft.rfft(a, n) * gain(np.maximum(f, 1)), n)[:len(a)]


def lp(a, fc, n=2):
    return spectrum(a, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * n)))


def hp(a, fc, n=2):
    return spectrum(a, lambda f: 1 / np.sqrt(1 + (fc / f) ** (2 * n)))


def fade(a, i=0.0, o=0.01):
    a = a.copy()
    ni, no = min(len(a), int(i * SR)), min(len(a), int(o * SR))
    if ni:
        a[:ni] *= np.linspace(0, 1, ni) ** 2
    if no:
        a[-no:] *= np.linspace(1, 0, no) ** 2
    return a


def resample(a, rate):
    if rate == 1:
        return a
    if rate > 1:
        a = lp(a, SR / 2 / rate * 0.92, 6)
    x = np.arange(0, len(a) - 1, rate)
    return np.interp(x, np.arange(len(a)), a)


def verb(a, t=0.5, mix=0.25, damp=5000):
    n = int(t * 1.6 * SR)
    ir = RNG.standard_normal(n) * np.exp(-6.9 * np.arange(n) / (t * SR))
    ir = lp(ir, damp)
    ir /= np.sqrt((ir ** 2).sum())
    m = len(a) + n
    k = 1 << (m - 1).bit_length()
    wet = np.fft.irfft(np.fft.rfft(a, k) * np.fft.rfft(ir, k), k)[:m]
    out = wet * mix
    out[:len(a)] += a
    return out


def drive(a, k=2.0):
    return np.tanh(a * k) / np.tanh(k)


# ---------------------------------------------------------------- synthesis
def curve(dur, a, b):
    """Exponential glide from a to b."""
    return a * (b / a) ** np.linspace(0, 1, int(dur * SR))


def env(n, a=0.003, d=0.2):
    t = np.arange(n) / SR
    return np.minimum(1, t / a) * np.exp(-np.maximum(0, t - a) * 5 / d)


def osc(f, wave='sine', vib=0.0, rate=6.0):
    f = f * (1 + vib * np.sin(2 * np.pi * rate * np.arange(len(f)) / SR))
    p = np.cumsum(f) / SR
    if wave == 'sine':
        return np.sin(2 * np.pi * p)
    if wave == 'tri':
        return 2 * np.abs(2 * (p % 1) - 1) - 1
    if wave == 'square':
        return np.tanh(5 * np.sin(2 * np.pi * p)) * 0.7
    return sum(np.sin(2 * np.pi * p * k) / k for k in range(1, 12)) * 0.6  # saw, band limited


def tone(dur, f0, f1=None, wave='sine', a=0.004, d=None, vib=0.0, rate=6.0):
    f = curve(dur, f0, f1 or f0)
    return fade(osc(f, wave, vib, rate) * env(len(f), a, d or dur), 0, 0.02)


def bell(f, dur, parts=((1, 1), (2.0, 0.55), (2.76, 0.4), (5.4, 0.22), (8.9, 0.1))):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = sum(g * np.sin(2 * np.pi * f * r * t + r) * np.exp(-t * (4.2 + 1.6 * r) / dur) for r, g in parts if f * r < 17000)
    return fade(out * np.minimum(1, t / 0.002), 0, 0.03)


def noise(dur):
    return RNG.standard_normal(int(dur * SR)) * 0.3


def whoosh(dur, f0, f1, width=0.7, peak=0.45):
    """Band-passed noise whose centre moves from f0 to f1."""
    n = int(dur * SR)
    a = np.concatenate([noise(dur), np.zeros(2048)])
    win, hop = 1024, 256
    w = np.hanning(win)
    out = np.zeros(len(a) + win)
    f = np.maximum(np.fft.rfftfreq(win, 1 / SR), 20)
    for i in range(0, n, hop):
        k = i / n
        c = f0 * (f1 / f0) ** k
        seg = a[i:i + win]
        if len(seg) < win:
            break
        out[i:i + win] += np.fft.irfft(np.fft.rfft(seg * w) * np.exp(-0.5 * (np.log2(f / c) / width) ** 2)) * w
    t = np.linspace(0, 1, n)
    e = np.where(t < peak, np.sin(0.5 * np.pi * t / peak) ** 2, np.cos(0.5 * np.pi * (t - peak) / (1 - peak)) ** 2)
    out = out[:n] * e
    return out / (np.abs(out).max() + 1e-9)


def sparkle(dur, n, lo=1800, hi=6500, up=True):
    out = np.zeros(int((dur + 0.5) * SR))
    scale = [0, 2, 4, 7, 9]
    for i in range(n):
        k = i / max(1, n - 1)
        p = k if up else 1 - k
        base = lo * (hi / lo) ** np.clip(p + RNG.uniform(-0.12, 0.12), 0, 1)
        semi = round(12 * np.log2(base / 440))
        semi = semi - semi % 12 + min(scale, key=lambda s: abs(s - semi % 12))
        b = bell(440 * 2 ** (semi / 12), RNG.uniform(0.22, 0.5), ((1, 1), (2.01, 0.3)))
        at = int((k * dur + RNG.uniform(0, 0.02)) * SR)
        out[at:at + len(b)] += b[:len(out) - at] * RNG.uniform(0.4, 1)
    return out / (np.abs(out).max() + 1e-9)


def crackle(dur, rate=160, lo=1500):
    n = int(dur * SR)
    a = np.zeros(n)
    for i in np.nonzero(RNG.random(n) < rate / SR)[0]:
        k = min(n - i, int(RNG.uniform(0.0008, 0.006) * SR))
        a[i:i + k] += RNG.standard_normal(k) * RNG.uniform(0.2, 1) * np.linspace(1, 0, k)
    return hp(a, lo) * np.linspace(1, 0.1, n)


def thunder(dur=1.4):
    n = int(dur * SR)
    e = np.zeros(n)
    for at, g, d in ((0, 1, 0.12), (0.07, 0.7, 0.2), (0.2, 0.8, 0.35), (0.42, 0.45, 0.8)):
        i = int(at * SR)
        e[i:] = np.maximum(e[i:], g * np.exp(-np.arange(n - i) / SR * 5 / d))
    crack = hp(noise(0.09), 1500) * np.exp(-np.arange(int(0.09 * SR)) / SR * 40)
    out = lp(RNG.standard_normal(n) * e, 420, 1) * 3
    out[:len(crack)] += crack * 2.2
    return fade(out / np.abs(out).max(), 0, 0.2)


# ---------------------------------------------------------------- loudness
def loudness(a):
    """Loudest 80 ms after a rough K-weighting, in dB."""
    w = spectrum(np.concatenate([a, np.zeros(int(0.08 * SR))]), lambda f: (1 / np.sqrt(1 + (90 / f) ** 4)) * (1 + 0.58 / (1 + (1700 / f) ** 2)))
    n = int(0.08 * SR)
    p = np.convolve(w ** 2, np.ones(n) / n, 'valid')
    return 10 * np.log10(p.max() + 1e-12)


def limit(a, ceil=0.92):
    """Look-ahead limiter: turns loud peaks down smoothly instead of clipping them."""
    n = int(0.003 * SR)
    p = np.abs(a)
    pk = np.array(p)
    for s in (1, 2, 4, 8, 16, 32, 64):
        pk = np.maximum(pk, np.concatenate([pk[s:], np.zeros(s)]))
        pk = np.maximum(pk, np.concatenate([np.zeros(s), pk[:-s]]))
    g = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    k = np.hanning(2 * n + 1)
    g = np.convolve(np.pad(g, n, mode='edge'), k / k.sum(), 'valid')
    return np.clip(a * g, -ceil, ceil)


# ---------------------------------------------------------------- outdoors
def valley(seconds=2.0, seed=3, size=1.0):
    """Impulse response of an open valley: hardly any reflections at first, a few hillsides answering, a dark tail."""
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    tail = rng.standard_normal(n) * np.exp(-t * 4.2 / size) * (1 - np.exp(-t * 16)) * 0.5
    for at, g, w in ((0.09, 0.5, 0.014), (0.19, 0.62, 0.035), (0.33, 0.42, 0.06), (0.52, 0.42, 0.09), (0.84, 0.24, 0.13), (1.25, 0.13, 0.17)):
        at *= size
        i, m = int(at * SR), int(w * 5 * SR)
        if i + m < n:
            tail[i:i + m] += rng.standard_normal(m) * g * np.exp(-0.5 * ((np.arange(m) / SR - w * 2) / w) ** 2)
    k = np.clip(t / (0.55 * size), 0, 1)
    ir = lp(tail, 3600, 1) * (1 - k) + lp(tail, 700, 2) * k * 1.5
    ir *= np.minimum(1, (n - np.arange(n)) / (0.3 * n))
    return ir / np.sqrt((ir ** 2).sum())


def convolve(a, ir):
    m = len(a) + len(ir)
    k = 1 << (m - 1).bit_length()
    return np.fft.irfft(np.fft.rfft(a, k) * np.fft.rfft(ir, k), k)[:m]


def outside(a, mix=0.3, seconds=2.0, size=1.0, seed=3):
    ir = valley(seconds, seed, size)
    out = convolve(a, ir) * mix
    out[:len(a)] += a
    return out


def afar(a, metres=260, seconds=2.4, seed=3):
    """The same sound from a distance: air eats the treble first, the hills answer nearly as loud as the source."""
    cut = 9000 / (1 + metres / 55)
    b = lp(a, cut, 1)
    b = lp(b, cut * 2.2, 2)
    return outside(b, 0.42 + metres / 1300, seconds, 1.1, seed)


def periodic(n, gain, seed=1):
    """Noise with a given spectrum that repeats without a seam after n samples."""
    rng = np.random.default_rng(seed)
    f = np.fft.rfftfreq(n, 1 / SR)
    s = gain(np.maximum(f, 1)) * np.exp(2j * np.pi * rng.random(len(f)))
    s[0] = 0
    a = np.fft.irfft(s, n)
    return a / np.abs(a).max()


def swept(dur, a, b, wave='sine', shape=1.0):
    """A glide that starts slowly (shape > 1) or fast (shape < 1)."""
    k = np.linspace(0, 1, int(dur * SR)) ** shape
    return osc(a * (b / a) ** k, wave)
