# Compare simulated handoffs with a measured shift

Use this check to see which deadlines the model gets wrong and how far its packing times drift. It compares complete orders by exact anonymous ID, regardless of CSV row order. It never adjusts the model or fills in missing observations.

## Try a synthetic comparison first

```sh
node kit/cli.js fulfillment @demo --actuals-template > simulated.csv
node kit/cli.js fulfillment @demo --actuals simulated.csv
node kit/cli.js fulfillment @demo --set batch=4 --actuals simulated.csv
node kit/cli.js fulfillment @demo --set batch=4 --actuals simulated.csv --csv > pairs.csv
```

The first command exports **simulated** times. Comparing that file with the same model checks the format and produces zero error by construction. The third command changes the model to four orders per cart while keeping the original simulated timestamps in the reference column. All 270 orders finish in both runs. The new model predicts four additional on-time orders, 155 earlier handoffs and 90 later ones. Its median absolute error is 70.5 seconds. This exercise illustrates the comparison logic. A site accuracy measurement requires independent observations.

## Prepare an observed day

1. Save a fulfillment project with the actual day's [orders and opening stock](WAVES11.md), receipts, layout, staff, breaks and rules. Keep a separate day for evaluation after choosing model parameters.
2. Export final packing handoffs from the site system. Match the simulator's definition of ready for dispatch. Store timestamps as whole elapsed milliseconds from the same shift start. Confirm that the site record covers the entire shift, including open orders at closing.
3. Replace every template row using that independent record. Keep original capitalization and leading zeros in anonymous IDs. Exclude personal details and live tracking numbers.

```csv
id,packed_ms
A001,95200
A002,
A003,120000
```

Here A001 finished at 95.2 seconds. A002 was verified unfinished at closing. A003 finished at two minutes. A missing scan alone cannot establish that a parcel was unfinished. If the outcome is unknown, recover the missing evidence before running this check. Omitting an expected order rejects the file.

Supply exactly one row per order, including a comma for a blank timestamp. An observed time can equal release or closing. Values before release, after closing, duplicated IDs, unknown IDs, malformed rows and missing rows fail the comparison. Times after the packing deadline but within the shift count as late. Input accepts plain ASCII, simple quoted cells, common line endings and an optional initial UTF-8 byte order mark. The limit is 10,000 orders and 1,000,000 characters.

```sh
node kit/cli.js fulfillment day.json --actuals observed.csv
node kit/cli.js fulfillment day.json --actuals observed.csv --csv > review.csv
```

The default summary contains counts and timing statistics. Keep the paired export private because it identifies individual orders. Filter `on_time_disagree` for 1 to investigate incorrect deadline predictions. Filter `completion_disagree` for 1 to find a completion on only one side. These sets can overlap.

## Read the denominators

| Quantity | Interpretation |
|---|---|
| `bothPacked`, `modelOnly`, `observedOnly`, `bothUnfinished` | Four mutually exclusive groups covering every order |
| `modelOnTime`, `observedOnTime` | Confirmed completions by deadline on each side across all orders |
| `scored`, `unscored` | A pair is unscored if either outcome is still open with a deadline after closing |
| `truePositive`, `trueNegative` | Scored orders where both sides agree on an on-time completion or a missed deadline |
| `falsePositive` | The model predicted on time, the site missed |
| `falseNegative` | The model predicted a miss, the site finished on time |
| `disagreements` | False positives plus false negatives |
| `completionDisagreements` | Model-only plus observed-only completions, including unscored pairs |

An order open at closing with a deadline at or before closing counts as a missed deadline. Empty classification cells in the exported CSV mean the deadline outcome was still unknown. The confusion counts sum to `scored`.

Timing statistics use **only orders packed on both sides**. Signed error is modeled minus observed completion time. A negative `biasMs` means the model tends to predict earlier handoffs. `early`, `late` and `exact` compare timing with the observed record, independent of deadlines. `maeMs` averages absolute errors. `p50Ms` and `p95Ms` are nearest-rank percentiles of absolute errors. All four statistics are null when there are no shared completions. Always review coverage alongside error. A small error among a few completed orders can hide many missing completions.

## JavaScript API

```js
const F = require('./kit/fulfillment.js');
const A = require('./kit/actuals.js');
const run = F.run(F.demo());
const text = A.template(run);
const report = A.compare(run, text);
console.log(report.summary);
const paired = A.csv(report);
```

The browser exposes `ShiftActuals`. `read(run, text)` validates the same observations and returns a Map of IDs to elapsed milliseconds or null. `compare` returns `summary` and `rows` in simulation order.
