# Music

Biome 1's score is generative and ships no audio files. `src/audio/music.ts` is pure: `notesIn(time, key, seed)` returns the notes of one 200 ms window, and `musicKeyAt(sections, y)` picks the key from the player's section through `SECTION_MUSIC`. `src/audio/score.ts` plays them: a two-oscillator pad on the root, plucks, a second voice, and the gauntlet's bass pulse, all through the music reverb. A new key cross-fades its streams over 4 seconds. `src/audio/ambience.ts` adds wind and cave noise on the sound effects bus, windier higher up.

The score plays from New Climb until Quit, pause included. The title plays only the ambience. A `died` or `powerUnlocked` event ducks the music 6 dB for half a second. The music volume in Settings sets the music bus.

## State

`window.__climb.audio()` adds `music` (the key playing, or `null`), `notes` (score notes scheduled since boot), `buses` (`master`, `music`, `sfx` gains), and `duck` (1 when not ducked).

## Scenarios

Run each on `desktop`, `iphone-13`, and `pixel-7` unless noted.

- `music-climb`: unlock in play, wait out the fade-in, then sample every frame for 20 seconds. Passes when `music` is `climb`, `rms` never drops to 0.005, `voices` stays under 16, and notes were scheduled.
- `music-title`: unlock on the title. Passes when the title has no key and no notes but the ambience is audible, New Climb starts `climb`, pause keeps it, and Quit returns to the title with no key.
- `music-volume`: set music to 0 in Settings from the title, start a climb, and jump. Passes when the music bus reads 0, the sound effects bus does not, the jump cue played, and the score still keeps time.
- `music-sections`: on `?world=biome-1`, place Umbo on a ledge in each key's span through `loadReplay`. Passes when `music` reads `floor`, `climb`, `gauntlet`, and `crown` in turn. Saves `music-key-<key>-<device>.png`.
- `music-duck`: unlock, then the `fall-death` scenario. Passes when that scenario passes, `duck` fell below 0.55, and it is back at 1 a second after the respawn.
- `music-record`: desktop only. Records 30 seconds of the speakers' input with `MediaRecorder` while moving through the four keys with a few jumps, and saves `music.webm` in `--out` for the operator to listen to.

## Gotchas

- Biome 1 is still placeholder ledges. `SECTION_MUSIC` keys sections by chunk id, and the crown starts 110 tiles above the bottom of `e-crown`. M3-15 retunes it against the assembled climb.
- A tab under heavy load can starve `fall-death` of the black frames it needs, and then `music-duck` reports inconclusive. Rerun it.
- Measure the score's loudness from `music.webm` with `ffmpeg -i music.webm -af volumedetect -f null -`. The analyser `rms` is a single 2048-sample window.
