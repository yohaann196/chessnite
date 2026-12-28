import type { Step } from '../modes/mission';

/** One job for a team of three: in by helicopter, a few things to do, and out again. */
export interface Op {
  id: string;
  name: string;
  /** where, for the list and the map */ place: string;
  tier: 1 | 2 | 3 | 4 | 5;
  hour: number;
  /** 0 clear, 1 heavy cloud */ cloud: number;
  /** what one is told beforehand */ brief: string[];
  /** where the helicopter sets down, which way it comes from in degrees, and where one looks when getting out */ lz: { at: [number, number]; from: number; face: number };
  /** minutes a good team needs */ par: number;
  /** papers that may be brought along */ papers: [number, number][];
  steps: Step[];
}
export const OPS: Op[] = [
  {
    id: 'freight',
    name: 'Slow Freight',
    place: 'Harrow Sidings',
    tier: 1,
    hour: 7.2,
    cloud: 0.7,
    brief: [
      'Two wagons of aviation fuel came up the line the day before the tunnel was blown. They are still standing in the yard, waiting for trucks.',
      'We would like them to go on waiting. Clear the yard, set your charges, bring the waybills.',
    ],
    lz: { at: [-166, 297], from: 80, face: 270 },
    par: 8,
    papers: [
      [-257, 303],
      [-212, 301],
      [-190, 316],
    ],
    steps: [
      { do: 'go', at: [-200, 304], r: 16, text: 'Get to the freight yard', say: [['control', 'The yard is straight ahead of you, behind the containers. Six or seven of them, bored.']] },
      { do: 'clear', id: 'sidings', text: 'Clear the yard' },
      {
        do: 'plant',
        what: 'tanker',
        at: [-224, 323],
        r: 20,
        n: 2,
        label: 'Set a charge on the tanker',
        text: 'Set charges on both fuel wagons',
        say: [['control', 'Yard is yours. Now the wagons.']],
        then: [['control', 'I heard that from here.']],
      },
      { do: 'take', id: 'waybills', name: 'Waybills', model: 'folder', at: [-240, 302], text: 'Take the waybills from the station building' },
      {
        do: 'out',
        at: [-223, 270],
        from: 60,
        t: 45,
        text: 'Get to the landing zone and hold it',
        say: [['control', 'Trucks on the farm road, and they are in a hurry. Get to the landing zone.']],
        waves: [
          { t: 4, units: ['rifleman', 'scout', 'rifleman'], from: 180 },
          { t: 24, units: ['rifleman', 'rifleman', 'heavy'], from: 90 },
        ],
      },
    ],
  },
  {
    id: 'market',
    name: 'Market Day',
    place: 'Harrow',
    tier: 2,
    hour: 8.6,
    cloud: 0.2,
    brief: [
      'Meridian runs its radio traffic for the whole glen out of the clock tower in Harrow. The code sheets change every morning at nine.',
      'Be there at half past eight. Take the square, take the sheets, and be gone before anybody misses them.',
    ],
    lz: { at: [69, 72], from: 70, face: 215 },
    par: 10,
    papers: [
      [-20, -11],
      [40, 5],
      [-3, 44],
    ],
    steps: [
      { do: 'go', at: [30, 6], r: 14, text: 'Enter the town from the east', say: [['control', 'Main street runs straight to the square. They have a gun at the fountain, so don’t use it for the scenery.']] },
      { do: 'clear', id: 'harrow', text: 'Take the square' },
      { do: 'take', id: 'codes', name: 'Code sheets', model: 'folder', at: [17.5, 16.5], text: 'Take the code sheets from the clock tower' },
      {
        do: 'hold',
        at: [2, 4],
        r: 26,
        t: 80,
        text: 'Hold the square until the sheets are copied',
        say: [['control', 'Sheets received page by page. Eighty seconds. They have noticed, by the way.']],
        waves: [
          { t: 3, units: ['rifleman', 'rifleman', 'scout'], from: 270 },
          { t: 26, units: ['rifleman', 'heavy', 'scout'], from: 180 },
          { t: 52, units: ['officer', 'rifleman', 'bomber', 'scout'], from: 90 },
        ],
        then: [['control', 'That is all of it. Leave the sheets where they were, with my compliments.']],
      },
      { do: 'out', at: [-48, 63], from: 300, t: 40, text: 'Get out to the south-west', waves: [{ t: 8, units: ['rifleman', 'scout', 'rifleman'], from: 90 }] },
    ],
  },
  {
    id: 'parade',
    name: 'Church Parade',
    place: 'St Brannoc’s',
    tier: 2,
    hour: 16.6,
    cloud: 0.45,
    brief: [
      'A flight engineer of ours has been sitting in the vestry of St Brannoc’s since Tuesday, with a guard on the door and a mortar in the churchyard.',
      'Get in, get her out, and see to the mortar while you are there. It has been landing on our kitchen.',
    ],
    lz: { at: [-99, 252], from: 110, face: 205 },
    par: 9,
    papers: [
      [-146, 134],
      [-196, 140],
      [-152, 100],
    ],
    steps: [
      { do: 'go', at: [-150, 164], r: 15, text: 'Reach the village', say: [['control', 'Village is over the rise. Marksman somewhere up high, I would guess the tower.']] },
      { do: 'clear', id: 'brannoc', text: 'Clear the churchyard' },
      { do: 'free', unit: 'crew', name: 'Salonen', at: [-169, 113], text: 'Find the engineer in the church', say: [['control', 'She will be in the church. Knock.']], then: [['crew', 'About time. Which one of you brought coffee?']] },
      { do: 'plant', what: 'mortar', at: [-179, 131], r: 16, n: 1, label: 'Set a charge on the mortar', text: 'Destroy the mortar' },
      {
        do: 'out',
        at: [-168, 279],
        from: 90,
        t: 50,
        text: 'Bring her to the landing zone',
        say: [['control', 'Two trucks coming down from the town. Take the south track.']],
        waves: [
          { t: 5, units: ['rifleman', 'rifleman', 'scout'], from: 180 },
          { t: 28, units: ['heavy', 'rifleman', 'marksman'], from: 200 },
        ],
      },
    ],
  },
  {
    id: 'lantern',
    name: 'Cold Lantern',
    place: 'Dunmore Quarry',
    tier: 3,
    hour: 5.9,
    cloud: 0,
    brief: [
      'Two howitzers in Dunmore Quarry can reach every road in the glen, and most of our tents. They fire at breakfast.',
      'Go in at first light from the west. Charges on both guns, then the firing tables from the site office, so that nobody has to guess where the next ones go.',
    ],
    lz: { at: [173, -65], from: 300, face: 120 },
    par: 11,
    papers: [
      [272, -137],
      [297, -112],
      [283, -103],
    ],
    steps: [
      { do: 'go', at: [246, -112], r: 14, text: 'Approach the quarry from the west', say: [['control', 'It is five minutes to six. They will be looking at their coffee.']] },
      { do: 'clear', id: 'quarry', text: 'Clear the quarry' },
      { do: 'plant', what: 'howitzer', at: [267, -114], r: 16, n: 2, label: 'Set a charge on the gun', text: 'Destroy both howitzers', then: [['control', 'Lovely. The cook sends his regards.']] },
      { do: 'take', id: 'tables', name: 'Firing tables', model: 'folder', at: [288.6, -104.4], text: 'Take the firing tables from the site office' },
      {
        do: 'out',
        at: [248, -107],
        from: 250,
        t: 50,
        text: 'Hold the landing zone west of the pit',
        waves: [
          { t: 5, units: ['rifleman', 'rifleman', 'scout', 'bomber'], from: 0 },
          { t: 28, units: ['officer', 'heavy', 'rifleman', 'rifleman'], from: 180 },
        ],
      },
    ],
  },
  {
    id: 'water',
    name: 'Low Water',
    place: 'Carrow Dam',
    tier: 3,
    hour: 13.4,
    cloud: 0.3,
    brief: [
      'A man who calls himself Bluebeard has put enough explosive on Carrow Dam to empty the loch into three villages. He is asking for money. He is not going to get any.',
      'Four charges on the crest. Cut them in any order you like, but cut all of them.',
    ],
    lz: { at: [245, 163], from: 40, face: 135 },
    par: 11,
    papers: [
      [212, 58],
      [318, 48],
      [333, 108],
    ],
    steps: [
      { do: 'go', at: [324, 118], r: 14, text: 'Reach the south end of the dam', say: [['control', 'Keep left of the outpost if you want it quiet. The crest is a hundred metres of nothing to hide behind.']] },
      {
        do: 'use',
        on: [
          { at: [325.6, 104], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel', sub: 'Red, then green. Not the other way round' },
          { at: [326.4, 88], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
          { at: [325.6, 64], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
          { at: [326.4, 46], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
        ],
        text: 'Cut all four charges on the crest',
        then: [['control', 'Four dead charges. The loch stays where it is.']],
      },
      { do: 'leader', unit: 'bluebeard', at: [324, 30], yaw: 0, guards: ['rifleman', 'heavy'], hp: 0.8, text: 'Deal with Bluebeard', say: [['control', 'He is at the north end, and he has just noticed that nothing is exploding.']] },
      {
        do: 'out',
        at: [296, 157],
        from: 60,
        t: 45,
        text: 'Get back to the landing zone',
        waves: [
          { t: 6, units: ['rifleman', 'scout', 'rifleman'], from: 270 },
          { t: 26, units: ['rifleman', 'marksman', 'scout'], from: 0 },
        ],
      },
    ],
  },
  {
    id: 'noise',
    name: 'White Noise',
    place: 'Station Nine',
    tier: 4,
    hour: 21.2,
    cloud: 0,
    brief: [
      'The radar on the summit sees everything that flies between here and the coast. Tonight something is going to fly that it must not see.',
      'Turn off its power, take the dishes down, and keep your heads down on the way: a man called Ahab has been hunting our patrols up there, one at a time.',
    ],
    lz: { at: [-251, -251], from: 60, face: 225 },
    par: 13,
    papers: [
      [-331, -310],
      [-312, -300],
      [-306, -320],
    ],
    steps: [
      { do: 'go', at: [-296, -302], r: 12, text: 'Climb to the station', say: [['control', 'One path up, and they know it too. It is dark. Let it stay dark.']] },
      { do: 'clear', id: 'station', text: 'Clear the summit' },
      { do: 'use', on: [{ at: [-326.6, -303.6], label: 'Switch off the generators', hold: 1.6, sound: 'lever' }], text: 'Cut the power', then: [['control', 'And there goes their evening.']] },
      { do: 'plant', what: 'dish', at: [-312, -316], r: 30, n: 2, label: 'Set a charge on the dish', text: 'Destroy both dishes' },
      { do: 'leader', unit: 'ahab', at: [-289, -297], yaw: 230, guards: ['marksman'], hp: 0.85, text: 'Deal with Ahab', say: [['control', 'Single shot, from below you. That will be him.']] },
      { do: 'out', at: [-251, -251], from: 60, t: 40, text: 'Go down to the landing zone', waves: [{ t: 6, units: ['rifleman', 'scout', 'rifleman', 'heavy'], from: 180 }] },
    ],
  },
  {
    id: 'call',
    name: 'House Call',
    place: 'Ardlair House',
    tier: 4,
    hour: 19.4,
    cloud: 0.15,
    brief: [
      'Ardlair House has forty rooms and one ledger. The ledger says who has been paid, how much, and what for. It lives on the desk in the study.',
      'Dinner is at half past seven. That leaves you the front door.',
    ],
    lz: { at: [-96, -200], from: 20, face: 195 },
    par: 12,
    papers: [
      [-90, -302],
      [-36, -331],
      [-58, -330],
    ],
    steps: [
      { do: 'go', at: [-70, -266], r: 13, text: 'Reach the gates', say: [['control', 'Lights are on. They are expecting company, just not yours.']] },
      { do: 'clear', id: 'ardlair', text: 'Clear the grounds' },
      { do: 'take', id: 'ledger', name: 'The ledger', model: 'folder', at: [-70, -331], text: 'Find the ledger inside the house' },
      {
        do: 'hold',
        at: [-70, -322],
        r: 24,
        t: 75,
        text: 'Hold the house until the road is clear',
        say: [['control', 'A column just turned in at the gates. Stay by the house, let them come to you.']],
        waves: [
          { t: 2, units: ['rifleman', 'rifleman', 'scout', 'officer'], from: 0 },
          { t: 26, units: ['heavy', 'rifleman', 'bomber', 'scout'], from: 90 },
          { t: 50, units: ['officer', 'rifleman', 'rifleman', 'marksman'], from: 270 },
        ],
      },
      { do: 'out', at: [-141, -308], from: 30, t: 40, text: 'Leave by the west lawn', waves: [{ t: 8, units: ['rifleman', 'scout', 'rifleman'], from: 90 }] },
    ],
  },
  {
    id: 'kept',
    name: 'Kept In',
    place: 'Fort Gair',
    tier: 4,
    hour: 11.3,
    cloud: 0.55,
    brief: [
      'Fort Gair was built to keep people out. Meridian uses it the other way round: one of our pilots is in the north-west tower.',
      'The commander is Mordred. He used to wear our badge. Don’t let him talk.',
    ],
    lz: { at: [226, -203], from: 315, face: 120 },
    par: 13,
    papers: [
      [300, -294],
      [337, -286],
      [331, -321],
    ],
    steps: [
      { do: 'go', at: [317, -248], r: 14, text: 'Get to the gate', say: [['control', 'One gate, facing south. Subtlety is optional.']] },
      { do: 'clear', id: 'gair', text: 'Take the courtyard' },
      { do: 'free', unit: 'crew', name: 'Halloran', at: [288, -270], text: 'Free the pilot from the tower', label: 'Open the cell', then: [['pilot', 'I had the window cleaned specially. Where is my helicopter?']] },
      { do: 'leader', unit: 'mordred', at: [318, -300], yaw: 0, guards: ['heavy', 'rifleman'], hp: 0.8, text: 'Deal with Mordred', say: [['control', 'Keep doors are open. He is coming down himself.']] },
      {
        do: 'out',
        at: [226, -203],
        from: 330,
        t: 45,
        text: 'Bring the pilot to the landing zone',
        waves: [
          { t: 6, units: ['rifleman', 'scout', 'rifleman'], from: 90 },
          { t: 27, units: ['heavy', 'rifleman', 'marksman'], from: 0 },
        ],
      },
    ],
  },
  {
    id: 'runway',
    name: 'Long Runway',
    place: 'Kestrel Airfield',
    tier: 5,
    hour: 18.6,
    cloud: 0.1,
    brief: [
      'Everything Meridian owns in this glen came in over one runway, and everything they stole is meant to leave by it tonight, on one aeroplane.',
      'Two missile sites first, or nobody is coming to fetch you. Then the aeroplane.',
    ],
    lz: { at: [9, -238], from: 0, face: 160 },
    par: 15,
    papers: [
      [61, -302],
      [131, -302],
      [155, -298],
    ],
    steps: [
      { do: 'plant', what: 'sam', at: [4, -350], r: 20, n: 1, label: 'Set a charge on the launcher', text: 'Destroy the western missile site', say: [['control', 'West site first. As long as it stands, I can’t send you so much as a kite.']] },
      { do: 'clear', id: 'airfield', text: 'Clear the hangars' },
      { do: 'plant', what: 'airlifter', at: [172, -321], r: 20, n: 1, label: 'Set a charge on the aeroplane', text: 'Destroy the transport aeroplane', then: [['control', 'That was forty tonnes of other people’s furniture.']] },
      { do: 'plant', what: 'sam', at: [232, -348], r: 20, n: 1, label: 'Set a charge on the launcher', text: 'Destroy the eastern missile site', then: [['pilot', 'Sky’s open. Pick a spot.']] },
      {
        do: 'out',
        at: [141, -337],
        from: 0,
        t: 55,
        text: 'Hold the runway until the helicopter is down',
        waves: [
          { t: 3, units: ['rifleman', 'rifleman', 'scout', 'bomber'], from: 180 },
          { t: 22, units: ['officer', 'heavy', 'rifleman', 'rifleman'], from: 270 },
          { t: 40, units: ['heavy', 'scout', 'scout', 'marksman'], from: 180 },
        ],
      },
    ],
  },
];
export const OP: Record<string, Op> = Object.fromEntries(OPS.map((o) => [o.id, o]));
