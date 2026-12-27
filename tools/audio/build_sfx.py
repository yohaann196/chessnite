"""Mix the game's sound effects from recordings (all CC0) and a little synthesis, and pack them into one sprite.

  python tools/audio/build_sfx.py <folder with one sub-folder per sound pack> <folder of the firearm library> [out.npz]

Writes public/assets/audio/sfx.mp3 and src/audio/sprite.ts. The packs are listed in CREDITS.md.
"""
import json, os, subprocess, sys, wave
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from dsp import SR, afar, bell, convolve, crackle, curve, db, drive, env, fade, hp, index, limit, load, loudness, lp, noise, osc, outside, periodic, resample, swept, thunder, tone, verb, whoosh

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
SRC, GUNS = sys.argv[1], sys.argv[2]
PACK = dict(kr='k_rpg', ku='k_ui', kd='k_digital', ki='k_interface', ks='k_scifi', rr='rd_rpg', rb='rd_break', rs='rd_100-cc0-sfx_0', rg='rd_25-cc0-bang-sfx', rf='rd_sci-fi-sfx', ad='ad_rpg', sw='swishes', fz='fantozzi-footsteps', am='amb')
FILES = index(SRC)
cache = {}


def s(key, g=0, r=1.0, at=0.0, cut=None, l=0, h=0, o=0.02, i=0.0, skip=0.0):
    """A recording: gain in dB, playback rate, start time, length, low pass, high pass, fades."""
    p, n = key.split('/')
    if key not in cache:
        cache[key] = load(FILES[f'{PACK[p]}/{n}'.lower()])
    a = cache[key][int(skip * SR):]
    a = resample(a, r)
    if cut:
        a = a[:int(cut * SR)]
    if l:
        a = lp(a, l)
    if h:
        a = hp(a, h)
    return fade(a, i, min(o, len(a) / SR / 2)) * db(g), at


def gun(file, t, g=0, r=1.0, at=0.0, cut=0.8, l=0, h=0, o=0.3):
    """One shot out of a firearm recording: starts at t seconds."""
    key = ('gun', file)
    if key not in cache:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(GUNS, file + '.wav'), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
        cache[key] = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    a = cache[key][max(0, int((t - 0.03) * SR)):int((t + cut / r + 0.2) * SR)]
    e = np.abs(a)
    first = np.argmax(e > e.max() * 0.12)
    a = a[max(0, first - 40):]
    a = resample(a / e.max(), r)[:int(cut * SR)]
    if l:
        a = lp(a, l)
    if h:
        a = hp(a, h)
    return fade(a, 0, min(o, len(a) / SR * 0.8)) * db(g), at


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


def thump(f=70, d=0.3, g=0, at=0.0):
    """The push of air one feels rather than hears."""
    return y(tone(d, f * 2.4, f * 0.6, a=0.001, d=d), g, at)


def rounds(rate, n, g=0):
    """Many shots so fast that they run together."""
    out = []
    rng = np.random.default_rng(int(rate))
    for i in range(n):
        out.append(gun('Tikka/W_24P', 0.75, g + rng.uniform(-2, 0), rng.uniform(0.62, 0.7), i / rate + rng.uniform(0, 0.002), 0.09, l=3800, o=0.05))
    return out


def radio(dur, seed=0, g=0):
    """The noise a set makes while nobody speaks."""
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    a = lp(hp(rng.standard_normal(n), 700), 2600) * (0.75 + 0.25 * np.sin(2 * np.pi * 7 * np.arange(n) / SR + rng.random() * 6))
    return y(fade(a, 0.004, 0.02), g)


def key(at=0.0, g=0):
    return s('ki/switch_002', g, 1.3, at, l=5200)


def beep(f, d=0.07, g=0, at=0.0, soft=2600):
    """A plain instrument tone, without a tail."""
    n = int(d * SR)
    a = np.sin(2 * np.pi * f * np.arange(n) / SR) + 0.18 * np.sin(2 * np.pi * 2 * f * np.arange(n) / SR)
    k = np.minimum(1, np.minimum(np.arange(n), n - 1 - np.arange(n)) / (0.004 * SR))
    return y(lp(a * k, soft), g, at)


def low(f, d=1.2, g=0, at=0.0):
    """A struck low string with a slow tail: the only musical colour the interface uses."""
    n = int(d * SR)
    t = np.arange(n) / SR
    a = sum(np.sin(2 * np.pi * f * k * t * (1 + 0.0006 * k * k)) * np.exp(-t * (2.2 + k * 1.5) / d) / k for k in range(1, 9))
    a += lp(noise(d), 500) * np.exp(-t * 30) * 2
    return y(fade(a, 0.002, 0.1), g, at)


SAND = ['fz/fantozzi-sandl1', 'fz/fantozzi-sandr1', 'fz/fantozzi-sandl2', 'fz/fantozzi-sandr2']
STONE = ['fz/fantozzi-stonel1', 'fz/fantozzi-stoner1', 'fz/fantozzi-stonel2', 'fz/fantozzi-stoner2']


def guns():
    """kind: (loudness, layers of the dry shot per take, wet share, metres for the far version or None)"""
    G = {}
    click = lambda g=-17, at=0.045: s('kr/metalclick', g, 1.5, at, cut=0.07, h=900)
    bolt = lambda g=-18, at=0.05: s('kr/metallatch', g, 1.7, at, cut=0.08, h=1100)
    G['rifle'] = 2, [[gun('SKS/U_19P', t, 0, r), gun('Savage 10 .300 Blackout/T_17P', 0.86, -7, 0.86, cut=0.5), thump(66, 0.22, -7), click()] for t, r in ((2.61, 1.0), (8.01, 0.97), (12.78, 1.02))], 0.24
    G['akm'] = 2, [[gun('AK-47/C_28P', t, 0, r), gun('AK-47/C_31P', 4.41, -7, 1.0, cut=0.6), thump(72, 0.18, -8), bolt()] for t, r in ((0.61, 0.98), (3.25, 1.0), (6.02, 0.96))], 0.2
    G['smg'] = 0, [[gun('Carl Gustav M45/G_31P', t, 0, r, cut=0.5), gun('Walther PPQ/X_31P', 1.08, -7, 0.94, cut=0.4), thump(92, 0.12, -10), bolt(-15, 0.03)] for t, r in ((0.31, 1.0), (3.5, 0.97), (6.72, 1.03))], 0.15
    G['mp'] = 0, [[gun('Bersa/F_41P', t, 0, r, cut=0.45), gun('Carl Gustav M45/G_31P', 3.5, -7, 1.16, cut=0.35), thump(105, 0.1, -11), bolt(-16, 0.025)] for t, r in ((0.43, 1.08), (4.8, 1.12), (0.43, 1.15))], 0.13
    G['pistol'] = 0, [[gun('Walther PPQ/X_31P', t, 0, r, cut=0.6), gun('1911/A_42P', 0.94, -4, 0.98, cut=0.5), thump(88, 0.15, -9), bolt(-15, 0.05)] for t, r in ((1.08, 0.98), (5.24, 1.0), (1.08, 0.95))], 0.18
    G['quiet'] = -7, [[gun('Ruger Mark III/R_30P', t, -2, 0.8, cut=0.16, l=1500), y(whoosh(0.16, 2600, 700, 0.9, 0.08), -5), s('kr/metallatch', -7, 1.55, 0.012, cut=0.09), thump(85, 0.07, -8)] for t in (0.45, 3.87)], 0.04
    G['shotgun'] = 3, [[gun('Mossberg/N_26P', t, 0, r, cut=1.0), gun('Nova/O_21P', 0.43, -5, 0.9, cut=0.6), thump(52, 0.3, -5)] for t, r in ((0.78, 0.96), (4.57, 0.93))], 0.26
    G['heavy'] = 3, [[gun('Mossberg/N_30P', 1.69, 0, r, cut=0.6), gun('Mosin Nagant/M_26P', 1.13, -5, 0.8, cut=0.6), thump(50, 0.24, -4), s('ks/impactmetal_001', -17, 0.9, 0.05, cut=0.12)] for r in (0.84, 0.8, 0.87)], 0.22
    G['sniper'] = 4, [[gun('Tikka/W_24P', t, 0, 0.94, cut=1.2), gun('Mosin Nagant/M_26P', 6.1, -5, 0.85, cut=0.9), gun('Tikka/W_29P', 0.57, -8, 0.9, cut=1.0), thump(48, 0.34, -5)] for t in (0.75, 5.37)], 0.36
    G['lmg'] = 2, [[gun('AR-15/D_24P', t, 0, r, cut=0.6), gun('Mosin Nagant/M_26P', 10.74, -6, 0.98, cut=0.5), thump(64, 0.17, -6), bolt(-15, 0.035)] for t, r in ((0.54, 0.88), (3.91, 0.86), (0.54, 0.91))], 0.2
    G['lever'] = 3, [[gun('Marlin 336/I_17P', t, 0, 0.95, cut=1.0), gun('Model 1894/L_23P', 0.57, -6, 0.9, cut=0.6), thump(56, 0.26, -6)] for t in (0.6, 6.84)], 0.28
    G['launcher'] = 1, [[s('rg/cannon_05', 0, 0.72, cut=0.5, l=1500, o=0.2), gun('Model 12/K_22P', 0.84, -9, 0.55, cut=0.4, l=900), thump(74, 0.24, 0), s('kr/metallatch', -14, 0.9, 0.03), y(whoosh(0.3, 900, 400, 0.8, 0.1), -9)]], 0.2
    G['seeker'] = 2, [[gun('Model 12/K_22P', 0.84, -4, 0.5, cut=0.35, l=1600), y(whoosh(1.1, 1500, 420, 1.5, 0.1), -1), s('ks/thrusterfire_003', -8, 0.8, cut=0.9, o=0.5, l=2600), thump(60, 0.3, -4)]], 0.25
    return G


