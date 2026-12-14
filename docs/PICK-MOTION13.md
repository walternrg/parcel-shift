# Follow a picker through one batch

Open [Fulfillment](https://walternrg.github.io/parcel-shift/#warehouse), reset and select picker 1. At normal speed, follow the first cart to S05. The cart leaves empty and the picker reaches for two items. Watch the case leave the rack, move with the hands, settle on the tote and travel back with the cart. Drag the clock backward to check the same motion.

## Reading the view

- The model timestamps govern all walks, picks, holds, breaks and packing tasks. The renderer reads the same timestamp as the counts. Pausing, changing camera or seeking has no separate animation state.
- A pick uses part of its allocated interval for turning and the remainder for one reach and release per unit. The stock ledger deducts the entire line at the end of that task. The case on the tote shows its top item. Other units sit out of sight. The six rack indicators and stock strip change when inventory updates.
- A held cart retains its load. On release, the last visible case settles below the tote rim. Breaks turn the staff colors gray and hide the active picker badge. Staff and carts stay at their positions.
- The workbench lift brings a shipping carton into view during packing and lowers it under the rollers before the handoff. This carton represents the packed order, which may contain several picked units.
- A shared depot has one modeled coordinate. A display offset of up to 1.55 m tapers into the timed path as each picker leaves the depot and returns. The model records no physical transfer time from tote to packing bench. Queue contents stay inside the pooled depot. The bench lift and hand movements are illustrative. Shared aisles, packing space and turning clearance still need physical validation.

## Verify continuity

Run `node --test test/pick-motion13.test.js test/pick-scene11.test.js` from the project root. The tests compare the 3D worker, cart and grip positions a millisecond apart at task boundaries, including a congested shift with four orders per batch. They also check an empty outbound cart, both stages of a two-unit pick, a blocked cart, breaks, packing and a shift ending exactly at a pickup.

For inspection, construct `const poses = ShiftPickScene.motion(result)` once for each simulation result. Pass a picker from the corresponding fulfillment snapshot into `poses.picker(snapshot.pickers[0], snapshot.now)`. The center and heading are in floor coordinates. The body, cart, hands and case positions are relative to that heading. All coordinates are in metres. Use `poses.packer(snapshot.packers[0])` to inspect the workbench cycle.
