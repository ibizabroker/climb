# Fixed-step loop

The game steps its simulation 120 times a second no matter the display refresh rate, and never runs more than 8 catch-up steps in one frame.

## Sub-features

- `tick-rate` counts steps per second.
- `catch-up-cap` bounds the work after a long stall.
- `frame-time` samples frame, work, and step time.

## How to get to it (user POV)

- Load the page. The loop starts at once and logs `climb: loop 120Hz`.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

- **Tick rate.** Run `node scripts/drive.mjs tick-rate --port <port> --device desktop`. The `rate` field is within 2 percent of 120 and `"pass":true`.
- **Stall and resume.** Run `node scripts/drive.mjs hide-resume --port <port> --device desktop`. The line has `ticksWhileHidden` 0, `maxStepsFromResume` at most 8, `longestFrameMs` near 10000, and `ticksAfter500ms` near 60. Add `--mode stall` for the main-thread stall variant.
- **Frame time.** Run `npm run perf -- --port <port> --device pixel-7 --cpu-throttle 4`. The summary line prints p50, p95, and p99.

## Gotchas

- Read the tick rate from timestamps taken inside the page. Wall-clock timing around two CDP calls reads about 4 percent low.
- `maxStepsFromResume` counts frames from the resume frame on, so a startup hitch cannot set it.
- Headless Chromium paces frames by the host, so `frameMs` p95 rises with machine load even for an empty page. Compare against an empty `requestAnimationFrame` page and read `workMs` for the game's own cost.
- `--cpu-throttle` works on Chromium devices only.
