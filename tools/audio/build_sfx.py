"""Mix the game's sound effects from CC0 recordings and a little synthesis, and pack them into one sprite.

  python tools/audio/build_sfx.py <folder with one sub-folder per sound pack> [sheet.png]

Writes public/assets/audio/sfx.mp3 and src/audio/sprite.ts. The packs are listed in CREDITS.md.
"""
import json, os, subprocess, sys, wave

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from dsp import SR, bell, crackle, curve, db, drive, env, fade, hp, index, limit, load, loudness, lp, noise, osc, resample, sparkle, thunder, tone, verb, whoosh

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
SRC = sys.argv[1]
PACK = dict(kr='k_rpg', ku='k_ui', kd='k_digital', ki='k_interface', ks='k_scifi', rr='rd_rpg', rb='rd_break', rs='rd_100-cc0-sfx_0', rg='rd_25-cc0-bang-sfx', rf='rd_sci-fi-sfx', ad='ad_rpg', sw='swishes', fz='fantozzi-footsteps', am='amb')
FILES = index(SRC)
cache = {}


def s(key, g=0, r=1.0, at=0.0, cut=None, l=0, h=0, o=0.02, i=0.0, skip=0.0):
    """A recording: gain in dB, playback rate, start time, length, low pass, high pass, fades."""
    p, n = key.split('/')
    if key not in cache:
        cache[key] = load(FILES[f'{PACK[p]}/{n}'])
    a = cache[key][int(skip * SR):]
    a = resample(a, r)
    if cut:
        a = a[:int(cut * SR)]
    if l:
        a = lp(a, l)
    if h:
        a = hp(a, h)
    return fade(a, i, min(o, len(a) / SR / 2)) * db(g), at


def y(a, g=0, at=0.0):
    """Something synthesised."""
    return a / (np.abs(a).max() + 1e-9) * db(g), at


def mix(layers):
    n = max(int(at * SR) + len(a) for a, at in layers)
    out = np.zeros(n)
    for a, at in layers:
        i = int(at * SR)
        out[i:i + len(a)] += a
    return out


# ---------------------------------------------------------------- instruments for the little tunes
def hz(note):
    n = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}[note[0]] + ('#' in note) - ('b' in note)
    return 440 * 2 ** ((n + 12 * (int(note[-1]) + 1) - 69) / 12)


def mallet(note, d=0.5):
    return bell(hz(note), d, ((1, 1), (3.93, 0.28), (9.2, 0.07)))


def chime(note, d=1.1):
    return bell(hz(note), d, ((1, 1), (2.0, 0.4), (3.01, 0.2), (4.2, 0.1)))


def pluck(note, d=0.7):
    f, n = hz(note), int(d * SR)
    p = int(SR / f)
    rng = np.random.default_rng(int(f))
    buf = lp(rng.uniform(-1, 1, p * 3), 6500)[:p]
    out = np.zeros(n + p)
    out[:p] = buf
    for i in range(p, n + p, p):
        prev = out[i - p:i]
        nxt = 0.497 * (prev + np.concatenate([out[i - p - 1:i - p] if i > p else [0], prev[:-1]]))
        out[i:i + p] = nxt[:len(out[i:i + p])]
    return fade(out[:n], 0, 0.05)


def brass(note, d=0.4, soft=False):
    f = hz(note)
    n = int(d * SR)
    t = np.arange(n) / SR
    a = osc(np.full(n, f), 'saw', 0.006, 5.2) + osc(np.full(n, f * 1.004), 'saw', 0.006, 5.0)
    bright = lp(a, 3200 if not soft else 1300, 1)
    dark = lp(a, 800, 1)
    k = np.minimum(1, t / 0.05) * (0.55 + 0.45 * np.exp(-t * 4))
    return fade((dark * (1 - k) + bright * k) * np.minimum(1, t / 0.025), 0, min(0.12, d / 3))


def drum(f=70, d=0.5):
    return tone(d, f * 2.1, f, a=0.001, d=d) + fade(lp(noise(d), 900) * env(int(d * SR), 0.001, 0.08), 0, 0.02)


def tune(inst, notes, step, d=0.5, g=0.0):
    """Notes separated by spaces; '+' joins a chord, '-' rests."""
    out = []
    for i, c in enumerate(notes.split()):
        if c != '-':
            out += [y(inst(n, d), g, i * step) for n in c.split('+')]
    return out


def babble(seed):
    """A few nonsense syllables."""
    rng = np.random.default_rng(seed)
    out = []
    at = 0.0
    for _ in range(rng.integers(3, 5)):
        d = rng.uniform(0.055, 0.1)
        f = rng.uniform(190, 300)
        v = osc(curve(d, f, f * rng.uniform(0.85, 1.2)), 'saw')
        v = lp(hp(v, 260, 1), rng.uniform(700, 1500), 2) * np.hanning(len(v)) ** 0.5
        out.append(y(v, 0, at))
        at += d + rng.uniform(0.01, 0.035)
    return out


