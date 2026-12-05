# Biome 2, section e: the amber climb

The top of Biome 2, tiles 720 to 900 of `?world=biome-2`, in the amber band, and the biome's finale. Umbo arrives at the entry lantern `2e-ember:0` at 722 with the dash and the glide. Every room's pod is its key, and the section ends at the gate to Biome 3 on the last ledge at 899:

- **The swap hole, 722 to 728.** The entry lantern sits under a slab. The only way up is a hole one tile wide over the left shelf, with the Wisp pod in it, so any pod carried out of 2d-gills becomes Wisp.
- **Wisp in a headwind, 728 to 734.** The ledge on the right is six up with a thorned end. Only the air jump reaches it. The spark waits on it.
- **The first socket, 734.** `2e-ember:1` stands in a pocket past the spark, behind a post three tall and under the nub at 740. Only a jump over the post lights it; a landing on the spark ledge stops at the post, and a fall from the room above lands on the nub.
- **Feather into the headwind, 746 to 748.** The landing is two up and ten across a headwind. Only Feather held into a glide, with the dash, crosses it.
- **Lumen's ladder, 748 to 766.** The Lumen pod on the landing lights hidden rungs in a crosswind. A Feather over the second rung's end is a decoy: a jump takes it, and it replaces the light. A hidden block beside the last rung stops a landing short of the thorns. A seed waits on a hidden nook right of the fourth rung.
- **The lid, 766 to 773.** The ladder comes out on a step under the Wisp ledge. Wisp waits under a solid lid, where the air jump is wasted: hop the wall past the ledge and drop to the floor, where the sky is open. The wall keeps a fall onto the floor out of the ladder's hole. A seed waits on the lid's top.
- **Crumblers in two winds, 773 to 794**, to the lantern `2e-ember:2` at 794.
- **The bar, 794 to 806.** A bar two tiles thick hangs past the Wisp ledge: dash under it, then air jump to the ledge past it.
- **The second socket, 830.** `2e-ember:3` on a nub off the way.
- **The finale, 840 to 858.** Feather lifts eight to the launch ledge, a glide with the dash crosses a headwind, and what is left of the same drink rises eight to the exit. A Lumen pod on the launch ledge replaces the Feather and lights a lid over the ledge.
- **The calm climb, 858 to 899**, from the lantern `2e-ember:4` on the exit at 858, to the gate. Rock left of the exit at 858, a lip over the finale's right thorns at 856, and ledges at 874 and 880 that meet the walls keep a miss on the way from falling into the finale or far enough to die. A nub at 819 does the same for a fall off the finale's floor.

## Sub-features

- `e-ember-clear` plays `biome-2-e-ember-clear.json`, which drinks the six keys, takes the spark, carries it past the socket at 734 and lights the one at 830, and compares where Umbo stands at its end with the sim's last step.
- `e-ember-secrets` plays `biome-2-e-ember-secrets.json`, which lights the socket at 734 instead and takes both seeds.
- `e-ember-moments` plays the clear replay and screenshots each lantern, socket and room as the feet first reach its height.
- `e-ember-fuzz` presses random keys from the three fixed lanterns.

## How to get to it (user POV)

- Open `?world=biome-2&start=2e-ember:0` on the dev server. `start=2e-ember:2` begins at 794 and `start=2e-ember:4` at 858.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=biome-2` itself.

- **Clear.** `node scripts/drive.mjs e-ember-clear --port <port> --device desktop`. `drift` is empty, and `tally` reads 0 deaths, 0 seeds, 6 potions, 1 spark and 1 kindled socket.
- **Secrets.** `node scripts/drive.mjs e-ember-secrets --port <port> --device pixel-7`. The same, with 2 seeds.
- **Moments.** `node scripts/drive.mjs e-ember-moments --port <port> --device iphone-13`. `missed` is empty and `hiddenThorns` is 0. Read each `e-ember-<moment>-<device>.png`: the pod, the gap and the hazard show before Umbo must act, and wind streaks show which way each lane blows.
- **Fuzz.** `node scripts/drive.mjs e-ember-fuzz --port <port> --device desktop`. It presses random keys for 20 s each from the lanterns at 722, 794 and 858. `framesInsideSolid` is 0 and the console has no errors.

## Replay

Both replays start at the entry lantern with the dash and the glide, and end standing on the gate's ledge at 899 with the biome finished. Their goldens sit beside them. `src/game/biome-2/e-ember.test.ts` plays both, and `scripts/lib/biome-2/e-ember-gates*.slow.test.mjs` show each pod is needed, carried pods included.
