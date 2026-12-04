# Biome 2, section 2b-sea, the Cap Sea

`2b-sea` climbs from 150 to 340 in `biome-2`. Open it at `?world=biome-2&start=2b-sea:0`. Wind meets Biome 1's pods here, and each room's pod is its key. The layout and its rooms are described in the doc comment of `src/level/biome-2/b-sea.ts`.

Lanterns, bottom first: `2b-sea:0` at 152 (fixed), `:1` at 194 (fixed), `:2` at 205 (socket, before the short hard room), `:3` at 230 (socket, before the long crumbler stretch), `:4` at 254 (fixed), `:5` at 270 (socket). No lantern rests in a band handover. Sparks wait at 175 (on the main line) and 227 (on a hidden ledge off Lumen's ladder). Decoys: the Ember behind the first Feather, which replaces it, and the Lumen beside the first Wisp, which lights nothing that helps.

## Sub-features

- `b-sea-clear` plays `biome-2-b-sea-clear` in real time and holds its end to the golden beside it, `scripts/replays/biome-2-b-sea-clear.golden.json`, with no death. It drinks the six keys, takes the first spark, and lights the socket at 205 with it.
- `b-sea-secrets` plays `biome-2-b-sea-secrets` the same way. It also fetches the second spark and lights the socket at 230 with it, and takes both seeds.
- `b-sea-look` steps the clear replay on a held clock and screenshots each lantern and socket as Umbo stands by it, and each thorn bed and pod as Umbo first comes within 4 tiles of it. `late` lists any whose part within 4 tiles of Umbo was off screen then.

## Driving it with drive.mjs

Start a server with `.claude/skills/verify/dev.sh start <port>`, then:

- `node scripts/drive.mjs b-sea-clear --port <port> --device desktop --out <dir>`
- `node scripts/drive.mjs b-sea-secrets --port <port> --device pixel-7 --out <dir>`
- `node scripts/drive.mjs b-sea-look --port <port> --device iphone-13 --out <dir>`
- `node scripts/drive.mjs fuzz --port <port> --device desktop --out <dir> --query 'world=biome-2&start=2b-sea:4'`, where `framesInsideSolid` is 0.

Each prints `pass: true`. Open the `b-sea-look` screenshots: each shows the pod, the gap and the thorns before Umbo has to act. Stop the server with `dev.sh stop <port>`.

## Tests

- `src/game/biome-2/b-sea.test.ts` holds the lanterns, sparks, pods and seeds, and what each replay drinks, takes and lights.
- `scripts/lib/biome-2/b-sea-gates.slow.test.mjs`, `b-sea-wisp-gates.slow.test.mjs` and `b-sea-upper-gates.slow.test.mjs` search from the ledges the clear replay stands on, with no pickup, and find no way past each room's gate. The Wisp gate from 254 to Q at 270 is the carried pod: Wisp is drunk at the lantern and spent three ledges up.
- Rewrite the replays with `npm run level:route -- scripts/routes/biome-2-b-sea-clear.json --out scripts/replays/biome-2-b-sea-clear.json --fair` (and the same for `-secrets`), then `npm run replays:update -- biome-2`.
