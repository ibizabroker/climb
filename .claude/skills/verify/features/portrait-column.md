# Portrait column

The page shows a grey gameplay column 18 world units wide on every screen. Wide screens show extra world beside it. Tall screens show more of the tower up to 9:21, with bars beyond that. Phones cannot zoom or scroll the page.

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
- The sides of a wide screen are empty clear color in this milestone. No scenery exists yet.
- Mobile presets run at the full device screen with no browser chrome. A real phone in Safari has a toolbar, so its visible height is smaller.
