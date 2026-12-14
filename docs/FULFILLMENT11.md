# Where did the order lose time?

An order can wait for stock, wait for a cart, spend time in the aisles, queue at packing or hold an entire picker at a full packing area. The [four-aisle example](../examples/fulfillment.json) lets you change one decision at a time and inspect the effect on each order. Its 270 orders, people, deadlines and receipts are synthetic.

Run these commands from the repository root using Node.js 22.2 or newer.

```sh
node kit/cli.js fulfillment @demo
node kit/cli.js fulfillment @demo --trace O001
node kit/cli.js fulfillment @demo --at-ms 300000
node kit/cli.js fulfillment @demo --set batch=4
node kit/cli.js fulfillment @demo --stock
node kit/cli.js fulfillment @demo --routes > tasks.json
node kit/cli.js fulfillment @demo --csv > outcomes.csv
```

Order O001 releases 8.956 seconds after opening. Picker 1 leaves immediately, walks 10 metres to S05, collects two units, then collects two units of S19. The cart returns at 79.644 seconds. Packer 2 finishes at 107.644 seconds. The warehouse counts the order as on time. [Dispatch](DISPATCH11.md) tests whether a vehicle can take it and meet a downstream promise.

## Four designs with the same orders

The baseline has three pickers, two packers, 20-unit carts and room for 24 orders in packing. The location change trades the coordinates of S05 and S06 and of S20 and S11. Each pair has equal bin capacities. Opening stock and later receipts stay with the SKU. All four designs finish every order.

| Design | On time | Cart trips | Walked, m | Peak pack queue | P95 release to handoff, s |
|---|---:|---:|---:|---:|---:|
| One order per cart | 257 | 270 | 7,362 | 12 | 839.965 |
| Up to four per cart | 261 | 111 | 3,626 | 14 | 846.236 |
| Location change alone | 261 | 270 | 4,978 | 17 | 801.336 |
| Both changes | 261 | 121 | 3,078 | 17 | 837.896 |

**Four orders per cart cuts walking by 3,736 metres and adds four on-time orders.** It also raises the 95th percentile by 6.271 seconds. The location change alone gives the lowest P95 in this example. Combining the changes saves the most walking. Faster returns can create more trips because a picker leaves as soon as any reserved work is ready.

Reproduce all four runs with the [test suite](../test/fulfillment11.test.js) or run the following JavaScript in Node. Use a separate shift to check whether a proposed change holds up. [Slotting](SLOTTING11.md) does that comparison and identifies individual orders that lose time.

```js
const F = require('./kit/fulfillment.js')
const original = F.demo(1702)
const moved = F.normalize(original)
for (const [first, second] of [['S05', 'S06'], ['S20', 'S11']]) {
  const a = moved.bins.find(b => b.sku === first)
  const b = moved.bins.find(b => b.sku === second)
  const previous = {x: a.x, y: a.y}
  Object.assign(a, {x: b.x, y: b.y})
  Object.assign(b, previous)
}
for (const floor of [original, moved]) {
  for (const batch of [1, 4]) {
    const s = F.run({...floor, batch}).summary
    console.log(batch, s.onTime, s.batches, s.metres, s.peakPackQueue, s.p95Ms / 1000)
  }
}
```

## Define a floor and a shift

Start from `node kit/cli.js fulfillment @demo --project > shift.json` or the minimal project below. Use [order and stock imports](WAVES11.md) for separate CSV files. Keep real customer names and addresses out of these inputs. An anonymous ID suffices.

```json
{
  "width": 4, "depth": 4, "minutes": 1,
  "pickers": 1, "packers": 1, "speed": 1,
  "pickSeconds": 1, "packSeconds": 1,
  "depot": {"x": 0, "y": 1},
  "bins": [{"sku": "A", "x": 2, "y": 1, "stock": 1}],
  "orders": [{"id": "One", "at": 0, "due": 4000, "lines": [{"sku": "A", "units": 1}]}]
}
```

The one-metre trip out, pick, return and pack take exactly four seconds. The deadline is inclusive. Add `"obstacles": [{"x": 1, "y": 1}]` as a top-level property. The shortest route to a reachable face now takes three metres each way, so the same order finishes four seconds late.

