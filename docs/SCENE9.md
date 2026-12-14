# Reading and extending the 3D floor

![A frame from the parcel hub after 331 seconds of simulated time](kit.png)

The view follows the live model. It reads the floor dimensions, station positions, computed routes and one simulation snapshot. The renderer has no clock of its own. Stopping the simulation freezes every arm, scan sweep and moving carton. Camera motion has no effect on service or routing decisions.

## Read the floor

- **01, 02, …** follow the station list in project order. The letters and names in the project remain unchanged when these display numbers change.
- **Blue** indicates an inbound rack, **orange** a human workbench, **violet** an automated process and **green** an exit. A stopped station has red markings. Amber indicates a blocked job. The small meter below a process tag shows waiting count divided by total station capacity. A full active station can have an empty waiting line.
- **Colored arrows** show routes between the calculated grid centers. Neighboring routes can share a line. Select a station to emphasize its incident paths. The workflow view gives the full branch structure.
- **Kraft-colored stacks** stand for excluded floor area. They hold no simulated inventory. The wall bays, lights and windows establish scale. Only configured entrances, stations and exits handle parcels.
- **Top** gives a plan view. Select an item and use **Focus** to see its immediate surroundings on a large floor. A top-view selection prefers the exact grid tile over an overlapping label. **3D floor** restores the full overview.

## What the picture represents

The event model tracks every accepted parcel. The display draws up to 250 representative in-transit cartons at their interpolated path positions. Each workbench represents one station group, even if several servers operate in parallel. The scan animation follows the representative service progress provided by the engine. A single occupant at a desk may stand for a larger team. The worker symbol uses an adjacent tile if one is available and does not reserve that tile.

The small transfer platforms indicate movement between stations. Carton dimensions, equipment models, arm reach, aisle markings and floor height are illustrative. There is no independent carrier fleet, continuous collision solver or detailed human motion planner in this view. Use the station and shift totals to read exact quantities. Test site-specific clearances and staffing separately.

## Embed a view

Load the [renderer](../floor/src/render.js) before [the scene](../kit/scene.js). The simulation files must also be available to create a live snapshot. Give the canvas a positive CSS width and height.

```js
const scene = ShiftScene.create(document.getElementById('world'))
const model = new ShiftEngine.Model(ShiftConfig.preset('parcel'))
const view = model.advance(331000).view()
scene.draw(view, { paths: true, labels: true, selected: 'deskA' })
```

Call `draw` with a new snapshot after advancing the model, changing a layout or resizing the canvas. A draft can provide empty arrays for `stations` and `parcels` along with `config` and the result of `ShiftRoutes.plan(config)`. Set `edit`, `invalid` or `dragging` to mark editing states.

| Method | Coordinates or behavior |
| --- | --- |
| `project(x,y,z=0)` | Grid centers start at (0,0) in the southwest. Z is height in metres. Returned x and y are CSS pixels from the canvas top left. |
| `unproject(px,py,z=0)` | Intersect the camera ray with the horizontal plane at Z. Round to the nearest integer to choose a tile. |
| `pick(px,py)` | Return a station ID, an obstacle index such as `@0`, or null. |
| `focus(id)` | Center the camera and magnify the chosen station or obstacle. |
| `turn(yaw,pitch,factor)` | Apply angle increments in radians and a zoom multiplier. |
| `pan(dx,dy)` | Move the projected floor by CSS pixels. |
| `zoom(factor,px,py)` | Keep the point under the cursor fixed. The canvas center is the default anchor. |
| `top()`, `reset()`, `retro(enabled)` | Switch to plan view, return to the overview or toggle pixel sampling. |

The existing WebGL and CPU renderers share orthographic projection and depth sorting. A uniform internal scale keeps the whole 200 × 200 m site within the depth range. Overview detail decreases with projected size and station density. Camera-facing tags use the same mesh as the rest of the scene. Labels can be omitted when crowded. Focus or zoom in to distinguish them.

## Verify

Run `node --test test/scene9.test.js` to exercise the CPU renderer, center picking, zoom anchors, live positions, stationary snapshots, drafts and wide rooms. Regenerate the illustration with `node tools/render-kit.js` using Node.js 22.2 or later.

