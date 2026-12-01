# Run

A run is the whole state of one climb: the player, the fade after a death, the checkpoint, and what was lit, taken, or unlocked. One function, `stepRun`, advances it for live play and for a replay. A death fades the screen out for 400 ms, puts Umbo back at the checkpoint lantern or the spawn, and fades in for 200 ms.

## Sub-features

- `fall-death` plays the climb to the shaft top, then lets Umbo fall to his death with no input.
- `death-replay` plays the committed replay that dies and respawns, and compares its end with the golden.
- `record-death` records a run with a death in the debug panel and replays it twice.
- `tower-fuzz` mashes scripted input for 60 seconds and checks that no fade lasts longer than a fade out and a fade in.

## How to get to it (user POV)

- Climb the test tower to the top of the shaft at 169 tiles and walk off the edge. The fall is longer than 32 tiles, so it kills.
- The screen goes black, and Umbo stands at the spawn when it clears.

## What to read

- `getState().run` is `{ step, mode, phase, checkpoint, lit, powers, potion, finishedAt }`. `phase.kind` is `playing`, `dying`, or `arriving`, and `phase.steps` counts from 0 on the step that began it. `checkpoint` is a lantern id or null, and `lit` is a count.
- `getState().events` lists the run events of the last 120 steps as `{ tick, event }`, oldest first. Sample it every frame to catch every event of a long run, as `watchRun` in `scripts/lib/run.mjs` does.
- The curtain is the element `#fade`. Read its drawn `style.opacity`.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.
- The page shows the test tower, because a lane that names no world gets `world=test-tower` from `devQuery`. The game's own default world is `biome-1`.

- **Fall death.** Run `node scripts/drive.mjs fall-death --port <port> --device desktop`. It takes about 70 seconds. `fade.phases` is `["playing","dying","arriving","playing"]`, `fade.outSteps` is 48, `fade.curtainOff` is 0, so every sampled frame drew the curtain its phase calls for, `fade.curtainPeak` is 1, `fade.curtainAfter` is 0, and `respawn` equals the world's spawn. The curtain is black for two steps. When the host is so loaded that no frame drew on either, `fade.blackFrames` is 0 and the status is `inconclusive`.
- **Death replay.** Run `node scripts/drive.mjs death-replay --port <port> --device <device>`. It takes about 65 seconds. `drift` is `[]`: the end position and velocity equal the golden of `test-tower-death` to the bit. `deaths` and `respawns` are 1 and `longestFade` is at most 72.
- **Record and replay.** Run `node scripts/drive.mjs record-death --port <port> --device desktop`. It takes about 4 minutes, because it runs the same 63 seconds three times. Every entry of `checks` is `true`: the recording died once and respawned once, the file is version 2 with six-number rows, and Replay last and `loadReplay` both end where the recording ended.
- **Fuzz.** Run `node scripts/drive.mjs tower-fuzz --port <port> --device desktop`. `longestFade` is at most 72 and `framesInsideSolid` is 0.

## Replays of other worlds

`loadReplay` throws when the replay names another world than the page shows. Open the page with `?world=<id>` first.
