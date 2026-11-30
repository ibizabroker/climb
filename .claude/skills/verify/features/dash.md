# Dash

The dash is a power. Touching the dash shrine, a tall fungus whose cap glows mint, unlocks it: a spore flies into Umbo, a chord plays, and the shrine dims. After that, a dash press sends Umbo straight sideways at `dashSpeed` (22 tiles per second) for `dashMs` (180 ms), with no gravity, toward the held side or the facing. A dash off a wall slide leaves the wall. A wall ends a dash, and holding into the wall turns it into a wall slide. The floor, a wall slide, and a respawn refill the one charge, and `dashCooldownMs` (250 ms) runs from one dash's start to the earliest start of the next. A jump press on the floor or in coyote time turns the dash into a jump.

## Sub-features

- `dash-locked` presses X before the shrine.
- `dash-trail` takes the shrine and dashes from a standstill, and saves the unlock, the trail, and the dash pose.
- `dash-gap` dashes across the gap a jump alone cannot cross.
- `dash-wall` dashes into the right wall, then replays `proving-dash.json` against its golden.
- `dash-button` checks the phone Dash button. `dash-touch` holds Right and taps Dash with CDP touches.

## How to get to it (user POV)

- Open `?world=proving-dash`. Walk left into the shrine on the ledge, then press X or Left Shift. On a phone, the Dash button fades in left of Jump with one pulse.

## What to read

- `getState().player.mode` is `{ kind: 'dash', side, steps, sinceGround, fallFrom }` during a dash.
- `getState().run.powers.dash` is true after the shrine.
- `getState().events` holds `powerUnlocked { power: 'dash' }` on the unlock and `dashed` for each dash.
- `getState().pose.lean` is about 26 in the dash pose.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=proving-dash` itself.

- **Locked.** Run `node scripts/drive.mjs dash-locked --port <port> --device <device>`. `dashed` is false, `dashEvents` is 0, and `powers.dash` is false.
- **Trail.** Run `node scripts/drive.mjs dash-trail --port <port> --device <device>`. Every entry of `checks` is true: the unlock event fired, `distance` is within 0.1 of `expected`, the height held mid-dash, `trailLift` (the green the trail adds behind Umbo) is above 8, and `lean` is above 20. Look at `dash-trail-<device>.png`, `dash-pose-<device>.png`, and `dash-shrine-<device>.png`.
- **Gap.** Run `node scripts/drive.mjs dash-gap --port <port> --device <device>`. `mode` is `grounded` and `pos` is on the far ledge (x at least 14, y 6).
- **Wall.** Run `node scripts/drive.mjs dash-wall --port <port> --device <device>`. `slid` is true, `furthest` is at most 16.625, and `drift` is `[]`.
- **Button.** Run `node scripts/drive.mjs dash-button --port <port> --device <iphone-13|pixel-7>`. Every entry of `checks` is true. Look at `dash-button-<device>.png`.
- **Touch.** Run `node scripts/drive.mjs dash-touch --port <port> --device pixel-7`. `side` is 1 and `dashSteps` is above 0.

## Tuning

The debug panel has `dashSpeed`, `dashMs`, and `dashCooldownMs`. A replay recorded before these keys existed reads them as their defaults.
