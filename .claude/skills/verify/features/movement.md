# Movement

A white box runs, jumps higher while jump is held, slides down walls, and wall-jumps in the grey-box test room. The keyboard drives it: arrows or A and D move, and Space, Z, W, or the up arrow jump.

## Sub-features

- `run` reaches the tuned run speed.
- `full-jump` and `short-jump` cover the variable jump height.
- `coyote` jumps just after walking off a ledge.
- `buffer` jumps on landing from a press made in the air.
- `wall-slide` caps the fall against a wall.
- `wall-climb` climbs the shaft with wall jumps only.
- `fuzz` mashes keys and checks the box never ends up inside a solid.

## How to get to it (user POV)

- Load the page. The box stands on the ledge at the bottom-left of the column.
- Hold Right to walk off the ledge. Walk under the tall inner wall to reach the shaft on the right.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- Every scenario starts from a fresh page load, with the box at the spawn.

- **Spawn.** Run `node scripts/drive.mjs player-spawn --port <port> --device desktop`. The line has `atSpawn:true`, `whitePixels` above 0, and `columnOk:true`.
- **Run.** Run `node scripts/drive.mjs run --port <port>`. `speed` is within 2 percent of `runSpeed` and `mode` is `grounded`.
- **Full jump.** Run `node scripts/drive.mjs full-jump --port <port>`. `apex` is within 0.1 tiles of `expectedApex`, which the script computes from the live tuning. On `--device iphone-13` the screenshot is `webkit-jump.png`.
- **Short jump.** Run `node scripts/drive.mjs short-jump --port <port>`. `apex` is under half of `fullApex`.
- **Coyote.** Run `node scripts/drive.mjs coyote --port <port>`. `velocityYAfterJump` is positive and `stepsFromLedgeToJump` is about 6 to 10.
- **Buffer.** Run `node scripts/drive.mjs buffer --port <port>`. `riseSinceLanding` is at most two steps of rise, so the jump fired within one step of landing.
- **Wall slide.** Run `node scripts/drive.mjs wall-slide --port <port>`. `modeAtScreenshot.kind` is `wallSlide` and `fastestFall` equals minus `wallSlideSpeed`.
- **Wall climb.** Run `node scripts/drive.mjs wall-climb --port <port>`. `position.y` equals `topLedge` and `mode` is `grounded`.
- **Fuzz.** Run `node scripts/drive.mjs fuzz --port <port>`. It runs 30 seconds with seed 42. `framesInsideSolid` is 0.
- **Review video.** Run `node scripts/drive.mjs tour --port <port> --video --out <dir>` for one take of a full jump, a short jump, a wall slide, and the wall climb.

## Gotchas

- The scripts read expected values from `getState().tuning`, so a tuned build still passes.
- A 30 ms key tap holds jump for 4 to 6 simulation steps, not one. The one-step tap is a unit-test case.
- `wall-climb` waits for `wallSlide` before each jump, so it needs the box to be falling against the wall.
- Samples are taken once per animation frame, which is every second simulation step at 60 Hz.
