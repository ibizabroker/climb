# Biome 1, section a: the root floor

Tiles 0 to 130 of `?world=biome-1`, in `src/level/biome-1/a-floor.ts`. The spawn wakes beside lantern `a-floor:0`. A bump and a block teach the jump, a chimney teaches the wall jump, a kick off the left wall alone lands on an overhang over safe ledges, and a wider shaft leads to lantern `a-floor:1` at 60, with thorns on the floor ahead of it. Above it the thorns sit between ledges: a pit, the same lone kick onto a ledge beside a thorn bed with stepping stones over it, a chimney with a thorn floor and a seed in a roofed nook above its exit, and a last pit. The section ends on a right ledge at 129, where section b begins.

## How to get to it (user POV)

- Open `?world=biome-1`. The climb begins on the floor.
- In development, `?world=biome-1&start=a-floor:1` begins at the second lantern.
- Seeds: one in the slit under the first block, one at the top of the second chimney, above its exit.

## Driving it with drive.mjs

- **Clear.** `node scripts/drive.mjs a-floor-clear --port <port> --device desktop`. Plays `scripts/replays/biome-1-a-floor-clear.json` from `a-floor:0`. `drift` is empty, `at.y` is 130, `lit` is 2. Add `--video` for the video.
- **Secrets.** `node scripts/drive.mjs a-floor-secrets --port <port> --device pixel-7`. The same for the secrets replay, with `seeds` 2.
- **Look.** `node scripts/drive.mjs a-floor-look --port <port> --device iphone-13`. Steps the clear replay on a held clock and saves `a-floor-lantern-<n>-<device>.png` at each lantern and `a-floor-thorns-<n>-<device>.png` when the player first comes within 4 tiles of each thorn bed. `late` lists the beds and lanterns outside the camera's view then and `missed` the ones the replay never neared; both are empty.
- **Fuzz.** `node scripts/drive.mjs tower-fuzz --port <port> --device desktop --query "world=biome-1&start=a-floor:0"`. `framesInsideSolid` is 0.

## Routes and replays

`npm run level:route -- scripts/routes/a-floor-clear.json --out scripts/replays/biome-1-a-floor-clear.json` searches the inputs from ledge to ledge in the whole biome, with hops in biome coordinates, and writes the replay only when the written file plays back to the same end, lanterns, seeds, and no death. Do the same with `a-floor-secrets.json`. After a layout change, rerun both, then `npm run replays:update`.
