# Find and test fixes for a paired line

[Open Find fixes](https://walternrg.github.io/parcel-shift/?v=0.28.0#solve) · [Example report](../examples/solve.json) · [Extended check](../examples/solve-stress.json)

A receiver stop can keep a pair on the rollers, delay the next load and fill intake minutes later. **Find fixes** follows that chain, tests which interruptions matter and searches for the least expensive change that meets every screening requirement. It then tests the chosen plan on separate shifts. All example shifts, faults, costs and recovery times are illustrative.

## Read the decision first

Open **Find fixes** from the receiver view. Check the assumptions and run the study. In a saved report, start with `status`. A study can complete successfully and still rule out spending.

| Status | What to do |
| --- | --- |
| `physics-blocked` or `geometry-blocked` | Review the roller or transfer checks. No plan was evaluated. |
| `unchanged` | The starting plan met both sets of requirements. Keep it even if other changes are free. |
| `passed` | Review the selected change, lost promises and assumptions before a site trial. |
| `rejected` | The frozen choice failed at least one holdout case. Inspect `test.after.worst`. The chosen settings remain available for investigation. |
| `over-budget` | A design passed screening above budget. The shortlist shows the cost. No change was selected for confirmation. |
| `no-fit` | No allowed design passed screening. Review the failure examples, constraints and available actions. |

For a ready model, `screen.before` and `test.before` describe the starting line. Each `after` compares a selected plan with that same workload. With no choice, both `after` values are null. A holdout failure cannot promote a runner-up. If you use those results to change the plan or the settings, set aside fresh days to confirm the new decision.

## Check the assumptions

The [roller calculation](PHYSICS24.md) supplies nominal and longest tested times by carton order. The [station study](CELL25.md) chooses the starting flexible break trigger using screening days. The [compact transfer](UNLOAD26.md) must qualify at both the initial grip and the specified lower grip for carton B. The simulator uses the resulting transfer times, including the handshake. A ready model permits the search to start. It can still fail the shift requirements.

| Input | Meaning in the example |
| --- | --- |
| `plan` | Eight hours, a 35-minute break, 95% on time, intake space for 170 cartons and a 15-minute arrival shift in either direction |
| `receiver` | Two pair positions including service, at most 13 after expansion, 14 seconds of work per pair, a four-minute stop and a quoted 20-second restart |
| `wearAfter` and `muB` | After 350 pairs the transfer switches to the common slower profile calculated with grip B at 0.060 |
| `policy` | $12,000 budget, four spare carton places, eight new pair positions and up to four conversions from intake |
| `loaderMs`, `loaderTarget` and `padMs` | A two-minute loader interruption, 20-second quoted restart and up to 20 extra seconds on each quoted restart |

**One pair contains two cartons.** A receiver position holds one pair from reservation through transfer, waiting and final processing. Intake capacity and reserve count individual cartons. For example, converting three intake positions to receiver positions removes six carton places. Adding one new intake position returns two places. The resulting limit is 166. With four places reserved, a peak of 164 fails even though the cartons physically fit.

## Trace an incident

Pairs stay together and move in readiness order. An occupied receiver position becomes available at its pair's exit. When all positions are committed, the pair at rest waits on the rollers and the next load cannot begin. A stopped processor can still accept transfers into free positions. A loader outage affects only loading. A pair waiting to start stays at intake. Interrupted work resumes with the remaining duration.

The [event engine](../kit/spill.js) accepts `stops` for the receiver and `stationStops` for the loader. Each entry has `at` and `ms` in whole milliseconds. Starts run from opening through cutoff and durations must be positive and at most 24 hours. An explicit `stops` array replaces the single `jamAt` and `jamMs` inputs, including when empty. Each machine merges touching and overlapping stops. A completion at the instant of a stop counts. Work may resume at the end of the interval.

The station takes its break when idle from the trigger onward, including when a stopped loader prevents admission. A pair ready at that instant can start if the loader is available and its expected cycle including reset fits by the latest break start. Otherwise the controller can hold admission for the break. It cannot anticipate a future outage. A surprise delay can push the break past its limit and fail the run. The [independent checker](../kit/spill-check.js) reconstructs timing, queue demand, occupancy and active work from the event ledger.

For `diagnosis`, the search chooses one starting-line case by comparing unfinished cartons, a missed break, the shortfall against the service goal, missing intake places including reserve, overflow duration, peak and late cartons, in that order. Where available, `block` identifies the first pair held on the rollers and the earlier pair whose exit frees its position.

The solver removes receiver stops, loader stops and reduced grip separately and in every applicable combination. `minimal` lists the sets of removals that clear every breach on that case and have no passing subset. An empty list means these removals could not clear it. An empty set inside the list means the case already passed. Effects can overlap. Removing a fault entirely is a diagnostic experiment. A priced restart can still leave a delay.

## What the search tests

Each shift runs with early, original and late releases. A release shifted before opening moves to time zero. Promises stay fixed. The surge starts at the earliest release with the most pairs arriving in the following ten minutes, including that release and excluding the interval end. The window ends by cutoff.

- Both roller timing sets face clear operation, the scheduled receiver stop, a loader stop at the surge, repeated receiver stops and simultaneous or staggered equipment failures. The second receiver start follows the first by the original stop duration plus one minute. Faster repairs leave later fault starts fixed.
- Screening also shifts the staggered pattern around the surge in five-second steps out to four minutes either way at the slow timing. Confirmation adds offset and late patterns and substitutes slow sweeps at −137, +37 and +113 seconds. The solver drops fault starts before opening or at or after cutoff. Identical start lists within a given day and arrival offset collapse before testing restart delays.
- A faster restart is tested at the quote and with `padMs` added, capped at the original stop duration. The main patterns test applicable delays separately and together. Confirmation also tests half of the combined allowance. Sweeps use the quote and the combined allowance. When available, `quoteOnly` shows how a choice based on quoted times alone performs across the full screening set.

Every run must leave the required intake reserve, meet the on-time percentage at **receiver exit**, finish all cartons by cutoff and start the full break within its window. Each carton has its own promise. A tie at the deadline or cutoff counts. `late` counts completed cartons that missed their promise. `unfinished` counts those still in the system at cutoff, including any whose delayed release comes later. The simulation retains excess demand and drains the line to expose the consequences of an infeasible plan.

### Which changes can win

The [search](../kit/solve.js) uses whole US dollars of incremental cost. Set a quote to `-1` to exclude it or `0` for a free action. Only the listed combinations are eligible.

- Keep the trigger or, if `retime` is enabled, try the window endpoints and one plan step on each side of the current trigger within the window.
- Try a strictly faster receiver or loader restart for `receiverCost` or `loaderCost`. For `gripCost`, hold the initial grip all shift when wear could slow transfer.
- Add receiver positions for `slotCost` each or intake positions for `intakeCost` each. Together they consume at most `floorPairs`. Convert existing intake positions for `moveCost` each, up to `movePairs`. Total receiver positions cannot exceed `receiver.expanded`.

If the baseline fails, passing designs rank by lowest cost, then fewest total late cartons, lowest peak intake and least total time blocked on the rollers. Remaining ties favor fewer new floor positions, fewer conversions, fewer receiver positions, an earlier trigger and then leaving receiver recovery, loader recovery and grip unchanged, in that order. The shortlist retains one screening leader per category. Budget determines whether the best passing change can be selected.

| Category | Changes included |
| --- | --- |
| `operations` | Existing plan, retiming or more intake space |
| `grip` | Maintain grip with no receiver expansion or faster restart |
| `buffer` | Expand the receiver without faster restarts |
| `recovery` | Speed up one or both restarts without expanding the receiver |
| `combined` | Expand the receiver and speed up at least one restart |

Any category can include retiming and new intake space. The last three can also include grip maintenance.

Layouts with identical operating times can share a simulation because intake capacity only checks feasibility. A failure even at the largest remaining intake limit rules out that group. A design costing more than a passing leader in its category cannot beat it. `ledger.plans` equals `excluded + pruned + passed`. The `overBudget` count overlaps these groups.

## Replay the same pair

To see the individual timestamps behind the example diagnosis, run this from the repository root in Node.js after verifying the example. For a site report, supply the original unshifted screening days with `require('./kit/cell-input.js').parse(csvText)`. Keep the scenario metadata from the matching report.

```js
const solver = require('./kit/solve.js')
const report = require('./examples/solve.json')
const { model, policy, diagnosis, choice } = report
const day = solver.screen().find(d => d.id === diagnosis.info.id)
const run = solver.replay(model, policy, day, diagnosis.info, choice)
const id = diagnosis.block?.pair ?? day.pairs[0].id
const index = day.pairs.findIndex(pair => pair.id === id)
console.table([run.before.rows[index], run.after.rows[index]])
```

The first row is the baseline. With no choice, the second row repeats it. Compare `stationary` with `reserve` for the hold on the rollers and `done` with `exit` for the time between transfer completion and final departure.

## Interpret repeated comparisons

Each design faces the same releases, fault starts and promises as its baseline. A baseline without a faster restart can run identically several times when the proposed recovery allowance changes. Totals include these repetitions. `failedDays` counts each affected day once. A run can violate several requirements. Scenario counts and totals describe this test schedule and provide no estimate of fault probability or annual savings.

`gained` and `lost` match individual promises across each comparison. Check that `before.onTime + gained − lost` equals `after.onTime`. Look at `maxLost` for the largest loss in one run and `regressions` for runs that lost more promises than they gained. A plan can meet every target while making some cartons late.

## Reproduce a study

Use Node.js 22.2 or newer from the project root. Write to fresh filenames. The first three commands produce editable inputs. Replace the example assumptions with measured settings and actual quotes before evaluating a site.

```sh
node tools/solve.js --example > settings.json
node tools/solve.js --screen > screen.csv
node tools/solve.js --holdout > holdout.csv
node tools/solve.js --run settings.json screen.csv holdout.csv > report.json
node tools/solve.js --verify-report settings.json screen.csv holdout.csv report.json
```

Keep all five settings sections, `physics`, `plan`, `unloader`, `receiver` and `policy`. Shift, receiver and loader times in settings use integer milliseconds. Each CSV uses this header and **seconds from opening** with up to three decimal places.

```csv
day,pair,ready_s,due_front_s,due_rear_s,order
D01,P001,12.125,900,920,AB
```

Use anonymous IDs. Keep each day together, sorted by readiness, with unique pair IDs within each day. File order resolves ties. Pair order is `AA`, `AB`, `BA` or `BB`, front first. Original readiness must fall within the shift and both deadlines must fall between readiness and 24 hours. Each file accepts 1–100 days, 1–5,000 pairs per day and up to 100,000 pairs total. Use distinct day IDs and schedules across both files. Renaming a copied schedule fails validation.

The CLI rebuilds the model and records SHA-256 hashes of the canonical CSV rows under `manifests`. Equivalent time formatting can share a hash. `--verify-report` repeats the calculation and compares the full report. Keep the software version, settings, CSVs and report together and private. A matching rerun establishes reproducibility.

```sh
node tools/solve.js --verify
node tools/solve-stress.js --verify
```

The [reference study](../examples/solve.json) screens D001–D008 and D862 and holds out D12129–D12176. The [extended check](../examples/solve-stress.json) keeps the choice fixed for 3,000 more synthetic shifts, D12177–D15176, in blocks of 100. All use the same generator.

**Before committing funds**, compare actual shift logs, restart distributions, measured transfer cycles, usable space, break rules and downstream service against the assumptions. Check whether the equipment can keep accepting transfers during a stop and resume without rework. The search covers a finite set of times, actions and fault patterns. It offers no site performance guarantee.
