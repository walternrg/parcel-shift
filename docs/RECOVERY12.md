# How long can Madrid hold its next departure?

In the synthetic [Madrid case](../kit/international.js), a Miami feeder runs 75 minutes late. Holding the Madrid–Barcelona connection lets more Miami parcels get aboard. The same transfer also carries Hong Kong freight bound for Paris. Moving it changes who can board the next departure in Barcelona.

## The limit is visible one parcel at a time

All 4,040 original parcels, priorities, destinations and promises stay fixed. The initial comparison includes keeping the timetable, a 15-minute hold, an extra 400-slot vehicle 20 minutes later, and both interventions. A separate minute-by-minute search adds the 10- and 11-minute rows below.

| Decision | On time at final hub | Newly on time | Newly missed | Added cost | Estimated net value | Meets constraints |
|---|---:|---:|---:|---:|---:|---|
| Keep schedule | 3,703 | 0 | 0 | 0 | 0 | Yes |
| Hold 10 min | 3,923 | 220 | 0 | 180 | +2,460 | Yes |
| Hold 11 min | 3,944 | 242 | 1 | 198 | +2,694 | No |
| Hold 15 min | 3,840 | 330 | 193 | 270 | +1,374 | No |
| Extra trip | 4,001 | 298 | 0 | 1,800 | +1,776 | Yes |
| Hold 15 min and add trip | 3,847 | 337 | 193 | 2,070 | −342 | No |

The extra vehicle maximizes on-time outcomes among these eligible options. The 10-minute hold yields a higher estimated net value at the assumed prices. The initial four alternatives alone would miss it.

**Follow original 2170.** It moves through Hong Kong, Dubai, Madrid, Barcelona and Paris. At 10 minutes of hold it clears Barcelona sorting 109.402 seconds before loading closes. At 11 minutes it clears 1.043 seconds after closing. Its Paris connection changes from `North` to `NorthLater`. Changing the Madrid departure changes the unload order and the queue at Barcelona. The effect on that parcel exceeds the single extra minute.

**Try a different delay.** If the feeder runs 60 minutes late instead of 75, the same 10-minute hold gains seven on-time handoffs and loses 70, for a net change of −63. Each delay gets its own fresh reference. The study tests the selected action without choosing a new one after seeing each outcome.

## Reproduce it

Run this from the repository root with Node.js. All times inside a network file are elapsed minutes from a common UTC start, apart from the explicit millisecond inputs and events documented in the [network guide](NETWORK10.md).

```js
const R = require('./kit/recovery.js')
const I = require('./kit/international.js')
const network = I.demo()
const initial = R.run(network)
console.table(initial.plans.map(p => ({
  plan: p.id, onTime: p.onTime, gained: p.gained, lost: p.lost,
  cost: p.cost, netValue: p.value, eligible: p.eligible
})))

const times = R.holds(initial, 20)
console.table(times.rows)
if (times.best.hold > 0) {
  const checked = R.run(network, { hold: times.best.hold })
  console.table(R.stress(checked, 'hold', [60, 75, 90]).rows)
}
const edge = R.run(network, { hold: 11 })
const { before, after } = R.trace(edge, 'hold', 2170)
console.table(before.trace)
console.table(after.trace)
```

For the smaller four-hub Atlantic example, pass `R.demo()` to `R.run`. Its own Miami feeder has a 75-minute delay. That example has no onward Paris promise. The 15-minute hold raises its on-time count from 1,563 to 1,876, with zero newly missed promises.

## Try 100,000 originals

The [larger fixture](../examples/network-scale.json) contains a 20-minute delay on the final western feeder. Compare the default hold with a 2,500-slot additional vehicle, keeping all other assumptions unchanged.

```js
const R = require('./kit/recovery.js')
const network = require('./examples/network-scale.json')
const report = R.run(network, {
  upstream: 'West10', connection: 'Run20', extraSlots: 2500
})
console.table(report.plans.map(p => ({
  decision: p.id, onTime: p.onTime, late: p.late,
  stranded: p.stranded, gained: p.gained, lost: p.lost
})))
```

| Timetable | On time | Late | Stranded |
|---|---:|---:|---:|
| Original | 96,658 | 1,002 | 2,340 |
| 15-minute hold | 97,546 | 2,454 | 0 |
| Additional trip | 97,902 | 2,098 | 0 |
| Hold and additional trip | 97,546 | 2,454 | 0 |

All three changes clear the stranded queue. Their effects on deadlines differ. With the assumed prices, the additional trip alone wins. These figures are conditional on the sample's exact handling times, departure slots and prices. See [the scale guide](SCALE10.md) for the original network benchmark.

## Configure the decision

Use `R.run(network, options)` with an ordinary [network input](NETWORK10.md). Defaults are **illustrative**, including the prices. Replace them with a single consistent currency and actual local assumptions. Monetary inputs accept up to two decimal places. The model calculates value in integer hundredths.

| Option | Default | Meaning |
|---|---:|---|
| `upstream` | West | Active inbound trip whose absolute transport delay varies in a stress test |
| `connection` | Early | Active onward trip, later in the timetable and on an adjacent link of at least one declared service |
| `hold` | 15 | Minutes to move the advertised departure and the booking cutoff together, 1–1,440 |
| `extraAfter` | 20 | Minutes after the **original** advertised departure for the additional trip, 1–1,440 |
| `extraSlots` | 400 | Additional trip's parcel-count limit, 1–100,000 |
| `holdPerMinute` | 18 | Incremental expense per minute of hold |
| `extraCost` | 1,800 | Fixed incremental cost of scheduling the extra vehicle, even when it ends up empty |
| `missCost` | 12 | Assumed cost of one failure to finish on time at the final modeled hub |
| `budget` | 2,500 | Maximum additional spend per decision |
| `maxLost` | 0 | Maximum number of previously on-time originals allowed to miss |
| `protectPriority` | 0 | No newly missed promises permitted for numeric priorities at or below this threshold. Use −1 to disable this separate guard |

