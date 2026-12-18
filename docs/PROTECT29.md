# Protect individual carton deadlines

[Open the protected search](https://walternrg.github.io/parcel-shift/?v=0.29.0#protect) · [Read the example report](../examples/protect.json) · [Review the line model and search space](SOLVE28.md)

A faster line can leave a carton late even when it improves the shift total. The protected search adds one requirement to the paired line study. **Every carton that would have met its deadline on the starting line must still meet it in the same case.** One new miss disqualifies a candidate, even if thousands of other cartons benefit.

## A break that moved across a delivery

On synthetic day D15177, arrivals shifted 15 minutes later. The slow roller case includes staggered receiver and loader stops. The front carton of P0644 was ready at 04:36:41 and due at 04:58:41. All times below are elapsed from opening.

| Line | Break began | Carton left receiver | Outcome |
| --- | ---: | ---: | --- |
| Starting line | 04:47:42.330 | 04:45:44.464 | On time |
| Upgraded line with its usual break rule | 04:36:25.769 | 05:11:59.172 | Late by 13 min 18.172 s |
| Same upgrade with the reference break rule | 04:47:42.330 | 04:37:14.403 | On time |

The upgraded line reached an idle gap 15.231 seconds before P0644 arrived. Its 35-minute break pushed that pair behind the deadline. In this case the usual rule recovered 56 deadlines and lost 10. With the reference rule the upgrade recovered 53 and lost none. Four cartons still missed deadlines under both the starting and protected plans.

## Read the decision

1. Check the modeled equipment and input shifts. Enter the available floor space, actual quotes, time constraints and recovery assumptions. One intake or receiver position holds two cartons. Intake limits and reserve count individual cartons.
2. Inspect `status`. A `passed` choice met the requirements on both the screening and separate test cases. `unchanged` retains the starting line. A `rejected` choice failed the separate test and remains available to diagnose. `over-budget`, `no-fit` and failed equipment checks provide no approved change.
3. Read `screen` and `test` separately. The solver ranks designs by cost and then late cartons, peak queue and blocking time. Screening chooses the plan. The second test holds it fixed. Use new test days if a failure prompts redesign.
4. Check the deadline counts alongside spare space, final on-time percentage, completion by cutoff and break compliance. A passing line can still have late cartons. Requiring zero new misses protects the starting line's successes. An earlier exit for an already late carton only counts as a recovery if it clears the deadline.

The [solver](../kit/solve.js) pairs each fixed front and rear carton by manifest order and pair ID. A hit means leaving the **receiver** at or before the earlier of the carton promise and shift cutoff. Moving a release leaves the promise fixed. The search records the starting hits separately for each side and checks for lost hits during screening. For the selected plan it recounts complete ledgers, including a holdout challenge with different outage times.

| Report field | Meaning within a stage |
| --- | --- |
| `gained` and `lost` | Carton outcomes changing from missed to kept and from kept to missed |
| `harmedCases` and `after.promise` | Cases with at least one new miss |
| `regressions` | Cases where losses exceed gains |
| `maxLost` and `witness` | Largest number lost in one case and an example of that case when positive |
| `control` | Same selected equipment using the original break rule, also compared against the starting line. Available when the selected plan uses the reference rule. |

A case combines a shift, arrival offset, roller timing, stop calendar and restart delays. Cases reuse shifts and sometimes repeat the same starting run. Counts describe simulated comparisons. They cannot estimate a site's failure probability.

## How the reference signal works

An upgrade can clear a backlog early and start its break just before a new batch. The optional controller runs a model of the original line alongside the upgraded one, using the same observed arrivals and fault starts, the original restart durations and the original break policy. When the original controller starts its break, the reference signals permission to consider a break. The upgraded line continues to use its own queue, equipment state and admission rules. It can keep working while waiting for the signal.

During replay the effective trigger is the earlier of the original line's actual break start and the latest permitted start. Permission alone cannot interrupt an active pair or shorten the break. A blocked transfer can still cause a late break and veto the plan. A site would need to reconstruct the reference state and deliver the signal reliably. The model assumes the clocks agree and the signal incurs no delay.

The [controller tests](../test/permit29.test.js) remove future arrivals and fault starts at successive instants in small shifts, then check that the permission state and earlier events stay the same. They also demonstrate a limit. A faster loader can encounter an interruption that the original avoids. In one fixture both lines pass their aggregate goals while the upgraded pair exits at 127 ms against two 124 ms deadlines. The protected search rejects that outcome.

Set `policy.protectDeadlines` to `true` and include `policy.referenceCost` in whole USD. The example assumes a zero incremental controller price and an illustrative $11,700 equipment change under a $12,000 cap. Include the real integration cost in the quote. A value of `-1` disables this controller while preserving the individual deadline requirement. Setting `retime` to `false` excludes all break changes. In the selected plan, `gate` identifies the reference rule and `protect` identifies the loader restart upgrade.

## Test the recommendation beyond its stated range

**Trace failure** replays a whole incident. **Cartons** follows an individual front or rear carton across the original line, the equipment upgrade alone and the proposed rule. The marker on that chart is the earlier of the deadline and shift cutoff. The CSV buttons export the changes against the original for the chosen incident. The full incident download includes the timing ledgers. **Set limits** lets you supply prices, disable options and import two separate anonymous [shift files](SOLVE28.md).

The [extended test](../examples/protect-stress.json) compares the same equipment with both break policies across 594,000 cases on 3,000 additional synthetic days. The original line failed one or more requirements on 1,104 days. The upgraded equipment alone introduced 542,352 new misses while recovering 5,624,962 deadlines. With coordinated breaks, 5,081,375 were recovered and none newly missed. The protected plan passed all cases with a worst on-time figure of 96.10%. Across those cases 1,268,736 late carton outcomes remained.

The optional `probe` section examines a screening incident with an active restart improvement. It prefers the most severe case on the chosen design and otherwise uses the most severe applicable baseline case. Starting at the maximum allowed delay, the model lengthens both restarts together and each separately. Each path stops at the first violation, the original stop duration or 60 additional seconds. It uses one-second steps with a partial final step if necessary. These are discrete probes of one incident. A pass at one duration does not establish a safe interval.

| D862 probe | Receiver restart | Loader restart | First observed breach |
| --- | ---: | ---: | --- |
| Lengthen both | 49 s | 49 s | Two of four spare places remain |
| Lengthen receiver alone | 54 s | 40 s | Two of four spare places remain |
| Lengthen loader alone | 40 s | 55 s | Two of four spare places remain |

When a probe finds a failure, `probe.resize` repeats all screening calendars with the smallest failing extra delay added to the allowance. This keeps the equipment, controller and break duration fixed. On the example, the extra nine seconds increase the allowed slip from 20 to 29 seconds. On this wider grid 180 of 5,994 cases fail. The maximum queue is 186, so the original 186 places need four more to keep the required reserve. At $300 per pair that would cost $12,300 total and use ten new floor positions, $300 and two positions above the given limits. This is a sizing check on the selected equipment. Other designs could differ. Any non-space failure also rules out a space-only fix.

The probe never changes the selected plan or the test results. To investigate the wider requirement, enter the new restart slip under **Set limits** and compare feasible alternatives with new test days.

## Reproduce and audit a study

Use Node.js 22.2 or newer from the repository root. Choose unused filenames and keep site data private. These commands write a complete synthetic example with separate inputs, run it, recompute the full saved report and export the affected cartons.

```sh
node tools/solve.js --protected-example > settings.json
node tools/solve.js --screen > screen.csv
node tools/solve.js --protected-holdout > holdout.csv
node tools/solve.js --run settings.json screen.csv holdout.csv > report.json
node tools/solve.js --verify-report settings.json screen.csv holdout.csv report.json
node tools/solve.js --changes settings.json screen.csv holdout.csv report.json > changes.csv
```

For a site study, replace both CSVs and edit the settings before running the last three commands. The [input guide](SOLVE28.md) covers the full schema and limits. Use anonymous IDs, distinct days and distinct schedules. CSV inputs use seconds from opening. The settings use milliseconds for shift and outage times. Keep the original five settings sections. The report records SHA-256 fingerprints of canonical shift rows.

`--changes` recomputes and verifies the report again. It requires a selected plan and exports **one incident per stage**. Selection prefers the chosen plan's greatest loss, then the control's greatest loss, then the chosen plan's worst case. Rows include any carton whose outcome changes in either comparison against the starting line. If neither comparison changes a promise in the selected incidents, the export contains only the header.

Import day and pair IDs as text. Check `study_status` before interpreting the results. `before_ms`, `control_ms` and `after_ms` are final exit times. Control columns are blank when the reference rule was unused. The `kind` and `control_kind` columns distinguish kept, missed, gained and lost promises. Positive `delta_ms` means the proposed exit was later. `late_by_ms` measures how far it exceeded `limit_ms`. The [independent audit](../kit/promise-audit.js) checks the timings, IDs and deadline totals. Its event trace locates where a timing difference began to propagate through the paired line.

The bundled example screens D001–D008 and D862, then tests D15177–D15224. The separate extended check keeps that choice fixed on D15225–D18224. To reproduce the published studies, run the following commands.

```sh
node tools/solve.js --verify-protected
node tools/protect-stress.js --verify
```

These studies use synthetic shifts from a single generator and a finite set of equipment options and disturbances. Before spending money, verify the floor layout, interruptions, cycle times, break policy and reference signal against the actual operation. A matching rerun establishes reproducibility. Future arrivals and untested breakdowns can produce different outcomes.
