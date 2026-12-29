# Grid North: how it is put together

## What the game wants to be

1. **Present day, in one place.** A mountain valley called the glen, eight hundred metres across, that a private army has
   taken over. Everything in it could stand in a real valley: a forward base, a town, a rail yard, a dam, an airfield.
2. **People you can tell apart from their silhouette.** Nine operators, each with a weapon of their own, two pieces of
   kit and one kind of support. Their call signs come from old stories; the people behind them do not.
3. **An outfit is a choice, not a costume.** Each of the 27 outfits carries its own version of the weapon.
4. **Cover decides fights.** Shots have a flight time, walls stop them, light cover can be built and shot to pieces.
5. **Quiet screens.** Few words, one accent colour at a time, nothing that glows or bounces. If a line of text can be
   left out, it is.
6. **Do not make by hand what somebody has already given away in better quality.** People are photo-scanned, surfaces and
   skies photographed, guns recorded. See [CREDITS.md](../CREDITS.md).

## Space

- +x east, +y up, +z south; metres. The glen covers x and z from -400 to 400, the ground is 1024 m wide, and mountains
  stand around it up to 2.5 km away. The loch lies at y = 0.
- Characters, weapons and vehicles look along +z, so **+x is their left**.
- A yaw of 0 faces south. Compass degrees are 180 minus the yaw in degrees.

## Architecture

- `src/data` holds plain data and never touches the renderer, so it runs in Node: tests, and the tools that bake the
  valley, read the same files as the game.
- One frame, in order: input, keys, player, mode, simulation (minds, bodies, models), items, building, loot, camera,
  world, effects, sound, interface, picture. `Game.frame(dt)` does all of it; `game.halt()` and `game.step(dt, n, draw)`
  let tests run it by hand.
- A **mode** (`src/modes`) says what is going on: `Lobby`, `Operation`, `LastSquad`, `Campaign`. It brings its own film
  camera, markers, people and rules, and names the files it needs, which are loaded and prepared behind the loading page.
- `Sim` (`src/combat/sim.ts`) knows every person, shot and thing that can break. Kit is in `abilities.ts`, support in
  `support.ts`, whatever is thrown in `throw.ts`, clouds and fires in `zones.ts`.
- Minds (`src/ai`) see, hear and remember. They walk on a grid that `tools/world/bake.ts` works out together with the
  heights, plants and lights.
- Whether an approach stays quiet is up to the player. The two squad mates (`src/ai/mate.ts`) hold fire until the player
  shoots or somebody has noticed them, stand still when the player does, and step out of the picture; guards who suspect
  nothing overlook them.
- Whatever flies low looks three seconds ahead for roofs and towers and leaves over the lowest ground
  (`src/world/airway.ts`).
- A model has two shapes for collisions (`src/world/physics.ts`): the solid one stops everything, the other one, for wire
  fences and netting, stops bodies and whatever is thrown, but neither shots nor eyes.
- The interface (`src/ui`) is Preact with signals. It starts on its own, before the 3D part has loaded, and every button
  works from the first moment; the two only talk through `src/ui/control.ts`.
- While the valley is put together behind the menus, no piece of work may hold up a click. Long jobs are generators that
  `yield` often, and `inTurns` (`src/core/turns.ts`) works through them in portions of a few milliseconds.

## Picture

- Ground, walls and objects share one stack of photographed surfaces (`src/data/surfaces.json`). Buildings and objects
  are drawn as two batches, whatever their number.
- The ground reads sixteen pictures in one go, and sixteen is all that WebGL promises. Whoever adds one has to take
  another one out, even if it seems to work here and there. Of its nine surfaces a pixel only looks at the three that
  weigh most there, and at two on the lowest level: this shader fills half the screen and costs more than any other.
- Every thing has three or four shapes of its own, one coarser than the other. At what distance each takes over was
  found by comparing pictures (`tools/scenery/levels.mjs`), so a house keeps its windows for longer than a pile of
  sandbags its seams.
- The sun has two kinds of shadow maps. One covers the whole valley and is drawn once per time of day. The others are
  layers of one texture (`src/world/sunshadow.ts`). What stands still is kept in two squares, 130 metres around the
  player and the ground in front of the camera four times as sharp. They are only drawn again once one has moved on, a
  part with every picture, on a spare layer. What moves has a layer to itself and is drawn every time. Edges are softened
  with nine filtered looks, and with four on leaves and grass, so that they show no grain.
- `src/core/chain.ts` turns the light of the world into a picture: contact shade, smoke, glow, film, smooth edges. All of
  it is ours and takes few passes, because on laptops every pass over the whole screen counts.
- What a picture needs is sent before it begins (`Renderer.before`). A graphics card that works in tiles has to put
  everything aside when something arrives half way through.
- On Windows, browsers translate shaders for Direct3D, which refuses things that work everywhere else. A vertex shader
  may only compare a depth with `textureGrad`, for one; with `textureLod` the whole picture is lost. `driver.d3d` says
  when to take the other way, and a push with `[speed windows]` in its message tries it out.
- Lamps are added up into a single map; which places a lamp can see was worked out beforehand. In a dim room the picture
  slowly gets brighter, as it does for an eye (`src/core/eyes.ts`).
