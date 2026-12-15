# Inspect a cart handoff

Choose **Follow** to ride alongside a cart. **Origin** holds the view on bay 01 for loading. **Dock** watches bay 02 for unloading. **Overview** shows how far the cart has to return before the next pickup. Drag to orbit, pinch or scroll to zoom, or focus the canvas and use the arrow keys and plus or minus.

![A worker pushing two taped cartons on a double-ended cart toward bay 02](cart.png)

## What to look for

- **Distance.** The short ticks along the aisle mark metres. Longer ticks mark each fifth metre and the destination. The route runs between the centers of the two marked rectangles. The extra room beyond the rectangles gives the operator space to swap handles.
- **Transfer.** One carton sits in the middle of the 1.60 × 0.72 m deck. For a pair, the centers are 0.40 m to either side of the midpoint along the direction of travel. Each uses its own manifest dimensions. The cartons move together laterally at a constant support height of 0.705 m. The plate and rollers depict an assisted transfer. A delivery counts when the unload interval finishes.
- **Return.** The deck stays aligned with the lane. The operator releases one rail, walks around the open side and takes the other rail. Each of these tasks is part of the configured turn interval. The distance counter records wheel travel and excludes the walk-around.
- **Waiting.** Amber on the origin tower means there is work staged. The green signal brightens during a transfer. Read the staging count for the queue behind the curtain. During an operator break the cart stays parked and the operator figure remains in place.

## Where the timing comes from

The [replay](../kit/cart-replay.js) samples the [shift ledger](CART16.md) at an integer millisecond. On each rolling leg the [motion model](CART-MOTION16.md) supplies cart position and velocity. Wheel angle follows position divided by the illustrated 0.106 m tyre radius. Stepping depends on distance traveled, with an integral number of steps per leg at about 0.57 m per step. The planted foot stays fixed during straight travel. A joint solver positions knees and elbows between the body, boots and hand grips. Seeking to the same instant restores the same pose.

The illustration uses a 2 m lateral path under each hood and a rounded path around the cart. Both are scaled in time to the entered handling intervals. These paths, the worker's proportions and the hardware details are illustrative. The model does not test physical clearances, carton stability, operator reach or fatigue. Use [field measurements](CART-FIELD16.md) for travel and handoff times.

## Reproduce the view

Run `node tools/render-cart.js` to render the preview from the default synthetic ledger. The picture shows a two-carton trip 1.84 seconds before arrival. Run `node --test test/cart-scene16.test.js` to check replay, cameras, carton placement, limb lengths and handrail changes.
