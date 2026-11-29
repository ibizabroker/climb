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

## Drive

Every scenario prints one JSON line with a `pass` field and a `status`. Exit 0 is pass, exit 1 is fail, and exit 3 is inconclusive. Inconclusive means the harness could not judge, for example a tap the page heard late on a loaded machine. Rerun it on an idle machine and never count it as a pass. List the scenarios with `node scripts/drive.mjs list`.

```
node scripts/drive.mjs <scenario> --port 5180 --device <desktop|iphone-13|pixel-7> --out /tmp/swarm-<pr>/worker-<n>
```

| Device | Engine | Viewport | Notes |
|---|---|---|---|
| `desktop` | Chromium | 1440x900 | The only device for `resize` and `ultrawide`. |
| `iphone-13` | WebKit | 390x844, DPR 3 | Touch. Portrait. Full screen, no browser chrome. |
| `pixel-7` | Chromium | 412x915, DPR 2.625 | Touch. Portrait. Supports CDP touch and `--cpu-throttle`. |

Add `--video` to record a video into `--out`.

Scenarios:

- `boot` loads the page, waits 500 ms, and saves `boot.png`. It passes when the canvas is visible and the console has no errors.
- `column` screenshots `<device>-column.png` and measures the grey column in pixels. On `desktop` it passes when the column is centered and 9:16 within 1 percent. On phones it passes when the column spans the full width and `viewport.visibleHeight` is at most 42.
- `resize` resizes the desktop window from 1440x900 to 800x1200 and checks the column keeps its aspect.
- `ultrawide` sets 2560x1080 and checks the column is centered at 9:16.
- `no-zoom` sends a pinch and a vertical swipe by CDP touch on Chromium and passes when `visualViewport.scale` is 1 and `scrollY` is 0. WebKit has no CDP, and synthetic gesture events never zoom the page, so on `iphone-13` it prints `"result":"inconclusive"` with a reason and `pass:false`. iOS pinch blocking is verified only on a real device.
- `tick-rate` reads `getState().tick` across 5 seconds measured inside the page. It passes within 2 percent of 120 steps per second. On a loaded host it can read low, because the 8-step catch-up cap drops time by design.
- `hide-resume` emulates a hidden tab from the harness (default `--mode hidden`): an init script makes `document.visibilityState` and `hidden` report hidden, fires `visibilitychange`, holds `requestAnimationFrame` callbacks, and shows the page after 10 seconds. It passes when zero ticks advance while hidden, the resume frame ran at most 8 steps, and about 60 ticks advance in the next 500 ms. `--mode stall` stalls the main thread for 10 seconds instead.

- `player-spawn`, `keyboard`, `tap-timing`, `run`, `full-jump`, `short-jump`, `coyote`, `buffer`, `wall-slide`, `wall-climb`, `fuzz`, and `tour` drive the player. `keyboard`, `full-jump`, `wall-slide`, and `fuzz` send real key events. `tap-timing` sends a key tap with chosen event times through CDP, on Chromium only. The others schedule input by simulation step. See `features/movement.md`.
- `umbo-poses` screenshots Umbo in every pose on a clock the harness owns. `player-spawn` also checks the collision box outline toggle. See `features/umbo.md`.
- The `touch-*` scenarios drive the thumbstick and Jump with CDP touches on `pixel-7` and with in-page pointer events on `iphone-13`. See `features/touch.md`.

To add a scenario, add a function to the `scenarios` object in `scripts/drive.mjs`. It receives the session (`page`, `cdp` on Chromium, `consoleErrors`, `consoleLog`) and returns an object with `pass` and a `screenshot` path.

### State

Read state with `await page.evaluate(() => window.__climb.getState())`, which returns `{ tick, viewport, player: { pos, vel, mode }, body, world: { solids, spawn }, tuning, pose }`, where `pose` is Umbo's pose for the latest step. `quality` is the tier (`low` or `high`), `qualitySource` says what chose it (`query`, `stored`, or `device`), and `pixelRatio` is the renderer's capped pixel ratio. A fresh context picks by device: phones and small dense screens get low at pixel ratio 1.5, desktops high at 2. The choice is stored in `localStorage` under `climb.quality`, so pass `--query quality=high` to drive a phone on high. `player.mode.kind` is `grounded`, `airborne`, `wallSlide`, or `dead`. Read timing with `window.__climb.perf()`, which returns `frameMs`, `workMs`, `stepMs`, and `stepsPerFrame` sample arrays, one entry per frame. Do not set state through the page.

### Scripted input

`window.__climb.scriptInput(events)` schedules input by simulation step and returns the tick that step 0 counts from. Each event is `{ step, button, down }`, where `button` is `left`, `right`, or `jump`, and step 0 is the next step to run. The event at step `k` shows first in the state at tick `base + k + 1`. The events go through the same intents as key events. Use it when a check depends on which step an input lands on, because key events sent from Node land on steps that depend on host speed.

### Frame time

```
npm run perf -- --port 5180 --device desktop
npm run perf -- --port 5180 --device pixel-7 --cpu-throttle 4 --runs 5
```

It alternates the game page and a control page for `--runs` runs (default 5). The control is a clear-only WebGL canvas at the same CSS size and pixel-ratio cap (2) as the game, sampled the same way. Each run waits 2 seconds and samples 10 seconds. It prints per-run p50, p95, and p99 for `frameMs` (the gap between animation frames), `workMs` (time inside the frame callback), and `stepMs` (the step batch time per frame divided by the steps in it, which reads 0 when a step is below timer resolution). It then prints the median frame-gap p95 of each side, the delta, the WebGL renderer, and `maxStepsPerFrame` over the sample window. A `SwiftShader` renderer means software GL, where raster cost dominates `frameMs`, so judge `frameMs` only against the control. Treat `workMs` as the cost of the game's own code. `--control` runs only the control page and `--head-only` skips it.

Flags are strict. An unknown flag, or a flag glued to its value as one argument (`"--cpu-throttle 4"`), exits 2 with a message.

On a real phone, open the page with `?perf` for an on-screen readout of frame gap p50 and p95 and work p95 over the last 5 seconds.

Bundle size: `npm run build` prints the gzipped JavaScript size.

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
