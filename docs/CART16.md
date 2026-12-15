# How close should dispatch be to the shipping bay?

A warehouse can finish every scan before its deadline and still miss the truck. In the synthetic five-metre example, dispatch releases all 2,000 items on time. **Five miss their deadlines at the bay.** Two ride the same cart and miss by just 1.677 seconds.

Use this comparison to decide which layout to measure on site. Keep the same arrivals, service promises, equipment, people and break policy across alternatives. Count an item as on time when unloading finishes at the bay by its deadline. The model ends there. It does not simulate the truck departure.

## Four layouts on one shift

The [example](../kit/cart.js) uses seed 5721, eight hours and **five people**. One receives, one handles exceptions, two dispatch and one operates the cart. The powered line has no dedicated worker. Its five seconds of handling per standard carton are split between receiving and dispatch. Dispatch closes for 18 minutes starting at minute 200.

| One-way lane | On time | Delivered late | Unfinished | Peak outside intake | Trips started | Two-item trips |
|---|---:|---:|---:|---:|---:|---:|
| 12 m | 1,110 | 523 | 367 | 401 | 817 | 816 |
| 5 m | 1,995 | 5 | 0 | 76 | 1,004 | 996 |
| 4 m | 2,000 | 0 | 0 | 69 | 1,006 | 994 |
| 3 m | 1,997 | 3 | 0 | 69 | 1,021 | 979 |

These first runs assume continuous cart coverage. At 12 m, 355 unfinished items remain upstream and 12 wait in staging. A full staging area makes dispatch staff hold finished units, which can block the earlier stations. At 5 m, the shorter trip recovers 885 deadlines and loses none. Even the 4 m result needs room for 69 items outside intake at the peak.

### Follow the five misses at 5 m

Each of these items was due at **04:43:12** from shift start. Trip numbers below begin at one as in the exported changes CSV.

| Trip | Synthetic references | Unloading finished | Time late |
|---|---|---:|---:|
| 647 | PK-001008, PK-000976 | 04:43:13.677 | 1.677 s |
| 648 | PK-001109 | 04:43:37.461 | 25.461 s |
| 651 | PK-001073, PK-000969 | 04:44:48.813 | 96.813 s |

The table lists the late items only. A companion on the same trip can have a later deadline. The first pair is close enough that a small timing error could change its status. Compare observed travel and handoff times before treating those seconds as meaningful.

### Why 3 m can lose to 4 m

Moving the bay closer changes when dispatch frees its stations and how often two cartons travel together. The effects reach the exception queue. On the 3 m lane, PK-001154 enters that queue **139.280 seconds earlier** than at 4 m. It then waits 1,010.707 seconds for service, compared with 498.822 seconds at 4 m. The shorter trip cannot overcome that extra wait. It finishes 192.334 seconds late at 3 m and 140.665 seconds early at 4 m.

The 3 m layout recovers all five misses from the 5 m case, while PK-000990, PK-001060 and PK-001154 become late. A net gain of two hides three new failures. Check changed references when a priority account or an earlier carrier cutoff matters.

## Repeat with a cart operator break

The second comparison schedules a 30-minute break at minute 240. A trip already underway finishes its return and final turn before the break starts. No relief operator covers the lane. Other stations retain their original schedule. Across the twelve additional seeds 825001–825012, each layout sees the same 24,000 arrivals. The route lengths stay fixed throughout.

| Lane | Seed 5721 with break, out of 2,000 | Twelve shifts with continuous coverage | Twelve shifts with break |
|---|---:|---:|---:|
| 12 m | 942 | 13,057 | 11,161 |
| 5 m | 1,868 | 23,928 | 22,492 |
| 4 m | 1,920 | 23,993 | 23,108 |
| 3 m | 1,941 | 23,981 | 23,398 |

**The preferred distance changes with coverage.** Under continuous coverage the 4 m layout meets 12 more promises than 3 m. With the break, the 3 m layout improves the total on all twelve shifts. It recovers 322 deadlines and loses 32 previously met deadlines compared with 4 m. Those 32 need individual review before accepting the net gain of 290.

Use the break schedule the site actually expects. Continuous coverage is a comparison case. It could require relief staffing that this study does not price. The synthetic results cover these four designs and this demand pattern only.

## What the model assumes

- **One cart and one dedicated level lane.** Distances measure cart center travel each way. The worker accompanies the loaded cart and returns with it empty. The [motion model](CART-MOTION16.md) includes mass, resistance, available force, power, acceleration, a speed cap and braking. It omits crossing traffic, inclines, detours, fatigue and aisle conflicts.
- **Twelve waiting spaces.** The first eligible item waits up to six seconds from staging admission for a companion. Only the next item in dispatch order can join it. If that item cannot ride together, the first goes alone. The cart must return and finish turning before it can load again.
- **One 1.60 × 0.72 m roller deck.** The assumed payload limit is 90 kg. Maximum carton width is 0.72 m and height is 0.80 m. One carton can be up to 1.56 m long. A pair must each fit a 0.78 m position and meet the combined mass and motion limits. The model uses the supplied orientation, with no stacking or rotation. These figures describe the example and confer no equipment rating.
- **Assisted lateral transfers.** The load moves onto the cart in 2.5 seconds and off in another 2.5 seconds. Both positions transfer together. Each end adds a four-second turnaround. Measure those tasks separately if the site moves cartons one at a time or uses manual handling.
- **Every arrival counts.** Unfinished work includes units upstream, staged, on a trip without completed unloading, or diverted to unresolved special handling. A completed unload counts even if the cart returns after cutoff. A failed size, payload or motion screen never earns a successful delivery.

## Reproduce the comparison

Run these commands in the repository root with Node.js 22.2 or newer. The [regression tests](../test/cart-cases16.test.js) check all 104 shift histories, including the eight original runs and 96 fresh runs.

```sh
node tools/cart.js
node --test test/cart-cases16.test.js
```

To print the fresh totals independently, use the same fixed distances for each seed. Supplying the rows from the first run preserves identical deadlines and dimensions.

```sh
node - <<'JS'
const C = require('./kit/cart.js')
const {check} = require('./kit/cart-check.js')
const distances = [12, 5, 4, 3]
for (const pause of [0, 30]) {
  const onTime = [0, 0, 0, 0]
  for (let seed = 825001; seed <= 825012; seed++) {
    const shift = {...C.example(), seed}
    let rows
    for (const [i, distance] of distances.entries()) {
      const run = C.run(shift, rows, {distance, breakAt: 240, pause})
      if (!check(run).ok) throw Error('Invalid shift ledger')
      rows ??= run.floor.rows
      onTime[i] += run.summary.onTime
    }
  }
  console.log({pause, distances, onTime})
}
JS
```

## Before moving a station

1. Measure the actual cart path and count usable waiting spaces. Check clearances, equipment limits, access and available personnel with the site team.
2. Record separate travel, loading, unloading and turn times. Use the [field comparison](CART-FIELD16.md) on anonymous trips, reserving a later shift to check travel timing.
3. Run the actual arrival mix, breaks and deadlines through the [local command line](CART-CLI16.md). Check missed references as well as peak queues and stations blocked by a full lane.
4. Compare the predicted queue peaks and bay times against a shift held out from tuning. The [ledger check](CART-CHECK16.md) verifies internal accounting and timing. Site measurements are still required to judge operational fit.
