# The join, Biome 1's gate into Biome 2

Touching Biome 1's gate in a live climb fades the screen to black over 0.9 s and reloads the page with the next run, `{ world: 'biome-2', arrive: <mode> }`, in `history.state`. Biome 2 boots straight into play at its spawn, with the dash and in the same mode, and fades in from black under the title card. The page clears that state as it boots, so a refresh boots the save. `WORLD_ABOVE` in `src/level/worlds.ts` names the world over each gate; a world with none, such as Biome 2 or `proving-crown`, still ends on the end card. A replay played through the debug panel also ends on the end card.

Times and seeds count per world. Biome 1's time is kept as its best at the gate, and the Gamer clock starts again in Biome 2. A Normal crossing writes a save at Biome 2's spawn (`lanternId: null`) as the fade begins, before the page loads again, so Continue has somewhere to go before the first lantern and a tab closed during the fade keeps the climb. A Gamer crossing leaves the save alone. A handoff counts only for Biome 1 or a world over a gate (`WORLD_ABOVE`'s values). No link can set one. A page with no `?world=` boots the saved climb's world, so the title shows Biome 2 with Continue. New Climb from that title reloads into a run of Biome 1 and leaves the save alone until the first lantern, as New Climb from Biome 1's title does. Quit from a page with no named `?world=` loads the saved world's title whenever it differs from the world on screen; a named world's page keeps its own title.

## Driving it with drive.mjs

- **Normal.** Run `node scripts/drive.mjs join-normal --port <port> --device <device> --out <dir>` on `desktop` and `iphone-13`. It plays `biome-1-e-crown-upper` live from `e-crown:1` (about 70 s), so `pass` takes the fade out, the arrival at Biome 2's spawn with the dash, the clean URL, the spawn save, and Continue from a fresh page. Open `join-fade-out-*` (Umbo at Biome 1's gate, half dark), `join-arrive-*` (Biome 2's spawn behind the lifting dark and the title card), `join-title-*` (Biome 2's dusk with Continue first) and `join-continue-*`.
- **Quit.** `join-quit` saves a Normal climb of Biome 1, crosses into Biome 2 as Gamer through a handoff in `history.state`, and quits from the pause menu. `pass` means Biome 1's title came back with Continue first. Then, with Biome 2's spawn saved, it begins a Gamer and then a Normal New Climb from Biome 2's title and quits each; `pass` also means the save stayed Biome 2's and each Quit came back to Biome 2's title with Continue first. Open `join-quit-title-*`, `join-quit-new-gamer-*` and `join-quit-new-normal-*`.
- **Gamer.** `biome-gamer-best` plays Biome 1's gamer replay live from the title (about 3.5 minutes), checks Biome 1's best, and follows the crossing into a Gamer run of Biome 2 with its clock started again. Open `biome-1-gamer-crossing-*` and `biome-1-gamer-arrived-*`.

## Gotchas

- The crossing is a page load, so audio waits for the next press or tap, as on any first load.
- Drive scenarios that watch for the crossing must set `title = true`: otherwise the harness adds `?play` to the arriving URL.