Each grid cell represents one metre. Coordinates are zero-based integers. All work starts at the depot. Times named `at`, `due` and `duration` are integer milliseconds since opening or elapsed milliseconds for a duration. Only `minutes`, `pickSeconds` and `packSeconds` use their named units. Inputs use the following limits and defaults.

| Property | Meaning and bounds | Default |
|---|---|---|
| `version`, `name` | Version 1, project name of 1–80 characters | 1, Fulfillment |
| `width`, `depth`, `depot` | 4–64 cells on either axis, free depot cell with `x` and `y` | 16 by 11, (0, 0) |
| `minutes` | Shift duration, 1–1,440 | 120 |
| `pickers`, `packers` | 1–32 of each, numbered from 1 in each role | 3 and 2 |
| `speed` | 0.1–5 metres per second | 1.25 |
| `pickSeconds`, `packSeconds` | 0.1–3,600 seconds per unit picked and per order packed | 8 and 24 |
| `batch`, `cartUnits` | 1–16 orders and 1–10,000 total units per cart | 1 and 20 |
| `packCapacity` | 1–10,000 orders including active packing jobs | 24 |
| `bins` | 1–256 distinct cells, each with one unique `sku`, `x`, `y`, `stock` and `capacity` up to 10 million | Required, stock defaults to 0 and capacity to 1,000 |
| `obstacles` | Up to 256 solid rectangles with top-left `x`, `y` and dimensions `w`, `h` | Empty, dimensions default to 1 |
| `receipts` | Up to 10,000 records with `at`, `sku` and positive `units` up to 10 million | Empty |
| `orders` | 1–10,000 unique `id` values with `at`, `due` and `lines` | Required, due defaults to shift end |
| `lines` | 1–20 distinct SKU lines per order, each with `sku` and positive whole `units`. At most 50,000 lines across orders | Required |
| `breaks` | Up to 512 records with `role` of `picker` or `packer`, `worker` number, `at` and `duration` of 1–86,400,000 ms | Empty |

SKUs and IDs use 1–24 ASCII letters, digits, hyphens or underscores and start with a letter or digit. Whole orders must fit the cart. An order may require more stock than a bin currently holds. A release or receipt may coincide with closing. A deadline can range from the release through day 30 from opening. Request breaks before closing. Overlapping racks or obstacles and unreachable bins fail validation.

## What happens at each time

1. Finish all active tasks ending at that millisecond. A completed SKU stop transfers all units for that stop from shelf to cart. A completed pack frees its slot and records the handoff.
2. Apply same-time receipts in input order. Each bin accepts only the units that physically fit. Record any excess as rejected. Retry older short orders in original release order, then handle new releases in input order. Reserve every line together. A short order holds no partial stock, so a smaller, feasible order can proceed. The indexed retry queue checks the first missing SKU and then verifies the entire basket again.
3. Register requested breaks. Return carts unload by return time with picker number breaking ties. A full packing area holds the cart and its picker at the depot. If only part of the batch fits, the rest waits on the same cart. Jobs enter the packing queue in unload order.
4. Before closing, dispatch free workers in number order. A pending break takes priority after a current cart and its unloading, or after a pack job. Multiple requested breaks run in sequence. Pickers take the longest prefix of reserved orders fitting both limits. They leave immediately and never look ahead at future orders.

The picker combines quantities for each SKU in the cart. For each next stop, the model selects the nearest reachable cell beside a remaining SKU. It uses breadth-first search through free cells in four directions. Equal-distance SKU ties follow basket and line order. Equal-distance face and path ties use increasing x, increasing y, decreasing x, decreasing y. Each leg follows a shortest route, including the return. The full tour uses a greedy visit order. Walking costs `ceil(1000 / speed)` milliseconds per metre. Pick and pack rates round to the nearest millisecond before multiplying by quantity. The path cache permits up to 1.5 million cells across distinct computed paths.

At closing, completed tasks, receipts, releases and available unloads still count. No fresh assignment or walk starts. A partial walk contributes its elapsed distance. A partial SKU stop keeps the full quantity reserved on the shelf. Orders in packing or in held carts remain unfinished. A planned duration extending beyond closing never counts as a completed action.

## Read an audit

The [module](../kit/fulfillment.js) exports `ShiftFulfillment` in a browser and supports CommonJS in Node. All work stays in memory.

