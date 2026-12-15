# Films

Short wordless pre-rendered films play at the start or the end of a biome, never between. The table is `FILMS` in `src/films/films.ts`, keyed by slot (`biome1-start` to `biome3-end`); a slot with no entry plays nothing. Each film names a tall source and a wide source (both MP4), whether it `replacesScene` (the in-engine parting or ending), and `lockedFirstTime` (the first showing in a save cannot be skipped; every later one can, by holding any key or a finger for 0.9 s). `src/ui/film.ts` plays one in a black overlay. A window at least as wide as it is high (`innerWidth >= innerHeight`) gets the wide cut, and the overlay fills the whole window with `object-fit: cover`. Any other window gets the tall cut in the game column. The cut is chosen when the film starts and a resize during the film keeps it, so a resize only changes how much the picture crops.

`getState().app` is `film` while one plays, and the sim, the clock and the score stand still: `tick`, `run.step` and `clock` (steps across every biome) hold. `getState().film` gives the slot, the picture time, `paused`, `muted` and the source. A film that fails to load or stalls ends at once and the game goes on.

Biome 1's and Biome 2's end films cross to the next biome: the screen stays black and the next page boots. Biome 3's end film replaces the ending scene and keeps its last picture, paused, under the crowned end card; a skip dips to black and lands on that picture. Closing the card takes the picture away with it. If the film cannot play, the screen clears, the ending scene plays, and the card shows over the scene.

The files stand in `public/films/tall/<slot>.mp4` (720x1280) and `public/films/wide/<slot>.mp4` (1920x1080), outside the JS bundle.

The harness adds `?nofilm` so other scenarios do not wait on a film. `?film` keeps them.

## Scenarios

- `film-gate` (desktop, iphone-13 and pixel-7): on `?god`, flies to Biome 1's gate three times. Passes when the overlay fills the window and plays the wide file on a desktop, also after the window grows to 2560x1080 mid-film, and covers the column and plays the tall file on a phone, `tick`, `run.step` and `clock` hold still through the end film and through Biome 2's start film (which is the page's first screen, before any step), a hidden tab pauses the film and shows it again with no step, a hold skips the second showing and not the first, and a climb whose film files are broken still crosses.
