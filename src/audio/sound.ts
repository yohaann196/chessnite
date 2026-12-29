import { Howl, Howler } from 'howler';
import type { Vector3 } from 'three';
import type { AudioLike } from './audio';
import { SPRITE, SYNC } from './sprite';
import { TRACKS } from './tracks';

const url = (file: string) => `${import.meta.env.BASE_URL}assets/audio/${file}.mp3`;
/** Slider position to gain: loudness is not linear. */
const curve = (v: number) => v * v * 0.6 + v * 0.4;
const SPEED_OF_SOUND = 343;

/** How far a sound carries, compared with a footstep on gravel. */
const REACH: [RegExp, number][] = [
  [/^gun_(quiet|bow)$/, 1.4],
  [/^gun_/, 4.2],
  [/^(blast_big|guns_far|jet|cannon)$/, 8],
  [/^(blast|blast_small|claymore|flashbang|missile_in|mortar_far)$/, 5],
  [/^(heli|siren)$/, 7],
  [/^(falls)$/, 5],
  [/^(treefall|treeland|break_|incoming|firebreak|drone_heavy|canopy)/, 2.6],
  [/^(river|generator|drone|flamer|hiss|barricade|build_)/, 1.6],
  [/^(casing|draw|aim|dry|paper|keys)$/, 0.5],
];
const reaches = new Map<string, number>();
function reachOf(id: string) {
  let r = reaches.get(id);
  if (r === undefined) reaches.set(id, (r = REACH.find(([re]) => re.test(id))?.[1] ?? 1));
  return r;
}
/** The music steps back for these. */
const STING = new Set(['order', 'done', 'failed', 'won', 'lost', 'rank', 'deploy']);
/** Tracks that pick up where they left off. */
const RESUME = new Set(['lobby', 'field', 'ring']);
const MAX_VOICES = 44;

/** A looping track with its own fader. */
class Loop {
  private howl: Howl;
  private id = 0;
  private gain = 0;
  private set = -1;
  target = 0;
  speed = 1;
  idle = 0;

  constructor(readonly name: string) {
    this.howl = new Howl({ src: [url(name)], sprite: { loop: [50, TRACKS[name] * 1000, true] }, volume: 0 });
  }

  update(dt: number, level: number) {
    const h = this.howl;
    this.idle = this.target > 0 ? 0 : this.idle + dt;
    if (h.state() !== 'loaded') return;
    if (this.target > 0 && !(this.id && h.playing(this.id))) this.id = this.id ? h.play(this.id) : h.play('loop');
    const step = dt * this.speed;
    this.gain += Math.max(-step, Math.min(step, this.target - this.gain));
    if (!this.id) return;
    const v = Math.max(0, this.gain * level);
    if (Math.abs(v - this.set) > 0.002 || (v === 0 && this.set !== 0)) h.volume((this.set = v), this.id);
    if (this.target === 0 && this.gain <= 0 && h.playing(this.id)) {
      if (RESUME.has(this.name)) h.pause(this.id);
      else {
        h.stop(this.id);
        this.id = 0;
      }
    }
  }

  dispose() {
    this.howl.unload();
  }
}

/** A sound that goes on for as long as somebody asks for it. */
interface Drone {
  src: AudioBufferSourceNode;
  gain: GainNode;
  pan: StereoPannerNode | null;
  cut: BiquadFilterNode;
  seen: number;
}

/** Where a sound sits for whoever listens. */
interface Placed {
  d: number;
  gain: number;
  pan: number;
  cut: number;
}

export class Sound implements AudioLike {
  private on = false;
  private buffer: AudioBuffer | null = null;
  private offset = 0;
  private bus: GainNode | null = null;
  private lid: BiquadFilterNode | null = null;
  private wet: GainNode | null = null;
  private loops = new Map<string, Loop>();
  private drones = new Map<string, Drone>();
  private track: string | null = null;
  private bed: string | null = null;
  private bedLevel = 0;
  private level = { music: 0.5, sfx: 0.8 };
  private duck = 0;
  private ducked = 1;
  private deaf = 0;
  private voices = 0;
  private clock = 0;
  private last = new Map<string, number>();
  private take = new Map<string, number>();
  private ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  private p: Placed = { d: 0, gain: 1, pan: 0, cut: 0 };
  /** Every sound asked for so far, for tests. */
  readonly heard = new Map<string, number>();

