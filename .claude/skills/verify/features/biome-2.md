# Biome 2, the Canopy

Biome 2 is its own world, `biome-2`, 900 tiles in five sections: `2a-shore` (0 to 150), `2b-sea` (150 to 340), `2c-vault` (340 to 520), `2d-gills` (520 to 720), and `2e-ember` (720 to 900), with the gate to Biome 3 at the top. Open it at `?world=biome-2`, or at a section's entry lantern with `&start=<section>:0`, such as `start=2c-vault:0`. Until a section lane authors a section, the section is a placeholder: a zigzag of ledges with lanterns 60 to 75 tiles apart.

Each section keeps its height and its bottom and top four rows, the seam. Bottom: the entry lantern on a right ledge, open on the left. Top: the last ledge on the left. `src/game/biome-2/world.test.ts` fails when a height or a seam row moves.

## Sub-features

- `biome-2-entries` boots each section's entry lantern and checks the run stands in that section of a 900-tile world, alive, with a clean console.
- `worlds-boot` boots `biome-2` with every other world. See [worlds](worlds.md).

## Tests, replays, and routes

Every file that only Biome 2 needs has `biome-2` in its path, and `npm test` and `npm run test:slow` skip those paths.

- `npm run test:biome-2` runs `src/game/biome-2/**/*.test.ts` and `scripts/lib/biome-2/**/*.test.mjs`: the heights and seams, the layout rules, the map, and the replay goldens.
- `npm run test:biome-2:slow` runs `**/biome-2/**/*.slow.test.{ts,mjs}`: each section's gate tests in `scripts/lib/biome-2/<section>-gates.slow.test.mjs`, built on `scripts/lib/biome-2/gates.mjs`. Set `BIOME_2_GATES_DEEP=1` to search at depth 12 and beam 80 instead of 8 and 60.
- A route names its world: `scripts/routes/biome-2-<section>-clear.json` holds `"world": "biome-2"`. Write its replay with `npm run level:route -- scripts/routes/biome-2-<section>-clear.json --out scripts/replays/biome-2-<section>-clear.json --fair`.
- Each Biome 2 replay has its golden beside it, `scripts/replays/biome-2-<name>.golden.json`. `npm run replays:update -- biome-2` writes them and removes a golden whose replay is gone. `npm run replays:update` with no argument writes `goldens.json` for every other replay and leaves Biome 2's alone.
- A section's drive scenarios go in `scripts/lib/biome-2/<section>.mjs`, which `scripts/lib/biome-2/index.mjs` gathers for `scripts/drive.mjs`.

## Driving it with drive.mjs

- **Entries.** Run `node scripts/drive.mjs biome-2-entries --port <port> --device <device> --out <dir>` on `desktop` and `iphone-13`. `pass` is true, and every entry in `entries` names its own `section`. Open each `<device>-biome-2-<section>.png`: Umbo stands beside a lantern on a right ledge.
- **Layout and map.** Run `npm run level:check`, which prints `ok   biome-2, 900 tiles`, and `npm run level:map -- biome-2 --out <dir>`.

## Gotchas

- Biome 2 has no colour bands of its own until lane 5 adds `BIOME_2_BANDS`, and no music of its own until lane 7b: `SECTION_MUSIC` plays Biome 1's keys.
- Umbo arrives with the dash once the world's entry powers land. Before that a Biome 2 run starts with no powers.
