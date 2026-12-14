# When 2,340 parcels miss the last departure

The [network benchmark](../tools/network-benchmark.js) runs 100,000 synthetic parcels through four facilities and 40 scheduled departures. A 20-minute delay on the last inbound trip leaves 2,340 parcels without a connection. Rescheduling the last outbound trip by 15 minutes gives all of them a place, yet **only 888 more parcels finish on time**.

| Schedule | On time | Late | No connection | Places filled on the last trip | Floor visits |
|---|---:|---:|---:|---:|---:|
| As scheduled | 99,866 | 134 | 0 | 5,000 | 300,000 |
| West10 delayed 20 min | 96,658 | 1,002 | 2,340 | 2,660 | 297,660 |
| Same delay, Run20 rescheduled 15 min later | 97,546 | 2,454 | 0 | 5,000 | 300,000 |

No floor refused any parcel, closed before intake or had unfinished work in these three runs. Every on-time parcel in the delayed case remained on time after the schedule change. The additional 1,452 late completions illustrate why a dispatcher should track delivery promises alongside successful connections.

## Run and inspect

Use Node.js 22.2 or later at the repository root. The first command compares the results with the [recorded totals and checksums](../results/network-benchmark.json). The next prints the deterministic report. The last measures a single run of the entire study, including all three simulations and accounting checks. It excludes process startup. Timing varies with hardware and other work on the host.

```sh
node tools/network-benchmark.js --check
node tools/network-benchmark.js
node tools/network-benchmark.js --time
```

The [100,000-parcel example](../examples/network-scale.json) contains the delayed schedule. The benchmark also exports each input as ordinary [network JSON](NETWORK10.md). Inspect the scenario, use the network editor or send the data straight into the CLI.

```sh
node tools/network-benchmark.js --scenario scheduled > scheduled.json
node tools/network-benchmark.js --scenario delayed > delayed.json
node tools/network-benchmark.js --scenario rescheduled > rescheduled.json
node kit/cli.js network delayed.json --compare rescheduled.json
node kit/cli.js network delayed.json --trace 100000
node kit/cli.js network rescheduled.json --trace 100000
```

For original 100,000, the delayed feeder leaves the parcel ready in Central at 46,684,757 ms, **13 min 4.757 s after booking closes**. Moving the schedule makes the new cutoff 46,800,000 ms. This parcel catches the trip and reaches the final handoff 8 min 2.986 s late.

## How the workload is constructed

- East and West each receive 15,000 express and 35,000 standard parcels over ten hours. Each service has its own fixed seed. Each draw has a 3% chance of manual review and a 5% chance of oversize routing.
- Each floor runs for 14 hours, using the same workflow and a distinct seed. Parcels pass through a scanner and then a sorter, a manual desk or a large-item desk. The two origin floors use unrestricted transfers. Central and Depot reserve shared paths at 4 m/s with a 0.25-second gap.
- Express and standard parcels compete for the same 5,000 places on each departure. Express takes priority at booking. Each origin sends ten trips to Central. Central sends twenty to Depot. Each load unloads over 28 minutes. Every booking closes ten minutes before its scheduled departure.
- Express promises expire 880 minutes after the common start. Standard promises expire after 930. A delayed feeder keeps its booking cutoff. Rescheduling Run20 changes its cutoff as well as its departure time.

## What the check establishes

The script recounts terminal records by service, verifies deadlines and identities, checks every trip against its capacity and timetable, and balances each floor against incoming and outgoing loads. It also counts individual on-time gains and losses. SHA-256 digests cover ordered input identities, classes, times and deadlines, then the final status, hub and event time of each original. The compact checked-in result excludes host timings.

The 300,000 floor visits come from 100,000 originals visiting three sites apiece. These repeated visits measure simulation work. They do not increase the number of customer orders. This example exercises one fixed workload and one disruption. It cannot establish production throughput, browser rendering speed, actual site performance or the best possible timetable. Verify measured handling rates, physical load limits, unloading constraints and disruption patterns independently before using a scenario operationally.
