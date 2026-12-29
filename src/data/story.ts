import type { At, Say, Step } from '../modes/mission';
import { by } from './layout';
import type { HeroId } from './types';
import type { TROOPERS } from './units';

export interface Mission {
  id: string;
  name: string;
  place: string;
  /** one line for the list */ line: string;
  /** how good the enemy is, 1–10 */ tough: number;
  cash: number;
  xp: number;
  steps: Step[];
}
export interface Job extends Mission {
  /** who asks for it */ from: string;
  /** missions that have to be over first */ after: number;
  ask: Say[];
}

export const STORY: Mission[] = [
  {
    id: 'ashore',
    name: 'Ashore',
    place: 'The Intake',
    line: 'Somebody shot the helicopter down two nights ago. One of nine comes out of the loch.',
    tough: 1,
    cash: 150,
    xp: 160,
    steps: [
      {
        do: 'film',
        text: '',
        hour: 5.9,
        say: [
          ['control', 'Longship, Longship, this is Anvil. Anybody.'],
          ['control', 'Second night. I’ll go on asking until somebody tells me to stop.'],
        ],
        shots: [
          { from: [268, 9, 6], to: [252, 6, 16], look: [205, 9, 62], fov: 36, t: 6.5 },
          { from: [236, 1.3, 24], to: [232, 1.2, 28], look: [222, 0.8, 36], look2: [210, 5, 60], fov: 40, t: 5 },
        ],
      },
      { do: 'go', at: [211, 64], r: 8, text: 'Swim to the waterworks' },
      {
        do: 'use',
        on: [{ at: by('radioset', 212, 67, 0, 0.2), label: 'Call the camp', hold: 1.2, sound: 'radio_in' }],
        text: 'Find a radio',
        then: [
          ['nemo', 'Anvil, this is Nemo. One alive. Damp.'],
          ['control', 'Nemo. I have your letter home right here, half written. I’m very glad to stop.'],
          ['control', 'There’s a checkpoint on the south shore, by the track. After that it’s our road, all the way to the gate.'],
        ],
      },
      {
        do: 'clear',
        id: 'c3',
        text: 'Take the checkpoint on the south shore',
        then: [['control', 'That’s the first good news since Tuesday. Follow the road west.']],
      },
      { do: 'go', at: [82, 251], r: 10, text: 'Walk to Camp Anvil' },
      {
        do: 'talk',
        to: 'control',
        text: 'Report to Ward in the operations tent',
        lines: [
          {
            who: 'control',
            text: 'There you are. Sit down before you fall down.',
            ask: [
              [
                'Where are the others?',
                'Scattered. Nine of you went up, and the helicopter came down in the moss with nobody in it. That’s eight people walking about in the dark with my radios.',
              ],
              [
                'Who shot at us?',
                'The Meridian Group. A security company. Somebody hired them to guard a dam, and now they own the valley around it.',
              ],
            ],
          },
          {
            who: 'control',
            text: 'The glen has been theirs since the spring. The railway, the town, an airfield they had no business building. The people who lived here got an hour to pack.',
          },
          { who: 'control', text: 'Finding your people comes first. After that we’ll talk about getting the place back.' },
          { who: 'control', text: 'Okafor runs the stores, over by the west gate. Take what fits.' },
        ],
      },
    ],
  },
  {
    id: 'toll',
    name: 'Toll Road',
    place: 'Harrow Sidings',
    line: 'Henry’s beacon is coming from inside a mountain, and the yard in front of it charges admission.',
    tough: 1.6,
    cash: 260,
    xp: 260,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          {
            who: 'control',
            text: 'Henry’s beacon woke up this morning. He’s inside a mountain.',
            ask: [
              ['Inside?', 'In the old rail tunnel, west of the sidings. The far end is blown. I imagine he’s leaning on it.'],
              ['How is he?', 'Bored, I should think. Three days in there with nothing to hit.'],
            ],
          },
          {
            who: 'control',
            text: 'The trouble is the yard in front of it. A man there takes money off everybody who comes by road or rail. He calls himself Nottingham.',
          },
          {
            who: 'control',
            text: 'Somebody told Meridian that we give our people names from old stories. They thought it was funny, so now theirs have them too.',
          },
          { who: 'control', text: 'He won’t let you through for nothing. I’d rather you didn’t pay.' },
        ],
      },
      { do: 'go', at: [-196, 304], r: 18, text: 'Get to Harrow Sidings' },
      {
        do: 'clear',
        id: 'sidings',
        text: 'Clear the yard',
        say: [['control', 'That’s the yard. He keeps his money in the goods shed and his men in front of it.']],
      },
      { do: 'leader', unit: 'nottingham', at: [-232, 299], yaw: 90, guards: ['rifleman', 'rifleman'], text: 'Deal with Nottingham' },
      {
        do: 'free',
        hero: 'henry',
        at: [-336, 318],
        yaw: 90,
        clip: 'sit',
        label: 'Move the last beam',
        text: 'Get Henry out of the tunnel',
        then: [
          ['henry', 'Heard you coming. You walk like somebody with wet boots.'],
          ['henry', 'Thank you kindly. I was about to start digging.'],
          ['control', 'Two. Come home, both of you.'],
        ],
      },
    ],
  },
  {
    id: 'barn',
    name: 'The Barn',
    place: 'Weir Farm',
    line: 'Something at Weir Farm blows up every four hours, on the hour.',
    tough: 2.2,
    cash: 300,
    xp: 320,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          {
            who: 'control',
            text: 'Weir Farm, east along the road. Something there blows up every four hours. On the hour.',
            ask: [
              ['Red.', 'Red. She found their mines, and she’s giving them back.'],
              ['Who’s doing it?', 'If it’s who I think it is, be careful which door you knock on.'],
            ],
          },
          { who: 'control', text: 'She has the barn. They have everything else, and by the sound of it they’ve sent for more people.' },
        ],
      },
      { do: 'go', at: [222, 236], r: 14, text: 'Reach Weir Farm' },
      { do: 'clear', id: 'farm', text: 'Clear the farm' },
      {
        do: 'free',
        hero: 'red',
        at: by('barn', 262, 224, -2, 0),
        yaw: 180,
        clip: 'foldarms',
        label: 'Say who you are',
        text: 'Find Red in the barn',
        then: [
          ['red', 'You’re late. I’ve used all the good ones.'],
          ['red', 'Listen. Trucks. They always turn up when I’ve just put the kettle on.'],
        ],
      },
      {
        do: 'hold',
        at: [262, 224],
        r: 28,
        t: 90,
        text: 'Hold the barn',
        waves: [
          { t: 2, units: ['rifleman', 'rifleman', 'scout'], from: 180 },
          { t: 30, units: ['rifleman', 'bomber', 'scout'], from: 90 },
          { t: 60, units: ['heavy', 'rifleman', 'rifleman'], from: 180 },
        ],
        then: [
          ['red', 'That’s better. Nobody ever brings enough people.'],
          ['control', 'Well done. Come in and eat something.'],
        ],
      },
    ],
  },
  {
    id: 'evensong',
    name: 'Evensong',
    place: 'St Brannoc’s',
    line: 'A mortar in a churchyard, and Mulan behind a headstone, counting.',
    tough: 3,
    cash: 340,
    xp: 380,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'St Brannoc’s. A mortar in the churchyard and a lookout up in the steeple.' },
          {
            who: 'control',
            text: 'It’s been landing on our kitchen. I didn’t think anybody could make the food worse.',
            ask: [
              [
                'Is one of ours there?',
                'Mulan. She’s been lying in the grass above the village for two days, writing down how often they reload.',
              ],
              [
                'Is anybody left in the village?',
                'Eleven people in the vault under the church, if the last message was right. That’s why nobody has shelled it back.',
              ],
            ],
          },
        ],
      },
      {
        do: 'free',
        hero: 'mulan',
        at: [-126, 178],
        yaw: 225,
        clip: 'kneel',
        hour: 17.4,
        label: 'Get down beside her',
        text: 'Meet Mulan above the village',
        then: [
          ['mulan', 'Twenty-two rounds an hour. Nineteen on Sundays.'],
          ['mulan', 'They change the watch now. I was going to start without you.'],
        ],
      },
      { do: 'clear', id: 'brannoc', text: 'Take the churchyard' },
      { do: 'plant', what: 'mortar', at: [-179, 131], r: 16, n: 1, label: 'Set a charge on the mortar', text: 'Destroy the mortar' },
      {
        do: 'use',
        on: [{ at: by('church', -169, 116, 0, 4.6), label: 'Knock on the floor', hold: 1.4, sound: 'thud' }],
        text: 'Tell the people under the church',
        then: [
          ['mulan', 'Eleven people. And a goat. Nobody told me about a goat.'],
          ['control', 'Bring the goat. I mean it.'],
        ],
      },
    ],
  },
  {
    id: 'clockwork',
    name: 'Clockwork',
    place: 'Harrow',
    line: 'Drac has sent one message from the town: “The beds are excellent. No hurry.”',
    tough: 3.6,
    cash: 380,
    xp: 440,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'Harrow next. The town itself.' },
          {
            who: 'control',
            text: 'Drac is in there. He’s sent one message: “The beds are excellent. No hurry.”',
            ask: [
              ['Is he a prisoner?', 'Drac? He’ll have let himself in. The question is whether they know.'],
              [
                'What do they want with a town?',
                'The clock tower. They’ve hung their aerials on it, and everybody they have in the glen listens to it.',
              ],
            ],
          },
          { who: 'control', text: 'Take the square, pull out every cable you can find, and get him out of bed.' },
        ],
      },
      { do: 'go', at: [32, 1], r: 13, hour: 8.8, text: 'Enter Harrow from the east' },
      { do: 'clear', id: 'harrow', text: 'Take the square' },
      {
        do: 'free',
        hero: 'drac',
        at: by('clocktower', 20, 19, 0.9, 0.4),
        yaw: 225,
        clip: 'foldarms',
        label: 'Call up the stairs',
        text: 'Find Drac in the clock tower',
        then: [['drac', 'There’s no need to shout. I was asleep.']],
      },
      {
        do: 'use',
        on: [{ at: by('radioset', 14, 12, 0, 0.3), label: 'Pull out every cable', hold: 2.2, sound: 'switch' }],
        text: 'Silence the radio in the square',
        then: [['control', 'They’ve all gone quiet at once. It’s lovely. It’ll also bring them running.']],
      },
      {
        do: 'hold',
        at: [2, 4],
        r: 26,
        t: 90,
        text: 'Hold the square',
        waves: [
          { t: 4, units: ['rifleman', 'rifleman', 'scout'], from: 270 },
          { t: 30, units: ['heavy', 'rifleman', 'scout'], from: 0 },
          { t: 60, units: ['officer', 'rifleman', 'bomber', 'rifleman'], from: 90 },
        ],
        then: [
          ['drac', 'I take back what I said about the beds.'],
          ['control', 'That’s the town. People will want to come home to it, so mind the windows.'],
        ],
      },
    ],
  },
  {
    id: 'plug',
    name: 'The Plug',
    place: 'Carrow Dam',
    line: 'A man called Bluebeard has mined the dam and sent a bill.',
    tough: 4.2,
    cash: 420,
    xp: 500,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'The dam belongs to a man called Bluebeard. He’s filled it with explosives and sent us a price.' },
          {
            who: 'control',
            text: 'There are three villages below it that nobody remembered to put on our map.',
            ask: [
              ['What’s the price?', 'Twelve million and an apology. I can’t get either approved.'],
              ['Would he do it?', 'He’s done it before. On a smaller river.'],
            ],
          },
          { who: 'control', text: 'Cut the charges first. Talk to him afterwards.' },
        ],
      },
      { do: 'go', at: [324, 122], r: 14, text: 'Reach the south end of the dam' },
      {
        do: 'use',
        on: [
          {
            at: [325.6, 104],
            label: 'Cut the wires',
            sub: 'Red, then green. Not the other way round',
            hold: 2.4,
            sound: 'switch',
            model: 'satchel',
          },
          { at: [322.5, 84.5], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
          { at: [325.6, 64], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
          { at: [326.4, 46], label: 'Cut the wires', hold: 2.4, sound: 'switch', model: 'satchel' },
        ],
        text: 'Cut the four charges on the crest',
      },
      {
        do: 'leader',
        unit: 'bluebeard',
        at: [324, 30],
        yaw: 0,
        guards: ['rifleman', 'heavy', 'rifleman'],
        text: 'Deal with Bluebeard',
        then: [
          ['control', 'The loch stays where it is. I can sleep at night again, which is a pity, because I have plans for tomorrow night.'],
        ],
      },
    ],
  },
  {
    id: 'blackwater',
    name: 'Black Water',
    place: 'Blackwater Moss',
    line: 'The wreck still has its recorder. The moss has somebody who collects boots.',
    tough: 5,
    cash: 460,
    xp: 560,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          {
            who: 'control',
            text: 'I want the recorder out of your helicopter.',
            ask: [
              [
                'Why now?',
                'Because they were waiting for you. Somebody knew the hour, the height and the heading, and I’d like to know who.',
              ],
              ['It’s at the bottom of a bog.', 'It’s orange. Somebody thought of that.'],
            ],
          },
          {
            who: 'control',
            text: 'Hood is out there too. No beacon, no radio. But every morning another Meridian patrol comes home without its boots.',
          },
        ],
      },
      { do: 'go', at: [-123, -157], r: 14, hour: 19.2, text: 'Go out to Blackwater Moss' },
      { do: 'clear', id: 'moss', text: 'Clear the crash site' },
      {
        do: 'take',
        id: 'recorder',
        name: 'Flight recorder',
        model: 'recorder',
        at: by('heliwreck', -125, -193, 1.9, 0.6),
        up: 1.2,
        text: 'Get the recorder out of the wreck',
      },
      {
        do: 'hold',
        at: [-128, -186],
        r: 30,
        t: 75,
        text: 'Hold out at the wreck',
        say: [['control', 'You’ve got it? Good. Don’t move. The whole moss is coming to ask for it back.']],
        waves: [
          { t: 3, units: ['rifleman', 'scout', 'scout'], from: 0 },
          { t: 26, units: ['rifleman', 'heavy', 'rifleman'], from: 270 },
          { t: 52, units: ['marksman', 'scout', 'rifleman', 'bomber'], from: 90 },
        ],
      },
      {
        do: 'free',
        hero: 'hood',
        at: [-146, -168],
        yaw: 45,
        clip: 'foldarms',
        label: 'Lower your rifle',
        text: 'Somebody is standing in the reeds',
        then: [
          ['hood', 'Evening. You make a great deal of noise.'],
          ['hood', 'Size nine, if you need any. I have several.'],
          [
            'control',
            'I’ve listened to it twice. The heading came from Station Nine, and the order came from Ardlair House. We’ll do them in that order.',
          ],
        ],
      },
    ],
  },
  {
    id: 'pine',
    name: 'Pine End',
    place: 'Pine End',
    line: 'Meridian’s fuel comes from a sawmill. So, lately, does Bunyan.',
    tough: 5.6,
    cash: 500,
    xp: 620,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'Everything Meridian drives runs on fuel from the sawmill at Pine End.' },
          {
            who: 'control',
            text: 'Bunyan is up there.',
            ask: [
              [
                'Holding it?',
                'Working in it. He walked in, asked for a job and has been building them the worst fuel store I’ve ever seen.',
              ],
              ['Did they catch him?', 'They hired him. He’s been there a week. He’s foreman.'],
            ],
          },
          { who: 'control', text: 'Get him out, and see that the store does what he built it for.' },
        ],
      },
      { do: 'go', at: [-172, -300], r: 14, text: 'Go up to Pine End' },
      { do: 'clear', id: 'sawmill', text: 'Clear the sawmill' },
      {
        do: 'free',
        hero: 'bunyan',
        at: by('sawmill', -192, -330, 1.4, 6.6),
        yaw: 14,
        clip: 'foldarms',
        label: 'Tell him it’s time to go',
        text: 'Find Bunyan',
        then: [
          ['bunyan', 'Shame. I was getting the hang of the big saw.'],
          ['bunyan', 'One charge on the truck will do it. I stacked everything else to fall the right way.'],
        ],
      },
      {
        do: 'plant',
        what: 'truck_grey',
        at: [-184, -314],
        r: 26,
        n: 1,
        label: 'Set a charge on the fuel truck',
        text: 'Destroy the fuel store',
        then: [
          ['bunyan', 'Look at that. Not a tree touched.'],
          ['control', 'Half their trucks will be walking by the weekend.'],
        ],
      },
    ],
  },
  {
    id: 'small-hours',
    name: 'Small Hours',
    place: 'Station Nine',
    line: 'The radar on the summit, a hunter below it, and Frost above them both.',
    tough: 6.4,
    cash: 560,
    xp: 700,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'Station Nine. It sees everything that flies, which is why nothing of ours does.' },
          {
            who: 'control',
            text: 'A man called Ahab sits below it with a rifle. He’s been after Frost for four days.',
            ask: [
              ['After Frost? On purpose?', 'He says she took something of his. I gather it was the top of an ear.'],
              ['Where is she?', 'Above him, I expect.'],
            ],
          },
          { who: 'control', text: 'Go at night. Take something warm.' },
        ],
      },
      { do: 'go', at: [-296, -302], r: 13, hour: 1.4, text: 'Climb to Station Nine' },
      { do: 'clear', id: 'station', text: 'Clear the summit' },
      {
        do: 'use',
        on: [{ at: by('generator', -327, -303, 0, 1.4), label: 'Switch off the generators', hold: 1.6, sound: 'lever' }],
        text: 'Cut the power',
      },
      { do: 'plant', what: 'dish', at: [-312, -316], r: 30, n: 2, label: 'Set a charge on the dish', text: 'Destroy both dishes' },
      {
        do: 'leader',
        unit: 'ahab',
        at: [-289, -297],
        yaw: 230,
        guards: ['marksman'],
        text: 'Deal with Ahab',
        say: [['control', 'One shot, from below you. That’ll be him.']],
      },
      {
        do: 'free',
        hero: 'frost',
        at: by('quonset', -333, -313, 0.6, 0.8),
        yaw: 0,
        clip: 'foldarms',
        label: 'Offer her the flask',
        text: 'Look for Frost in the hut',
        then: [
          ['frost', 'Four days. It was nice and quiet.'],
          ['control', 'Their screens went white, and then they went out. Halloran is already warming up the engine.'],
          ['pilot', 'Longship One, back in business. Call me from the map, wherever you are.'],
        ],
      },
    ],
  },
  {
    id: 'old-friends',
    name: 'Old Friends',
    place: 'Fort Gair',
    line: 'The last of the nine is in a cell. Ward knows the man with the keys.',
    tough: 7.4,
    cash: 620,
    xp: 780,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'There’s one left, and it’s Icarus. She’s in Fort Gair.' },
          {
            who: 'control',
            text: 'You should know who keeps the keys. Mordred. He had the desk next to mine for six years.',
            ask: [
              ['What happened?', 'He got a better offer. He sent flowers.'],
              ['Is that how they knew our route?', 'Yes. That’s how they knew the route.'],
            ],
          },
          { who: 'control', text: 'He’ll want to talk. He was always good at it. Don’t let him finish.' },
        ],
      },
      { do: 'go', at: [317, -248], r: 14, text: 'Get to the gate of Fort Gair' },
      { do: 'clear', id: 'gair', text: 'Take the courtyard' },
      {
        do: 'free',
        hero: 'icarus',
        at: by('keep', 318, -314, 0.62, 0.6),
        yaw: 90,
        label: 'Open the cuffs',
        text: 'Find Icarus in the keep',
        then: [['icarus', 'I could have flown out of here on day one. I just didn’t have anything to fly.']],
      },
      {
        do: 'leader',
        unit: 'mordred',
        at: [318, -281],
        yaw: 180,
        guards: ['heavy', 'rifleman'],
        text: 'Deal with Mordred',
        say: [['control', 'Somebody just walked in through the gate, very calm. That’s him.']],
        then: [
          ['control', 'So that’s done.'],
          ['control', 'Nine. That’s all nine of you. Come home.'],
        ],
      },
    ],
  },
  {
    id: 'ledger',
    name: 'The Ledger',
    place: 'Ardlair House',
    line: 'Dinner is at half past seven. The book is in the library.',
    tough: 8.2,
    cash: 700,
    xp: 880,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'Ardlair House. Moriarty’s address, if a man like that has one.' },
          {
            who: 'control',
            text: 'He keeps a ledger. Who paid, how much, and what for. Once that book is on the right desk, the people behind Meridian will never have heard of Meridian.',
          },
          {
            who: 'control',
            text: 'It’s in the library, west wing.',
            ask: [
              ['By the front door?', 'They’re having people to dinner. I’d call that an invitation.'],
              ['What if he’s at home?', 'Then say good evening.'],
            ],
          },
        ],
      },
      { do: 'go', at: [-70, -264], r: 13, hour: 19.3, text: 'Reach the gates of Ardlair House' },
      { do: 'clear', id: 'ardlair', text: 'Clear the grounds' },
      {
        do: 'take',
        id: 'ledger',
        name: 'The ledger',
        model: 'folder',
        at: by('manor', -70, -332, -11.7, 0.1),
        up: 1.4,
        text: 'Find the ledger in the library',
      },
      {
        do: 'hold',
        at: [-70, -320],
        r: 26,
        t: 80,
        text: 'Hold the house until the road is clear',
        waves: [
          { t: 2, units: ['officer', 'rifleman', 'rifleman', 'scout'], from: 0 },
          { t: 28, units: ['heavy', 'rifleman', 'bomber', 'scout'], from: 90 },
          { t: 54, units: ['officer', 'heavy', 'rifleman', 'marksman'], from: 270 },
        ],
      },
      {
        do: 'out',
        at: [-108, -299],
        from: 30,
        t: 35,
        text: 'Get the ledger out',
        then: [
          ['control', 'He left an hour before you came. One car, north road.'],
          [
            'control',
            'The last page is a flight plan. Kestrel Airfield, first light. Everything he took out of this valley, on one aeroplane.',
          ],
        ],
      },
    ],
  },
  {
    id: 'north',
    name: 'Grid North',
    place: 'Kestrel Airfield',
    line: 'One runway, one aeroplane, first light.',
    tough: 9.2,
    cash: 1500,
    xp: 1600,
    steps: [
      {
        do: 'talk',
        to: 'control',
        text: 'Talk to Ward',
        lines: [
          { who: 'control', text: 'Look at the edge of the map. There are three norths on it.' },
          {
            who: 'control',
            text: 'One is where the pole is. One is where the needle points. The third is just the lines somebody drew, so that people who’ve never met can find the same place.',
          },
          {
            who: 'control',
            text: 'Grid north. That’s where the airfield is, as it happens. Straight up the paper.',
            ask: [
              ['Is everybody ready?', 'They’ve been ready since Tuesday. They’re just being polite.'],
              ['And afterwards?', 'Afterwards somebody else can run this place, and you can all sleep.'],
            ],
          },
          { who: 'control', text: 'Two missile sites, or Halloran can’t come and fetch you. Then the aeroplane. Then him.' },
        ],
      },
      {
        do: 'plant',
        what: 'sam',
        at: [4, -350],
        r: 20,
        n: 1,
        label: 'Set a charge on the launcher',
        text: 'Destroy the western missile site',
        hour: 5.8,
      },
      { do: 'clear', id: 'airfield', text: 'Clear the hangars' },
      {
        do: 'plant',
        what: 'sam',
        at: [232, -348],
        r: 20,
        n: 1,
        label: 'Set a charge on the launcher',
        text: 'Destroy the eastern missile site',
        then: [['pilot', 'Sky’s open. Pick a spot.']],
      },
      {
        do: 'plant',
        what: 'airlifter',
        at: [172, -321],
        r: 20,
        n: 1,
        label: 'Set a charge on the aeroplane',
        text: 'Destroy the aeroplane',
        then: [['control', 'Now he’ll have to walk like everybody else.']],
      },
      {
        do: 'leader',
        unit: 'moriarty',
        at: [120, -346],
        yaw: 0,
        guards: ['officer', 'heavy', 'rifleman'],
        text: 'Deal with Moriarty',
        say: [['control', 'The bunker door is opening. That’s him.']],
      },
      {
        do: 'out',
        at: [141, -337],
        from: 0,
        t: 60,
        text: 'Go home',
        waves: [
          { t: 4, units: ['rifleman', 'rifleman', 'scout'], from: 180 },
          { t: 26, units: ['heavy', 'rifleman', 'bomber', 'scout'], from: 270 },
        ],
        then: [['control', 'Longship, this is Anvil. Nine out, nine back. I’ll put the kettle on.']],
      },
      {
        do: 'talk',
        to: 'control',
        hour: 9.5,
        text: 'Talk to Ward one last time',
        lines: [
          { who: 'control', text: 'They started coming up the road this morning. Prams, bicycles, somebody has a piano on a cart.' },
          { who: 'control', text: 'I’ve torn up all nine letters. I’d like you to know they were very good letters.' },
          {
            who: 'control',
            text: 'There are still a few of Meridian’s people sitting in the hills who haven’t heard. You could tell them. There’s no hurry.',
          },
        ],
      },
    ],
  },
];

