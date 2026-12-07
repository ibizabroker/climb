# Biome 2, 2c-vault, the Gill Vault

`2c-vault` runs from height 340 to 520 of `biome-2`. Open it at `?world=biome-2&start=2c-vault:0`. Umbo arrives with the dash and finds the glide shrine in the hall above the dark vault. Above 408 there is no pod: he earns height with the dash and spends it with the glide.

| Height | Room | What kills |
| --- | --- | --- |
| 342 to 370 | The dark vault: hidden rungs to a lid that Lumen keeps shut. Wait on the top rung, which is rock, for the light to die, then jump through. | |
| 371 to 396 | The shrine hall: the glide shrine, a chimney to a one-tile perch, and a glide over a safe floor to a far ledge. | |
| 397 to 408 | The long glide: a socket behind a step at the room's dead end, then from a perch over a thorn bed to a ledge on the far wall. Letting go early drops Umbo on a lower pillar, which only leads back. | The bed. |
| 408 to 431 | The two halves: dash climb the right wall in its draught. Then jump and dash over a bed to a crumbler, step up, and cross a 12-wide gap with the dash and the glide. | The bed, and the thorns on the landing's lip. |
| 432 to 448 | The launch: dash climb the left wall, wall jump, dash right, glide to the ledge, then dash climb out. | The bed, and the thorn on the ledge's lip. |
| 449 to 470 | Under the curtain: dash climb the right wall, wall jump, glide under the hanging thorns, then dash to a crumbler. Dash climb the left wall at once. | The curtain, for a dash at the top of the jump. |
| 471 to 494 | The two launches: to a one-tile crumbler on the right, then back to a one-tile nub on the left. The dash waits for the draught at the far wall. | The thorns beside each landing, and the thorns hanging in the room for an early dash. |
| 495 to 507 | The bars: four hops, three up and across, on crumblers. | A thorn before each landing for an early dash or none, and the walls for a late one. |
| 507 to 519 | The last launch: across to a one-tile crumbler, dash climb the right wall, then wall jump and dash to the top ledge. | The walls, and the thorn posts. |

Fixed lanterns stand at 342, 408, 432, and 471, and the next section's entry lantern is at 522. Sockets stand at 397, 449, and 495. The spark on the dark vault's side rung lights the socket at 397 only if Umbo turns back to the room's dead end for it. Otherwise he carries it to 449, where the way on passes the socket. The spark beside the curtain lights the socket at 495. The seeds are on a hidden rung near the vault's lid and on the pillar under the long glide.

## Sub-features

- `c-vault-clear` plays `biome-2-c-vault-clear` from the entry lantern. It drinks Lumen, unlocks the glide, never dies, and ends where the sim ends, to the bit.
- `c-vault-secrets` plays `biome-2-c-vault-secrets`. It also takes both sparks, kindles the sockets at 397 and 495, and takes both seeds.
- `c-vault-fuzz` mashes seeded input for 30 s from each of the four fixed lanterns, 120 s in all, and fails if a living body is ever inside a solid.
- `c-vault-moments` screenshots each lantern and room as the clear replay reaches it, and fails if thorns within six tiles above the feet are off screen.

## Driving it with drive.mjs

- Run `node scripts/drive.mjs c-vault-clear --port <port> --device desktop --out <dir>`. `pass` is true and `drift` is empty.
- Run `node scripts/drive.mjs c-vault-secrets --port <port> --device pixel-7 --out <dir>`. `pass` is true, and `tally` shows 2 seeds and 2 sparks.
- Run `node scripts/drive.mjs c-vault-moments --port <port> --device iphone-13 --out <dir>`. Open every `c-vault-<moment>-iphone-13.png`: each shows the gap and the hazard before Umbo must act.
- Run `node scripts/drive.mjs c-vault-fuzz --port <port> --device desktop --out <dir>`. `pass` is true and every run's `firstInside` is null.

## Tests

- `src/game/biome-2/c-vault.test.ts` plays the clear replay carrying a spark, which passes the socket at 397 and lights the one at 449, and the secrets replay, which lights 397 and 495. It also holds the section to one pod, the dark vault's Lumen.
- `scripts/lib/biome-2/c-vault-gates.slow.test.mjs` searches the dark vault with no Lumen, the shrine hall's far ledge with no glide, and the launches at 437 and 449 with the dash or the glide gone.
