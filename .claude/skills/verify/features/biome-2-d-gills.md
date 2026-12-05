# Biome 2, 2d-gills, the gills

`2d-gills` runs from height 520 to 720 of `biome-2`, in the honey band above the Gill Vault. Open it at `?world=biome-2&start=2d-gills:0`. Umbo arrives with the dash and the glide. Each room's pod is its key, and two rooms need a pod carried from one obstacle to the next.

| Height | Room | Key | Decoy |
| --- | --- | --- | --- |
| 522 to 547 | The Wisp fetch: a far ledge at 540, the Wisp in an alcove at 540 under a slab, and a floor at 538 under the gap between them. Jump back to 540 without a second press, since a press in the air spends the Wisp, then the air jump reaches the slab top at 547. A lid over the right of the shaft stops a wall climb. | Wisp | |
| 550 to 567 | Two Feather rises, 553 to the ledge at 560 and, the Feather still lasting, up through the hole in the lid to 567. | Feather | |
| 567 to 585 | A calm climb over the lid, from a pillar on it, to the second fixed lantern. | | |
| 588 to 607 | Lumen lights rungs up to 600, where the Wisp waits. Taken standing on the rung, the Wisp ends the light, the rung underfoot holds, and the air jump reaches the lid at 607 through its hole. | Lumen, then Wisp | Ember, on a nub |
| 607 to 637 | A calm climb from a pillar on the lid to the third fixed lantern. | | |
| 639 to 674 | Lumen lights rungs up to 651, where the Feather waits under a lid that Lumen lights shut. Taken standing on the rung, the Feather ends the light, the lid opens, and the Feather rises to 659, across to 667, and, still lasting, up through the hole in the top lid to 674. | Lumen, then Feather | Wisp, on a nub |
| 674 to 719 | A calm zigzag from a pillar on the lid to the top ledge. | | |

Every pod room ends under a solid lid with one hole, so calm-climb misses land on the lid. Thorn columns stop below a lid, a ledge or a two-row lip, so no landing touches them, and no thorns line the left wall beside the rises to 567, 607 and 674. Wider ledges at 573, 613, 634, 683 and 710, caps over the holes at 611 and 678, and a ledge at 698 that runs to the right wall close the long shafts, so no calm-climb miss falls far enough to die and none above a ledge drops into a hole. The cap at 678 reaches two tiles left of the top hole, so a miss off the ledge at 680 lands on the step at 677, not under the top lid, and a one-tile perch on the left wall at 588 catches a Wisp miss that slides down that wall. Fixed lanterns stand at 522, 588 and 639, and the next section's entry lantern at 722. Sockets stand off the way on, each in a pocket a fall cannot drop into: 547 (behind a wall at the slab's far end, under the Feather's floor), 607 (on the lid's right part beside the hole, under a roof with a two-row door) and 674 (at the end of a one-row tunnel under a block right of the top hole: jump across the hole and keep holding right). The first spark is in the Wisp alcove on the main line. The second is on a side rung at 597 that only Lumen lights. The seeds are in the corner under the first lid, over the ledge at 560, and on a side rung at 645.

## Sub-features

- `d-gills-clear` plays `biome-2-d-gills-clear` from the entry lantern. It drinks the six keys, takes the first spark and carries it past every socket, never dies, and ends where the sim ends, to the bit.
- `d-gills-secrets` plays `biome-2-d-gills-secrets`. It kindles the socket at 547 with the first spark, takes the second from the side rung, carries it past 607 and kindles 674, and takes both seeds.
- `d-gills-fuzz` mashes seeded input for 20 s from each of the three fixed lanterns, 60 s in all, and fails if a living body is ever inside a solid.
- `d-gills-moments` screenshots each lantern and room as the clear replay reaches it, and fails if thorns within six tiles above the feet are off screen.

## Driving it with drive.mjs

- Run `node scripts/drive.mjs d-gills-clear --port <port> --device desktop --out <dir>`. `pass` is true and `drift` is empty.
- Run `node scripts/drive.mjs d-gills-secrets --port <port> --device pixel-7 --out <dir>`. `pass` is true, and `tally` shows 2 seeds, 2 sparks and 2 lanterns kindled.
- Run `node scripts/drive.mjs d-gills-moments --port <port> --device iphone-13 --out <dir>`. Open every `d-gills-<moment>-iphone-13.png`: each shows the pod, the gap, and the hazard before Umbo must act.
- Run `node scripts/drive.mjs d-gills-fuzz --port <port> --device desktop --out <dir>`. `pass` is true and every run's `firstInside` is null.

## Tests

- `src/game/biome-2/d-gills.test.ts` holds the lanterns, the pods, the sparks and seeds, and what each replay drinks, takes and kindles. The clear replay carries its spark past all three sockets, and the secrets replay skips the middle one. From the clear replay's rests around each socket, jumps, dashes, walk-offs with and without the glide, and jumps that turn back in the air leave it dark, and a run-up jump over the hole lights the middle one.
- `scripts/lib/biome-2/d-gills-gates-*.slow.test.mjs` search each gate with no pickups, one search per file so vitest runs them side by side: `wisp` (the slab from the entry lantern), `wisp-spent` (the slab from the alcove with the Wisp spent), `feather` (550 to the lid at 567), `feather-ledge` (560 to the lid), `rungs` (588 bare), `rungs-ember` (588 with the Ember), `rungs-carried` (a carried Feather from 585), `rungs-lumen` (Lumen alone at the top rung), `lid` (639 bare), `lid-wisp` (639 with the Wisp decoy), `lid-lumen` (Lumen at the top rung), `rises` (639 to 667) and `rises-lid` (667 to 674).