export const JOBS: Job[] = [
  {
    id: 'boots',
    from: 'okafor',
    after: 1,
    name: 'Lost Property',
    place: 'Outpost 2',
    line: 'Forty pairs of boots and the good coffee came down in the wrong wood.',
    tough: 1.6,
    cash: 260,
    xp: 200,
    ask: [
      { who: 'okafor', text: 'They dropped my crate in the wrong wood. Forty pairs of boots and the good coffee.' },
      { who: 'okafor', text: 'Meridian have it at an outpost north of the road. They won’t know what to do with the coffee. Would you?' },
    ],
    steps: [
      { do: 'clear', id: 'c2', text: 'Take Outpost 2' },
      {
        do: 'use',
        on: [{ at: by('campfire', -30, 128, 2.6, 0.4), label: 'Check the crate', hold: 1.4, sound: 'case', model: 'supply', ry: 30 }],
        text: 'Look for Okafor’s crate',
        then: [['okafor', 'And the coffee? They opened the coffee? Animals.']],
      },
    ],
  },
  {
    id: 'gearbox',
    from: 'crew',
    after: 2,
    name: 'Spare Parts',
    place: 'Blackwater Moss',
    line: 'There is a second helicopter under a net that only needs a gearbox.',
    tough: 3.4,
    cash: 340,
    xp: 280,
    ask: [
      { who: 'crew', text: 'There’s a second machine under that net. All it needs is a gearbox.' },
      { who: 'crew', text: 'Yours is lying in the moss and doesn’t need its own any more. Mind the hydraulics, they bite.' },
    ],
    steps: [
      {
        do: 'use',
        on: [{ at: by('heliwreck', -125, -193, 2, -0.6), label: 'Unbolt the gearbox', hold: 4, sound: 'clank', clip: 'interact' }],
        text: 'Get the gearbox out of the wreck',
        then: [['crew', 'You carried it? By hand? All right. I’m impressed.']],
      },
    ],
  },
  {
    id: 'medicine',
    from: 'mulan',
    after: 4,
    name: 'Dispensary',
    place: 'Carrow Abbey',
    line: 'The people from the church need medicine. The abbey is full of it.',
    tough: 4,
    cash: 380,
    xp: 340,
    ask: [
      { who: 'mulan', text: 'Two of the people from the church need insulin, and one needs somebody to talk to.' },
      { who: 'mulan', text: 'Meridian has a field hospital in the abbey. I watched it for a day. Nobody in it is ill.' },
    ],
    steps: [
      { do: 'clear', id: 'abbey', text: 'Clear Carrow Abbey' },
      {
        do: 'use',
        on: [
          { at: by('gp_tent', -268, -49, 1.2, 0), label: 'Take the medicine', hold: 0.8, sound: 'take', model: 'aidkit', gone: true },
          { at: by('radioset', -256, -55, -0.4, 1), label: 'Take the medicine', hold: 0.8, sound: 'take', model: 'aidkit', gone: true },
          { at: by('stores', -273, -81, 0.8, 1.5), label: 'Take the medicine', hold: 0.8, sound: 'take', model: 'aidkit', gone: true },
        ],
        text: 'Find the medicine',
        then: [['mulan', 'Good. I’ll do the talking myself.']],
      },
    ],
  },
  {
    id: 'battery',
    from: 'henry',
    after: 3,
    name: 'Counter-battery',
    place: 'Dunmore Quarry',
    line: 'Two howitzers in the quarry. Henry can’t sleep for the noise.',
    tough: 4.2,
    cash: 420,
    xp: 380,
    ask: [
      { who: 'henry', text: 'You hear that at night? Two howitzers, up in Dunmore Quarry. Bad crews. They fire flat.' },
      { who: 'henry', text: 'I’d take it as a kindness.' },
    ],
    steps: [
      { do: 'clear', id: 'quarry', text: 'Clear Dunmore Quarry' },
      {
        do: 'plant',
        what: 'howitzer_grey',
        at: [267, -114],
        r: 16,
        n: 2,
        label: 'Set a charge on the gun',
        text: 'Destroy both howitzers',
        then: [['henry', 'There. Now that’s a sound a man can sleep to.']],
      },
    ],
  },
  {
    id: 'pay',
    from: 'hood',
    after: 7,
    name: 'Pay Day',
    place: 'Outpost 9',
    line: 'The pay for the northern posts is waiting for a truck. Hood thinks it might enjoy a change of scenery.',
    tough: 5.4,
    cash: 200,
    xp: 520,
    ask: [
      { who: 'hood', text: 'The pay for Meridian’s northern posts sits at an outpost on the west ridge until somebody sends a truck.' },
      { who: 'hood', text: 'There are eleven people and a goat in St Brannoc’s with nothing. I’m only saying where things are.' },
    ],
    steps: [
      { do: 'clear', id: 'c9', text: 'Take Outpost 9' },
      {
        do: 'take',
        id: 'pay',
        name: 'Pay box',
        model: 'cashbox',
        at: by('campfire', -306, -200, 2, 0.6),
        up: 1.1,
        text: 'Take the pay box',
      },
      {
        do: 'use',
        on: [{ at: by('church', -169, 116, 0, 5.5), label: 'Leave it on the front pew', hold: 1, sound: 'coins' }],
        text: 'Take it to the church in St Brannoc’s',
        then: [['hood', 'What box? I’ve been here all day.']],
      },
    ],
  },
  {
    id: 'letters',
    from: 'red',
    after: 5,
    name: 'Dead Letter',
    place: 'Harrow Falls',
    line: 'Somebody at the lodge writes letters that explode. Red wants to compare notes.',
    tough: 5,
    cash: 420,
    xp: 420,
    ask: [
      { who: 'red', text: 'Somebody up at the lodge by the falls writes letters that go off when you open them.' },
      { who: 'red', text: 'It’s rather good work. I’d like his notebook. I don’t need him.' },
    ],
    steps: [
      { do: 'clear', id: 'falls', text: 'Clear the lodge at Harrow Falls' },
      {
        do: 'take',
        id: 'notebook',
        name: 'Notebook',
        model: 'folder',
        at: by('lodge', -215, -257, 0.6, -1.9),
        up: 1.4,
        text: 'Find the notebook in the lodge',
        then: [['red', 'Oh, that’s clever. That’s horrible. That’s clever.']],
      },
    ],
  },
  {
    id: 'rates',
    from: 'bunyan',
    after: 8,
    name: 'Water Rates',
    place: 'The Intake',
    line: 'The farm is dry because somebody shut the sluices. Three valves.',
    tough: 5,
    cash: 360,
    xp: 360,
    ask: [
      { who: 'bunyan', text: 'The farm’s got no water. Somebody shut the sluices out at the Intake.' },
      { who: 'bunyan', text: 'Three valves. Turn them the way that makes a noise.' },
    ],
    steps: [
      { do: 'clear', id: 'intake', text: 'Clear the Intake' },
      {
        do: 'use',
        on: [
          { at: by('intake', 205, 62, 2.2, -1.4), up: 4.4, label: 'Open the valve', hold: 2, sound: 'valve' },
          { at: by('intake', 205, 62, 0.4, -1.4), up: 4.4, label: 'Open the valve', hold: 2, sound: 'valve' },
          { at: by('intake', 205, 62, 1.9, -2), label: 'Open the valve', hold: 2, sound: 'valve' },
        ],
        text: 'Open the three valves',
        then: [['bunyan', 'There she goes. Cows’ll be pleased.']],
      },
    ],
  },
  {
    id: 'kite',
    from: 'icarus',
    after: 10,
    name: 'Kite',
    place: 'Outpost 10',
    line: 'A drone with her initials in it and nineteen minutes of film nobody should see.',
    tough: 7,
    cash: 520,
    xp: 560,
    ask: [
      { who: 'icarus', text: 'One of my drones came down at an outpost by the airfield road. It’s got my initials in it.' },
      {
        who: 'icarus',
        text: 'And nineteen minutes of me explaining to it why it’s the best one. I’d like it back before somebody finds the volume.',
      },
    ],
    steps: [
      { do: 'clear', id: 'c10', text: 'Take Outpost 10' },
      {
        do: 'take',
        id: 'drone',
        name: 'Drone',
        model: 'hunter',
        at: by('campfire', 186, -150, -2, 0.8),
        up: 1.1,
        text: 'Find the drone',
        then: [['icarus', 'You watched it. You did, I can hear it in the way you’re breathing.']],
      },
    ],
  },
];
export const JOB: Record<string, Job> = Object.fromEntries(JOBS.map((j) => [j.id, j]));

