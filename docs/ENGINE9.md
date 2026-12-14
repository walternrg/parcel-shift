# Building with the event engine

[The engine](../kit/engine.js) runs in Node and in the standalone HTML file. An integration supplies a project and advances to a time in whole milliseconds from shift start. Only offers, service completions, transfers and interventions change the operational state. Rendering frequency has no effect on a shift.

## A two-minute interruption

Run the following example in Node from the project root. It uses the parcel hub template. The control and the interrupted branch share the same first minute, every future arrival and all service draws for matching jobs.

```js
const {preset} = require('./kit/config.js')
const {Model, reproduce} = require('./kit/engine.js')
const {check} = require('./kit/check.js')

const active = new Model(preset('parcel')).advance(60000)
const control = reproduce(active.report())
active.command({type:'stop', id:'sort'})
active.advance(180000).command({type:'resume', id:'sort'})

for (const model of [control, active]) {
  model.advance(720000)
  const report = model.report()
  check(report)
  console.log(report.summary.counts)
  console.table(model.trace(1))
}
```

For browser integration, load [config.js](../kit/config.js), [routes.js](../kit/routes.js) and [engine.js](../kit/engine.js) in this order. The globals are `ShiftConfig`, `ShiftRoutes` and `ShiftEngine`. The separate [checker](../kit/check.js) exposes `ShiftCheck`.

## Create a project in code

This example gives a single bench one processing position and two more spaces for waiting or incoming cartons. At 1 m/s, a parcel needs one second for each of the two trips. Service takes exactly two seconds. All four offers occur at the same millisecond.

```js
const {Model} = require('./kit/engine.js')
const example = {
  width:4, depth:4, minutes:1, speed:1,
  feed:Array.from({length:4}, () => ({at:0, kind:'regular'})),
  stations:[
    {id:'in', type:'source', x:0, y:1, routes:[{to:'work'}]},
    {id:'work', x:1, y:1, servers:1, capacity:3, seconds:2, variation:0,
      routes:[{to:'out'}]},
    {id:'out', type:'sink', x:2, y:1}
  ]
}
const m = new Model(example)
console.log(m.summary().counts)
console.log(m.advance(4000).summary().counts)
console.table(m.trace(4))
```

At time zero, the first three parcels already hold reservations at the bench and are traveling. The fourth is refused. At 4,000 ms the first parcel has reached the exit, one is in service and one is waiting. Change only the capacity to four to admit every original. Then change `servers` to two to test a second simultaneous service slot.

## Public methods

| Call | What it does |
|---|---|
| `new Model(project, options)` | Normalizes a fresh copy of the project, calculates routes, validates the floor and handles all arrivals at time zero. Both arguments are optional. |
| `m.advance(t)` | Handles every event due at or before absolute time `t` and returns the model. Time must be a safe integer in the closed interval from `m.now` to `m.end`. |
| `m.command({type,id})` | Stops or resumes a process station at the current instant. The two command types are `stop` and `resume`. Commands at the cutoff, repeated stop/resume attempts and commands at entry or exit are rejected. |
| `m.summary()` | Returns counts, clocks, station and route totals, mean completed flow time, combined parcel travel in metres and the intervention history. |
| `m.view()` | Adds the project, floor plan and positions for the first 250 transfers still under way, in departure order. All metrics count all parcels. |
| `m.trace(id)` | Recomputes this shift up to the current clock with detailed events for one original. IDs are one-based in offer order. A future parcel has an empty trace. |
| `m.report()` | Returns a detached, JSON-compatible record with version, config, plan and summary. The summary includes the command log and clock. |
| `reproduce(report, options)` | Runs the recorded input project and commands from time zero, returning the reconstructed model. The supplied counts are ignored. Use the independent checker to audit reported totals. |

Treat `m.config`, `m.plan`, `m.commands` and references to them in a view as read-only. Edit a separate project and make a new model for a new experiment. To branch, reproduce a report before applying further commands. The offered row order and seed must agree for a paired comparison.

### Stream all event records

For integrations tracking every parcel, use the optional synchronous observer. It receives fresh event records as transitions occur. Keep the observer observational and avoid calling back into the model while it is advancing.

```js
const {Model} = require('./kit/engine.js')
const totals = new Map()
const m = new Model(undefined, {
  onEvent(e) {
    if (e.type === 'handoff')
      totals.set(e.station, (totals.get(e.station) || 0) + 1)
  }
})
m.advance(m.end)
console.log(Object.fromEntries(totals))
```

Every event has `at`, `type`, `id` and `station`. The parcel ID is null for a station command.

| Event | Meaning | Other fields |
|---|---|---|
| offer | Original reaches the entry point | kind |
| refuse | Chosen first station has no free spot | to |
| depart | Transfer starts and landing space is reserved | to, duration in ms |
| arrive | Transfer ends at the destination | from |
| start | Parcel takes a server | duration in active ms |
| finish | Service work is complete | |
| block | The parcel holds its server waiting for downstream capacity | to |
| stop, resume | Station changes operating state | |
| handoff | Parcel arrives at a sink by cutoff | |

