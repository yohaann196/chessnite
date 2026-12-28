/** Everybody who is not an agent: the Meridian Group, its leaders, and the people at the base. */
export interface UnitInfo {
  /** also the name of the model */ id: string;
  name: string;
  weapon: string;
  hp: number;
  run: number;
  sprint: number;
  jump: number;
  armor: number;
  scale: number;
  /** metres they like to fight at */ range: [number, number];
  /** 0–1: how quickly and well they shoot */ skill: number;
  /** carries grenades */ frags?: boolean;
  /** experience for beating one */ xp: number;
  cash: [number, number];
}
type U = Omit<UnitInfo, 'id'>;
const u = (o: Partial<U> & Pick<U, 'name' | 'weapon'>): U => ({
  hp: 70,
  run: 4.6,
  sprint: 6.6,
  jump: 7,
  armor: 0,
  scale: 1,
  range: [10, 34],
  skill: 0.45,
  xp: 20,
  cash: [4, 10],
  ...o,
});
const own = u({ name: 'Rifleman', weapon: 'm4', hp: 90, armor: 0.1, skill: 0.5, range: [10, 38] });
const LIST: Record<string, U> = {
  rifleman: u({ name: 'Rifleman', weapon: 'akm', frags: true }),
  scout: u({ name: 'Scout', weapon: 'machine_pistol', hp: 55, run: 5.4, sprint: 7.8, range: [4, 16], skill: 0.4, xp: 18 }),
  bomber: u({ name: 'Grenadier', weapon: 'launcher', hp: 90, run: 4.3, range: [14, 34], skill: 0.35, xp: 34, cash: [8, 16] }),
  marksman: u({ name: 'Marksman', weapon: 'lever', hp: 60, range: [30, 80], skill: 0.6, xp: 30, cash: [7, 14] }),
  heavy: u({
    name: 'Heavy',
    weapon: 'lmg',
    hp: 190,
    run: 3.6,
    sprint: 5,
    armor: 0.25,
    scale: 1.06,
    range: [8, 30],
    skill: 0.45,
    xp: 60,
    cash: [14, 26],
  }),
  officer: u({ name: 'Officer', weapon: 'm4', hp: 110, range: [14, 40], skill: 0.65, frags: true, xp: 45, cash: [12, 22] }),
  // leaders: hp is multiplied by the mission
  nottingham: u({ name: 'Nottingham', weapon: 'shotgun', hp: 520, armor: 0.15, scale: 1.03, range: [5, 18], skill: 0.6, xp: 300 }),
  bluebeard: u({ name: 'Bluebeard', weapon: 'akm', hp: 640, armor: 0.15, scale: 1.05, range: [8, 28], skill: 0.62, frags: true, xp: 360 }),
  ahab: u({ name: 'Ahab', weapon: 'heavy', hp: 640, armor: 0.12, scale: 1.04, range: [18, 60], skill: 0.68, xp: 420 }),
  mordred: u({ name: 'Mordred', weapon: 'lmg', hp: 900, armor: 0.28, scale: 1.08, range: [8, 30], skill: 0.66, xp: 520 }),
  moriarty: u({ name: 'Moriarty', weapon: 'm4', hp: 980, armor: 0.18, scale: 1.02, range: [12, 40], skill: 0.75, frags: true, xp: 900 }),
  // base
  control: u({ name: 'Control', weapon: 'pistol' }),
  quartermaster: u({ name: 'Okafor', weapon: 'pistol' }),
  trooper: own,
  trooper_2: own,
  trooper_3: own,
  trooper_4: own,
  crew: u({ name: 'Ground crew', weapon: 'pistol', hp: 80 }),
};
export const UNIT: Record<string, UnitInfo> = Object.fromEntries(Object.entries(LIST).map(([id, x]) => [id, { id, ...x }]));
/** Our own soldiers: the same rifle, different people. The last one stays at the camp. */
export const TROOPERS = ['trooper', 'trooper_2', 'trooper_3', 'trooper_4'] as const;
/** Who has to be there when one of these can call for two riflemen. */
export const fireteam = (outfits: string[]) => (outfits.some((o) => o.startsWith('mulan')) ? TROOPERS.slice(0, 2) : []);
export const LEADERS = ['nottingham', 'bluebeard', 'ahab', 'mordred', 'moriarty'] as const;
