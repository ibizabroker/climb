# Lanterns

A lantern is a small cap-lantern on a stalk. In a normal run the player's body overlapping its 1 by 2 tile trigger lights it. The highest lit lantern is the checkpoint, so going back down for a seed never costs progress, and a death fades back in with Umbo standing on that lantern. In a hardcore run lanterns never light and every one looks like an unlit normal lantern.

## Sub-features

- `lantern-lit` walks into the lower lantern of `?world=proving-lanterns` and compares the bloom with the same view unlit.
- `lantern-respawn` lights the lower lantern, walks off its ledge past the fall limit, and checks the respawn.
- `lantern-highest` starts lit at the upper lantern, touches the lower one, dies, and checks the respawn is at the upper one.
- `lantern-hardcore` starts a hardcore climb from the menu and walks into the lantern.

## How to get to it (user POV)

- Open `?world=proving-lanterns`. Umbo stands on a ledge beside an unlit lantern. Walk right into it and it blooms mint, and the rock beside it takes a little of the light.
- Walk right off the ledge. The fall is 38 tiles, so it kills, and Umbo fades back in on the lantern.
- `?start=<lantern id>` begins the run at that lantern, lit, with the dash if a dash shrine lies below it. Ids read `<chunk id>:<n>`, bottom to top, so `?world=proving-lanterns&start=proving-lanterns:1` begins on the upper ledge. Only the dev server reads it. An id no lantern has starts a normal climb.

## What to read

- `getState().run.lit` counts lit lanterns, and `run.checkpoint` is a lantern id or null. Hardcore reads 0 and null always.
- `getState().world.entities.lanterns` lists `{ id, index, base }`, `base` being the bottom centre of the tile and where Umbo stands after a respawn.
- `getState().events` carries `lanternLit` and `respawned`.
- `getState().drawCalls` includes one draw call for all lanterns.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The scenarios open `?world=proving-lanterns` themselves.

- **Lit.** Run `node scripts/drive.mjs lantern-lit --port <port> --device <device>`. `lit` is `[0, 1]`, `checkpoint` is `proving-lanterns:0`, and `brightness.ratio` is at least 1.25: the lit crop is brighter than the unlit one. Read `lantern-unlit-<device>.png` and `lantern-lit-<device>.png`. The lit one shows mint gills and cap spots, a soft glow round the cap, and a lighter rim on the ledge. The unlit one is a dark silhouette with a thread of haze on the dome.
- **Respawn.** Run `node scripts/drive.mjs lantern-respawn --port <port> --device <device>`. `deaths` and `respawns` are 1, and `at` equals `lantern`.
- **Highest.** Run `node scripts/drive.mjs lantern-highest --port <port> --device <device>`. `touched.lit` is 2 with the checkpoint still the upper lantern, and `at` equals `upper`.
- **Hardcore.** Run `node scripts/drive.mjs lantern-hardcore --port <port> --device <device>`. `lit` is 0, `checkpoint` is null, and the crop's brightness did not rise.

## Replay

`scripts/replays/proving-lanterns.json` lights the lower lantern, dies off the ledge, and respawns. Load it on `?world=proving-lanterns` with `loadReplay`. Its golden is in `scripts/replays/goldens.json`.
