# Can the transfer station keep up?

[Open the study](https://walternrg.github.io/parcel-shift/?v=0.25.0#cell) or open the offline page and choose **Machine → Mixed loads → Test a full shift**. Select **Inspect failures & fix** to replay any failure from the longer experiment. **Replay physical cycles** opens the actual slowest tested roller motion for each carton order.

The decision is whether a planned stop can move within an allowed window and what unload time a proposed powered fixture would need. There are three distinct questions. Can both cartons stop? Does the station discharge each carton by its deadline? Is there room to hold the queue even for a short surge?

## What failed

All inputs in the example are synthetic. A shift lasts eight hours with 2,000 cartons, 170 waiting places and a 35-minute service stop. Each scenario requires at least 95% of cartons on time, none unfinished at cutoff and no excess queue. Discharging every parcel by cutoff alone can still fail the study.

A fixed stop starts 175 minutes after opening. The search tests 12 possible starts, 145 through 310 minutes in 15-minute increments. On eight screening shifts, minute 280 is the best fixed option at the original arrival times. On 24 additional shifts the number of late cartons drops from 6,694 to zero at the longest tested cycles, with no individual deadline lost. But moving every arrival by 15 minutes in either direction exposes four failed cases.

| Stop rule | 15 min early | Planned | 15 min late | Total passes |
| --- | ---: | ---: | ---: | ---: |
| Start at minute 175 | 0/24 | 0/24 | 0/24 | 0/72 |
| Start at minute 280 | 21/24 | 24/24 | 23/24 | 68/72 |
| First clear instant from minute 265, by 310 | 24/24 | 24/24 | 24/24 | 72/72 |

This table uses the longest observed motion for each order. The same 24 days supply all three arrival timings. The late-arrival cases still include 624 late parcels with the flexible rule. The 95% requirement applies to each shift separately.

### A longer run changed the decision

Each day gets six scenarios, combining two timing models with three arrival offsets. These are repeated stresses on common inputs. No frequency here is an estimate of the probability of failure at a warehouse.

| Synthetic days | Unload per pair | Days with any failure | Failed scenarios | Peak waiting |
| --- | ---: | ---: | ---: | ---: |
| D033–D1032 | 6.00 s | 4 | 13/6,000 | 194 |
| Same arrivals, orders and deadlines | 4.25 s | 0 | 0/6,000 | 170 |
| D1033–D2032, no retuning | 4.25 s | 0 | 0/6,000 | 154 |

D353, D574 and D862 exceed the queue limit. D735 misses the service target even with enough waiting places. For D353, arrivals 15 minutes late and the longest cycle times put the station over the limit for 973.556 seconds. Only 1,870 cartons meet their deadlines.

With the flexible trigger fixed at minute 265, the search shortens unloading by 0.25 seconds per step on those four days. At 4.50 seconds D862 still fails. At 4.25 seconds all four pass. The complete original block then reaches **170 of 170 places**, with no reserve. The next 1,000 days use the same generator and different seeds. Late cartons remain possible on passing days. A vendor would need to demonstrate repeatable unload and reset times with these loads. The model supplies no evidence that a 4.25-second powered unload is feasible or economical.

## From physics to a finite shift

[Roller model and reference checks](PHYSICS24.md) · [Timing evidence](../examples/physics.json) · [Station results](../examples/cell.json) · [Extended challenge](../examples/cell-stress.json)

A and B are complete load profiles. Order matters. The original 0.78 m/s request fails in this example. Only the selected 0.60 m/s command supplies station times. No cycle is inferred by dividing travel distance by speed. The example contains 64 combinations at 2, 1 and 4 ms plus 96 additional cases at 2 ms, giving 72 timings per order. A failed or sensitive physics study withholds the schedule.

| Front then rear | Nominal motion | Longest tested motion | Full slot with longest motion |
| --- | ---: | ---: | ---: |
| AA | 8.954 s | 11.172 s | 24.172 s |
| AB | 8.764 s | 10.284 s | 23.284 s |
| BA | 8.484 s | 9.948 s | 22.948 s |
| BB | 8.294 s | 9.060 s | 22.060 s |

Nominal uses the original grip, torque and response at the selected speed and a 2 ms step. The long scenario repeats the largest tested time for every occurrence of that order. The maximum of a finite sample cannot bound every physical configuration. Some conditions combine differently across pairs. A shorter service time can also expose an earlier gap for the flexible stop.

- The fixture starts empty. Every ready row contains two cartons. The powered station loads both in 6 s, runs one complete motion, discharges both in 6 s and resets in 1 s. No phases overlap. These three handling times are explicit assumptions. No manual lifting or worker speed is inferred.
- Ready order is FIFO. File order breaks ties. Demand waits from readiness until admission, with simultaneous arrivals and admissions counted together. Two waiting places are needed per pair. Unlimited virtual overflow reveals the space required. The model does not predict upstream blocking or diversion when that space runs out.
- Both cartons leave at the end of unloading. Compare each with its own deadline. A carton discharged after its deadline but by cutoff is late. Any carton still waiting, in motion, unloading or yet to arrive at cutoff is unfinished. A reset can continue after the last discharge. Projected times after cutoff stay in started rows. An unstarted pair has null phase times.
- Every occupied slot includes reset and must fit around the entire stop. The flexible rule uses the first idle instant from its trigger, including a gap already open. Tied arrivals count as waiting. If the next slot cannot finish by the latest start, hold that pair and start service at the latest permitted time. The decision needs the current queue and planned duration for the next pair. It never queries future deadlines or later arrivals.
- For each day an independent checker reconstructs starts, phases and counts and unions excess waiting intervals. Occupied time clipped at cutoff plus downtime plus idle time equals shift length. Each scenario preserves every carton. The chart shows the maximum in each horizontal bin. Tables and ledgers use millisecond event times.

The input generator uses four waves of 350, 290, 30 and 330 pairs. The second includes a burst of 54. Boundaries, load mix, order and deadlines vary by seed. Deadlines are 35–65 minutes after readiness, capped at closing. Arrival stresses shift readiness together, keep the original deadlines, and clamp early intake at opening. Later arrivals beyond cutoff remain unfinished. These tests omit pair formation, equipment wear, random handling delays, operator response, outbound sorting and truck dispatch. This is a separate indexed station study. It does not change the single-parcel shift or cart models.

## Reproduce locally

Use Node.js 22.2 or later from the repository root. No installation step or external service is required.

```sh
node tools/physics.js --verify
node tools/cell.js --verify
node tools/cell-stress.js --verify
npm run verify
```

The first command reproduces the dynamics. The next reruns the physics and station study. The third uses the checked-in physics, checks the station results, then regenerates the two large blocks and timing probes. The browser bundles the extended result for the unchanged example and recalculates the plotted failure locally. Editing settings or importing other days removes that example panel.

```sh
node tools/cell.js --example > SETTINGS.json
node tools/cell.js --screen > SCREEN.csv
node tools/cell.js --holdout > HOLDOUT.csv
node tools/cell.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
```

Supply two distinct groups of days. The plan uses whole milliseconds, an integer percentage for `goal` and parcels for `queueLimit`. Use the [physics settings](PHYSICS24.md) for both loads and the controller. Keep inputs and reports private. A short CSV excerpt follows.

```csv
day,pair,ready_s,due_front_s,due_rear_s,order
D1,P001,0,1800,2100,AB
D1,P002,0.5,1810,2000,BA
```

CSV time units are seconds from opening with up to three decimal places, within 24 hours. Use the exact header. Group days contiguously in nondecreasing ready order within each day. Supply both promises at or after readiness, even when they differ. Use anonymous IDs of 1–40 ASCII letters, digits, hyphens or underscores beginning with a letter or digit. Each pair ID must be unique within its day. Do not reuse day IDs or copy entire arrival patterns across the two sets. The command accepts 1–100 days per set, 1–5,000 pairs per day and at most 100,000 pairs per set. The browser caps each set at 30,000 pairs.

### Interpreting the report

- `status` covers the fixed schedule at original arrivals with longest cycles. `physics-blocked` has no schedule. `no-fit` means no tested option qualified on screening days. `sensitive` means the choice missed at least one separate test day. A failed candidate remains visible for diagnosis.
- `options` preserves every fixed trial. A passing current schedule stays in place. Otherwise rank by most shifts passed, fewest unfinished, most on time, smallest peak, least excess duration, smallest move and earliest start. `budget` finds when additional uniform unload time first breaks this fixed schedule, up to 60 s extra or the unload input limit. The example breaks at +1.508 s. This allowance excludes arrival changes and extended days.
- `stress.fixedStatus` and `stress.flexStatus` include arrival offsets and both motion models. `stress.options` compares fixed times and flexible triggers on the same screening scenarios. Flexible ranking follows the first five fixed criteria then favors the latest trigger. No holdout day enters either ranking. Repeatedly adjusting settings after seeing test results makes those days part of the design process.
- In JavaScript use `transfer.study(physics.run(settings), plan, screen, holdout)` from the main exports with trusted in-process results. A settings key and consistency checks catch stale results. They do not authenticate arbitrary edited reports. The browser and CLI accept settings and arrivals only. They provide no path to import a claimed physics pass.
