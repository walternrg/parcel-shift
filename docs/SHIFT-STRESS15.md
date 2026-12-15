# Does the same decision hold up on a harder shift?

The synthetic parcel shift moves one person from receiving to dispatch. With the original inputs that change puts 2,000 of 2,000 parcels on time. When an extra 172 parcels need review, the same staffing change delivers **1,766 on time**. Another 164 finish late and 70 remain unfinished at cutoff.

| Test on the same 2,000 parcels | Current plan on time | Selected plan on time | Gained | Lost |
|---|---:|---:|---:|---:|
| Original comparison | 1,323 | 2,000 | 677 | 0 |
| Manual times +20% | 836 | 1,996 | 1,160 | 0 |
| Stop extended from 18 to 36 minutes | 1,151 | 1,996 | 845 | 0 |
| Half the waiting space | 1,326 | 2,000 | 674 | 0 |
| Review every 10th transfer | 1,334 | 1,766 | 432 | 0 |

Read each row across. **Gained** counts parcels late or unfinished under that row’s current plan and on time under its selected plan. **Lost** counts the opposite. The counts use original parcel identities. A net gain can hide new losses. For example, with slower handling in the order fulfillment example, earliest deadline first gains 128 orders and loses 9, even though it loses none in the original comparison.

## What if people handle the line?

Select **Assign to staff** under the station table, then run **Stress test** again. The parcel example now charges intake and dispatch 2.5 seconds each per standard carton. The change in who performs the task alters both plans. Watch how reducing the available waiting spaces moves the queue out of the work area even when the deadline count looks perfect.

| Condition | Current on time | Trial on time | Trial peak outside intake |
|---|---:|---:|---:|
| Initial staffed comparison | 938 | 2,000 | 69 |
| Manual times +20% | 612 | 1,995 | 99 |
| Stop doubled | 847 | 1,992 | 83 |
| Half the waiting spaces | 939 | 2,000 | 191 |
| Every tenth standard item diverted | 958 | 1,766 | 204 |

## What changes in each test

The comparison keeps the chosen staffing or priority rule, including a manually selected option. Each test starts from the original pair of plans. It keeps the same arrival order, promises, dimensions, weights, shift length and number of workers. The four changes run separately.

| Test ID | Assumption |
|---|---|
| `manual` | Add 20% to staffed service times. Round to the nearest millisecond and cap at 3,600 seconds. A powered transfer retains its motor settings. Its handling allowance increases only when assigned to staffed benches. |
| `outage` | Keep the station and start time. Double the duration up to shift end. A plan with zero downtime stays at zero, including a manually chosen no-stop reference. |
| `buffers` | Divide each waiting capacity by two and round down. Working positions stay in place. An odd capacity of one becomes zero. |
| `review` | Count parcels assigned to the regular transfer path in the original current plan, in manifest order. Send numbers 10, 20, 30 and so on to review in both plans. Existing exceptions stay on their original path. Fewer than ten eligible parcels produce no change. |

The powered line screens the original measurements on every run. More than 12 distinct eligible carton profiles trigger grouped timing estimates. Removing review parcels can bring a run back below that threshold and change how the remaining cycles are estimated. This deterministic exercise gives no probability of success. Validate the change on separate operating days with measured service times, stopping distances and equipment outages.

## Reproduce the comparison

From the project root, run `node --test test/shift-stress15.test.js`. To work with the aggregate results in Node.js, use the same comparison object that drives the shift view.

```js
const S = require('./kit/shift.js')
const {stress} = require('./kit/shift-stress.js')
const result = S.compare(S.defaults('parcel'))
for (const row of stress(result)) {
  console.log(row.label, row.base.onTime, row.trial.onTime, row.gained, row.lost)
}
```

The browser entry point is `ShiftCellStress.stress(result)`. Each call to the iterator advances one scenario and returns aggregate summaries with the test ID, label and counts. The generator checks the two original reports and then both visit histories for each scenario. A failed check stops the iteration before it emits the affected result. The checker verifies timing, routing and accounting against the recorded cycle times. Physical calibration still requires a real line.
