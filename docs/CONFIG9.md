# Make the simulator fit your operation

A project is a JSON file describing one room, one workflow and one shift. Start from a small example, give stations the names used on your floor, then change one constraint at a time. You can edit a project without changing the simulator code. The examples use invented measurements and contain no customer records.

## Choose a starting point

| Example | Room | Shift | Offers | Staff | What to change first |
|---|---:|---:|---:|---:|---|
| [Blank workflow](../examples/minimal.json) | 8 × 6 m | 4 h | 300 | 1 | Set a workbench time and queue size |
| [Parcel hub](../examples/parcel.json) | 16 × 11 m | 8 h | 2,000 | 2 | Move a scan desk or increase the exception rate |
| [Freight forwarding](../examples/forwarding.json) | 32 × 18 m | 10 h | 6,800 | 12 | Change staffing for documents or special freight |
| [Returns center](../examples/returns.json) | 20 × 14 m | 8 h | 1,200 | 6 | Route more exceptions to repair |
| [Order fulfillment](../examples/ecommerce.json) | 36 × 20 m | 9 h | 4,500 | 10 | Balance packing work across lines |
| [Regional sorter](../examples/sorter.json) | 100 × 55 m | 14 h | 100,000 | 4 | Adjust machine throughput and the regional split |

Staff counts include manual process servers only. They exclude equipment operators outside the modeled stations, replenishment, supervision and the resources needed to move parcels. Each process occupies one logical tile regardless of its server count. A 64-server station represents an aggregate service pool. The tile size does not establish the physical space needed for that operation.

## Try one change before adding a worker

The Order fulfillment example sends heavy orders to a dedicated packer. For other orders, the picker chooses between packing lines A and B. Line A has one person and takes roughly 60% of that work. Line B has two people and takes roughly 40%.

1. Run the original project and keep the seed at 1702.
2. Make a copy and change the server count at `packA` from 1 to 2.
3. Make a second copy from the original. Keep one person at A. In the `pick` station's routes change the weight to `packA` from 3 to 1. Keep the weight to `packB` at 2.
4. Compare handoffs, refusals and elapsed time. The two changes solve different parts of the problem.

On seed 1702 the original handed off 3,293 of 4,500 offers. It refused 1,158 and left 49 unfinished at cutoff. Each alternative handed off all 4,500.

The [reproducible test](../test/config9.test.js) uses a further 32 synthetic days, seeds 7001–7032. Each day uses the same arriving IDs, timestamps and classes across the three variants. The checker audits all 96 runs. Every row covers 144,000 offers.

| Scenario | Staff | Handed off | Refused | Unfinished | Mean time to handoff |
|---|---:|---:|---:|---:|---:|
| Original | 10 | 103,933 | 38,431 | 1,636 | 946.5 s |
| Add one packer | 11 | 144,000 | 0 | 0 | 143.6 s |
| Change the routing weight | 10 | 144,000 | 0 | 0 | 240.7 s |

Both changes recovered every missed handoff in this sample. Adding a packer took about 97 seconds less per completed parcel than changing the split. The mean includes completed parcels only. It excludes time beyond the modeled exits. Selecting one option for a real site requires measured demand, task timings, service targets and staffing costs.

Run the tests from the source directory with `node --test test/config9.test.js`.

## Build a project from scratch

Save this example as a JSON file beside [project.schema.json](../project.schema.json). Editors with JSON Schema support can use the optional `$schema` link to offer field names, descriptions and ranges. Parcel Shift discards the link without loading it.

```json
{
  "$schema": "./project.schema.json",
  "version": 1,
  "name": "Inspection bench",
  "width": 10,
  "depth": 6,
  "minutes": 240,
  "volume": 500,
  "stations": [
    {"id": "in", "type": "source", "x": 0, "y": 3, "routes": [{"to": "inspect"}]},
    {
      "id": "inspect", "name": "Inspection", "x": 4, "y": 3,
      "servers": 2, "capacity": 10, "seconds": 32, "variation": 15,
      "routes": [{"to": "hold", "when": "flag"}, {"to": "dispatch"}]
    },
    {"id": "hold", "type": "sink", "x": 8, "y": 5},
    {"id": "dispatch", "type": "sink", "x": 8, "y": 1}
  ],
  "obstacles": [{"x": 6, "y": 1, "w": 1, "h": 3}]
}
```

A sink counts a handoff. In this example, reaching the hold exit means the inspection team has passed the parcel to another team. The model cannot say whether that team resolved the issue. To time a resolution on this floor, replace the hold sink with a staffed process that sends completed work to an exit.

## Project fields

