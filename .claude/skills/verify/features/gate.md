# Gate

The crown shrine, the `C` tile, is drawn as a gate: two stalks that lean into a pointed arch, closed by a veil of gills with mint light under its hem. The first touch of the drawn gate finishes the biome. The gate then wakes: its veins light, the veil lifts, and light rises over the point. The end card fades in 1.3 s after the finish, when the gate is open.

## Scenarios

- `gate-touch` walks Umbo from the spawn of `?world=proving-crown` to the gate on a clock the harness owns. The run finishes on the gate's near stalk, before the body reaches the tiles at the gate's base.

## How to verify

Run `node scripts/drive.mjs gate-touch --port <port> --device <device>`. Every entry of `checks` is true: `touched.reach` is true, `touched.baseTiles` is false, and `rightEdge` is between `reach.left` and -0.5. The end card's fade is a CSS animation, which the harness clock does not drive, so the lane pauses it and sets it to each moment's time since the finish: `card.open.opacity` is 0 and `card.card.opacity` is 1.

Read the screenshots. Each moment has a whole screen and an enlarged `-close` crop of the gate.

- `gate-rest-<device>.png`: the gate is closed, with a thin mint line of light under the veil.
- `gate-waking-<device>.png`: the veins in the stalks are lit and the veil is partly lifted.
- `gate-open-<device>.png`: the opening is full of the band's light, with a mint lip, and no end card yet.
- `gate-card-<device>.png`: the end card is over the open gate.

`src/render/gate.test.ts` holds the sim's `GATE_REACH` to the drawn gate. Change the drawing and the reach together.