def recipes():
    """id: (level in dB around the common loudness, list of variants). A variant is a list of layers."""
    R = {}
    cloth = lambda g=-9, r=1.0, at=0.0, n=1: s(f'kr/cloth{n}', g, r, at, cut=0.3)
    gear = lambda g=-12, r=1.0, at=0.0: s('ad/chainmail1', g, r, at, cut=0.2, l=5000)
    # ------------------------------------------------------------ feet and body
    R['step_grass'] = -4, [[s(k, 0, 1.02, l=2600), s(f'kr/footstep0{n}', -4, 0.86, l=1300), gear(-19, 1.2)] for k, n in zip(SAND, (0, 1, 2, 7))]
    R['step_dirt'] = -4, [[s(f'kr/footstep0{n}', 0, 0.86, l=2700), s(k, -7, 0.92, l=2600), gear(-19, 1.2)] for k, n in zip(SAND, (4, 5, 6, 9))]
    R['step_stone'] = -4, [[s(k, 0, 0.9), s('kr/footstep09', -8, 0.8, l=1500), gear(-18, 1.2)] for k in STONE]
    R['step_sand'] = -4, [[s(k, 0, 0.9, l=5000), s('kr/footstep05', -9, 0.8, l=1000)] for k in SAND]
    R['step_snow'] = -4, [[s(k, 0, 0.7, l=2600), s('ki/scratch_001', -12, 0.6, 0.02), s('ki/scratch_003', -15, 0.5, 0.06)] for k in SAND]
    R['step_water'] = -4, [[y(whoosh(0.24, 700 + 200 * i, 2100, 0.9, 0.2)), s('rs/splash_01', -9, 1.3 + 0.1 * i, cut=0.25, o=0.1)] for i in range(3)]
    R['step_wood'] = -4, [[s(f'rb/bfh1_wood_hit_0{n}', 0, 0.7, l=2600), s('kr/footstep09', -3, 0.85), gear(-18, 1.2)] for n in (1, 2, 3)]
    R['jump'] = -10, [[cloth(0, 1.1, n=4), gear(-6), s('kr/footstep04', -5, 1.0, l=1800)], [cloth(0, 1.15, n=2), gear(-6, 1.1), s('kr/footstep05', -5, 1.0, l=1800)]]
    R['land'] = -3, [[s('kr/footstep04', 0, 0.68), s('rb/bfh1_hit_02', -6, 1.0, cut=0.22, l=1800), gear(-8), cloth(-9, n=2)], [s('kr/footstep09', 0, 0.68), s('rb/bfh1_hit_02', -7, 0.9, cut=0.22, l=1800), gear(-8, 0.9), cloth(-9, n=3)]]
    R['splash'] = -1, [[s('rs/splash_01', 0, 0.85)], [s('rs/splash_02', 0, 0.85)]]
    R['roll'] = -6, [[cloth(0, 0.9), s('kr/footstep05', -3, 0.7, 0.05, l=1500), gear(-7, 0.9, 0.1), s('kr/cloth3', -5, 0.9, 0.16), s('kr/footstep04', -6, 0.75, 0.26, l=1600)]]
    R['slide'] = -4, [[y(whoosh(0.7, 2600, 900, 1.2, 0.12), -2), s('fz/fantozzi-sandl3', -2, 0.55, cut=0.6, o=0.3), gear(-10, 0.9), cloth(-6, 0.7)]]
    R['swing'] = -5, [[s(f'sw/swish-{n}', 0, 0.75), cloth(-8, 1.1)] for n in (1, 8, 9)]
    R['melee'] = 0, [[s('rb/bfh1_hit_06', 0, 0.85), s('rr/wood_03', -4, 0.7), s('ks/impactmetal_002', -13, 1.1, cut=0.12), thump(80, 0.14, -4)], [s('rb/bfh1_hit_07', 0, 0.85), s('rr/wood_05', -4, 0.7), thump(75, 0.14, -4)]]
    R['glide'] = 0, [[s('ad/cloth-heavy', 0, 0.6), y(whoosh(0.5, 260, 900, 1.0, 0.25), 0), thump(60, 0.25, -5, 0.28), s('kr/cloth4', -4, 0.6, 0.25)]]
    R['canopy'] = R['glide']
    R['down'] = 0, [[s('rb/bfh1_hit_02', 0, 0.7, cut=0.4, l=1600), gear(-6, 0.8, 0.05), cloth(-4, 0.7, 0.04), s('kr/footstep04', -3, 0.55, 0.2, l=1200), s('kr/dropleather', -4, 0.7, 0.26)], [s('rb/bfh1_hit_07', 0, 0.65, cut=0.4, l=1600), gear(-6, 0.75, 0.08), s('kr/dropleather', -3, 0.65, 0.22), s('kr/footstep05', -4, 0.55, 0.16, l=1200)]]
    # ------------------------------------------------------------ handling weapons
    mag_out = lambda at=0.0, r=1.0: [s('kr/metallatch', -2, 1.25 * r, at, cut=0.12), s('kr/metalclick', 0, 0.9 * r, at + 0.05, cut=0.14), s('kr/handlesmallleather', -8, 1.0, at + 0.08, cut=0.25)]
    mag_in = lambda at=0.0, r=1.0: [s('kr/handlesmallleather2', -9, 1.1, at - 0.12 if at > 0.12 else 0, cut=0.2), s('ks/impactmetal_003', -9, 1.35 * r, at, cut=0.08), s('kr/metallatch', 0, 0.95 * r, at + 0.012, cut=0.18)]
    rack = lambda at=0.0, r=1.0, g=0: [s('kr/drawknife2', g - 9, 1.6 * r, at, cut=0.1, h=700), s('kr/metallatch', g - 1, 1.15 * r, at + 0.06, cut=0.12), s('kr/metalclick', g + 1, 0.8 * r, at + 0.17, cut=0.16), s('ks/impactmetal_001', g - 12, 1.3 * r, at + 0.17, cut=0.1)]
    shell = lambda at, r=1.0: [s('kr/metalclick', -3, 1.2 * r, at, cut=0.09, l=4000), s('rr/item_wood_01', -6, 1.3 * r, at + 0.03, cut=0.12)]
    R['reload_rifle'] = -5, [[*mag_out(), *mag_in(1.0), *rack(1.55)]]
    R['reload_akm'] = -5, [[*mag_out(0, 0.88), *mag_in(1.0, 0.85), *rack(1.55, 0.9)]]
    R['reload_smg'] = -5, [[*mag_out(0, 1.1), *mag_in(0.8, 1.15), *rack(1.2, 1.15)]]
    R['reload_mp'] = -6, [[*mag_out(0, 1.2), *mag_in(0.7, 1.25), *rack(1.05, 1.3)]]
    R['reload_pistol'] = -6, [[*mag_out(0, 1.25), *mag_in(0.65, 1.3), s('kr/metallatch', 0, 1.35, 0.98, cut=0.12), s('kr/metalclick', -2, 1.3, 1.0, cut=0.1)]]
    R['reload_quiet'] = -7, [[*mag_out(0, 1.15), *mag_in(0.85, 1.2), *rack(1.25, 1.2, -3)]]
    R['reload_shotgun'] = -5, [[*shell(0.1), *shell(0.55, 1.05), *shell(1.0, 0.97), *rack(1.5, 0.85)]]
    R['reload_heavy'] = -4, [[s('rs/metal_05', -7, 0.8, cut=0.3, o=0.1), *mag_out(0.1, 0.75), s('kr/handlesmallleather', -4, 0.7, 0.7), *mag_in(1.35, 0.7), s('rs/slam_02', -9, 1.4, 1.95, cut=0.2), *rack(2.2, 0.75)]]
    R['reload_sniper'] = -5, [[*rack(0, 0.95), *mag_out(0.5), *mag_in(1.35, 0.95), *rack(1.9, 0.9)]]
    R['reload_lmg'] = -4, [[s('rs/metal_05', -8, 1.0, cut=0.25, o=0.1), *mag_out(0.3, 0.8), s('ad/chainmail2', -4, 1.0, 0.9, cut=0.7, o=0.2), *mag_in(1.8, 0.8), s('rs/slam_02', -7, 1.6, 2.5, cut=0.18), *rack(2.95, 0.85)]]
    R['reload_launcher'] = -4, [[s('kr/metallatch', 0, 0.75), *shell(0.55, 0.7), *shell(1.05, 0.72), s('rs/slam_02', -7, 1.5, 1.6, cut=0.2), s('kr/metallatch', 0, 0.8, 1.62)]]
    R['reload_seeker'] = -4, [[s('kr/metallatch', 0, 0.7), s('kr/handlesmallleather', -3, 0.6, 0.5), s('rs/slam_03', -6, 1.3, 1.3, cut=0.25), s('kr/metallatch', 0, 0.75, 1.5), beep(1180, 0.07, -11, 1.95), beep(1180, 0.07, -11, 2.07)]]
    R['reload_lever'] = -5, [[*shell(0.1, 1.1), *shell(0.5, 1.15), *shell(0.9, 1.08), *rack(1.35, 0.95)]]
    R['reload_bow'] = -9, [[s('ad/wood-small', 0, 1.1), s('kr/handlesmallleather', -3, 1.1, 0.03, cut=0.3)]]
    R['reload_flamer'] = -4, [[s('kr/metallatch', 0, 0.7), y(whoosh(0.7, 3800, 1800, 0.8, 0.1), -9, 0.1), s('rs/tools_02', -5, 0.9, 1.2, cut=0.6), s('kr/metallatch', 0, 0.65, 2.2)]]
    R['dry'] = -10, [[s('kr/metalclick', 0, 1.5, cut=0.08)]]
    R['draw'] = -10, [[s('kr/handlesmallleather2', 0, 1.1, cut=0.3), s('kr/metallatch', -5, 1.3, 0.16, cut=0.1), gear(-9, 1.1)], [s('kr/handlesmallleather', 0, 1.1, cut=0.3), s('kr/metalclick', -5, 1.2, 0.18, cut=0.1), gear(-9, 1.0)]]
    R['aim'] = -16, [[s('kr/handlesmallleather', 0, 1.3, cut=0.16, l=3500), s('ki/tick_002', -10, 0.9)]]
    R['bowdraw'] = -9, [[s('kr/creak1', 0, 1.5, cut=0.5, h=300), s('kr/handlesmallleather', -4, 1.0)]]
    R['gun_bow'] = -4, [[y(tone(0.14, 210, 120, 'tri', a=0.001, d=0.1)), s('sw/swish-9', -2, 1.1), s('rb/bfh1_wood_hit_03', -9, 1.5, cut=0.08), y(whoosh(0.2, 2200, 900, 0.7, 0.12), -6)], [y(tone(0.14, 200, 112, 'tri', a=0.001, d=0.1)), s('sw/swish-1', -2, 1.15), s('rb/bfh1_wood_hit_03', -9, 1.4, cut=0.08), y(whoosh(0.2, 2300, 950, 0.7, 0.12), -6)]]
    R['flamer'] = -3, [[y(whoosh(0.42, 500 + 120 * k, 900, 1.6, 0.25)), s(f'rr/spell_fire_0{n}', -3, 0.8, cut=0.4, o=0.2), y(lp(noise(0.42), 300) * np.hanning(int(0.42 * SR)), -3)] for k, n in enumerate((3, 5, 7))]
    R['casing'] = -17, [[s('ad/coin2', 0, 1.5, cut=0.22, h=1800, o=0.12)], [s('ad/coin', 0, 1.6, cut=0.22, h=1800, o=0.12)], [s('ad/coin3', 0, 1.45, cut=0.25, h=1800, o=0.12)]]
    # ------------------------------------------------------------ rounds passing and hitting
    snap = lambda seed: y(hp(np.concatenate([np.linspace(0, 1, 6), np.linspace(1, -1, 26), np.linspace(-1, 0, 8), np.zeros(600)]) + np.random.default_rng(seed).standard_normal(640) * 0.02, 900), 0)
    R['whiz'] = -2, [[snap(k), y(whoosh(0.16, 4200 - 500 * k, 1300, 0.8, 0.16), -9, 0.002), y(tone(0.11, 1900 - 200 * k, 900, 'tri', a=0.01, d=0.1), -21, 0.004)] for k in range(3)]
    ping = lambda f, d, k: [y(swept(d, f, f * k, 'tri', 0.7) * env(int(d * SR), 0.004, d * 0.9) * (1 + 0.5 * np.sin(2 * np.pi * 41 * np.arange(int(d * SR)) / SR)), -6), y(whoosh(d, f * 1.2, f * k, 0.25, 0.1), 0)]
    R['ricochet'] = -6, [[*ping(4300, 0.42, 0.42), snap(5)], [*ping(3500, 0.5, 0.5), snap(6)], [*ping(5200, 0.34, 0.36), snap(7)]]
    R['impact_dirt'] = -5, [[s('kr/footstep05', 0, 0.85, l=1800), y(whoosh(0.2, 1500, 500, 1.3, 0.05), -3), thump(95, 0.07, -5)], [s('kr/footstep06', 0, 0.85, l=1800), y(whoosh(0.22, 1300, 450, 1.3, 0.05), -3), thump(88, 0.07, -5)]]
    R['impact_stone'] = -4, [[snap(8), s('rr/item_stone_01', 0, 1.25), s('rb/bfh1_rock_hit_01', -4, 1.2), s('rb/bfh1_rock_falling_07', -11, 1.3, 0.04, cut=0.3, o=0.2)], [snap(9), s('rb/bfh1_rock_falling_04', 0, 1.3, cut=0.3, o=0.2), s('rb/bfh1_rock_hit_01', -2, 1.05)]]
    R['impact_metal'] = -4, [[snap(10), s('rb/bfh1_metal_hit_02', 0, 1.15)], [snap(11), s('rb/bfh1_metal_hit_04', 0, 1.2)], [snap(12), s('ks/impactmetal_004', 0, 1.3), s('rs/metal_08', -8, 1.3, cut=0.4, o=0.2)]]
    R['impact_wood'] = -4, [[snap(13), s('rb/bfh1_wood_hit_03', 0, 1.0), s('kr/chop', -4, 1.2)], [snap(14), s('rb/bfh1_wood_hit_02', 0, 1.15), s('kr/chop', -5, 1.3)]]
    R['impact_plant'] = -9, [[y(whoosh(0.18, 2600, 1500, 1.0, 0.1)), s('fz/fantozzi-sandr3', -5, 1.5, l=5000)], [y(whoosh(0.16, 3000, 1700, 1.0, 0.1)), s('fz/fantozzi-sandl3', -5, 1.6, l=5000)]]
    R['impact_cloth'] = -8, [[s('kr/dropleather', 0, 1.3, cut=0.2), thump(120, 0.06, -5)]]
    R['impact_water'] = -4, [[s('rs/splash_02', 0, 1.5, cut=0.45, o=0.2), y(whoosh(0.2, 900, 2600, 0.8, 0.2), -7)]]
    R['impact_crystal'] = -5, [[snap(15), s('rb/bfh1_glass_hit_01')], [snap(16), s('rb/bfh1_glass_hit_02')]]
    R['hit_body'] = -4, [[s('rb/bfh1_hit_06', 0, 0.9, cut=0.16, l=2400), s('kr/dropleather', -4, 1.1, cut=0.18), thump(110, 0.07, -3)], [s('rb/bfh1_hit_07', 0, 0.95, cut=0.16, l=2400), s('kr/dropleather', -4, 1.2, cut=0.18), thump(100, 0.07, -3)], [s('rr/wood_05', 0, 0.7, cut=0.16, l=1900), s('kr/cloth1', -5, 1.2, cut=0.2), thump(105, 0.07, -3)]]
    R['hit_plate'] = -4, [[s('rb/bfh1_rock_hit_01', 0, 1.35, cut=0.14), s('ks/impactmetal_000', -9, 1.5, cut=0.1), thump(120, 0.08, -4)], [s('rb/bfh1_rock_hit_01', 0, 1.5, cut=0.14), s('ks/impactmetal_003', -9, 1.4, cut=0.1), thump(125, 0.08, -4)]]
    R['platebreak'] = 0, [[s('rb/bfh1_rock_breaking_02', 0, 1.35, cut=0.5, o=0.2), s('ks/impactmetal_002', -5, 0.9, cut=0.3, o=0.1), s('rb/bfh1_rock_falling_08', -7, 1.4, 0.08, cut=0.4, o=0.2), thump(80, 0.16, -3)]]
    # ------------------------------------------------------------ explosions
    debris = lambda at=0.35, g=-13: [s('rb/bfh1_rock_falling_01', g, 0.9, at, cut=1.0, o=0.5), s('rb/bfh1_rock_falling_06', g - 2, 1.1, at + 0.22, cut=0.9, o=0.5)]
    boom = lambda r, k: [gun('Mossberg/N_26P', (0.78, 4.57)[k % 2], 0, 0.42 * r, cut=1.5, o=1.0), gun('Tikka/W_24P', 0.75, -3, 0.33 * r, cut=1.6, o=1.1), s('ks/lowfrequency_explosion_000', -2, 1.0 * r, cut=1.6, o=0.9), thump(42 * r, 0.6, 0), snap(20 + k)]
    R['blast_small'] = 2, [[gun('Mossberg/N_30P', 1.69, 0, 0.62, cut=0.9, o=0.6), s('rg/bang_04', -3, 0.8), thump(58, 0.32, -1), snap(17), *debris(0.25, -16)], [gun('Nova/O_21P', 0.43, 0, 0.6, cut=0.9, o=0.6), s('rg/bang_06', -3, 0.75), thump(55, 0.32, -1), snap(18), *debris(0.22, -16)]]
    R['blast'] = 4, [[*boom(1.1, 0), s('rg/bang_01', -5, 0.6), *debris()], [*boom(1.0, 1), s('rg/bang_04', -5, 0.55), *debris(0.4)]]
    R['blast_big'] = 5, [[*boom(0.82, 0), s('rg/cannon_01', -3, 0.55, o=0.4), y(lp(noise(2.0), 160) * np.exp(-np.arange(int(2.0 * SR)) / SR * 2.4), -4), *debris(0.5, -11)], [*boom(0.76, 1), s('rg/cannon_02', -3, 0.5, o=0.4), y(lp(noise(2.0), 150) * np.exp(-np.arange(int(2.0 * SR)) / SR * 2.4), -4), *debris(0.55, -11)]]
    fall = lambda d, a, b: y(swept(d, a, b, 'sine', 0.8) * np.linspace(0.05, 1, int(d * SR)) ** 2 + 0.7 * whoosh(d, a * 1.5, b * 1.2, 0.35, 0.96), 0)
    R['incoming'] = 0, [[fall(1.0, 1650, 620)], [fall(1.0, 1500, 560)]]
    R['mortar_far'] = -1, [[s('rg/cannon_05', 0, 0.55, l=620, cut=0.7, o=0.3), thump(60, 0.3, -1), s('ks/impactmetal_001', -14, 0.7, 0.01, l=1500, cut=0.3, o=0.2)]]
    R['guns_far'] = -6, [[y(afar(mix([thump(38, 0.5, 0), (thunder(1.0) * db(-8), 0.02)]), 900, 3.0, k + 5), 0)] for k in range(3)]
    R['flashbang'] = 5, [[gun('AR-15/D_24P', 0.54, 0, 0.9, cut=0.7), s('rg/bang_10', -2, 0.9), snap(19), thump(70, 0.2, -4)]]
    R['tinnitus'] = -12, [[y(fade(np.sin(2 * np.pi * 5200 * np.arange(int(3.2 * SR)) / SR) + 0.5 * np.sin(2 * np.pi * 6130 * np.arange(int(3.2 * SR)) / SR), 0.03, 3.0))]]
    R['hiss'] = -3, [[y(fade(hp(noise(2.2), 1400), 0.05, 1.8)), s('rg/fw_03', -9, 0.7, cut=0.5, o=0.3, l=2600), y(lp(noise(2.2), 420) * np.linspace(1, 0, int(2.2 * SR)), -6)]]
    R['frost'] = -1, [[y(fade(hp(noise(1.5), 2600), 0.02, 1.3)), s('rs/glass_04', -8, 0.7), thump(70, 0.2, -5), s('ki/scratch_004', -13, 0.5, 0.2)]]
    R['icebreak'] = -2, [[s('rb/bfh1_glass_breaking_03', 0, 0.9)], [s('rb/bfh1_glass_breaking_04', 0, 1.0)]]
    R['firebreak'] = 2, [[y(whoosh(1.8, 260, 620, 1.7, 0.2)), s('rr/spell_fire_05', -2, 0.55, cut=1.6, o=0.8), s('rr/spell_fire_03', -4, 0.6, 0.2, cut=1.4, o=0.7), y(crackle(1.8, 55, 900), -9), thump(55, 0.35, -5)]]
    R['cannon'] = 4, [[*rounds(62, 58), y(lp(noise(1.3), 240) * np.exp(-np.arange(int(1.3 * SR)) / SR * 2), -3)]]
    # ------------------------------------------------------------ aircraft and machines
    n = int(5.4 * SR)
    t = np.arange(n) / SR
    near = 1 / (1 + ((t - 2.55) / 0.55) ** 2)
    roar = periodic(n, lambda f: 1 / np.sqrt(1 + (f / 900) ** 2) / np.sqrt(1 + (70 / f) ** 4), 4)
    howl = periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 2300) / 0.5) ** 2), 5)
    bass = periodic(n, lambda f: 1 / (1 + (f / 170) ** 3), 6)
    late = 1 / (1 + (np.maximum(0, t - 2.55) / 1.1) ** 2) * (t > 2.0) * np.clip((t - 2.0) / 0.7, 0, 1)
    R['jet'] = 4, [[y(fade(drive(roar * (0.12 + near) * 2.2 + howl * near ** 1.5 * 0.7 * (t < 2.9) * np.clip((2.9 - t) / 0.5, 0, 1) + bass * late * 2.2, 1.2), 0.8, 1.6))]]
    n2 = int(1.5 * SR)
    R['missile_in'] = 3, [[y(fade(whoosh(1.5, 380, 1500, 1.5, 0.9) + 0.8 * lp(noise(1.5), 300) * np.linspace(0, 1, n2) ** 2 * 3, 0.1, 0.02))]]

    def props(sec, base, detune, breath, seed, top=5200):
        """Four electric motors that never quite agree; repeats after `sec`."""
        n = int(sec * SR)
        t = np.arange(n) / SR
        a = np.zeros(n)
        for k, d in enumerate(detune):
            f = round((base + d) * sec) / sec
            wob = 1 + 0.12 * np.sin(2 * np.pi * (k + 2) / sec * t + k)
            for h in range(1, 14):
                if f * h < top:
                    a += np.sin(2 * np.pi * f * h * t + k * h) / h ** 0.85 * wob
        return y(a / np.abs(a).max() + periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 2600) / 0.9) ** 2), seed) * breath, 0)

    R['drone'] = -3, [[props(1.2, 196, (-7, -2, 4, 9), 0.35, 7)]]
    R['drone_heavy'] = 0, [[props(1.6, 104, (-4, -1, 2, 5), 0.5, 8, 3000)]]
    dive = swept(1.3, 210, 470, 'saw', 1.4) + swept(1.3, 218, 486, 'saw', 1.4)
    R['drone_dive'] = 0, [[y(fade(lp(dive, 4800) * np.linspace(0.3, 1, len(dive)), 0.05, 0.05)), y(whoosh(1.3, 900, 2600, 0.8, 0.95), -8)]]

    def heli(sec, blades, seed):
        """Blade slap, turbine, gearbox. `blades` slaps in `sec` seconds, so that it loops."""
        n = int(sec * SR)
        t = np.arange(n) / SR
        ph = (t * blades / sec) % 1
        slap = np.exp(-ph * 9) * (1 - np.exp(-ph * 90))
        even = 1 + 0.16 * (np.floor(t * blades / sec) % 2)
        wash = periodic(n, lambda f: 1 / np.sqrt(1 + (f / 520) ** 3) / np.sqrt(1 + (45 / f) ** 4), seed)
        air = periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 1700) / 1.1) ** 2), seed + 1)
        low = periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 62) / 0.5) ** 2), seed + 2)
        turb = sum(np.sin(2 * np.pi * round(f * sec) / sec * t) * g for f, g in ((1180, 0.5), (2360, 0.22), (3110, 0.13), (640, 0.3)))
        a = low * slap * even * 2.6 + wash * (0.35 + slap * even * 1.5) + air * (0.12 + slap * 0.5) + turb * 0.05
        return y(drive(a / np.abs(a).max(), 1.5))

    R['heli'] = 4, [[heli(2.2, 24, 11)]]
    R['heli_in'] = 1, [[heli(2.2, 24, 11)]]  # the same from inside: the engine closes the top end

    def hum(sec, f0, rough, seed):
        n = int(sec * SR)
        t = np.arange(n) / SR
        q = round(f0 * sec) / sec
        a = sum(np.sin(2 * np.pi * q * h * t + h * h) / h ** 1.1 for h in (1, 2, 3, 4, 6, 8, 11))
        return y(a / np.abs(a).max() * (1 + rough * np.sin(2 * np.pi * round(12.5 * sec) / sec * t)) + 0.35 * periodic(n, lambda f: 1 / (1 + (f / 700) ** 2), seed))

    R['generator'] = -5, [[hum(1.6, 50, 0.5, 21)]]
    R['transformer'] = -9, [[hum(1.0, 100, 0.02, 22)]]
    n = int(3.0 * SR)
    R['river'] = -6, [[y(periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 900) / 1.3) ** 2), 31) + 0.6 * periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 260) / 0.8) ** 2), 32))]]
    R['falls'] = -1, [[y(periodic(n, lambda f: 1 / np.sqrt(1 + (f / 700) ** 1.5) / np.sqrt(1 + (50 / f) ** 4), 33))]]
    k = np.zeros(n)
    rng = np.random.default_rng(41)
    for i in rng.integers(0, n - 900, 190):
        m = rng.integers(60, 700)
        k[i:i + m] += rng.standard_normal(m) * np.linspace(1, 0, m) ** 2 * rng.uniform(0.1, 1) ** 2
    R['fire'] = -6, [[y(hp(k, 900) * 0.8 + 0.5 * periodic(n, lambda f: 1 / (1 + (f / 300) ** 2) / np.sqrt(1 + (60 / f) ** 4), 42) + 0.12 * periodic(n, lambda f: np.exp(-0.5 * (np.log2(f / 2200) / 1.0) ** 2), 43))]]
    R['static'] = -8, [[y(periodic(int(2.0 * SR), lambda f: np.exp(-0.5 * (np.log2(f / 1500) / 0.8) ** 2), 44) * (0.8 + 0.2 * np.sin(2 * np.pi * 3 * np.arange(int(2.0 * SR)) / SR / 2.0 * 2)))]]
    R['siren'] = 1, [[y(lp(swept(1.6, 330, 560, 'saw', 0.6), 2200)), y(lp(swept(1.6, 560, 330, 'saw', 1.4), 2200), 0, 1.6)]]
    # ------------------------------------------------------------ gadgets
    R['dart'] = -7, [[y(whoosh(0.14, 1800, 700, 0.9, 0.06)), s('kr/metallatch', -6, 1.5, cut=0.1), thump(100, 0.06, -7)]]
    R['pin'] = -8, [[s('kr/metalclick', 0, 1.6, cut=0.1, h=700), s('ad/metal-small2', -4, 1.4, 0.05, cut=0.16)]]
    R['throw'] = -7, [[s('sw/swish-9', 0, 0.7), cloth(-5, 1.1), gear(-10)]]
    R['clank'] = -6, [[s('rb/bfh1_metal_hit_05', 0, 1.4, cut=0.18), s('rr/item_stone_02', -5, 1.2)], [s('rs/metal_02', 0, 1.4, cut=0.18), s('rr/item_stone_02', -5, 1.3)]]
    R['thud'] = -7, [[s('kr/footstep05', 0, 0.8, l=1500), s('kr/metalclick', -12, 1.1, cut=0.1)], [s('kr/footstep06', 0, 0.8, l=1500), s('kr/metalclick', -12, 1.2, cut=0.1)]]
    R['stick'] = -6, [[s('kr/dropleather', 0, 1.1, cut=0.18), s('kr/metallatch', -4, 1.3, 0.03, cut=0.1), beep(1480, 0.04, -12, 0.12)]]
    R['sensor'] = -8, [[s('kr/metallatch', 0, 1.3, cut=0.1), beep(1240, 0.05, -5, 0.1), beep(1650, 0.05, -5, 0.18)]]
    R['ping'] = -8, [[beep(1650, 0.045, 0), beep(1650, 0.045, -3, 0.085)]]
    R['ping_low'] = -13, [[beep(880, 0.05, 0)]]
    R['ghost'] = -7, [[cloth(0, 0.8), y(whoosh(0.5, 900, 300, 0.9, 0.2), -5), s('kr/metallatch', -10, 1.4, 0.1, cut=0.1)]]
    R['brace'] = -5, [[s('kr/metallatch', 0, 0.85), s('ks/impactmetal_001', -9, 1.0, 0.04, cut=0.12), s('kr/footstep04', -5, 0.8, 0.12, l=1600), gear(-7, 0.9)]]
    R['plate'] = -6, [[s('kr/handlesmallleather', 0, 0.9), s('kr/cloth1', -4, 0.9, 0.2), s('kr/handlesmallleather2', -2, 0.85, 0.5)]]
    R['plate_in'] = -4, [[s('rb/bfh1_rock_hit_01', 0, 0.85, cut=0.16, l=2600), s('kr/dropleather', -2, 0.9, 0.02), s('kr/metalclick', -8, 1.1, 0.12, cut=0.1)]]
    R['medkit'] = -7, [[s('rr/item_misc_01', 0, 0.9), s('rs/paper_02', -2, 1.1, 0.25, cut=0.7, o=0.2), s('kr/cloth4', -3, 1.0, 0.9), s('rs/paper_01', -4, 1.2, 1.4, cut=0.5, o=0.2)]]
    R['healed'] = -9, [[s('kr/clothbelt', 0, 1.0), s('kr/beltHandle1', -3, 1.0, 0.18, cut=0.3)]]
    R['radio'] = -8, [[key(), (radio(0.12, 1)[0] * db(-2), 0.05), (radio(0.42, 2)[0] * db(-9), 0.16), key(0.6, -2), (radio(0.07, 3)[0] * db(-4), 0.62)]]
    R['radio_in'] = -10, [[key(), (radio(0.14, 4)[0] * db(-3), 0.03)]]
    R['radio_out'] = -10, [[(radio(0.1, 5)[0] * db(-3), 0.0), key(0.09, -1)]]
    R['blackout'] = -2, [[y(lp(tone(0.7, 520, 38, 'saw', a=0.002, d=0.9), 2600)), s('kr/metallatch', -4, 0.6, 0.02), y(crackle(0.35, 180, 1600), -9), thump(48, 0.4, -4)]]
    R['rush'] = -6, [[s('sw/swish-1', 0, 0.7), s('kr/footstep04', -2, 0.8, 0.03, l=1800), gear(-5), cloth(-4, 1.1, 0.02)]]
    R['ram'] = 0, [[s('rb/bfh1_hit_02', 0, 0.75, cut=0.3), s('rs/slam_03', -4, 0.9, cut=0.3, o=0.1), gear(-6, 0.8), thump(62, 0.25, -2)]]
    R['linegun'] = -1, [[gun('Bersa/F_41P', 0.43, -2, 0.75, cut=0.25, l=2400), y(whoosh(0.4, 1200, 2700, 0.6, 0.2), -4), s('kr/drawknife3', -9, 1.4, 0.06, cut=0.35, o=0.15)]]
    R['hookhit'] = -2, [[s('rb/bfh1_metal_hit_03', 0, 1.2, cut=0.35, o=0.15), s('rr/item_stone_01', -4, 0.9), s('kr/metallatch', -6, 0.9, 0.06)]]
    R['zip'] = -8, [[y(periodic(int(1.0 * SR), lambda f: np.exp(-0.5 * (np.log2(f / 1500) / 0.45) ** 2), 51) + 0.4 * periodic(int(1.0 * SR), lambda f: np.exp(-0.5 * (np.log2(f / 420) / 0.5) ** 2), 52))]]
    R['sandbags'] = -2, [[s('kr/dropleather', 0, 0.55), s('fz/fantozzi-sandl2', -2, 0.55, l=2600), s('kr/dropleather', -2, 0.5, 0.22), s('fz/fantozzi-sandr2', -4, 0.55, 0.24, l=2600)]]
    R['barricade'] = 0, [[s('rs/slam_04', 0, 0.85, cut=0.5, o=0.2), s('rb/bfh1_metal_hit_01', -4, 0.7, cut=0.6, o=0.3), s('kr/metallatch', -6, 0.7, 0.24), thump(58, 0.2, -4)]]
    R['post_lock'] = -4, [[s('kr/metallatch', 0, 0.7), s('ks/impactmetal_000', -6, 0.8, 0.05, cut=0.2, o=0.1), s('kr/metallatch', -2, 0.8, 0.3)]]
    R['post_up'] = -3, [[s('rs/tools_03', -4, 0.8, cut=0.5, o=0.2), s('kr/metallatch', 0, 0.7, 0.4), *rack(0.7, 0.8)]]
    R['claymore_set'] = -6, [[s('kr/footstep05', 0, 0.8, l=1600), s('kr/metallatch', -2, 1.1, 0.16), beep(1480, 0.05, -10, 0.36)]]
    R['claymore'] = 4, [[gun('Mossberg/N_30P', 1.69, 0, 0.75, cut=0.8), s('rg/bang_08', -2, 0.8), snap(21), thump(60, 0.3, -2), s('ad/chainmail2', -13, 1.6, 0.06, cut=0.4, o=0.3)]]
    R['drain'] = -9, [[s('kr/cloth1', 0, 0.9), thump(62, 0.12, -1), thump(58, 0.12, -3, 0.18)]]
    R['heart'] = -9, [[thump(52, 0.14, 0), thump(47, 0.14, -4, 0.2)]]
    # ------------------------------------------------------------ building, breaking, chopping
    R['build_wood'] = -2, [[s('rs/wooden_02', 0, 0.8), s('rb/bfh1_wood_hit_02', -2, 0.8), s('kr/chop', -7, 0.9, 0.14)], [s('rs/wooden_03', 0, 0.8), s('rb/bfh1_wood_hit_01', -1, 0.8), s('kr/chop', -7, 0.95, 0.16)]]
    R['build_stone'] = -1, [[s('rr/item_stone_01', 0, 0.6), s('rs/slam_02', -3, 0.8), thump(62, 0.2, -2), s('fz/fantozzi-sandl1', -8, 0.7, 0.05)]]
    R['build_metal'] = -1, [[s('rb/bfh1_metal_hit_01', 0, 0.75, cut=0.5, o=0.25), s('rs/slam_04', -3, 0.9, cut=0.3, o=0.1), thump(66, 0.16, -4), s('kr/metallatch', -7, 0.8, 0.2)]]
    R['chop_wood'] = -1, [[s('kr/chop', 0, 0.8), s('rb/bfh1_wood_breaking_04', -6, 0.9)], [s('kr/chop', 0, 0.74), s('rb/bfh1_wood_breaking_03', -7, 0.9)]]
    R['chop_stone'] = -1, [[s('rr/item_stone_01', 0, 0.9), s('ks/impactmetal_003', -8, 1.2, cut=0.12), s('rb/bfh1_rock_falling_07', -9, 1, 0.05, cut=0.4, o=0.2)], [s('rb/bfh1_rock_falling_08', 0, 0.9, cut=0.4, o=0.2), s('ks/impactmetal_001', -8, 1.3, cut=0.12)]]
    R['chop_metal'] = -2, [[s('rb/bfh1_metal_hit_03', 0, 0.95), s('rb/bfh1_metal_hit_05', -5)]]
    R['break_wood'] = 1, [[s('rb/bfh1_wood_breaking_03', 0, 0.75), s('rb/bfh1_wood_falling_01', -3, 0.9), s('rb/bfh1_breaking_01', -9, 0.8)], [s('rb/bfh1_wood_breaking_04', 0, 0.75), s('rb/bfh1_wood_falling_02', -2, 0.85), s('rb/bfh1_breaking_03', -8)]]
    R['break_stone'] = 2, [[s('rb/bfh1_rock_breaking_02', 0, 0.8), s('rr/stones_02', -3, 0.8), thump(52, 0.3, -4)], [s('rb/bfh1_rock_breaking_01', 0, 0.72), s('rr/stones_01', -2, 0.8), thump(50, 0.3, -4)]]
    R['break_metal'] = 1, [[s('rb/bfh1_metal_falling_01', 0, 0.8), s('rs/metal_08', -4, 0.8)], [s('rb/bfh1_metal_falling_02', 0, 0.8), s('rs/metal_05', -4, 0.8)]]
    R['break_glass'] = 0, [[s('rb/bfh1_glass_breaking_01')], [s('rb/bfh1_glass_breaking_02')]]
    R['treefall'] = 2, [[s('kr/creak2', -2, 0.5), s('rb/bfh1_wood_breaking_03', 0, 0.62), y(whoosh(1.3, 400, 1500, 1.2, 0.85), -7)]]
    R['treeland'] = 3, [[thump(46, 0.5, 0), s('rb/bfh1_wood_falling_01', -3, 0.6), y(whoosh(0.9, 2200, 600, 1.3, 0.1), -5)]]
    # ------------------------------------------------------------ things to use
    R['door'] = -5, [[s('rs/door_01', 0, 0.9, cut=1.0, o=0.3)], [s('rs/door_02', 0, 0.9, cut=1.0, o=0.3)]]
    R['case'] = -3, [[s('kr/metallatch', 0, 0.9), s('kr/metallatch', -1, 0.95, 0.16), s('kr/dooropen_1', -5, 1.0, 0.3, cut=0.4, o=0.15), s('kr/handlesmallleather', -6, 0.9, 0.45)]]
    R['take'] = -7, [[s('kr/handlesmallleather2', 0, 1.0, cut=0.3), s('kr/metallatch', -6, 1.2, 0.1, cut=0.1)], [s('kr/handlesmallleather', 0, 1.0, cut=0.3), s('kr/metalclick', -6, 1.2, 0.12, cut=0.1)]]
    R['take_gun'] = -5, [[s('kr/handlesmallleather', 0, 0.9, cut=0.3), s('ks/impactmetal_002', -9, 1.3, 0.06, cut=0.1), *rack(0.2, 1.05, -3)]]
    R['paper'] = -9, [[s('rs/paper_03', 0, 1.0, cut=0.6, o=0.2)], [s('rs/paper_04', 0, 1.0, cut=0.6, o=0.2)]]
    R['keys'] = -11, [[s(f'ku/click{n}', 0, 1.0), s('ki/tick_002', -6, 0.8, 0.02)] for n in (1, 2, 3)]
    R['terminal'] = -9, [[beep(1050, 0.05, 0), beep(1400, 0.05, 0, 0.09), beep(1050, 0.05, -4, 0.18)]]
    R['switch'] = -5, [[s('rs/switch_01', 0, 0.8), s('kr/metallatch', -4, 0.7, 0.02)]]
    R['lever'] = -3, [[s('rs/metal_05', -4, 0.7, cut=0.4, o=0.2), s('kr/metallatch', 0, 0.6, 0.24), thump(60, 0.12, -7, 0.24)]]
    R['valve'] = -7, [[s('kr/creak3', 0, 1.2, cut=0.7, h=400, o=0.2), s('rs/metal_05', -12, 0.9, 0.1, cut=0.3, o=0.1)]]
    R['armed'] = -7, [[beep(1480, 0.09, 0), beep(1480, 0.09, 0, 0.16)]]
    R['bomb_tick'] = -9, [[beep(1980, 0.045, 0)]]
    R['coins'] = -9, [[s('rs/paper_02', 0, 1.3, cut=0.35, o=0.15), s('kr/handlesmallleather', -4, 1.2)]]
    # ------------------------------------------------------------ what the fight tells the player
    tick = lambda f, g=0, at=0.0: y(tone(0.028, f, f * 0.9, a=0.0005, d=0.03), g, at)
    R['hitmark'] = -10, [[tick(2100), s('ki/tick_004', -4, 0.9)]]
    R['hitmark_plate'] = -10, [[tick(1500), s('ki/tick_002', -3, 0.8)]]
    R['hitmark_head'] = -7, [[tick(2900), tick(3700, -5, 0.012), s('ki/tick_004', -3, 1.1)]]
    R['kill'] = -5, [[tick(1900), thump(88, 0.1, -3), s('kr/metallatch', -5, 1.1, 0.02, cut=0.1), tick(2600, -4, 0.07)]]
    R['hurt'] = -2, [[s('rb/bfh1_hit_02', 0, 1.0, cut=0.2, l=1500), thump(78, 0.12, -1), cloth(-9)], [s('rb/bfh1_hit_07', 0, 0.8, cut=0.2, l=1500), thump(72, 0.12, -1), cloth(-9, n=2)]]
    R['hurt_plate'] = -3, [[s('rb/bfh1_rock_hit_01', 0, 1.1, cut=0.16), thump(90, 0.1, -2)]]
    R['denied'] = -12, [[beep(260, 0.07, 0, 0, 900), beep(220, 0.09, 0, 0.09, 900)]]
    R['spotted'] = -6, [[thump(64, 0.2, 0), beep(740, 0.1, -9), beep(740, 0.1, -9, 0.14)]]
    R['warn'] = -5, [[beep(620, 0.16, 0, 0, 1700), beep(620, 0.16, 0, 0.26, 1700), beep(620, 0.16, 0, 0.52, 1700)]]
    R['tick'] = -11, [[tick(1300), s('ki/tick_002', -4, 0.8)]]
    # ------------------------------------------------------------ orders and menus
    R['order'] = -4, [[low(73.4, 1.6), key(0, -10), beep(880, 0.06, -15, 0.05)]]
    R['done'] = -3, [[low(98, 1.6), low(146.8, 1.6, -3, 0.12), key(0, -10)]]
    R['failed'] = -4, [[low(69.3, 1.8), low(65.4, 1.8, 0, 0.22)]]
    R['won'] = 0, [[low(73.4, 2.6), low(110, 2.6, -2, 0.18), low(146.8, 2.6, -3, 0.36), thump(46, 0.5, -2)]]
    R['lost'] = -1, [[low(61.7, 2.6), low(58.3, 2.6, -1, 0.4), thump(40, 0.6, -2)]]
    R['rank'] = -3, [[low(110, 1.4), low(164.8, 1.4, -3, 0.1), low(220, 1.4, -6, 0.2), s('kr/metallatch', -9, 1.1)]]
    R['deploy'] = -1, [[thump(44, 0.6, 0), low(73.4, 2.0, -2), s('kr/metallatch', -7, 0.7), (radio(0.18, 6)[0] * db(-14), 0.1)]]
    R['ui_move'] = -21, [[s('ki/tick_002', 0, 1.1, l=5000)]]
    R['ui_ok'] = -13, [[s('ki/click_002', 0, 0.85), thump(120, 0.05, -5)]]
    R['ui_back'] = -15, [[s('ki/click_004', 0, 0.7), thump(95, 0.05, -5)]]
    R['ui_tab'] = -16, [[s('ki/switch_002', 0, 0.9, l=4500)]]
    R['ui_open'] = -14, [[s('ki/switch_005', 0, 0.75, l=4500), s('kr/handlesmallleather', -8, 1.2, cut=0.2)]]
    R['ui_close'] = -15, [[s('ki/switch_006', 0, 0.75, l=4500)]]
    R['ui_equip'] = -9, [[s('kr/handlesmallleather', 0, 1.0, cut=0.3), s('kr/metallatch', -3, 1.0, 0.12, cut=0.14)]]
    R['ui_buy'] = -9, [[s('rs/paper_02', -2, 1.2, cut=0.3, o=0.1), s('kr/metallatch', 0, 0.9, 0.18), thump(80, 0.08, -4, 0.18)]]
    R['mark'] = -12, [[beep(990, 0.05, 0), beep(1320, 0.05, -2, 0.06)]]
    return R


