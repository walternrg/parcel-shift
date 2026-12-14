# From packing to scheduled departures

The [dispatch study](index.html#dispatch) connects a completed fulfillment simulation to a primary trip and an optional relief trip. In the warehouse choose **Plan departures**. The study uses the full shift even while the warehouse animation is paused earlier. It reads each order's actual simulated packing finish, preserves its ID and keeps unfinished work visible.

## When a five-minute wait helps and hurts

The synthetic example packs all 270 orders. With two trips of 135 slots each, 17 orders are still stranded. The first cutoff comes too early to use the last 17 slots. The second trip has no spare space.

| Primary departure | Loading closes | Primary | Relief | Stranded | On time | Late | Gained | Lost |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 60 min | 55 min | 118 | 135 | 17 | 154 | 99 | 0 | 0 |
| 65 min | 60 min | 135 | 135 | 0 | 184 | 86 | 34 | 4 |
| 70 min | 65 min | 135 | 135 | 0 | 173 | 97 | 34 | 15 |

Gains and losses count distinct orders that cross their downstream deadline relative to minute 60. The new schedule leaves the warehouse simulation, relief departure and deadlines unchanged.

Select **Try +5 min** and inspect the four orders that lose their on-time arrival. Two individual outcomes explain the tradeoff.

- **O118** finishes packing at 55 min 36.460 s. Originally it misses cutoff and arrives at minute 155 on relief. The later primary trip lets it arrive at minute 95, ahead of its deadline at 126 min 35.188 s.
- **O027** already fits on the first trip. Its deadline is 90 min 26.783 s. The arrival moves from minute 90 to minute 95 and becomes late.

The green bar marks the highest on-time count among the tested schedules. These are synthetic results, and a different mix of releases, stock, due times or staffing can change the tradeoff. The tool assigns equal importance to each downstream promise.

## Make a plan

Choose **Edit schedule** in the browser. Save and reload plan JSON separately from your warehouse input. Reuse the same warehouse input to reproduce a study. A changed warehouse run starts a new study.

```json
{
  "depart": 60,
  "cutoff": 5,
  "capacity": 135,
  "minutes": 30,
  "reliefDepart": 125,
  "reliefCapacity": 135,
  "promiseMinutes": 65
}
```

| Input | Meaning and defaults |
|---|---|
| `depart` | Primary departure minute from shift start. Defaults to half the shift rounded up. |
| `cutoff` | Booking lead in minutes for both departures, from zero through `depart`. Defaults to five or the departure minute if earlier. |
| `capacity` | Primary slots, 1–100,000. Defaults to half the order count rounded up. |
| `minutes` | Shared transit duration, at least one minute. Defaults to 30. |
| `reliefDepart` | Relief departure minute, strictly later when enabled. Defaults to shift end plus the cutoff lead or one minute after the primary, whichever is later. |
| `reliefCapacity` | Relief slots, 0–100,000. Zero disables relief. Defaults to half the order count rounded up. |
| `promiseMinutes` | Extension added to each original packing deadline to obtain the arrival deadline. Defaults to 65 minutes. Changing it in the browser starts a new reference. |

Plan inputs are integers. Minute fields range from 0 to 43,200 unless further restricted. The browser displays elapsed hours, minutes and seconds from shift start. Order rows and CSV use integer milliseconds. The original packing status remains separate from the downstream result.

## Reproduce the study

```sh
node kit/cli.js dispatch @demo --project
node kit/cli.js dispatch @demo --departures
node kit/cli.js dispatch @demo --trace O118
node kit/cli.js dispatch @demo --csv
```

For your own shift, replace `@demo` with the fulfillment JSON path. Pass `--plan plan.json` to test a saved timetable or add `--compare proposal.json` to compare it with another plan.

```js
const {fulfillment: F, dispatch: D} = require('./main.js')
const warehouse = F.run(F.demo())
const baseline = D.run(warehouse)
console.table(D.sweep(warehouse, baseline.plan))
const change = D.compare(warehouse, baseline.plan, {depart:65})
console.log(change.gained, change.lost, change.lostIds)
console.log(D.csv(change.proposal))
```

`D.compare` overlays the proposed changes on the normalized reference. Both plans share the same fulfillment run and promise extension. `D.sweep` tests five-minute increments within 15 minutes either side of the current primary departure. It omits infeasible times, moves the cutoff with departure and keeps relief fixed. Preview gains and losses compare each candidate to the current plan. After applying a change, the ledger compares the selected schedule with the pinned reference.

## Accounting and limits

One completed order consumes one slot. Booking considers the earliest downstream promise, earliest packing finish and case-sensitive order ID in that order. Finishing exactly at cutoff is eligible. A primary miss or slot denial leaves an order eligible for relief. `rolled` counts orders actually booked on relief. Orders without a packing finish are `unfinished`. Packed orders without a booking are `stranded`. The booked orders are `onTime` if arrival is at or before the extended promise and `late` otherwise.

The order ledger reconciles in two ways.

- Total orders equal unfinished plus stranded plus on-time plus late.
- Packed orders equal primary loads plus relief loads plus stranded.

This model assumes a single destination, fixed transit, no split shipments and immediate availability at the pack handoff. It does not add a second origin handling pass. Dock labor, staging congestion, weight, volume, downstream sorting and last-mile service remain outside this two-trip study. The [network model](NETWORK10.md) handles multiple hubs and [vehicle payload constraints](CARGO11.md) separately. Use anonymous order IDs in shared reports.
