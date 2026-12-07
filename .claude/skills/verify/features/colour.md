# Biome 1 colour

Biome 1's look by height: the four teal bands in `BIOME_1_BANDS` (`src/render/bands.ts`), the spawn's light well and haze pocket (`src/render/atmosphere.ts`, dimmer on phones through `columnFill`), and the thorn rims (`src/render/thorns.ts`).

## Sub-features

- `canopy-colour-tour` shows Biome 2's four bands, `BIOME_2_BANDS`, in the dev world `proving-canopy`, whose rests sit clear of every handover. `biome-2` shows the same bands, with each handover between two of its lanterns' resting views, except that the lantern at 121 rests in the first one. It stops at nine spots, bottom to top: `canopy-dusk-floor` and `canopy-dusk` (plum), `canopy-rose-low` and `canopy-rose`, `canopy-honey-low`, `canopy-honey` and `canopy-honey-high`, then `canopy-amber` and `canopy-amber-gate`. Each rest has a lantern, a thorn bed, a potion and a seed. It saves the same shots and prints the same `reads` as `colour-tour`.
- `colour-tour` stops at seven spots, bottom to top: `floor` (`a-floor:0`), `hollow` (`b-hollow:0`), `shrine` (`c-shrine:1`), `roots` (`d-roots:1`), `crown-base` (`e-crown:0`), `crown-lantern` (`e-crown:5`), and `crown`, which plays `biome-1-e-crown-clear.json` to its end at the top, where the feet rest near tile 834. It hides the HUD, the touch overlays and the climb's title and end cards, and saves `<spot>-<device>.png` at each.

## How to get to it (user POV)

- Open `?world=biome-1&start=<lantern id>` on the dev server. Climb to see each band hand over to the next between lanterns.
- Open `?world=proving-canopy&start=proving-canopy:<n>` for Biome 2's bands, with `n` from 0 at the floor to 8 under the gate.

## What to read

- Each spot's JSON `reads` gives the median colour of open air and of the ledges' fill, and four WCAG contrast ratios, each the first named over the second, so below 1 means the first is darker. Every sample is pooled over six frames, 230 ms apart. Each frame's state and pixels come from the same rendered frame: the tour reads the camera before and after each screenshot and retakes it if the camera moved.
- `airOverFill` and `darkAirOverFill` are the median and the darkest tenth of the open air against the median ledge fill, sampled on a half-tile grid of the column from `getState().world`: the ledges' read.
- The thorn reads sample each spine the thorns mesh draws, from `spines` in `src/render/thorns.ts`, loaded through the dev server. `rimOverAir` is the spines' rims against the air: each rim site reads the brightest of three points just inside a lit side. `airOverSpine` is the air against the spines' dark bodies. `spineHits` is the share of body samples darker than the darkest tenth of the air, and is 1 when the samples land on the spines.

## Driving it with drive.mjs

```
node scripts/drive.mjs colour-tour --port 5180 --device desktop --out /tmp/colour
node scripts/drive.mjs canopy-colour-tour --port 5180 --device desktop --out /tmp/colour
```

Each passes when at every spot even the darkest tenth of the air is brighter than the ledges (`darkAirOverFill` above 1). On phones the `floor` spot varies by about 0.3 in `airOverFill` between runs, from the haze pocket's drifting noise. The other spots agree within about 0.1. Compare palettes by running it before and after a change, on `desktop`, `iphone-13`, and `pixel-7`, and comparing the shots and `reads` spot by spot.
