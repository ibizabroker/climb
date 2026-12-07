# Biome 2, section e: the amber climb

The top of Biome 2, tiles 720 to 900 of `?world=biome-2`, in the amber band, and the biome's finale. Umbo arrives at the entry lantern `2e-ember:0` at 722 with the dash and the glide. Only the rooms from 736 to 772 have pods. The section ends at the gate to Biome 3 on the last ledge at 899:

- **The vane, 722 to 734.** Dash to the left shelf, dash climb the wall the wind blows off, and ride right to the spark ledge.
- **The first socket, 734.** `2e-ember:1` stands in a pocket past the spark, behind a post three tall and under the nub at 740. Only a jump over the post lights it.
- **Feather into the headwind, 746 to 748.** Only Feather held into a glide, with the dash, crosses it.
- **Lumen's ladder, 748 to 766.** The Lumen pod lights hidden rungs in a crosswind. A Feather over the second rung's end is a decoy. A seed waits on a hidden nook right of the fourth rung.
- **The lid, 766 to 773.** Wisp waits under a solid lid: hop the wall past the ledge and drop to the floor, where the sky is open.
- **Two crossings, 773 to 794**, wall to wall on the wind, to the lantern `2e-ember:2`. A seed waits on the right wall at 789.
- **With and without the dash, 794 to 825**, to the lantern `2e-ember:3`. A spark waits on the right wall at 826.
- **Refuse the wind, 825 to 849.** Dash against the wind to the wall, kick off and let go of the stick, to the lantern `2e-ember:4`.
- **The last climb, 849 to 899.** Every move again, with the socket `2e-ember:5` at 873 on the only rock.

## Sub-features

- `e-ember-clear` plays `biome-2-e-ember-clear.json`, which drinks the three keys, takes the spark at 734, carries it past the socket there and lights the one at 873, and compares where Umbo stands at its end with the sim's last step.
- `e-ember-secrets` plays `biome-2-e-ember-secrets.json`, which lights both sockets with both sparks and takes both seeds.
- `e-ember-moments` plays the clear replay and screenshots each lantern, socket and room as the feet first reach its height.
- `e-ember-fuzz` presses random keys from three of the four fixed lanterns.

## How to get to it (user POV)

- Open `?world=biome-2&start=2e-ember:0` on the dev server. `start=2e-ember:2` begins at 794 and `start=2e-ember:4` at 849.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=biome-2` itself.

- **Clear.** `node scripts/drive.mjs e-ember-clear --port <port> --device desktop`. `drift` is empty, and `tally` reads 0 deaths, 0 seeds, 3 potions, 1 spark and 1 kindled socket.
- **Secrets.** `node scripts/drive.mjs e-ember-secrets --port <port> --device pixel-7`. The same, with 2 seeds, 2 sparks and 2 kindled sockets.
- **Moments.** `node scripts/drive.mjs e-ember-moments --port <port> --device iphone-13`. `missed` is empty and `hiddenThorns` is 0. Read each `e-ember-<moment>-<device>.png`: the gap and the hazard show before Umbo must act, and wind streaks show which way each lane blows.
- **Fuzz.** `node scripts/drive.mjs e-ember-fuzz --port <port> --device desktop`. It presses random keys for 20 s each from the lanterns at 722, 794 and 849. `framesInsideSolid` is 0 and the console has no errors.

## Replay

Both replays start at the entry lantern with the dash and the glide, and end standing on the gate's ledge at 899 with the biome finished. Their goldens sit beside them. `src/game/biome-2/e-ember.test.ts` plays both, and `scripts/lib/biome-2/e-ember-gates*.slow.test.mjs` show the pods from 746 to 772 are needed, carried pods included.
