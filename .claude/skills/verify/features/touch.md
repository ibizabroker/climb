# Touch controls

On a coarse-pointer device the bottom touch zone holds a floating horizontal thumbstick on the left and a Jump button on the right. Desktop shows neither.

## Behavior

- The stick region is the dashed pill at the bottom-left (`[data-stick]`). The base appears where a thumb lands inside it, and the knob follows the thumb horizontally, clamped to the base radius.
- The stick holds `left` or `right` through the shared intents, at full run speed, with hysteresis (`src/input/stick.ts`). A direction starts past 50 percent of the radius (between 18 and 24 CSS px, so a bigger touch size does not ask for a longer push) and lets go inside 30 percent (at least 10 CSS px). A thumb landing within that distance of the screen's left edge is measured from a point moved in from the edge, so a full push left still fits on screen. A thumb that drifts across the centre does not flip; flipping needs a full push to the other side. Inside the engage distance, with nothing held, nothing moves.
- A direction flip is two pushes, not a crossing: the thumb must travel from the held side's release distance to the other side's engage distance (about 51 px on the target phones), and a corrective flick under the engage distance (about 21 to 23 px) does not register. Opposite directions never overlap, and a short wobble across the centre holds nothing new.
- Menus (pause, restart, Continue) release the held direction while the thumb stays down. Pushing past the engage distance again steers; the thumb need not return to the centre first. Lift, `pointercancel`, `lostpointercapture`, blur, and page hide release it.
- The stick and Jump track their own `pointerId`, so two thumbs work at once.
- The stick region and Jump keep a 16 px gap, stay inside the safe-area insets, and follow the Settings menu's touch size and opacity.

## Scenarios

Run each on `pixel-7`. On `iphone-13` the CDP scenarios use in-page pointer events, because WebKit has no CDP touch. The recipes marked Chromium only need `pixel-7`.

- `touch-layout`: stick bottom-left, Jump bottom-right, 16 px gap, and Dash not shown, because the test tower has no dash shrine.
- `touch-stick-drag`: drag right, drag left, pull far past the base each way, release. Passes when the knob follows and sits at the base radius when overshot, `vel.x` equals the running `tuning.runSpeed` in both directions, and the player stops within `runSpeed / (runAcceleration / 120)` steps plus 6 of the lift. `stepsToStop` counts from the tick read just before the lift, with the player at full speed, so it is not 0.
- `touch-stick-deadzone`: drag 0.2 of the radius right, then left, without lifting. Passes when the knob moves by that much each way, the player's peak `|vel.x|` over 60 steps is 0 both times, and a drag to the usual push distance then reaches full run speed, so a stuck knob cannot pass.
- `touch-stick-drift`: drag up to 15 CSS px either side of the landing point, without lifting. Passes when the player's peak `|vel.x|` is 0, a push left to the usual distance reaches full run speed, easing back to 0.4 of the radius keeps full speed, and a small drift past the centre does not turn the player right. It runs left because the right wall is 3 tiles from the spawn.
- `touch-stick-edge`: land 18 px from the screen's left edge, inside the stick region, and drag to x 0 without lifting, at touch size 1 and 1.5 (the lane reloads with each). Passes when the player reaches full run speed left both times.
- `touch-second-thumb`: thumb A holds left at full speed, thumb B lands in the stick region. Passes when B changes neither `vel.x` (held at `-runSpeed` for 60 steps) nor the knob, A's lift stops the player and clears the stick's `active` class, and B's next moves start a new stick that steers left and then right. It runs left because the right wall is 3 tiles from the spawn.
- `touch-slide`: drag left, then across the centre to the right without lifting.
- `touch-stick-jump`: stick left and Jump together, then lift Jump while the stick stays held.
- `touch-edge-landing`: a thumb that slides into the stick region or onto Jump starts it, and a touch that starts in the game area does not.
- `touch-short-jump`, `touch-full-jump` (Chromium only): stick right plus a 30 ms or held Jump.
- `touch-fuzz` (Chromium only): 60 seconds of random touches on the stick and Jump. After the final lift it passes only when the page never zoomed or scrolled, the loop still runs, `vel.x` reaches 0, neither control shows `active`, and after a respawn on open ground the player stays still and grounded for 60 steps, so no direction stays held, and then a fresh 30 ms Jump tap, stamped 300 ms ahead of the page clock (exit 3, inconclusive, only if the page hears it late and every other check passed, so a real break still exits 1), reaches under 75 percent of the full jump apex, so no Jump press stays held (a stuck hold would make the tap a full jump).
- `touch-safe-area` (Chromium only) emulates notch insets and passes when the stick, Jump, and the height meter (`#meter`) all sit inside them.
- `touch-wall-climb`, `touch-latency`, `touch-scale-fit` (Chromium only), `touch-panel-clear`. The touch buttons' size and opacity live in the Settings menu, which `menu-touch-settings` drives (see `menus.md`).
- `touch-desktop` runs on `desktop` and passes when no control shows.

`touch-latency` passes when the handler-to-step p95 is at most 25 ms.
