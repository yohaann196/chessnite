import { Howl, Howler } from 'howler';
import type { Vector3 } from 'three';
import type { AudioLike } from './audio';
import { SPRITE, SYNC } from './sprite';
import { TRACKS } from './tracks';

const url = (file: string) => `${import.meta.env.BASE_URL}assets/audio/${file}.mp3`;
/** Slider position to gain: loudness is not linear. */
const curve = (v: number) => v * v * 0.6 + v * 0.4;

/** How far a sound carries, compared with a footstep or a crossbow. */
const REACH: Record<string, number> = {
  thunder: 3,
  storm: 3,
  horn: 3,
  cannonade: 2.6,
  checkmate: 2.6,
  explode: 2.2,
  shot_ball: 1.8,
  shot_magma: 1.7,
  treefall: 1.6,
  treeland: 1.8,
  firework: 2.5,
  squares: 2,
  phase: 2.5,
  stomp: 1.6,
  neigh: 1.6,
  solved: 1.6,
  hole: 1.5,
  ult: 1.6,
  beam: 1.5,
  promote: 1.8,
  shot_shock: 1.5,
  shot_lance: 1.3,
};
/** Little tunes that the music steps back for. */
const STING = new Set([
  'quest',
  'levelup',
  'victory',
  'defeat',
  'clear',
  'unlock',
  'discover',
  'solved',
  'bossintro',
  'rest',
  'promote',
  'phase',
  'horn',
  'shrine',
  'storm',
  'start',
]);
/** Tracks that pick up where they left off. */
const RESUME = new Set(['lobby', 'explore', 'town', 'royale']);
const MAX_VOICES = 40;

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

export class Sound implements AudioLike {
  private on = false;
  private buffer: AudioBuffer | null = null;
  private offset = 0;
  private bus: GainNode | null = null;
  private loops = new Map<string, Loop>();
  private track: string | null = null;
  private bed: string | null = null;
  private bedLevel = 0;
  private level = { music: 0.5, sfx: 0.8 };
  private duck = 0;
  private ducked = 1;
  private voices = 0;
  private clock = 0;
  private last = new Map<string, number>();
  private take = new Map<string, number>();
  private ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0 };
  /** Every sound asked for so far, for tests. */
  readonly heard = new Map<string, number>();

  constructor() {
    fetch(url('sfx'))
      .then((r) => r.arrayBuffer())
      .then((b) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(b))
      .then((b) => {
        // decoders differ in how much silence they add in front, so find the click
        const d = b.getChannelData(0);
        let i = 0;
        while (i < 22050 && Math.abs(d[i]) < 0.25) i++;
        this.offset = i < 22050 ? i / b.sampleRate - SYNC : 0;
        this.buffer = b;
      })
      .catch(() => {});
  }

  /** Browsers only allow sound after a click or key press; call this from one. */
  unlock() {
    if (!this.on) {
      Howler.autoSuspend = false;
      Howler.volume(1);
      const ctx = Howler.ctx;
      if (!ctx) return;
      this.on = true;
      const squash = ctx.createDynamicsCompressor();
      squash.threshold.value = -14;
      squash.ratio.value = 5;
      squash.attack.value = 0.002;
      squash.release.value = 0.16;
      this.bus = ctx.createGain();
      this.bus.connect(squash).connect(Howler.masterGain);
      this.volume(this.level.music, this.level.sfx);
    }
    if (Howler.ctx.state !== 'running') Howler.ctx.resume().catch(() => {});
  }

  volume(music: number, sfx: number) {
    this.level.music = music;
    this.level.sfx = sfx;
    if (!this.on) return;
    this.bus!.gain.value = curve(sfx);
    for (const l of this.loops.values()) l.update(0, this.gainOf(l));
  }

  private gainOf(l: Loop) {
    return l.name.startsWith('amb_') ? curve(this.level.sfx) * 0.9 : curve(this.level.music) * 1.05 * this.ducked;
  }

  listen(pos: Vector3, yaw: number) {
    const e = this.ear;
    e.x = pos.x;
    e.y = pos.y;
    e.z = pos.z;
    e.rx = -Math.cos(yaw);
    e.rz = Math.sin(yaw);
  }

  play(id: string, at: Vector3 | null, volume = 1, rate = 1) {
    this.heard.set(id, (this.heard.get(id) ?? 0) + 1);
    const takes = SPRITE[id];
    if (!takes) {
      if (import.meta.env.DEV && this.heard.get(id) === 1) console.warn('no such sound:', id);
      return;
    }
    if (STING.has(id) && !at) this.duck = Math.max(this.duck, takes[0][1] + 0.2);
    const ctx = Howler.ctx;
    if (!this.on || !this.buffer || ctx.state !== 'running' || this.level.sfx <= 0) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(id) ?? -1) < 0.035) return;
    let gain = volume;
    let pan = 0;
    let cut = 0;
    if (at) {
      const e = this.ear;
      const x = at.x - e.x;
      const z = at.z - e.z;
      const d = Math.hypot(x, at.y - e.y, z);
      const reach = REACH[id] ?? 1;
      gain /= 1 + (d / (12 * reach)) ** 1.8;
      if (gain < 0.012) return;
      pan = ((x * e.rx + z * e.rz) / Math.max(d, 5)) * 0.75;
      if (d > 20) cut = 900 + 16000 * Math.exp(-(d - 20) / (45 * reach));
    }
    if (this.voices >= MAX_VOICES && gain < 0.3) return;
    this.last.set(id, now);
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
    src.playbackRate.value = rate * (at ? 0.96 + Math.random() * 0.08 : 1);
    let node: AudioNode = src;
    if (cut) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cut;
      node = node.connect(f);
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    node = node.connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      node = node.connect(p);
    }
    node.connect(this.bus!);
    src.start(0, Math.max(0, start + this.offset), length + 0.02);
    this.voices++;
    src.onended = () => {
      this.voices--;
      node.disconnect();
    };
  }

  private loop(name: string) {
    let l = this.loops.get(name);
    if (!l) this.loops.set(name, (l = new Loop(name)));
    return l;
  }

  private fade(name: string | null, target: number, seconds: number) {
    if (!name || (target === 0 && !this.loops.has(name))) return;
    const l = this.loop(name);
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
    this.fade(was, 0, fade ?? (quick ? 0.8 : 1.6));
    this.fade(track, 1, fade ?? (quick ? 0.3 : 2.2));
    if (track === 'explore') this.loop('battle'); // fights start without warning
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
    // whatever was asked for before the first click
    if (this.track && !this.loops.get(this.track)?.target) this.fade(this.track, 1, 1.2);
    if (this.bed && !this.loops.get(this.bed)?.target && this.bedLevel > 0) this.fade(this.bed, this.bedLevel, 2);
    this.duck = Math.max(0, this.duck - dt);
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
