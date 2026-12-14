# Check one carrier route against a real shift

Start with a single decision. For example, could changing the sort cutoff reduce missed connections on the last departure between two hubs? Choose one service, one outbound link and its final handoff. Keep the existing dispatch process in charge throughout the evaluation.

## A five-minute rehearsal

The four invented observations in [this CSV](../examples/pilot-observations.csv) deliberately disagree with the [example scenario](../examples/pilot.json). From the repository root, run these commands.

```sh
node kit/cli.js network examples/pilot.json --csv
node tools/validate-network.js examples/pilot.json examples/pilot-observations.csv
```

Both sources report two on-time parcels. The second parcel actually finishes late, and the third finishes on time. The report catches one false on-time prediction and one missed on-time prediction. A review of totals alone would miss both. These invented observations test the scoring calculation only.

## Gather the minimum evidence

Keep a private working directory outside the repository. The offline browser file and command-line tools work without uploading a manifest. Use synthetic hub and service codes. Exclude names, addresses, tracking numbers, labels, images and customer references. Even anonymous timestamps can reveal operating patterns. Do not post actual observations to GitHub.

| Evidence | How to use it |
|---|---|
| Intake attempts, including refusals | Order each service’s parcels by first arrival. Assign sequential IDs across services in scenario order. Preserve tie order and the local mapping privately. |
| Clock offsets and time zones | Pick one UTC start. Convert events to integer elapsed milliseconds. Convert scheduled departures, cutoff leads and promises to whole minutes. Document any rounding near a cutoff. |
| Processing, queues and outages | Use [floor validation](FIELD10.md) to check timing, refusals and completion by class at each site. Reconcile outage periods separately. |
| Transport | Record scheduled departure, actual departure, load cutoff, slot limit, first and last release into the next hub, and which parcels boarded. Check the model’s boarding and unloading assumptions. |
| Final status | Select one terminal outcome per original. Confirm whether the promise refers to a hub handoff. A doorstep promise needs additional last-mile observations and modeling. |

Group parcels with different promises into separate services. Enter recorded arrival times and parcel classes in each service’s `feed`. Keep the [network configuration](NETWORK10.md) and a separate CSV of actual outcomes. The full input format for scoring is shown below. Use the exact header and plain, comma-separated fields.

```csv
id,service,kind,start_ms,promise_ms,status,hub,event_ms
1,Next,regular,1000,3900000,onTime,Depot,3659000
```

Use `onTime`, `late`, `noConnection`, `refused`, `unfinished` or `closed` as defined in the [network guide](NETWORK10.md). Count an event exactly at the promise as on time. The final hub, promise, service, class and arrival must reconcile with the scenario. The checker rejects duplicate or missing IDs, extra columns and impossible final deadlines. Equal-time parcels of the same class still require a correct private ID mapping.

## Separate fitting from testing

1. Fit on prior shifts. Decide which mistakes would invalidate the model for this route. Agree on error tolerances by service, including false on-time predictions, before opening the test results.
2. Freeze the floor projects, rules and timetable. Keep an untouched set of later shifts with both normal and disrupted days. Use only information that would have been available at the decision point. When using actual inbound times or actual delays, label the study conditional on those inputs.
3. For each reserved day run the following command with that day’s frozen scenario and the separate observed outcomes.

```sh
node tools/validate-network.js path/to/shift.json path/to/observed.csv
```

4. Inspect `falseOnTime` for parcels the model expected to finish on time that did not. Inspect `missedOnTime` for the reverse. The transition table uses observed rows and predicted columns, in the printed status order. Services use their one-based positions in the scenario. Timing errors include only final handoffs present on both sides. Review the matched count and status errors alongside the median or tail measures you track.
5. Trace mismatches from intake through each booking. Compare inspection, staging, departure and unloading scans privately. A good final count can conceal bad intermediate assumptions. Investigate every service that breaches the agreed tolerance. Use another untouched day to retest a revised model.
6. Once baseline accuracy is acceptable, compare potential timetables on the same demand. Record individual gains and losses, exceptions, physical loading feasibility, staffing and carrier costs. A modeled improvement under an alternate schedule is still a hypothesis. A controlled operational pilot is needed to measure the effect.

This checker grades final outcomes. It does not verify the timing of every intermediate scan or automatically certify a plan. Missing overnight carryover, weight restrictions, customs holds or shared vehicle constraints can invalidate a comparison.
