# Lanterns

A lantern is a pod-lamp: a stalk left of its base that arches over to the right, with three pods hanging from the arch. In a normal run the player's body touching any of the drawn lantern lights it: `LANTERN_REACH` in `src/sim/lanterns.ts`, which `src/render/lanterns.test.ts` holds to the drawing. The highest lit lantern is the checkpoint, so going back down for a seed never costs progress, and a death fades back in with Umbo standing on that lantern. In a gamer run lanterns never light and every one looks like an unlit normal lantern.

## Sub-features

- `lantern-lit` walks into the lower lantern of `?world=proving-lanterns` and compares the bloom with the same view unlit.
- `lantern-respawn` lights the lower lantern, walks off its ledge past the fall limit, and checks the respawn.
- `lantern-highest` starts lit at the upper lantern, touches the lower one, dies, and checks the respawn is at the upper one.
- `lantern-gamer` starts a gamer climb from the menu and walks into the lantern.
- `lantern-pods` makes a running jump that drops Umbo through the hanging pods, clear of the tiles at the base, and lands right of the stalk. It reads `LANTERN_REACH` and the base tiles from the source, through `scripts/lib/reach.mjs`.

## How to get to it (user POV)

- Open `?world=proving-lanterns`. Umbo stands on a ledge beside an unlit lantern. Walk right into it and it blooms mint, and the rock beside it takes a little of the light.
- Walk right off the ledge. The fall is 38 tiles, so it kills, and Umbo fades back in on the lantern.
- `?start=<lantern id>` begins the run at that lantern, lit, with the dash if a dash shrine lies below it. Ids read `<chunk id>:<n>`, bottom to top, so `?world=proving-lanterns&start=proving-lanterns:1` begins on the upper ledge. Only the dev server reads it. An id no lantern has starts a normal climb.

## What to read

- `getState().run.lit` counts lit lanterns, and `run.checkpoint` is a lantern id or null. Gamer reads 0 and null always.
- `getState().world.entities.lanterns` lists `{ id, index, base }`, `base` being the bottom centre of the tile and where Umbo stands after a respawn.
- `getState().events` carries `lanternLit` and `respawned`.
- `getState().drawCalls` includes one draw call for all lanterns.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The scenarios open `?world=proving-lanterns` themselves.

- **Lit.** Run `node scripts/drive.mjs lantern-lit --port <port> --device <device>`. `lit` is `[0, 1]`, `checkpoint` is `proving-lanterns:0`, and `brightness.ratio` is at least 1.25: the lit crop is brighter than the unlit one. Read `lantern-unlit-<device>.png` and `lantern-lit-<device>.png`. The lit one shows mint pods, a cone of light onto the ledge, and a soft halo round the pods. The unlit one is a dark silhouette with a gleam of haze on the pods.
- **Respawn.** Run `node scripts/drive.mjs lantern-respawn --port <port> --device <device>`. `deaths` and `respawns` are 1, and `at` equals `lantern`.
- **Highest.** Run `node scripts/drive.mjs lantern-highest --port <port> --device <device>`. `touched.lit` is 2 with the checkpoint still the upper lantern, and `at` equals `upper`.
- **Gamer.** Run `node scripts/drive.mjs lantern-gamer --port <port> --device <device>`. `lit` is 0, `checkpoint` is null, and the crop's brightness did not rise.
- **Pods.** Run `node scripts/drive.mjs lantern-pods --port <port> --device <device>`. `touched.pods` is true and `touched.baseTiles` false, `landed.dx` is over 1, `lit` is 1, and `checkpoint` is `proving-lanterns:0`. Read `lantern-pods-through-<device>.png`, where Umbo falls through the pods, and `lantern-pods-landed-<device>.png`, where the pods glow mint over Umbo.

## Replay

`scripts/replays/proving-lanterns.json` lights the lower lantern, dies off the ledge, and respawns. Load it on `?world=proving-lanterns` with `loadReplay`. Its golden is in `scripts/replays/goldens.json`.