def groove():
    """Half a bar of disco."""
    out = []
    for i in range(4):
        out.append(y(drum(58, 0.2), 0, i * 0.24))
        out.append(y(fade(hp(noise(0.09), 6000) * env(int(0.09 * SR), 0.001, 0.09), 0, 0.01), -9, i * 0.24 + 0.12))
        out.append(y(lp(tone(0.13, hz('E2') * (2 if i % 2 else 1), None, 'saw', d=0.2), 900), -4, i * 0.24 + (0.12 if i % 2 else 0)))
    for n in 'E4 G4 B4 D5'.split():
        out.append(y(lp(tone(0.22, hz(n), None, 'saw', d=0.25), 3000), -12, 0.24))
        out.append(y(lp(tone(0.22, hz(n) * 1.122, None, 'saw', d=0.25), 3000), -12, 0.72))
    return out


def stab(*notes):
    return [y(lp(sum(tone(0.24, hz(n), None, 'saw', d=0.3) for n in notes), 3600), 0), y(drum(75, 0.16), -3), y(tone(0.2, hz(notes[0]) / 2, None, 'tri', d=0.2), -4)]


def bee():
    n = int(0.2 * SR)
    a = osc(curve(0.2, 205, 265), 'saw') * (0.6 + 0.4 * np.sin(2 * np.pi * 37 * np.arange(n) / SR))
    return fade(lp(a, 3200) * env(n, 0.012, 0.32), 0, 0.03)


SAND = ['fz/fantozzi-sandl1', 'fz/fantozzi-sandr1', 'fz/fantozzi-sandl2', 'fz/fantozzi-sandr2']
STONE = ['fz/fantozzi-stonel1', 'fz/fantozzi-stoner1', 'fz/fantozzi-stonel2', 'fz/fantozzi-stoner2']


