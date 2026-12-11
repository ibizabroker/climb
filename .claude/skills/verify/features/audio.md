# Audio

The game makes its sounds with Web Audio and ships no audio files. `src/audio/engine.ts` creates the `AudioContext` inside the first `pointerup`, `touchend`, or `keydown`, because iOS Safari starts audio only from a user gesture. Sound effects come from `runEvents` after each step through the cue table in `src/audio/cues.ts`. Audio reads the simulation and never feeds it.

## State

`window.__climb.audio()` returns `{ state, voices, cuesPlayed, rms }`. `state` is `none` before the first gesture, then the context's state. `voices` counts sounding voices, the wall-slide loop included, and never exceeds 16. `cuesPlayed` counts played cues by event kind. A cue that arrives while the context is not `running` does not play and does not count. `rms` is the master output's loudness at the moment of the call. `menuPlayed` counts the menu's `move`, `select` and `back` sounds the same way.

## Scenarios

Run each on `desktop`, `iphone-13`, and `pixel-7`. The gesture is a real `KeyM` press on desktop and a real touch near the top of the screen on phones, so the browser grants user activation.

- `audio-silent`: boot with no input. Passes when `state` is `none` or `suspended`.
- `audio-unlock`: one gesture, then 5 scripted jumps. Passes when `state` was silent before the gesture and is `running` after, exactly 5 `jumped` and 5 `landed` cues played, `rms` sampled every frame peaked above 0.01, and `voices` stayed at 16 or fewer.
- `audio-hidden`: unlock, hide the tab for 5 seconds with the harness's visibility emulation, then show it. Passes when `state` is `suspended` while hidden and `running` after.
- `audio-fuzz`: unlock, then 60 seconds of the seeded tower fuzz. Passes when `voices` sampled every frame never exceeds 16 and the console has no errors.
- `audio-replay`: unlock, then the `tower-replay` scenario. Passes when the replay ends where it does without audio and jump and landing cues played during it, so sound does not change the simulation.
- `audio-death`: unlock, then the `fall-death` scenario. Passes when that scenario passes and exactly one `died` and one `respawned` cue played.
- `audio-interrupted-slide`: unlock, slide on the left wall, suspend the context from the page (an iOS interruption), end the slide while suspended, resume, idle 3 seconds. It starts with the music at 0 and measures the ambience first. Passes when `voices` is 0 and `rms` is under the ambience plus 0.003. Before the fix it stayed at 1 voice and the hiss added about 0.008.
- `audio-placed-mid-air`: unlock, jump, and `loadReplay` an idle replay while falling. Passes when no `landed` cue plays in the next 300 ms.

## Gotchas

- Playwright's WebKit is not iOS Safari. Only the operator's phone proves the first-touch unlock and audio after the phone locks.
- A synthetic `dispatchEvent` gesture carries no user activation and never unlocks audio. Use Playwright's keyboard or touchscreen.
- Headless browsers play into a null sink, so `rms` from the analyser is the proof that sound left the engine.
