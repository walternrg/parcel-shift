# Compare the trip to the shipping bay

Run these commands from the repository root with Node.js 22.2 or newer. The command uses local files and writes one result to standard output. No package installation is needed.

```sh
node tools/cart.js
node tools/cart.js --help
```

The example assumes no scheduled operator break and uses an eight-hour floor shift with four people at the benches and **one additional cart operator**. The roller line’s handling time is split between intake and dispatch. A shipment meets its deadline when it finishes unloading at the bay. Returning the empty cart consumes time before the next trip.

| Synthetic result | Current, 12 m | Trial, 5 m |
| --- | ---: | ---: |
| On time | 1,110 | 1,995 |
| Late | 523 | 5 |
| Unfinished | 367 | 0 |
| Peak staging queue | 12 | 12 |

Both runs use the same 2,000 references and promises. A shorter route gains 885 deadlines and loses none. In the current run, 355 unfinished items are upstream and 12 are waiting for the cart. The trial still finishes five items late. The distances, times, staffing and load mix are examples. Check that a proposed route and its handling equipment work on site.

## Use a local shift

```sh
node tools/cart.js --manifest examples/shift-manifest.csv
node tools/shift.js returns --export plan | node tools/cart.js --plan -
```

- `--plan FILE.json` accepts a complete Shift planner settings file. Without it, the command uses the staffed example. The regular parcel preset in `tools/shift.js` has a different staffing arrangement.
- `--manifest FILE.csv` supplies [anonymous arrivals](SHIFT-INPUT15.md) in file order. Without it, the shift settings generate synthetic demand. A true `grouped` flag means roller timing used grouped profiles. The cart uses the original dimensions and mass.
- `--cart FILE.json` sets the current equipment and route. Supply only the fields to change or use the full settings saved with `--export cart`.
- `--trial FILE.json` applies changes to the current cart. Omitting this option sets the trial distance to 5 m. Supplying `{}` keeps both carts identical. Supplying only `{"batch":1}` tests one item at a time at the current distance.
- `--observations FILE.csv` adds [travel-time calibration](CART-FIELD16.md) to a summary or report. The tool estimates a speed cap on `fit` rows and measures errors on separate `check` rows. Both shift simulations keep the entered speeds. Calibration alone cannot validate the staffing or queue model.

Use `-` in place of one file to read from standard input. The commands below test a longer route, give the operator in both scenarios the same 15-minute break at minute 180, then check the sample observations with the original equipment. A cart already in motion completes its trip before the break begins.

```sh
printf '%s\n' '{"distance":18,"spaces":8}' | node tools/cart.js --trial -
printf '%s\n' '{"breakAt":180,"pause":15}' | node tools/cart.js --cart -
node tools/cart.js --observations examples/cart-observations.csv
```

## Save the result you need

| `--export` | Contents |
| --- | --- |
| `summary` | Default JSON with both cart settings, staffing, aggregate counts, gained and lost deadlines, and optional calibration |
| `cart` | Current cart settings as JSON, suitable for `--cart` |
| `changes` | One CSV row per original reference with dispatch release, trip index, bay arrival after unloading, status and deadline change |
| `report` | JSON with both full floor and cart histories, gain and loss lists, and optional calibration |

Both simulations must pass the [independent check](CART-CHECK16.md) before export. On failure the command exits with status 1 and writes a diagnostic to standard error. Keep `changes` and `report` private. They include every item reference. CSV times are in seconds from shift start. Trip numbers start at one in the CSV and zero in the full JSON report. A blank time means that event did not occur by cutoff. In full reports, timestamps are in milliseconds. The final trip can include planned times beyond cutoff. Use item completion times for actual simulated deliveries.

```sh
node tools/cart.js --export cart
node tools/cart.js --manifest examples/shift-manifest.csv --export changes
node --test test/cart-cli16.test.js
```

The [cart motion notes](CART-MOTION16.md) cover force, braking and units. For a site comparison, measure the route and verify the operator, queue space and source of the handling time before interpreting the counts.
