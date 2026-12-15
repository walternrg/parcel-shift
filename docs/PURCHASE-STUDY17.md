# Can changing queue order avoid a $25,000 purchase?

[Open Before you buy](https://walternrg.github.io/parcel-shift/#buy) to compare eight plans on the same 2,000 synthetic arrivals. The default quote assumes 1.25 seconds each to load and unload a cart. Retrieving an item in deadline order adds three seconds.

**With arrival order fixed, the equipment saves $11,250 over 250 shifts.** The four choices are to keep the operation, shorten the route, buy equipment or do both. On the 5 m route, the equipment gets 80 more items to the bay on time. The modeled cost drops from $68,000 to $56,750.

**Allow deadline order and the equipment costs $28,750 more.** The other four plans repeat the same choices with the earliest deadline first. Both 5 m plans using this rule meet every deadline. The route and queue changes cost $2,000 together, assuming zero queue setup and operating charges. Adding equipment brings the cost to $30,750.

The model compares the cheapest plan within the selected limits on each side of the purchase. Each can use a different route or queue rule. Try a $30,000 queue setup cost. The best plan without equipment uses deadline order ($32,000). The best with equipment keeps arrival order ($56,750). Ties favor skipping the purchase.

The one-time queue setup price that ties the two policy groups is `queueSetupLimit`. It compares the cheapest fitting deadline-order plan with the cheapest fitting arrival-order plan, allowing equipment on either side. It holds the per-shift queue fee fixed. In the example, $56,750 minus $2,000 leaves **$54,750** for setup before those two policies tie. This is a different comparison from the $28,750 equipment premium. A negative limit means even zero setup cost loses. A missing comparison returns `null`.

## How much time does a worker need to reach the right carton?

[Deadline order](CART-ORDER16.md) requires visible due times and access to waiting cartons throughout the floor. The model adds retrieval time once per item at intake. The cart still takes staged freight in order. Measure extra walking, searching and moving other cartons during a busy arrival wave.

In the demo, the short route without equipment needs room outside intake for 134 waiting items at three extra seconds. **Change that to four seconds** and the peak reaches 238. The shift ends with 1,917 delivered on time, 25 late and 58 unfinished. All four deadline-order plans exceed the 150-item limit. The original arrival-order options remain available.

We repeated the comparison on 24 additional synthetic shifts, seeds 992001–992024. Each row covers the same 48,000 items on the 5 m route. Peak waiting is the largest outside queue on any shift.

| Queue and extra retrieval time | Equipment | On time | Late | Unfinished | Peak waiting | Shifts within limit |
|---|---|---:|---:|---:|---:|---:|
| Arrival order | No | 45,025 | 2,975 | 0 | 89 | 24 |
| Arrival order | Yes | 46,821 | 1,179 | 0 | 75 | 24 |
| Deadline order, 3 s | No | 48,000 | 0 | 0 | 145 | 24 |
| Deadline order, 3 s | Yes | 48,000 | 0 | 0 | 137 | 24 |
| Deadline order, 4 s | No | 46,259 | 356 | 1,385 | 247 | 0 |
| Deadline order, 4 s | Yes | 46,849 | 118 | 1,033 | 233 | 0 |

At three seconds the queue option reversed the buying decision on **all 24 shifts**, with only five outside spaces to spare at peak. At four seconds every deadline-order plan exceeded the limit on every shift. Faster handling with arrival order again cost least on all 24.

## What if one more batch arrives?

Select **2,050**, **+3 s** and **Require all deadlines**. The volume control generates a fresh synthetic manifest for each size. Within a size every plan uses identical arrivals. Imported shifts retain their original rows and have no volume control.

| Plan on the 5 m route | On time out of 2,050 | Peak waiting | Meets every deadline within 150 spaces |
|---|---:|---:|---|
| Arrival order | 1,898 | 89 | No |
| Arrival order and equipment | 1,991 | 70 | No |
| Deadline order | 2,050 | 188 | No |
| Deadline order and equipment | 2,050 | 174 | No |

The default cost ranking allows late items for a fee. At this volume, it favors the equipment in arrival order while missing 59 deadlines. Making all deadlines mandatory leaves **no qualifying plan**. There is no price comparison. Check whether the space is usable or the retrieval delay can change before treating a different input as a solution.

The same problem occurs in the 24 additional demand patterns at 2,050 items. Both short-route deadline-order plans meet all 49,200 deadlines and exceed the space limit every time. The two short-route arrival-order plans fit every time and deliver 45,652 and 47,676 on time respectively. These results appear under `busy` in the queue study.

## Why test the route first?

The [cart](CART16.md) carries at most two cartons. Even with every trip full, 2,000 cartons require 1,000 outbound trips. At 12 m with existing handling times, the optimistic minimum is **9 hours 29 minutes**. It uses empty-cart travel times, ignores waiting and breaks, and omits the last return. Faster scanning cannot fit that much travel and handling into eight hours.

The example uses seed 5721, four floor workers and one dedicated cart operator. Dispatch stops for 18 minutes at minute 200. The operator takes a 30-minute break after finishing any trip active at minute 240. Both ends use assisted transfers. One quote cuts dispatch work from 16 to 10 seconds per item. The other cuts loading and unloading from 2.5 to 1.25 seconds each per trip. We test the quotes separately.

| Example in arrival order | On time at bay | Late | Unfinished | Peak waiting outside intake |
|---|---:|---:|---:|---:|
| Keep 12 m | 942 | 585 | 473 | 505 |
| Faster dispatch, 12 m | 941 | 586 | 473 | 504 |
| Faster handling, 12 m | 1,133 | 514 | 353 | 406 |
| Shorten to 5 m | 1,868 | 132 | 0 | 76 |
| Faster dispatch, 5 m | 1,868 | 132 | 0 | 75 |
| Faster handling, 5 m | 1,948 | 52 | 0 | 69 |

Shortening the route alone recovers **926 deadlines**. Only the 5 m options in this table fit. The model screens for peak waiting after each run and keeps all arrivals, including overflow. Check the floor area, aisle access and whether the shorter route can physically fit.

## Which quotes pay for themselves in arrival order?

The model charges $2,000 once for the route, $25,000 once for equipment and $15 per shift to operate it. A late delivery costs $2 and an unfinished item costs $5. Each item incurs at most one charge. Staffing stays fixed.

Each projection repeats one demand pattern for 250 shifts. On the 5 m route in arrival order, every item finishes. To cost less, equipment must avoid more than $115 in penalties per shift. That takes **at least 58 fewer late deliveries**. In the example, 80 fewer save $160 per shift. After running costs, $145 per shift covers the price on shift 173.

On the same 24 additional shifts, gains and new misses track individual items against the short route alone. The last column gives the range across 24 separate projections.

| Equipment on the 5 m route | On time | Gained | Newly missed | Equipment costs less | Savings after equipment costs |
|---|---:|---:|---:|---:|---:|
| Dispatch task at 10 s | 45,052 | 27 | 0 | 0 of 24 | −$28,750 to −$26,750 |
| Load and unload at 1.25 s each | 46,821 | 1,796 | 0 | 24 of 24 | $3,750 to $18,250 |
| Same offer at 1.50 s each | 46,566 | 1,548 | 7 | 18 of 24 | −$2,250 to $9,750 |

A quarter-second slowdown at each end makes the purchase cost more in 6 of 24 cases. Measure both transfers under load. The shifts vary arrival timing, deadlines and carton mix within one wave model. They cannot establish the probability of savings at a site. Check actual demand, reliability, congestion, costs, downtime and newly missed shipments before deciding.

## Reproduce or change the inputs

Use Node.js 22.2 or newer in the repository root. The [queue study](../tools/queue-purchase-study.js) checks 600 shift histories across three combinations of volume and retrieval time, eight plans and 25 demand patterns. The [original study](../tools/purchase-study.js) defaults to four plans per comparison and checks 300 histories across three task times. Both print aggregate JSON and separate the example from the 24 additional shifts in `holdout`.

```sh
node tools/queue-purchase-study.js
node tools/purchase-study.js
```

For one comparison, run `node tools/purchase-study.js --input settings.json` or pass JSON on standard input. This command reproduces the browser's eight-plan example.

```sh
printf '%s\n' '{"offer":{"kind":"handling","target":1.25,"distance":5},"queue":{"extra":3,"setup":0,"perShift":0}}' | node tools/purchase-study.js --input -
```

The [purchase module](../kit/purchase.js) accepts the same object in `run(settings)`. Money is in **whole cents**.

- `plan` is a complete shift plan, such as the floor settings exported by Cart.
- `rows` replaces generated arrivals with anonymous records from [ShiftInput.parse](../kit/shift-input.js). Use whole milliseconds, metres and kilograms.
- `cart` overrides individual settings such as `{"distance":9}`. The example schedules a 30-minute break halfway through the shift.
- `offer` sets route `distance` in metres and `target` time in seconds. Choose `kind` from `intake`, `exceptions`, `dispatch` or `handling`. Handling applies the target to each end of a trip.
- `cost` accepts `price`, `routeCost`, `perShift`, `lateCost`, `unfinishedCost`, `shifts` and `space`. The last two are counts. Set `cost.requireAll` to `true` to exclude any plan with a late or unfinished item. It defaults to off.
- Omit `queue` for four plans. To test both rules, start with `plan.priority` false and supply `queue.extra` in seconds per intake. Optional `queue.setup` and `queue.perShift` charge deadline-order plans once and per shift respectively. Both default to zero. Retrieval time also applies when the quote changes intake speed.

In an eight-plan report, `original` ranks the first four and `decision` ranks all eight. A positive `advantage` means buying costs less. A negative `maxPrice` means even free equipment costs more to use over the period. If either side has no fitting plan, the comparison is unavailable. Gains and losses in `metrics` use the unchanged operation as baseline. In `comparison` they track changes between the two cost finalists.

The command omits shipment records. Settings, cost assumptions and aggregate results can still be sensitive.
