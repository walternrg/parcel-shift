# Can a different queue order rescue deadlines?

[Open the queue comparison](https://walternrg.github.io/parcel-shift/#queue) to try the same five-metre lane and 30-minute cart operator break with two ways to choose the next item. On the synthetic example, arrival order delivers **1,868 of 2,000** items on time. Earliest deadline first delivers **2,000** if workers can retrieve each item without extra delay.

The decision depends on how long it takes to find and reach a particular carton. **At four extra seconds per item, 58 previously on-time shipments miss their deadlines on this same shift.** Check the time cost and queue space before relying on the higher total.

Try **Edit transfer** in the queue comparison. Change **Added pickup time (s)** to 3, run the comparison, then repeat at 4. Keep the rest of the settings fixed. Compare the newly missed deadlines, unfinished count and peak outside intake.

## What changes on the floor

The [cart example](CART16.md) has one receiver, a powered line, one exception worker, two dispatch workers and one dedicated cart operator. The shift lasts eight hours. Dispatch pauses for 18 minutes starting at minute 200. The cart operator's break is scheduled at minute 240. Any trip in progress finishes its return and final turn first.

Arrival order serves the oldest waiting work at each station. The trial gives the earliest deadline priority among available items, including those waiting outside intake. Deadline order also affects which finished units get the next available downstream space. Work already in progress continues. **The cart still takes items in dispatch completion order.** It can pair adjacent compatible items and holds no more than two.

The model assumes due times are known, queues are accessible and staff can identify any waiting item. A full lane, stacked cages or buried labels may prevent that choice. The first comparison includes no extra search, sorting or walking time. Two additional comparisons charge three or four seconds to every trial intake, including exception items. These are simplified allowances for retrieval. The simulation does not reproduce the physical search through a stack.

## The example shift

The table uses seed 5721. All counts refer to the same 2,000 arrivals, with a successful delivery measured at the end of unloading at the bay.

| Policy | On time | Late | Unfinished | Peak waiting outside intake |
|---|---:|---:|---:|---:|
| Arrival order | 1,868 | 132 | 0 | 76 |
| Deadline order, no extra time | 2,000 | 0 | 0 | 73 |
| Deadline order, 3 s extra | 2,000 | 0 | 0 | 134 |
| Deadline order, 4 s extra | 1,917 | 25 | 58 | 238 |

Three seconds preserves the deadline count but increases peak waiting outside intake from 73 to 134 units. Four seconds recovers 107 deadlines relative to arrival order while losing 58 others. Those two groups deserve separate review.

### Why one second matters

One receiver must spend eight seconds on each of 2,000 arrivals and another 2.5 seconds preparing each of 1,720 standard cartons. The total is 20,300 seconds. Adding four seconds per arrival brings the required work to 28,300 seconds of the 28,800 available. **Only 8 minutes 20 seconds remain for blocking and idle time.** In the four-second example the receiver spends over 20 minutes holding completed work for downstream space. At cutoff, 51 items still await intake service and one is in service. Four more remain elsewhere upstream and two are on the cart.

These are the consequences of one staffing plan and demand pattern. The point where deadlines slip depends on the site. Flat per-item charges can understate retrieval costs when queues grow.

## Test the same policies across new demand

We fixed the policies and reran them on 24 additional synthetic shifts using seeds 991001–991024. Each row uses the same 48,000 arrivals and deadlines. The example seed is excluded. Each condition starts from the five-metre route with a 30-minute operator break, a 1.35 m/s cap and assisted cart loading and unloading of 2.5 seconds each. Changes in speed, break length or transfer time apply to both policies. Additional retrieval time applies only to deadline order.

| Condition | Arrival order on time | Deadline order on time | Gained | Newly missed | Trial unfinished | Trial peak outside |
|---|---:|---:|---:|---:|---:|---:|
| Original settings | 44,993 | 48,000 | 3,007 | 0 | 0 | 85 |
| Speed cap 1.05 m/s | 43,945 | 48,000 | 4,055 | 0 | 0 | 97 |
| Operator break 45 min | 43,224 | 47,922 | 4,698 | 0 | 0 | 149 |
| Load and unload 3.5 s each | 43,399 | 48,000 | 4,601 | 0 | 0 | 119 |
| Retrieval adds 3 s | 44,993 | 48,000 | 3,007 | 0 | 0 | 149 |
| Retrieval adds 4 s | 44,993 | 46,016 | 2,473 | 1,450 | 1,446 | 249 |

Gained and newly missed count changes for the same items within the same shift. Trial peak outside is the largest simultaneous queue awaiting intake on any of the 24 shifts. At four extra seconds the net gain of 1,023 includes **1,450 new misses**. The 1,446 unfinished items are a separate cutoff count and can overlap the missed-deadline groups.

All runs use the same synthetic wave structure, staffing, carton profiles and fixed service times. Outside intake has no modeled space limit. Staff coverage is continuous except for the specified dispatch interruption and operator break. The 1.05 m/s case uses the cap fitted to the [synthetic timing example](CART-FIELD16.md). No results establish achievable output, equipment ratings or safe working conditions at a particular facility.

## Reproduce locally

Run from the source directory with Node.js 22.2 or newer.

```sh
node tools/cart-study.js
```

The [study](../tools/cart-study.js) writes a single aggregate JSON report to standard output. It runs six conditions on one example and 24 additional seeds, checking all 300 individual shift histories. Each comparison checks matched inputs, the configured queue change and the balance of gained and lost deadlines. The [independent ledger audit](CART-CHECK16.md) checks the recorded events. It cannot establish that the retrieval assumption matches a real site.

Each scenario has separate `example` and `holdout` summaries. `base` and `trial` count on-time deliveries. `minimumTrial` is the lowest trial count on one shift. `perfectShifts` counts shifts meeting every deadline. For a quick check on only the first additional seed, run the following.

```sh
node -e "console.log(require('./tools/cart-study.js').study([991001]).scenarios[0].holdout)"
```

## Before changing a queue

1. Confirm that due times are available before intake and that the required cartons can be reached in each waiting area.
2. Measure extra retrieval time during quiet periods and the busiest unload. Include finding the parcel, moving obstructing items and restoring the queue. Check how much waiting space actually exists.
3. Compare original and changed outcomes on later shifts held out from tuning. Inspect newly missed items individually and separate late completions from unfinished work. Keep operational records local.
4. If the real operation cannot reach an item anywhere in a queue, test a feasible alternative such as separate lanes for imminent cutoffs before changing the operating procedure.
