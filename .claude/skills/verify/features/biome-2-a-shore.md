# Biome 2, section a: the shore

The bottom of Biome 2, tiles 0 to 150 of `?world=biome-2`, at dusk. Umbo spawns on the floor beside the entry lantern `2a-shore:0` with the dash. A calm arrival climbs to the first room. Each room's pod is its key, and the section teaches wind, then tests it, then twists it:

- **Wisp and the tailwind, 17 to 26.** Wisp waits on the left ledge. A gap that a plain jump falls short of in still air is crossed in a tailwind, and only Wisp's air jump rises the seven tiles from the far ledge to the ledge over the gap.
- **The socket and the headwind, 26 to 37.** A spark sits on the main line, and a socket (`2a-shore:1`, 33) stands right before a gap over thorns that a headwind shortens so only the dash crosses it.
- **Lumen and both winds, 37 to 52.** Lumen lights three hidden ledges: a tailwind and the dash reach the first, a short hop against the wind the second, and the wind turned the other way the third. Two seeds sit on hidden ledges off the line.
- **Crumblers in a crosswind, 52 to 68**, to the lantern `2a-shore:2` at 68. Each step into the wind rises three, and the middle one takes the dash.
- **Feather in wind, 68 to 86.** The float rises past thorned ledge ends, and the tailwind carries it toward the walls, thorned from 70.
- **Wisp on the crumblers, 86 to 121.** A second spark and a socket (`2a-shore:3`, 86). The only way on from the pocket above is a tunnel one tile high through the Wisp pod, so a Feather still held becomes Wisp. Then crumbler steps in a crosswind where a press after the step falls spends Wisp, then Wisp's air jump to the fixed lantern `2a-shore:4` at 121.
- **The exam, 121 to 149.** No pod. Two dashes against the wind by way of a crumbler, a ride back over a thorn bed and a low hop under a thorn ceiling, a wall climb in a wind that blows off the wall, so a dash back has to follow the first wall jump, and two crumblers with the wind before the top ledge at 149.

## Sub-features

- `a-shore-clear` plays `biome-2-a-shore-clear.json`, which drinks Wisp, Lumen, Feather and Wisp, takes both sparks and lights both sockets, and compares where Umbo stands at its end with the sim's last step.
- `a-shore-secrets` plays `biome-2-a-shore-secrets.json`, which also takes both seeds on the one Lumen drink.
- `a-shore-moments` plays the clear replay and screenshots each lantern, socket and room as the feet first reach its height.

## How to get to it (user POV)

- Open `?world=biome-2` on the dev server. `start=2a-shore:2` begins at the lantern at 68.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=biome-2` itself.

- **Clear.** `node scripts/drive.mjs a-shore-clear --port <port> --device desktop`. `drift` is empty, and `tally` reads 0 deaths, 0 seeds, 4 potions, 2 sparks and 2 kindled sockets.
- **Secrets.** `node scripts/drive.mjs a-shore-secrets --port <port> --device pixel-7`. The same, with 2 seeds.
- **Moments.** `node scripts/drive.mjs a-shore-moments --port <port> --device iphone-13`. `missed` is empty and `hiddenThorns` is 0. Read each `a-shore-<moment>-<device>.png`: the pod, the gap and the hazard show before Umbo must act, and wind streaks show which way each lane blows.
- **Fuzz.** `node scripts/drive.mjs a-shore-fuzz --port <port> --device desktop`. It presses random keys for 20 s each from the spawn, the lantern at 68 and the socket at 86. `framesInsideSolid` is 0 and the console has no errors.

## Replay

Both replays start at the spawn of a new climb with the dash and end standing on the top ledge at 149. Their goldens sit beside them. `src/game/biome-2/replays.test.ts` plays both, and `scripts/lib/biome-2/a-shore-gates*.slow.test.mjs` show each pod is needed.
