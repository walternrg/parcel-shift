# When a downstream stop reaches intake

[Open the line replay](https://walternrg.github.io/parcel-shift/?v=0.27.0#receiver) · [Study inputs and results](../examples/receiver.json) · [Extended results](../examples/receiver-stress.json)

**Start with the space budget.** A larger receiving buffer can reduce the upstream queue and still make a warehouse less able to handle a surge if the new buffer displaces intake. The example tests both layouts with the same cartons and promises. All input days, outages, service times and grip changes are synthetic.

## Inspect the failure

1. Open day D862 with arrivals 15 minutes late and the longest tested roller cycles. This is the high-water case from the [earlier transfer study](UNLOAD26.md). That study assumed the receiver was available after a fixed handshake.
2. Choose **Stop begins**. At 03:20:00 from opening the processor stops for four minutes. Unoccupied receiving positions can still accept transfers.
3. Choose **First block**. At 03:20:39.763 both positions are committed. P0422 stays on the rollers until 03:24:14.000. Its transfer ends at 03:24:18.343. It finally exits at 03:24:42.000. The next pair cannot load until this transfer finishes and the station resets.
4. Choose **First overflow**, then **Peak queue**. At 03:33:29.000, well after the restart, required intake space exceeds 170 cartons. At 03:36:35.000 it reaches 192. Across the shift the queue exceeds capacity for 619.586 seconds.
5. Compare **Add positions** with **Reuse intake space**. Both have 13 receiving positions. One leaves 170 places at intake and the other leaves only 148. **Inspect events** follows the same pair in each ledger. **Save both ledgers** includes the shifted manifest and the paired timestamps.

| Change on this shift | Peak waiting | Late at receiver exit | Intake limit | Pass |
| --- | ---: | ---: | ---: | --- |
| Initial grip and no stop | 168 | 34 | 170 | Yes |
| Reduced grip alone | 170 | 37 | 170 | Yes |
| Four-minute stop alone | 190 | 51 | 170 | No |
| Both, two positions | 192 | 58 | 170 | No |
| Both, 12 positions | 172 | 37 | 170 | No |
| Both, 13 positions | 170 | 37 | 170 | Yes |
| Both, 13 positions taken from intake | 170 | 37 | 148 | No |
| Reduced grip and a 20-second stop, two positions | 170 | 37 | 170 | Yes |

Adding 11 pair positions recovers 24 individual promises and loses three. The net improvement is 21 cartons. Final delivery at the receiver can change even if discharge from the station is timely. On the original failure, 1,945 cartons beat their deadlines at transfer and 1,942 did so at exit.

## The event model

The [roller solver](PHYSICS24.md) qualifies a request and supplies a timing for each pair order. The [station](CELL25.md) chooses its break trigger on the screening shifts. The [unloader](UNLOAD26.md) checks actual parked positions, support, drive, lift and contact limits twice. Both profiles must be qualified. The new study uses the shorter travel distance and holds the station policy fixed.

- The first 350 pairs take 4.111 s each for the 680 mm transfer including the 250 ms handshake. From pair 351 the assumed friction coefficient B drops from 0.070 to 0.060. The controller applies the slower common profile to every pair. The result is 4.343 s including the handshake, above the earlier 4.25 s timing target. The shift calculation charges the full time. This step change tests a specified condition. It cannot infer wear from age or usage.
- A powered accumulation section with two synchronized lanes has B pair positions including any pair in service. Reservation starts after both cartons have stopped. It includes the handshake, movement, waiting and service. A full receiver keeps both cartons on the roller station. Loading, rolling, waiting, transfer and reset occur sequentially. A departure at the reservation instant frees its place first.
- Index pairs in FIFO order from zero. Pair i can reserve at the later of its stationary time and the exit of pair i−B, ignoring negative indices. It finishes transfer after the active cycle time. The processor takes the later of that completion and the previous exit, skipping the stopped interval. Each pair needs 14 seconds of actual processing in the example. Interrupted work is preserved. A completion exactly at outage start counts. No service occurs during the half-open stop interval.
- The upstream break starts at the first idle instant from minute 265. A tied ready pair counts as waiting. If the nominal cycle including reset would cross minute 310, the controller waits for the latest start and then takes the full 35 minutes. An unexpected block that holds a pair beyond the latest start delays the break and fails the shift. No earlier admission is reversed.
- A pass requires at least 95% on time at **receiver exit**, zero unfinished cartons at the eight-hour cutoff, peak intake no greater than its limit and a compliant break. Arrival offsets leave both original deadlines intact. A carton exiting exactly at its deadline or cutoff counts. Later exits are recorded for drainage only. Work beyond capacity is retained to quantify missing places. An infeasible intake queue is a failure even if every carton eventually leaves on time.

[Independent checks](../kit/spill-check.js) reconstruct occupancy from reservations and exits, sum active processor time excluding downtime, check admission and break decisions, and union excess queue intervals. [Tests](../test/spill-check27.test.js) compare short shifts against direct millisecond counts. The [replay](../kit/spill-view.js) reads the event ledger at the requested instant in either direction.

## Size the buffer

Each additional position holds two cartons. The sizing view checks each integer from the current layout through the larger of the proposed count and the analytical bound, with at least one increment where possible and at most 64 additions or 5,000 positions. **Add space** retains the entire intake allowance. **Reuse** subtracts two intake places per new position. This is a count-based tradeoff. Verify actual dimensions, load ratings, clearances and usable floor space separately.

A search cannot assume that more positions always save more deadlines. On D862 nine positions leave 41 cartons late and ten leave 45. A change to an admission can change the break. The first passing size on one shift is a candidate for further tests.

### A sufficient condition for avoiding a block

Let g be the minimum separation of consecutive transfer requests, T the longest transfer, S the receiver service time and J the duration of one interruption. Each request follows at least one transfer, a reset, a load and the fastest modeled roller cycle. Here g is 19.405 s, T is 4.343 s and S is 14 s.

For S ≤ g, the exit of pair i occurs no later than its reservation plus T + S + J. To see this, consider any earlier pair k that started a continuous stretch of work ending at i. Its transfer finished by its reservation plus T. Processing the stretch takes at most (i−k+1)S plus the single interruption. At least (i−k)g has elapsed between the two reservations. The bound follows for every possible start of the stretch.

Therefore B positions suffice to avoid all blocking if B × g ≥ T + S + J. For a four-minute stop this gives **14 positions**. For two positions the covered stop duration is **20.467 seconds**. The example tests a 20-second recovery target. This is a sufficient bound under the stated assumptions. A shift can meet its goals with less space, and eliminating blocking alone cannot guarantee on-time exits. A slower processor with S > g receives no such bound.

## Try to break the fix

First, on D862, move the outage start in one-minute increments from minute 0 through 476, inclusive. For each start use three arrival offsets (−15, 0, +15 minutes) and both longest and nominal roller timings. The original line fails 282 of 2,862 cases. The added-space and faster-restart alternatives pass all of them. Reusing intake space fails all 2,862.

Then keep the four alternatives fixed on days 3033–6032, disjoint from the earlier 3,000-day study. Each day has 2,000 cartons. Cross the same six timings with one outage starting at minute 175, 200, 225, 265 or 310. These are five separate scenarios. Each layout sees the same 90,000 scenarios.

| Layout | Failed scenarios | Distinct failed days | Peak / intake | Total late across scenarios |
| --- | ---: | ---: | ---: | ---: |
| Two positions, four-minute stop | 14 | 5 | 176 / 170 | 268,570 |
| Thirteen, added space | 0 | 0 | 156 / 170 | 181,326 |
| Thirteen, reused space | 195 | 13 | 156 / 148 | 181,326 |
| Two, 20-second stop | 0 | 0 | 156 / 170 | 169,126 |

All failures in this comparison were space failures. Select **Compare shifts → Replay a new failure** for D4052, arrivals 15 minutes early, longest cycles, outage at minute 175. All 2,000 cartons leave on time, but demand reaches 172 places. The edited start applies to the replay. Reset the receiver to return to the published experiment.

The 13-position line still experiences some blocking. The 20-second recovery alternative experiences none across these runs. Both use every available intake place on the separate D862 incident. The held-out days use the same generator and repeat the same demand under multiple conditions. The counts quantify those experiments only.

## Reproduce or edit

Use Node.js 22.2 or newer. The extended check reruns the solver and all stop scenarios. The shorter command verifies the original eight screening and 24 test days.

```sh
node tools/receiver.js --verify
node tools/receiver.js --incident > incident.json
node tools/receiver-stress.js --verify
npm run verify
```

Use the [station CSV schema](CELL25.md) with anonymous, distinct days. The CLI recomputes roller evidence and station policy before scheduling either layout. Settings use milliseconds, carton counts for intake and pair counts for the receiving section. The browser uses seconds for fields marked in seconds.

```sh
node tools/receiver.js --example > settings.json
node tools/receiver.js --screen > screen.csv
node tools/receiver.js --holdout > test.csv
node tools/receiver.js --run settings.json screen.csv test.csv > results.json
```

Read `model.status` first. A blocked model has no forecast. A ready model supplies `screen.configs` and `test.configs`, with separate failure counts, first failures, peak witnesses and gained and lost promises. The published extended study appears only for unchanged example inputs. Local exports can contain the supplied IDs and deadlines. Keep them private.

### What remains unverified

The model assumes an independently powered transfer path can keep filling the receiver while its processor is stopped. It treats the downstream cycle as measured or supplied time. It excludes collision dynamics inside the buffer, transport between positions beyond that cycle, rework after a stoppage, repeated outages in one shift, stochastic failure rates and downstream truck departures. Before using a result to justify spending, check the real transfer contract, occupied footprint, stop and restart logs, belt grip, controller behavior and service times against the intended operation.
