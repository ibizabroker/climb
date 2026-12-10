# Dash

The dash is a power. Touching any of the dash shrine as drawn, a tall fungus whose bell cap glows mint, unlocks it (`POWER_SHRINE_REACH` in `src/sim/dash.ts`, which `src/render/shrine.test.ts` holds to the drawing): a spore flies into Umbo, a chord plays, and the shrine dims. After that, a dash press sends Umbo straight sideways at `dashSpeed` (22 tiles per second) for `dashMs` (180 ms), with no gravity, toward the held side or the facing. A dash off a wall slide leaves the wall, and the facing turns with it. A dash toward a wall Umbo already touches does not start. A wall ends a dash, and holding into the wall turns it into a wall slide. The floor, a wall slide, and a respawn refill the one charge. So does a jump fired on the step Umbo reaches a wall or a floor, but not a floor or coyote jump out of a dash that began on the floor, and not Wisp's jump. `dashCooldownMs` (250 ms) runs from one dash's start to the earliest start of the next. A jump press on the floor or in coyote time turns the dash into a jump. A jump press anywhere else during the dash is buffered like any other: it fires when the dash reaches a floor, as a wall jump where the dash meets a wall, or on the landing after. A jump that launches on the same step as a dash press wins, and the charge stays.

## Sub-features

- `dash-locked` presses X before the shrine.
- `dash-trail` takes the shrine and dashes from a standstill, and saves the unlock, the trail, and the dash pose.
- `dash-gap` dashes across the gap a jump alone cannot cross.
- `dash-wall` dashes into the right wall, then replays `proving-dash.json` against its golden.
- `shrine-cap` hops left from the spawn and turns back in the air, so Umbo crosses the shrine's cap clear of the tiles at its base, and checks the dash is taken.
- `dash-keys` (desktop) takes the shrine with real keys, then dashes once with X and once with F and counts the logged `dashed` events.
- `dash-button` checks the phone Dash button. `dash-touch` holds Right and taps Dash with CDP touches.

## How to get to it (user POV)

- Open `?world=proving-dash`. Walk left into the shrine on the ledge, then press X. On a phone, the Dash button fades in left of Jump with one pulse.

## What to read

- `getState().player.mode` is `{ kind: 'dash', side, steps, sinceGround, bufferedJump, fallFrom }` during a dash.
- `getState().run.powers.dash` is true after the shrine.
- `getState().events` holds `powerUnlocked { power: 'dash' }` on the unlock and `dashed` for each dash.
- `getState().pose.lean` is about 26 in the dash pose.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=proving-dash` itself.

- **Locked.** Run `node scripts/drive.mjs dash-locked --port <port> --device <device>`. `dashed` is false, `dashEvents` is 0, and `powers.dash` is false.
- **Trail.** Run `node scripts/drive.mjs dash-trail --port <port> --device <device>`. Every entry of `checks` is true: the unlock event fired, `lastDashStep` (the frame read ends on the dash's last step: `endTick` is `dashedAt` plus the dash's steps; when a frame ran an extra step the run is inconclusive, so rerun it), `distance` is within 0.1 of `expected`, the height held mid-dash, `trailLift` (the green the trail adds behind Umbo) is above 8, and `lean` is above 20. Look at `dash-trail-<device>.png`, `dash-pose-<device>.png`, and `dash-shrine-<device>.png`.
- **Gap.** Run `node scripts/drive.mjs dash-gap --port <port> --device <device>`. `mode` is `grounded` and `pos` is on the far ledge (x at least 14, y 6).
- **Wall.** Run `node scripts/drive.mjs dash-wall --port <port> --device <device>`. `slid` is true, `furthest` is at most 16.625, and `drift` is `[]`.
- **Cap.** Run `node scripts/drive.mjs shrine-cap --port <port> --device <device>`. `touched.cap` is true and `touched.baseTiles` false, `landed.x` is over 1, and `powers.dash` is true. Read `shrine-cap-through-<device>.png`, where Umbo is in the glowing cap, and `shrine-cap-landed-<device>.png`, where he stands right of a dimmed shrine.
- **Button.** Run `node scripts/drive.mjs dash-button --port <port> --device <iphone-13|pixel-7>`. Every entry of `checks` is true. Look at `dash-button-<device>.png`.
- **Touch.** Run `node scripts/drive.mjs dash-touch --port <port> --device pixel-7`. `side` is 1 and `dashSteps` is above 0.

## Tuning

The debug panel has `dashSpeed`, `dashMs`, and `dashCooldownMs`. A replay recorded before these keys existed reads them as their defaults.
