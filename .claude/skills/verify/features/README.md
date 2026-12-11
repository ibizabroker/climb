# Climb verification map

This directory is the maintained source for verifying the user-facing behavior of Climb. Read the index, then use the matching feature file as the recipe.

## Baseline preconditions

- Run `.claude/skills/verify/dev.sh start <port>` with a port you own, and `dev.sh doctor <port>` must print `ok`.
- Run `npm ci && npx playwright install chromium webkit` once per checkout.
- Never drive a server this run did not start.
- Settings persist in `localStorage` under `climb.settings.v1`. Each drive run opens a fresh browser context, so nothing carries between runs.

## Driving conventions

- Deliver input only through `node scripts/drive.mjs <scenario> --port <port> --device <desktop|iphone-13|pixel-7>`.
- Read state only through `window.__climb.getState()` and `window.__climb.perf()`. `window.__climb.scriptInput()` feeds input by simulation step and sets no state.
- Treat every command as literal. Keep flag names unchanged.
- Run each recipe on all three devices unless the recipe says otherwise.

## Proof and skip reporting

- Proof is the scenario's JSON line plus its screenshot path.
- Record the feature ID and the device with every artifact.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped device as verified through another device.

## Features

- [portrait-column](portrait-column.md)
- [fixed-step-loop](fixed-step-loop.md)
- [movement](movement.md)
- [touch](touch.md)
- [umbo](umbo.md)
- [worlds](worlds.md)
- [audio](audio.md)
- [music](music.md)
- [menus](menus.md)
- [run](run.md)
- [thorns](thorns.md)
- [wind](wind.md)
- [lanterns](lanterns.md)
- [sparks](sparks.md)
- [save](save.md)
- [hud](hud.md)
- [crumble](crumble.md)
- [dash](dash.md)
- [glide](glide.md)
- [potions](potions.md)
- [biome-1-a](biome-1-a.md)
- [hollow](hollow.md)
- [c-shrine](c-shrine.md)
- [gate](gate.md)
- [d-roots](d-roots.md)
- [biome-1-e](biome-1-e.md)
- [colour](colour.md)
- [biome-1](biome-1.md)
- [biome-2](biome-2.md)
- [films](films.md)
