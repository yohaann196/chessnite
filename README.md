# Grid North

A third-person tactical shooter for the browser. Nine operators, one occupied mountain valley, and three ways to fight
over it: raids with orders and a clock, a round for the last squad standing, and a campaign across the whole map.

Free, open source, nothing to install, no account. Keyboard and mouse, gamepad or touch.

**[Play it](https://yohaann196.github.io/grid-north/)**

![A squad moves up through Harrow](docs/images/town.jpg)

| | |
|---|---|
| ![The operators](docs/images/operators.jpg) | ![Planning an operation](docs/images/plan.jpg) |
| ![The dam from the air](docs/images/dam.jpg) | ![Camp Anvil in the morning](docs/images/camp.jpg) |

## The operators

Each of them brings a weapon nobody else has, two pieces of kit and a call for support that has to be earned.

| Call sign | Role | Weapon | Q | F | X, support |
|---|---|---|---|---|---|
| **Mulan** | Assault | KR-5 carbine | Rush: a sprint nobody can aim at, twice | Fragmentation grenade | Fireteam: two riflemen for 25 seconds |
| **Hood** | Recon | Aspen 70 compound bow | Sensor dart: shows who is near it | Smoke canister | Mortar fire: eight rounds |
| **Red** | Breacher | Doorman 12 shotgun | Breaching charge: opens walls | Flashbang | Strafing run by a jet |
| **Nemo** | Heavy sniper | Narwhal .50 rifle | Line gun: a hook that pulls him along | Brace: no recoil, less damage | Cruise missile |
| **Drac** | Infiltrator | Vesper 9 submachine gun | Ghost: hard to see for four seconds | Blood bag: heal on the move | Blackout: enemies lose sight of you |
| **Frost** | Sniper | Boreal .338 bolt-action rifle | Claymore, up to three | Cold canister: the ground freezes | Overwatch: everyone ahead is outlined |
| **Henry** | Grenadier | Drumfire 40 grenade launcher | Shoulder charge | Steel barricade | Rolling barrage |
| **Bunyan** | Engineer | Ox 762 machine gun | Sandbags | Gun post that fires by itself | Firebreak: forty metres of ground burn |
| **Icarus** | Drone pilot | Swift 4 guided launcher | Lift: up by drone, down by parachute | Loitering charge | Gunship |

Every operator has three outfits, and **an outfit changes the weapon as well**: slugs instead of pellets, rounds that
bounce, arrows that burn, missiles that split. All 27 can be tried on the range before you buy or unlock them.

## Three ways to play

**Operations.** Nine of them, from a rail yard on a grey morning to an airfield at sunset. Fly in by helicopter, do
what the orders say, get out. Three grades of difficulty, secondary objectives, a record of your best times.

**Last Squad.** Eight squads of three jump out of a transport. Loot, fight, dig in with sandbags and steel
plate, and stay ahead of the artillery that closes in on the valley. The others are played by the computer; there is no
online multiplayer.

**Campaign.** The whole valley, open from the start of the first night: twelve missions, eight jobs on the side, eight
relays to bring back on the air, twelve outposts to clear, five leaders to find. Money, ranks and ten skills to learn.

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move, look | WASD, mouse | Left stick, right stick |
| Fire, aim | Left and right mouse button | RT, LT |
| Reload | R | X |
| Your kit | Q, F | LB, RB |
| Support | X | D-pad right |
| Change weapon | 1, 2, mouse wheel | Y |
| Jump; parachute in the air | Space | A |
| Sprint | Shift | Press left stick |
| Crouch, or slide out of a sprint | C | B |
| Roll | Z | |
| Strike with the weapon | V | Press right stick |
| Talk, open, pick up | E | Hold X |
| Build cover | B, then 1 to 4; right button for the material, R to turn | D-pad left; LT for the material, X to turn |
| Digging tool | 3 | Hold Y |
| Plates, medical kit | 4, 5 | D-pad up, hold it |
| Grenade | G | D-pad down |
| Hand signal | T | Hold D-pad right |
| Map, orders | M, Tab | View, hold it |
| Pause, help | Esc, H | Menu |

Phones and tablets get a thumb stick and buttons. Put the game on the home screen, and it opens without the browser
around it.

## If it does not run smoothly

The game measures how fast your computer draws and chooses resolution and quality by itself, for sixty pictures a second.
If it stutters all the same, look at Settings, Picture: the last entry says which graphics card draws the picture and
what is in the way.

- **The graphics card is not in use.** Open the settings of the browser, search for "graphics acceleration", turn it on
  and start the browser again. Without it, the processor has to draw everything.
- **A laptop with two graphics cards.** On Windows, open Settings, System, Display, Graphics, pick your browser and choose
  High performance.
- **On battery.** Many laptops and some browsers show only thirty pictures a second then. Plug in the charger.

## Run it yourself

You need [Node.js](https://nodejs.org) 22 or newer and a browser with WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. To try it on a phone in the same network, start it with `npm run dev -- --host`.

`npm run build` writes plain files to `dist/` that any static host can serve from any path. Progress is kept in the
browser.

Every push to the default branch is tested, built and put online by [pages.yml](.github/workflows/pages.yml). In a fork,
switch that on once: Settings, Pages, Source: GitHub Actions. A commit with `[wip]` in its message is left out.

## Inside

```
src/core     loop, input, camera, renderer, quality, save
src/data     plain data: operators, outfits, weapons, missions, the map
src/world    ground, grass, water, sky, light, buildings, collision
src/actors   people: skeleton, animation, movement, what they carry
src/combat   shots, damage, kit, support, things that burn or smoke
src/ai       soldiers, leaders, rival squads, walking routes
src/build    sandbags, plates and ramps
src/fx       smoke, fire, sparks, tracks, bullet holes
src/audio    sounds, music, ambience
src/modes    the lobby, operations, Last Squad, the campaign
src/ui       interface (Preact)
dev/         pages that show one thing at a time while working on it
tools/       makes everything under public/assets
```

[docs/DESIGN.md](docs/DESIGN.md) explains how the parts work together and how to add an outfit or an operation.
[tools/README.md](tools/README.md) explains how the assets are made.

## Tests

```bash
npm test
```

```bash
npm run build && npm run test:e2e
```

```bash
npm run build && npm run test:speed
```

The first checks the data and the rules. The second plays the built game in a real browser: the menus, all 27 outfits,
an operation, a quiet approach, the campaign's opening, a round of Last Squad, a gamepad, a phone by touch, blocked
storage and a machine without WebGL. The third says how long a picture takes at each quality, and with `--parts` what
the time goes into. The last two need [Playwright](https://playwright.dev):

```bash
npm install --no-save playwright && npx playwright install chromium
```

[speed.yml](.github/workflows/speed.yml) runs them on a Mac with Apple graphics and through Direct3D on Windows when a
commit has `[speed]` or `[speed windows]` in its message.

## Taking part

Bug reports, outfits and operations are welcome. For anything larger than a fix, open an issue first. Run `npm run format`,
`npm test` and `npm run build` before you send a pull request, and only bring art and sound that may be passed on (CC0,
CC BY, MIT), with its source in [CREDITS.md](CREDITS.md).

## Credits and licence

The code is under the [MIT licence](LICENSE). People, textures, guns, music, sounds and fonts come from generous people
who gave them away, mostly as CC0, and keep the licences of their authors: [CREDITS.md](CREDITS.md) names them all.