# share of the valley in the mix, and its length
WET = dict(blast_small=(0.3, 1.8), blast=(0.4, 2.3), blast_big=(0.5, 2.9), claymore=(0.35, 1.9), flashbang=(0.3, 1.6), mortar_far=(0.5, 1.8), incoming=(0.15, 0.8), cannon=(0.4, 2.2), jet=(0.2, 1.4), siren=(0.4, 1.8), treeland=(0.2, 1.0), break_stone=(0.12, 0.8), linegun=(0.15, 1.0), won=(0.2, 1.6), lost=(0.2, 1.6), order=(0.12, 1.0), done=(0.12, 1.0), failed=(0.12, 1.0), rank=(0.12, 1.0), deploy=(0.2, 1.4), missile_in=(0.15, 0.8), barricade=(0.1, 0.6), ricochet=(0.2, 0.9), ram=(0.08, 0.5))
# loops keep their exact length: no trimming, no fade
LOOPS = {'drone', 'drone_heavy', 'heli', 'heli_in', 'generator', 'transformer', 'river', 'falls', 'fire', 'static', 'siren', 'zip'}
# played from two distances, like the guns
FAR = {'blast_small': 420, 'blast': 520, 'blast_big': 640, 'claymore': 420}
TARGET = -15.0


def finish(name, a, level):
    loop = name in LOOPS
    if name == 'heli_in':
        k = np.concatenate([a, a, a])
        a = lp(k, 620, 2)[len(a):2 * len(a)]
    if not loop:
        a = hp(a, 34, 2)
        e = np.abs(a)
        a = a[:np.nonzero(e > e.max() * 0.008)[0][-1] + 1]
    for _ in range(2):  # the limiter takes some of the loudness away again
        a = limit(a * db(TARGET + level - loudness(a)), 0.95)
    return a if loop else fade(a, 0, min(0.12, len(a) / SR / 3))


