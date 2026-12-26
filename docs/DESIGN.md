# Chessnite: design

An open-world RPG played like a third-person battle royale, where every hero is a living chess piece and
**every piece shoots the way it moves**.

## Pillars

1. **Chess rules are the combat rules.** Shot geometry comes from how the piece moves, not from gun stats.
2. **The island is a chessboard.** 8x8 squares of 100 m with algebraic coordinates. South is White, north is Black.
   A pawn walks from rank 2 to rank 8 to be promoted; difficulty rises with rank.
3. **Skins change how you play.** Every skin swaps look *and* shot style.
4. **Don't hand-roll what open source already does well.** Rendering, BVH collision, post-processing, chess rules,
   audio and UI use libraries; models, animation, textures, sound and music are CC0/CC-BY packs. See `CREDITS.md`.

## World frame

- +x east, +y up, +z south. Playable board: x,z in [-400, 400]; terrain is 1024 m wide; sea level is y = 0.
- File = a..h west to east, rank = 1..8 south to north. `e2` is the starter village.
- Every 100 m square is split into 8x8 tiles of 12.5 m that are light or dark (visible as mown stripes).
  The bishop is colour-bound to them.

## Pieces

| Piece  | Role | Shot rule | Q | F | Passive |
|---|---|---|---|---|---|
| Pawn   | skirmisher | flies straight, then **captures diagonally** in the last step | Double Step (2-charge dash) | En Passant (phase strike) | Promotion: 8 captures = become a Queen |
| Knight | flanker | **L-shape**: two parts forward, one part sideways; aimed shots jump over cover | Leap + stomp | Fork (hits 3 targets) | double jump, fastest |
| Bishop | marksman | twin bolts on **diagonals**, zig-zagging and ricocheting | Diagonal blink | Consecrate (healing square) | colour-bound: bonus vs targets on your square colour |
| Rook   | tank | **straight line**, pierces everything on the file | Castle (swap places, leave a tower) | Rampart wall | armour |
| Queen  | carry | rook line **plus** bishop diagonals | Royal Dash (8-way) | Starburst (8 directions) | fast, fragile |
| King   | commander | **one square**, every direction: short heavy shockwave | Rally two pawns | Check! (mark + slow) | castles away once instead of dying |

## Modes

- **Adventure**: persistent open world, quests, camps, bosses, NPCs, chess-puzzle shrines, Elo levels, coins, openings (perks).
- **Royale**: 32 pieces drop, the storm closes, last piece standing.

Shared: loot chests and rarities, shields, potions, harvesting, building, gliding, emotes, skins.

## Architecture

```
src/core     loop, input, assets, audio, save, events, maths, pools
src/data     pure data: pieces, skins, items, quests, puzzles, world layout
src/combat   shot geometry (pure, unit-tested), projectiles, damage, status, abilities
src/world    terrain, foliage, water, sky, structures, colliders, storm, building
src/actors   character model + animation, player, AI, NPCs, minions
src/fx       particles, trails, decals, damage numbers
src/modes    lobby, adventure, royale
src/ui       Preact components and signals
tools/       asset pipeline (Blender via `bpy`, glTF-Transform) and world baking
```

Rules: `src/data` and the geometry half of `src/combat` never import the renderer, so they run in Node tests.
One update order per frame: input, mode, AI, movement, combat, fx, camera, ui, render.
