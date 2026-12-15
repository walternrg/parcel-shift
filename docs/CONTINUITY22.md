# Can the warehouse recover from an early stop?

[Open the interactive report](https://walternrg.github.io/parcel-shift/?v=0.22.0#continuity) or open the standalone page with `#continuity`. This study asks whether the existing workforce and machines could handle a disruption after changing the break rule, the cart route and the distribution of waiting places. It checks each parcel against its own deadline.

## What the warehouse would change

In the synthetic example a dispatch stop starting one minute before the break window defeats the earlier [start-only rule](PLAN-SEARCH21.md). When the window opens, an operator could instead check whether dispatch is still down. This is feasible only if someone can observe the stop and authorize the break. The operator finishes any active cart trip and takes all 30 minutes.

The example keeps arrival order, one cart, four people at the stations, one cart operator, 170 outside places and 274 internal waiting places. The route alternatives and relocation prices are illustrative.

| Place or limit | Initial | Selected |
|---|---:|---:|
| Cart travel each way | 12 m | 3 m |
| Intake waiting | 160 | 176 |
| Transfer waiting | 42 | 42 |
| Exception waiting | 24 | 16 |
| Dispatch waiting | 36 | 36 |
| Cart staging | 12 | 4 |
| Combined internal waiting | 274 | 274 |
| Full break | 30 min | 30 min |

The example assumes $3,000 to establish the short route and $25 for each of 16 relocated places, or **$3,400 total**. It also tests a $2,000 route of 5 m and the existing 12 m route with no route charge. There is no equipment purchase. The $50,000 limit applies to setup. The selection prioritizes the smallest peak waiting queue, then higher worst service, lower cost, fewer moves and input order. A cheaper eligible layout may be preferable at a particular site.

**Check feasibility before relying on these figures.** A waiting place is a count. A slot for a small parcel may be unusable for a larger item. Check dimensions, reachable routes, aisle clearance, handling time, labor arrangements and the physical ability to relocate positions. There is no extra cost assigned to signaling or moving the break. The example uses a single complete station stop. It cannot forecast multiple failures, actual stop frequencies or compliance with site rules.

## How the layout was selected

The first stage screens 36 choices, combining three route lengths with moves of 0, 4, 8 or 12 places from exceptions and 0, 4 or 8 from staging. Nine development shifts include one difficult shift from the prior release. The screen uses 35-minute stops starting at minutes 179, 180, 185, 200, 210, 240 and 241, with zero and two minutes of response delay, plus a no-stop case.

A plan must reach 95% on time on each shift, stay within 170 outside places and finish the full break by cutoff. Setup over budget disqualifies a plan before simulation. The first violation stops screening for that layout. Six layouts survive, all with the 3 m route. The selected layout peaks at 162 in screening. The 5 m reference without moves reaches 171 in its first failure. Taking too many waiting places away from exceptions can block intake and increase the outside queue.

## How the fixed choice was checked

The chosen layout is locked before using 24 separate synthetic shifts with 2,000 parcels each. Every start minute from 02:59 to 04:01 elapsed is tested with both 18- and 35-minute stops, at delays of 0, 1 and 2 minutes. One no-stop case is included. That gives 379 cases per shift, or 9,096 combinations on **48,000 distinct simulated arrivals**. Replays of the same arrivals share the same mass, dimensions, review flags and deadlines. Combinations are correlated.

For an active stop, the delay begins when both the request window is open and the station is stopped. At the observation time, the station must still be down. A simultaneous restart wins. Otherwise the fallback is the last allowed request. The window limits requests. A trip already underway can delay the actual start.

| Result on the separate shifts | Observed |
|---|---:|
| Minimum on time | 1,972 of 2,000 (98.6%) |
| Peak outside | 154 of 170 |
| Most unfinished at cutoff | 0 |
| Lowest exception service | 270 of 280 (96.42% rounded down) |
| Shifts failing any main case | 0 of 24 |

The highest queue occurred at 03:04 and the lowest service at 03:11. The chart shows separate extremes at each start minute. They need not come from the same shift. The earlier 02:50 challenge uses a 35-minute stop and two-minute response delay. **18 of 24 shifts fail** and the queue reaches 186. The status is `sensitive` even though the main sweep passed. If the earlier timing is plausible, the layout cannot be treated as qualified for that operation.

### Which change mattered at 02:59?

The following diagnostic fixes a 35-minute stop and two-minute response at the first minute of the main sweep. The first row is the 5 m reference from the earlier study. Each row replays the same 48,000 parcels. Gains and losses compare parcel identities against the first row.

| Rule and route | On time | Gained | Lost | Peak outside | Shifts failing |
|---|---:|---:|---:|---:|---:|
| Start signal only, 5 m | 42,788 | — | — | 173 | 24 |
| Recognize ongoing stop, 5 m | 46,622 | 3,834 | 0 | 167 | 0 |
| Same rule, 3 m | 47,568 | 4,780 | 0 | 167 | 0 |
| Same rule, 3 m and relocated places | 47,582 | 4,794 | 0 | 151 | 0 |

Testing the signal rule alone would be a reasonable first site experiment. The 5 m route passed that one case and failed broader screening. These counts cannot be extrapolated to an annual saving.

## A rare failure in a larger sample

After the main study, we tested the same layout on **1,000 additional synthetic shifts** with 2,000 parcels each. The two cases use the precise stop configuration responsible for the largest queue and the lowest service in the 24-shift sample. Both are 35-minute stops with zero response delay. Each of the two million arrivals is tested twice. This check does not repeat all 379 combinations.

| Dispatch stop | Median peak | 95th percentile | 99th percentile | Largest queue | Failed shifts |
|---|---:|---:|---:|---:|---:|
| 03:04 | 145 | 156 | 161 | 173 | 1 |
| 03:11 | 115 | 126 | 133 | 152 | 0 |

The queue exceeded capacity once even though every shift met the service target. No layout changes followed this replication. The observed frequency is specific to the generator and conditions. The 24-shift result alone would have missed a capacity failure. **This example is unsuitable for a site that must never exceed 170 places.**

Choose **Replay overflow**. On seed `810023700` the 03:04 stop still left 1,983 parcels on time. At 03:40:24.260 elapsed, the queue exceeded the available spaces. It reached 173 at 03:40:46.844 and returned within capacity at 03:41:12.000. The total time over capacity was 47.740 seconds. The chart shows the minute on either side of the first peak. Step through simultaneous arrivals and intake admissions as one event. An admission is entry to the intake buffer or a free service position. A parcel may still be waiting for service after admission.

## Test your own operation

1. [Check the baseline](BACKTEST19.md) with recorded arrival and handoff times. Investigate errors before trusting a proposed change.
2. In **Cart**, configure the current cart and a nonzero break. Open **Before you buy → Test stop recovery → Set up test**. The custom layout starts with fixed timing and zero moved places. The public example assumes a flexible break. Review every change with the people operating the line.
3. Enter the routes you could actually use and the setup cost for each. Clear an optional route length to exclude it. The first route is the reference for the paired comparison. A route need not have been the original cart path. Include the current route with zero setup to compare it.
4. Specify how many exception and cart staging places can be moved. Set each to zero if the areas cannot be exchanged. The grid includes zero, each increment and the maximum. Four increments per area are allowed. No result can have fewer than two staging places or more than 200 intake places.
5. **Screen open shift** is exploratory. **Run synthetic study** uses generated shifts. **Test local shifts** takes one anonymous CSV to screen candidates and an optional second file of separate shifts. Use the [same manifest format](PLAN-SEARCH21.md) and preserve the original order of simultaneous arrivals.

```csv
shift,ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
D1,A01,0,600,8,620,400,320,0
D1,A02,4,620,7.1,630,370,310,1
```

Each file allows 24 shifts, 250,000 total arrivals and 100,000 per shift. Use different anonymous shift codes. The model rejects duplicate ordered demand even if codes change. Check for overlap or selection bias yourself. The study runs in this browser. The main peak can be reconstructed from the local verification shift while the report is open. Settings and exported reports contain financial and operational details but omit raw manifests, customer names and parcel references. Keep them private.

## Reproduce the results

```sh
node tools/continuity.js --example > settings.json
node tools/continuity.js --run settings.json screen.csv check.csv > report.json
node tools/continuity.js --verify
node tools/continuity-audit.js --verify
node --test test/continuity*.test.js
```

The first verification reruns the [main example](../examples/continuity.json) with 11,066 checked simulations. There are 2,090 screens, 8,856 distinct main replays, 96 comparative replays and 24 earlier probes. Equivalent break requests with identical physical inputs share a ledger within a shift. The second verification independently runs the [two limiting events](../examples/continuity-audit.json) on seeds 810023001 through 810024000. This replication is tied to the saved study by a SHA-256 digest. The browser includes it only for that exact synthetic example. It does not extend results from other data.

Programmatic use is available through `require('parcel-shift').continuity`. The `run` and `study` methods consume settings and one or two arrays of `{rows}` or `{seed}`. The generator yields between complete simulations. All prices use integer cents. `minBps` is in basis points. `9500` means at least 95% per shift and case. The setup ceiling and outside count are independent. Fixed timing uses the last request minute. The planned stop is also tested if its start is outside the dense interval. A single 10-minute-early probe runs when valid and distinct from the nominal stop.

| Main status | Meaning |
|---|---|
| `no-fit` | No candidate passed screening. |
| `unchecked` | There is no separate sample. |
| `failed` | The locked layout failed at least one main check. |
| `sensitive` | The main checks passed and the additional early stop failed. |
| `passed` | The tested main cases and any early probe passed. |

Inspect `check.first`, `earlier` and any separate `replication.failed` count alongside the main status. A successful process exit only indicates that the study completed. Repeated tuning against the separate sample consumes its value as an independent check. Use fresh measurements for the next design.