def takes(job):
    name, k = job
    if name.startswith('gun_') and name != 'gun_bow':
        kind = name[4:].removesuffix('_far')
        level, variants, wet = guns()[kind]
        a = drive(mix(variants[k]) / 1.4, 1.5)
        if name.endswith('_far'):
            far = 150 if kind == 'quiet' else 330
            b = afar(a, far, 2.6, 3 + k)
            if kind not in ('quiet', 'launcher', 'seeker'):  # the library has one microphone far down the range: that is what a shot across a valley sounds like
                r = dict(sniper=0.84, shotgun=0.8, heavy=0.8, lever=0.88, lmg=0.94, akm=0.97, rifle=0.95).get(kind, 1.12)
                real = gun('AK-47/C_36P', (8.55, 9.01)[k % 2], 0, r, cut=1.9, l=2100, o=1.0)[0]
                b = mix([(b / np.abs(b).max(), 0), (real * 0.75, 0)])
            return fade(finish(name, b, level - 1)[:int(1.9 * SR)], 0, 0.5)
        return finish(name, outside(a, wet, 1.8, 1.0, 3 + k), level)
    if name.endswith('_far') and name[:-4] in FAR:
        level, variants = RECIPES[name[:-4]]
        return finish(name, afar(mix(variants[k]), FAR[name[:-4]], 3.2, 7 + k), level - 1)
    level, variants = RECIPES[name]
    a = mix(variants[k])
    if name in WET:
        w, d = WET[name]
        a = outside(a, w, d, 1.0, 5 + k)
    return finish(name, a, level)


