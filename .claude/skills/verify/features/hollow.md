# Biome 1, section b, the Hollow

The Hollow is Biome 1 from height 130 to 270, in `src/level/biome-1/b-hollow.ts`. It teaches crumbling platforms where a fall is safe, then tests them over thorns. A Feather pod on the nub at 206, past the first crumblers over thorns, opens an optional shaft up the right wall, and two seeds hide on secret routes: one in a pocket under a crumbling lid at 148, one under a lip at the top of the Feather shaft at 230. Lanterns are `b-hollow:0` (entry, 133) and `b-hollow:1` (196).

## Sub-features

- `hollow-clear` plays `scripts/replays/biome-1-b-hollow-clear.json`, the main route with no potion, and compares its end with the golden.
- `hollow-secrets` plays `biome-1-b-hollow-secrets.json`, which takes both seeds and the Feather shaft, and compares its end with the golden.
- `hollow-moments` plays the clear replay and photographs each lantern and each first crumbler or thorn lesson, checking that the thing to react to is on screen.
- `hollow-fuzz` sends 60 seconds of seeded random input from the entry lantern.

## How to get to it (user POV)

- Open `http://localhost:<port>/?world=biome-1&start=b-hollow:0&play` (dev only). Umbo stands at the entry lantern on the left.
- `start=b-hollow:1` starts at the second lantern, with the thorn bed to its left and the crumblers over it climbing toward the Feather pod at 206.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`.

Run with `node scripts/drive.mjs <scenario> --port <port> --device <device> --out <dir>`. Each passes when its `checks` are all `true`.

- **Clear.** `hollow-clear` on `desktop`. `drift` is `[]`, `seeds` and `potions` are 0, `lanterns` is 1.
- **Secrets.** `hollow-secrets` on `pixel-7`. `drift` is `[]`, `seeds` is 2, `potions` is 1.
- **Moments.** `hollow-moments` on `iphone-13`. Every `shots[].onScreen` is `true`. Open each `hollow-<moment>-iphone-13.png` and check the crumbler or thorns read without words.
- **Fuzz.** `hollow-fuzz` on `desktop`. `framesInsideSolid` is 0 and the console is clean.
- **Units.** `npm test` runs `src/game/b-hollow.test.ts`, and the replay goldens include both Hollow replays.

## Gotchas

- The scenarios open the page themselves with `start=b-hollow:0`, so they ignore `--query`.
- A moment screenshot lands a frame or two after its step on a loaded host. `onScreen` reads the camera on that same frame.
