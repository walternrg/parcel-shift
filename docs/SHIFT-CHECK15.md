# Check a warehouse shift

Use [the independent checker](../kit/shift-check.js) to reconcile a saved run against its [manifest](SHIFT-INPUT15.md), station settings and visit history. It runs offline without the scheduler, motion solver or any dependencies. It reads each unit from arrival through dispatch or shift end.

The [shift CLI](../tools/shift.js) checks both runs before exporting. A full report includes all references and measurements. Keep real reports private. To try a second check on a synthetic example, run these commands at the repository root.

```sh
node tools/shift.js orders --export report > report.json
node - <<'NODE'
const { check } = require('./kit/shift-check.js')
const report = require('./report.json')
for (const name of ['base', 'trial']) {
  const result = check(report[name])
  console.log(name, result)
  if (!result.ok) process.exitCode = 1
}
NODE
```

Pass **one complete run** to `check`. The short summary omits the individual visits needed for reconciliation. In a browser, load `kit/shift-check.js` and call `ShiftCellCheck.check(run)`. A passing result is `{ ok: true, errors: [] }`. A failure returns `ok: false` with the first error, identifying a rule and, where applicable, the station or one-based manifest row. Errors omit reference values and raw input.

## What gets checked

| Question | Evidence |
|---|---|
| Did every arrival count? | Each unique reference has one result in file order. Unfinished units remain outside intake, waiting, in service or holding a seat after service. |
| Was the handoff possible? | A unit visits intake, transfer or exceptions, then dispatch. Each release coincides with the next entry. The checker counts the same service position as occupied until release, even after work finishes. |
| Was space available? | A sweep of arrivals, waits, assignments and releases checks every waiting limit and detects overlapping use of one position. It also detects a delayed handoff into an available destination or an idle active position with work waiting. |
| Was the service clock correct? | Work excludes the part of an active visit that overlaps a station stop. A unit can finish at the start of a stop, and finished units can leave during it. New work may begin at restart. |
| Was the item routed correctly? | Manual review and the powered line screen use the original measurements. Powered service budgets include the recorded [machine cycle](MACHINE14.md) and handling time. A failed cycle requires an exception. |
| Do the totals agree? | Recalculated measures include station counts and durations, the first times of peak outside and open inventory, exception reasons, completed and unfinished counts, on-time and late counts, and the nearest-rank 95th percentile of completed flow times. |

The checker evaluates simultaneous changes together. For example, if one unit leaves the only waiting space at 60,000 ms and another takes it at 60,000 ms, the peak is one. The shift includes arrivals, completions and handoffs at the exact cutoff. A unit dispatched exactly on its deadline counts as on time.

## Limits of a pass

A pass establishes internal consistency of the recorded run. The checker does not replay queue priorities, test whether a plan is optimal or verify that the manifest included every real arrival. It checks profile selection and duration against the saved cycle summaries without repeating the physics calculation. For more than 12 distinct eligible profiles, review the grouped estimate before using the timing results. Compare the assumed service times, stops and capacities with observations from your own operation.

Run `node --test test/shift-check15.test.js` for a hand-calculated shift, deliberate record changes, exact stop and cutoff boundaries, powered-line faults, and browser and JSON checks.
