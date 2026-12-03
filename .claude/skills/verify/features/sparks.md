# Sparks

A spark (`k`) is a save that Umbo carries. A dormant lantern, or socket (`l`), lights only when Umbo carries a spark, and lighting it spends the spark. A run carries at most `SPARK_SLOTS = 1`. `stepLanterns` in `src/sim/lanterns.ts` is the only system that spends a spark, and `stepSparks` in `src/sim/sparks.ts` only picks sparks up. Sparks run after hazards, so a body that a hazard kills on that step takes no spark. Lanterns run before sparks, so a spark taken on the step that Umbo touches a socket lights the socket on the next step. When one spark touches two sockets on one step, only the first socket in index order lights. A socket below a higher lit lantern spends the spark and leaves the checkpoint where it was. A death keeps the carried spark and the list of sparks taken. A gamer run draws sparks and sockets, but it takes no spark and lights no socket.

## Sub-features

- `sparks-take-light` plays `scripts/replays/proving-sparks.json` live. Umbo takes a spark and lands on both sockets at once. The spark lights only the left socket. Umbo then takes the second spark, dies on thorns, comes back at the left socket still carrying the spark, and spends it on the right socket. The checkpoint stays on the left socket, which stands at the same height.
- `sparks-save` plays the whole replay, so both sockets are lit, then takes the third spark and reloads the page. It chooses Continue and checks the carried spark, the sparks taken, the checkpoint at the left socket, the right socket still lit, and the mint pip. It then walks into the right socket and checks that the spark is still carried and no `lanternKindled` fires.
- `sparks-gamer` plays the same route in a gamer run. Nothing is taken or lit, no spark event fires, and no pip shows.
- `sparks-wordless` checks that `#meter` shows no letter, both with the pip empty and with a spark carried.

## How to get to it (user POV)

- Open `?world=proving-sparks`. A small mint four-pointed ember floats on the floor beside Umbo. The meter at the top right shows an empty spark outline under the best height.
- Walk into the ember. The ember goes and the pip fills mint. Each dark socket now shows a mint ember that beats slowly in its big husk. Without a spark, a socket has empty husks for pods and shows no mint.
- Touch a socket while carrying a spark. The socket blooms like a lantern, the pip empties, and the socket becomes the respawn point.

## What to read

- `getState().run.sparks` is the number of sparks carried, and `run.sparksTaken` counts the sparks taken. Both read 0 in a gamer run.
- `getState().run.lit` and `run.checkpoint` work as for lanterns. Socket ids number with the fixed lanterns, bottom row first.
- `getState().events` carries `sparkTaken` and `lanternKindled`. A kindled socket also fires `lanternLit` on the same step, just before it.
- The save under `climb.save.v1` holds `sparks`, `sparkTaken` and `sparkTakenAt` only in a world that has sparks, and `kindled` and `kindledAt`, the sockets lit and where each stands, only in a world that has sockets. Continue starts each kindled socket lit, and drops one that moved or stands above the checkpoint. Each kindled socket and each spark carried is a spark taken, and the checkpoint counts once when it is a socket. Kindled sockets are kept first, up to the sparks taken, and the carried count is clamped to the slots and to what is left. A value that is not a whole number reads as 0. In every case Continue is still offered. A replay start names its kindled sockets by id in `start.kindled`, written only when there are some.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The scenarios open the title of `?world=proving-sparks` themselves.

- **Take and light.** Run `node scripts/drive.mjs sparks-take-light --port <port> --device <device>`. Every entry in `checks` is true, and `events` lists `sparkTaken`, `lanternKindled`, `sparkTaken`, `died`, `respawned`, `lanternKindled`. Read `sparks-two-sockets-<device>.png`, where the left socket is lit and the right socket shows dark husks. Read `sparks-respawn-<device>.png`, where Umbo stands at the left socket with the pip mint. Read `sparks-second-socket-<device>.png`, where both sockets are lit.
- **Save.** Run `node scripts/drive.mjs sparks-save --port <port> --device <device>`. `written.sparks` is 1, `written.kindled` names both sockets, and every entry in `checks` is true. Read `sparks-continue-<device>.png`, where both sockets are lit and the pip is mint.
- **Gamer.** Run `node scripts/drive.mjs sparks-gamer --port <port> --device <device>`. `nothingTaken`, `noEvents` and `noPip` are all true.
- **Wordless.** Run `node scripts/drive.mjs sparks-wordless --port <port> --device <device>`. `emptyWordless` and `carryingWordless` are both true.

## Replay

`scripts/replays/proving-sparks.json` has its golden in `scripts/replays/goldens.json`. `src/game/proving-sparks.test.ts` checks that the body touches both sockets on the step the left socket lights, that the spark was carried on the step before, and that only the left socket lights.
