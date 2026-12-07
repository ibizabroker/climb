# Section c, the dash shrine

Biome 1 from height 270 to 400. The climb below the shrine uses base moves only. From 311 to lantern `c-shrine:1` at 329 it crosses a thorn floor on two thorn-tipped stones under a thorn band, two crumbling planks with a thorn gap, the right wall's ledge at 321, a shelf at 324 under a thorn ceiling, and a step below the lantern's ledge. A fall left off the step lands on a catch at 323 against the left wall, a hop back to the step; the lantern's ledge reaches that wall. A two-wide chimney left of the lantern climbs into the shrine's room. The shrine grants the dash at height 338. Three 7-tile gaps follow, too wide for a jump and easy with a jump and a dash; a miss lands on the ledge at 335 below them, never on thorns. `scripts/lib/dash-gaps-c-shrine.slow.test.mjs` checks that no plain route crosses the last one. Lantern `c-shrine:2` stands at 345, at the top of the gaps. Then a dash over a thorn shelf, a 10-tile wall climbed by dashing back into it after each wall jump, and a dash kept low under a thorn ceiling. Two seeds: one in a pocket beside `c-shrine:1` that only a low dash reaches, and one just above the thorn shelf.

## Sub-features

- `c-shrine-clear` plays `scripts/replays/biome-1-c-shrine-clear.json` from lantern `c-shrine:0` and screenshots each moment: the start, the lit lantern, the unlock, and every dash.
- `c-shrine-secrets` plays `biome-1-c-shrine-secrets.json`, which also takes both seeds.

## How to get to it (user POV)

- Open `?world=biome-1&start=c-shrine:0` for the section entry, or `start=c-shrine:1` for the lantern below the shrine. Neither has the dash. `start=c-shrine:2` opens above the shrine with the dash. Touch the shrine in the alcove above `c-shrine:1` to get it.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The scenarios open `?world=biome-1&start=c-shrine:0` themselves.

- **Clear.** Run `node scripts/drive.mjs c-shrine-clear --port <port> --device <device>`. `drift` is `[]`, `end.pos.y` is 400, `dash` is true, and every entry of `moments` has `hidden` 0: each thorn bed from 4 tiles below to 8 tiles above the feet is inside the camera's view at each lantern, at the unlock, and at each dash. Read `c-shrine-moment-<device>-NN.png`; each shot lands a frame or two after its moment.
- **Secrets.** Run `node scripts/drive.mjs c-shrine-secrets --port <port> --device <device>`. As Clear, and `seeds` is 2.
- **Fuzz.** Run `node scripts/drive.mjs tower-fuzz --port <port> --device desktop --query "world=biome-1&start=c-shrine:0"`. `framesInsideSolid` is 0.

## Replays

Both replays start at `c-shrine:0` without the dash and end grounded at height 400. `src/game/biome-1-c-shrine.test.ts` checks them, and that no jump from `c-shrine:1`, or off the ledge above the pocket, reaches the pocket seed before the dash.