- In the open, a side in the sun is about three and a half times as bright as one in the shade. People feel for a roof
  with one ray every third frame and are as dim as the room they stand in. `src/fx/contact.ts` darkens the ground right
  below them, from the places of nine bones, and works out the shadow their limbs throw in the light of a lamp; the
  usual contact shading works on everything else. How much of that a pixel takes is written in its alpha: nothing for
  blades of grass, a little for leaves.
- Wires, ropes and railings are drawn at least one and a half pixels wide, or they would break into dashes. Far away,
  where next to nothing of them would be left, they vanish; the wires of a fence do so in groups (`src/world/thin.ts`).
- Every hour has its photographed sky. The photograph of an overcast day is laid over it as far as `Sky.storm` says; the
  same number takes strength from the sun, gives some to the light from above and shortens the view. Each operation has
  its own weather, a round of Last Squad draws lots for it, and in the campaign it changes from hour to hour.
- By night the light from the sky is lifted a little, because that is what eyes do. Smooth things still mirror the sky as
  dark as it is. The photographed moon is taken out while the sky is prepared (`tools/scenery/sky.mjs`), since the game
  has its own, in the place that the shadows come from.
- Cliffs and boulders have no texture coordinates. Their picture is laid on from three sides, blended pixel by pixel.
- The loch mirrors its shores without drawing them twice: `src/world/mirror.ts` keeps a plan of the valley, heights and
  colours, and the water follows each ray across it. What it meets asks the shadow map of the valley for sunlight.
  Puddles only look along their ray for a hill that would hide the sky.
- The scans have few corners and get their detail from relief. `src/actors/tangents.ts` works out while loading how the
  picture lies on every corner, so that cheeks do not show the edges of triangles.
- Smoke, fire and explosions are short films made with a small fluid simulation (`tools/fx/fluid.py`).
- Pictures travel as WebP and are packed on the graphics card when they arrive (`src/core/squeeze.ts`): BC7 on computers,
  ASTC on phones, a quarter of the memory either way. Each one is compared with its original before it takes over, because
  drivers make mistakes; after the first one the pictures stay unpacked.
- `src/core/quality.ts` has four levels. The name of the graphics card gives a first guess, and pictures drawn behind the
  loading page correct it. In play `governor.ts` aims at sixty pictures a second. What counts is how far apart pictures
  really come: only Chrome says how long the graphics card was busy, and a card that saves power takes its time on purpose.
  Every change of the resolution is a trial that is taken back if it did not help. The level only falls in play below 33
  pictures a second, because the picture stands still while other shaders are made; otherwise the next round starts lower.
- Shaders are compiled behind the loading page (`Renderer.warm`), and `Renderer.renderAll` then draws everything once, seen
  or not: many drivers finish a shader only when it draws for the first time. `Game.early` begins with this while the files
  of a round are still coming in.
- Finer pictures of walls and ground, and the finest shapes of buildings, arrive while the game runs. Other threads fetch
  and unpack them (`packer.worker.ts`, `near.worker.ts`), and they reach the graphics card in small pieces, in memory that
  it is not drawing from.
- Sound: Howler may not manage its audio context itself. At any rate but 44.1 kHz it would throw the context away, and with
  it everything the game has connected. The tests play at 44.1, 48 and 96 kHz.
- `src/core/context.ts` asks for WebGL more than once and tells a browser without it from one that has blocked it after a
  crash.

## Files

In the build, models and world data are compressed and stored as JSON, because some hosts refuse file types they do not
know. `vite.config.ts` writes them, and `fetchBin` in `src/core/assets.ts` reads them. It also moves the finest shapes of
large things into a file of their own (`tools/scenery/split.mjs`), so that a third less has to arrive before the start.

## Adding an outfit

1. Describe the look in `tools/people/looks.py`: whose scan, what is worn on top, how it is painted.
   `tools/people/preview.py` shows it from four sides within seconds, unpainted. Then build it as described in
   [tools/README.md](../tools/README.md).
2. Add the weapon to `src/data/weapons.ts`: copy the operator's weapon and change what is different (`pellets`, `burn`,
   `bounce`, `split`, `slow`, `leech` and others are there already).
3. Add the outfit to `src/data/outfits.ts` with its price or how it is unlocked.
4. Take its pictures: `node tools/ui/pictures.mjs <address> <outfit>` and `node tools/ui/stills.mjs <address> <outfit>`.
5. Run `npm test`, then try it on the range from the operators page.

## Adding an operation

An operation is a list of steps in `src/data/operations.ts`: go somewhere, clear a place, set a charge on something, take
something, hold out, get to the helicopter. Things are named by what they are and roughly where they stand
(`what: 'tanker', at: [x, z]`), and the test checks that they exist. Look at `freight`, the shortest one, and try yours
with `/dev/play.html?mode=operation&op=<id>&grade=1`.

## Pages for working on one thing

With `npm run dev` running: `/dev/play.html` starts any mode, mission or place directly, `/dev/valley.html` shows the
valley from anywhere at any hour, `/dev/kit.html` one building or object, `/dev/people.html`, `/dev/hold.html` and
`/dev/squad.html` people, `/dev/gear.html` weapons, `/dev/fx.html` effects. Each says at the top of its script what can
be put into the address.
