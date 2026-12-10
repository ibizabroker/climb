---
name: verify
description: Boot the Climb dev server and drive the real page in Playwright on the desktop, iphone-13 (WebKit), and pixel-7 (Chromium) presets with scripts/drive.mjs. Use to prove any change to the Climb browser game (three.js, Vite) works on screen, to capture screenshots, or to measure frame time with scripts/perf.mjs.
---

# Verify Climb

Climb is a three.js and TypeScript browser game served by Vite. The surface is one canvas page. You drive it with Playwright through `scripts/drive.mjs` and read state only through `window.__climb`. Its `getState()` and `perf()` are read-only. Its `scriptInput()` feeds input, and it cannot set state.

Tests alone do not verify a change. Run the page.

## Launch

Pick a free port. Parallel runs must not share one, so use `5173 + n` for lane `n`. A swarm numbers its lanes from 1, so lane 7 uses 5180. A solo run uses 5173.

```
.claude/skills/verify/dev.sh start 5180
```

It runs `npm run dev -- --port 5180 --strictPort` in the background and waits until `curl http://localhost:5180/` succeeds. It refuses a port that something else already serves.

First time in a checkout, run `npm ci && npx playwright install chromium webkit`.

The console logs `climb: loop 120Hz` when the game has booted.

Teardown:

```
.claude/skills/verify/dev.sh stop 5180
```

It stops only the process this skill started, recorded in `/tmp/climb-dev-5180.pid`.

## Doctor

Run this first whenever something looks off.

```
.claude/skills/verify/dev.sh doctor 5180
```

It requires a live pid that this skill started, a page titled `Climb` on the port, and prints the checked-out short SHA. A non-zero exit means do not drive this instance.

## Render check

Run this after every change that touches a shader, a material, or a scene, before any other scenario. Lint, typecheck, and the unit tests never compile GLSL, so a shader that fails to compile passes all three while its layer vanishes from the screen.

```
npm run check:render -- --port 5181
```

It starts its own Vite server on the port, runs `shaders`, `materials`, and `rock` on `desktop`, prints each JSON line, and stops the server. It exits 0 only when all three pass. A run takes a minute or two.

## Drive

A scenario that cannot judge a device refuses it before launching a browser: it prints why and exits 2. `DEVICE_LIMITS` in `scripts/drive.mjs` lists them. Every scenario prints one JSON line with a `pass` field and a `status`. Exit 0 is pass, exit 1 is fail, and exit 3 is inconclusive. Inconclusive means the harness could not judge, for example a tap the page heard late on a loaded machine. Rerun it on an idle machine and never count it as a pass. List the scenarios with `node scripts/drive.mjs list`.

```
node scripts/drive.mjs <scenario> --port 5180 --device <desktop|iphone-13|pixel-7> --out /tmp/swarm-<pr>/worker-<n>
```

| Device | Engine | Viewport | Notes |
|---|---|---|---|
| `desktop` | Chromium | 1440x900 | The only device for `resize` and `ultrawide`. |
| `iphone-13` | WebKit | 390x844, DPR 3 | Touch. Portrait. Full screen, no browser chrome. |
| `pixel-7` | Chromium | 412x915, DPR 2.625 | Touch. Portrait. Supports CDP touch and `--cpu-throttle`. |

On macOS the harness launches Chromium with `CHROMIUM_GPU_ARGS` from `scripts/lib/browser.mjs`, so `desktop` and `pixel-7` render on the GPU through ANGLE on Metal, as WebKit already does. Without them headless Chromium uses SwiftShader software GL, which takes seconds per frame and fails every real-time scenario on time alone.

Add `--video` to record a video into `--out`.

Scenarios:

