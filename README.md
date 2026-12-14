# Parcel Shift

**When a feeder is late, should the next departure wait?** Model the queues at each hub, change the timetable and follow the same parcels all the way to their final handoff. Reuse the engine to test staffing, floor layouts, shared aisles and service promises.

**[Launch Parcel Shift](https://walternrg.github.io/parcel-shift/)**　·　[Trace a late connection](https://walternrg.github.io/parcel-shift/#network)　·　[Run 100,000 parcels](https://walternrg.github.io/parcel-shift/#scale)　·　[Compare staffing](https://walternrg.github.io/parcel-shift/#staffing)　·　[Check a forecast](https://walternrg.github.io/parcel-shift/#validation)

![A running Parcel Shift warehouse with two staffed workbenches, a verification station and dispatch lanes](docs/kit.png)

## Start in a browser

Open the [live simulator](https://walternrg.github.io/parcel-shift/) without an account or installation. For offline use, download the [source ZIP](https://github.com/walternrg/parcel-shift/archive/refs/heads/main.zip), extract it and open **docs/index.html**. This one file works offline. It contains all code, graphics and interactive examples. Version 0.10 also opens earlier floor projects. The old 0.9 file remains for compatibility.

Choose **Network** for a four-hub example. Open **Plan** for staffing tests, **Validate** to compare against recorded work or **Build** to customize a warehouse. The floor starts 331 seconds into a sample shift. Reset returns to zero. The browser keeps changes in memory. Save your network and floor projects separately before closing.

## Investigate a missed connection

In the [synthetic network](docs/NETWORK10.md), Miami and Bogotá feed Madrid. Madrid sorts the combined freight for Barcelona. Every parcel has a service promise at the final hub. The Miami departure is 75 minutes late.

1. In **Network**, select **Trace #764**. It misses the Madrid loading cutoff by 2.663 seconds. The next connection leaves it 35 minutes late.
2. Return to the network. Select **+15** in the chart, then apply that departure time. The original demand stays fixed. Trace the same parcel again. It finishes 14 minutes early.
3. Select **Reset to reference**. After testing departure times, select **Test multiple delays**. Each row represents another possible inbound delay. Select a cell to inspect gains and losses, then export the matrix.
4. On the network screen, select **Madrid** under Hub performance. Open it in Build, then **Run design → Finish → Traffic**. Each parcel has the same random draw key it had in the full network. Use the local intake number from its journey to trace the floor events.

| Madrid schedule in the 75-minute delay scenario | On time | Late | No final handoff |
|---|---:|---:|---:|
| Current departure | 1,563 | 337 | 0 |
| 15 minutes later | 1,876 | 24 | 0 |
| 45 minutes later | 1,227 | 673 | 0 |

The best move depends on the objective. Across [70 timetable tests](docs/STRESS10.md), moving the departure 25 minutes later maximized the worst on-time count, yet cost 209 on-time handoffs in one case. Moving it 15 minutes later preserved every previously on-time parcel across the seven tested delays. Those delays have no assumed probabilities.

## Try a larger network

Choose **100k example** in Network. Four hubs share 40 departures. A feeder delay of 20 minutes strands 2,340 parcels. Moving the last departure 15 minutes later gives all 2,340 a connection. **Only 888 more finish on time.** The [benchmark](docs/SCALE10.md) checks original IDs, terminal times and every hub count for three schedules.

All published cases use synthetic data. These tests establish repeatability under the specified rules. They provide no estimate of a particular carrier’s performance.

## Questions you can test

| Decision | How to examine it |
|---|---|
| Can the same team clear a backlog? | Open the [staffing case](docs/TRIALS10.md) below the floor. A search moves one of ten workers from picking to packing. Across 12 new synthetic shifts, handoffs increase from 39,159 to 54,000. Review the time to handoff as well as the count. |
| Do two workstations compete for the same aisle? | Set **Facility & shift → Shared aisle spacing** above zero. Compare [crossing](examples/crossing.json) and [parallel](examples/parallel.json) layouts with equal travel distances. Inspect [reservation rules and limitations](docs/LANES10.md). |
| How close are predictions to actual work? | Open **Validate → Try two synthetic shifts**. Fit one service time on a training day. On the second day, mean absolute timing error falls from 107.8 s to 26.8 s, while status mismatches increase from two to four. [Reproduce both metrics](docs/FIELD10.md). |
| Where is a queue forming? | Stop a station and advance time. In **Forecast** inspect blocking, active work and staged transfers. **Traffic** counts completed trips through each aisle tile. A busy tile alone doesn’t prove a bottleneck. |

## Use your own operation

**[Run a private carrier pilot](docs/PILOT.md)** with a fixed intake manifest and independent final outcomes. The included four-parcel exercise shows how two incorrect predictions disappear in an apparently perfect total.

- **Warehouse** — Start with a [floor template](docs/CONFIG9.md) or a blank workflow. Move stations, set service times and resource pools, and route regular, flagged and heavy freight. Import anonymous arrivals with the two-column header `arrival_s,kind`.
- **Courier** — In **Network → Open / edit JSON**, use the [example](examples/network-demo.json) as a starting point. Enter the UTC start, hub time zones and operating windows, floor projects, arrival streams, scheduled legs, capacity, loading cutoffs, unloading times and promises. Select an individual departure for a change or cancellation.
- **Field check** — Gather one anonymous row per attempted intake, including failures. Use the [CSV format and separate training and check days](docs/FIELD10.md). For a real pilot, compare the model against measured outcomes before using recommendations. Review late, refused and stranded parcels by service as well as totals.

There is no sign-in, telemetry or upload service in the simulator. Projects and exports can contain private arrival rows and layouts. Use the offline copy for sensitive work, store exports privately and contribute only invented examples.

For data formats and limits, read the [network guide](docs/NETWORK10.md), [field validation guide](docs/FIELD10.md) and [command reference](docs/CLI10.md).

## Run from source

Node.js 22.2 or later. No third-party packages or installation step.

```sh
npm test
npm run benchmark
node kit/cli.js network @demo --stress West,Early
node kit/cli.js network examples/network-scale.json --trace 100000
node kit/cli.js optimize @ecommerce --extra-workers 0 --train 3 --runs 12
node kit/cli.js field @parcel --observed examples/observed-demo.csv --calibrate examples/observed-training.csv --station sort
```

The command-line `@demo` is the original timetable. The browser connection study adds the 75-minute inbound delay. Recreate the incident with the same JavaScript API used by the browser.

```js
const {network} = require('./main.js')
const plan = network.demo()
plan.legs.find(t => t.id === 'West').delay = 75
console.table(network.sweep(plan, 'Early'))
console.table(network.run(plan, {traceId: 764}).parcels[763].trace)
```

| Extend or verify | References |
|---|---|
| Program a layout and modify routing | [Project schema](project.schema.json) · [Editing API](kit/design.js) · [Pathfinding](docs/ROUTES9.md) |
| Run time forward and inspect events | [Engine](docs/ENGINE9.md) · [Aisles](docs/LANES10.md) · [Network](docs/NETWORK10.md) |
| Check results independently | [Floor audit](docs/CHECK9.md) · [Transfer audit](docs/CHECK10.md) · [Network scale checks](tools/network-benchmark.js) |
| Edit the interface | [3D renderer](docs/SCENE9.md) · [Traffic](docs/SCENE10.md) · [Page source](kit/page.html) · [Builder](build.js) |

## Scope

A run allows up to 100,000 original parcels, 64 hubs, 256 services and 512 departures. Each hub has one shift and an acyclic floor workflow with up to 64 stations. Separate visits to the same location need separate hub IDs. Processing stations use dedicated resources. Shared aisle reservations are optional. Tiles are schematic. Vehicle contact, physical clearance and worker ergonomics require separate engineering checks.

Network trips have fixed travel times and capacity measured in parcels. A service follows a declared route. Final handoff means the parcel reached the last modeled hub exit. Customs decisions, weight or cube limits, fleet availability, driver hours and doorstep delivery are outside this model. See [network assumptions](docs/NETWORK10.md) before interpreting results.

[Contributions](CONTRIBUTING.md) are welcome under the [MIT license](LICENSE).
