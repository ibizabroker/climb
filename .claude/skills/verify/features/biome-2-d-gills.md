# Biome 2, 2d-gills, the gills

`2d-gills` runs from height 520 to 720 of `biome-2`, in the honey band above the Gill Vault. Open it at `?world=biome-2&start=2d-gills:0`. Umbo arrives with the dash and the glide. Each room's pod is its key, and two rooms need a pod carried from one obstacle to the next.

| Height | Room | Key | Decoy |
| --- | --- | --- | --- |
| 522 to 548 | The Wisp fetch: a far ledge at 541 over a thorn bed, the Wisp in an alcove at 543 under a slab. Glide back to 541 holding jump, since a press in the air spends the Wisp, then the air jump reaches the slab top at 548. | Wisp | |
| 551 to 567 | Two Feather rises between thorned walls, 554 to 561 and, the Feather still lasting, 561 to 567. | Feather | |
| 570 to 585 | A calm climb to the second fixed lantern. | | |
| 588 to 607 | Lumen lights rungs up to 600, where the Wisp waits. Taken standing on the rung, the Wisp ends the light, the rung underfoot holds, and the air jump reaches 607. | Lumen, then Wisp | Ember |
| 609 to 636 | A calm climb past the middle socket to the third fixed lantern. | | |
| 639 to 667 | Lumen lights rungs up to 651, where the Feather waits under a lid that Lumen lights shut. Taken standing on the rung, the Feather ends the light, the lid opens, and the Feather rises to 659, to 667, and, still lasting, out of the thorned walls to 674. | Lumen, then Feather | Wisp |
| 674 to 719 | A calm zigzag to the top ledge. | | |

Fixed lanterns stand at 522, 588 and 639, and the next section's entry lantern at 722. Sockets stand a step off the way on at 548 (the slab's far end), 612 (a nub on the left) and 667 (the last ledge's far end). The first spark is in the Wisp alcove on the main line. The second is on a side rung at 597 that only Lumen lights. The seeds are over the ledge at 561, for a Feather jump straight up, and on a side rung at 645.

## Sub-features

- `d-gills-clear` plays `biome-2-d-gills-clear` from the entry lantern. It drinks the six keys, takes the first spark and carries it past every socket, never dies, and ends where the sim ends, to the bit.
- `d-gills-secrets` plays `biome-2-d-gills-secrets`. It kindles the socket at 548 with the first spark, takes the second from the side rung, carries it past 612 and kindles 667, and takes both seeds.
- `d-gills-fuzz` mashes seeded input for 20 s from each of the three fixed lanterns, 60 s in all, and fails if a living body is ever inside a solid.
- `d-gills-moments` screenshots each lantern and room as the clear replay reaches it, and fails if thorns within six tiles above the feet are off screen.

## Driving it with drive.mjs

- Run `node scripts/drive.mjs d-gills-clear --port <port> --device desktop --out <dir>`. `pass` is true and `drift` is empty.
- Run `node scripts/drive.mjs d-gills-secrets --port <port> --device pixel-7 --out <dir>`. `pass` is true, and `tally` shows 2 seeds, 2 sparks and 2 lanterns kindled.
- Run `node scripts/drive.mjs d-gills-moments --port <port> --device iphone-13 --out <dir>`. Open every `d-gills-<moment>-iphone-13.png`: each shows the pod, the gap, and the hazard before Umbo must act.
- Run `node scripts/drive.mjs d-gills-fuzz --port <port> --device desktop --out <dir>`. `pass` is true and every run's `firstInside` is null.

## Tests

- `src/game/biome-2/d-gills.test.ts` holds the lanterns, the pods, the sparks and seeds, and what each replay drinks, takes and kindles. The clear replay carries its spark past all three sockets, and the secrets replay skips the middle one.
- `scripts/lib/biome-2/d-gills-gates.slow.test.mjs` searches the Wisp fetch and the Feather rises with no pickups.
- `scripts/lib/biome-2/d-gills-gates-rungs.slow.test.mjs` searches both rung rooms: bare, with a carried Feather, with each decoy drunk, and from each top rung with Lumen still lit.
