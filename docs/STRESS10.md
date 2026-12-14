# One timetable under several inbound delays

A dispatcher has to publish one departure time before knowing how late a feeder will be. The stress test compares fixed timetable choices under the same set of delays. Every cell runs the full network, including hub queues, loading cutoffs, priority, transport capacity and final sorting. The synthetic example has 1,900 originals per scenario.

## A better worst case can hurt a particular shift

In the courier network example, select **Early** from Madrid to Barcelona and test inbound delays on **West** from Miami. Each column below shows the number of parcels handed off by the final deadline. The complete study covers ten possible departure times in five-minute steps.

| West delay | Current Early | Early +15 min | Early +25 min | Net at +25 min |
|---:|---:|---:|---:|---:|
| 0 min | 1,807 | 1,807 | 1,616 | −191 |
| 30 min | 1,490 | 1,490 | 1,486 | −4 |
| 45 min | 1,691 | 1,691 | 1,568 | −123 |
| 60 min | 1,861 | 1,869 | 1,652 | −209 |
| 75 min | 1,563 | 1,876 | 1,660 | +97 |
| 90 min | 1,233 | 1,563 | 1,660 | +427 |
| 105 min | 902 | 1,233 | 1,453 | +551 |
| **Minimum on time** | **902** | **1,233** | **1,453** | |

**If the objective is the highest minimum count**, the best tested move is 25 minutes later. Its worst result rises from 902 to 1,453. With a 60-minute feeder delay, however, the same change costs 209 on-time handoffs. Pushing a departure back gives the hub more time to load while leaving less time for the receiving floor to finish.

**If preserving existing on-time parcels matters**, 15 minutes later is worth reviewing. This change gains 982 on-time outcomes across the seven scenarios, with zero individual losses. At a 75-minute feeder delay it gains 313. Each scenario repeats the same original demand. The sum counts outcomes across scenarios and cannot be interpreted as a forecast of distinct parcels saved.

## Reproduce the grid

```sh
node kit/cli.js network @demo --stress West,Early
```

```js
const {network, stress} = require('./main.js')
const data = network.demo()
console.log(stress.pairs(data))
const result = stress.run(data, 'West', 'Early', [0, 30, 45, 60, 75, 90, 105])
console.table(result.rows)
console.table(result.ranking)
console.log(stress.csv(result))
```

The browser exposes the same API as `ShiftStress`. For an interruptible sweep, use `stress.steps` with the same arguments. Call `.next()` to advance one network run. Each progress value contains `done`, `total`, `delay` and `change`. Once the iterator itself finishes, its return value is the complete report. Call `.return()` between runs to stop. No edit is made to the supplied timetable.

## Inputs and comparison

- Pick two active departures on adjacent links of a single service route. The connection must be scheduled later than its feeder and have room to move at least five minutes within the timetable limit.
- Supply 2–12 distinct whole-minute delays from 0 to 43,200. Rows are sorted ascending. Each delay **replaces** the feeder's existing delay. It changes the actual departure and arrival time while keeping the advertised loading cutoff fixed.
- Columns add 0 through 45 minutes to the advertised connecting departure, in five-minute steps. The loading cutoff moves with it. Any existing delay on the connection remains in place. The last possible advertised minute is 43,200, so near that limit the grid has fewer columns. A study runs at most 120 network simulations.
- A row's baseline uses that row's inbound delay and the unmodified connection. The count covers all services, including competing traffic. Gained and lost compare the on-time status of each original against that baseline. One gain and one loss can cancel out in the net. The CSV includes both counts.
- `matrix[i][j]` corresponds to `delays[i]` and `changes[j]`. The ranking maximizes the minimum on-time count. Ties favor fewer total individual losses, then more total on-time outcomes, then a shorter schedule change. The unmodified connection can win. `rows` contains the selected column. `worst` is its minimum on-time count and `minNet` is its poorest paired change. These can occur in different scenarios.

Delay rows have no assigned probabilities. The minimum applies only to the tested scenarios. Check measured feeder delays, actual departure flexibility, costs, hub staffing and customer commitments before changing a real schedule.
