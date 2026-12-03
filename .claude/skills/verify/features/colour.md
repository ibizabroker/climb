# Biome 1 colour

Biome 1's look by height: the four teal bands in `BIOME_1_BANDS` (`src/render/bands.ts`), the spawn's light well and haze pocket (`src/render/atmosphere.ts`, dimmer on phones through `columnFill`), and the thorn rims (`src/render/thorns.ts`).

## Sub-features

- `colour-tour` stops at seven spots, bottom to top: `floor` (`a-floor:0`), `hollow` (`b-hollow:0`), `shrine` (`c-shrine:1`), `roots` (`d-roots:1`), `crown-base` (`e-crown:0`), `crown-lantern` (`e-crown:5`), and `crown`, which plays `biome-1-e-crown-clear.json` to its end at the top, where the feet rest near tile 834. It hides the HUD, the touch overlays and the climb's title and end cards, and saves `<spot>-<device>.png` at each.

## How to get to it (user POV)

- Open `?world=biome-1&start=<lantern id>` on the dev server. Climb to see each band hand over to the next between lanterns.

## What to read

- Each spot's JSON `reads` gives the median colour of open air and of the ledges' fill, and four WCAG contrast ratios, each the first named over the second, so below 1 means the first is darker. Every sample is pooled over six frames, 230 ms apart. Each frame's state and pixels come from the same rendered frame: the tour reads the camera before and after each screenshot and retakes it if the camera moved.
- `airOverFill` and `darkAirOverFill` are the median and the darkest tenth of the open air against the median ledge fill, sampled on a half-tile grid of the column from `getState().world`: the ledges' read.
- The thorn reads sample each spine the thorns mesh draws, from `spines` in `src/render/thorns.ts`, loaded through the dev server. `rimOverAir` is the spines' rims against the air: each rim site reads the brightest of three points just inside a lit side. `airOverSpine` is the air against the spines' dark bodies. `spineHits` is the share of body samples darker than the darkest tenth of the air, and is 1 when the samples land on the spines.

## Driving it with drive.mjs

```
node scripts/drive.mjs colour-tour --port 5180 --device desktop --out /tmp/colour
```

It passes when at every spot even the darkest tenth of the air is brighter than the ledges (`darkAirOverFill` above 1). On phones the `floor` spot varies by about 0.3 in `airOverFill` between runs, from the haze pocket's drifting noise. The other spots agree within about 0.1. Compare palettes by running it before and after a change, on `desktop`, `iphone-13`, and `pixel-7`, and comparing the shots and `reads` spot by spot.
