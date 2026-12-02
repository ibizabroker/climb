# Movement

Umbo runs, jumps higher while jump is held, slides down walls, and wall-jumps in the grey-box test room. The keyboard drives it: arrows or A and D move, and Space, Z, W, or the up arrow jump.

## Sub-features

- `keyboard` sends one real key for each of left, right, and jump.
- `tap-timing` checks that a key event lands on the step for its `event.timeStamp`.
- `cmd-release` holds D, then presses and lifts Cmd with no keyup for D, as macOS does in Cmd+Shift+4 mid-run, and checks Umbo stops within a tile and then answers A.
- `hold-through-pause` holds D through Escape and Escape, then presses A in the pause menu and resumes, and checks Umbo walks on each time with no new keydown.
- `pause-dash` records X held into the pause menu, let go and tapped there, then a resume, and checks the replay has one dash press and no frame a key cannot make.
- `context-menu` right-clicks the game and checks the page keeps the native menu shut.
- `run` holds the tuned run speed.
- `full-jump` and `short-jump` cover the variable jump height.
- `coyote` jumps just after walking off a ledge, and not one step after the coyote window.
- `buffer` jumps on landing from a press made in the air, and not from a press one step before the buffer window.
- `wall-slide` caps the fall against a wall.
- `wall-climb` climbs the shaft with wall jumps only.
- `fuzz` mashes keys and checks the collision box never ends up inside a solid.

## How to get to it (user POV)

- Load the page. Umbo stands on the ledge at the bottom-left of the column.
- Hold Right to walk off the ledge. Walk under the tall inner wall to reach the shaft on the right.

## How the scenarios deliver input

- `keyboard`, `full-jump`, `wall-slide`, and `fuzz` send real key events. They wait on the state, never on a clock, so a slow host does not change the result.
- `tap-timing` sends one trusted Space tap through CDP `Input.dispatchKeyEvent`, so it runs on Chromium only. The two events carry `timestamp` values 30 ms apart and 20 ms in the future, and both are sent at once.
- `run`, `short-jump`, `coyote`, `buffer`, and `wall-climb` call `window.__climb.scriptInput(events)`. Each event is `{ step, button, down }` and lands on that exact simulation step at any frame rate.
- Every pass rule counts simulation ticks. A phase starts at `tick - mode.steps` of any sample taken inside it.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- Every scenario starts from a fresh page load, with Umbo at the spawn.

The values below are for the default tuning.

- **Spawn.** Run `node scripts/drive.mjs player-spawn --port <port> --device desktop`. The line has `atSpawn:true`, `umboAtSpawn:true`, `drawnAtSpawn:true`, and `columnOk:true`. See `umbo.md` for the fields.
- **Keyboard.** Run `node scripts/drive.mjs keyboard --port <port>`. `jumped` is `true`. The scenario times out if ArrowRight or KeyA does not move Umbo.
- **Run.** Run `node scripts/drive.mjs run --port <port>`. `speed` is `tiles` divided by the time of `steps` ticks, and it is within 0.5 percent of `runSpeed`, 8.
- **Full jump.** Run `node scripts/drive.mjs full-jump --port <port>`. `apex` is within 0.05 tiles of `expectedApex`, 4.083. On `--device iphone-13` the screenshot is `webkit-jump.png`.
- **Short jump.** Run `node scripts/drive.mjs short-jump --port <port>`. Jump is held for `heldSteps`, 4. `jumpStep` is 0, `apex` is within 0.05 tiles of `expectedApex`, 1.48, and under half of `fullApex`.
- **Tap timing.** Run `node scripts/drive.mjs tap-timing --port <port>`. `stampGapMs` is 30 and `heldStepsByStamps` is `[3,4]`. `apex` equals one of `expectedApexes`, 1.32 or 1.48, and is above `oneStepApex`, 1. Both entries of `lagMs` are negative, because the page hears each event before its time. If one is positive, the line has `"result":"inconclusive"` and `pass:false`.
- **Coyote.** Run `node scripts/drive.mjs coyote --port <port>`. The press lands on the last step of the coyote window. `originBeforeJump` is `ledge` and `stepsFromLedgeToJump` equals `coyoteSteps`, 12. After a reload, a second press lands one step later. `lateStepsFromLedgeToPress` is 13 and `latePressJumpedBeforeLanding` is `false`.
- **Buffer.** Run `node scripts/drive.mjs buffer --port <port>`. The press lands `bufferSteps` before the landing. `stepsFromPressToJump` equals `bufferSteps`, 15, and `stepsFromLandingToJump` is 0. After a reload, the box hops in place twice, and a press on the second hop lands one step before the buffer window. `earlyStepsFromPressToLanding` is 16 and `earlyPressJumpedOnLanding` is `false`.
- **Wall slide.** Run `node scripts/drive.mjs wall-slide --port <port>`. `modeAtScreenshot.kind` is `wallSlide`, `slideSteps` is at least 60, and `slideSpeed` is within 0.5 percent of `wallSlideSpeed`, 3.
- **Wall climb.** Run `node scripts/drive.mjs wall-climb --port <port>`. `position.y` equals `topLedge`, 15, `mode` is `grounded`, and `wallJumps` is at least 2.
- **Fuzz.** Run `node scripts/drive.mjs fuzz --port <port>`. It runs 30 seconds with seed 42. `framesInsideSolid` is 0.
- **Review video.** Run `node scripts/drive.mjs tour --port <port> --video --out <dir>` for one take of a full jump, a short jump, a wall slide, and the wall climb.

## Gotchas

- The scripts read expected values from `getState().tuning`, so a tuned build still passes while `coyoteMs` plus `jumpBufferMs` is shorter than the fall from the spawn ledge. That fall takes 28 steps (233 ms) at the default tuning, and the two default windows add up to 27 steps. With longer windows the `coyote` press lands after the box does, or the `buffer` press falls inside the coyote window and fires a coyote jump.
- `coyote` and `buffer` load the page three times. The first load times the walk off the spawn ledge, the second places the press that must fire, and the third places the press that must not.
- `buffer` makes its refused press on a hop in place, not on the ledge walk. At the default tuning a press one step before the buffer window on the ledge walk is still inside the coyote window.
- `coyote` fails when `coyoteMs` is 0, and `buffer` fails when `jumpBufferMs` is 0, because no sample can then show the grace or the buffered press.
- Samples are taken once per animation frame. A frame runs at most 8 steps, so two samples are at most 8 ticks apart. `coyote` and `buffer` need a window of 8 steps or more to always see a sample inside it.
- `wall-climb` runs its policy in the page, once per frame. It answers a wall slide with a turn and a jump on the next step.
- A real 30 ms key tap holds jump for 3 or 4 simulation steps, which depends on where the tap falls between step boundaries and not on the frame rate, down to 15 fps. This holds while each key event reaches the page within one frame of its `event.timeStamp`. An event that the page hears after the step for its time has run applies on the next step instead. Under heavy CPU throttle with late listener delivery, the round-2 verifier swarm measured 2 to 6 steps for the same tap.
- When a frame is long enough to hit the 8-step cap, the loop drops the time it did not simulate. An event stamped in that time applies on the first step of the next frame. So below 15 fps, or in a single frame longer than 67 ms, a tap that starts and ends inside the dropped time becomes a one-step tap and a minimum hop of 1.0 tile. This is by design. Replaying the dropped time kept the tap's length but made input lag grow without bound while a button stayed held. Without the replay, no input applies later than the frame after the one that hears it.
