# Tools

Everything under `public/assets` is made by these scripts from free source packs. The results are in the repository, so
you only need this if you want to change them. [CREDITS.md](../CREDITS.md) links every pack.

## What you need

- Node.js 22 or newer and `npm install` in the project
- Python 3 with `numpy` and `pillow`, and for the models Blender as a module: `pip install bpy numpy pillow`
- [ffmpeg](https://ffmpeg.org) for the audio
- Playwright for the interface pictures (see the main README)

## Source packs

Unpack them into one folder and tell the scripts where it is. `CHESSNITE_TMP` is where half-finished files go.

```bash
export CHESSNITE_RAW=~/chessnite-raw CHESSNITE_TMP=~/chessnite-tmp
```

| Folder in `CHESSNITE_RAW` | Pack |
|---|---|
| `outfits` | Modular Character Outfits: Fantasy |
| `chess_styl/x` | Stylized Chess Pieces |
| `village/x` | Medieval Village MegaKit |
| `props/x` | Fantasy Props MegaKit |
| `nature/x` | Stylized Nature MegaKit |
| `tex/kp` | Kenney's Particle Pack |
| `ground/grass`, `ground/style`, `ground/hp4` | rubberduck's hand-painted grass, style and rock textures |
| `ual1`, `ual2` | Universal Animation Library 1 and 2 |

## Characters, weapons and animations

```bash
python tools/assets/outfit_textures.py
```

```bash
python tools/assets/build_characters.py && node tools/assets/pack_characters.mjs "$CHESSNITE_TMP"
```

```bash
python tools/assets/build_weapons.py && node tools/assets/pack_gear.mjs "$CHESSNITE_TMP"
```

```bash
node tools/assets/build_anims.mjs <library 1>.glb <library 2>.glb
```

The heads are real chess pieces on modular clothes. Every vertex knows which of eight parts it belongs to (skin, head,
two cloths, leather, metal, cape, accent), and the game colours the parts from `src/data/skins.ts`.

## The island

```bash
python tools/assets/build_layers.py && python tools/assets/build_ground.py
```

```bash
python tools/assets/build_structures.py && node tools/assets/pack_structures.mjs "$CHESSNITE_TMP/structures.glb"
```

```bash
node tools/assets/build_nature.mjs "$CHESSNITE_RAW/nature/x/glTF"
```

```bash
node tools/world/bake.ts --preview island.png
```

The last one reads `src/data/world.ts` (biomes, places, roads) and `src/data/layout.ts` (buildings and props) and works
out heights, ground, plants, shadows and the walking grid. Run it after changing either file, or after rebuilding the
structures or the plants.

## Effects and interface

```bash
python tools/assets/build_fx.py
```

```bash
npm install --no-save @iconify-json/game-icons
```

```bash
node tools/assets/build_icons.mjs node_modules/@iconify-json/game-icons/icons.json
```

The map, the skin cards and the pictures in the lobby are photographed in the game itself, with `npm run dev` running.
Give the address it prints:

```bash
node tools/assets/render_ui.mjs map http://localhost:5173
```

```bash
node tools/assets/render_ui.mjs skins http://localhost:5173
```

```bash
node tools/assets/render_ui.mjs cards http://localhost:5173
```

## Sound

```bash
python tools/audio/build_sfx.py <folder with one folder for each sound pack>
```

```bash
python tools/audio/build_music.py <folder with the music> <folder with the ambience>
```

`build_sfx.py` cuts, layers and levels nearly 150 clips into one file. `build_music.py` levels the tracks and gives them
seamless loops.

## Puzzles

```bash
node tools/data/build_puzzles.mjs <folder>
```

The folder holds `mateIn1.json`, `mateIn2.json` and `mateIn3.json` from
`https://lichess.org/api/puzzle/batch/mateIn1?nb=40` and so on. Every solution is played through with
chess.js and has to end in mate.
