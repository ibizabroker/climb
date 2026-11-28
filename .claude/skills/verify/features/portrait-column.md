# Portrait column

The canvas fills the whole viewport. The grey gameplay column is 18 world units wide and sits in the same place and size on every screen. Placeholder scenery (sky gradient and two leaf layers) fills everything outside the column. Tall screens show more of the tower up to 9:21, with scenery-only bars above and below beyond that. Gameplay drawing is clipped to the column, so the bars never show column fill or solids. Phones cannot zoom or scroll the page.

## Sub-features

- `column-fit` draws the column centered at 9:16 on desktop and across the full width on phones.
- `column-resize` keeps the aspect when the window changes shape.
- `column-ultrawide` keeps the column centered on a 2560x1080 window.
- `no-zoom` blocks pinch zoom and vertical scroll on touch devices.

## How to get to it (user POV)

- Open the dev server URL in a desktop browser.
- Open it on a phone in portrait.

## Driving it with drive.mjs

Preconditions:

- `dev.sh doctor <port>` prints `ok`.

- **Fit on desktop.** Run `node scripts/drive.mjs column --port <port> --device desktop`. The line has `"pass":true`, `centered:true`, and `aspectOk:true`. Open `desktop-column.png` to see the grey column.
- **Fit on iPhone.** Run `node scripts/drive.mjs column --port <port> --device iphone-13`. The line has `"fullWidth":true` and `"pass":true`.
- **Fit on Pixel.** Run `node scripts/drive.mjs column --port <port> --device pixel-7`. The line has `"fullWidth":true`, `"capOk":true`, and `"pass":true`.
- **Resize.** Run `node scripts/drive.mjs resize --port <port> --device desktop`. The line has `aspectOk:true` at 800x1200.
- **Ultra-wide.** Run `node scripts/drive.mjs ultrawide --port <port> --device desktop`. The line has `centered:true` and `aspectOk:true`.
- **No zoom.** Run `node scripts/drive.mjs no-zoom --port <port> --device pixel-7`. The pixel-7 line has `"scale":1` and `"scrollY":0`. The iphone-13 line reports `"result":"inconclusive"` and exits 1. Verify iOS pinch blocking on a real device.

## Gotchas

- WebKit has no CDP, so the iPhone `no-zoom` run fires synthetic gesture events. It does not prove a real pinch on iOS Safari. Only a real phone does.
- The sides of a wide screen and the letterbox bars show placeholder scenery, not art. The style round replaces it.
- `node scripts/drive.mjs column-frame --port <port> --device desktop` sets a 360x900 viewport and fails if column fill (#1d1d22) or solid (#5a5a66) pixels appear in the bars at spawn or at the tower top.
- Mobile presets run at the full device screen with no browser chrome. A real phone in Safari has a toolbar, so its visible height is smaller.
