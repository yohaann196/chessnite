# Tools

Everything under `public/assets` is made by these programs from material that others gave away. The results are in the
repository, so you only need this to change them. [CREDITS.md](../CREDITS.md) links every source.

## What you need

- Node.js 22 or newer and `npm install` in the project
- Python 3.11 with Blender as a module for people, weapons and vehicles: `pip install bpy numpy pillow scipy numba`
- [ffmpeg](https://ffmpeg.org) for the audio
- Playwright for the pictures of the interface (see the main README)

`python` below means the one that has `bpy`.

## Sources

The commands below and some of the programs look these variables up. Set the ones you need:

| Variable | What it points to |
|---|---|
| `ROCKETBOX` | a clone of [microsoft/Microsoft-Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) |
| `POLYHAVEN` | a folder with Poly Haven surfaces as `<name>_{diff,nor,arm}.webp` |
| `PH_MODELS` | a folder with Poly Haven models as `.glb` |
| `OGA_MODELS` | a folder with the guns and kit from opengameart.org, each unpacked into a folder named like its page, such as `rifle-scope` |
| `OFFROAD` | the `.fbx` file of the off-road vehicle |
| `GEAR_FONT` | a condensed bold font for name tapes; without it they get a plain one |

## The valley

`src/data/world.ts` describes the land (places, roads, water), `src/data/layout.ts` what stands on it. After changing
one of them, bake the valley and draw its map sheet again:

```bash
node tools/world/bake.ts --preview valley.png
```

```bash
node tools/world/sheet.ts
```

The first works out heights with weathering, ground, plants, the mountains around, what each lamp can see, the grid that
soldiers walk on, and which square metres lie under a floor or a slab, where no grass may grow.

## Buildings, vehicles and plants

Houses and objects are built by the plans in `tools/scenery/*.ts` with the kit in `kit.ts`: walls with openings, roofs,
stairs, lathes, letters. The kit makes four levels of detail, closes faces that could be seen from behind, and bakes how
much sky and lamp light reaches every corner, including what the walls throw back. Where a wall parts light from dark, the
faces behind it are cut, so that no light creeps into the next room. Name the pieces you changed, or `all`:

```bash
node tools/scenery/pack.ts cottage barn
```

From how far away each level is used is found by comparing pictures. With the dev server running, and names if you only
changed a few:

```bash
node tools/scenery/levels.mjs http://localhost:5173 cottage barn
```

Vehicles, guns, rolling stock and wrecks are modelled in Blender first and then painted by the kit:

```bash
python tools/vehicles/build.py truck jeep
```

Surfaces, scanned objects, skies and plants:

```bash
node tools/scenery/scans.mjs "$PH_MODELS" scans
```

```bash
node tools/scenery/surfaces.mjs "$POLYHAVEN" scans
```

```bash
node tools/scenery/sky.mjs <folder with the .hdr files>
```

```bash
node tools/scenery/nature.mjs <ez-tree package> <folder with the plant packs>
```

The plant pictures show single twigs. `boughs.mjs` lays them out as whole boughs for the trees, so that leaves keep their
true size on the large cards further away. The broken walls of the ruins come from `masonry.ts`, brick by brick, pillows,
sandbags and folded cloth from `soft.ts`. Camouflage nets are half and half: `netting.ts` says how they hang,
`garnish.mjs` draws the scraps of cloth, and `nature.mjs` cuts them out like leaves.

Bake the valley again after any of these. `/dev/kit.html?name=cottage` shows a single piece while `npm run dev` runs.

## People

`looks.py` lists everybody: whose scan, what is worn on top (`gear.py`), how it is painted (`paint.py`). Gear shares one
picture with body and head. `tools/gear/unwrap.py` packs its hundreds of pieces so tightly that a strap comes out as
sharp as the sleeve below it. The scans came with real flags, unit crests and names. `WORN` in `assemble.py` lists where
they are, and they are taken out before anything is painted. While you work on gear, this shows somebody from four sides
within seconds, unpainted:

```bash
python tools/people/preview.py "$ROCKETBOX" hood hood.png
```

And this builds people for the game, about a minute each:

```bash
python tools/people/assemble.py "$ROCKETBOX" out mulan hood
```

```bash
node tools/people/pack.mjs out mulan hood
```

How they move comes from the two Universal Animation Library files; the script lists the clips that are used:

```bash
node tools/people/anims.mjs <first library .glb> <second library .glb>
```

## Weapons and kit

```bash
python tools/gear/build.py out rifle grenade
```

```bash
node tools/gear/pack.mjs out rifle grenade
```

## Fire, smoke and small things

`fluid.py` is a small gas simulation; one film takes about a quarter of an hour. `bits.py` draws splinters, sparks and
bullet holes, and `pack.py` puts all of it into pictures.

```bash
python tools/fx/fluid.py out flame 128
```

```bash
python tools/fx/bits.py out && python tools/fx/pack.py out public/assets/fx
```

## Interface

The weapon silhouettes, portraits and menu photographs are taken in the game itself. Give the address that
`npm run dev` prints:

```bash
node tools/ui/icons.mjs http://localhost:5173
```

```bash
node tools/ui/pictures.mjs http://localhost:5173
```

```bash
node tools/ui/stills.mjs http://localhost:5173
```

The pictures of the main README, once the menu photographs are done:

```bash
node tools/ui/shots.mjs http://localhost:5173
```

The icons for home screens, and the picture that a shared link shows (made from the README's picture of the town):

```bash
node tools/ui/share.mjs
```

## Sound

```bash
python tools/audio/build_sfx.py <folder with the sound packs> <folder of the firearm library>
```

```bash
python tools/audio/build_music.py <folder with the music> <folder with the ambience>
```

The first cuts, layers and levels the effects into one file. The second levels the music and gives it seamless loops.