- `boot` loads the page, waits 500 ms, and saves `boot.png`. It passes when the canvas is visible and the console has no errors.
- `column` screenshots `<device>-column.png` and measures the grey column in pixels. On `desktop` it passes when the column is centered and 9:16 within 1 percent. On phones it passes when the column spans the full width and `viewport.visibleHeight` is at most 42.
- `resize` resizes the desktop window from 1440x900 to 800x1200 and checks the column keeps its aspect.
- `ultrawide` sets 2560x1080 and checks the column is centered at 9:16.
- `no-zoom` sends a pinch and a vertical swipe by CDP touch and passes when `visualViewport.scale` is 1 and `scrollY` is 0. It runs on `desktop` and `pixel-7`. WebKit has no CDP touch and synthetic gesture events never zoom the page, so iOS pinch blocking is verified only on a real device.
- `tick-rate` reads `getState().tick` across 5 seconds measured inside the page. It passes within 2 percent of 120 steps per second. On a loaded host it can read low, because the 8-step catch-up cap drops time by design.
- `hide-resume` emulates a hidden tab from the harness (default `--mode hidden`): an init script makes `document.visibilityState` and `hidden` report hidden, fires `visibilitychange`, holds `requestAnimationFrame` callbacks, and shows the page after 10 seconds. It passes when zero ticks advance while hidden, the resume frame ran at most 8 steps, and about 60 ticks advance in the next 500 ms. `--mode stall` stalls the main thread for 10 seconds instead.

- `player-spawn`, `keyboard`, `tap-timing`, `run`, `full-jump`, `short-jump`, `coyote`, `buffer`, `wall-slide`, `wall-climb`, `fuzz`, and `tour` drive the player. `keyboard`, `full-jump`, `wall-slide`, and `fuzz` send real key events. `tap-timing` sends a key tap with chosen event times through CDP, on Chromium only. The others schedule input by simulation step. See `features/movement.md`.
- `umbo-poses` screenshots Umbo in every pose on a clock the harness owns. `player-spawn` also checks the collision box outline toggle. See `features/umbo.md`.
- `shaders` loads the page on `?quality=low` and `?quality=high`, calls `renderer.compile` on every scene, and reads each program's link status and each shader's compile log from GL. This covers objects that are culled or hidden at spawn, which three.js would never compile. It fails on any program that does not link, and on any console line at any level that mentions a shader, GLSL, or `WebGLProgram`. Each entry in `failures` names the tier and the object by its label, such as `back/scenery/stalks/stipe` or `play/peepers`, and gives the compile log and the source line it points at. A label is the scene's name and the names down to the object. Every scene and every direct child of a scene must have a name, set with `object.name` where the render code adds it, as `scenery.ts` does for its layers. Both scenarios fail and list the label in `unnamed` when one has no name or two labels repeat, because an index label would shift when another layer is added. It runs on every device, and WebKit and Chromium translate GLSL differently, so run it on `iphone-13` too after a shader change.
- `materials` loads both tiers, makes Umbo hop so the landing puffs spores, then draws every object alone on a camera layer nothing else uses and counts the pixels it lit. It fails when three.js issued a draw call for an object and the object lit no pixel, which is how a broken or blank shader looks. `blank` lists those objects, `lit` gives every object's pixel count, and `notDrawn` lists objects with no draw call, such as the hidden collision box. Run it on `desktop` only, because phones show only the column and the side stalks fall outside it.
- `rock` draws the terrain's rock lumps from `ROCK_GLSL` on the GPU under flat ledge bottoms and compares the drawn underside with `undersideAt` in `src/render/rock.ts`, which render code uses to sit things against the rock. It fails when the two differ by 0.001 tiles or more, with and without the high tier's fine lumps. It lives here and not in `npm test` because it needs a browser with WebGL2, and CI has none.
- `piece-swap` draws two test-tower ledges, one joined to the left wall and one free, baked, as a seated terrain piece, and as a loose one, on a stage of its own over the paused game. It passes when the seated piece changes 0 pixels against the baked ledge, the loose piece hidden changes 0 pixels against a tower without the ledge, a loose piece at opacity 0 draws nothing, Umbo's light lights a moved piece where it is, and `dispose` frees one texture. `piece-life` saves one frame per moment of a crumbler's life on the joined ledge (rest, shake, fall and fade, gone, fade back, seated) and passes when the seated frames before and after match.
- `worlds-boot` boots `?world=<id>` for every id in the world registry and one unknown id, and checks the page built the registry's world. See `features/worlds.md`.
- The `menu-*` scenarios drive the title, pause, and settings screens and check that no menu shows a letter. Scenarios not about the menus start in play, because the harness adds `?play` to every navigation. See `features/menus.md`.
- `death-replay` and `record-death` play and record a run that dies and respawns. See `features/run.md`.
- The `touch-*` scenarios drive the thumbstick and Jump with CDP touches on `pixel-7` and with in-page pointer events on `iphone-13`. See `features/touch.md`.