| Function | Result |
|---|---|
| `demo(seed)` | A fresh project, with unsigned 32-bit seed 1702 by default. The seed changes releases, deadlines and baskets. |
| `normalize(project)` | A checked copy with defaults and stable chronological ordering. |
| `distances(project)` | One-way shortest walk from the depot to a reachable face for each SKU. |
| `run(project)` | Validated `config`, cutoff `end`, `orders`, `bins`, `receipts`, timed `tasks` and `summary`. |
| `snapshot(result, ms)` | Balances and summary through that timestamp plus picker and packer positions, current task and progress. Omitting time selects the cutoff. |
| `statusAt(order, ms)` | Order state at that instant, including `future` before release. |
| `trace(result, id)` | One original order and chronological events. Combined stops show both batch units and the order's share. |
| `csv(result)` | One output row per order. Empty timestamps indicate stages never reached. |

Each order records `reservedAt`, `pickStart`, `returnedAt`, `packReady`, `packStart` and `end`. Compare `packReady` with `returnedAt` to isolate a cart waiting for space. Compare `packStart` with `packReady` to isolate the packing queue. A task records its role, worker, start and end, order IDs, batch, path and any SKU quantity. Walk paths include every traversed cell. Stationary paths have a single point. Task ends are planned finish times, except an open hold is clipped at closing and marked `open`. [Inspect the 3D floor](PICK-SCENE11.md) to follow a worker through the same timed assignments.

- `shortAtRelease` counts every initially short order. Its `shortages` array records the initial missing quantities, even if later replenishment resolves the shortfall.
- `unfinished` equals `short + waiting + picking + packQueue + packing`. Orders held at the depot form a subset of `picking`. `overdue` counts unfinished orders whose deadline has been reached.
- `handed` equals `onTime + late`. Mean and nearest-rank P95 use completed orders only and are null before the first completion. A high completion time and unfinished work both matter.
- `peakPackQueue` measures waiting orders after simultaneous assignments, excluding active packers. Productive utilization divides walking and picking time, or packing time, by total elapsed staff time including breaks. Blocking and break durations are reported separately.
- Per SKU, `initial + received = available + reserved + inProcess + shipped`. The physical shelf contains `available + reserved`. Accepted receipts increase the shelf. Rejected units remain outside the model. `inProcess` covers all picked units still on carts, queued or packing. The engine checks these balances against claimed order lines and shipped quantities.

## Check a larger workload

```sh
node tools/warehouse-benchmark.js --check
node tools/warehouse-benchmark.js --time
node tools/warehouse-benchmark.js --scenario | node kit/cli.js fulfillment -
node --test test/fulfillment11.test.js
```

The [benchmark](../tools/warehouse-benchmark.js) schedules 32 pickers and eight packers across eight hours with staggered breaks, 100 bins, 10,000 orders and 50,000 order lines. It dispatches 105,049 tasks. Of 9,239 completed orders, 7,471 finish on time and 1,768 finish late. The remaining 761 include 216 short for stock, 371 waiting for a cart, 126 in picking, 40 waiting at packing and eight being packed. Within picking, 34 are held at the depot. The model accepts 5,353 receipt units and rejects 97.

The [recorded result](../results/warehouse.json) checks the original demand, every order's timestamps and assignment, and timed paths using SHA-256. Its unit ledger closes at 60,500 opening units plus 5,353 received, split into 4,588 available, 2,586 reserved, 831 in process and 57,848 shipped. The timing command measures one local simulation run, excluding input generation and the independent audit. Runtime varies by host.

## Before using this for a site decision

Measure actual aisle distances, effective travel speed, pick and pack times, stock availability, order arrivals, break practice and packing capacity. Compare a simulated shift against a separate recorded day, including completion counts, queue lengths and late orders. Investigate discrepancies before applying a proposed change.

This model allows workers to share aisle cells. It omits congestion, acceleration, turning radii, rack height, weight and cube limits on carts, walking inside the packing area and replenishment labor. One location per SKU and a fixed per-unit service time simplify the work. Receipts represent stock becoming accessible at the bin. Every unit at one SKU stop transfers together. Validate proposed moves against actual rack, handling and staffing constraints. The synthetic benchmark checks repeatability under load. Only site data can establish forecast accuracy.
