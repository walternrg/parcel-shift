# Where would one more pair of hands help?

Open the [shift comparison](https://walternrg.github.io/parcel-shift/#shift) and choose **Parcel cross-dock**. Start at dispatch. One person needs 16 seconds per parcel. An 18-minute stop leaves 462 working minutes. Even with a carton ready at the opening bell and no gaps, one person could finish at most **1,732 of 2,000**. Moving one of the two receivers to dispatch removes that constraint in this synthetic shift.

## Read the comparison

1. Compare the current plan with **Receive and scan → Scan to route**. Both use four people and the same powered transfer. One person receives, one handles exceptions and two dispatch for the full trial shift. Dispatch pauses at minute 200 and resumes at minute 218.
2. Look at the 264 arrivals during that stop. Once all 36 waiting positions at dispatch fill, finished cartons can occupy the roller line and the exception bench. Intake can then back up as well.
3. Check missed deadlines and unfinished work separately. An on-time carton must complete dispatch at or before its own deadline. Every arrival counts, including units still outside intake at shift end.
4. Inspect both the gained and lost references before changing a plan. In this example, processing the earliest deadline first gains 203 promises but loses 112 others. With deadline protection enabled, that change is ineligible.

| Parcel plan, seed 5721 | On time | Finished late | Unfinished | Newly on time | Newly missed |
|---|---:|---:|---:|---:|---:|
| Current plan | 1,323 | 407 | 270 | 0 | 0 |
| Move a receiver to dispatch | 2,000 | 0 | 0 | 677 | 0 |
| Move a receiver to exceptions | 1,324 | 406 | 270 | 3 | 2 |
| Earliest deadline first | 1,414 | 316 | 270 | 203 | 112 |
| Remove the stop, for reference | 1,473 | 324 | 203 | 150 | 0 |

**The remaining constraint is staging space.** The selected move reduces peak unfinished inventory from 577 to 308 and the peak waiting outside intake from 332 to 59. The latter count represents demand awaiting admission. This model leaves its physical location and space requirements unresolved. The 95th percentile from arrival to dispatch drops from 133.8 to 34.2 minutes among completed units. The first figure excludes 270 unfinished units.

## Who loads the line?

The default reserves five seconds of handling per standard carton on the conveyor. That is appropriate for a self-loading assumption. Choose **Assign to staff** below the station table to budget the same time at staffed benches. The example now charges 2.5 seconds to intake and 2.5 seconds to dispatch for each standard carton, bypassing both charges for exceptions. Roller travel stays on the machine clock. The 1,720 eligible units demand a total of 143 minutes 20 seconds of work split between two teams. With this setting the current plan finishes 938 on time. The same reassignment reaches 2,000, with 69 units waiting outside at peak.

The setting is `benchHandling: true` in the plan file. When the allowance has an odd number of milliseconds, dispatch takes the final millisecond. This assumes staging and retrieval can overlap other units’ motor travel. A job needing simultaneous access to an operator and an immobilized line requires a different scheduling model. Recheck the queue and deadlines after changing assumptions.

## Test the same change on fresh demand

Fix the receiver-to-dispatch move before running the other seeds. For each seed, both plans use the same anonymous references, arrival times, physical profiles and deadlines. The experiment changes arrival times within six waves, which cartons get the earlier deadline, and the allocation of reviews and carton types. It holds the wave sizes, shift length, task times, stop and total staffing fixed.

| 12 fresh shifts, 2,000 arrivals each | Minimum per shift | Maximum per shift | Total |
|---|---:|---:|---:|
| Current plan on time | 1,265 | 1,319 | 15,584 |
| Reassigned team on time | 2,000 | 2,000 | 24,000 |
| Newly on time | 681 | 735 | 8,416 |
| Newly missed | 0 | 0 | 0 |

With **Assign to staff** active, rerunning those 12 shifts puts 11,085 of 24,000 on time in the current plan and 23,998 on time after reassignment. The trial misses one deadline each on seeds 825009 and 825012. It gains 12,913 and loses none relative to the current plan. The outside queue peaks between 52 and 70 units. To reproduce these numbers, add `benchHandling: true` beside `seed` in the plan below.

Run this from the repository root. The explicit `move03` argument selects station 0 to station 3 for every comparison. Omitting it lets the program choose again for each shift.

```sh
node - <<'JS'
const S = require('./kit/shift.js')
const {check} = require('./kit/shift-check.js')
const totals = {current: [], reassigned: [], gained: [], lost: []}
for (let seed = 825001; seed <= 825012; seed++) {
  const p = {...S.defaults('parcel'), seed}
  const run = S.compare(p, undefined, 'move03')
  for (const report of [run.base, run.trial]) {
    if (!check(report).ok) throw Error('Inconsistent shift ' + seed)
  }
  totals.current.push(run.base.summary.onTime)
  totals.reassigned.push(run.trial.summary.onTime)
  totals.gained.push(run.gained.length)
  totals.lost.push(run.lost.length)
}
for (const [key, series] of Object.entries(totals)) {
  console.log(key, Math.min(...series), Math.max(...series), series.reduce((a,b) => a+b, 0))
}
JS
```

All 12 trials share assumptions. Two changes to those assumptions break the perfect result. Run each separately with seed 5721 and the same reassignment.

| Change from default | Current on time | Trial on time | Trial late | Trial unfinished |
|---|---:|---:|---:|---:|
| Set all four waiting buffers to zero | 1,212 | 1,932 | 68 | 0 |
| Increase explicit review from 11% to 20%, keeping 3% special loads | 1,317 | 1,712 | 161 | 127 |

With no waiting spaces, peak demand outside intake rises to 348 even after reassignment. A zero buffer still permits direct handoff to an available position. When the next position is occupied, the previous one holds the finished unit and cannot start a new job.

## Compare other operations

The comparison tests each feasible full-shift move of **one** worker and one alternative queue rule separately. It keeps at least one person at each manual station and allows at most four. A powered line has one service position and zero assigned people. Removing a scheduled stop is a reference only. With protection enabled, every previously on-time reference must stay on time. Among eligible plans the program maximizes on-time units, then completions, keeping the first plan in a tie.

| Synthetic preset | Arrivals | Current on time | Selected change | Trial on time |
|---|---:|---:|---|---:|
| Order fulfillment | 860 | 830 | Earliest deadline first | 860 |
| Returns inspection | 510 | 439 | Keep current plan | 439 |
| Wholesale cases | 1,750 | 1,742 | Earliest deadline first | 1,750 |

The returns example shows why eligibility matters. Prioritizing deadlines gains 56 references but costs 13. Turning protection off selects that plan with 482 on time. Removing the stop would deliver 483 on time, but the comparison never assumes the interruption can be eliminated. Passing a specific case ID to `compare` permits inspection of an ineligible alternative. Check `choice.eligible` before using its results.

## Assumptions to measure on site

- Each arrival visits intake, exactly one of transfer or exceptions, and dispatch. These are alternative middle routes. In a manual workflow, budget the entire special handling task at the exception station. For the parcel example, 220 explicit reviews, 23 overweight units, 20 short bases and 17 wide cartons take this route. A manual route does not establish that a worker can lift a heavy load or that a handling aid is available.
- The powered line handles one isolated carton per cycle. The [machine model](MACHINE14.md) determines travel time. The default adds five seconds per cycle for loading and unloading. Across 1,720 cartons that is **143 minutes 20 seconds** of line time. The schedule reserves no worker for it. If a person performs those tasks, account for their availability and any competing duties before using the result. Beyond 12 distinct eligible profiles, the model screens original dimensions first, then estimates cycles in 5 kg bands rounded upward with a 600 × 380 × 320 mm reference carton. This approximation can change stopping behavior. A failed modeled cycle sends work to exceptions.
- Task times are fixed. A station stop pauses active work and prevents new starts. Staff remain assigned for the full shift. Walking, breaks, fatigue, staff qualifications, physical storage capacity outside intake and truck loading need separate checks. A dispatch completion is the endpoint of this study.
- Use an [anonymous arrival manifest](SHIFT-INPUT15.md) and observed work times for a local comparison. Keep several shifts apart for validation. Check peak queues, blocked time and the exact IDs around each cutoff against actual events. The independent check verifies accounting and timing consistency. Real-world effectiveness still needs field evidence.

Run `node tools/shift.js parcel` for a summary or `node --test test/shift-cases15.test.js` to reproduce the preset results, fresh-seed experiment and pressure tests.
