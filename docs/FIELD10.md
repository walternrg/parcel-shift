# Check a forecast against an observed shift

Can a floor that predicts the right daily total still get individual parcels wrong? Select **Validate → Try two synthetic shifts**. This example tests the timing of the outbound sorter. It uses separate days for fitting and checking the model.

| Check on day two | Observed in the example | Original model | Fitted model |
|---|---:|---:|---:|
| Arrivals | 2,000 | 2,000 | 2,000 |
| Handoffs | 1,998 | 2,000 | 1,998 |
| Refusals | 2 | 0 | 2 |
| Parcels with a different final status | — | 2 | 4 |
| Handoffs recorded in both sets | — | 1,998 | 1,996 |
| Mean absolute timing error for those handoffs | — | 107.8 s | 26.8 s |
| Largest absolute gap in cumulative handoffs at 15-minute boundaries | — | 19 | 2 |

Day one selected **10.5 seconds per parcel** from a starting value of 8. On day two, timing error fell, but the model refused two different parcels. If the decision concerns handling individual exceptions, investigate that discrepancy before relying on the fit.

The [training](../examples/observed-training.csv) and [check](../examples/observed-demo.csv) files are synthetic. Both use the Parcel hub layout, a sorter mean of 10.5 seconds and ±18% spread, with generator seeds 80911 and 80912 respectively. The predictions keep the preset's seed 97001 and ±12% spread. These numbers demonstrate the method. They provide no evidence about any operating site.

## Prepare one file per shift

Use a shift with the same start conditions, equipment, station assignments and cutoff as the project. Start the model empty. Include every offered parcel, including intake refusals and work still inside at cutoff. Keep the same row order for simultaneous arrivals. Record elapsed seconds from the shift start with at most three decimal places.

~~~csv
arrival_s,kind,status,end_s
0,regular,handoff,53.12
8.74,flag,refuse,8.74
95,heavy,unfinished,
~~~

| Column | Accepted values |
|---|---|
| arrival_s | Nondecreasing elapsed seconds from zero through the project cutoff |
| kind | regular, flag, heavy |
| status | handoff, refuse, unfinished |
| end_s | Handoff time at or after arrival and no later than cutoff, the arrival time for an immediate refusal, or blank for unfinished work |

A handoff means reaching a modeled exit. Set the same boundary at the site and in the project. If the site waits outside before admitting a parcel, distinguish actual admission from an immediate refusal. An unrecorded outcome is unknown and cannot be treated as unfinished without checking the cutoff inventory. Reconcile the total number of offers with the source records. Verify clocks, daylight saving changes and any carried work separately.

Use 1–100,000 data rows. The interface accepts up to 8 MB. Export only these four columns. Remove customer names, addresses, tracking numbers, labels and photos before choosing the file. The standalone app processes rows on the device. Local projects can contain detailed arrival times. Keep exports private and review even aggregate reports before sharing them.

## Compare and inspect

1. Open the relevant floor and set the shift duration, station times, capacities and routing rules. Select **Validate** and choose the shift to check.
2. Keep the current settings to evaluate the existing model. Set the interval length and choose **Check shift**. The simulation uses the recorded arrivals and classes in place of its usual arrivals. It starts fresh without live stop commands.
3. Switch between interval and cumulative handoffs. Move the slider, or focus it and use the arrow keys. The first gap marks the first interval ending with different cumulative counts. The largest gap lists the earliest boundary with the greatest absolute difference. A gap identifies when to investigate, without establishing the cause.
4. Inspect refusals, unfinished work, class results and the number of parcel status mismatches. The chart counts handoffs by completion time. Intervals include their left boundary and exclude their right boundary, except that the last interval includes the cutoff.
5. **Export report** saves aggregate results, including class totals and a table of observed versus predicted statuses. **Load arrivals as draft** brings in only the observed times and classes. It uses the fitted settings if a fit was performed. **Edit fitted floor** keeps the original demand and applies the suggested service time. A draft stays separate from the live run until applied.

### How to read the errors

Rows are paired by arrival order. Each arrival receives its own simulated routing and timing draws. Even a plausible aggregate forecast can disagree on which individual parcels are refused. A positive signed error means a later simulated handoff.

- Mean flow and 95th percentile flow include every handoff on the respective side.
- Timing errors use only rows handed off on both sides. Report the paired count with the error. A lower mean can result from losing hard-to-complete parcels.
- Absolute error ignores direction. Signed error shows whether the forecast tends to run early or late. Percentiles use the nearest-rank rule. A dash in the app or `null` in JSON means no sample.
- `matched.confusion[observed][predicted]` counts every pair of final statuses. All nine cells together sum to the arrival count.
- The loss assigns one point to a different final status. A matching refusal or unfinished status has zero loss. A matched handoff with absolute error of *e* seconds costs *e* / (*e* + 300) points. Five minutes of error therefore costs half a point. The mean over all arrivals is a comparison score from zero to one. Use this score to compare models on the same shift. It has no probabilistic interpretation.

## Fit one station on a separate day

Select a process under **Fit time per parcel** based on independent evidence such as a timed sample or queue buildup. Add a separate training CSV. **Fit and check shift** tests a small grid of service times on that training day, then compares the untouched original and the chosen candidate against the shift to check.

The coarse grid multiplies the current setting by 0.5, 0.75, 0.875, 1, 1.125, 1.25, 1.5, 1.75 and 2. A second pass tries offsets of ±6.25% and ±12.5% of the original value around the best coarse value, within the original search bounds. New values use millisecond precision and the project's 0.1–3,600 second limits. Lower training loss wins. A tie favors the smaller change. The original value is always an option.

In the app, closing the dialog cancels further timing trials after the current run finishes. The tool rejects identical parsed days. Independence still requires judgment. Avoid overlapping logs and repeated tuning against the same check day. If you change the model after inspecting the check results, use a fresh day for the next evaluation. Verify independently measured service times, several demand levels and repeated days. A fitted time may compensate for missing outages, unmodeled travel or a wrong routing assumption. The comparison uses one project seed. The held-out score can worsen even when the training score improves.

## Reproduce in Node.js

~~~sh
node kit/cli.js field @parcel --observed examples/observed-demo.csv --interval 15
node kit/cli.js field @parcel --observed examples/observed-demo.csv --calibrate examples/observed-training.csv --station sort
node kit/cli.js outcomes @parcel | node kit/cli.js field @parcel --observed -
node --test test/field10.test.js
~~~

The third command tests a round trip with the same model. A perfect score in that check is expected.

~~~js
const {field, preset} = require('./main.js')
const config = preset('parcel')
const training = field.trainingDemo()
const observed = field.demo()
const report = field.validate(config, observed, {intervalMinutes: 15})
console.table(report.intervals)
console.table(report.matched.confusion)

const fit = field.calibrate(config, training, observed, 'sort')
console.log(fit.beforeSeconds, fit.afterSeconds, fit.improved)
console.log(fit.baseline.matched, fit.holdout.matched)
~~~

The [field module](../kit/field.js) is also available as `ShiftField` in the app. `parse(text, minutes)` and `stringify(rows, minutes)` convert between seconds in CSV and integer milliseconds in JavaScript. `project(config, text)` returns a fresh project containing only the observed arrivals and classes. `calibrate` returns a project preserving its original arrivals. Its `improved` flag requires strictly lower loss on the separate check day. Only the training scores select the suggested time. The `calibrationSteps` generator accepts the same arguments, yields progress between runs and returns the same final report.
