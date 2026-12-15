# Find a workable plan

[Open the search](https://walternrg.github.io/parcel-shift/?v=0.21.0#search) or open the offline page with `#search`. The initial example loads a saved synthetic study. **How the search works → Recompute the example** runs it again locally. For your own operation, use **Cart → Before you buy → Find a workable plan**. Set a nonzero cart break before the comparison. Close the search to edit the quote or route.

## The example and its failure

A warehouse has 170 waiting places before intake. Each shift must finish at least 95% of 2,000 parcels by their individual deadlines. The illustrative setup budget is $50,000. A shorter route costs $2,000 and equipment costs $25,000. A waiting place holds one parcel regardless of dimensions. This is a count limit, with no claim about physical floor area.

The original 04:00 break request leaves all eight options outside at least one limit. Times below are **elapsed since shift start**. The search combines four purchase and route choices, two upstream work orders and eight request rules. Every plan retains the same staff, single cart and 30-minute break. The six screening shifts leave three candidates.

| Route | Equipment | Break request | Lowest on time | Peak waiting | Setup | Worst projection over 250 shifts |
|---|---|---|---:|---:|---:|---:|
| 5 m | Existing | On stop | 96.95% | 146 | $2,000 | $29,750 |
| 5 m | New | On stop | 97.50% | 143 | $27,000 | $51,583.33 |
| 5 m | New | 03:20 | 95.25% | 143 | $27,000 | $73,833.33 |

All three use arrival order. The first candidate is frozen before checking 24 different synthetic shifts. The other two receive no separate check. The main test considers a dispatch stop starting at minute 190, 200 or 210 for 18 or 35 minutes, plus no stop. Each case runs with the quoted and slower equipment assumptions. A plan using existing equipment has the same physical result at both quoted speeds.

On those 24 shifts, the lowest on-time result is 1,932 of 2,000 and the largest queue is 148. They occur on different shifts. On the lowest-service shift, substituting the original 04:00 request while keeping the selected route, equipment, arrivals and work order gives 1,783 on time. Matching the same parcels finds 149 newly on time and zero newly late or unfinished when the break moves. This deliberately selected shift cannot estimate an average improvement.

### Test the edges of the rule

The on-stop rule requests the break at the **observed start** of a stop between 03:00 and 04:00 inclusive. If that signal never occurs inside the window, it requests the break at 04:00. An earlier stop still in progress at 03:00 does not send a new start signal. An active cart trip finishes before the full break starts. The window controls requests. Review actual starts separately if the site also restricts those.

The same 24 shifts are replayed at the request boundaries with a 35-minute stop. These are additional conditions on the same arrivals.

| Stop begins | Request | Lowest on time | Peak waiting | Failed shifts |
|---|---|---:|---:|---:|
| 02:59 | 04:00 | 88.15% | 181 | 24 of 24 |
| 03:00 | 03:00 | 96.30% | 176 | 1 of 24 |
| 04:00 | 04:00 | 96.60% | 50 | 0 of 24 |
| 04:01 | 04:00 | 96.45% | 50 | 0 of 24 |

The overall status is **sensitive**. Check whether the site actually reports a start, an ongoing stop, or neither. If the schedule is fixed, allow fixed requests only. A different rule needs new validation data. These generated shifts establish a failure in the model. They do not establish real throughput, a vendor's speed or actual savings.

## Use recorded arrivals

1. Check the current model against [recorded shift events](BACKTEST19.md). Inspect missing measurements, service times, staging and queue discrepancies. Demand replay alone cannot validate the operation.
2. Configure the layout, staff, buffers, original pause, costs, quote and any extra seconds needed to retrieve the earliest deadline. The search varies a defined set of choices and holds all remaining inputs fixed.
3. Choose a service percentage, setup budget, waiting limit, break window and grid spacing in whole minutes. Include the stop rule only when the operator can receive that signal promptly and the schedule allows it. The model assumes zero signal delay and zero cost for moving a break.
4. Use **Search this shift** for exploration. **Test synthetic shifts** uses reproducible seeds with the configured example generator. **Search local shifts** accepts a screening CSV and an optional second CSV of untouched shifts. Use different anonymous shift codes. Include every arrival and preserve the order of simultaneous events.
5. Inspect failed cells and the separate check. Save the settings and report separately. Changing a selection based on its second sample makes that sample exploratory. Keep another period for a fresh check.

The CSV header and two illustrative rows are

```csv
shift,ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
D1,A01,0,600,8,620,400,320,0
D1,A02,4,620,7.1,630,370,310,1
```

Use elapsed seconds and anonymous references. See the [shift input guide](SHIFT-INPUT15.md) for dimensions and timing. Each CSV is limited to 24 shifts, 100,000 rows per shift and 250,000 rows overall. The file limit is 48 MB plus a possible UTF-8 byte order mark. Identical ordered demand is rejected even if shift and parcel codes differ. That catches exact copies. It cannot rule out partial overlap, reordered ties or nonrepresentative shifts. The browser processes inputs locally. Reports omit shift codes, parcel identifiers and raw manifests. They still contain operating parameters, costs and aggregate results. Keep these private.

## Reproduce from source

Use the project's supported Node.js version. The command writes one complete result to standard output or exits with an error.

```sh
node tools/plan-search.js --example > settings.json
node tools/plan-search.js --run settings.json selection.csv separate.csv > result.json
node tools/plan-search.js --verify
node --test test/plan-search21.test.js
```

`--demo` recomputes the example. `--verify` compares a full rerun to [the saved study](../examples/plan-search.json). The browser and Node.js share the search engine. The exported `planSearch.run(settings, days, second)` consumes groups of `{rows}` or `{seed}` objects. Omit the third argument for screening only. `planSearch.study` yields progress between distinct complete ledgers. Do not mix generated and local shifts. Synthetic examples reuse the same seed ranges on each rerun.

| Status | Interpretation |
|---|---|
| `no-fit` | Every candidate violated at least one screening constraint. No check was run. |
| `unchecked` | One plan was selected without a separate sample. |
| `failed` | The frozen plan violated a main check on the second sample. |
| `sensitive` | The main checks passed but the stop rule failed an additional boundary test. |
| `passed` | All main checks and applicable boundary tests passed on these inputs. |

## Scoring and audit

- All money inputs use whole cents. `minBps` is basis points, so 9500 means 95%. The service test compares exact integer counts. An existing requirement to meet every deadline takes precedence.
- Include the first and last allowed request times, the grid between them and the original request if it falls inside the window. Up to 13 grid points are allowed, plus the original time and an optional signal rule. The stop is shifted earlier and later by `drift` minutes, with no change to offered parcels.
- Exclude candidates above budget before simulation. Every other candidate must meet service, space and full-break completion limits in every shift and case. An active trip delaying the break past cutoff is a failure. A screening failure records the first counterexample and stops further work on that candidate. Never extrapolate its partial cost.
- For each surviving plan and case, add setup once to the average recurring shift cost multiplied by the pricing horizon. Include per-shift charges, late deliveries and unfinished items. Round the projection once to cents. Minimize the largest case total. Ties favor lower setup, better worst service, lower peak, fixed timing, existing equipment, the original request and then enumeration order. This uses no scenario probabilities. The quote stress test answers a different question by comparing cost gaps.
- The second sample evaluates the frozen choice across all main cases even after failure. For an on-stop choice with a separate sample and a positive stress duration, also test both window endpoints, one minute before and one minute after, wherever the longer stop fits in the shift. Use the slower equipment setting. Failures never promote another candidate. Inspect `edges` for these results. `timing` isolates the original versus selected request on the lowest-service main case when those times differ.
- The example runs 247 distinct screening ledgers, 168 main check ledgers, 96 boundary ledgers and two paired diagnostic ledgers. Each passes floor and cart reconciliation. Identical physical simulations within a shift can serve multiple candidate cases. Cached roller summaries are keyed by the complete physical input. The time series shows the maximum waiting in each of 96 equal intervals.
- Report shift numbers start at one. Candidate and scenario indexes start at zero. `best` indexes `selection.designs`. The second sample stores only the selected plan in `repeat.designs[0]`. Local shifts follow first appearance in each file. A successful command exit means the computation completed. Always inspect `status`.