/** What Meridian says to itself on eight relays. */
export const INTERCEPTS: Record<string, string[]> = {
  r1: [
    'Post Three to Harrow. The bread has come, but it’s the wrong bread.',
    'Post Three, this is an emergency channel.',
    'With respect, so is the bread.',
  ],
  r2: ['Sidings to Ardlair. We’ve charged our own supply train again.', 'And?', 'They paid.'],
  r3: ['All posts. Whoever is taking the boots off the moss patrol: the company is prepared to negotiate.'],
  r4: ['Harrow to all posts. Somebody has been sleeping in the clock tower.', 'Is he there now?', 'We don’t like to go up.'],
  r5: ['Dam to Ardlair. He’s asked them for twelve million and an apology.', 'Which one does he want first?'],
  r6: ['Station Nine. She’s still up here somewhere. I can’t see her, but my hat’s gone.'],
  r7: ['Gair to all posts. The new prisoner has taken apart the lock, the radio and the toaster. Please send a toaster.'],
  r8: ['Ardlair to all posts. Mr Moriarty regrets that there will be no bonus this year.', 'Was he upset?', 'He was smiling.'],
};

/** Where everybody stands when nobody needs them: place, turn in degrees, what they do. */
export const AT_CAMP: Record<HeroId, { at: At; yaw: number; clip: string }> = {
  nemo: { at: [29.2, 236.6], yaw: 210, clip: 'stand' },
  hood: { at: [49.4, 274.1], yaw: 0, clip: 'rail' },
  red: { at: [59.6, 277.4], yaw: 100, clip: 'foldarms' },
  mulan: { at: [42, 276.8], yaw: 340, clip: 'stand' },
  drac: { at: [16.4, 262.6], yaw: 60, clip: 'foldarms' },
  frost: { at: [81.5, 256.4], yaw: 80, clip: 'stand' },
  henry: { at: [66, 229.4], yaw: 10, clip: 'foldarms' },
  bunyan: { at: [39.2, 243.6], yaw: 180, clip: 'kneel' },
  icarus: { at: [80.4, 263], yaw: 240, clip: 'phone' },
};
/** What they say when one stops to talk. The first line belongs to the first time. */
export const CHAT: Record<string, string[]> = {
  nemo: [
    'I counted the steps from the loch to the gate. Four hundred and twelve.',
    'I’ve been on boats with worse food. Not many. Two.',
    'Ask me about the boat and I’ll tell you about a different boat.',
  ],
  henry: [
    'There’s a sound rock makes before it lets go. Folks don’t listen for it.',
    'My granddaddy built a tunnel with a hammer. I’ve got a grenade launcher. That’s progress.',
    'You need something moved, you say so.',
  ],
  red: [
    'Don’t lean on that. Or that. You can lean on the wall.',
    'My grandmother used to say: never go into the woods without a plan. She had a flamethrower, mind.',
    'People always ask if I hear well. I hear perfectly well. I just don’t always answer.',
  ],
  mulan: [
    'My brother writes that he’s a sergeant now. He isn’t. I am.',
    'I check everything twice. The third time is only for pleasure.',
    'If you want to train, the range is free until six.',
  ],
  drac: [
    'Must it always be so early?',
    'I don’t steal. I test. Some tests I keep.',
    'There’s a door in Ardlair House that isn’t on any plan. I left it open. You’re welcome.',
  ],
  hood: [
    'The wood tells you who’s in it, if you’ll be quiet for a minute. Nobody’s ever quiet for a minute.',
    'I’ve nothing against rich people. I just like to see things get about.',
    'Somebody’s sending the boots back to me. With a thank-you card.',
  ],
  frost: ['Good.', 'You talk a lot down here.', 'I slept nine hours. It was terrible. Too warm.'],
  bunyan: [
    'She’s a truck, but she knows her name.',
    'You can tell a camp by its latrines. I rebuilt ours.',
    'Anything you want built, I need ten minutes and somebody to hold the other end.',
  ],
  icarus: [
    'See that bird? It’s doing the thing I got grounded for.',
    'I’ve got four drones left, and I’m not telling you which one’s my favourite. It’d hear.',
    'Heights are fine. It’s the bit where they stop.',
  ],
  crew: [
    'If it leaks, it’s working. If it stops leaking, run.',
    'I’ve put that helicopter together three times. It’s never been the same helicopter.',
  ],
  okafor: [
    'Everything on this table has a story, and none of the stories have a receipt.',
    'You break it, I bought it. That’s how it works, apparently.',
  ],
};
/** What Ward says between missions. */
export const WARD: string[] = [
  'Your people come first. The rest of the glen can wait a day.',
  'Relays, outposts: every one you take is one I can hear with.',
  'I haven’t slept since Tuesday. I’m told it shows.',
];