To add a scenario, add a function to the `scenarios` object in `scripts/drive.mjs`. It receives the session (`page`, `cdp` on Chromium, `consoleErrors`, `consoleLog`) and returns an object with `pass` and a `screenshot` path. A scenario function may carry an `initScript` property, which runs in the page before the game's modules, as `SHADER_PROBE` in `scripts/lib/shaders.mjs` does.

### State

Read state with `await page.evaluate(() => window.__climb.getState())`, which returns `{ tick, viewport, player: { pos, vel, mode }, run, events, body, world: { solids, spawn }, tuning, pose }`, where `pose` is Umbo's pose for the latest step. `run` holds the step count, the mode, the fade phase, the checkpoint, and the powers, and `events` lists the run events of the last 120 steps. See `features/run.md`. `quality` is the tier (`low` or `high`), `qualitySource` says what chose it (`query`, `stored`, or `device`), and `pixelRatio` is the renderer's capped pixel ratio. A fresh context picks by device: phones and small dense screens get low at pixel ratio 1.5, desktops high at 2. The choice is stored in `localStorage` under `climb.quality`, so pass `--query quality=high` to drive a phone on high. `player.mode.kind` is `grounded`, `airborne`, `wallSlide`, or `dead`. Read timing with `window.__climb.perf()`, which returns `frameMs`, `workMs`, `stepMs`, and `stepsPerFrame` sample arrays, one entry per frame. Do not set state through the page.

### Scripted input

`window.__climb.scriptInput(events)` schedules input by simulation step and returns the tick that step 0 counts from. Each event is `{ step, button, down }`, where `button` is `left`, `right`, `jump`, or `dash`, and step 0 is the next step to run. A `dash` reaches the input frame as `dashHeld` and `dashPressed`, and dashes once the run has the dash power. See `features/dash.md`. The event at step `k` shows first in the state at tick `base + k + 1`. The events go through the same intents as key events. Use it when a check depends on which step an input lands on, because key events sent from Node land on steps that depend on host speed.

### Unit tests

`npm test` runs the fast vitest project: every `src/**/*.test.ts` except `*.slow.test.ts`, including the replay goldens below. Name a test file `*.slow.test.ts` when it searches a section for gates or seeds and takes seconds of CPU; `npm run test:slow` runs those, and CI runs it as its own step after `npm test`. Run both before you open a PR that touches section data.

### Replay goldens

`scripts/replays/goldens.json` holds where every replay in `scripts/replays/` ends: the step count, the final position and velocity as the hex bits of each float, the final mode, the deaths, the highest point, and a digest of every step. `npm test -- replays` fails when a replay ends anywhere else, and names the replay and the first field that differs.

A change that is not meant to move a replay must leave this test green. When a change is meant to move one, run `npm run replays:update`, commit `goldens.json` with the change, and name each changed golden and its reason in the PR body. A new replay file needs the same command.

A replay file is version 2: `{ version, world, tuning, start, frames }`, where `world` is a world id, `start` names its lantern and seeds by id, and each row of `frames` is `[steps, move, jumpHeld, jumpPressed, dashHeld, dashPressed]` with 0 or 1 for each button. The four test-tower replays from milestone 1 are version 1, one object per step, and still load.

### Frame time

```
npm run perf -- --port 5180 --device desktop
npm run perf -- --port 5180 --device pixel-7 --cpu-throttle 4 --runs 5
```

A lane that names no world measures the test tower, so pass `--query world=<id>` to measure another. The Biome 1 perf rule is `npm run perf -- --port 5180 --device pixel-7 --cpu-throttle 4 --query world=biome-1 --replay scripts/replays/biome-1-clear.json`, which measures the full climb and not the test tower.

It alternates the game page and a control page for `--runs` runs (default 5). The control is a clear-only WebGL canvas at the same CSS size and pixel-ratio cap (2) as the game, sampled the same way. Each run waits 2 seconds and samples 10 seconds. It prints per-run p50, p95, and p99 for `frameMs` (the gap between animation frames), `workMs` (time inside the frame callback), and `stepMs` (the step batch time per frame divided by the steps in it, which reads 0 when a step is below timer resolution). It then prints the median frame-gap p95 of each side, the delta, the WebGL renderer, and `maxStepsPerFrame` over the sample window. A `SwiftShader` renderer means software GL, where raster cost dominates `frameMs`, so judge `frameMs` only against the control. Treat `workMs` as the cost of the game's own code. `--control` runs only the control page and `--head-only` skips it.

