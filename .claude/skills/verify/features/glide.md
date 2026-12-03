# Glide

The glide is a power. Touching the glide shrine unlocks it. After that, holding jump while Umbo is airborne and not rising scales the fall speed by `GLIDE_FALL` (0.3, so 6 tiles per second, and 3 under Feather) in `src/sim/glide.ts`. Umbo's cap opens wide and flat and he hangs under it. Letting go ends the glide on that step. The glide adds no height: a jump rises exactly as high with it as without. A wall slide and a dash are not glides. A run without the power is stepped exactly as before, and `glideTuning` returns the tuning object it was given on every step that does not glide.

## Sub-features

- `glide-locked` holds jump through a fall before the shrine.
- `glide-pose` takes the shrine, glides, lets go, and saves Umbo in both.
- `glide-replays` plays the three committed replays against their goldens: `proving-glide` (glide alone), `proving-glide-feather` (glide under Feather), `proving-glide-wisp` (glide, Wisp's jump, glide).
- `glide-touch` holds the phone's Jump button from the ledge across the pit.

## How to get to it (user POV)

- Open `?world=proving-glide`. Walk left into the shrine, walk back, jump right, and keep jump held. `?world=proving-glide&start=proving-glide:0` starts at the Feather tunnel and `proving-glide:1` at the Wisp tunnel, both with the glide.

## What to read

- `getState().run.powers.glide` is true after the shrine.
- `getState().player.vel.y` is `-tuning.maxFallSpeed * 0.3` in a settled glide.
- `getState().pose.cap.sx` is about 1.36 and `pose.cap.sy` about 0.84 in the glide pose, and both are 1 otherwise.
- `getState().events` holds `powerUnlocked { power: 'glide' }` on the unlock.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=proving-glide` itself.

- **Locked.** Run `node scripts/drive.mjs glide-locked --port <port> --device <device>`. `powers.glide` is false, `vy` is below `-glideSpeed`, and `capSx` is 1.
- **Pose.** Run `node scripts/drive.mjs glide-pose --port <port> --device <device>`. Every entry of `checks` is true. Look at `glide-pose-<device>.png`, where the cap is open and flat over a hanging body, and `glide-fall-<device>.png`, where it has shut. Umbo is matte in both and only the cap spots glow.
- **Replays.** Run `node scripts/drive.mjs glide-replays --port <port> --device <desktop|pixel-7>`. Every `drift` is `[]` and every `capWidest` is above 1.25.
- **Touch.** Run `node scripts/drive.mjs glide-touch --port <port> --device <iphone-13|pixel-7>`. Every entry of `checks` is true: the fall held the glide speed while the thumb was down, the cap opened, and Umbo landed past the pit.

## The tools

- `npm run level:fairness -- proving-glide --all` prints the glide's rows. Once a run holds the glide, a jump's `hold` is its full length and its release is held to the ±50 ms bar. A press in the air that fires no jump prints as `glide`.
- `npm run level:route -- scripts/routes/proving-glide.json --fair --out scripts/replays/proving-glide.json` writes the committed replay byte for byte, and the same holds for `proving-glide-feather` and `proving-glide-wisp`. The routes hold ledge hops only, so the search finds each glide itself.