/**
 * The staff, and the soldiers who keep the camp: place, turn in degrees, what they do, height above the ground. Whoever
 * sits does so on a bench, `sits` metres above the ground.
 */
export const STAFF: Record<string, { unit: string; at: At; yaw: number; clip: string }> = {
  control: { unit: 'control', at: [60, 265.5], yaw: 180, clip: 'stand' },
  okafor: { unit: 'quartermaster', at: [14.95, 273.4], yaw: 90, clip: 'rail' },
  crew: { unit: 'crew', at: [24.6, 231.2], yaw: 25, clip: 'foldarms' },
};
export const SOLDIERS: {
  who: (typeof TROOPERS)[number];
  at: At;
  yaw: number;
  clip: string | null;
  up?: number;
  range?: boolean;
  sits?: number;
}[] = [
  { who: 'trooper', at: [53.4, 214.4], yaw: 180, clip: null },
  { who: 'trooper_3', at: [46.6, 214.8], yaw: 170, clip: null },
  { who: 'trooper_2', at: [14, 218.2], yaw: 215, clip: null, up: 4.1 },
  { who: 'trooper', at: [86, 283.8], yaw: 30, clip: null, up: 4.1 },
  { who: 'trooper_4', at: [18.05, 277.3], yaw: 90, clip: 'sittalk', sits: -0.06 },
  { who: 'trooper_3', at: [19.95, 276.9], yaw: 270, clip: 'sit', sits: -0.06 },
  { who: 'trooper_4', at: [74.4, 226.6], yaw: 180, clip: 'kneel' },
  { who: 'trooper_2', at: [90.4, 246.6], yaw: 90, clip: null },
  { who: 'trooper', at: [47, 270.4], yaw: 0, clip: null, range: true },
];
/** The camp's own spots: where one sleeps, where one trains. */
export const CAMP = { x: 50, z: 250, r: 46, gate: [52, 236] as At, bunk: [30, 265] as At, range: [45.4, 268.4] as At };
/** After Station Nine the helicopter can fetch you anywhere, and sets down here. */
export const LANDINGS: Record<string, At> = {
  sidings: [-196, 270],
  farm: [260, 336],
  brannoc: [-195, 270],
  harrow: [33, 63],
  intake: [181, 179],
  abbey: [-211, -68],
  quarry: [248, -107],
  moss: [-152, -144],
  sawmill: [-139, -304],
  dam: [326, 169],
  gair: [226, -203],
  ardlair: [6, -239],
  falls: [-252, -249],
  station: [-251, -251],
  airfield: [33, -355],
};
/** Said on the way, when nothing is happening and both of them are there. */
export const BANTER: [string, string][][] = [
  [
    ['red', 'You always stand upwind of me.'],
    ['henry', 'You always smell of fuse.'],
  ],
  [
    ['drac', 'Do we have to walk?'],
    ['bunyan', 'You could carry the ox.'],
    ['drac', 'The ox is a truck.'],
    ['bunyan', 'So you do listen.'],
  ],
  [
    ['icarus', 'How high was the steeple?'],
    ['mulan', 'Thirty-one metres. No.'],
    ['icarus', 'I didn’t ask anything.'],
  ],
  [
    ['hood', 'Somebody has walked here since this morning. Two of them. One limps.'],
    ['frost', 'Three. One was carried.'],
  ],
  [
    ['nemo', 'On the boat we had a rule about talking before breakfast.'],
    ['red', 'What was the rule?'],
    ['nemo', 'That was it.'],
  ],
  [
    ['henry', 'What do you do when it’s this quiet?'],
    ['frost', 'This.'],
  ],
  [
    ['mulan', 'Your boots are on the wrong feet.'],
    ['hood', 'They’re not my boots.'],
  ],
  [
    ['drac', 'Your drone is staring at me.'],
    ['icarus', 'She likes shiny things.'],
    ['drac', 'Then she has taste.'],
  ],
  [
    ['bunyan', 'Nice timber, this. Shame about the valley.'],
    ['nemo', 'What’s wrong with the valley?'],
    ['bunyan', 'People keep shooting in it.'],
  ],
  [
    ['red', 'Is there anything you’re afraid of?'],
    ['drac', 'Mornings.'],
    ['red', 'And garlic?'],
    ['drac', 'I’m Romanian. It’s a vegetable.'],
  ],
  [
    ['henry', 'That launcher of mine pulls to the left.'],
    ['mulan', 'You pull to the left.'],
    ['henry', 'Well. One of us does.'],
  ],
  [
    ['hood', 'If you had the Meridian Group’s money, what would you do with it?'],
    ['nemo', 'Buy a boat.'],
    ['hood', 'You’ve had a boat.'],
    ['nemo', 'A smaller one.'],
  ],
  [
    ['frost', 'You breathe loudly.'],
    ['bunyan', 'I’m a large man.'],
    ['frost', 'It’s not a complaint.'],
  ],
  [
    ['icarus', 'I can see the camp from here. Somebody’s hung out washing.'],
    ['drac', 'That’s mine. Is it dry?'],
  ],
];
/** Small things worth knowing, each said once. `@` stands for the key. */
export const HINTS: Record<string, { text: string; keys: string[] }> = {
  swim: { text: 'Swim. They hardly see you in the water', keys: ['fwd'] },
  sneak: { text: 'Stay low. They notice you later', keys: ['crouch'] },
  sight: { text: 'Look through the sight', keys: ['aim'] },
  gadgets: { text: 'Equipment', keys: ['q', 'f'] },
  support: { text: 'Support is ready', keys: ['x'] },
  kit: { text: 'Patch yourself up', keys: ['medkit'] },
  plates: { text: 'Put a plate in', keys: ['armour'] },
  build: { text: 'Put up sandbags and steel', keys: ['build'] },
  map: { text: 'Open the map', keys: ['map'] },
  roll: { text: 'Roll', keys: ['roll'] },
};
