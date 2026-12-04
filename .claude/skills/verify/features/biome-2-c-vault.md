# Biome 2, 2c-vault, the Gill Vault

`2c-vault` runs from height 340 to 520 of `biome-2`. Open it at `?world=biome-2&start=2c-vault:0`. Umbo arrives with the dash and finds the glide shrine in the hall above the dark vault. Each room's pod is its key, and two more pods are decoys.

| Height | Room | Key | Decoy |
| --- | --- | --- | --- |
| 342 to 370 | The dark vault: hidden rungs to a lid that Lumen keeps shut. Wait on the top rung, which is rock, for the light to die, then jump through. | Lumen | |
| 371 to 396 | The shrine hall: the glide shrine, a chimney to a one-tile perch, and a glide over a safe floor to a far ledge. | Glide | |
| 397 to 420 | The long glide: a socket behind a step at the room's dead end, then from a perch over a thorn bed to a ledge on the far wall. Letting go early drops Umbo on a lower pillar, which only leads back. | Glide | |
| 421 to 431 | A plain climb to the second fixed lantern. | | |
| 432 to 448 | The lantern corridor, then a rising crossing: glide, Wisp's air jump, glide. | Wisp | Ember |
| 449 to 469 | A socket, then the last crossing under a thorn ceiling: glide down first, then the air jump, or the ceiling kills. The ceiling steps two tiles up over the middle, so the air jump's window from the perch runs from about 0.39 s to 0.78 s after the jump (steps 47 to 93, 47 steps). It is earlier than the 0.77 s to 1.14 s it was before the lip, because a landing over the lip and its thorns needs more height, and the higher ceiling gives that time back at the early end. The landing is a three-tile pocket at the foot of the far wall, behind a one-tile lip with two thorns stacked on its outer face, and three short jumps up a shaft lead out. A jump or walk off the shaft's first block that falls short, left held, ends in the pocket, gliding or not. | Wisp | Lumen |
| 470 to 519 | Still air: a calm zigzag to the top ledge. | | |

Fixed lanterns stand at 342 and 432, 90 tiles apart, and the next section's entry lantern is 90 tiles higher, at 522. Sockets stand at 397, before the long glide, and at 449, before the last crossing. The one spark, on the dark vault's side rung, lights the socket at 397 only if Umbo turns back to the room's dead end for it. Otherwise he carries it to 449, where the way on passes the socket. The seeds are on a hidden rung near the vault's lid and on the pillar under the long glide. The section has no Feather, because its float crosses either Wisp crossing without the Wisp.

## Sub-features

- `c-vault-clear` plays `biome-2-c-vault-clear` from the entry lantern. It drinks Lumen and two Wisps, unlocks the glide, never dies, and ends where the sim ends, to the bit.
- `c-vault-secrets` plays `biome-2-c-vault-secrets`. It also takes the spark, turns back to kindle the socket at 397, and takes both seeds.
- `c-vault-fuzz` mashes seeded input for 30 s from each of the two fixed lanterns, 60 s in all, and fails if a living body is ever inside a solid.
- `c-vault-moments` screenshots each lantern and room as the clear replay reaches it, and fails if thorns within six tiles above the feet are off screen.

## Driving it with drive.mjs

- Run `node scripts/drive.mjs c-vault-clear --port <port> --device desktop --out <dir>`. `pass` is true and `drift` is empty.
- Run `node scripts/drive.mjs c-vault-secrets --port <port> --device pixel-7 --out <dir>`. `pass` is true, and `tally` shows 2 seeds and 1 spark.
- Run `node scripts/drive.mjs c-vault-moments --port <port> --device iphone-13 --out <dir>`. Open every `c-vault-<moment>-iphone-13.png`: each shows the pod, the gap, and the hazard before Umbo must act.
- Run `node scripts/drive.mjs c-vault-fuzz --port <port> --device desktop --out <dir>`. `pass` is true and every run's `firstInside` is null.

## Tests

- `src/game/biome-2/c-vault.test.ts` holds the lanterns, the shrine, the pods, and what each replay drinks and takes. It also plays the clear replay carrying a spark, which passes the socket at 397 and lights the one at 449. It drops Umbo off the block at 460 with short, late, or gliding jumps and walks to the left, and each must still stand at 457 or higher 60 steps after it lands, with the stick and any glide still held.
- `scripts/lib/biome-2/c-vault-gates.slow.test.mjs` searches each gate with no pickups: the dark vault, the glide's far ledge, and both Wisp crossings, bare and with their decoy drunk.