  constructor() {
    // Left to itself, Howler closes the context and makes another one on every sound device that does not run at 44.1 kHz,
    // and most do not.
    Howler.autoUnlock = Howler.autoSuspend = false;
    const decode = (b: ArrayBuffer) => {
      // 32 kHz is plenty for effects and takes a quarter less memory
      try {
        return new OfflineAudioContext(1, 1, 32000).decodeAudioData(b.slice(0));
      } catch {
        return new OfflineAudioContext(1, 1, 44100).decodeAudioData(b);
      }
    };
    fetch(url('sfx'))
      .then((r) => r.arrayBuffer())
      .then(decode)
      .then((b) => {
        // decoders differ in how much silence they add in front, so find the click
        const d = b.getChannelData(0),
          n = b.sampleRate / 2;
        let i = 0;
        while (i < n && Math.abs(d[i]) < 0.25) i++;
        this.offset = i < n ? i / b.sampleRate - SYNC : 0;
        this.buffer = b;
      })
      .catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (!this.on) return;
      if (document.hidden) Howler.ctx.suspend().catch(() => {});
      else Howler.ctx.resume().catch(() => {});
    });
  }

  /** Browsers only allow sound after a click or key press; call this from one, or bring a context that was made in one. */
  unlock(early?: AudioContext | null) {
    if (!this.on) {
      if (early) {
        Howler.ctx = early;
        Howler.masterGain = early.createGain();
        Howler.masterGain.connect(early.destination);
      }
      Howler.volume(1);
      const ctx = Howler.ctx;
      if (!ctx) return;
      this.on = true;
      const squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -13;
      squash.ratio.value = 4.5;
      squash.attack.value = 0.003;
      squash.release.value = 0.18;
      this.bus = ctx.createGain();
      this.lid = ctx.createBiquadFilter();
      this.lid.type = 'lowpass';
      this.lid.frequency.value = 20000;
      this.bus.connect(this.lid).connect(squash).connect(Howler.masterGain);
      // what walls throw back
      const ring = ctx.createConvolver(),
        n = Math.floor(ctx.sampleRate * 0.75),
        ir = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const x = ir.getChannelData(c);
        let low = 0;
        for (let i = 0; i < n; i++) {
          const t = i / n;
          low += (Math.random() * 2 - 1 - low) * (0.55 - 0.4 * t);
          x[i] = low * Math.exp(-6.5 * t) * (i < n * 0.012 ? 0 : 1);
        }
      }
      ring.buffer = ir;
      this.wet = ctx.createGain();
      this.wet.gain.value = 0;
      this.bus.connect(this.wet).connect(ring).connect(this.lid);
      this.volume(this.level.music, this.level.sfx);
    }
    if (Howler.ctx.state !== 'running' && !document.hidden) Howler.ctx.resume().catch(() => {});
  }

  volume(music: number, sfx: number) {
    this.level.music = music;
    this.level.sfx = sfx;
    if (!this.on) return;
    this.bus!.gain.value = curve(sfx);
    for (const l of this.loops.values()) l.update(0, this.gainOf(l));
  }

  private gainOf(l: Loop) {
    const deaf = 1 - 0.8 * Math.min(1, this.deaf);
    return (l.name.startsWith('amb_') ? curve(this.level.sfx) * 0.9 : curve(this.level.music) * 1.05 * this.ducked) * deaf;
  }

  listen(pos: Vector3, yaw: number) {
    const e = this.ear;
    e.x = pos.x;
    e.y = pos.y;
    e.z = pos.z;
    e.rx = -Math.cos(yaw);
    e.rz = Math.sin(yaw);
  }

  muffle(amount: number, seconds: number) {
    if (!this.on || amount <= 0.05) return;
    this.deaf = Math.max(this.deaf, amount);
    const f = this.lid!.frequency,
      now = Howler.ctx.currentTime;
    f.cancelScheduledValues(now);
    f.setValueAtTime(f.value, now);
    f.exponentialRampToValueAtTime(20000 * (420 / 20000) ** amount, now + 0.03);
    f.setTargetAtTime(20000, now + 0.03 + seconds * 0.4, seconds * 0.45);
  }

  room(amount: number) {
    if (!this.on) return;
    const g = this.wet!.gain;
    if (Math.abs(g.value - amount * 0.5) > 0.004) g.setTargetAtTime(amount * 0.5, Howler.ctx.currentTime, 0.12);
  }

  private place(at: Vector3 | null, reach: number): Placed {
    const p = this.p;
    p.d = p.pan = p.cut = 0;
    p.gain = 1;
    if (!at) return p;
    const e = this.ear,
      x = at.x - e.x,
      z = at.z - e.z;
    p.d = Math.hypot(x, at.y - e.y, z);
    p.gain = 1 / (1 + (p.d / (12 * reach)) ** 1.8);
    p.pan = ((x * e.rx + z * e.rz) / Math.max(p.d, 5)) * 0.8;
    if (p.d > 20) p.cut = 900 + 16000 * Math.exp(-(p.d - 20) / (45 * reach));
    return p;
  }

  play(id: string, at: Vector3 | null, volume = 1, rate = 1) {
    this.heard.set(id, (this.heard.get(id) ?? 0) + 1);
    const takes = SPRITE[id];
    if (!takes) {
      if (import.meta.env.DEV && this.heard.get(id) === 1) console.warn('no such sound:', id);
      return;
    }
    if (STING.has(id) && !at) this.duck = Math.max(this.duck, takes[0][1] * 0.7);
    const ctx = Howler.ctx;
    if (!this.on || !this.buffer || ctx.state !== 'running' || this.level.sfx <= 0) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(id) ?? -1) < 0.035) return;
    this.last.set(id, now);
    const far = at ? SPRITE[`${id}_far`] : undefined,
      p = this.place(at, reachOf(id));
    if (!far) {
      this.voice(id, takes, p, p.gain * volume, rate, at ? now + (p.d > 12 ? p.d / SPEED_OF_SOUND : 0) : 0);
      return;
    }
    // loud things sound different from far away, not only quieter
    const k = Math.min(1, Math.max(0, (p.d - 40) / 90)),
      then = now + (p.d > 12 ? p.d / SPEED_OF_SOUND : 0);
    if (k < 1) this.voice(id, takes, p, p.gain * volume * Math.sqrt(1 - k), rate, then);
    if (k > 0) {
      p.cut = 0;
      this.voice(`${id}_far`, far, p, (volume * Math.sqrt(k)) / (1 + (p.d / (26 * reachOf(id))) ** 1.7), rate, then);
    }
  }

  private voice(id: string, takes: [number, number][], p: Placed, gain: number, rate: number, when: number) {
    if (gain < 0.01 || (this.voices >= MAX_VOICES && gain < 0.3)) return;
    const ctx = Howler.ctx;
    // never the same take twice running
    let k = 0;
    if (takes.length > 1) {
      k = (Math.random() * (takes.length - 1)) | 0;
      if (k >= (this.take.get(id) ?? takes.length)) k++;
      this.take.set(id, k);
    }
    const [start, length] = takes[k];
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = rate * (when ? 0.97 + Math.random() * 0.06 : 1);
    let node: AudioNode = src;
    if (p.cut) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = p.cut;
      node = node.connect(f);
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    node = node.connect(g);
    if (p.pan && ctx.createStereoPanner) {
      const s = ctx.createStereoPanner();
      s.pan.value = p.pan;
      node = node.connect(s);
    }
    node.connect(this.bus!);
    src.start(when, Math.max(0, start + this.offset), length + 0.02);
    this.voices++;
    src.onended = () => {
      this.voices--;
      node.disconnect();
    };
  }

  loop(key: string, id: string, at: Vector3 | null, volume = 1, rate = 1) {
    const take = SPRITE[id]?.[0];
    if (!take) {
      if (import.meta.env.DEV && !this.heard.has(id)) console.warn('no such sound:', id);
      this.heard.set(id, 1);
      return;
    }
    if (!this.heard.has(id)) this.heard.set(id, 1);
    const ctx = Howler.ctx;
    if (!this.on || !this.buffer || ctx.state !== 'running') return;
    const now = ctx.currentTime,
      p = this.place(at, reachOf(id)),
      gain = p.gain * volume;
    let d = this.drones.get(key);
    if (!d) {
      if (gain < 0.012) return;
      const src = ctx.createBufferSource(),
        cut = ctx.createBiquadFilter(),
        g = ctx.createGain(),
        pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null,
        start = Math.max(0, take[0] + this.offset);
      src.buffer = this.buffer;
      src.loop = true;
      src.loopStart = start;
      src.loopEnd = start + take[1];
      cut.type = 'lowpass';
      cut.frequency.value = p.cut || 20000;
      g.gain.value = 0;
      const last = src.connect(cut).connect(g);
      (pan ? last.connect(pan) : last).connect(this.bus!);
      src.start(0, start + Math.random() * take[1] * 0.9);
      this.drones.set(key, (d = { src, gain: g, pan, cut, seen: now }));
    }
    d.seen = now;
    d.gain.gain.setTargetAtTime(gain, now, 0.08);
    d.cut.frequency.setTargetAtTime(p.cut || 20000, now, 0.1);
    d.src.playbackRate.setTargetAtTime(rate, now, 0.08);
    d.pan?.pan.setTargetAtTime(p.pan, now, 0.08);
  }

  private track_(name: string) {
    let l = this.loops.get(name);
    if (!l) this.loops.set(name, (l = new Loop(name)));
    return l;
  }

  private fade(name: string | null, target: number, seconds: number) {
    if (!name || !TRACKS[name] || (target === 0 && !this.loops.has(name))) return;
    const l = this.track_(name);
    l.target = target;
    l.speed = 1 / Math.max(0.05, seconds);
  }

  /** Cross-fade to another track. */
  music(track: string | null, fade?: number) {
    if (track === this.track) return;
    const was = this.track;
    this.track = track;
    if (!this.on) return;
    const quick = track === 'battle' || track === 'boss' || track === 'victory' || track === 'defeat';
    this.fade(was, 0, fade ?? (quick ? 1 : 2.4));
    this.fade(track, 1, fade ?? (quick ? 0.5 : 2.6));
  }

  ambience(kind: string | null, volume = 1) {
    const name = kind && `amb_${kind}`;
    if (name === this.bed && volume === this.bedLevel) return;
    if (this.on && this.bed !== name) this.fade(this.bed, 0, 2.5);
    this.bed = name;
    this.bedLevel = volume;
    if (this.on) this.fade(name, volume, 2.5);
  }

  update() {
    if (!this.on) return;
    // the audio clock keeps fades even when frames are slow
    const now = Howler.ctx.currentTime;
    const dt = Math.min(1, now - this.clock);
    this.clock = now;
    for (const [key, d] of this.drones) {
      if (now - d.seen < 0.3) continue;
      d.gain.gain.setTargetAtTime(0, now, 0.12);
      d.src.stop(now + 0.7);
      d.src.onended = () => (d.pan ?? d.gain).disconnect();
      this.drones.delete(key);
    }
    // whatever was asked for before the first click
    if (this.track && !this.loops.get(this.track)?.target) this.fade(this.track, 1, 1.2);
    if (this.bed && !this.loops.get(this.bed)?.target && this.bedLevel > 0) this.fade(this.bed, this.bedLevel, 2);
    this.duck = Math.max(0, this.duck - dt);
    this.deaf = Math.max(0, this.deaf - dt * 0.45);
    this.ducked += ((this.duck > 0 ? 0.4 : 1) - this.ducked) * Math.min(1, dt * (this.duck > 0 ? 9 : 2));
    for (const [name, l] of this.loops) {
      l.update(dt, this.gainOf(l));
      // decoded music is large, so let go of what has not been needed for a while
      if (l.idle > (name === 'battle' ? 240 : 75)) {
        l.dispose();
        this.loops.delete(name);
      }
    }
  }
}
