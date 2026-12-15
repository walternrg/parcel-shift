# Can the model reproduce a recorded shift?

[Open the synthetic replay](https://walternrg.github.io/parcel-shift/?v=0.19.0#backtest) or open `docs/index.html` offline. Use **Cart → Before you buy → Check recorded shifts** for a local comparison. Files are read in the browser. The Node command below can also check for changes to the model, settings and input data.

This test covers one finite processing cell from arrival through unloading at the bay. It uses a fixed floor plan, one cart and a common shift length. Each shift starts empty. The study treats each shift independently. It does not simulate connections between sites. Use separate studies for different operating plans. If your operation carries unfinished work across shifts, uses multiple carts on shared routes or cannot capture outside arrivals, identify those gaps before interpreting results.

## A case where the daily total hides a mistake

The example uses three **synthetic** shifts of 2,000 parcels each. For each shift the model predicts all 2,000 will arrive at the bay on time. Another simulation with one change produces the comparison records. Both runs use the same parcels, arrival times and deadlines for that shift.

| Change in the comparison run | On time | Late | Open at cutoff | Outside peak, model | Outside peak, comparison |
|---|---:|---:|---:|---:|---:|
| Intake rises from 11 to 11.25 seconds per parcel | 2,000 | 0 | 0 | 134 | 162 |
| Loading and unloading each rise from 2.5 to 3.5 seconds per trip | 1,984 | 0 | 16 | 136 | 150 |
| Dispatch stops for 40 minutes instead of 18 | 1,875 | 88 | 37 | 139 | 247 |

In the first shift, the outside queue first exceeds the 150-item limit at 03:40:20.601 elapsed. It spends **9 minutes 53.974 seconds** above that limit in total. The two runs agree on every deadline. A review based only on daily totals would miss the space problem. The time and size of the gap tell a supervisor when to check the admission process and how many items to account for. In a real study, the comparison alone cannot identify the cause.

## Design a field check

1. Identify one process, the shift boundary and a measurable decision. For a proposed reduction in waiting space, record the usable item limit and the conditions under which the floor can hold that many units. Item counts alone say nothing about aisle clearance or usable area.
2. Use earlier shifts to estimate staffing, task times, stops, breaks, queue order, staging capacity, payload and travel. Verify clocks against the same origin. Document exactly when the arrival, admission and unloading events occur. If a scan happens several minutes after admission, measure that lag separately.
3. Reserve later shifts covering normal work, busy waves, stoppages and exceptions. Include every incoming item, including work still outside at cutoff. Reconcile arrivals against an independent count. Missing items in both files are invisible to this check.
4. Choose limits before seeing the outcomes. In **Shift** configure the floor, then open **Cart** and select the current transfer. In **Before you buy**, set the outside limit under **Edit quote & costs**. In **Check recorded shifts → Use local data**, review the plan and save the settings. Only the current operation is tested. The quote, proposed route and alternative queue rules do not enter the forecast.
5. Put the arrival manifest and settings aside with a receipt. Keep observed times separate until scoring. Review failed shifts and examples with the people who ran the operation. If you change assumptions after seeing the results, use a fresh set of shifts to retest.
6. Test the proposed equipment or route separately with a measured pilot under comparable demand. Compare the observed change in deadlines, peak queue, labor and downtime with the predicted change. A good baseline alone cannot establish the benefit of a different machine.

## Prepare two CSV files

Use anonymous codes only. Each pair of shift and reference must occur exactly once in each file. Use 1–40 letters, digits, underscores or hyphens starting with a letter or digit. Codes are case sensitive. A reference can recur in a different shift. Use plain ASCII CSV, with the exact headers below. The two templates in the browser use the current open shift and mark both observation fields unknown.

**arrivals.csv**

```csv
shift,ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
D1,A01,0,600,8,620,400,320,0
D1,A02,1.5,700,4.1,620,400,290,1
D1,A03,2,900,8,620,400,320,0
```

Within each shift, keep arrival order including ties. Use seconds from shift start with up to three decimal places. Arrival is the instant the item joins the outside queue. The deadline must fall between arrival and shift end. Use positive kg to the gram and whole millimetres. Set review to 1 for a known review flag or 0 otherwise. Keep information learned after processing out of the forecast. See [shift input rules](SHIFT-INPUT15.md).

**observations.csv**

```csv
shift,ref,intake_s,bay_s
D1,A03,OPEN,OPEN
D1,A01,0,403.7
D1,A02,1.5,UNKNOWN
```

Observation order is arbitrary. Intake is admission to the internal queue or immediate service. Bay is the end of unloading. A time must fall between arrival and cutoff, with unloading at or after admission. `OPEN` means the event is known to be unfinished at cutoff. `UNKNOWN` or a blank field means the observer lacks evidence. In this small formatting example one outcome is missing, so it cannot pass. A missing row, unknown reference or duplicate stops the import.

The batch limit is 100 shifts, 100,000 rows per shift and 250,000 rows overall. Keep each file below 48 MB and each shift's arrival fields below 16 million characters. Large jobs can be memory intensive. Prefer Node for large studies. The browser can cancel between shifts.

## Repeat the check from source

Use Node.js 22.2 or later from the project root. Keep operational files outside the public repository. In the command examples, `../private` is a local directory containing your inputs.

```sh
node tools/backtest.js --demo
node tools/backtest.js --freeze ../private/baseline.json ../private/arrivals.csv > ../private/receipt.json
node tools/backtest.js --check ../private/receipt.json ../private/baseline.json ../private/arrivals.csv ../private/observations.csv > ../private/report.json
```

Freeze checks the settings and manifest. The receipt records the package version and SHA-256 digests of the loaded model modules, settings and manifest. Even a line ending change to an input will fail verification. Keep a separate original copy. The check verifies these inputs before opening the observations and includes the observation digest in its output. The receipt has no signature or trusted timestamp. Anyone with the inputs can regenerate it. The browser offers exploratory scoring without receipt verification.

| Exit from `--check` | Meaning |
|---:|---|
| 0 | All tested shifts meet the supplied limits |
| 1 | Invalid inputs or receipt mismatch, no report |
| 2 | Sufficient coverage, at least one failed check |
| 3 | Incomplete evidence, check both gaps and failures |

`--demo` exits successfully when it reproduces the deliberately mismatched example. `node tools/backtest-scale.js` runs a separate synthetic correctness test with 100 × 2,500 arrivals and zero tolerance. It reverses the observation order within each shift, then changes a single on-time unload to open in shift 100 and requires the scorer to locate that one error. This checks the batch pipeline. It cannot establish predictive accuracy, sustained service throughput or concurrent user capacity.

## Read the results

- **Outcomes** use on time (unloaded by the deadline), late (unloaded after the deadline through cutoff) or open. The matrix has predicted rows and observed columns. A promised on-time item left open is one wrong outcome that also counts as a false completion. Do not add those two counts. Unknown bay outcomes are excluded from both scored denominators.
- **Timing** uses only unloads seen in both records. Reported errors are in milliseconds. The 95th percentile uses nearest rank on absolute differences. Signed error is prediction minus observation. Negative bias means early predictions.
- **Outside queue** counts arrivals less admissions after all events at the same millisecond. The 96 chart intervals show peaks. Scoring uses the union of actual event times, including the cutoff snapshot. A missed overflow occurs whenever only the observation exceeds the limit. A false alarm is the reverse. Equal daily peaks can still disagree in time. An overflow at the exact cutoff can have zero duration. Any unknown admission prevents comparison of that shift's queue.
- **Limits** start at three shifts, 0.5% wrong outcomes per shift (50 basis points), 120 seconds at the 95th percentile, and a largest simultaneous queue error of 10 items. These are editable examples. A single missed overflow or false alarm fails independently. One failing shift cannot be averaged away. Missing timestamps, too few shifts or a shift with no paired unloads prevent a pass. No statistical confidence level is implied.
- **Model scope** includes exact dimensional eligibility checks. With more than 12 eligible physical profiles, the conveyor cycle calculation groups mass upward in 5 kg increments and uses representative dimensions. The report flags those shifts. The simulator does not infer worker fatigue, shared traffic, physical clearances or actual machine reliability from these two files.

Reports include settings, aggregate errors, exception and standard counts, and queue profiles in order of first shift appearance. Individual examples are visible during inspection. Backtest report exports omit item and shift codes. Templates contain references. Restrict access to the inputs, settings, hashes and results. The purchase comparison labels all costs as scenarios. A local check attaches only to the active comparison. Recalculating a plan clears it. The synthetic exercise never supplies evidence for a purchase.
