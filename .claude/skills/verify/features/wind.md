# Wind

Wind is steady sideways air in zones marked by `<` and `>` tiles, which merge into rectangles in `world.entities.winds`, each with the `side` it blows. It has no cycle and no state. On each step, after the player moves, `stepWind` in `src/sim/wind.ts` moves an airborne body whose centre is in a zone by `side * WIND_DRIFT / 120` tiles (`WIND_DRIFT` is 5 tiles per second), collided against the solids that stand that step, crumblers and hidden platforms included. It leaves the velocity alone, so the drift stops the step the body leaves the zone. A grounded, wall-sliding or dashing body is not moved, so the dash answers a headwind.

The zones draw as thin streaks in the height band's glow, never mint (`src/render/wind.ts`). Each streak is thickest and brightest at its head, which leads the way the zone blows, and runs at about the drift, so a still frame and a moving one both show the side.

## Sub-features

- `wind-replays` plays `proving-wind-tailwind`, `proving-wind-feather` and `proving-wind-headwind` in the page and checks each ends at its golden, to the bit.
- `wind-read` opens each room of `proving-wind` with Umbo standing before its gap, screenshots it, and checks the streaks carry no mint and move the way the zone blows.

## How to get to it (user POV)

Open `?world=proving-wind`. It has three rooms, each a floor of its own, and none leads to the next.

- The bottom room, from the spawn: a gap one tile too wide for a jump, with a tailwind blowing right over it and a floor under it.
- `&start=proving-wind:0`: a Feather pod beside the lantern, then a wide pit over thorns under a low ceiling, with a tailwind blowing left. Only Feather in the tailwind crosses it.
- `&start=proving-wind:1`: the dash shrine beside the lantern, then a gap over thorns that a jump crosses in still air, with a headwind blowing left. Only a jump and a dash cross it.

## What to read

- `getState().world.entities.winds` lists each zone as `{ rect, side }`.
- `getState().player.pos.x` moves by about 0.042 tiles per airborne step in a zone, beyond what the velocity explains.

## Driving it with drive.mjs

Preconditions: `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=proving-wind` itself.

- **Replays.** Run `node scripts/drive.mjs wind-replays --port <port> --device <desktop|pixel-7>`. Every entry of `results` has an empty `drift` and `pass: true`.
- **Read before the jump.** Run `node scripts/drive.mjs wind-read --port <port> --device <device>`, on `iphone-13` at least. For each room, `checks.standing`, `checks.noMint` and `checks.movesWithTheWind` are true: `zone.shift`, in CSS pixels over three 16 ms frames, has the zone's sign and lies within half and one and a half times `expectedShift`. Look at `wind-read-<room>-<device>.png`: every streak's bright, wide end points the way that room's zone blows.

## Proofs outside the page

- `src/sim/wind.test.ts` holds the drift, the modes it skips, the crumbler it stops at, that a jump through a zone lands exactly the drift times its airborne steps ahead or behind, that a wind blowing a body off either wall keeps the coyote grace of a wall-jump even when the body leaves the zone mid-grace, and that a Wisp press looks ahead with the drift.
- `src/level/proving/wind.test.ts` tries every jump script in each room, with the wind and without it, and with and without the pod.
- `npm run level:fairness -- proving-wind-<tailwind|feather|headwind>` passes each replay's window and rhythm bars. `npm run level:route -- scripts/routes/proving-wind-<name>.json --fair` writes each replay byte for byte.
