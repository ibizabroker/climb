# Upper roots (Biome 1, section d)

Section d spans biome heights 400 to 560 and is the twist of Biome 1: the dash with crumbling ledges and thorns. The main route needs no potion. Three secret routes each hold a seed: Ember opens a crumbling door in a thorn crevice, Wisp lifts Umbo into a cave through a slit in its floor, and Lumen shows four hidden ledges up to a sealed vault entered through a slit in its floor.

## Sub-features

- `d-roots-clear` plays `biome-1-d-roots-clear.json` from the entry lantern and compares its end with the golden.
- `d-roots-secrets` plays `biome-1-d-roots-secrets.json`, which takes all three potions and seeds, and compares its end with the golden.
- `d-roots-look` plays the clear replay, checks that every thorn bed and crumbler it meets was in view 60 steps before Umbo came within 2 tiles of it, and screenshots each of those moments and each lantern.
- `tower-fuzz` with `--query` mashes input in the section for 60 seconds.

## How to get to it (user POV)

- Open `?world=biome-1&start=d-roots:0`. Umbo stands on the entry lantern with the dash. `d-roots:1` is the lantern at 478.
- The Ember pod sits on the block top at 447, left of the crevice, so the walk to it never crosses the crevice's mouth. The Wisp pod sits on the ledge at 490 under the cave. The Lumen pod sits on the ledge at 520.

## What to read

- `getState().run.seeds` counts taken seeds and `run.lit` counts lit lanterns. `run.potion` is the active potion.
- `getState().world.entities.seeds` lists `d-roots:0` (Ember), `d-roots:1` (Wisp), and `d-roots:2` (Lumen).

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The `d-roots-*` scenarios open `?world=biome-1&start=d-roots:0` themselves.

- **Clear.** Run `node scripts/drive.mjs d-roots-clear --port <port> --device desktop`. `drift` is `[]`, `deaths` is 0, `mode` is `grounded`, and `final.y` is 559.
- **Secrets.** Run `node scripts/drive.mjs d-roots-secrets --port <port> --device pixel-7`. `drift` is `[]`, `deaths` is 0, and `seeds` is 3.
- **Look.** Run `node scripts/drive.mjs d-roots-look --port <port> --device iphone-13`. `unseen` is `[]`. Read every `d-roots-look-*.png` in `shots`: each thorn bed and cracked ledge shows above Umbo before he reaches it.
- **Fuzz.** Run `node scripts/drive.mjs tower-fuzz --port <port> --device desktop --query "world=biome-1&start=d-roots:0"`. `framesInsideSolid` is 0 and the console has no errors.

## Replays

Both replays start at `d-roots:0` with `powers.dash` true. `src/game/biome-1-d-roots.test.ts` plays them and asserts a grounded finish at 559, no deaths, no potion on the clear route, and each seed taken after its potion. `src/game/biome-1-d-roots-gates.test.ts` searches the moves near each seed and asserts that only its own potion reaches it; Wisp at the Ember door is a known leak.
