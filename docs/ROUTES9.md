# Plan paths in a custom room

A facility uses square one-metre tiles. Coordinates start at the southwest corner. The first tile is `(0, 0)`, x increases east and y increases north. A station occupies one tile even if its processing capacity is greater than one. An obstacle starts at its southwest tile and occupies `w` columns and `h` rows. Each omitted obstacle dimension defaults to one metre. Equipment and obstacle footprints are schematic.

## Try a detour

Run this example from the project root in Node.js. In the standalone page, the same functions are available on `ShiftRoutes`.

```js
const R = require('./kit/routes.js')
const floor = {
  width: 8, depth: 6,
  stations: [
    { id: 'in', type: 'source', x: 0, y: 2, routes: [{ to: 'out' }] },
    { id: 'out', type: 'sink', x: 7, y: 2, routes: [] }
  ],
  obstacles: []
}
console.log(R.plan(floor).paths[0].distance) // 7 m
floor.obstacles.push({ x: 2, y: 0, w: 1, h: 5 })
console.log(R.plan(floor).paths[0].distance) // 13 m
floor.obstacles[0].h = 6
console.log(R.plan(floor).errors) // the wall cuts the room in two
const moved = R.arrange(floor)
console.log(moved.stations, R.plan(moved).paths)
```

The example supplies only geometry and connectivity. A simulation project also describes the shift, station times, routing rules and demand.

## Geometry checks

- Set `width` and `depth` to integer metres from 4 through 200. Up to 64 stations and 100 obstacles fit in the project format. Actual placement may impose tighter limits.
- Give each station a distinct ID. Link stations with an array of directed `routes`. Edge `to` names a destination ID. Multiple business rules with the same origin and destination share one physical path.
- Keep all footprints within the room and avoid overlapping stations or obstacle rectangles. A one-tile gap is sufficient for this geometric model.
- Call `plan(config)` before using any paths. On success, the result is `{ok:true, errors:[], paths}`. Each path holds `from`, `to`, `points` and `distance`. On failure, `ok` is false, `errors` contains corrective messages and `paths` is empty. Workflow validation separately checks cycles, permitted classes and whether the process can reach an exit.

Each origin starts a breadth-first search across the free floor. Movement is one metre per step with no diagonals. Equal-length ties explore east, north, west and south in order. The search can reach a station as a destination. It cannot cross that station to reach another. Each returned path runs from the centre of the first station to the centre of the second. Both endpoints appear in `points`, so `distance` equals `points.length - 1` metres. Common coordinates are read-only and may be shared across paths.

Distinct paths can coincide or cross. Geometry does not reserve exclusive aisle access or simulate crossing delays, two-way traffic, turning radii, exclusion zones or body clearance. The room has no vertical levels. Validate physical access separately.

## Place equipment

`vacancy(config)` returns a free tile near the centre of the room, preferring one away from planned paths. It returns `null` for invalid footprints or a full room. This helper does not promise that a new station can connect to every other station.

`arrange(config)` makes a deep copy of the JSON project and changes station coordinates. Fixed obstacles stay in place. Stations line up by the longest incoming chain from an entry, retaining their original order within each column. A long linear process can turn back along a second row. When the initial placement fails, the helper tries alternate aisle patterns and orientations. It can also grow a connected aisle around obstructions, then place each station beside that aisle. A dividing wall can move all stations to the larger side. The helper tries up to four connected regions and a combined placement. It retains a valid existing arrangement if no replacement works.

If no tested arrangement works, the helper throws a `RangeError`. A manual arrangement may still fit. Always review the movement of entrances and exits after arranging. This is a placement aid with no guarantee of minimum travel, capacity or cost.

Run `node --test test/routes9.test.js` for the geometry checks, including a shortest-distance comparison against an independent solver.
