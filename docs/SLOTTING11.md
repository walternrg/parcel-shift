# Which items should move closer to packing?

Run `node kit/cli.js slotting @demo` from the repository root. The example searches one synthetic shift, then checks the chosen design against the current floor on a different shift. Both designs receive exactly the same second-day orders, stock, receipts, staff and breaks.

**The example saves 4,516 metres of walking and gets five more orders out on time. The slowest orders warrant a closer look.** The 95th percentile takes 23.122 seconds longer, and one order finishes 155.672 seconds later. The report marks this result as a tradeoff.

| Second shift, seed 1703 | Current design | Proposal |
|---|---:|---:|
| People on shift | 5 | 5 |
| Orders on time | 263 of 270 | 268 of 270 |
| Units shipped | 757 | 757 |
| Cart trips | 270 | 126 |
| Total walking in metres | 7,118 | 2,602 |
| Peak orders waiting for packing | 15 | 17 |
| P95 release to handoff in seconds | 694.336 | 717.458 |

The training shift uses seed 1702. Of 19 tested designs, the first-ranked one raises the cart limit from one to five orders, still capped at 20 units. It exchanges S20 with S06, S05 with S07, and S04 with S11. No previously on-time order loses that status in the second shift. Order O125 sees the largest delay among completed orders.

## Reproduce and inspect

```sh
node kit/cli.js slotting @demo --training > training.json
node kit/cli.js slotting @demo --holdout > holdout.json
node kit/cli.js slotting training.json --evaluate holdout.json
node kit/cli.js slotting training.json --evaluate holdout.json --csv > comparison.csv
node kit/cli.js slotting training.json --evaluate holdout.json --project > proposed.json
node kit/cli.js fulfillment holdout.json --trace O125
node kit/cli.js fulfillment proposed.json --trace O125
```

To use local data, start from the same fulfillment project and [import two separate sets of order lines](WAVES11.md). Both projects need the same dimensions, depot, obstacles, SKU locations, bin capacities, shift duration, staff, breaks, operating speeds, batch size, cart and packing limits. Starting stock and receipts can differ by day. If these differ, use the values known before the start of each shift.

The checker rejects duplicate demand even if IDs, row order or deadlines change. It compares release times and baskets. It cannot detect every overlap or verify when a real shift occurred. Reserve a later, independent shift before selecting settings. Reusing that day for tuning can overstate expected performance.

## Does the change hold up over 30 shifts?

In this synthetic study, walking drops by **62.6%** overall. Seven shifts still lose on-time orders. P95 flow time increases on 17 shifts. A team with tight dispatch windows should inspect those shifts before testing a physical move.

| 30 evaluation shifts | Current design | Proposal |
|---|---:|---:|
| Completed orders | 8,100 | 8,100 |
| On-time orders | 7,919 | 7,961 |
| Units shipped | 22,760 | 22,760 |
| Total walking in metres | 211,722 | 79,282 |
| Missed deadlines | 181 | 139 |
| Estimated charges at the example rates | 2,172 | 1,713 |

The search runs once on seed 1702. The locked design competes on seeds 1703–1732, including the single evaluation shift above. It improves the on-time count on 14 shifts, ties on nine and loses on seven. A net gain of 42 includes 59 newly on-time orders and 17 that lose on-time status. The largest drop occurs on evaluation shift six, seed 1708, which falls from 270 to 268 on time.

```js
const { fulfillment, slotting } = require('./main.js')
const training = fulfillment.demo(1702)
const shifts = Array.from({ length: 30 }, (_, i) => fulfillment.demo(1703 + i))
const options = { missCost: 12, swapCost: 15 }
const study = slotting.series(training, shifts, options)
console.log(study.delta, study.wins, study.ties, study.losses, study.worstDay)
const slow = study.shifts.filter(day => day.delta.p95Ms > 0)
console.log(slow.length, study.gained, study.lost)
const worst = slotting.run(training, shifts[study.worstDay.day - 1], options)
console.log(worst.lost)
```

`series` accepts 1–32 distinct evaluation projects, charging the swaps once on the first shift. Each simulation starts from that day's stated inventory. Ending stock and unfinished orders do not carry over. Every shift resets the clock. A win means more orders finish on time, and the earliest minimum change determines `worstDay`. The report totals additive quantities and keeps percentiles and flags per shift. Any flagged shift triggers a series tradeoff. Training takes at most `limit + 1` simulations, plus two per evaluation shift. The example uses 79 runs. Different synthetic seeds test variation within this generator. Validate against independent observations from your own floor.

