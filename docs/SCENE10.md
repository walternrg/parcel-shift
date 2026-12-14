# Read the live floor

Turn on **Traffic** during a shift, then choose **Top** to see where routes share space. Turn off **Routes** for an unobstructed color map. The [camera and renderer reference](SCENE9.md) covers controls, tags, projection, the two rendering backends and the base equipment.

## Which aisle carries the most traffic?

Each completed station-to-station trip adds one visit to every interior metre tile on its route. Trips in either direction add to the same tile. The floor excludes station endpoints. A journey directly between adjacent stations therefore adds no aisle visits. Staged and moving parcels start contributing when they reach the next station. The count uses all trips, even when the renderer samples only 250 in transit.

The legend scales to the busiest tile of the current snapshot. Among ties, the bracketed peak uses the smallest Y coordinate, then the smallest X. Grid coordinates begin at (0, 0) in the southwest corner.

| Share of this snapshot's peak | Tile |
|---|---|
| No completed trips | Uncolored |
| Above zero through 25% | Pale turquoise |
| Above 25% through 50% | Teal |
| Above 50% through 75% | Amber |
| Above 75% through 100% | Red |

A red aisle might be fast and free of waits. To investigate a bottleneck, compare the numerical trip count at the same shift time and inspect route staging, refusals and queueing. A single parcel can visit the same tile on multiple trips. Use [lane reservations](LANES10.md) to model the effect of spacing. The traffic layer is available with either spacing mode and has no effect on the simulated outcome.

## What the equipment shows

- **Two amber bars** on a station tag mean an outgoing parcel has reserved a trip and is waiting to launch. The source rack shows up to four sampled staged parcels. A workbench can show one on the lower shelf. The bars use the full station's outgoing transfer data.
- **A wheeled cart** shows up to six of the parcels waiting for service. An amber strip at the base indicates more than six. A cart appears only if the display can place it on a free neighboring tile at the current detail level. Read exact counts in the station list.
- **A box on the bench** represents the first active job, or the first blocked one when the station has no active jobs. Straps indicate a heavy item. Orange tape indicates a flagged item. The representative service progress drives the operator's reach and the automated scan line.
- **Workers and carts** use spare adjacent tiles away from paths, obstacles and other equipment. They are omitted on tight or distant views. Their footprints, gestures, box sizes and handling devices are illustrative. The engine models station capacities, paths, travel and reservations. Use measured equipment dimensions and operating observations to check a proposed layout.

## Embed or audit the overlay

After loading the [renderer](../floor/src/render.js), engine dependencies and [scene](../kit/scene.js), call the scene with a model view. The built-in parcel project below uses synthetic arrivals with the default lane settings.

```js
const scene = ShiftScene.create(document.getElementById('world'))
const model = new ShiftEngine.Model(ShiftConfig.preset('parcel'))
const view = model.advance(331000).view()
scene.draw(view, {traffic: true, paths: true, labels: true})
const {peak, x, y} = scene.traffic() // 38 at (2, 5)
console.log(scene.trafficAt(12, 5))  // 31
if (peak) scene.focusTile(x, y)
```

The snapshot supplies `plan.paths`, `transfers`, `stations`, `parcels` and `active`. A route's completed count is `departed - incoming`. Pair each transfer with the path having the same origin and destination. Traverse `points.slice(1, -1)` and sum completed counts at each visited coordinate.

When the layer is off or empty, `traffic()` returns `{peak: 0, x: null, y: null}`. A tile lookup returns zero for absent traffic or out-of-bounds coordinates. Call `focusTile(x, y)` with integer coordinates to center the floor at that point and keep the current viewing angles.

Run `node --test test/scene9.test.js test/scene10.test.js` to check rendering, trip accounting, lane holds, representative jobs and camera behavior.