The pressure on routes comes from the full network. All alternatives rerun every impacted sort and departure. Each comparison reconciles original IDs, service, release times, classes, weights, volumes and promises. A service's `priority` is a booking order, with zero first. It affects boarding within the existing model. The priority guard only affects the decision.

- **Value** equals (newly on time − newly missed) × assumed cost of a miss − added expense. Each miss carries the same charge, including an unfinished or refused parcel. The model assigns no monetary value to making an already-late parcel less late. Check elapsed times and undelivered counts separately.
- **Eligibility** requires the budget, aggregate loss limit and protected-priority limit to pass. One gained parcel cannot offset a protected loss. A plan can be eligible and still lose money.
- **Selection** keeps the original schedule unless an eligible intervention has strictly positive net value. Among eligible interventions, higher value wins. Ties favor fewer displaced orders, fewer undelivered originals, more on-time handoffs, lower cost and then menu order. For the minute search an otherwise exact tie favors the earlier departure.
- **Timing** changes the onward advertised schedule. A transport delay on a trip keeps its prior boarding cutoff. An existing delay on the onward trip remains in effect when its schedule moves. Verify that booking can actually be extended and that the original cutoff has not already passed.
- **Extra capacity** uses a new trip on the same lane with the same transit duration, cutoff lead, unloading duration and optional [weight and volume limits](CARGO11.md). It begins with zero transport delay and can precede the held departure if its offset is smaller. The model requires one unused schedule slot and a feasible timetable within the 30-day input horizon. It assumes independent vehicles, crews, ramp access and departure permission. No fleet or staffing reservation is made.

## Inspect the evidence

`report.plans` contains `keep`, `hold`, `extra` and `both`. Each plan includes a complete network and simulation result. `report.best` is one of these four alternatives. `R.holds(report, limit)` evaluates the reference and all whole-minute holds up to the supplied limit, default 20 and maximum 45. It returns compact rows and a separate best row. Use that row's positive hold in a new `R.run` to inspect its full ledger.

- `gainedIds` and `lostIds` compare the same original under each alternative. The service breakdown exposes gains and losses even when the total stays constant.
- `missed` counts every original outside the on-time total. `late` counts completed final handoffs after the promise. The rest are `undelivered`, split into `stranded` (no onward connection), `closed`, `refused` and `unfinished`.
- `completedGains` and `completedLosses` count transitions between completed and undelivered. Among originals completed in both plans, `accelerated`, `delayed`, `worstDelayMs` and `worstId` show changes even when deadlines are unaffected.
- `R.csv(report, planId)` returns one paired row per original. Its before and after timestamps denote terminal events. Only `late` and `onTime` indicate a completed final handoff. `R.trace(report, planId, originalId)` replays that original on both complete networks.
- `R.stress(report, planId, delays)` accepts 2–12 distinct absolute feeder delays in whole minutes. `robust` means the fixed action stays eligible with nonnegative net value at **every tested delay**. These scenarios have no probabilities. Passing them gives no guarantee about untested delays or real operations.
- `steps`, `holdSteps` and `stressSteps` are synchronous generators for progress and cancellation. Each yields a completed count, total and label. The final return value is the corresponding report.

These are planning estimates. Use independent carrier records for validation, and include actual exceptions, capacity and cutoff authority before making an operational choice. The [tests](../test/recovery12.test.js) reproduce the one-minute boundary, priority displacement, cargo rules, budget thresholds, delayed feeder stress and browser parity.

## Service targets across hold and capacity choices

The [interactive search](https://walternrg.github.io/parcel-shift/#target) can rank by minimum spend for an on-time requirement. To reproduce a target and verify the schedule independently, start from the repository root.

```js
const {recovery, international, target} = require('./main.js')
const input = international.demo()
const report = recovery.run(input, international.settings())
const trials = recovery.targetTrials(report, 20)
const result = target.solve(report, trials, 100)
console.table(result.frontier)
if (result.best) {
  const choice = result.best
  const paired = recovery.run(input, {...report.options, hold: choice.hold || report.options.hold})
  const plan = paired.plans.find(p => p.id === choice.id)
  console.log(plan.onTime, plan.cost, plan.delayed)
  console.table(recovery.stress(paired, plan.id, [65, 70, 75, 80, 85]).rows)
} else {
  console.log(result.required - result.closest.onTime, 'short of target')
}
```

Reuse trials only for changes to the target percentage on the same report. Keep the input, costs, service protections, budgets and configured departures fixed. Rebuild the report and trials for any other change. Use `targetSteps` for incremental progress. Trial summaries omit individual traces. Applying a selected row in the browser reruns the schedule and checks counts, cost and eligibility against the trial.

The search keeps the original timetable and the three configured changes, plus every whole-minute hold in range with and without the extra trip. Repeated timetables are counted once. Each option faces the same demand, priority protection, budget and newly missed limit. A qualifying plan needs enough on-time handoffs to meet the whole-network percentage. This goal can select a plan with negative estimated net benefit. Ties on cost favor more on-time handoffs, then fewer newly missed promises, then original order. The frontier lists the improving on-time counts as cost increases. A missing winner means no eligible tested plan reached the target.

The example's 100% plan qualifies at only five of the nine default delay cases. The cases have no probability weights. This count is not an estimated success probability. Look at a changed feeder delay before committing to any plan.
