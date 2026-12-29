import { HERO } from './heroes';
import { HEROES, type HeroId } from './types';

/** Everybody who says something: on the radio, at the base, or before a fight. */
export interface Voice {
  name: string;
  role: string;
  /** model, for the portrait */ look: string;
}
export const VOICE: Record<string, Voice> = {
  control: { name: 'Ward', role: 'Control', look: 'control' },
  okafor: { name: 'Okafor', role: 'Quartermaster', look: 'quartermaster' },
  crew: { name: 'Salonen', role: 'Crew chief', look: 'crew' },
  pilot: { name: 'Halloran', role: 'Pilot, Longship One', look: 'crew' },
  nottingham: { name: 'Nottingham', role: 'Meridian Group', look: 'nottingham' },
  bluebeard: { name: 'Bluebeard', role: 'Meridian Group', look: 'bluebeard' },
  ahab: { name: 'Ahab', role: 'Meridian Group', look: 'ahab' },
  mordred: { name: 'Mordred', role: 'Meridian Group', look: 'mordred' },
  moriarty: { name: 'Moriarty', role: 'Head of the Meridian Group', look: 'moriarty' },
  ...Object.fromEntries(HEROES.map((h) => [h, { name: HERO[h].sign, role: HERO[h].role, look: h }])),
};
/** the people at the top of the other side */
export const LEADERS = ['nottingham', 'bluebeard', 'ahab', 'mordred', 'moriarty'] as const;
/** What each agent says in passing: somebody seen, a place taken, helping somebody up. `@` is a direction. */
export const BARKS: Record<HeroId, { seen: string; clear: string; help: string }> = {
  mulan: { seen: 'Contact, @.', clear: 'Clear. Moving.', help: 'Up. We are not done.' },
  hood: {
    seen: 'Company, @. They haven’t counted us yet.',
    clear: 'That’s all of them. Quietly now.',
    help: 'On your feet. I’ve seen worse.',
  },
  red: { seen: 'There they are. @.', clear: 'Nobody home any more.', help: 'Hold still. This is the bit that hurts.' },
  nemo: { seen: 'Movement, @.', clear: 'Quiet again.', help: 'Breathe. Slowly. Good.' },
  drac: { seen: 'Visitors, @. How dull.', clear: 'Finished? Finished.', help: 'You are bleeding on my coat.' },
  frost: { seen: 'Eyes on, @.', clear: 'No movement.', help: 'I have you.' },
  henry: { seen: 'Here they come. @.', clear: 'That’ll do.', help: 'Easy. Lean on me.' },
  bunyan: { seen: 'Folks, @. Not friendly.', clear: 'All right. Nice and tidy.', help: 'Up you get, friend.' },
  icarus: { seen: 'Heat signatures, @.', clear: 'Sky’s clear, ground’s clear.', help: 'Don’t you dare. Come on.' },
};
const COMPASS = ['south', 'south-east', 'east', 'north-east', 'north', 'north-west', 'west', 'south-west'];
/** Name of the direction from one spot to another. */
export const direction = (from: { x: number; z: number }, to: { x: number; z: number }) =>
  COMPASS[(Math.round(Math.atan2(to.x - from.x, to.z - from.z) / (Math.PI / 4)) + 8) % 8];
