# Biome 1, the whole climb

Biome 1 is the default world: a page opened with no `?world=` climbs it. Its five sections stack from the root floor at tile 0 to the crown shrine at tile 834, and `scripts/replays/biome-1-clear.json` climbs all of them from a new climb's spawn in 23,790 steps, 198.25 seconds, with no death (the crown at 197.39), earning the dash at the shrine near 338. `biome-1-gamer.json` holds the same inputs as a gamer run. Drive lanes that name no world still open the test tower, because `openPage` adds `world=test-tower` (`devQuery` in `scripts/lib/browser.mjs`).

## Sub-features

- `biome-clear` plays the full clear through the debug replay, screenshots each 50 tiles as the feet first reach them (`biome-1-<height>-<device>.png`), and checks the body never leaves the camera's view, the finish equals the sim's to the bit, and the end card shows the replay's time.
- `biome-gamer-best` starts Gamer from the title of the default world and feeds the gamer replay's inputs through `scriptInput`, scheduled before the last Enter so step 0 of the script is step 0 of the run. A debug replay keeps no best time, so this live run is what proves the end card's time and the stored best.
- `biome-continue` starts a fresh Normal climb, lights the first lantern, reloads, and continues at that lantern.
- `biome-fuzz` feeds five minutes of seeded random input from the spawn and samples every frame for a body inside rock and the audio voice count.
- `biome-wordless` checks the title, play, pause, settings, and the end card for letters.

## Driving it with drive.mjs

- **Clear.** Run `node scripts/drive.mjs biome-clear --port <port> --device <device>`. `checks` all read true. Read every `biome-1-<height>-<device>.png`: teal at every height, the ledges darkest, Umbo readable.
- **Gamer best.** Run `node scripts/drive.mjs biome-gamer-best --port <port> --device desktop`. `time` reads `3:13.1` and `bests.times['biome-1/gamer']` is 23182.
- **Rebuild the replays.** Run `npm run level:route -- scripts/routes/biome-1-clear.json --out scripts/replays/biome-1-clear.json --gamer scripts/replays/biome-1-gamer.json`, then `npm run replays:update`. It fails when a section's replay no longer plays through from its entry ledge.
