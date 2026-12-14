# Run your own facility from a terminal

Use Node.js from the root of the source package. All commands run locally, use built-in modules and write results to standard output. You can inspect a result before redirecting it to a file. Use a fresh output name when you redirect. A shell can truncate an existing file before a command runs.

## Start with a working project

```sh
node kit/cli.js list
node kit/cli.js template minimal > my-floor.json
node kit/cli.js validate my-floor.json
node kit/cli.js run my-floor.json
```

The starter has one processing station called `work` between an entry and an exit. The validation output lists stable IDs, station names and the shortest route distances in metres. Use the IDs in commands even if you rename the stations.

Try a larger workload and a second person at the workbench. These commands preserve the original file and put the alternative in its own reusable JSON project.

```sh
node kit/cli.js configure my-floor.json --set volume=1000 --set work.servers=2 > two-people.json
node kit/cli.js run two-people.json --seed 1
node kit/cli.js trace two-people.json 1 --seed 1
```

You can also edit the JSON directly. Add stations, set destinations and define routes for each parcel class in the project file. The [starter projects](../examples/minimal.json) and [JSON Schema](../project.schema.json) show the available fields. The CLI checks the graph and physical routes before running. A geometrically valid route does not certify an equipment installation.

## Compare alternatives using identical arrivals

```sh
node kit/cli.js batch @minimal --runs 3 --seed 1 --set volume=1000 --change work.servers=2
```

For the bundled four-hour workbench, the paired runs return the following synthetic results.

| Seed | Handed off with one server | Handed off with two | Gained IDs | Lost IDs |
|---|---:|---:|---:|---:|
| 1 | 852 | 999 | 147 | 0 |
| 2 | 840 | 998 | 158 | 0 |
| 3 | 843 | 999 | 156 | 0 |

To test a different layout or equipment mix, compare two complete projects. Supply the same workload to both. A set of anonymous CSV arrivals also works.

```sh
node kit/cli.js batch my-floor.json --set volume=1000 --compare two-people.json --runs 20 > comparison.csv
```

- Each row uses one seed in both designs. The first seed comes from the baseline or `--seed`. The other project's seed is ignored. Later rows increase the seed by one without wrapping.
- `--set` applies to both projects. `--change` modifies only the comparison copy of the baseline. Use either `--change` or `--compare`.
- Both projects must use the same duration and volume. Generated demand must also match on timing pattern and class mix. Explicit feeds must match row for row. A shared `--feed` replaces the arrivals in both projects.
- `offered` equals `handed + refused + pending`. Pending parcels were accepted but had yet to reach an exit when the shift ended. The alternate values have the prefix `alt_`.
- `gained_ids` counts originals handed off only by the alternative. `lost_ids` counts those handed off only by the baseline. The difference is `net_handed`. A positive net result can conceal newly missed originals.
- `mean_flow_s` is elapsed time from offer to exit among completed originals, blank when there are none. `transport_m` is total modeled parcel movement, including partial trips at the cutoff. Both values are rounded to three decimal places.

## Use observed arrivals

Create a UTF-8 file named `arrivals.csv`. Supply only two columns. Remove tracking numbers, addresses, names and other identifying fields.

```csv
arrival_s,kind
0,regular
0.500,heavy
2,flag
```

The first column contains elapsed seconds since shift start, with up to three decimal places. Use ascending times, allowing ties. Rows with the same timestamp keep their order. The first parcel has ID 1. Exact cutoff arrivals are included. The supported classes are `regular`, `flag` and `heavy`. Choose a single class per original and define the meaning of each branch in your workflow.

```sh
node kit/cli.js configure @minimal --feed arrivals.csv --set work.servers=2 --set work.variation=0 > observed.json
node kit/cli.js trace observed.json 1 --stop work,10,25
```

Parcel 1 reaches the workbench at 3 seconds. Its 17 seconds of service include 7 seconds before the interruption and 10 after the station resumes. Service finishes at 35 seconds, then the two-metre trip to the exit takes another 2 seconds. The trace shows the handoff at 37,000 ms.

The CSV reader permits 1–100,000 records, a UTF-8 byte order mark, simple quoted cells and common line endings. The CLI limits a CSV to 8,000,000 bytes. A feed replaces the plan's volume, arrival timing and parcel classes. A new seed with the same feed can still change service time variation and weighted routing. Reusing one measured feed across many seeds does not create additional days of site observations.

