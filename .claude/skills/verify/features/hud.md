# HUD and biome moments

A gamer run shows its timer at the top right as `m:ss.t`, or `h:mm:ss.t` from the first hour: `run.step` plus the biomes already climbed. No run shows a height. A New Climb shows Biome 1's glyph for 2.5 seconds while the sim keeps stepping. `biomeFinished` moves the app to `finished` and shows the end card (glyph, time, one dot per seed). A tap (on its lift) or a key press 2 seconds after the card shows returns to the title. A held key or a bare modifier does not, and the click after the tap is swallowed.

## Sub-features

- `hud-timer` waits for step 7800 in a gamer run and checks the timer reads `1:05.0` within a tenth.
- `hud-title-card` starts a New Climb and checks the card shows while ticks advance, then goes.
- `hud-end-card` walks to the crown of `?world=proving-gate` and checks the card's time against `run.finishedAt`, the best mark, the dot count, that an early input is ignored and a late one returns to the title. The card fades in 1.3 s after the finish, so its screenshot is taken after the lock.
- `hud-end-card-tap` (iphone-13, pixel-7) taps the end card after its lock and checks the app ends on `title`, not on the New Climb screen under the finger.
- `hud-safe-area` checks the meter, timer and pause button stay on screen and clear of each other.

## Driving it

`node scripts/drive.mjs <scenario> --port <port> --device <desktop|iphone-13|pixel-7>`. `hud-timer` takes about 70 seconds.