def recipes():
    """id: (level in dB around the common loudness, list of variants). A variant is a list of layers."""
    R = {}
    # feet
    R['step_grass'] = -4, [[s(k, 0, 1.18, l=3600), s(f'kr/footstep0{n}', -5, l=1700)] for k, n in zip(SAND, (0, 1, 2, 7))]
    R['step_dirt'] = -4, [[s(f'kr/footstep0{n}', 0, l=3200), s(k, -9, 1.0, l=2600)] for k, n in zip(SAND, (4, 5, 6, 9))]
    R['step_stone'] = -4, [[s(k)] for k in STONE]
    R['step_sand'] = -4, [[s(k, l=5000)] for k in SAND]
    R['step_snow'] = -4, [[s(k, 0, 0.76, l=2600), s('ki/scratch_001', -13, 0.62, 0.02)] for k in SAND]
    R['step_water'] = -4, [[y(whoosh(0.22, 700 + 200 * i, 2100, 0.8, 0.2)), s(f'ad/{b}', -5, 1.25)] for i, b in enumerate(('bubble', 'bubble2', 'bubble'))]
    R['step_wood'] = -4, [[s(f'rb/bfh1_wood_hit_0{n}', 0, 0.85), s('kr/footstep09', -5)] for n in (1, 2, 3)]
    R['jump'] = -8, [[y(whoosh(0.2, 380, 1000, 0.7, 0.3)), s('kr/cloth4', -5, 1.25, cut=0.22)], [y(whoosh(0.2, 420, 1100, 0.7, 0.3)), s('kr/cloth2', -4, 1.3)]]
    R['jump2'] = -6, [[y(whoosh(0.28, 500, 1700, 0.6, 0.3)), y(tone(0.2, 430, 860, d=0.22), -9)]]
    R['land'] = -4, [[s('kr/footstep04', 0, 0.8), s('rb/bfh1_hit_02', -7, 1.25, cut=0.2), s('kr/cloth2', -9)], [s('kr/footstep09', 0, 0.8), s('rb/bfh1_hit_02', -8, 1.1, cut=0.2), s('kr/cloth3', -9, cut=0.25)]]
    R['splash'] = -1, [[s('rs/splash_01')], [s('rs/splash_02')]]
    R['glide'] = -4, [[s('ad/cloth-heavy', 0, 0.7), y(whoosh(0.6, 280, 850, 0.8, 0.2), -3), s('kr/cloth4', -6, 0.7, 0.05)]]
    R['roll'] = -7, [[s('kr/cloth1', 0, 1.1, cut=0.36), y(whoosh(0.36, 280, 650, 0.7, 0.4), -4)]]
    R['dash'] = -3, [[y(whoosh(0.34, 480, 2100, 0.7, 0.25)), s('sw/swish-9', -4, 0.8)]]
    R['leap'] = -2, [[y(whoosh(0.5, 260, 1300, 0.7, 0.35)), s('sw/swish-1', -4, 0.6), y(tone(0.22, 180, 330, 'tri', d=0.24), -9)]]
    R['stomp'] = 2, [[s('ks/lowfrequency_explosion_001', 0, 1.3), s('rb/bfh1_rock_falling_01', -8, 0.9), s('rb/bfh1_hit_02', -3, 0.8)]]
    # abilities
    R['blink'] = -2, [[s('rf/teleport_01'), y(whoosh(0.3, 3000, 500, 0.6, 0.3), -6), y(sparkle(0.15, 4, 2200, 5200), -12)]]
    R['castle'] = 1, [[s('rr/stones_02', 0, 0.75), s('rb/bfh1_rock_falling_03', -5, 0.8), y(tone(0.35, 95, 46, d=0.35), -1), s('rs/slam_03', -5, 0.85)]]
    R['rampart'] = 1, [[s('rr/stones_03', 0, 0.78), s('rb/bfh1_rock_breaking_03', -6, 0.8), y(tone(0.4, 85, 42, d=0.4), -2)]]
    R['summon'] = 0, [[s('ad/spell', 0, 1.2, cut=1.0, o=0.4), y(sparkle(0.5, 8, 900, 3200), -9), *tune(chime, 'D4 A4 D5', 0.09, 0.8, -9)]]
    R['slash'] = 0, [[s('rr/blade_02', 0, 0.95), y(whoosh(0.24, 1100, 3300, 0.6, 0.3), -2)], [s('rr/blade_03', 0, 1.0), y(whoosh(0.24, 1300, 3500, 0.6, 0.3), -2)]]
    R['fork'] = 0, [[s('rr/blade_01'), s('rr/blade_02', -1, 1.08, 0.08), s('rr/blade_03', -1, 1.16, 0.16), y(whoosh(0.4, 900, 2900, 0.6, 0.4), -5)]]
    R['bless'] = 0, [[*tune(chime, 'C5 E5 G5 C6', 0.07, 1.0, -2), y(sparkle(0.45, 7, 2000, 5600), -13, 0.1)]]
    R['check'] = 1, [[*tune(chime, 'E4+B4', 0.1, 0.9, -2), s('rg/bang_03', -4, 1.2), s('rr/blade_02', -8, 0.8)]]
    R['starburst'] = 1, [[s('rg/fw_02', 0, 1.1, cut=0.75, o=0.2), y(sparkle(0.45, 10, 1600, 6200, up=False), -9)]]
    R['neigh'] = 0, [[s('am/trot', 0, 1.6, cut=1.3, o=0.3, h=120), s('ad/sword-unsheathe', -5, 0.9), *tune(brass, 'G3 C4', 0.13, 0.5, -7)]]
    R['beam'] = 0, [[y(drive(lp(tone(0.55, 170, 120, 'saw', a=0.01, d=0.8), 2600) + 0.5 * tone(0.55, 880, 660, a=0.01, d=0.7), 1.5)), s('ks/laserlarge_001', -8, 0.7), y(whoosh(0.55, 900, 2400, 0.5, 0.15), -10)]]
    R['cannonade'] = 2, [[s('rg/cannon_02', 0, 0.75), s('ks/lowfrequency_explosion_000', 0, 1.25, cut=0.8, o=0.3), s('ks/explosioncrunch_001', -7, 0.9, cut=0.9, o=0.4)]]
    R['checkmate'] = 3, [[s('rs/gong_01', -2, 0.62), s('rg/cannon_01', -1, 0.65), s('ks/lowfrequency_explosion_000', -2, 1.0), *tune(chime, 'A3 E4 A4', 0.1, 1.5, -5)]]
    R['march'] = -3, [[s('fz/fantozzi-stonel1', 0, 0.9), s('fz/fantozzi-stoner2', -1, 0.95, 0.03), s('fz/fantozzi-stonel3', -2, 0.85, 0.05), s('ad/chainmail1', -9)]]
    R['ult'] = 2, [[y(whoosh(0.5, 300, 2800, 0.7, 0.88), -4), s('rg/bang_04', 0, 0.8, 0.4), *[(a, t + 0.4) for a, t in tune(chime, 'A4+E5+A5', 0.1, 0.9, -5)], y(sparkle(0.35, 7, 2200, 6000), -11, 0.45)]]
    R['promote'] = 2, [[*tune(brass, 'C5 E5 G5', 0.09, 0.24, -3), *[(a, t + 0.27) for a, t in tune(brass, 'C5+E5+G5+C6', 0.1, 0.9, -5)], y(sparkle(0.6, 12, 1500, 6500), -10, 0.25), y(drum(65, 0.6), -2, 0.27)]]
    R['disco'] = 1, [groove()]
    R['vanish'] = -3, [[s('kd/phaserdown2', -3, 1.0, l=4000), y(whoosh(0.4, 2400, 350, 0.7, 0.3))]]
    R['freeze'] = 0, [[s('rs/glass_04', 0, 0.8), y(whoosh(0.4, 3400, 1300, 0.6, 0.2), -4), y(sparkle(0.3, 7, 2400, 6000, up=False), -8)]]
    R['icebreak'] = 0, [[s('rb/bfh1_glass_breaking_03')], [s('rb/bfh1_glass_breaking_04', 0, 1.1)]]
    R['ice'] = -4, [[s('rs/glass_01', 0, 1.1), y(chime('E6', 0.3), -8)], [s('rs/glass_03', 0, 1.1), y(chime('G6', 0.3), -8)]]
    R['charge'] = -3, [[y(lp(tone(0.8, 160, 640, 'saw', a=0.7, d=4), 2400), 0), y(whoosh(0.8, 400, 3000, 0.6, 0.92), -4)]]
    R['hole'] = 1, [[s('ks/forcefield_000', 0, 0.65), y(tone(0.9, 130, 42, 'saw', a=0.02, d=1.2), -4), y(whoosh(0.9, 1500, 200, 0.8, 0.2), -4)]]
    R['implode'] = 1, [[y(whoosh(0.42, 250, 2800, 0.7, 0.93), -2), y(tone(0.4, 150, 40, d=0.4), 0, 0.38), s('rg/bang_10', -3, 0.8, 0.38)]]
    R['thunder'] = 1, [[y(thunder(1.3)), y(crackle(0.2, 500), -9)], [y(thunder(1.1)), s('rg/bang_06', -5, 0.8)]]
    R['zap'] = -1, [[y(crackle(0.26, 420, 1600)), y(lp(tone(0.16, 1500, 240, 'saw', d=0.2), 5000), -5)], [y(crackle(0.24, 520, 1900)), y(lp(tone(0.14, 1800, 300, 'saw', d=0.18), 5000), -5)]]
    R['sand'] = -2, [[y(whoosh(0.4, 2400, 700, 1.0, 0.12)), s('rb/bfh1_rock_falling_02', -7)]]
    R['sparkle'] = -7, [[y(sparkle(0.3, 6))]]
    R['explode'] = 2, [[s(f'rg/bang_0{n}', 0, 0.8), s('ks/explosioncrunch_000', -5, 0.9 + 0.1 * i, cut=0.7, o=0.3), s('ks/lowfrequency_explosion_001', -1, 1.2)] for i, n in enumerate((1, 4, 6))]
    # shots
    R['shot_bolt'] = -1, [[s('rb/bfh1_wood_hit_03', 0, 1.3), s('rs/shot_02', -8, 0.9), y(whoosh(0.16, 1800, 700, 0.7, 0.15), -4), y(tone(0.09, 520, 180, 'tri'), -4)]]
    R['shot_pellet'] = -2, [[s('rs/plop_02', 0, 1.15), s('ki/drop_004', -2, 1.6), y(tone(0.07, 880, 360), -2), y(whoosh(0.1, 1600, 900, 0.7, 0.1), -9)]]
    R['shot_shuriken'] = -2, [[s('rr/blade_01', -3, 1.45), y(whoosh(0.15, 1500, 3000, 0.6, 0.3)), y(tone(0.08, 2300, 1500, 'tri'), -14)]]
    R['shot_coin'] = -2, [[s('ad/coin3', 0, 1.2), y(tone(0.08, 1200, 1750), -8), y(whoosh(0.12, 1500, 2800, 0.6, 0.2), -8)]]
    R['shot_lance'] = 0, [[s('rg/shot_03', 0, 0.8), s('rr/blade_03', -6, 0.8), y(whoosh(0.25, 420, 1500, 0.7, 0.2), -3), y(lp(tone(0.12, 300, 110, 'saw'), 1800), -5)]]
    R['shot_ice'] = -1, [[s('rs/glass_02', -2, 1.2), y(whoosh(0.2, 2500, 1200, 0.6, 0.15), -3), y(chime('G6', 0.35), -7)]]
    R['shot_spark'] = -1, [[y(crackle(0.16, 480, 1800)), y(lp(tone(0.12, 1400, 260, 'saw'), 5000), -4), s('rg/shot_02', -7)]]
    R['shot_fire'] = -1, [[s('rr/spell_fire_07', 0, 1.05, cut=0.36, o=0.12), y(whoosh(0.3, 480, 1400, 0.7, 0.2), -4), s('rg/bang_10', -8)]]
    R['shot_light'] = -2, [[y(tone(0.2, 1100, 420, 'tri')), y(chime('E6', 0.4), -9), y(tone(0.2, 2200, 840), -13), y(whoosh(0.16, 1600, 900, 0.6, 0.1), -9)]]
    R['shot_toxin'] = -2, [[s('ad/bubble2', 0, 1.3), s('rr/creature_slime_03', -7, 1.1, cut=0.2), y(tone(0.14, 300, 600), -6)]]
    R['shot_glass'] = -2, [[s('rb/bfh1_glass_hit_01', -1), y(chime('A6', 0.3), -6), y(tone(0.1, 1400, 700, 'tri'), -5)]]
    R['shot_void'] = -1, [[s('ks/forcefield_002', -1, 1.1, cut=0.34, o=0.1), y(lp(tone(0.28, 520, 90, 'saw'), 2200)), y(whoosh(0.25, 900, 250, 0.7, 0.15), -6)]]
    R['shot_ball'] = 1, [[s('rg/cannon_05', 0, 0.8), s('ks/lowfrequency_explosion_001', -2, 1.6, cut=0.3, o=0.1), y(tone(0.16, 165, 52), 0)]]
    R['shot_sand'] = 0, [[s('rg/bang_08', -2), y(whoosh(0.25, 2200, 700, 1.0, 0.1)), s('rb/bfh1_rock_falling_02', -7, 1.2), y(tone(0.14, 150, 60), -3)]]
    R['shot_magma'] = 1, [[s('rg/cannon_04', 0, 0.78), s('rr/spell_fire_05', -6, 1.0, cut=0.5, o=0.2), y(tone(0.2, 125, 45), -1)]]
    R['shot_laser'] = 0, [[y(lp(drive(tone(0.26, 1500, 170, 'saw'), 1.8), 4600)), s('rf/retro_laser_01', -5), y(tone(0.2, 130, 60), -5)]]
    R['shot_royal'] = -1, [[y(tone(0.18, 1320, 640, 'tri')), y(chime('C6', 0.4), -8), s('rg/shot_01', -6, 1.2), y(tone(0.1, 220, 110), -7)]]
    R['shot_bee'] = -2, [[y(bee()), y(whoosh(0.14, 1200, 2200, 0.6, 0.2), -7)]]
    R['shot_icicle'] = -1, [[s('rb/bfh1_glass_hit_02', 0, 1.1), y(whoosh(0.2, 3000, 1300, 0.6, 0.15), -3), y(chime('C7', 0.25), -11)]]
    R['shot_star'] = -1, [[y(tone(0.2, 700, 1800, 'tri')), y(sparkle(0.15, 4, 2500, 5600), -8), s('rg/shot_02', -9)]]
    R['shot_shock'] = 1, [[y(tone(0.35, 190, 48, d=0.4)), y(whoosh(0.4, 300, 1200, 0.8, 0.2), -4), s('rg/bang_10', -4, 0.8), s('ks/forcefield_001', -9)]]
    R['shot_bone'] = -1, [[s('rb/bfh1_wood_hit_02', 0, 1.4), s('rb/bfh1_wood_hit_03', -3, 1.7, 0.05), y(whoosh(0.2, 700, 1700, 0.7, 0.2), -4)]]
    R['shot_sun'] = -1, [[s('rr/spell_fire_07', -1, 1.2, cut=0.32, o=0.12), y(chime('G5', 0.5), -7), y(tone(0.22, 440, 880), -6)]]
    R['shot_note'] = -1, [stab('E3', 'G3', 'B3', 'D4'), stab('A3', 'C4', 'E4', 'G4'), stab('D3', 'F#3', 'A3', 'C4'), stab('G3', 'B3', 'D4', 'F#4')]
    R['bounce'] = -6, [[s('ki/drop_003', 0, 1.4), y(tone(0.06, 900, 600), -6)]]
    R['whiz'] = -5, [[y(whoosh(0.2, 2600, 900, 0.5, 0.35))], [y(whoosh(0.18, 3000, 1100, 0.5, 0.35))]]
    R['turn'] = -9, [[s('ki/tick_002', 0, 0.9), y(tone(0.05, 1100, 1500), -6)]]
    # things being hit
    R['hit_wood'] = -3, [[s('rb/bfh1_wood_hit_03'), s('kr/chop', -4)], [s('rb/bfh1_wood_hit_02', 0, 1.15), s('kr/chop', -5, 1.1)]]
    R['hit_stone'] = -3, [[s('rr/item_stone_01'), s('rb/bfh1_rock_hit_01', -3)], [s('rb/bfh1_rock_falling_04'), s('rb/bfh1_rock_hit_01', -2, 0.9)]]
    R['hit_metal'] = -4, [[s('rb/bfh1_metal_hit_02')], [s('rb/bfh1_metal_hit_04')]]
    R['hit_crystal'] = -4, [[s('rb/bfh1_glass_hit_01'), y(chime('B6', 0.35), -8)], [s('rb/bfh1_glass_hit_02'), y(chime('D7', 0.35), -9)]]
    R['hit_dirt'] = -4, [[s('kr/footstep05'), y(whoosh(0.12, 1400, 600, 0.9, 0.1), -7)], [s('kr/footstep06'), y(whoosh(0.12, 1200, 500, 0.9, 0.1), -7)]]
    R['hit_flesh'] = -1, [[s('rr/wood_03', 0, 0.95), s('rb/bfh1_hit_06', -5, 1.1), y(tone(0.08, 260, 130, 'tri'), -4)], [s('rr/wood_05', 0, 0.95), s('rb/bfh1_hit_06', -6, 1.25), y(tone(0.08, 240, 120, 'tri'), -4)]]
    R['chop_wood'] = 0, [[s('kr/chop', 0, 0.9), s('rb/bfh1_wood_breaking_04', -4)], [s('kr/chop', 0, 0.82), s('rb/bfh1_wood_breaking_03', -5)]]
    R['chop_stone'] = 0, [[s('rr/item_stone_01', 0, 0.9), s('rb/bfh1_rock_hit_01', 0), s('rb/bfh1_rock_falling_07', -8, 1, 0.05)], [s('rb/bfh1_rock_falling_08', 0, 0.9), s('rb/bfh1_rock_hit_01', 0, 0.9)]]
    R['chop_metal'] = -1, [[s('rb/bfh1_metal_hit_03'), s('rb/bfh1_metal_hit_05', -4)]]
    R['break_wood'] = 1, [[s('rb/bfh1_wood_breaking_03', 0, 0.8), s('rb/bfh1_wood_falling_01', -3), s('rb/bfh1_breaking_01', -8, 0.9)], [s('rb/bfh1_wood_breaking_04', 0, 0.8), s('rb/bfh1_wood_falling_02', -2, 0.9), s('rb/bfh1_breaking_03', -7)]]
    R['break_stone'] = 1, [[s('rb/bfh1_rock_breaking_02', 0, 0.9), s('rr/stones_02', -3), y(tone(0.2, 110, 55), -5)], [s('rb/bfh1_rock_breaking_01', 0, 0.8), s('rr/stones_01', -2), y(tone(0.2, 105, 50), -5)]]
    R['break_metal'] = 0, [[s('rb/bfh1_metal_falling_01'), s('rs/metal_08', -4)], [s('rb/bfh1_metal_falling_02'), s('rs/metal_05', -4)]]
    R['treefall'] = 1, [[s('kr/creak2', -2, 0.55), s('rb/bfh1_wood_breaking_03', 0, 0.7), y(whoosh(1.1, 500, 1500, 1.0, 0.8), -8)]]
    R['treeland'] = 2, [[y(drum(50, 0.5), 0), s('rb/bfh1_wood_falling_01', -3, 0.7), y(whoosh(0.7, 2400, 700, 1.0, 0.12), -6)]]
    # combat feedback
    R['capture'] = 1, [[s('rb/bfh1_wood_hit_02', 0, 0.9), s('rs/pot_01', -4, 0.9), *[(a, t + 0.05) for a, t in tune(mallet, 'G5 D6', 0.07, 0.5, -5)]]]
    R['kill'] = -1, [[s('rb/bfh1_wood_hit_03', -2, 1.1), *tune(mallet, 'E5 B5 E6', 0.055, 0.45, -3)]]
    R['crit'] = -5, [[y(chime('D7', 0.22)), s('ki/tick_004', -3)]]
    R['hitmark'] = -9, [[s('ki/tick_004', 0, 0.9), y(tone(0.045, 1500, 1200), -5)]]
    R['hurt'] = 0, [[s('rb/bfh1_hit_02', 0, 1.3, cut=0.22), s('rr/wood_03', -4, 0.8), y(tone(0.16, 190, 80, 'tri'), -3)], [s('rb/bfh1_hit_07', 0, 0.9, cut=0.22), y(tone(0.16, 170, 75, 'tri'), -3)]]
    R['hurt_shield'] = -2, [[s('rb/bfh1_glass_hit_02', 0, 0.8), y(tone(0.16, 900, 420, 'tri'), -4), y(tone(0.12, 200, 100), -5)]]
    R['shieldbreak'] = 1, [[s('rb/bfh1_glass_breaking_04', 0, 0.9), y(tone(0.4, 900, 160, 'tri', d=0.5), -5), y(tone(0.25, 150, 60), -3)]]
    R['denied'] = -7, [[y(lp(tone(0.09, 230, None, 'square'), 1500)), y(lp(tone(0.12, 180, None, 'square'), 1500), 0, 0.1)]]
    R['alert'] = -3, [[*tune(pluck, 'E5 B5', 0.07, 0.3)]]
    R['telegraph'] = -1, [[*[(a, t) for a, t in tune(brass, 'D4+Ab4 D4+Ab4', 0.13, 0.14, -2)], y(drum(80, 0.2), -4)]]
    R['squares'] = 2, [[y(drum(48, 0.5)), s('rb/bfh1_rock_breaking_01', -3, 0.7), s('ks/explosioncrunch_002', -8, 1.0, cut=0.5, o=0.2)]]
    # reloading and items
    R['reload'] = -5, [[s('kr/metalclick', 0, 1.1, cut=0.16), s('ad/metal-small1', -3, 0.9, 0.2), s('kr/metallatch', 0, 1.0, 0.36)]]
    R['recharge'] = -5, [[y(whoosh(0.5, 500, 2200, 0.6, 0.8)), y(tone(0.5, 330, 660, a=0.3, d=2), -8)]]
    R['reloaded'] = -7, [[s('kr/metallatch', 0, 1.1), y(mallet('B5', 0.25), -4)]]
    R['build_wood'] = -1, [[s('rs/wooden_02'), s('rb/bfh1_wood_hit_02', -2)], [s('rs/wooden_03'), s('rb/bfh1_wood_hit_01', -1)]]
    R['build_stone'] = -1, [[s('rr/item_stone_01', 0, 0.85), s('rs/slam_02', -4), y(tone(0.12, 130, 70), -5)]]
    R['build_marble'] = -1, [[s('rr/item_stone_01', 0, 1.0), s('rr/item_stone_03', -7), y(chime('E5', 0.35), -9), y(tone(0.12, 140, 75), -4)]]
    R['drink'] = -2, [[s('ad/bubble', 0, 1.0), s('ad/bubble2', 0, 1.1, 0.24), s('ad/bubble', 0, 1.2, 0.5), s('ad/bottle', -5, 1.0, 0.72)]]
    R['powerup'] = 0, [[y(tone(0.35, 330, 990, 'tri', a=0.02, d=0.8), -4), *tune(chime, 'G5 C6 E6', 0.08, 0.7, -5), y(sparkle(0.35, 7), -12, 0.1)]]
    R['throw'] = -4, [[y(whoosh(0.26, 420, 1300, 0.7, 0.35)), s('sw/swish-9', -4, 0.7)]]
    R['swing'] = -4, [[y(whoosh(0.2, 520, 1500, 0.7, 0.4)), s(f'sw/swish-{n}', -2, 0.85)] for n in (1, 8, 9)]
    R['chest'] = 0, [[s('kr/dooropen_1', 0, 1.15, cut=0.5, o=0.1), s('kr/metallatch', -2), s('ad/coin', -6, 1.0, 0.28), *[(a, t + 0.26) for a, t in tune(chime, 'C5 E5 G5 B5', 0.06, 0.7, -8)]]]
    R['coin'] = -5, [[s('ad/coin3')], [s('ad/coin3', 0, 1.12)]]
    R['coins'] = -3, [[s('kr/handlecoins2'), s('ad/coin2', -5, 1.0, cut=0.4, o=0.1)], [s('rr/item_coins_01'), s('ad/coin3', -5, 1.05, 0.06)]]
    R['jackpot'] = 1, [[s('kr/handlecoins', 0, 1.0), s('rr/item_coins_04', -3, 1.1, cut=1.0, o=0.3), *tune(mallet, 'C6 E6 G6 C7', 0.07, 0.4, -5)]]
    R['equip'] = -2, [[s('ad/sword-unsheathe2', 0, 0.9), s('kr/metallatch', -1, 1.0, 0.12), y(chime('A5', 0.6), -8, 0.12)]]
    R['pickup'] = -6, [[*tune(mallet, 'E5 A5', 0.05, 0.3), s('kr/cloth2', -10)]]
    R['emote'] = -4, [[*tune(pluck, 'G4 B4 D5 G5', 0.075, 0.5)]]
    # story and menus
    R['ui_tick'] = -10, [[s('ki/tick_002')]]
    R['ui_click'] = -8, [[s('rb/bfh1_wood_hit_01', 0, 1.4), s('ki/click_002', -4)]]
    R['ui_tab'] = -9, [[s('rr/item_stone_02', 0, 0.9), s('rb/bfh1_wood_hit_01', -2, 1.7)]]
    R['ui_open'] = -9, [[s('kr/bookflip3', 0, 0.95), s('rb/bfh1_wood_hit_01', -5, 1.3)]]
    R['ui_close'] = -9, [[s('kr/bookclose'), s('rb/bfh1_wood_hit_01', -6, 1.1)]]
    R['start'] = 0, [[y(whoosh(0.5, 300, 1900, 0.8, 0.7), -7), *tune(brass, 'G4 C5+E5+G5', 0.14, 0.6, -3), y(drum(65, 0.4), -2, 0.14)]]
    R['swap'] = -5, [[y(whoosh(0.24, 600, 2000, 0.7, 0.4)), *tune(pluck, 'D5 A5', 0.06, 0.35, -5)]]
    R['page'] = -6, [[s(f'kr/bookflip{n}')] for n in (1, 2)]
    R['talk'] = -7, [babble(k) for k in range(5)]
    R['buy'] = -3, [[s('kr/handlecoins2'), *tune(mallet, 'G5 C6', 0.08, 0.4, -4)]]
    R['step'] = -3, [[*tune(mallet, 'G5 C6 E6', 0.07, 0.5)]]
    R['quest'] = 0, [[*tune(pluck, 'C4+G4 E5 G5 C6', 0.11, 0.9), *tune(mallet, '- - - C6+E6', 0.11, 0.8, -6)]]
    R['perk'] = -1, [[*tune(mallet, 'A5 C#6 E6 A6', 0.06, 0.6), y(sparkle(0.3, 6), -13, 0.12)]]
    R['levelup'] = 1, [[*tune(brass, 'G4 C5 E5', 0.08, 0.2, -4), *[(a, t + 0.24) for a, t in tune(brass, 'C5+E5+G5', 0.1, 0.8, -5)], *tune(chime, '- - - G5 C6 E6', 0.08, 0.9, -7), y(drum(65, 0.5), -3, 0.24)]]
    R['discover'] = -2, [[*tune(pluck, 'D4+A4 E5 F#5 A5 B5 D6', 0.075, 1.0)]]
    R['shrine'] = -1, [[*tune(chime, 'D4 A4 E5 F5 A5', 0.13, 1.5)]]
    R['rest'] = -2, [[*tune(chime, 'F4+C5 A5 G5 F5', 0.2, 1.3)]]
    R['solved'] = 1, [[*tune(chime, 'C5 E5 G5 B5 E6', 0.09, 1.3), y(sparkle(0.6, 10), -12, 0.3), s('rs/gong_01', -10, 1.2)]]
    R['wrong'] = -4, [[*tune(mallet, 'Eb4 D4', 0.14, 0.45), s('rb/bfh1_wood_hit_01', -5)]]
    R['stone_pick'] = -5, [[s('rr/item_stone_02', 0, 0.8), s('rb/bfh1_rock_falling_05', -4)]]
    R['stone_move'] = -1, [[s('rb/bfh1_wood_hit_02', 0, 0.8), s('rs/pot_01', -2, 0.8), s('rr/item_stone_01', -5, 0.8)]]
    R['clear'] = 1, [[*tune(brass, 'G4 G4 G4', 0.1, 0.12, -4), *[(a, t + 0.3) for a, t in tune(brass, 'C5+E5+G4', 0.1, 0.8, -4)], y(drum(65, 0.4), -2, 0.3)]]
    R['unlock'] = 1, [[*tune(pluck, 'C5 E5 G5 B5 C6 E6 G6', 0.055, 0.9), *tune(chime, '- - - - - - C6+G6', 0.055, 1.0, -6), y(sparkle(0.6, 12), -11, 0.3)]]
    R['horn'] = 1, [[y(brass('G3', 0.34, True), 0), y(brass('C4', 1.0, True), 0, 0.3), y(brass('C3', 1.0, True), -5, 0.3)]]
    R['bossintro'] = 3, [[y(drum(46, 0.5)), y(drum(46, 0.5), 0, 0.28), y(drum(40, 0.9), 2, 0.56), s('rs/gong_01', -5, 0.55, 0.56), *[(a, t + 0.56) for a, t in tune(lambda n, d: brass(n, d, True), 'C3+G3+Eb4', 0.1, 1.3, -5)]]]
    R['phase'] = 2, [[s('rs/gong_01', 0, 0.75), y(whoosh(0.6, 250, 1800, 0.8, 0.8), -6), y(drum(48, 0.6), 0)]]
    R['victory'] = 2, [[*tune(brass, 'C5 C5 C5', 0.12, 0.13, -4), *[(a, t + 0.36) for a, t in tune(brass, 'E5+C5 - G5+E5 - C6+G5+E5', 0.12, 0.42, -5)], *[(a, t + 0.84) for a, t in tune(brass, 'C6+G5+E5+C5', 0.1, 1.2, -7)], y(drum(65, 0.6), -2, 0.84), y(sparkle(0.8, 14), -12, 0.9)]]
    R['defeat'] = 0, [[*tune(lambda n, d: brass(n, d, True), 'C4+Eb4 Bb3+D4 Ab3+C4', 0.3, 0.42, -4), *[(a, t + 0.9) for a, t in tune(lambda n, d: brass(n, d, True), 'G3+B3+D3', 0.1, 1.2, -4)]]]
    R['clock'] = -4, [[s('ki/tick_001', 0, 0.5), s('rs/switch_01', -2, 0.9), s('rb/bfh1_wood_hit_01', -6, 1.4)]]
    R['tick'] = -4, [[y(mallet('C6', 0.18)), s('ki/tick_004', -4)]]
    R['storm'] = 2, [[y(thunder(1.6)), y(whoosh(1.6, 250, 900, 0.9, 0.4), -5), y(brass('D3', 1.1, True), -8, 0.1)]]
    R['firework'] = 1, [[s('rg/fw_02', 0, 1, cut=0.9, o=0.3), y(sparkle(0.6, 12, 1500, 6000, up=False), -12, 0.1)], [s('rg/fw_03', 0, 1, cut=0.95, o=0.3), y(sparkle(0.6, 10, 1300, 5500, up=False), -12, 0.1)], [s('rg/fw_05')]]
    return R


