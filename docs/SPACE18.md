# Can both plans fit every shift?

[Open the 24-shift space check](https://walternrg.github.io/parcel-shift/?v=0.18.0#space). Two plans deliver every one of 48,000 synthetic parcels on time. **One still needs more space than the warehouse has.** This check holds both plans fixed throughout the test, including the difficult shifts.

## Read the busiest shift

Select shift **5**. It has the largest outside queue in the example. Both plans use the 5 m route, one receiver, a powered transfer, one exception worker, two dispatch workers and a dedicated cart operator. They serve the earliest known deadline first upstream. Each pickup adds three seconds at intake. Cart staging stays in arrival order.

The queue outside intake first exceeds 150 waiting items at **06:21:35.113** elapsed. It peaks at **155** at **06:29:46.255**. Several separate intervals above capacity total **6 min 2.830 s**. At the same time, 160 other waiting places inside intake are already in use. With the faster transfers the outside queue on this particular shift peaks at 136.

The example charges $2,000 for the shorter route. The equipment would cut assisted loading and unloading from 2.5 to 1.25 seconds each per trip. It adds $25,000 installed and $15 per shift. Both plans assume the same staff, an 18-minute dispatch interruption, a 30-minute operator break and no added queue setup or operating fees. [Check the single-shift comparison](PURCHASE-STUDY17.md) for the other options.

1. Keep the 150-space limit. The unequipped plan fits 23 shifts. The equipped one fits all 24. There is no cost verdict for the full set.
2. Select **Test with 155 spaces**. Both plans now fit. Both still meet all 48,000 deadlines. The equipment costs $28,750 more over 250 shifts. This assumes those five extra places are available at no additional cost.
3. Select **Change test**, keep both plans, restore 150 spaces and try **3.25** seconds per deadline pick. Both keep every promise but the peak waiting requirement rises to 181 without equipment and 164 with it.
4. Keep 150 places and select the two plans using the shorter route in arrival order. Faster handling improves service for this pair. Inspect both the items newly on time and those newly missed.

Measure spare waiting space during the busiest unload, the time needed to reach each item and the cost of making space available. A place is an item count. The model does not pack physical cartons into a room, verify access to buried labels or simulate what happens to a truck when receiving must stop. It retains all arrivals and measures how much waiting space would have been required to reproduce the simulated result.

## Compare your own days

1. In **Cart**, configure the route and operator. Use **Before you buy** to enter the quote, service times and costs. Test deadline order only if staff know the deadlines and can reach waiting items.
2. Select **Check peak space across shifts**. The starting pair uses the two cost leaders on the open shift when available. When a side has no fitting plan, that side defaults to the original route and policy. **Change test** lets you choose the exact pair, limit and pickup allowance. These changes apply only in this window.
3. Select **Choose CSVs** and use one [anonymous shift file](SHIFT-INPUT15.md) per day, up to 24 files. Each file measures time from the start of the same length shift. Use different days from those used to select the plans. Keep quiet shifts and difficult shifts. Each file is weighted equally.
4. Inspect the highlighted shift and click any other shift number to compare. Each bar is the largest outside queue during one of 96 equal intervals. The line marks the limit. Overflow duration uses the event times, so three orange bars do not imply three full intervals of overflow.
5. **Save results** exports settings, counts, times and charts as JSON. Shipment references, raw rows and file names stay out of this report. Settings and aggregates may still be sensitive. The simulation runs in the browser.

The study never changes the layout or queue rule in response to a day's arrivals. Moving a plan above the limit pauses the projection for the **entire** set. With **Require all deadlines** enabled, even one late or unfinished item on either side also blocks the projection. When both qualify, each plan pays its setup costs once, plus the configured number of shifts times the mean recurring cost. Each late or unfinished item incurs only its own charge. Arithmetic uses integer cents and rounds each projected total once. The test does not price extra floor area. A plan can fit and still miss deadlines.

## Reproduce the results

From the repository root, run `node tools/queue-quote-study.js`. The script tests eight plans on the example (seed 5721) and on 24 other shifts (seeds 993001 through 993024) for each of three pickup allowances. These are separate seeds from [the earlier purchase study](PURCHASE-STUDY17.md). All scenarios use the same synthetic wave generator. These runs measure sensitivity to the assumptions. They cannot establish the probability of overflow at a particular facility.

| Extra pickup time | On time without / with purchase | Peak outside without / with | Shifts fitting without / with |
|---|---:|---:|---:|
| 3 s | 48,000 / 48,000 | 155 / 138 | 23 / 24 |
| 3.25 s | 48,000 / 48,000 | 181 / 164 | 0 / 2 |
| 4 s | 46,177 / 46,846 | 258 / 242 | 0 / 0 |

The table holds the two deadline-order plans from the three-second example fixed. The CLI also shows the pair selected separately on the example for each timing assumption. Its per-day cost ranges exclude infeasible comparisons and count them as `unavailable`. The browser instead evaluates the entire mix as one decision. The script checks 600 shift ledgers and replays six to reconstruct peak intervals.

The shared Node and browser module can process one local file at a time.

```js
const fs = require('node:fs');
const {spaceStudy, shiftInput} = require('./main.js');
const test = spaceStudy.create({
  offer: {kind: 'handling', target: 1.25, distance: 5},
  queue: {extra: 3},
  cost: {space: 150}
}, 'dueRoute', 'dueBoth');
for (const file of ['local/day1.csv', 'local/day2.csv']) {
  test.add(shiftInput.parse(fs.readFileSync(file, 'utf8'), 480));
}
console.log(JSON.stringify(test.report()));
```

For the built-in example, replace the file loop with `for (const seed of spaceStudy.seeds(5721)) test.sample(seed);`. In the report, `base` is the plan without the purchase and `trial` is the one with it. `worst` is a zero-based shift index. `projectionCents` is null when either plan overflows or misses a required deadline. A positive `advantage` means the purchase costs less.
