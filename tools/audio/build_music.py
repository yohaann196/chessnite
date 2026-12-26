"""Level the music, build the ambience beds, and write MP3s that can overlap themselves to loop without a gap.

  python tools/audio/build_music.py <folder with music_*.mp3|wav> <folder with ambience recordings>

Writes public/assets/audio/*.mp3 and src/audio/tracks.ts. Sources and authors are in CREDITS.md.
"""
import json, os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from dsp import SR, db, limit, lp, noise, spectrum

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


def trim(a, floor=-55):
    e = np.abs(a).max(1)
    on = np.nonzero(e > db(floor))[0]
    return a[max(0, on[0] - 200):on[-1] + 1]


def ramp(a, i, o):
    a = a.copy()
    if i:
        n = int(i * SR)
        a[:n] *= np.linspace(0, 1, n)[:, None] ** 2
    if o:
        n = int(o * SR)
        a[-n:] *= np.linspace(1, 0, n)[:, None]
    return a


def save(name, a, target, rate, over=0.0):
    """Fold the last `over` seconds under the opening, then pad both ends with more of the loop so a decoder's delay cannot leave a gap."""
    a = a * db(target - lufs(a))
    if over:
        n = int(over * SR)
        tail, a = a[-n:], a[:-n].copy()
        a[:n] += tail
    a = np.stack([limit(a[:, 0], 0.9), limit(a[:, 1], 0.9)], 1)
    length = len(a) / SR
    a = np.concatenate([a[-int(PRE * SR):], a, a[:int(TAIL * SR)]])
    p = os.path.join(OUT, f'{name}.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{rate}k', p], input=a.astype(np.float32).tobytes(), check=True)
    return name, round(length, 4), os.path.getsize(p) // 1024


def music(job):
    name, file, target, over, cut = job
    a = trim(read(os.path.join(MUSIC, file)))
    if cut:
        a = ramp(a[:int(cut * SR)], 0, 2.5)
    return save(name, a, target, 112, over)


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
    if name == 'sea':
        rng = np.random.default_rng(8)
        n = int(22 * SR)
        t = np.arange(n) / n
        out = np.zeros((n, 2))
        for c in (0, 1):
            bed = spectrum(rng.standard_normal(n), lambda f: 1 / np.sqrt(1 + (f / 420) ** 1.6) / np.sqrt(1 + (60 / f) ** 4))
            swell = 0.6 + 0.4 * np.sin(2 * np.pi * (3 * t + 0.1 * c)) * np.sin(2 * np.pi * (1 * t + 0.3))
            out[:, c] = bed / np.abs(bed).max() * swell * 0.5
        w = [read(os.path.join(AMB, f'wave{i}.flac')) for i in (1, 2, 3)]
        w = [ramp(x / np.abs(x).max(), 0.25, 0.4) for x in w]
        for at, i, r, g, p in ((0.0, 0, 0.8, -2, -0.3), (3.6, 1, 0.75, -5, 0.5), (6.2, 0, 0.7, -3, 0.2), (10.4, 2, 0.7, -5, -0.6), (12.6, 0, 0.85, -2, 0.4), (16.2, 1, 0.65, -4, -0.2), (18.6, 0, 0.75, -4, 0.0)):
            lay(out, slow(w[i], r), at, g, p)
        return save('amb_sea', out, -26, 80)
    a = seamless(read(os.path.join(AMB, 'birds.ogg' if name == 'day' else 'crickets.mp3')), 0.5)
    a = a * db(-27 - lufs(a))
    w = np.tile(wind, (6, 1))[:len(a) + int(0.6 * SR)]
    w = seamless(np.stack([lp(w[:, 0], 900), lp(w[:, 1], 900)], 1))
    m = min(len(a), len(w))
    return save(f'amb_{name}', a[:m] + w[:m] * db(-30 - lufs(w)), -26 if name == 'day' else -28, 80)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    #        name      file                    LUFS  overlap  cut (seconds)
    jobs = [('lobby', 'music_lobby.wav', -18, 0, 0), ('explore', 'music_exploration.mp3', -20, 3, 0), ('town', 'music_woodland.mp3', -19, 2, 0), ('battle', 'music_battleA.mp3', -17, 2.2, 0),
            ('boss', 'music_boss.wav', -16, 0, 0), ('royale', 'music_pursuit.wav', -18, 0, 0), ('victory', 'music_victory.mp3', -16, 0.5, 0), ('defeat', 'music_defeat.mp3', -18, 0.5, 32)]
    with ThreadPoolExecutor(4) as ex:
        done = list(ex.map(music, jobs)) + list(ex.map(ambience, ('day', 'night', 'sea', 'wind')))
    with open(os.path.join(ROOT, 'src/audio/tracks.ts'), 'w') as f:
        f.write('// Generated by tools/audio/build_music.py.\n/** Loop length of every track in seconds. A loop may start anywhere in the first 0.06 s of its file. */\nexport const TRACKS: Record<string, number> = {\n' + ''.join(f"  {n}: {s},\n" for n, s, _ in done) + '};\n')
    for n, s, kb in done:
        print(f'{n:10s} {s:7.1f} s  {kb} KB')
    print(sum(k for *_, k in done) // 1024, 'MB')
