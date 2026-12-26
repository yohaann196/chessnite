# Chessnite: design

An open-world RPG played like a third-person battle royale, where every hero is a living chess piece and
**every piece shoots the way it moves**.

## Pillars

1. **Chess rules are the combat rules.** Shot geometry comes from how the piece moves, not from gun stats.
2. **The island is a chessboard.** 8 × 8 squares of 100 m with algebraic coordinates. South is White, north is Black.
   You start on rank 2 and finish on rank 8, and it gets harder on the way.
3. **Skins change how you play.** Every skin swaps look _and_ shot style.
4. **Don't hand-roll what open source already does well.** Rendering, collision trees, post-processing, chess rules,
   audio and UI use libraries. Models, animation, textures, sound and music are CC0 and CC BY packs. See
   [CREDITS.md](../CREDITS.md).

## World frame

- +x east, +y up, +z south. The board covers x and z from -400 to 400; the terrain is 1024 m wide; sea level is y = 0.
- Files a to h run west to east, ranks 1 to 8 south to north. The first village is on `e2`.
- Every square is split into 8 × 8 tiles of 12.5 m that are light or dark, visible as mown stripes. The bishop's bonus
  depends on them.

## Pieces

| Piece | Role | Shot rule | Q | F | Always on |
|---|---|---|---|---|---|
| Pawn | skirmisher | flies straight, then **captures diagonally** in the last step | Double Step, a dash with two charges | En Passant, a strike that passes through | Promotion: six captures in one life make a Queen |
| Knight | flanker | **L-shape**: two parts forward, one part sideways; aimed shots go up and over cover | Leap and stomp | Fork, up to three targets | double jump, fastest |
| Bishop | marksman | twin bolts on **diagonals**, weaving and ricocheting | Fianchetto, a diagonal blink | Consecrate, a square that heals and burns | bonus against targets on your colour |
| Rook | tank | **straight line** through everything on the file | Castle: charge and leave a tower | Rampart wall | armour, no knock-back |
| Queen | carry | rook line **plus** bishop diagonals | Royal Dash in eight ways | Starburst in eight directions | every third hit in a row is critical |
| King | commander | **one square**, every direction: a short heavy shockwave | Rally two pawns | Check! Mark and slow | castles away instead of dying, once every two minutes |

Bosses follow the same rules as everyone else and add telegraphed board attacks: squares light up before they are hit.
Each has three phases and is winded after its big attacks. That is the moment to shoot back.

## Modes

- **Adventure**: an island that stays open, with quests, camps, bosses, townsfolk, puzzle shrines, Elo levels, coins and
  chess openings as perks. Everything is saved in the browser.
- **Royale**: 32 pieces drop, the storm closes, last piece standing. The rivals loot, build, heal and have different
  skill. They go easy on a newcomer, a little less with every game, until the first win or the sixth game.

Both share chests and rarities, shields, potions, harvesting, building, gliding, emotes and skins.

## Architecture

```
src/core     loop, input, camera, renderer, quality governor, save, assets
src/data     pure data: pieces, skins, quests, puzzles, credits, world layout
src/combat   patterns.ts  the shape of every shot, pure geometry
             shots.ts     what each skin adds to its piece's shape
             shotsim.ts   shots in flight: walls, hits, ricochets, effects
             sim.ts       actors, damage, status effects
             abilities.ts, items.ts, zones.ts
src/actors   characters: rig, animation, movement, gear, materials
src/ai       camp soldiers and bosses, royale rivals, townsfolk, walking routes
src/build    walls, floors and ramps on a four-metre grid
src/world    terrain, grass, water, sky, plants and buildings, collision
src/fx       particles, ribbons, ground marks, celebrations
src/audio    sounds, music, ambience
src/modes    lobby, adventure, royale, shrines, loot
src/ui       Preact components and signals; overlay.ts draws the crosshair, names and damage numbers
tools/       asset pipeline and world baking
```

- `src/data`, `patterns.ts` and `shots.ts` never touch the renderer, so they run in Node tests.
- One frame, in order: input, menu keys, player, mode (story or match), simulation, items, buildings, loot, camera,
  world, effects, sound, interface, picture. `Game.frame(dt)` does all of it, and the tests call it directly.
- The world is baked by `tools/world/bake.ts`: heights, roads, ground, plants, ambient occlusion and the grid that
  walkers use. The game only loads the result.
- In the build, models and world data are compressed and stored as JSON, because some hosts refuse file types they do not
  know. `vite.config.ts` writes them and `fetchBin` in `src/core/assets.ts` reads them.
- The quality governor in `src/core/governor.ts` watches the frame time and lowers the resolution first, then the quality
  level.

## Adding a skin

1. Add an entry to `SKINS` in `src/data/skins.ts`: piece, rarity, price, colours and patterns for the eight parts of the
   costume, eye shape, and the name and text of its shot. One model per piece serves all skins, so this needs no 3D work.
2. Say what its shot does in `planShot` in `src/combat/shots.ts`. Mix the effects that exist (`burst`, `icepatch`,
   `chain`, `firetrail`, `cloud`, `hole`, `split8` and more), or add one there and in `src/combat/shotsim.ts`.
3. Run `npm run dev` and draw its card with `node tools/assets/render_ui.mjs skins <address> <skin id>`.
4. Run `npm test`. It checks that ids, texts, prices and shots fit together. Then try the skin on the firing range in the
   locker.
