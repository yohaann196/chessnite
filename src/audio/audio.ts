import type { Vector3 } from 'three';
/** Filled in by the sound engine; the game only ever talks to this interface. */
export interface AudioLike {
  play(id: string, at: Vector3 | null, volume?: number, rate?: number): void;
  /** Something that goes on: ask for it again every frame, it fades out by itself when nobody does. */
  loop(key: string, id: string, at: Vector3 | null, volume?: number, rate?: number): void;
  listen(pos: Vector3, yaw: number): void;
  /** Deafens for a moment, after a blast close by. */
  muffle(amount: number, seconds: number): void;
  /** 0 outdoors … 1 in a bare concrete hall. */
  room(amount: number): void;
  music(track: string | null, fade?: number): void;
  update(): void;
  volume(music: number, sfx: number): void;
  /** @param early a context that was allowed to play before the engine was there */
  unlock(early?: AudioContext | null): void;
  ambience(kind: string | null, volume?: number): void;
}
/** Whatever goes wrong with the sound must not stop the picture. After an error it stays quiet. */
export function careful<T extends AudioLike>(a: T): T {
  for (const k of Object.keys(silent) as (keyof AudioLike)[]) {
    const does = a[k] as (...x: unknown[]) => void;
    a[k] = (...x: unknown[]) => {
      try {
        does.apply(a, x);
      } catch (e) {
        console.error(e);
        Object.assign(a, silent);
      }
    };
  }
  return a;
}
export const silent: AudioLike = {
  play() {},
  loop() {},
  listen() {},
  muffle() {},
  room() {},
  music() {},
  update() {},
  volume() {},
  unlock() {},
  ambience() {},
};