| Key | Accepted values | Default or interpretation |
|---|---|---|
| `version` | 1 | 1 |
| `name` | Single line, 1–80 characters | My facility |
| `width`, `depth` | Whole metres, 4–200 each | 16 and 11 |
| `minutes` | Integer 1–1,440 | 480 |
| `volume` | Integer 1–100,000 | Length of supplied feed, otherwise 2,000 |
| `seed` | Integer 0–4,294,967,295 | 97001 |
| `speed` | 0.2–5 metres per second | 1.25 on interstation transfers |
| `pattern` | `even`, `waves` or `front` | `even` |
| `flagPct`, `heavyPct` | Percentages from 0 to 100 totaling at most 100 | 10 and 5 |
| `stations` | 2–64 station records | Required |
| `obstacles` | Up to 100 rectangles | Empty list |
| `feed` | Optional list of arrivals | Replaces generated arrivals |

The optional `laneGap` value is 0–60 seconds to millisecond precision. Zero or absent allows free flow. A positive value enables [shared aisle reservations](LANES10.md).

Feed rows can carry a unique `key` from 1 to 100,000 that replaces the row number for random draws. Each omitted key defaults to its one-based row number. Network exports use this to preserve randomness when arrivals change order. Save the project JSON to preserve keys. The two-column CSV carries only timing and class.

With generated demand, `even` spreads offers across the shift. `front` compresses them into the first 60%. `waves` divides the shift into equal periods of at most 30 minutes and uses the first 60% of each. The classes `flag` and `heavy` are mutually exclusive. Every remaining offer is `regular`. These class labels drive routing only. For example, use a separate large-item desk to assign longer service to heavy parcels.

For anonymous arrival data, replace generated demand with `"feed": [{"at": 0, "kind": "regular"}, {"at": 8250, "kind": "heavy"}]` and set `volume` to 2 or omit it. Use elapsed **milliseconds** between zero and the exact cutoff, sorted earliest first. Ties retain input order. A separate CSV arrival import uses seconds. The seed still controls route choices and service variation when a feed is supplied.

## Stations and routes

Each station needs an `id`, `x` and `y`. IDs are case-sensitive, start with an ASCII letter and accept letters, digits, underscores and hyphens up to 24 characters. Standard object property names such as `constructor` and `toString` are reserved. Keep IDs stable when comparing alternatives because they affect the random samples. Use the optional `name` field to change the displayed label, up to 48 characters.

Coordinates count whole tiles from zero at the southwest corner, east along x and north along y. An obstacle begins at its southwest tile. Its `w` and `h` give eastward and northward spans, each defaulting to one metre. Occupied tiles cannot overlap. The [route planner](ROUTES9.md) checks the remaining path between each connected pair.

Every project has exactly one `source`, at least one `sink` and any number of intermediate `process` stations within the overall limit. Omitted type means `process`. A source offers parcels directly to its chosen destination. A full first station refuses the incoming parcel. A full downstream station can block an upstream server until a slot opens. A sink has no outbound routes.

| Process field | Range | Default |
|---|---|---|
| `servers` | 1–64 parallel workers or machines, whole numbers | 1 |
| `capacity` | Integer from server count to 100,000, including reservations, queued and in-service parcels | Larger of 8 or server count |
| `seconds` | Base service duration 0.1–3,600 s | 12 |
| `variation` | 0–90% either side of base time | 20 |
| `machine` | Boolean | false for staffed work |

Sources and sinks ignore process settings. Each outbound rule requires a destination ID in `to`. Set `when` to `regular`, `flag`, `heavy` or `any` (default). If any exact class rules match, only those compete. Otherwise the `any` rules compete. A route's `weight` is an integer from 1 to 1,000, default 1. Weights of 3 and 2 mean selection probabilities of 3/5 and 2/5 among two eligible routes. This is a randomized choice. A full destination does not automatically transfer its share to another path.

Each non-exit station needs an `any` rule or coverage for all three classes. A station can have up to 256 rules. Routes must reach every station structurally and cannot form cycles. A connected station may receive no traffic if no eligible class reaches it. Check individual traces and counts. Represent a second inspection as a separate station with its own ID if the workflow requires another pass.

## Validate projects in code

```js
const config = require('./kit/config.js')
const routes = require('./kit/routes.js')
const { Model } = require('./kit/engine.js')
const project = config.preset('ecommerce')
const pick = project.stations.find(station => station.id === 'pick')
pick.routes.find(route => route.to === 'packA').weight = 1
const ready = config.normalize(project)
const plan = routes.plan(ready)
if (!plan.ok) throw new Error(plan.errors.join(' '))
const shift = new Model(ready)
console.log(shift.advance(shift.end).summary().counts)
```

The browser equivalents are `ShiftConfig`, `ShiftRoutes` and `ShiftEngine`. Call `presets()` to list starter IDs and descriptions. Each `preset(id)` returns a fresh editable project. `station(id, type, x, y)` returns a draft station with no routes.

The schema catches shape and field errors. `normalize(raw)` applies defaults, rejects unknown keys and checks identifiers, classes, totals, time order and graph structure. It returns a new plain object. Run `plan(project)` on that normalized object to check tile occupancy and physical reachability. The model constructor runs both checks automatically.

