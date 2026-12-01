# Biome 1 colour

Biome 1's look by height: the four teal bands in `BIOME_1_BANDS` (`src/render/bands.ts`), the spawn's light well and haze pocket (`src/render/atmosphere.ts`), and the thorn rims (`src/render/thorns.ts`).

## Sub-features

- `colour-tour` stops at seven spots, bottom to top: `floor` (`a-floor:0`), `hollow` (`b-hollow:0`), `shrine` (`c-shrine:1`), `roots` (`d-roots:1`), `crown-base` (`e-crown:0`), `crown-lantern` (`e-crown:2`), and `crown`, which plays `biome-1-e-crown-clear.json` until the feet reach tile 686. It hides the HUD and touch overlays and saves `<spot>-<device>.png` at each.

## How to get to it (user POV)

- Open `?world=biome-1&start=<lantern id>` on the dev server. Climb to see each band hand over to the next between lanterns.

## What to read

- Each spot's JSON `reads` gives the median colour of open air and of the ledges' fill, sampled on a half-tile grid of the column from `getState().world` and pooled over six frames at a resting spot, and three WCAG contrast ratios. `airOverFill` and `darkAirOverFill` are the median and darkest tenth of the air against the fill: the ledges' read. `thornOverAir` is the brightest tenth of the thorn beds, their rims, against the air. `airOverThorn` is the air against the beds' median, their silhouette.
- The `crown` spot is still climbing, so it reads one frame and varies more between runs than the resting spots.

## Driving it with drive.mjs

```
node scripts/drive.mjs colour-tour --port 5180 --device desktop --out /tmp/colour
```

It passes when every spot's air is brighter than the ledges. Compare palettes by running it before and after a change, on `desktop`, `iphone-13`, and `pixel-7`, and comparing the shots and `reads` spot by spot.
