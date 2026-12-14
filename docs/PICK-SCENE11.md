# Inspect a picking shift in 3D

![Four aisles with two pickers retrieving stock, one returning to the depot and both packing benches in use](fulfillment.png)

This frame shows the synthetic four-aisle project 25 minutes and 25.5 seconds into the shift. To regenerate it from the scheduling model and the software renderer, run `node tools/render-fulfillment.js` from the repository root with Node 22.2 or later.

## Read the floor

- Each rack cell holds one SKU. The strip along the top shows stock relative to capacity. Green turns amber below 20% and red marks an empty bin. A narrow amber section shows reservations within on-hand stock. The drawers stay in place. Lit tabs show fill in sixths of capacity. Select the shelf for exact counts.
- A picker wears a numbered badge and pushes a matching cart. Solid arrows trace the current walk. Dashes show upcoming walks in the same batch. Selecting a picker adds completed legs from that batch and follows the worker. A colored rim marks a shelf being picked.
- A packer works at a roller bench near the depot. A green signal marks an active packing task. A carton rises through the work surface and lowers into the outbound side. Staff remain visible in muted colors during breaks. A picker waiting for pack space retains the loaded cart. See [motion and clock checks](PICK-MOTION13.md).
- Drag to orbit. Shift-drag to pan, or drag in the overhead view. Use the wheel or pinch to zoom. Fit restores the initial view. The pixel option reduces resolution and switches to a limited palette.

## Embed the scene

Give the canvas a CSS width and height. Load the renderer, fulfillment model and scene in that order. The host controls the simulation clock.

```html
<canvas id="floor" style="width:100%;height:460px;touch-action:none"></canvas>
<script src="floor/src/render.js"></script>
<script src="kit/fulfillment.js"></script>
<script src="kit/pick-scene.js"></script>
<script>
  const F = ShiftFulfillment;
  const run = F.run(F.demo());
  const scene = ShiftPickScene.create(document.querySelector('#floor'));
  function seek(ms) {
    return scene.draw(run, ms, {
      routes: true,
      labels: true,
      onPick(hit) {
        if (hit.sku) scene.focusSku(hit.sku);
        else scene.focus(hit.worker);
      }
    });
  }
  seek(1525500);
</script>
```

`draw(result, ms, options)` returns the model snapshot at that whole millisecond. If a dashboard already has `F.snapshot(result, ms)`, pass it as `options.snapshot` to share that exact state. Use `options.worker` or `options.sku` to highlight a target independently of camera tracking. Run the model again after changing inputs and supply the new result. The scene caches static geometry by result identity.

- `scene.project(x, y, z = 0)` takes floor coordinates and returns local CSS pixel coordinates. `scene.pick(px, py)` returns `{ sku }`, `{ worker }` or `null`.
- `scene.focus(worker)` uses a one-based picker number. `scene.focusSku(sku)` centers a rack. `scene.top()` and `scene.reset()` restore fitted views.
- `scene.turn(yawDelta, pitchDelta)` accepts radians, `scene.pan(dx, dy)` accepts CSS pixels and `scene.zoom(factor)` accepts a positive multiplier.
- `scene.retro(true)` enables pixel mode. `scene.destroy()` disconnects the scene's input handlers and resize observer when the canvas is retired.

## Model boundaries

The center of a moving picker and cart follows the timed path through one-metre cells with a tapered parking offset near the depot. Poses, case transfers and cart turns illustrate the service interval. The stock ledger changes at pick completion. A visible case stands for a load, which may contain multiple units.

The simulation uses a single depot coordinate. To keep people visible, the renderer spreads benches, idle staff and waiting carts around that point. If floor space runs out, workers can overlap and extra benches can be hidden. These display offsets introduce no travel or obstructions. The model permits shared aisle cells. The view cannot certify aisle clearance, collision avoidance, ergonomics or equipment safety.

Smaller views simplify racks and hide crowded badges. On long tours the renderer prioritizes the current leg and limits route overlays to 3,072 metre segments across all pickers. The complete paths and times remain in the result.
