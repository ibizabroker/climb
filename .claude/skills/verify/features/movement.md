# Movement

A white box runs, jumps higher while jump is held, slides down walls, and wall-jumps in the grey-box test room. The keyboard drives it: arrows or A and D move, and Space, Z, W, or the up arrow jump.

## Sub-features

- `keyboard` sends one real key for each of left, right, and jump.
- `run` holds the tuned run speed.
- `full-jump` and `short-jump` cover the variable jump height.
- `coyote` jumps just after walking off a ledge.
- `buffer` jumps on landing from a press made in the air.
- `wall-slide` caps the fall against a wall.
- `wall-climb` climbs the shaft with wall jumps only.
- `fuzz` mashes keys and checks the box never ends up inside a solid.

## How to get to it (user POV)

- Load the page. The box stands on the ledge at the bottom-left of the column.
- Hold Right to walk off the ledge. Walk under the tall inner wall to reach the shaft on the right.

## How the scenarios deliver input

- `keyboard`, `full-jump`, `wall-slide`, and `fuzz` send real key events. They wait on the state, never on a clock, so a slow host does not change the result.
- `run`, `short-jump`, `coyote`, `buffer`, and `wall-climb` call `window.__climb.scriptInput(events)`. Each event is `{ step, button, down }` and lands on that exact simulation step at any frame rate.
- Every pass rule counts simulation ticks. A phase starts at `tick - mode.steps` of any sample taken inside it.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- Every scenario starts from a fresh page load, with the box at the spawn.

The values below are for the default tuning.

- **Spawn.** Run `node scripts/drive.mjs player-spawn --port <port> --device desktop`. The line has `atSpawn:true`, `drawnAtSpawn:true`, and `columnOk:true`. `drawnBox` is the bounding box of the white pixels, `expectedBox` is the spawn body projected through the camera, and `drawnBoxOffset` is at most 1.5 CSS pixels.
- **Keyboard.** Run `node scripts/drive.mjs keyboard --port <port>`. `jumped` is `true`. The scenario times out if ArrowRight or KeyA does not move the box.
- **Run.** Run `node scripts/drive.mjs run --port <port>`. `speed` is `tiles` divided by the time of `steps` ticks, and it is within 0.5 percent of `runSpeed`, 8.
- **Full jump.** Run `node scripts/drive.mjs full-jump --port <port>`. `apex` is within 0.05 tiles of `expectedApex`, 4.083. On `--device iphone-13` the screenshot is `webkit-jump.png`.
- **Short jump.** Run `node scripts/drive.mjs short-jump --port <port>`. Jump is held for `heldSteps`, 4. `jumpStep` is 0, `apex` is within 0.05 tiles of `expectedApex`, 1.48, and under half of `fullApex`.
- **Coyote.** Run `node scripts/drive.mjs coyote --port <port>`. The press lands on the last step of the coyote window. `originBeforeJump` is `ledge` and `stepsFromLedgeToJump` equals `coyoteSteps`, 12.
- **Buffer.** Run `node scripts/drive.mjs buffer --port <port>`. The press lands `bufferSteps` before the landing. `stepsFromPressToJump` equals `bufferSteps`, 15, and `stepsFromLandingToJump` is 0.
- **Wall slide.** Run `node scripts/drive.mjs wall-slide --port <port>`. `modeAtScreenshot.kind` is `wallSlide`, `slideSteps` is at least 60, and `slideSpeed` is within 0.5 percent of `wallSlideSpeed`, 3.
- **Wall climb.** Run `node scripts/drive.mjs wall-climb --port <port>`. `position.y` equals `topLedge`, 15, `mode` is `grounded`, and `wallJumps` is at least 2.
- **Fuzz.** Run `node scripts/drive.mjs fuzz --port <port>`. It runs 30 seconds with seed 42. `framesInsideSolid` is 0.
- **Review video.** Run `node scripts/drive.mjs tour --port <port> --video --out <dir>` for one take of a full jump, a short jump, a wall slide, and the wall climb.

## Gotchas

- The scripts read expected values from `getState().tuning`, so a tuned build still passes.
- `coyote` and `buffer` load the page twice. The first load times the walk off the spawn ledge, and the second load places the press from those step counts.
- `coyote` fails when `coyoteMs` is 0, and `buffer` fails when `jumpBufferMs` is 0, because no sample can then show the grace or the buffered press.
- Samples are taken once per animation frame. A frame runs at most 8 steps, so two samples are at most 8 ticks apart. `coyote` and `buffer` need a window of 8 steps or more to always see a sample inside it.
- `wall-climb` runs its policy in the page, once per frame. It answers a wall slide with a turn and a jump on the next step.
- A real 30 ms key tap holds jump for 3 or 4 simulation steps, which depends on where the tap falls between step boundaries and not on the frame rate.