## Control the search

| JS property | CLI flag | Default | Allowed |
|---|---|---:|---|
| `limit` | `--limit` | 18 | 1–64 alternatives |
| `maxBatch` | `--max-batch` | 8 | 1–16 orders per cart |
| `maxSwaps` | `--max-swaps` | 3 | 0–16 SKU pairs |
| `swapCost` | `--swap-cost` | 0 | 0–1,000,000 per pair |
| `missCost` | `--miss-cost` | 0 | 0–1,000,000 per missed deadline |
| `hourly` | `--hourly` | 0 | 0–1,000,000 per picker hour |

The current design always competes, even above `maxBatch`. Use zero swaps to test only batching. A search runs at most `limit + 3` simulations including the current design and both evaluation runs. All length and cart limits still apply.

1. Count the training orders containing each SKU. For two equal-capacity racks, multiply the difference in order counts by the difference in shortest walkable distances from the depot to the nearest accessible face. Give priority to positive scores where the more frequent item is farther away.
2. Take high-scoring independent pairs first. Test groups of these swaps, batching changes and combinations within the budget. Only coordinates change hands. Each SKU keeps its stock, and subsequent receipts follow that SKU.
3. Run the full fulfillment simulation on each training candidate. Rank by more on-time orders, fewer unfinished orders, more units shipped, shorter walking distance, fewer swaps and shorter P95, in that order. The earlier candidate wins a remaining tie, starting with the current design.
4. Lock the winner. Compare it with the original floor on the evaluation shift, checking IDs, basket contents, release times and deadlines. A poor evaluation stays in the report.

This limited search can miss better combinations. Rack capacity uses units. Before a physical move, check dimensions, weight, temperature, handling constraints, team access, replenishment paths, congestion and the time needed to move stock. Exchanges occur before the modeled shift. The walking model permits simultaneous aisle use.

## Read the results

- **Decision.** `keep` means the incumbent won training. `tradeoff` highlights losses in service, throughput, inventory acceptance, walking, completed-order P95 or estimated cost, or no clear improvement. `review` means a change passed those screens on this example. Check more independent shifts before any pilot.
- **Differences.** All changes are proposal minus current design. `gained` and `lost` track orders completing on time in only one design. The comparison CSV identifies the affected orders with +1 or −1. End times are blank for unfinished orders. `worst` identifies the greatest positive completion delay among orders handed off in both runs, or null when none finish later.
- **Time.** `p95Ms` covers completed orders only. `maxLateMs` is the greatest lateness among those orders, zero if all are on time. Both are null when none finish. `overdue` counts unfinished orders with deadlines at or before shift close. `misses` adds late handoffs to that count. An unfinished order due tomorrow remains unfinished without a missed-deadline charge today.
- **Cost.** Supply all rates in one currency. `estimatedCost` counts misses times the input miss rate plus a one-time charge per swap. With `--miss-cost 12 --swap-cost 15`, the example changes from 84 to 69 on the first evaluation shift. `walkValue` separately values elapsed walking time at the hourly rate. Both designs keep their staff, so payroll savings remain unproven. Costs affect reporting only.
- **Privacy.** The default CLI summary reports counts, coordinates and the worst delay. The JS report, CSV and project exports can contain order identifiers or stock information. Use anonymous inputs and review exports before sharing.

## Integrate in JavaScript

```js
const { slotting } = require('./main.js')
const { training, holdout } = slotting.days()
const study = slotting.run(training, holdout, { maxBatch: 4, maxSwaps: 1 })
console.log(study.decision, study.flags, study.delta, study.lost)
console.log(slotting.csv(study))
```

The browser API is `ShiftSlotting`. Use `demo(options)` for the example, or iterate `steps(training, holdout, options)` or `demoSteps(options)` with `.next()`. Each completed simulation yields `{done,total,label,phase}`. The iterator's final value contains the report, including `ranking` for training and `reference`, `proposal`, `rows` and `project` for the second shift. Call `.return()` between simulations to cancel. A single large run can still take time.

See the [implementation](../kit/slotting.js) and [tests](../test/slotting11.test.js), including a demand reversal that makes the selected swap miss an order.
