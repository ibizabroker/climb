# Potions

Four potion pods change how Umbo climbs for a few seconds. Feather (8 s) scales gravity by 0.45 and fall speed by 0.5. Ember (6 s) stops the wall slide, so Umbo clings. Wisp (8 s, or until used) gives one extra jump in the air. Lumen (10 s) makes the hidden platforms solid and visible. They blink for its last 1.5 s, and one Umbo stands on when it ends stays solid until he leaves it. A new potion replaces the active one. A taken pod comes back 3 s after its effect ends, and on a respawn. Seeds are taken on touch and stay taken through a death.

## Sub-features

- `potion-feather` takes Feather and measures the apex of a full jump.
- `potion-ember` takes Ember against the left wall and holds into it.
- `potion-wisp` takes Wisp and presses jump twice in the air.
- `potion-lumen` takes Lumen, lands on the hidden ledge, waits on it past the end, walks off, and jumps through it from below.
- `potion-return` spends Wisp and times its pod's return.
- `potion-seed` walks over the seed into the shaft, dies, and respawns.
- `potion-replays` plays the four proving replays and compares each end with its golden.

## How to get to it (user POV)

- Open `?world=proving-potions`. The floor has, left to right, Ember against the wall, the spawn, Feather, Wisp, and Lumen, each floating one tile up, so walking takes none and a jump under one takes it. The hidden ledge is over the right end, a seed lies on the floor past Lumen, and the shaft at the right end drops past the fall limit.

## What to read

- `getState().run.potion` is `{ kind, stepsLeft }` or null. `run.potionSpots` lists each pod's state in the world's order: `ready`, `taken` (its potion is active), or `returning` with `steps`. `run.seeds` counts taken seeds.
- `getState().events` holds `potionTaken { potion }`, `potionEnding`, `potionEnded`, and `seedTaken { seed }`. Sample it every frame for a long run, as `watch` in `scripts/lib/potions.mjs` does.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`. Each scenario opens `?world=proving-potions` itself.

Run each with `node scripts/drive.mjs <scenario> --port <port> --device <desktop|iphone-13|pixel-7>`.

- **Feather.** `potion-feather`. `taken` is `["feather"]` and `apex` is within 0.1 tiles of `derived`, the jump velocity squared over twice 0.45 gravity (9.18 against 9.26 at default tuning).
- **Ember.** `potion-ember`. `held` is at least 240 steps of wall slide and `slid` is under 0.05 tiles.
- **Wisp.** `potion-wisp`. `jumps` has two ticks, and `ended` is the second: the air jump spends the potion and a third press does nothing.
- **Lumen.** `potion-lumen`. `standing` is grounded at y 38 with Lumen active, `ended` has one tick, and `apexAfter` is above 38, so a jump from `under` the ledge passes through once Lumen is gone. Look at `lumen-off.png`, `lumen-on.png`, and `lumen-after.png`: the ledge over the right end shows only in `lumen-on.png`.
- **Return.** `potion-return`. `returnedAfter` is 360 steps within `frameSteps`.
- **Seed.** `potion-seed`. `kinds` is `["seedTaken","died","respawned"]` and `seeds` is 1.
- **Replays.** `potion-replays`. Every entry of `drift` is empty.
