# Films

Short wordless pre-rendered films play at the start or the end of a biome, never between. The table is `FILMS` in `src/films/films.ts`, keyed by slot (`biome1-start` to `biome3-end`); a slot with no entry plays nothing. Each film names its sources (MP4 first, then WebM), whether it `replacesScene` (the in-engine parting or ending), and `lockedFirstTime` (the first showing in a save cannot be skipped; every later one can, by holding any key or a finger for 0.9 s). `src/ui/film.ts` plays one in a black overlay the size of the game column.

`getState().app` is `film` while one plays, and the sim, the clock and the score stand still: `tick`, `run.step` and `clock` (steps across every biome) hold. `getState().film` gives the slot, the picture time, `paused`, `muted` and the source. A film that fails to load or stalls ends at once and the game goes on.

The files stand in `public/films/<slot>.mp4` and `.webm`, outside the JS bundle. `node scripts/films-placeholders.mjs` makes 3 s test clips there, and a `.gitignore` it writes keeps them out of git. Replace a clip by writing the real film over it and deleting its line from that `.gitignore`.

The harness adds `?nofilm` so other scenarios do not wait on a film. `?film` keeps them.

## Scenarios

- `film-gate` (desktop and iphone-13): on `?god`, flies to Biome 1's gate three times. Passes when the overlay is the column (9:16 and centered on a desktop, full width on a phone), `tick`, `run.step` and `clock` hold still through the end film and through Biome 2's start film (which is the page's first screen, before any step), a hidden tab pauses the film and shows it again with no step, a hold skips the second showing and not the first, and a climb whose film files are broken still crosses.
