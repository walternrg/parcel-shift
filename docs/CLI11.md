# Follow an order from stock reservation to a departure

Run the commands from the repository root with Node.js 22.2 or newer. All inputs below are synthetic. Parcel Shift works offline with built-in Node modules. See [floor projects and batch runs](CLI9.md) and [paired trials, field validation and networks](CLI10.md) for the earlier workflows.

## Can every order pack on time and still arrive late?

Try these three commands before changing the floor.

```sh
node kit/cli.js fulfillment @demo
node kit/cli.js dispatch @demo
node kit/cli.js rescue @demo --project | node kit/cli.js dispatch -
```

The first command runs 270 orders through a four-aisle warehouse. The second books the resulting pack completion times onto two departures. The third advances one scheduled stock receipt, then tests the revised warehouse on the same departure plan.

| Synthetic shift | Receipt at minute 48 | Receipt at minute 36 |
|---|---:|---:|
| Packed by the warehouse deadline | 257 | 270 |
| Loaded on the first departure | 118 | 135 |
| Loaded on the relief departure | 135 | 135 |
| Packed with no departure left | 17 | 0 |
| Arrived by the downstream promise | 154 | 188 |
| Arrived late | 99 | 82 |

**Even after all 270 orders pack on time, 82 arrive late.** The original 17 stranded orders count separately from late arrivals. Here the customer promise is the warehouse deadline plus 65 minutes. Test that assumption and verify that an earlier receipt is feasible before applying any result to a site.

## Bring a shift and inspect the work

```sh
node kit/cli.js fulfillment @demo --project > floor.json
node kit/cli.js fulfillment floor.json --order-lines > orders.csv
node kit/cli.js fulfillment floor.json --opening-stock > opening.csv
node kit/cli.js fulfillment floor.json --orders orders.csv --inventory opening.csv --project > day.json
node kit/cli.js fulfillment day.json --set batch=4 --set packCapacity=16
node kit/cli.js fulfillment day.json --trace O085
node kit/cli.js fulfillment day.json --at-ms 300000
node kit/cli.js fulfillment day.json --stock
node kit/cli.js fulfillment day.json --routes > assignments.json
node kit/cli.js fulfillment day.json --csv > handoffs.csv
```

Use fresh filenames for redirection. The shell can truncate an existing file before the command runs. Replace the generated rows with anonymized data for your site. Follow the [order and stock CSV guide](WAVES11.md) for field rules. `--orders` replaces all orders. `--inventory` updates only listed SKUs. The [example JSON](../examples/fulfillment.json) also lets you edit bin locations, the depot, obstacles, breaks and scheduled receipts.

| Input or output | Meaning |
|---|---|
| `--order-lines` | Input CSV with columns `id,at_ms,due_ms,sku,units` |
| `--opening-stock` | Input CSV with columns `sku,stock` |
| `--csv` | One result per order with assignment, reservation, pick, pack and handoff times |
| `--stock` | Closing balances per SKU, including reservations, rejected receipts and work in progress |
| `--routes` | Worker tasks with start and end times, order IDs and paths in metre cells |
| `--at-ms N` | Stock, active tasks, worker positions and totals at elapsed millisecond N, from opening to closing inclusive |
| `--trace ID` | Events for one case-sensitive order ID, including the walks for its batch |

Each `--set` changes one field. Repeat it for different fields. Use `minutes` for shift length, `pickers` and `packers` for headcounts, `speed` for metres per second, `pickSeconds` per unit, `packSeconds` per order, `batch` for orders per cart, `cartUnits` for units per cart and `packCapacity` for orders at packing. These settings apply to one invocation. Add `--project` to save the revised input.

`fulfillment`, `rescue` and `dispatch` share these inputs. Use `--seed` with `@demo` to vary synthetic demand. A project file or `--orders` already fixes demand. All event times in fulfillment inputs use integer milliseconds since opening. Keep release times, receipts and breaks inside the shift.

## Test one receipt against the same orders

```sh
node kit/cli.js rescue @demo --trace O085 --minutes 15
node kit/cli.js rescue @demo --trace O085 --csv > receipt-times.csv
node kit/cli.js rescue @demo --project > earlier.json
node kit/cli.js fulfillment earlier.json --trace O085
```

The default target is the earliest missed deadline. Use `--trace ID` to select an order with a release shortage and a later scheduled receipt. The study tests one-minute steps up to `--minutes` (1–120, default 30). `--csv` exports one row per candidate. `--project` exports the selected fulfillment project.

The example preserves every previously on-time order, yet one completed order finishes 242.448 seconds later. Check `worstDelayMs` and queue pressure alongside gains. See [receipt selection and limits](RESCUE11.md).

