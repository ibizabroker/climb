# Biome 1, section e: the gauntlet and the crown

The top of Biome 1, tiles 560 to 700 of `?world=biome-1`. A gauntlet climbs from the lantern `e-crown:0` at its base, past `e-crown:1` in its middle, to `e-crown:2`, where a calm crown of small steps leads to the crown shrine at tile 697. The shrine fires `biomeFinished`. The gauntlet uses thorns, crumblers, wall jumps, and the dash. Two potions open optional routes to the section's two seeds: Lumen on the right end of the shelf above the first crumblers lights a hidden ladder to `e-crown:0`'s seed, and Wisp on the right end of the ledge below the middle lantern gives the extra jump to the seed under the cap.

## Sub-features

- `e-crown-clear` plays `biome-1-e-crown-clear.json`, the main route with no potion and no seed, and compares where Umbo stands on the end card with the sim's state on the step the crown is reached, since the page stops stepping there.
- `e-crown-secrets` plays `biome-1-e-crown-secrets.json`, which takes both potions and both seeds, and compares its finish the same way.
- `e-crown-moments` plays the clear replay and screenshots each lantern and each new room as the feet first reach its height.

## How to get to it (user POV)

- Open `?world=biome-1&start=e-crown:0` on the dev server. Umbo stands on the base lantern with the dash. `start=e-crown:1` and `start=e-crown:2` begin at the middle and crown lanterns.

## What to read

- `getState().events` carries `lanternLit`, `died`, `potionTaken`, `seedTaken`, and `biomeFinished`. Each scenario samples it every frame.
- `getState().camera.y` and `viewport.visibleHeight` give the view, which `e-crown-moments` checks against every thorn rectangle up to 6 tiles above the feet on every frame.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=biome-1&start=e-crown:0` itself.

- **Clear.** Run `node scripts/drive.mjs e-crown-clear --port <port> --device desktop`. `drift` is empty, `tally` reads 0 deaths, 0 seeds, 0 potions, and 1 `biomeFinished`.
- **Secrets.** Run `node scripts/drive.mjs e-crown-secrets --port <port> --device pixel-7`. `drift` is empty, `tally` reads 0 deaths, 2 seeds, 2 potions, and 1 `biomeFinished`.
- **Moments.** Run `node scripts/drive.mjs e-crown-moments --port <port> --device iphone-13`. `missed` is empty and `hiddenThorns` is 0. Read each `e-crown-<moment>-<device>.png`: the next hazard shows above Umbo before he must jump at it.
- **Fuzz.** Run `node scripts/drive.mjs tower-fuzz --port <port> --device desktop --query "world=biome-1&start=e-crown:0"`. `framesInsideSolid` is 0 and the console has no errors.
- **Video.** Add `--video` to `e-crown-clear` for a recording of the clear.

## Replay

Both replays start at `e-crown:0` with the dash. Their goldens are in `scripts/replays/goldens.json`, and `src/game/biome-1-e-crown.test.ts` plays them.
