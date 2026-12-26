# Chessnite

An open-world RPG that plays like a battle royale, where every hero is a chess piece and **every piece shoots the way it
moves**. The rook only fires in straight lines. The bishop's bolts weave along diagonals. The knight's shot turns a
corner. Skins change the shot too, not just the outfit.

It runs in the browser on three.js, with keyboard and mouse, a gamepad or touch.

**[Play it now](https://yohaann196.github.io/chessnite/)**

![The lobby](docs/images/lobby.jpg)

| | |
|---|---|
| ![Fighting in Tilted Rooks](docs/images/fight.jpg) | ![Sir Lopez makes an entrance](docs/images/boss.jpg) |
| ![Dropping onto the board](docs/images/drop.jpg) | ![A puzzle shrine](docs/images/shrine.jpg) |

## Play

The latest version is at [yohaann196.github.io/chessnite](https://yohaann196.github.io/chessnite/).

To run it yourself you need [Node.js](https://nodejs.org) 22 or newer and a browser with WebGL 2.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints. To try it on a phone in the same network, start it with `npm run dev -- --host`.

`npm run build` writes a folder of plain files to `dist/` that any static host can serve, from any path. Progress is kept
in the browser.

Every push to the default branch is tested, built and put online by [pages.yml](.github/workflows/pages.yml). In a fork,
switch that on once: Settings, Pages, Source: GitHub Actions.

## The pieces

| Piece | How it shoots | Q | F | X (ultimate) | Always on |
|---|---|---|---|---|---|
| **Pawn** | Straight, then captures diagonally on the last step | Double Step: dash, two charges | En Passant: slip through and strike | Pawn Storm: a rank of pawns marches forward | Six captures in one life and you are promoted to Queen |
| **Knight** | In an L. Aim to send it up and over cover | Leap and stomp | Fork: hit up to three at once | Cavalry Charge | Double jump, fastest on the board |
| **Bishop** | Two mirrored bolts on the diagonals, bouncing off walls | Fianchetto: blink diagonally | Consecrate: heal allies, burn enemies | Long Diagonal: four beams in an X | +20% against targets on your colour of square |
| **Rook** | Dead straight and through everyone on the file | Castle: charge and leave a tower behind | Rampart: raise a wall | Open Files: cannonade in four directions | 15% less damage, cannot be knocked back |
| **Queen** | Rook line plus both bishop diagonals | Royal Dash: eight ways, two charges | Starburst: eight directions at once | Her Majesty: rain starbursts from the air | Every third hit in a row is critical |
| **King** | A shockwave one square around, strongest in front | Rally two pawns | Check! Mark, slow and reveal | Royal Edict: stun everyone nearby | Castles to safety instead of dying, once every two minutes |

## Skins change how you shoot

You start with one skin per piece. The other eighteen are earned, or bought with coins from playing.

| Piece | Rare | Epic | Legendary |
|---|---|---|---|
| Pawn | **Toy Soldier**: three pellets that bounce and hit harder each time | **Shadow Pawn**: a fan of shuriken, criticals from behind, invisible after a capture | **Golden Gambit**: exploding coins, every eighth shot a jackpot |
| Knight | **Frost Charger**: ice at the corner of the L | **Storm Stallion**: lightning that jumps between enemies | **Nightmare**: turns twice to hunt, leaves fire behind |
| Bishop | **Plague Doctor**: a toxic cloud at every turn | **Stained Glass**: four bolts, side to side and up and down | **Voidcaller**: a black hole where the bolts meet |
| Rook | **Sandcastle**: shatters into a plus sign | **Magma Tower**: sets the whole line on fire | **Neon Citadel**: a charged rail beam across the board |
| Queen | **Queen Bee**: five homing bees | **Ice Queen**: freezes, then bursts into icicles | **Galaxy Queen**: stars that split in eight directions |
| King | **Bone King**: drains health, raises skeletons | **Sun King**: burns, every fourth wave is a nova | **Disco King**: whoever is hit has to dance |

Each one can be tried on a firing range in the locker and the shop before you buy.

## Two ways to play

**Adventure.** The island is a chessboard: eight files, eight ranks, a hundred metres to a square. You land at e2 as a
beginner and work your way up to e8. Eight main quests, six favours, five bosses with three phases each, twelve camps,
eight shrines with real mate-in-one to mate-in-three puzzles, a pawn shop, chests with loot in five rarities, and ten
chess openings to learn as perks. Your level is your Elo.

**Checkmate Royale.** Thirty-two pieces drop from the sky, the storm closes in circles, and the last piece on the board
wins. Loot, break things for wood, stone and marble, and build walls, floors and ramps. The other thirty-one are played
by the computer; there is no online multiplayer.

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move, look | WASD, mouse | Left stick, right stick |
| Jump, then open the glider in the air | Space | A |
| Sprint | Shift | Press left stick |
| Roll or crouch | C | B |
| Fire, aim | Left and right mouse button | RT, LT |
| Reload | R | X |
| Abilities | Q, F, X | LB, RB, press right stick |
| Talk, open, pick up | E | Y |
| Build | B, then 1 to 3; right click for material, R to turn | D-pad left, then up and down; LT for material, X to turn |
| Pickaxe | G | D-pad right |
| Potions and bombs | 1 to 4 | D-pad up and down, or hold them |
| Emote | T | Hold D-pad right |
| Map, quests | M, Tab | View, or hold it |
| Pause, help | Esc, H | Menu |

Menus, the map and the chess puzzles work with a gamepad as well. Phones and tablets get a thumb stick and buttons. The
pause menu has the full list.

## Inside

```
src/core     loop, input, camera, renderer, quality governor, save
src/data     pure data: pieces, skins, quests, puzzles, the map
src/combat   shot geometry (pure and unit tested), projectiles, damage, abilities, items
src/world    terrain, grass, water, sky, structures, collision
src/actors   characters: rig, animation, movement, gear
src/ai       enemies, bosses, royale rivals, townsfolk, pathfinding
src/build    walls, floors and ramps
src/fx       particles, ribbons, ground marks, celebrations
src/audio    sounds, music and ambience
src/modes    lobby, adventure, royale, shrines, loot
src/ui       interface (Preact)
tools/       turns the source packs into the files under public/assets
```

[docs/DESIGN.md](docs/DESIGN.md) has the rules behind the fights and shows how to add a skin.
[tools/README.md](tools/README.md) explains how the assets are made.

## Tests

```bash
npm test
```

```bash
npm run build && npm run test:e2e
```

The first checks the rules: shot shapes, skins, quests, every puzzle, saves. The second plays the built game in a real
browser: every lobby page, all 24 skins against a target, the opening quest, a whole royale match, a gamepad, a phone by
touch, blocked storage and a machine without WebGL. It needs [Playwright](https://playwright.dev):

```bash
npm install --no-save playwright && npx playwright install chromium
```

## Credits and licence

The code is MIT. The art, music and sound are by many generous people, mostly CC0, and the game was built with other
open-source projects as reference: see [CREDITS.md](CREDITS.md).
