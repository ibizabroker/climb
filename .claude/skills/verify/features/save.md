# Save and modes

A normal climb saves at each lit lantern under `climb.save.v1`, and the title offers Continue (a play icon above New Climb) only when the save is valid for the world. Hardcore never writes a save. Best times live in `climb.best.v1`, written when `biomeFinished` fires, which also clears the normal-mode save, so the title offers no Continue to a finished climb (quit or pagehide on the end card writes none back). Pause Restart returns a normal run to its last lantern with no death, and restarts a hardcore run from step 0.

## Sub-features

- `save-continue` lights the lower lantern of `?world=proving-lanterns`, reloads, and continues at it.
- `save-corrupt` stores five unusable saves and checks the title shows no Continue.
- `save-hardcore` lights nothing in hardcore and checks no save exists.
- `save-restart` checks Restart per mode.
- `save-dash` earns the dash in `?world=proving-dash`, saves at the lantern after it, and continues with the dash (the Dash button on phones).
- `save-title-wordless` runs `wordless` on the title with and without a save.

## Driving it

`node scripts/drive.mjs <scenario> --port <port> --device <desktop|iphone-13|pixel-7>`. Read `getState().run` and `localStorage`.
