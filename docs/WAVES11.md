# Import order lines and opening inventory

Use a fulfillment project for the floor, SKU locations, stock receipts, work rules and staffing. Replace the orders, update selected opening quantities, or do both. The importer checks each file locally and returns a fresh project only after validation.

## Try a complete round trip

```sh
node kit/cli.js fulfillment @demo --order-lines > lines.csv
node kit/cli.js fulfillment @demo --opening-stock > stock.csv
node kit/cli.js fulfillment @demo --orders lines.csv --inventory stock.csv --project > shift.json
node kit/cli.js fulfillment shift.json
node kit/cli.js fulfillment shift.json --stock
```

The first two commands export inputs. The last command inspects the simulated ending balances. Keep original text files and IDs intact. Spreadsheet software can strip leading zeros from identifiers.

## Order lines

```csv
id,at_ms,due_ms,sku,units
A001,0,900000,S05,2
A001,0,900000,S20,1
B002,15000,600000,S04,1
```

Order A001 releases at shift start with three units and a deadline 15 minutes later. Order B002 releases 15 seconds into the shift. Every time is a whole number of milliseconds since this shift started. The deadline can be as late as 30 days from shift start. Convert local timestamps to elapsed time before importing.

- The file replaces all orders. Use one row per order and SKU. Keep `at_ms` and `due_ms` identical for all rows of the same ID. Combine duplicate SKU lines before import.
- Orders sort by release. At ties, the first appearance of each ID determines order. Lines for a given order retain their input order even when interleaved.
- Supply 1–10,000 orders, at most 20 distinct SKUs per order and up to 50,000 lines total. Each line needs positive whole units. The entire basket must fit a cart. Release times must fall within the shift, with deadlines at or after release.

## Opening inventory

```csv
sku,stock
S05,90
S20,0
```

Each listed SKU replaces its opening stock. Zero empties the bin. Omitted SKUs keep their original amounts. Supply at most one row per SKU, with whole stock between zero and bin capacity. The floor accepts up to 256 SKU locations. Both CSV files require existing SKU codes.

Receipts retain their original times, SKUs and quantities. More opening stock can leave less room for a later receipt. Check the simulated rejected units and ending ledger with `--stock`. Supplying only `--inventory` keeps the original demand, and supplying only `--orders` keeps the original stock.

## File format and privacy

Use the exact headers above in the shown order. Use plain ASCII with optional initial UTF-8 byte order mark. CRLF, CR and LF line endings and double quotes around individual cells are accepted. Remove empty rows and extra columns. IDs and SKU codes use 1–24 letters or digits, hyphens and underscores, starting with a letter or digit. Use anonymous codes. Names, addresses, embedded commas and multiline cells have no place in these files.

The order file accepts up to 6,000,000 characters and the stock file up to 64,000. A failed import leaves the input project untouched. CSV and project exports contain order IDs or inventory. Review them before sharing.

## JavaScript

```js
const { fulfillment, waves, slotting } = require('./main.js')
const floor = fulfillment.demo(1702)
const shift = waves.read(floor, waves.orders(floor), waves.stock(floor))
const next = waves.read(floor, waves.orders(fulfillment.demo(1703)))
const study = slotting.run(shift, next)
console.log(study.decision, study.delta.onTime)
```

Use `waves.read(floor, undefined, stockText)` for inventory alone. The browser API is `ShiftWaves`. See [slotting studies](SLOTTING11.md), [the importer](../kit/waves.js) and [round-trip tests](../test/waves11.test.js).
