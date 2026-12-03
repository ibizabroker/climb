# Worlds and levels

`?world=<id>` boots any world in the registry in `src/level/worlds.ts`: the test tower (the default), the test room, Biome 1, and one `proving-<mechanic>` world per wave-2 mechanic. An unknown or missing id boots the test tower. Levels are ASCII chunks whose tile legend is `TILES` in `src/level/chunk.ts`.

## Sub-features

- `worlds-boot` boots every registered id and one unknown id.
- `level-check` checks every registered world's layout.
- `level-map` draws a world as a PNG.

## How to get to it (user POV)

- Open `http://localhost:<port>/?world=biome-1`, or any other id in `WORLDS`.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

- **Boot every world.** Run `node scripts/drive.mjs worlds-boot --port <port> --device <device> --out <dir>` on all three devices. Each entry in `worlds` has `"pass":true` when the page built a world of the registry's height and lantern count, the player is not dead, and the console stayed clean. `no-such-world` must read the test tower's height (250). Each entry saves `<device>-world-<id>.png`.
- **Test tower behind its id.** Run `node scripts/drive.mjs tower-replay --port <port> --device <device> --query world=test-tower`. It passes at the replay's golden end.
- **Layout check.** Run `npm run level:check`. Every world prints `ok` with its height and its parse time (median of 5), and the exit code is 0. A problem prints as `<id>: chunk <chunk>, row <row>, column <column>: <what>`. It reads `MAX_LEVEL_TILES` from `src/render/terrain.ts` when M3-5 has exported it, and prints `render limit: none exported yet` before then.
- **Map.** Run `npm run level:map -- --all --out <dir>`. Each JSON line has `height` equal to `tiles * scale`. Open the PNG: lanterns are mint with their ids in the right margin, and section edges are green lines labelled with the section id.

## Gotchas

- Wave 2 draws lanterns, crumblers, potions, and shrines. Before it lands, a proving world looks like bare ledges in the game; the map shows its entities.
- Biome 1's sections are placeholders until their M3-14 lane lands: a zigzag of ledges with a lantern every 60 tiles. The dash shrine stands at 338 in section c, and the crown shrine at 834.
- The parse time on a loaded host can read several times its idle value. Judge the 10 ms budget on an idle machine.