A single-parcel trace includes stop/resume events at the station while that parcel is there. A blocked parcel emits `depart` when its next reservation becomes available. It never repeats the completed service. A caller that needs a large number of traces can index streamed events by ID in one pass.

## Time, routing and capacity

**Demand.** An imported `feed` gives exact `at` and `kind` values. Otherwise, the engine places one seeded random offer in each of `volume` equal time bins. The `even` pattern spreads bins over the full shift. The `front` pattern compresses them into the first 60 percent of the shift. The `waves` pattern uses as many equal windows as needed to keep each at most 30 minutes long, then compresses each window's arrivals into its first 60 percent. The patterns preserve parcel order and class for matched seeds and volumes. They represent controlled synthetic demand and can understate real clustering.

**Routing.** At entry and at each service completion, exact matches for `regular`, `flag` or `heavy` take priority over `any`. The matching routes participate in one seeded weighted draw. Two available matches with weights 3 and 1 give respective probabilities of 75 and 25 percent. A stable station ID, seed and original ID determine a parcel's draw. Changing staffing cannot resample a destination. Changing route order, weights or station IDs can change a specific original's path. Capacity does not change the choice. A full first destination causes refusal, even if another lane has room.

**Movement.** A parcel follows the planned grid path at the project speed. Transfer time is the path length in metres divided by speed in m/s, multiplied by 1,000 and rounded up. A path includes the center of each endpoint. Coordinates use the planned tile frame, so the center of station tile (2,3) is (2,3). Linear interpolation samples the path during travel. The last leg into an exit counts toward time and distance.

**Processing.** Each process station has an independent FIFO line and a fixed pool of parallel servers. The total `capacity` includes parcels in transit to the station, waiting in line, processing or blocking a server. A departure reserves the next position immediately. Waiting starts on arrival and ends at service start. Active duration is the station's nominal seconds times a uniform multiplier from one minus the variation fraction to one plus that fraction, rounded to the nearest millisecond. The draw depends on the seed, station ID and parcel ID. A machine flag classifies resource counts and visual representation. Its actual service rate comes from the configured times and parallel capacity.

**Backpressure.** A server holds its completed parcel until the selected downstream station has room. The oldest eligible blocked job gets the next free place. Ties use insertion order. Freeing a slot can unblock several upstream stations at the same instant. Only direct entry refusals leave the model unserved. Accepted parcels still present at the cutoff remain pending. Exit points have unlimited receiving capacity and no service time.

**Interruptions.** A stop freezes active service and completed work awaiting release. Incoming transfers continue, including new reservations until capacity fills. A stopped origin keeps its position among upstream waiters but can be passed over until it resumes. Resume continues all interrupted work from its remaining duration. The schedule retains each job's original priority for tied deadlines. At a shared timestamp, process deadlines are resolved first, then transfers finish, then new originals are offered. Commands follow all events due at the current clock.

## Read a result

The counts satisfy `offered = refused + handed + working + waiting + blocked + traveling`. An interrupted job remains in working or blocked. Mean flow time includes only arrivals that reached an exit, measured from their original offer to handoff. A zero mean when no parcel reached the exit is a placeholder. Interpret this measure alongside refusals and unfinished work.

For a process station, `done` counts parcels that have departed. A blocked completion still occupies a position. `started = done + blocked + working`. Entry done counts admissions and exit done counts handoffs. Peak occupancy includes incoming reservations, and mean wait is the average queue delay among jobs that started. Progress samples the oldest active job, or equals one when only completed jobs block the server pool.

The four fields `busyMs`, `blockedMs`, `idleMs` and `pausedMs` sum to elapsed milliseconds times server count. A stopped station assigns every position to paused time, including otherwise idle positions. Utilization divides active service time by total installed server time. Entrance and exit points have no server clocks. Transfer totals include departures, trips still in motion and the actual metres completed along each link. Reported travel is parcel distance. Worker steps require a separate movement model.

## Scale and limits

The event calendar stores only pending work and active transfers. Offers are generated on demand. Finished originals leave memory unless an observer retains them. Imported feeds, pending queues, intervention history and geometry still consume memory. A single trace reruns the entire elapsed shift, so tracing each of 100,000 parcels separately would be expensive.

The base model assumes fixed routes, continuously available exit handling, dedicated server pools and no retries or returns to earlier nodes. The default free-flow setting allows overlapping traffic in either direction. Positive `laneGap` enables [shared aisle reservations](LANES10.md) with staging waits and limited headway. An optional stable draw key on each arrival preserves service and routing draws when [connecting hubs](NETWORK10.md). Shared forklifts, worker travel between desks, collision avoidance, ergonomic reach, power limits and synchronized machine movements require additional constraints. Use observed service and arrival data and validate a separate set of shifts before drawing operating conclusions.

Run `node --test test/engine9.test.js` to exercise transfer reservations, stops, queueing, deadlines, weighted routing, reproducibility, 100,000 originals and a 64-node workflow.

