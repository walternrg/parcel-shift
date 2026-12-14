# Test warehouse decisions from a terminal

Start in the source folder with Node.js 22.2 or newer. No installation or network service is needed. Every command writes its result to standard output. Use a new filename when redirecting output and keep operational data private.

```sh
node kit/cli.js --help
node kit/cli.js list
node kit/cli.js validate @ecommerce
```

Use a built-in plan such as `@parcel`, your own project JSON, or `-` for standard input. One input per command can come from standard input. The [existing command reference](CLI9.md) covers starting a floor from scratch, editing routes, importing a two-column arrival feed, scheduling stops and verifying reports.

## Which staffing change survives a different shift?

```sh
node kit/cli.js optimize @ecommerce --extra-workers 0 --train 3 --runs 12 --limit 12
```

The search tests the existing plan and a set of alternatives. It ranks options on three synthetic shifts and locks the winner before running both plans on twelve more. On the included order fulfillment example, it moves one person from picking to packing line A. The modeled crew stays at ten.

| Evaluation on seeds 1705–1716 | Current | Selected |
|---|---:|---:|
| Handoffs across 12 shifts | 39,159 | 54,000 |
| Lowest single-shift handoffs | 3,217 | 4,500 |
| Average of the shifts’ 95th-percentile handoff times | 26.91 min | 4.81 min |

These are synthetic outcomes. In particular, the model assumes the transferred worker can staff the new station. Check required training, coverage and actual operating times before trying a transfer.

Export the selected design, then independently repeat the evaluation. The exported project keeps its original starting seed. The first evaluation seed follows the final training seed.

```sh
node kit/cli.js optimize @ecommerce --project > selected.json
node kit/cli.js trials @ecommerce --compare selected.json --seed 1705 --runs 12 --csv
```

To try your own routing change, modify only the proposed design. The example changes packing line A's relative weight from 3 to 1. Line B keeps its weight of 2.

```sh
node kit/cli.js trials @ecommerce --change pick.to.packA.any=1 --seed 1705 --runs 12
```

| Option | Effect |
|---|---|
| `--seed N` | Choose the first seed. The remaining seeds increase by one up to 4,294,967,295. |
| `--runs N` | Evaluate 2–128 paired shifts. The default is 12. For a search, these exclude the training shifts. |
| `--train N` | Rank each design on 1–16 prior shifts in `optimize`. The default is 3. |
| `--limit N` | Cap the alternatives in `optimize` at 1–64. The default is 12. The baseline always participates. |
| `--extra-workers N` | Allow 0–8 extra workers in `optimize`. The default is 0. Reassignments and eligible branch splits remain available. |
| `--set FIELD=VALUE` | Apply a shared setting, such as `--set laneGap=1.5`. Repeat for additional settings. |
| `--change FIELD=VALUE` | Change only the alternative in `trials`. Repeat as needed, or supply `--compare PLAN` instead. |
| `--feed FILE` | Use the same two-column arrivals in every run. Keep shift length and arrival rows consistent across plans. |
| `--csv` | Write one row per evaluation seed. Omits the training results. |
| `--project` | Write the selected project from `optimize`, including any imported feed. Use separately from `--csv`. |

The JSON report includes training seeds and rankings where applicable. `reference`, `proposal` and `delta` summarize evaluation shifts. Deltas are proposal minus reference. `interval` gives the observed minimum and maximum handoff differences. It carries no statistical coverage guarantee. `gained` and `lost` count individual handoffs that changed sides across all evaluation runs. `byKind` breaks this down by class. A missing handoff time appears as JSON `null` or a blank CSV cell.

A fixed feed repeats the same arrival day while seeds can still change travel choices and service times. Additional simulation seeds cannot replace observations from another day. See [paired trials](TRIALS10.md) for the search strategy and limits.

## Test aisle constraints

```sh
node kit/cli.js batch examples/crossing.json --compare examples/parallel.json --runs 1
node kit/cli.js trace examples/crossing.json 2
node kit/cli.js trials @minimal --set volume=1000 --change laneGap=30 --runs 2 --csv
```

Compare the shared aisle with two independent paths for the same 80 arrivals. Only 13 parcels reach the exits on the shared plan. All 80 reach them on the parallel plan. Trace parcel 2 to see where it waits for a reservation.

The last command uses a 30-second spacing as a deliberate stress test. `laneGap` accepts 0–60 seconds with up to three decimal places. Zero restores unrestricted transfers. A positive value reserves shared tiles and links for at least the time needed to cross one metre. Check refusals, unfinished work and handoff times together. With fewer successful handoffs, the measured time among those completions can fall even when throughput suffers. See [shared aisles](LANES10.md).

## Check projections against observed work

Each row represents one original in order of arrival, including refused and unfinished arrivals. Supply seconds since the start of the shift, with up to three decimal places. A refusal at intake ends immediately. Leave the final cell blank for unfinished work.

