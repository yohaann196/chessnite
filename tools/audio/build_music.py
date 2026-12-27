"""Cut the music into loops, level it, build the ambience beds, and write MP3s that can overlap themselves to loop without a gap.

  python tools/audio/build_music.py <folder with the tracks> <folder with ambience recordings>

Writes public/assets/audio/*.mp3 and src/audio/tracks.ts. Sources and authors are in CREDITS.md.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from dsp import SR, db, limit, lp

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
MUSIC, AMB = sys.argv[1], sys.argv[2]
OUT = os.path.join(ROOT, 'public/assets/audio')
PRE, TAIL = 0.06, 0.4


def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64).reshape(-1, 2)


def lufs(a):
    p = subprocess.run(['ffmpeg', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-filter_complex', 'ebur128', '-f', 'null', '-'], input=a.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', p)[-1])


def ramp(a, i, o):
    a = a.copy()
    if i:
        n = int(i * SR)
        a[:n] *= np.linspace(0, 1, n)[:, None] ** 2
    if o:
        n = int(o * SR)
        a[-n:] *= np.linspace(1, 0, n)[:, None]
    return a


def save(name, a, target, rate):
    """Level it and pad both ends with more of the loop, so that a decoder's delay cannot leave a gap."""
    a = a * db(target - lufs(a))
    a = np.stack([limit(a[:, 0], 0.9), limit(a[:, 1], 0.9)], 1)
    length = len(a) / SR
    a = np.concatenate([a[-int(PRE * SR):], a, a[:int(TAIL * SR)]])
    p = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', p], input=a.astype(np.float32).tobytes(), check=True)
    return name, round(length, 4), os.path.getsize(p) // 1024


def music(job):
    """A stretch of a track. With `fold`, its last seconds are laid under its first ones, so that it can go round without a seam."""
    name, file, target, start, end, fold, out = job
    a = read(os.path.join(MUSIC, file))[int(start * SR):]
    a = a[:int((end - start + fold) * SR)] if end else a
    if out:
        return save(name, ramp(a, 0.02, out), target, 104)
    n = int(fold * SR)
    k = np.linspace(0, 1, n)[:, None]
    head, tail = a[:n], a[-n:]
    alike = max(0.0, float((head * tail).sum() / np.sqrt((head ** 2).sum() * (tail ** 2).sum() + 1e-12)))
    a = a[:-n].copy()
    # the same recording twice adds up as it is, two different ones need more in the middle
    a[:n] = (head * k + tail * (1 - k)) * alike + (head * np.sqrt(k) + tail * np.sqrt(1 - k)) * (1 - alike)
    return save(name, a, target, 104)


# ---------------------------------------------------------------- ambience
def lay(out, a, at, g, pan=0.0):
    i, n = int(at * SR), len(out)
    k = (np.arange(len(a)) + i) % n  # wraps round, so the bed loops
    out[k] += a * db(g) * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.4


def slow(a, r):
    x = np.arange(0, len(a) - 1, r)
    return np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in (0, 1)], 1)


def seamless(a, x=0.6):
    """Fold the last x seconds over the first, turning any recording into a loop."""
    n = int(x * SR)
    k = np.linspace(0, 1, n)[:, None]
    b = a[:-n].copy()
    b[:n] = b[:n] * np.sqrt(k) + a[-n:] * np.sqrt(1 - k)
    return b


def ambience(name):
    wind = seamless(read(os.path.join(AMB, 'wind.ogg')))
    if name == 'wind':
        out = np.zeros((int(24 * SR), 2))
        for r, g, p in ((1.0, 0, -0.4), (0.74, 0, 0.5)):
            w = seamless(slow(np.tile(wind, (6, 1)), r)[:int(24.6 * SR)])
            t = np.arange(len(w)) / len(w)
            lay(out, w * (0.65 + 0.35 * np.sin(2 * np.pi * (2 * t + r)))[:, None], 0, g, p)
        return save('amb_wind', out, -26, 72)
    a = seamless(read(os.path.join(AMB, 'birds.ogg' if name == 'day' else 'crickets.mp3')), 0.5)
    a = a * db(-27 - lufs(a))
    w = np.tile(wind, (6, 1))[:len(a) + int(0.6 * SR)]
    w = seamless(np.stack([lp(w[:, 0], 900), lp(w[:, 1], 900)], 1))
    m = min(len(a), len(w))
    return save(f'amb_{name}', a[:m] + w[:m] * db(-30 - lufs(w)), -26 if name == 'day' else -28, 80)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    #        name        file                        LUFS  from    to       fold  fade-out (played once)
    jobs = [('lobby', 'Undaunted.mp3', -19, 83.53, 174.4771, 1.2, 0),
            ('field', 'Stay_the_Course.mp3', -23, 2.4, 146.4, 1.5, 0),
            ('ride', 'Industrial_Cinematic.mp3', -20, 67.53, 172.2465, 0.8, 0),
            ('ring', 'Urban_Gauntlet.mp3', -21, 13.53, 137.6711, 0.8, 0),
            ('battle', 'The_Complex.mp3', -19, 107.33, 190.4098, 0.6, 0),
            ('boss', 'Black_Vortex.mp3', -18, 59.33, 135.9014, 0.8, 0),
            ('victory', 'At_Launch.mp3', -18, 143.2, 0, 0, 1.5),
            ('defeat', 'For_the_Fallen.mp3', -21, 0, 42, 0, 5)]
    with ThreadPoolExecutor(4) as ex:
        done = list(ex.map(music, jobs)) + list(ex.map(ambience, ('day', 'night', 'wind')))
    with open(os.path.join(ROOT, 'src/audio/tracks.ts'), 'w') as f:
        f.write('// Generated by tools/audio/build_music.py.\n/** Loop length of every track in seconds. A loop may start anywhere in the first 0.06 s of its file. */\nexport const TRACKS: Record<string, number> = {\n' + ''.join(f"  {n}: {s},\n" for n, s, _ in done) + '};\n')
    for n, s, kb in done:
        print(f'{n:10s} {s:7.1f} s  {kb} KB')
    print(sum(k for *_, k in done) // 1024, 'MB')
