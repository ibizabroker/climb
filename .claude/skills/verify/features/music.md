# Music

Biome 1's score is generative and ships no audio files. `src/audio/music.ts` is pure: `notesIn(time, streams, seed)` returns the notes of one 200 ms window, `retune` and `soundingAt` keep a key's outgoing streams playing for the 4 second fade, and `musicKeyAt(sections, y, held)` picks the key from the player's section through `SECTION_MUSIC`, holding the current key until the player is `KEY_MARGIN` tiles past its edge. `src/audio/score.ts` plays them: a two-oscillator pad on the root, plucks, a second voice, and the gauntlet's bass pulse, all through the music reverb. A new key cross-fades its streams over 4 seconds: the outgoing streams keep playing notes while their gain falls. `src/audio/ambience.ts` adds wind and cave noise on the sound effects bus, windier higher up.

`src/audio/ascent.ts` gates the section chime: it rings on the first entry into each section in a run, and only at a new high, so falls, respawns and hops on a seam stay quiet.

Biome 1 has no beat. Biomes 2 and 3 add line streams, which repeat a pattern on the beat (100 beats a minute, then 128): a heartbeat, then a driving bass, then kick and ostinato, then hats and drums. Biome 3 adds a sixteenth-note rush, a horn line and, for the last 40 tiles under the crown, a drum roll, while its muffle opens from 1500 Hz to 12 kHz. The gate drops to the heartbeat, and the crown's touch cuts to the ending's silence.

The score plays from New Climb until Quit, pause included. The title plays only the ambience. A `died` or `powerUnlocked` event ducks the music 6 dB for half a second. The music volume in Settings sets the music bus.

## State

`window.__climb.audio()` adds `music` (the key playing, or `null`), `notes` (score notes scheduled since boot), `live` (score notes scheduled or sounding now; they do not use the cue voice pool, so `voices` does not count them), `streams` (per stream `{ gain, live }`, or `null` with no score), `buses` (`master`, `music`, `sfx` gains), and `duck` (1 when not ducked).

## Scenarios

Run each on `desktop`, `iphone-13`, and `pixel-7` unless noted.

- `music-climb`: unlock in play, wait out the fade-in, then sample every frame for 20 seconds. Passes when `music` is `climb`, `rms` never drops to 0.005, `live` stays under 16, and notes were scheduled.
- `music-title`: unlock on the title. Passes when the title has no key and no notes but the ambience is audible, New Climb starts `climb`, pause keeps it, and Quit returns to the title with no key.
- `music-volume`: set music to 0 in Settings from the title, start a climb, and jump. Passes when the music bus reads 0, the sound effects bus does not, the jump cue played, and the score still keeps time.
- `music-sections`: on `?world=biome-1`, place Umbo on a ledge in each key's span through `loadReplay`. Waits out the fade in the gauntlet. Passes when `music` reads `floor`, `climb`, `gauntlet`, and `crown` in turn, the gauntlet's four streams sit at gain 1 and each shows a live voice in some snapshot within 2 s (voice and pulse are sparse), the `run` stream's gain is mid-fade 800 ms into the crown while notes keep coming, and once the fade ends its gain is 0 and no notes come. Saves `music-key-<key>-<device>.png`.
- `music-duck`: unlock, then the `fall-death` scenario. Passes when that scenario passes, `duck` fell below 0.55, and it is back at 1 a second after the respawn.
- `music-record`: desktop only. Records 30 seconds of the speakers' input with `MediaRecorder` while moving through the four keys with a few jumps, and saves `music.webm` in `--out` for the operator to listen to.

## Gotchas

- Biome 1 is still placeholder ledges. `SECTION_MUSIC` keys sections by chunk id, and the crown starts 110 tiles above the bottom of `e-crown`. M3-15 retunes it against the assembled climb.
- A tab under heavy load can starve `fall-death` of the black frames it needs, and then `music-duck` reports inconclusive. Rerun it.
- Measure the score's loudness from `music.webm` with `ffmpeg -i music.webm -af volumedetect -f null -`. The analyser `rms` is a single 2048-sample window.
