# Umbo

The player is Umbo, a mushroom spirit drawn from 17 parts and posed every simulation step by the rig in `src/rig`. The rig reads the simulation and nothing reads it back. The collision box is unchanged, and its outline shows only when the debug panel's `collision box` is ticked. If Umbo's atlas cannot be rasterised, the console logs why and the outline stays drawn in Umbo's place.

## Sub-features

- `umbo-poses` shows idle, wall slide, wall jump, run, rise, apex, fall, and landing.
- `player-spawn` shows Umbo inside the collision box at the spawn, no outline by default, and the outline on the box when ticked.

## How to get to it (user POV)

- Load the page. Umbo stands at the spawn and blinks.
- Run, jump, and hold toward a wall while falling.
- Press the backtick key and tick `collision box` to see the magenta outline.
- Add `?palette=ember` or `?palette=foxglove` to the URL for the other cap palettes. Any other value draws the default, `violet`.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

- **Poses.** Run `node scripts/drive.mjs umbo-poses --port <port> --device <device> --out <dir>`. Every entry of `checks` is `true`. Each entry of `shots` has the `tick`, `mode`, and `vel` of the step it shows, and `umboPixels` above 0. Open `<device>-<pose>.png` for each pose. These files are the device pixels around Umbo, enlarged without smoothing. `<device>-umbo.png` is the whole screen at the last pose. `shots['wall-jump'].drawnDriftTilesPerStep` is the most the drawn root moved past the body per simulation step, frame by frame from the slide into the wall jump, read from `getState().pose`. It is at most 0.05 tiles. It was about 0.28 tiles in one step when the wall shift mirrored with the facing.
- **Spawn and outline.** Run `node scripts/drive.mjs player-spawn --port <port> --device <device>`. `umboAtSpawn` is `true`: the near-white body pixels lie inside the collision box. `boxPixelsByDefault` is 0. After the scenario ticks `collision box`, `drawnBoxOffset` is at most 1.5 CSS pixels between the magenta outline and the body projected through the camera.

## Gotchas

- `umbo-poses` runs on a clock the harness owns (`page.clock`), so each screenshot shows a known simulation step on any host. While that clock is paused, `page.waitForFunction` never resolves, because it polls on animation frames. Read state with `page.evaluate`.
- Umbo's texture is rasterised from SVG after the first frame. A screenshot taken in the first few frames after load can miss Umbo.
- Blinks are seeded and restart on every spawn, so the same replay shows the same blinks. Two screenshots of the same tick match only when both runs started from the same spawn.
- The halo stays the same size. The rig sheet's notes say it follows the core value, but the design sheet draws it fixed, and the game matches the drawing. The chest glow is what pulses.
- The art overhangs the collision box by design: the cap is 72 units wide and the box is 60. On a wall slide, the cap rim and the wall-side tassel stay out of the wall.