WET = dict(bless=0.6, promote=0.7, checkmate=0.9, summon=0.7, solved=1.0, shrine=1.1, unlock=0.8, levelup=0.6, bossintro=0.9, phase=0.8, horn=0.9, victory=0.9, defeat=0.9, discover=0.9, rest=0.9, clear=0.6, quest=0.6, ult=0.5, thunder=0.6, storm=0.8, firework=0.7, cannonade=0.4, explode=0.35, telegraph=0.3, start=0.6, powerup=0.4, step=0.4, perk=0.5)
TARGET = -15.0


def main():
    names = recipes()
    gap = np.zeros(int(0.07 * SR))
    sync = np.zeros(int(0.5 * SR))
    at = int(0.1 * SR)
    sync[at:at + 60] = 0.9 * np.sign(np.sin(np.arange(60) * 0.4))  # a click the game looks for, to cancel decoder delay
    out, pos, table, rows = [sync], len(sync), {}, []
    for name, (level, variants) in names.items():
        table[name] = []
        for k, layers in enumerate(variants):
            a = mix(layers)
            if name in WET:
                a = verb(a, WET[name], 0.22)
            a = hp(a, 38, 2)
            e = np.abs(a)
            a = a[:np.nonzero(e > e.max() * 0.006)[0][-1] + 1]
            a = a * db(TARGET + level - loudness(a))
            a = fade(limit(a), 0, min(0.05, len(a) / SR / 4))
            table[name].append([round(pos / SR, 4), round(len(a) / SR, 3)])
            rows.append((f'{name}{k + 1 if len(variants) > 1 else ""}', a, loudness(a)))
            out += [a, gap]
            pos += len(a) + len(gap)
    x = np.concatenate(out)
    tmp = os.path.join(SRC, '..', 'sprite.wav')
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    dst = os.path.join(ROOT, 'public/assets/audio')
    os.makedirs(dst, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '112k', os.path.join(dst, 'sfx.mp3')], check=True)
    body = ',\n'.join(f"  {n}: {json.dumps(v, separators=(', ', ': '))}" for n, v in table.items())
    with open(os.path.join(ROOT, 'src/audio/sprite.ts'), 'w') as f:
        f.write(f'// Generated by tools/audio/build_sfx.py: [start, length] in seconds for every take of every sound.\n/** Where the calibration click sits in the file. */\nexport const SYNC = 0.1;\nexport const SPRITE: Record<string, [number, number][]> = {{\n{body},\n}};\n')
    print(f'{len(table)} sounds, {len(rows)} takes, {len(x) / SR:.1f} s, {os.path.getsize(os.path.join(dst, "sfx.mp3")) // 1024} KB')
    loud = [(n, round(l, 1), round(len(a) / SR, 2)) for n, a, l in rows if len(a) / SR > 2.6 or np.abs(a).max() < 0.05]
    if loud:
        print('check:', loud)
    return rows


if __name__ == '__main__':
    rows = main()
    if len(sys.argv) > 2:
        np.savez(sys.argv[2], **{n: a.astype(np.float32) for n, a, _ in rows})
