# Would the equipment still pay off?

[Open the quote stress test](https://walternrg.github.io/parcel-shift/?v=0.20.0#risk). Start with one equipment quote, compare fixed alternatives on the same arrivals and check the chosen plan on separate shifts. Use this to decide what to measure before committing to a route change, a queue policy or a piece of equipment.

## A worked example

The synthetic study moves a cart drop-off from 12 m to 5 m at a one-time cost of $2,000. The equipment costs $25,000 installed plus $15 per shift. It would reduce loading and unloading from 2.5 seconds to 1.25 seconds **each per trip**. The slower case tests 2.25 seconds at each end. A dispatch stoppage begins at minute 200 of an eight-hour shift. The longer stop lasts 35 minutes instead of 18. Floor staffing and the cart operator's 30-minute break stay fixed.

Eight alternatives combine the two routes, buying or skipping equipment, and processing in arrival or deadline order. Selecting by deadline adds three seconds at intake. Queue setup and operating charges start at zero. The example charges $2 per late delivery and $5 per unfinished item. All prices and times are assumptions.

Six shifts supply 12,000 arrivals. With 170 outside waiting spaces and no minimum service rate, only the two short-route plans in arrival order meet the limits under all four conditions. Each cost below covers 250 shifts of **one** condition. The four rows represent alternative operating conditions.

| Case | Route only, on time | With equipment, on time | Route only, cost | With equipment, cost |
|---|---:|---:|---:|---:|
| As quoted | 11,271 | 11,703 | $62,750 | $55,500 |
| Slower equipment | 11,271 | 11,368 | $62,750 | $83,416.67 |
| Longer stop | 10,739 | 11,149 | $107,083.33 | $101,666.67 |
| Both changes | 10,739 | 10,830 | $107,083.33 | $128,250 |

**The upgrade helps service in all four cases.** Under both disruptions it saves 91 deadlines in the six-shift sample. At the entered penalty that saves about $7,583 over 250 shifts, short of the $28,750 additional cost. The difference is $21,166.67. The assumption to investigate is the real time to load and unload a full cart during a busy wave. Measure total stops and late-item costs separately.

### Reproduce three decision changes

1. **Change the installed price to $3,833.33.** This is the highest price at which one fixed equipment plan can match or beat the cheapest eligible plan without equipment in every case. Another cent makes equipment more expensive under both changes. A negative ceiling means even a free installation would fall short in at least one case.
2. **Reset and enter 95 in On time per shift.** No plan reaches 95% every shift in all four cases within 170 spaces. A cheap plan can miss a service commitment. The lowest-cost route-only choice at the original settings falls to 1,781 out of 2,000 on its worst shift.
3. **Keep 95% and select 228 spaces.** On the first six shifts, shortening the route and using deadline order without equipment looks sufficient. Keep this choice fixed and replay 24 other shifts. The plan breaches the space limit on shifts 5, 8, 14 and 15. The peak is **235 on shift 14**. Changing the limit on screen cannot create the extra floor space. Measure the capacity actually available.

## How one plan is selected

- A plan is a fixed route, equipment choice and queue policy. Every case uses the same items, deadlines, physical properties and arrival order for a given shift. The stop affects every plan. Slower equipment affects only plans that buy it. Physically identical runs share a checked ledger.
- Eliminate a plan if even one shift in one case exceeds the outside limit or falls below the requested on-time rate. Comparison uses integer counts before display rounding. Requiring every deadline in the quote locks the rate at 100%. The default 0% permits service losses. A single bad shift cannot be averaged away.
- For each plan and case, charge setup once plus the chosen number of shifts times mean recurring cost. Each sample shift has equal weight. Late and unfinished are mutually exclusive. Items set aside are a subset of unfinished and incur no second charge. Use integer cents and round each projected total once, half up.
- Within each case, compare the cheapest remaining plan on each side of the purchase. The chart shows what buying saves or adds. Different cases may have different leaders. The chart disappears if either side has no eligible plan.
- For a single decision, subtract the lowest eligible cost in each case from each eligible plan's cost. Choose the plan with the **smallest maximum difference** across the four cases. This is minimax regret. No occurrence probabilities are assumed. A tie favors skipping the purchase, then lower setup and the original option order. At the example price, choosing the route alone risks an extra $7,250. Buying risks an extra $21,166.67.
- To calculate the equipment price ceiling, take each eligible purchase plan's lowest break-even price across cases. Return the largest of those limits. This prevents switching equipment configurations after learning which case occurred.
- The second sample checks the first choice. A failed choice remains visible. The tool never substitutes a different winner for that check. Changing inputs after seeing this second sample makes the new result exploratory. Use untouched shifts for a final check.

## Use local data

1. [Check the existing operation against recorded admissions and unloading times](BACKTEST19.md). Define the decision and thresholds before looking at later shifts. This stress test simulates outcomes from arrivals. Only the separate baseline check consumes observed outcomes.
2. In **Shift** and **Cart**, configure the current floor, transfer, available staff and break. Open **Before you buy → Edit quote & costs**. Enter the route, task, target, installed cost, operating costs, service penalties and outside waiting capacity. Include deadline order only if workers can identify and reach the chosen items.
3. Open **Stress test the quote → Set up test**. Set the slower task time and longer stop as total replacement values. Use **Run on open shift** for one shift or load an arrival manifest. **Example** returns to the independent synthetic study. **Reset** restores the current study's price and limits.
4. Use one [arrival manifest](BACKTEST19.md#prepare-two-csv-files) per sample. Each CSV can contain 1–24 shifts and at most 250,000 items overall, 100,000 per shift. Keep the same shift length and sort arrivals within each shift. Use anonymous codes. The two files must use distinct shift codes. The software cannot detect a copied shift given a different code.
5. Inspect the minimum service rate, peak and first failed shift for each plan. The second sample lists all failing shift numbers for the selected plan. Shift numbers follow first appearance in each manifest. Exports omit raw data, file names and reference codes. Operating settings, volumes and costs may still be sensitive. Keep them private.

```csv
shift,ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
D1,A01,0,600,8,620,400,320,0
D1,A02,1.5,700,4.1,620,400,290,1
D2,A01,0,800,5,620,380,210,0
```

## Run from source

Use Node 22.2 or later in the repository root. Use a private directory for inputs and reports.

```sh
node tools/quote-risk.js --demo
node tools/quote-risk.js --example > ../private/quote.json
node tools/quote-risk.js --check --min-bps 9500 ../private/quote.json ../private/selection.csv ../private/second.csv > ../private/report.json
node tools/verify-quote.js
```

The second CSV is optional. The CLI accepts `--min-bps` in basis points from 0 to 10,000. All completed studies exit 0, including an infeasible result. Invalid inputs exit 1 without a partial report. Check `status` and, if present, `repeat.plan.eligible`. A `reversal` has at least one strict win on each side. `stable` means the winning side does not reverse across cases. Check `best` for the fixed choice. `tie` means every case ties. `one-side` or `no-fit` leaves the price comparison blank.

The demo CLI recomputes the initial six shifts. The offline browser uses [saved synthetic counts](../examples/quote-cases.json) for an immediate comparison. **Assumptions and scoring → Recompute both samples** reruns every ledger. The verification command independently rebuilds the same counts using the current engine and compares them with the saved values. Selection uses seeds 996001–996006, the second sample 998001–998024. The 960 plan, case and shift combinations require 720 distinct simulations.

## Boundaries

The example models one processing cell and one cart, with each shift starting empty. The model counts outside waiting items and flags overflows after simulation. It does not calculate the space a particular carton occupies, block unloading trucks or simulate congestion across multiple vehicles. A single stop at a fixed station cannot represent all sources of downtime. The study excludes the cost of additional floor space, financing, taxes and resale. These synthetic shifts demonstrate decision sensitivity. Verify the predicted changes with an independent on-site pilot before relying on them.
