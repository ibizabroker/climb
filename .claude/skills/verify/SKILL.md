---
name: verify
description: Boot the Climb dev server and drive the real page in Playwright on the desktop, iphone-13 (WebKit), and pixel-7 (Chromium) presets with scripts/drive.mjs. Use to prove any change to the Climb browser game (three.js, Vite) works on screen, to capture screenshots, or to measure frame time with scripts/perf.mjs.
---

# Verify Climb

Climb is a three.js and TypeScript browser game served by Vite. The surface is one canvas page. You drive it with Playwright through `scripts/drive.mjs` and read state only through `window.__climb`, which is read-only.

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

Every scenario prints one JSON line with a `pass` field and exits 1 when it fails. List the scenarios with `node scripts/drive.mjs list`.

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
- `no-zoom` sends a pinch and a vertical swipe by CDP touch on Chromium. WebKit has no CDP, so it fires `gesturestart` events and `scrollTo` instead. It passes when `visualViewport.scale` is 1 and `scrollY` is 0.
- `tick-rate` reads `getState().tick` across 5 seconds measured inside the page. It passes within 2 percent of 120 steps per second.
- `hide-resume` stalls the main thread for 10 seconds, the same gap a hidden tab gives the loop. It passes when no frame ran more than 8 steps and ticks keep advancing.

To add a scenario, add a function to the `scenarios` object in `scripts/drive.mjs`. It receives the session (`page`, `cdp` on Chromium, `consoleErrors`, `consoleLog`) and returns an object with `pass` and a `screenshot` path.

### State

Read state with `await page.evaluate(() => window.__climb.getState())`, which returns `{ tick, viewport: { visibleWidth, visibleHeight, letterbox } }`. Read timing with `window.__climb.perf()`, which returns `frameMs`, `workMs`, and `stepMs` sample arrays and `maxStepsPerFrame`. Do not set state through the page. Later PRs add player state to `getState()`.

### Frame time

```
npm run perf -- --port 5180 --device desktop
npm run perf -- --port 5180 --device pixel-7 --cpu-throttle 4
```

It waits 2 seconds, samples 10 seconds, and prints p50, p95, and p99 for `frameMs` (the gap between animation frames), `workMs` (time spent inside the frame callback), and `stepMs`. Headless Chromium paces frames by the host, so `frameMs` p95 moves with machine load. Run the same measurement on an empty `requestAnimationFrame` page beside it before you trust a `frameMs` regression, and treat `workMs` as the cost of the game's own code. Run interleaved, three times each.

Bundle size: `npm run build` prints the gzipped JavaScript size.

## Evidence

- Save screenshots to `/tmp/swarm-<pr-id>/worker-<n>/<slug>.png` or the `--out` directory you were given, and report each path.
- Capture the action and the resulting state. Pair a screenshot with the JSON line that measured it.
- Exercise real input only. Do not call the sim, set `tick`, or patch the page to make a scenario pass.
- Quote the JSON line in your report, not only the word pass.
- A console error fails every scenario, even when the measurement passes.

## Cleanup

Run `dev.sh stop <port>` for every port you started. Cleanup never deletes screenshots or videos.

## Feature map

Per-feature recipes live in `features/`. Read `features/README.md` first.
