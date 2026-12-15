# Can a different arrival appointment prevent overflow?

[Try the offline simulator](https://walternrg.github.io/parcel-shift/?v=0.23.0#appointment) · [Original failure analysis](CONTINUITY22.md)

A warehouse has 170 outside waiting places. A 35-minute dispatch stop can push the queue to 186 even though 1,973 of 2,000 parcels still reach handoff by their own deadlines. Buying another scanner would need a case of its own. First, find out whether the carrier can release part of an inbound load sooner.

## What the operator sees

1. Open **5 min delay**. Switch between the early stop and the rare surge. Read the two traces against the same capacity line. The graph uses peak occupancy in 96 equal intervals. Time over the limit comes from arrival and admission events at millisecond resolution.
2. Select **02:40 · Stress** and increase supplier delay to 10 minutes. The initial plan exceeds capacity even though it meets the deadline target. The slider changes one demonstration shift. The saved study retains the original tests and assumptions.
3. Choose **Try the 10 min plan**. The same shift now has a different proposed release time. Check the actual supplier terms before treating it as feasible.

| Synthetic example | Original peak | Proposed peak | Original on time | Proposed on time |
| --- | ---: | ---: | ---: | ---: |
| 02:50 stop, 2 min response, 25 min advance, 5 min late | 186 | 72 | 1,973 | 1,998 |
| 03:04 stop, immediate response, 25 min advance, 5 min late | 173 | 71 | 1,983 | 2,000 |
| 02:40 stop, 2 min response, 25 min advance, 10 min late | 226 | 180 | 1,955 | 1,980 |
| Same 02:40 stop, 35 min advance, 10 min late | 226 | 126 | 1,955 | 1,997 |

All four comparisons use the same 2,000 parcels within each pair. In this example 240 parcels with original arrivals from 02:33:36 up to, but excluding, 03:16:48 shift earlier together. Times are elapsed since opening. The first appointment starts at 02:08:36, the second at 01:58:36. The modeled delay applies uniformly to that entire window. Unaffected arrivals retain their times. Stable sorting preserves tie order. Replays match anonymous parcel codes to count both newly met and newly missed promises.

## What stays fixed

The example keeps a 3 m cart route, four floor staff and one cart operator. Its internal waiting places are 176 intake, 42 transfer, 16 exceptions, 36 dispatch and four staging. The illustrative $3,400 setup covers the route and reallocation of 16 places. Verify that shorter travel and these places are physically possible. The simulator has no carrier quote, separate unloading capacity constraint or model of dock conflicts.

When dispatch is observed stopped during minutes 180–240, allow up to two minutes to request the break while still stopped. Otherwise request it at 240. A trip finishes first. Each checked ledger must contain the full 30-minute break ending by cutoff, outside peak at most 170, and at least 95% on time. Unfinished parcels count against service. Reports also show maximum unfinished and the lowest rate among exception parcels. The deadline refers to handoff at the destination bay. Final delivery to a recipient is outside the model.

## Selection and independent checks

The search starts with unchanged demand and takes the smallest tested advance that clears screening. It includes the maximum even if it falls between steps. The control has no new appointment delay. For changes, screening tests every whole-minute delay through the specified maximum, long stops at selected start times with the fastest and slowest response, and a no-stop run. An option stops at its first miss. The rejected rows show the first violation encountered.

The first search uses eight development shifts including both known failures. It requires ten spare outside places in screening. One separate day used five of those ten places and met the hard limit. A 30-minute advance at ten minutes late used 165 places and failed the second screening reserve. A 35-minute advance passed. The second search treats this day as development evidence, increases the screening reserve to 15, permits a ten-minute delay and uses different validation seeds.

| Selected advance | Supplier delay in check | Separate shifts | Worst peak | Lowest on time | Most unfinished |
| --- | --- | ---: | ---: | ---: | ---: |
| 25 minutes | 0 and 5 min | 24 | 165 | 1,976 / 2,000 | 0 |
| 35 minutes | 0 and 10 min | 24 | 105 | 1,974 / 2,000 | 0 |

Each separate check covers every whole-minute dispatch stop start from 02:40 through 04:01, stops of 18 and 35 minutes, response delays of zero, one and two minutes, plus uninterrupted operation. That gives 493 conditions × two supplier delays × 24 days = **23,664 cases per plan**. Equivalent physical requests on the same demand reuse one checked run. A minute sweep tests the endpoints of the supplier delay range. Intermediate delays can change parcel order and need their own checks.

The locked 25-minute option also ran through these challenges.

- Across the 24 prior days at 02:50, with a five-minute supplier delay, overflows fell from 18 to zero and the worst peak fell from 186 to 78.
- On the original 1,000-day repeat at 03:04 and 03:11, zero and five minutes of delay both passed. These are regressions because a known failure from this set informed selection.
- At five minutes late, 1,000 additional days passed at 02:40, 02:50, 03:04 and 03:11. The worst peak was 161 and the lowest on time was 1,974. A further 100 days passed delays of 1–4 minutes at 02:40 and 03:04.
- The fixed-arrival alternative used 160 intake, two transfer, eight exception, 100 dispatch and four staging places. Response could start when the outage began, with the request window unchanged. All 24 earlier examples passed. Of 1,000 other days, 158 overflowed at 02:50 and all overflowed at 02:40. Reject this alternative under those conditions.

Cases on a given day share arrivals. Synthetic results cannot estimate a site's failure probability. Confirm carrier release, dock capacity, extra costs and labor agreements, then check on previously unseen operating days. A failed separate check stays failed. Change the assumptions only with operational evidence and collect new validation days.

## Run with local shifts

From a stop recovery report, choose **Test a fix** to carry a custom floor and layout into setup. The example uses its own synthetic layout. Enter an authorized original arrival window. If only some freight in the window can move, this model cannot represent that agreement. Keep maximum advance and supplier delay at zero until a common window is available.

Use the anonymous manifest format below. Times are elapsed seconds. Keep each shift together and in arrival order. Use separate shift codes and genuinely different demands across files.

```csv
shift,ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
D1,A01,0,600,8,620,400,320,0
```

Run with Node.js 22.2 or newer. Edit the exported settings for the site. The zero-based layout index refers to `continuity.layouts(settings.base)`. Use seconds for `from` and `to`, minutes for advances, delays and outage starts, basis points for the service target and cents for setup costs. Use `--confirmed` only after confirming every eligible release in both files. Files stay local. The report includes operating settings and counts, so keep it private.

```sh
node tools/appointment.js --example > settings.json
node tools/appointment.js --run --confirmed settings.json development.csv validation.csv > report.json
```

Read `status` even on exit code zero. `no-fit` means no candidate survived screening. `unchecked` requires a separate file. `failed` records any hard-limit miss on the locked check. `passed` covers only the declared cases. The CLI returns a nonzero exit on invalid input. Reports use shift positions and omit file names, anonymous IDs and raw rows.

## Reproduce the public evidence

```sh
npm run verify
node tools/appointment.js --verify
node tools/appointment.js --verify-extended
node tools/appointment-proof.js --verify
node tools/earlier-notice.js
```

The longer reruns can take several minutes. Saved results are in [the first search](../examples/appointment.json), [the revised search](../examples/appointment-extended.json) and [the failure replays](../examples/appointment-proof.json).
