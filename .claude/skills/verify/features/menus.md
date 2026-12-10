# Menus, settings, and pause

The page opens on a wordless title screen over the live world. The menus are a DOM overlay (`#menu`) of icon buttons and fill-only sliders, with an `aria-label` on each control and no text on screen. `getState().app` is the screen: `title`, `newClimb`, `playing`, `paused`, or `settings`. The sim steps only in `playing`, so `tick` holds still on every other screen while the world keeps drawing.

## Behavior

- Title: New Climb (sprout) and Settings (gear). New Climb opens Normal (lit lantern) and Gamer (lantern and hourglass), side by side as cards with the mode's name under the icon, and Back. Those two names are the one place the operator allows words (`CAPTIONS` in `scripts/lib/wordless.mjs`).
- Pause: Resume, Restart, Settings, Quit. Escape or P opens it while playing, as does the pause button at the column's top-left on touch screens and a hidden tab. Restart returns Umbo to the last lit lantern, or the spawn before one is lit. Quit returns to the title, and writes the save first in Normal with a lantern lit. The title offers Continue while a save exists.
- Settings: music and sound effects volume, graphics quality (Auto, Low, High), and on touch screens the touch button size and opacity. Sliders step in tenths. A quality pick saves and reloads the page. Settings live in `localStorage` under `climb.settings.v1` and show in `getState().settings`.
- Controls (keyboard devices only, a row in Settings; `getState().app` is `controls`): each action's icon and exactly its default key caps (Jump holds Space, Up, W and Z, Dash holds X and J), with no spare slot to add a key, in `settings.bindings`. A saved list longer than the default is cut to its first keys and a shorter one resets that action. Each slot's `aria-label` names the action and key (`Jump: Space`). Select a slot and press a key to rebind it: the slot gets `aria-pressed="true"`, Escape cancels, a key another action holds swaps, and a polite live region (`.menu-live`) announces the wait and the swap. The reset button restores the defaults. Escape always pauses and backs out, and Enter, the arrows, WASD, Space, and Z always navigate menus.
- Keys: arrows or WASD move the focus ring, Space, Z, or Enter confirm, and Escape or the pause key (P by default) go back. A key a menu takes never reaches the game, so the press that confirms Resume is not a jump.

## Harness

The harness adds `?play` on every navigation, so scenarios not about the menus start in play. A scenario function with `title = true` opens on the title instead. `checkWordless(page)` in `scripts/lib/wordless.mjs` walks every visible element under `#menu` and `.menu-pause` and fails on any text node other than a whole `.menu-caption` word in `CAPTIONS` or `::before` or `::after` content with a letter in any script, or when nothing is visible. Every menu scenario runs it.

## Scenarios

Run each on `desktop`, `iphone-13`, and `pixel-7` unless noted.

- `menu-title`: saves `title-<device>.png`. Passes when the title shows, `wordless` passes, and `tick` is 0 across a second. It then plants the word `Play` in the panel and passes only when `checkWordless` fails on it (`leverCatches`).
- `menu-start`: Space on New Climb, then a 250 ms Space on Normal. Passes when the state is `playing` and Umbo never leaves the ground in the 1.2 s after the press.
- `menu-modes`: on New Climb, passes when the cards read `Normal` and `Gamer` at 14 px or more inside their buttons, `wordless` passes and still catches a planted caption, and four starts (Normal by mouse or tap, Gamer by keyboard, Gamer by mouse or tap, Normal by keyboard) each reach `playing` with `run.mode` matching. Saves `new-climb-normal-focused-<device>.png` and `new-climb-gamer-focused-<device>.png`.
- `menu-pause`: hold Left, Escape, wait 2 s, Escape. Passes when `tick` and the player hold still while paused, the player walks on after resume with Left still held, and stops when Left comes up.
- `menu-pause-touch` (phones): passes when the pause button sits inside the safe area, at least 44 px, clear of `#meter`, and a tap pauses. Saves `playing-<device>.png` and `pause-<device>.png`.
- `menu-hide`: hides the tab while playing. Passes when the state is `paused` when the tab shows again and `tick` stays put.
- `menu-volume`: music to 0 and sound effects to 0.3 by keyboard, then reload. Passes when both survive. Saves `settings-<device>.png`.
- `menu-quality`: picks Low in Settings. Passes when the page reloads with `getState().quality` and `settings.quality` both `low`.
- `menu-keyboard`: walks every screen with the keyboard only. Passes when every control is reached with a focus ring, Escape backs out of each screen, Back from Settings lands on the Settings button, and Restart and Quit work.
- `menu-touch-settings` (phones): taps the size slider's top end and the opacity slider's bottom end. Passes when Jump grows 1.5 times, Jump and the stick show at 0.2 opacity while Settings is open, and the panel sits above the touch zone.
- `controls-rebind`: on desktop, rebinds Jump to K in Controls, checks Escape cancels a pending rebind, and passes when K jumps in play, Space no longer does, and the binding survives a reload. On phones it passes when Settings has no Controls row. Key caps pass `checkWordless` only as `.menu-keycap` whose text equals the cap the game prints for its `data-code`. It also checks that the four Jump caps fit the panel, that Dash shows `KeyX` and `KeyJ`, and that no `: empty` slot exists.
- `power-card` and `power-card-glide`: open the proving world with `?card` (the harness adds `?nocard` everywhere else, so a scripted climb past a shrine keeps stepping), walk into the shrine, and pass when `getState().app` is `learning` with `tick` still, the card shows the live keys as `.menu-keycap` caps (the first two: `KeyX KeyJ` for dash, `Space ArrowUp` for glide) or the on-screen button on phones, `checkWordless` passes over `.power-card`, and the window and the plate sit on screen, and a press of the power's key (a tap on the window on a phone) closes it without acting. `power-card` then dashes. Saves `power-card-<device>.png` and `power-card-glide-<device>.png`.

## Ability card

A power's unlock pauses the climb (`app` is `learning`, which never steps the sim) and opens a card over a dimmed world. Live Umbo stays where he is, dimmed with the rest. Under a shrine cap, the card's `.power-window` is a hole in the dim, and the stage's renderer draws a little stage into it (`drawInset`): a ledge of the game's rock with Umbo's own rig, larger than in play, playing the move in a throwaway animator. A plate in the shrine's colours carries the keys. Glide shows a hold bar, dash shows a tap. It shows once per new climb, in Normal and Gamer alike, and not in a debug replay. The power's key, Escape, or a tap on the card closes it, and the press is spent on the card.

