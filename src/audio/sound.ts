import { silent, type AudioLike } from './audio';
/** Placeholder until the sound bank exists. */
export class Sound implements AudioLike { play = silent.play; listen = silent.listen; music = silent.music; update = silent.update; volume = silent.volume; unlock = silent.unlock; ambience = silent.ambience; }