RECIPES = recipes()


def main():
    jobs = [(n, k) for n, (_, v) in RECIPES.items() for k in range(len(v))]
    jobs += [(f'{n}_far', k) for n in FAR for k in range(len(RECIPES[n][1]))]
    jobs += [(f'gun_{n}{far}', k) for n, (_, v, _) in guns().items() for far in ('', '_far') for k in range(len(v) if not far else min(2, len(v)))]
    with ProcessPoolExecutor(4) as ex:
        done = list(ex.map(takes, jobs, chunksize=6))
    gap = np.zeros(int(0.06 * SR))
    sync = np.zeros(int(0.5 * SR))
    at = int(0.1 * SR)
    sync[at:at + 60] = 0.9 * np.sign(np.sin(np.arange(60) * 0.4))  # a click the game looks for, to cancel decoder delay
    out, pos, table, rows = [sync], len(sync), {}, []
    for (name, k), a in zip(jobs, done):
        start = pos
        if name in LOOPS:  # a little more of the loop on both sides, so that the seam never falls into silence
            m = int(0.05 * SR)
            a = np.concatenate([a[-m:], a, a[:m]])
            start = pos + m
            length = len(a) - 2 * m
        else:
            length = len(a)
        table.setdefault(name, []).append([round(start / SR, 4), round(length / SR, 4)])
        rows.append((f'{name}{k + 1}', a))
        out += [a, gap]
        pos += len(a) + len(gap)
    x = np.concatenate(out)
    tmp = os.path.join(SRC, '..', 'sprite.wav')
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1), w.setsampwidth(2), w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())
    dst = os.path.join(ROOT, 'public/assets/audio')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k', os.path.join(dst, 'sfx.mp3')], check=True)
    body = ',\n'.join(f"  {n}: {json.dumps(v, separators=(', ', ': '))}" for n, v in table.items())
    with open(os.path.join(ROOT, 'src/audio/sprite.ts'), 'w') as f:
        f.write(f'// Generated by tools/audio/build_sfx.py: [start, length] in seconds for every take of every sound.\n/** Where the calibration click sits in the file. */\nexport const SYNC = 0.1;\nexport const SPRITE: Record<string, [number, number][]> = {{\n{body},\n}};\n')
    print(f'{len(table)} sounds, {len(rows)} takes, {len(x) / SR:.1f} s, {os.path.getsize(os.path.join(dst, "sfx.mp3")) // 1024} KB')
    odd = [(n, round(len(a) / SR, 2), round(float(np.abs(a).max()), 2)) for n, a in rows if len(a) / SR > 3.2 or np.abs(a).max() < 0.05 or not np.isfinite(a).all()]
    if odd:
        print('check:', odd)
    return rows


if __name__ == '__main__':
    rows = main()
    if len(sys.argv) > 3:
        np.savez(sys.argv[3], **{n: a.astype(np.float32) for n, a in rows})