To check that a whole climb holds frame rate on the operator's MacBook, run `npm run perf -- --port 5180 --device laptop --climb biome-1-clear --runs 3`. `--climb <name>` reads `scripts/replays/<name>.json` when it starts, opens the replay's world, and plays it to the crown at real time. Each run prints fps, frame-gap p50, p95 and p99, the counts of gaps over 25 ms and 33 ms, the worst gaps with the height near each (the height within about 0.5 s, because the watcher reads state every 30 frames), and fps per 50 tiles. A worst gap marked `afterSlowRead` follows a watcher read over 2 ms, which `getState()` can cost at the tail, so do not blame the game for it. The command exits 1 when a run's fps is below 58 (`--min-fps N` overrides it, and 58 passed on a host at load average 80), when the watcher's `worstDriftMs` is over 20 ms (normal is 7 to 8 ms), when the climb does not finish, or on a console error, and it prints which. Gap counts stay report-only. The `laptop` device is Chromium at 1512x982, DPR 2.

To see what the GPU spends, run `npm run perf:gpu -- --port 5180`. It plays `--climb <name>` (default `biome-1-clear`) on `laptop` (`--device` overrides) and times each frame's GPU work with `EXT_disjoint_timer_query_webgl2`, printing p50, p95 and p99 GPU ms overall and per 50 tiles. `--ablate "sky;heroes-far,heroes-near"` adds configs that hide those named objects; the page cycles through the configs every 15 frames, so each sees the same heights and the same host load, and a layer's cost reads as the drop while it is hidden. Object names are three.js names, such as the scenery layers in `src/render/scenery.ts`, `terrain-strip-0`, or a whole pass's scene: `back`, `upscaled`, `play`, `frame`, `glow-blur`. `--against <port>` alternates runs with a second server, for a before and after; `--seconds N` stops each run after N seconds of the climb. Other sessions' GPU work lands inside the timer, so on a busy host trust the in-page ablation deltas and medians over several runs, and read p95 as an upper bound.

To prove a render change looks the same, run `node scripts/replay-shots.mjs --port 5180 --out <dir>` on each build and then `node scripts/compare-shots.mjs <before-dir> <after-dir> --out <diff-dir>`. It plays `--climb <name>` on `laptop` and screenshots it at `--at 5,30,60,90,120` seconds, which must ascend. It starts the replay once every image the page requested has decoded. The page's `performance.now()` counts frames at 1/60 s and Math.random is seeded, so two runs of one build match to the pixel, and any changed pixel is the change.

Flags are strict. An unknown flag, or a flag glued to its value as one argument (`"--cpu-throttle 4"`), exits 2 with a message.

On a real phone, open the page with `?perf` for an on-screen readout over the last 5 seconds: fps, frame gap p50 and p95, work p95, the quality tier with what chose it (`query`, `menu`, `device`, `probe`, or `stored` for an old value; a first-launch downgrade shows as `probe: low next`), and the pixel ratio. Gaps over 1 s stay out of the fps and gap numbers. `drive.mjs perf-readout` proves the readout shows with `?perf` and is absent without it.

Bundle size: `npm run build` prints the gzipped JavaScript size.

URL parameters (`?world=`, `?start=`, `?play`, `?god`, `?debug`, `?perf`, `?quality=`), the tuning panel and `window.__climb` work only on the dev server. A build ignores them, and `vite build` fails if `src/debug/` code would ship. `?god` stops deaths and turns on every power; `F` toggles flight (arrows or WASD, Shift for speed).

## Evidence

- Save screenshots to `/tmp/swarm-<pr-id>/worker-<n>/<slug>.png` or the `--out` directory you were given, and report each path.
- Capture the action and the resulting state. Pair a screenshot with the JSON line that measured it.
- Deliver input only as real key events or through `scriptInput`. Do not call the sim, set `tick`, or patch the page to make a scenario pass.
- Quote the JSON line in your report, not only the word pass.
- A console error fails every scenario, even when the measurement passes.

## Cleanup

Run `dev.sh stop <port>` for every port you started. Cleanup never deletes screenshots or videos.

## Feature map

Per-feature recipes live in `features/`. Read `features/README.md` first.
