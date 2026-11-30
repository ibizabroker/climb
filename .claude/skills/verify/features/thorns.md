# Thorns

Thorns are dark chitin spines that grow from the nearest solid face. They are not solid. A body that overlaps a thorn rectangle shrunk by 0.15 tiles on every side dies with `cause: 'thorns'`, fades out, and respawns like any death. The spines draw as one mesh named `thorns`, near-black with a thin rim in the height band's glow colour.

## Sub-features

- `thorns-walk` walks into the floor bed of `?world=proving-thorns`.
- `thorns-jump` jumps the same bed with a full jump.
- `thorns-look` screenshots the bed at low quality and measures what the thorns change.

## How to get to it (user POV)

- Open `http://localhost:<port>/?world=proving-thorns&play`. Walk right from the spawn into the bed, or jump it. More thorns hang under the ledge and grow from the right wall.

## What to read

- `getState().events` holds `{ tick, event }`. A thorn death is `event.kind === 'died'` with `event.cause === 'thorns'`.
- The meshes are reachable through the `SHADER_PROBE` init script, which `thorns-look` uses to hide the one named `thorns`.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

- **Walk.** Run `node scripts/drive.mjs thorns-walk --port <port> --device <device> --out <dir>`. `died.cause` is `thorns`, `deaths` is `["thorns"]`, and `pass` is true. Look at `thorns-walk-<device>.png`.
- **Jump.** Run `node scripts/drive.mjs thorns-jump --port <port> --device <device> --out <dir>`. `deaths` is 0 and `landedAt.x` is past the bed's right edge at 10.
- **Look.** Run `node scripts/drive.mjs thorns-look --port <port> --device <device> --out <dir>`. It loads at `quality=low`, takes `thorns-low-<device>.png`, hides the thorn mesh, takes a second shot, and counts pixels in the bed's rectangle that differ by at least 40 in some channel. `share` is at least 0.03. Open the PNG and judge it: the spines must read as dangerous with no words.

## Gotchas

- The measure compares against the same frame with the thorns hidden, so drifting moths or mist can add a few changed pixels. The threshold sits far above that.
- The fatal box is inset 0.15 tiles, so a graze that looks safe is safe. A merged bed of adjacent tiles is inset once, at its outer edge.