```csv
arrival_s,kind,status,end_s
0,regular,handoff,23.4
1.5,heavy,refuse,1.5
10,flag,unfinished,
```

Use the two synthetic shift files to try these commands. For real records remove identifying fields, retain the ordering of tied arrivals and provide a complete shift. Times must fit inside the configured duration.

```sh
node kit/cli.js field @parcel --observed examples/observed-demo.csv --interval 30
node kit/cli.js field @parcel --observed examples/observed-demo.csv --calibrate examples/observed-training.csv --station sort
```

The first command compares predicted handoffs with recorded handoffs in 30-minute bins. `--interval` accepts 1–1,440 minutes and defaults to 15. Check `firstDrift` and `peakDrift` to find where cumulative handoff counts diverge. `matched.biasMs` is the mean signed error in milliseconds for originals handed off in both records. Negative values mean an early prediction.

The second command fits one process time using the training file and reports both designs on the separate observed file. In this example, the sorter setting changes from 8 to 10.5 seconds. Mean absolute timing error among matched handoffs falls from 107.82 to 26.80 seconds. Status agreement also falls from 1,998 to 1,996 out of 2,000. Check the two measures together. See [field validation](FIELD10.md) for scoring and the limitations of a single fitted parameter.

To test a change on the same arrivals, export the observed day as a runnable project. Only arrival times and parcel classes carry over from its CSV. With both calibration options set, the exported plan also uses the fitted service time. Inspect the held-out results before adopting it.

```sh
node kit/cli.js field @parcel --observed examples/observed-demo.csv --project > observed-plan.json
node kit/cli.js trials observed-plan.json --change sort.seconds=10.5 --runs 8
```

The `outcomes` command generates **simulated** rows for testing data pipelines. With the same model, seed and rows, a self-check can produce zero error. It cannot establish real-world accuracy.

```sh
node kit/cli.js outcomes @minimal | node kit/cli.js field @minimal --observed -
node kit/cli.js outcomes @minimal --stop work,300,600 > simulated-stop.csv
```

Arrival and outcome CSVs omit any optional JSON `feed[].key`. Importing either format assigns draws by row order. Keep project JSON to preserve custom draw keys. The CLI accepts up to 100,000 rows and 8,000,000 bytes per CSV. The `field` command always takes its demand from `--observed` and replaces any feed in the project.

## Follow a parcel across hubs

```sh
node kit/cli.js network @demo
node kit/cli.js network @demo --trace 1
node kit/cli.js network @demo --csv > simulated-network.csv
node kit/cli.js network @demo --project > my-network.json
node kit/cli.js network @demo --compare my-network.json
```

The network command reads a [network scenario](NETWORK10.md). With no output option it summarizes the network. Use `--trace` for one original by its one-based ID or `--csv` for outcomes across the network. An unedited copy provides a control. Choose one output option per invocation.

Try a 75-minute transport delay on the leg called `West` and then move the scheduled departure of `Early` in five-minute steps. The transport delay keeps the original booking cutoff. Rescheduling the connection also moves its cutoff.

```sh
node -e "const n=require('./examples/network-demo.json'); n.legs.find(t=>t.id==='West').delay=75; console.log(JSON.stringify(n))" > delayed.json
node kit/cli.js network @demo --compare delayed.json
node kit/cli.js network delayed.json --sweep Early
```

In this synthetic scenario, moving the connection 15 minutes later raises on-time handoffs from 1,563 to 1,876. Moving it 45 minutes later drops them to 1,227. Compare `gained` and `lost` across departures before interpreting the net change.

Test a single timetable against several possible delays with the same demand.

```sh
node kit/cli.js network @demo --stress West,Early
```

The first ID is the inbound departure. The second is its connection. The command replaces the inbound delay with 0, 30, 45, 60, 75, 90 and 105 minutes in turn. It tests up to ten departure changes for each delay. `best` maximizes the lowest on-time count across these cases. In the demo, moving the connection 25 minutes later improves the worst case from 902 to 1,453 on time. This choice also loses 191 when the inbound departure is punctual. Inspect the individual `rows` before making a decision. The delay cases have no assigned probabilities.

For a larger reproducible workload, see the [100,000-parcel network benchmark](SCALE10.md).

To inspect one hub on the 3D floor, export its actual simulated intake as a facility project. Open it in the browser app or pipe it directly into a single-site command. Draw keys preserve each network parcel's identity when the local intake order changes.

```sh
node kit/cli.js network @demo --hub MAD > madrid.json
node kit/cli.js network @demo --hub MAD | node kit/cli.js run - --report | node kit/cli.js verify -
```

## Repeat the checks

```sh
node --test test/cli9.test.js test/cli10.test.js
```

The CLI returns exit code 1 and a diagnostic on standard error when an input fails validation. Keep model inputs and exported projects in a private working directory, especially when they contain actual arrival patterns, service timings or facility layouts.
