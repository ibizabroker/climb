# Biome 1, section e: the gauntlet and the crown

The top of Biome 1, tiles 560 to 837 of `?world=biome-1`. A gauntlet climbs from the lantern `e-crown:0` at its base to `e-crown:1` at tile 618. Potion rooms climb from there past `e-crown:2` (681), `e-crown:3` (722) and `e-crown:4` (775) to the crown lantern `e-crown:5` (809), where the finale room leads to the crown shrine at tile 834. The shrine fires `biomeFinished`. Below `e-crown:1` the gauntlet uses thorns, crumblers, a wall-jump chimney with single thorns on alternating faces, and the dash.

Above `e-crown:1` each room is a floor with a gap in it, and its pod is the only way on:

- **Lumen, 618 to 681.** The light builds a ladder and shuts a lit lid over the way out, and the rung underfoot stays when the light goes. Then one drink carries a run up rungs, between lit walls, and over a lit bridge. Crumbler steps and a dash lead to `e-crown:2`.
- **Wisp, 681 to 722.** A bar hangs one tile over the end of a ledge. Umbo dashes under it and jumps in the air to the ledge past it, which is a tile higher and ends in thorns. The first bar is over a floor. The second is past an Ember pod that would replace Wisp. The third is at the end of a run whose thorn strip the dash also crosses.
- **Feather, 722 to 775.** One drink rises to a ledge, floats and dashes over a thorn shelf, and rises again past a thorned lip. After crumbler steps a second pod sits across a crumbler bridge under a thorn ceiling, where a floating hop dies.
- **The last room, 775 to 809.** A Lumen ladder over thorns ends at a nub under a lit lid. Wisp on the nub puts the light out, and its air jump has to last through one more bar.
- **The finale, 809 to 834.** A gold pod sits on the lip on the way in. Its rungs pass an Ember pod to a nub, with a lit shelf past the nub and a lit lid over the shelf's far end. A Wisp pod floats at the foot of the nub. Taken in the air off the nub, it puts the shelf out. Jumped over and walked back into, it is taken standing on the shelf, which stays underfoot while the lid opens. The air jump passes one last bar, over a floor, and two small steps lead to the gate.

Two seeds sit on optional routes: Lumen on the right end of the shelf above the first crumblers lights a hidden ladder to the first, and Ember, on the crumbler steps at 744, clings to the wall beside the second until the crumbler bridge that led there grows back.

## Sub-features

- `e-crown-clear` plays `biome-1-e-crown-clear.json`, the main route, which takes eleven potions and no seed, and compares where Umbo stands on the end card with the sim's state on the step the crown is reached, since the page stops stepping there.
- `e-crown-secrets` plays `biome-1-e-crown-secrets.json`, which takes thirteen potions and both seeds, and compares its finish the same way.
- `e-crown-moments` plays the clear replay and screenshots each lantern and each new room as the feet first reach its height.

## How to get to it (user POV)

- Open `?world=biome-1&start=e-crown:0` on the dev server. Umbo stands on the base lantern with the dash. `start=e-crown:1` to `start=e-crown:4` begin at the lanterns of the potion rooms, and `start=e-crown:5` at the crown lantern.

## What to read

- `getState().events` carries `lanternLit`, `died`, `potionTaken`, `seedTaken`, and `biomeFinished`. Each scenario samples it every frame.
- `getState().camera.y` and `viewport.visibleHeight` give the view, which `e-crown-moments` checks against every thorn rectangle up to 6 tiles above the feet on every frame.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=biome-1&start=e-crown:0` itself.

- **Clear.** Run `node scripts/drive.mjs e-crown-clear --port <port> --device desktop`. `drift` is empty, `tally` reads 0 deaths, 0 seeds, 11 potions, and 1 `biomeFinished`.
- **Secrets.** Run `node scripts/drive.mjs e-crown-secrets --port <port> --device pixel-7`. `drift` is empty, `tally` reads 0 deaths, 2 seeds, 13 potions, and 1 `biomeFinished`.
- **Moments.** Run `node scripts/drive.mjs e-crown-moments --port <port> --device iphone-13`. `missed` is empty and `hiddenThorns` is 0. Read each `e-crown-<moment>-<device>.png`: the next hazard shows above Umbo before he must jump at it, and above `e-crown:1` each room shows its pod, its gap, and the thorns or bar that make the pod's use the puzzle.
- **Fuzz.** Run `node scripts/drive.mjs tower-fuzz --port <port> --device desktop --query "world=biome-1&start=e-crown:0"`. `framesInsideSolid` is 0 and the console has no errors.
- **Video.** Add `--video` to `e-crown-clear` for a recording of the clear.

## Replay

The clear and secrets replays start at `e-crown:0` with the dash. `biome-1-e-crown-upper.json` starts at `e-crown:1` and climbs the potion rooms and the crown to the shrine; the clear plays it from the lantern at 618. Their goldens are in `scripts/replays/goldens.json`. `src/game/biome-1-e-crown.test.ts` plays all three, and kills the upper run on its second Lumen run to show the respawn climbs again.
