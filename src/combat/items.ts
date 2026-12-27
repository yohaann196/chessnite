import type { Actor, ItemId } from '../actors/actor';
import type { Sim } from './sim';

export interface ItemInfo {
  name: string;
  text: string;
  /** seconds to use it */ time: number;
  max: number;
}
export const ITEMS: Record<ItemId, ItemInfo> = {
  mini: { name: 'Armour plate', text: 'Twenty-five armour, up to seventy-five.', time: 1.3, max: 6 },
  big: { name: 'Plate carrier', text: 'Fifty armour.', time: 2.8, max: 3 },
  med: { name: 'First-aid kit', text: 'Back to full health.', time: 3.6, max: 3 },
  bomb: { name: 'Grenade', text: 'Three seconds, five metres.', time: 0, max: 6 },
};
export const ITEM_IDS: ItemId[] = ['mini', 'big', 'med', 'bomb'];
const PLATES = 75;

/** What one carries and uses up. */
export class Items {
  constructor(private sim: Sim) {}
  why(a: Actor, id: ItemId): string | null {
    if (a.inv[id] <= 0) return `No ${ITEMS[id].name.toLowerCase()} left`;
    if (id === 'mini' && a.shield >= Math.min(PLATES, a.maxShield)) return 'Plates only go up to seventy-five';
    if (id === 'big' && a.shield >= a.maxShield) return 'Armour is already full';
    if (id === 'med' && a.hp >= a.maxHp) return 'Health is already full';
    return null;
  }
  use(a: Actor, id: ItemId): boolean {
    if (!a.alive || a.helpless || a.using || a.moveMode === 'glide' || a.moveMode === 'dive' || a.moveMode === 'swim') return false;
    const w = this.why(a, id);
    if (w) {
      if (a === this.sim.player) this.sim.on.emit('blocked', a, w);
      return false;
    }
    if (id === 'bomb') {
      a.inv.bomb--;
      this.sim.thrown.throw(a, 'frag');
      return true;
    }
    a.using = { id, t: 0, dur: ITEMS[id].time };
    a.reloadT = a.drawT = 0;
    a.emote = null;
    a.view?.left(id === 'med' ? 'interact' : 'openchest', 2 / ITEMS[id].time);
    this.sim.sfx(id === 'med' ? 'medkit' : 'plate', a.pos, 0.6);
    return true;
  }
  cancel(a: Actor) {
    if (a.using) {
      a.using = null;
      a.view?.anim.stopUpper(0.15);
    }
  }
  update(dt: number) {
    const s = this.sim;
    for (const a of s.actors) {
      const u = a.using;
      if (!u) continue;
      if (!a.alive || a.helpless || a.motion || a.moveMode !== 'ground') {
        this.cancel(a);
        continue;
      }
      a.busy = Math.max(a.busy, dt * 2);
      u.t += dt;
      if (u.t < u.dur) continue;
      a.using = null;
      a.inv[u.id]--;
      if (u.id === 'mini') s.addShield(a, 25, Math.min(PLATES, a.maxShield));
      else if (u.id === 'big') s.addShield(a, 50);
      else s.heal(a, a.maxHp);
      s.sfx(u.id === 'med' ? 'healed' : 'plate_in', a.pos, 0.6);
    }
  }
  clear() {
    for (const a of this.sim.actors) a.using = null;
  }
}
