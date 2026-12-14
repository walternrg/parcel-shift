# How to check a congested floor

An archive can have correct parcel counts yet still put two trips through the same intersection at the same instant. The [independent reader](../kit/check.js) tests whether the recorded traffic could fit in the available time. It reads the saved floor, paths and totals without importing the route planner, simulation engine or booking calendar.

## Reproduce a crowded shift

The regional sorter is a synthetic stress test. Run the two cases with the same parcels. The first allows unlimited concurrent travel. The second books the shared aisles with at least half a second between visits.

```sh
node kit/cli.js run @sorter --report | node kit/cli.js verify -
node kit/cli.js run @sorter --set laneGap=0.5 --report | node kit/cli.js verify -
node --test test/check9.test.js test/audit10.test.js test/lanes10.test.js
```

| After 14 simulated hours | Unlimited travel | 0.5 s gap |
|---|---:|---:|
| Original arrivals | 100,000 | 100,000 |
| Handed off | 100,000 | 60,168 |
| Refused at entry | 0 | 39,832 |
| Still on the floor | 0 | 0 |

In the second run, 37,506 refusals occurred when the chosen route's staging slot was occupied and the next station had room. The other 2,326 occurred when the destination was full. The model assigns the latter reason if both constraints apply. One staging slot per directed route is a model assumption. Check the [aisle rules](LANES10.md) against the actual transfer system before drawing conclusions from this difference.

## What the reader checks

The [existing floor and timing checks](CHECK9.md) still apply. For a positive `laneGap`, each metre takes `ceil(1000 / speed)` milliseconds. The enforced separation is the larger of this time and the configured gap in milliseconds. Each directed route has one staging slot. A staged carton holds its destination reservation and contributes to the traveling count, with zero movement until launch.

| Test | Evidence from the saved report |
|---|---|
| Staging | At most one waiting trip per route. Accumulated wait fits the single slot's elapsed clock, including time up to the report instant for a trip still staged. |
| Custody | Lane refusals occur only at entry. Completed jobs blocked by an occupied slot remain at their origin until released. A blocked server at a running station requires a current downstream constraint. |
| Distance | Subtract the full lengths of completed trips and convert partial metres to elapsed movement. The resulting whole milliseconds must fit the number of moving trips and the required spacing between them. |
| Shared capacity | Count booked visits by launched trips to each interior tile and each one-metre segment. Both directions use the same segment. Repeat for completed trips, which face tighter deadlines. |
| Parcel time | Handoff durations and the range of possible ages for unfinished work must reconcile with travel, staging, service, waiting, blocking and pauses. |
| Input identity | Optional feed keys stay within 1–100,000 and cannot duplicate one another or collide with an implicit one-based row key. |

For a resource with `n` visits, at least `(n - 1) × separation` milliseconds must fit between the first and last visits. The checker propagates the earliest eligible arrival of each parcel class and minimum service time through the graph, accounting for stops. It adds the distance to the relevant tile or segment to bound the first possible visit. It derives the last possible visit from the report clock and, for completed transfers, the distance still needed to reach the destination. The tests include two intersecting paths and a head-on exchange of adjacent tiles. Both artificial reports balance every station and journey but fail the shared capacity check.

## How much confidence to place in a pass

These bounds can rule out impossible aggregate results. Aggregates alone cannot prove a particular booking order, the exact placement of every wait, or individual parcel histories. The CLI's `verify` command also reconstructs the shift from its inputs and compares the entire report. The [event-stream tests](../test/lanes10.test.js) separately expand individual reservations and check actual visit times. None of these checks establishes that a site has the modeled speeds, buffers or traffic rules.
