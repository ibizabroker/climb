# Crumbling platforms

A crumbler is a ledge marked with pale cracks. Standing on it, or wall-sliding against its side, makes it shake. It drops 0.45 seconds (54 steps) after that starts and stops being solid. 3 seconds (360 steps) after it dropped it grows back, as soon as Umbo's body is not inside it. A death restores every crumbler. `src/sim/crumble.ts` owns the rules and `src/render/crumblers.ts` draws them. Crumblers are terrain pieces, so they are not in the static field.

## Sub-features

- `crumble-fall` stands on the ledge and measures the steps from landing to the fall.
- `crumble-back` waits below the fallen ledge, then stands on it again.
- `crumble-wall` slides down the face of the pillar of one-row crumblers.
- `crumble-states` photographs the ledge at rest, shaking, falling, gone, growing back, and standing again.
- `crumble-record` records a run in the debug panel and replays it with the button and with `loadReplay`.
- `crumble-replay` plays `scripts/replays/proving-crumble-drop.json` and compares its end with the golden.

## How to get to it (user POV)

- Open `http://localhost:<port>/?world=proving-crumble&play`. A cracked ledge hangs 3 tiles up to the right of the spawn, and a pillar of seven crumbler rows stands at the right.
- Hop onto the ledge and stand still. It trembles, drops, and Umbo falls to the floor. Three seconds later it fades back in.
- Jump into the pillar's face and hold right. The row beside Umbo trembles and drops.

## What to read

- `getState().events` holds `crumbleStarted`, `crumbled`, and `restored`, each with a `crumbler` index (bottom row first). Their ticks give the timing. The run summary does not list crumbler states.
- Not every tick has a frame. Read the player at the last frame at or before a tick, as `sampleBy` in `scripts/lib/crumble.mjs` does.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

Run each on `desktop`, `iphone-13`, and `pixel-7` with `node scripts/drive.mjs <scenario> --port <port> --device <device> --out <dir>`. Each passes when its `checks` are all `true`.

- **Fall.** `crumble-fall`. `stepsToFall` is 54, within 1, and the player stood on the ledge until then.
- **Return.** `crumble-back`. `stepsGone` is 360, within 1, the player was below the ledge when it returned, and a second stand holds on it.
- **Wall slide.** `crumble-wall`. `slideStarted` equals `startedAt`, and the crumbler is a pillar row.
- **States.** `crumble-states`. Each `caught` entry is `true`, so each screenshot fell inside its state, and each neighbouring pair differs. Open `crumble-<state>-<device>.png`: the rest shot shows two pale cracks on a dark ledge, the shaking shot shows it offset, the falling shot shows it tilted and fading above the floor, the gone shot shows an empty gap, and the growing shot shows a faint ledge.
- **Record and replay.** `crumble-record`. The recording, the replay button, and `loadReplay` end at the same player, and each play shows one fall.
- **Golden.** `crumble-replay`. `drift` is `[]`.
- **Units.** `npm test` runs `src/sim/crumble.test.ts` and `src/render/crumblers.test.ts`, and the replay goldens include `proving-crumble-drop`.

## Gotchas

- `crumble-states` shoots a clip around the ledge in real time. The shaking state lasts 0.45 seconds, so a host too loaded to screenshot in that time fails `caught.shaking`. Rerun it on an idle machine.
- A crumbler that Umbo overlaps stays gone past 3 seconds until he is out of it.