## Select a layout on one shift and test it on a second

```sh
node kit/cli.js slotting @demo --training > training.json
node kit/cli.js slotting @demo --holdout > holdout.json
node kit/cli.js slotting training.json --evaluate holdout.json
node kit/cli.js slotting training.json --evaluate holdout.json --csv > paired.csv
node kit/cli.js slotting training.json --evaluate holdout.json --project | node kit/cli.js fulfillment -
```

The demo uses seeds 1702 and 1703. Provide separate demand on a matching floor. The search fixes the design using the first shift. It then runs both designs on identical second-shift orders. The selected example saves 4,516 metres and gains five on-time orders on that day. Its 95th percentile flow time increases by 23.122 seconds.

Use `--limit`, `--max-batch` and `--max-swaps` to bound the search. Optional `--miss-cost`, `--swap-cost` and `--hourly` add cost estimates in one currency. The ranking uses operational measures. The study reports walking time value separately from estimated misses and moves. Read [the search and tradeoffs](SLOTTING11.md) before interpreting estimates. Keep a fresh evaluation day if you change settings after viewing a result.

## Test a departure change

```sh
node kit/cli.js dispatch @demo --project > departures.json
node kit/cli.js dispatch @demo --plan departures.json --departures
node kit/cli.js dispatch @demo --plan departures.json --trace O001
node kit/cli.js dispatch @demo --plan departures.json --csv > bookings.csv
node -e "console.log(JSON.stringify({depart:65}))" > later.json
node kit/cli.js dispatch @demo --plan departures.json --compare later.json
```

The partial proposal in `later.json` changes the primary departure to minute 65 and inherits the remaining plan settings. Use whole elapsed minutes for `depart` and `reliefDepart`, minutes for the cutoff lead (`cutoff`), transit (`minutes`) and promise extension (`promiseMinutes`), and order counts for `capacity` and `reliefCapacity`. Set relief capacity to zero to disable the second departure. Comparisons keep the promise extension fixed.

`--departures` tries feasible departures up to 15 minutes earlier or later, every five minutes. In the demo, delaying the first departure from minute 60 to 65 gains 34 on-time arrivals and loses four. A net improvement can still hurt individual orders. Export both booking files to inspect those IDs.

## Audit a parcel record

```sh
node kit/cli.js custody @demo --project > record.json
node kit/cli.js custody record.json
node kit/cli.js custody record.json --through 10 --trace PK-102
node kit/cli.js custody @corrected --trace PK-102
node kit/cli.js custody record.json --csv > audit.csv
```

The [example manifest](../examples/custody.json) contains eight expected parcels and 41 observations. The summary reports two on time, one late, three held and two pending. `--through N` considers only the first N receipts in input order, then reconciles those observations by event time. With zero receipts every parcel is pending. `@corrected` adds a synthetic second attempt after review. The original observations remain in the trace.

For a batch check, `node kit/cli.js custody record.json --strict` exits with status 1 if any parcel lacks an on-time confirmation or if conflicting records exist. The example intentionally fails this check. A clean result depends on evidence quality. The tool cannot verify that a physical scan actually occurred.

## Check weight and volume across a network

```sh
node kit/cli.js network @cargo --project > cargo.json
node kit/cli.js network cargo.json
node kit/cli.js network cargo.json --manifest Van > van.csv
node kit/cli.js network cargo.json --trace 3
```

Use the [cargo network example](../examples/cargo.json) for connected hubs with parcel dimensions. A 12-slot van reaches 100,000 grams and 1,000,000 cubic centimetres with five parcels aboard. Three miss that van for weight, volume or both. The manifest includes each loading decision, remaining capacity and final status after any onward service. Limits use summed weight and volume. A physical load still needs a feasible arrangement.

## Running from a script

- Use one output mode at a time. Summary JSON omits individual orders and raw scans. Project exports, traces, snapshots, routes and CSV files can expose operational data. Use anonymous IDs throughout, including filenames and error logs.
- For a file argument, `-` reads standard input. Only one input may use it per command. Standard output contains the requested result. Invalid input gives an error on standard error, status 1 and no partial report.
- JSON inputs are limited to 64,000,000 bytes each, except custody records at 256,000,000 bytes. Order and inventory CSV limits are 6,000,000 and 64,000 ASCII characters respectively, plus an optional UTF-8 byte order mark. Parsing and simulation run in memory.
- Save the current `node kit/cli.js --version`, inputs and exact settings for each comparison. Simulated shifts illustrate model behavior. Validate timing, physical constraints and service commitments against independent site records before making operational changes.