To preserve a generated schedule, export every original, including arrivals that would be refused.

```sh
node kit/cli.js arrivals @forwarding --seed 17 > demand.csv
node kit/cli.js run @forwarding --seed 17 --feed demand.csv
```

The browser and CLI share [the CSV implementation](../kit/arrivals.js). Its JavaScript methods are `parse(text, minutes)` and `stringify(rows, minutes)`. The internal row shape is `{at: 500, kind: "heavy"}` with the time in milliseconds.

## Save and verify a run

```sh
node kit/cli.js run observed.json --stop work,10,25 --report > shift.json
node kit/cli.js verify shift.json
node --test test/cli9.test.js
```

A summary contains counts, transfer distances, station utilization and control history. A full report also contains project settings, any imported arrivals and the routed paths. Keep reports with real operating data private. The verifier applies the independent checks and reconstructs the report from its configuration, commands and clock. Matching output shows internal consistency and reproducibility within this model. It cannot establish the origin of an input file or the accuracy of a real forecast.

## Reference

Use `node kit/cli.js --help` for a short command list. Wherever a project path is accepted, use a file, an embedded template name prefixed with `@`, or `-` to read standard input. Only one input can consume standard input. A failed command sends a diagnostic to standard error and returns exit code 1.

| Option | Effect |
|---|---|
| `--seed N` | Choose 0 through 4,294,967,295. In a batch this is the first seed. |
| `--feed FILE` | Replace arrivals with a CSV. |
| `--set FIELD=VALUE` | Change `width`, `depth`, `minutes`, `volume`, `speed`, `flagPct`, `heavyPct` or `pattern`. The timing pattern is `even`, `waves` or `front`. A fixed feed controls its own volume, pattern and class mix. |
| `--set ID.FIELD=VALUE` | Move a station with integer `x` and `y`. For processes set `servers`, `capacity`, `seconds`, `variation` or `machine`. A machine flag alone does not change service speed. |
| `--stop ID,FROM_S,TO_S` | Stop every server at a process station over a time interval in seconds. Applies to run, trace and batch. Events exactly at the command timestamp occur before the command. An interval ending at cutoff leaves the station stopped. |
| `--report` | Include the full independently checked report in run output. |
| `--runs N` | Simulate 1–1,000 consecutive seeds in batch mode. Default 10. |
| `--compare PLAN` | Add a matched alternative project to a batch. |
| `--change FIELD=VALUE` | Use an override on a comparison copy of the baseline. Accepts the same fields as `--set`. |

Repeat `--set`, `--change` or `--stop` where appropriate. Stops for the same station cannot overlap. Project files must already satisfy the configuration format before overrides. Width and depth are in whole metres, transport speed in metres per second, service duration in seconds and service variation in percent. The process capacity includes occupied service positions and reservations for incoming parcels.


## Reroute orders or add a packer?

In the order fulfillment template, packing line A starts with one server and line B with two. After picking, heavy orders follow a dedicated rule. The remaining orders are randomly assigned to A and B in a 3 to 2 ratio. Test reducing A's weight to 1, then test adding a second packer to A while retaining the original routing.

```sh
node kit/cli.js batch @ecommerce --seed 920001 --runs 64 --change pick.to.packA.any=1 > reroute.csv
node kit/cli.js batch @ecommerce --seed 920001 --runs 64 --change packA.servers=2 > extra-packer.csv
```

| Design | Handoffs across 64 shifts | Mean time on floor among completed orders | Mean parcel travel per shift |
|---|---:|---:|---:|
| Split orders 1 to 2 between A and B | 288,000 | 240.56 s | 209.32 km |
| Add one server at A, keep the 3 to 2 split | 288,000 | 143.59 s | 213.81 km |

The baseline handled 208,101 of 288,000 offers. Each alternative recovered the same 79,899 missing originals. Rerouting reached the same cutoff count with existing modeled staffing. The additional packer reduced mean flow time by about 97 seconds. Reproduce these synthetic results on your own equipment timings and demand before drawing a staffing conclusion. There are no scheduled stops in these two commands.

Use `ID.to.DEST.CLASS=WEIGHT` with `--set` or `--change`. The class identifies a specific outgoing rule, one of `regular`, `flag`, `heavy` or `any`. A class-specific match takes precedence over `any`. Weights are positive integers from 1 to 1,000. The command requires exactly one matching rule. Edit the project JSON to add, remove or disambiguate branches.

