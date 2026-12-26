import type { Vector3 } from 'three';
/** Filled in by the sound engine; the game only ever talks to this interface. */
export interface AudioLike {
  play(id: string, at: Vector3 | null, volume?: number, rate?: number): void;
  listen(pos: Vector3, yaw: number): void;
  music(track: string | null, fade?: number): void;
  update(): void;
  volume(music: number, sfx: number): void;
  unlock(): void;
  ambience(kind: string | null, volume?: number): void;
}
export const silent: AudioLike = { play() {}, listen() {}, music() {}, update() {}, volume() {}, unlock() {}, ambience() {} };
