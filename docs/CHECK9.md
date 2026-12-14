# Check a forecast and reproduce the scale test

One regional sorter finished all 100,000 parcels in a synthetic 14-hour shift. Removing one of the two parallel positions at the upper sorter cut that to 87,948. The input stream stayed identical. The regional sorter example is an invented case with room to spare under its default settings. These figures test the software and illustrate a capacity decision. Site forecasts need separately observed data.

## Run the checks

From the project root with Node.js installed, run the following commands.

~~~sh
node --test test/check9.test.js
node tools/benchmark9.js --check
node tools/benchmark9.js --time
~~~

The [experiment](../tools/benchmark9.js) reads the built-in configuration corresponding to [sorter.json](../examples/sorter.json), uses seed 4407 and changes only the server count at `north`. The station has 150 positions including reservations and a mean service setting of 1.05 seconds. Travel speed stays at 3.5 m/s. Both runs have 16 stations and 25 distinct directed links. Each half-hour window concentrates arrivals into its first 18 minutes. There are no shutdowns.

With no arguments the script prints the complete machine-independent study. The verification mode compares its results to [benchmark9.json](../results/benchmark9.json), including station and link counters, a SHA-256 digest over the ordered ID, arrival millisecond and class of every offered parcel, and a digest over each parcel's final outcome. The comparison also counts IDs gained and lost.

| Measure | Two positions | One position |
|---|---:|---:|
| Offered | 100,000 | 100,000 |
| Handed off | 100,000 | 87,948 |
| Refused at entry | 0 | 12,052 |
| Still in process at cutoff | 0 | 0 |
| Upper sorter peak reservations and occupants | 39 | 150 |
| Upper sorter mean queue wait among starts | 0.261 s | 121.945 s |
| Mean time to handoff among completed parcels | 41.231 s | 130.946 s |
| Internal event notifications | 1,207,568 | 1,113,273 |

The upper sorter became full on the reduced line. The first two upstream induction stations each reached their 80-place limit and spent over four hours blocked. The reduced system missed 12,052 original IDs and gained none. Upper sorter utilization averaged 76.1% on the reduced line, so a whole-shift average alone hides the impact of the bursts.

### Local execution time

On one Apple Silicon macOS host running Node.js 25.8.1 the median duration was **152.45 ms** to initialize the default sorter, run its 14 simulated hours and materialize a report. Independent checking added a median **6.59 ms**. This sample used a warm-up and five local measurements. The timer excludes file reads, rendering and per-event instrumentation. Timings vary by host, runtime and workload. They are separate from the reproducibility check and do not measure physical sorting speed.

## Inspect an exported report

Use a full report from a completed or partial run. The checker reads only the supplied data. It has no dependency on the model or the route planner.

~~~js
const {readFileSync} = require('node:fs')
const {check} = require('./kit/check.js')
const report = JSON.parse(readFileSync('shift.json', 'utf8'))
console.log(check(report))
~~~

In a browser the same entry point is `ShiftCheck.check(report)`. Success returns an object with `ok`, `now`, `counts`, `stations` and `transfers`. Failure throws an error. To regenerate a full run from its inputs and commands as well, use `node kit/cli.js verify shift.json`.

### What the checker establishes

- **Floor geometry.** The checker rebuilds the aisle grid and computes minimum hop counts independently. Every path must join the indicated stations, one adjacent metre at a time. Intermediate steps must avoid walls and unrelated stations.
- **Parcel custody.** The number offered through the report clock must match either the specified feed or the seeded arrival formula. Every offered ID contributes one unit to the aggregate count of refused, handed off, traveling, queued, in service or blocked parcels. The station and link counts must also balance. Each path obeys a ceiling derived from the classes that can reach it.
- **Capacity and timing.** Inbound reservations already occupy space. The number working or blocked must fit the available servers. The elapsed busy, paused, blocked and idle milliseconds must sum to the station's entire server budget. Commands must match the paused clock. The checker computes earliest feasible releases using paths, minimum service time and stop intervals.
- **Accounting across the shift.** Transfer distances include partial travel. The checker converts them back to elapsed parcel time and adds service, blocking and completed queue waits. These times must fit within the ages of accepted parcels. Unstarted waits and pauses with occupied positions contribute bounds. When all accepted parcels have cleared and no stations paused, total elapsed parcel time must reconcile with the handoff count multiplied by mean flow time, allowing for floating-point rounding.

### Independent examples and limits

The tests include a closed-form two-server queue. A simultaneous batch of 45 reaches an intake with 40 places. Five are refused, and batches of two depart the room at 4, 6, …, 42 seconds. The expected mean is 23 seconds. A five-second stop midway through the first service shifts every handoff five seconds later. Other fixtures cover downstream blocking, a detour, exact cutoff ties, deliberate report edits and a browser-compatible JavaScript context.

An aggregate report does not contain the full per-ID history. Different schedules may satisfy the same accounting constraints. The checker cannot prove individual service draws, exact FIFO ordering, full branch selection or authenticity. Deterministic reproduction catches additional discrepancies but still cannot certify the model's assumptions. The transfer model allows shared paths and treats a speed setting as constant. It does not measure mechanical clearances, vehicle congestion or traffic safety.

