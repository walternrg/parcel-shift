# Import one warehouse shift

[Download the synthetic example](../examples/shift-manifest.csv). Its 12 rows include a 50 g mailer, a 340 kg pallet and two identical 12 kg cartons. The first two cartons arrive together. The second has `review=1`, so it goes to the **manual exception bench** even when the conveyor can carry it.

Start with one row per handling unit. Include every arrival, including freight the line cannot accept. Use a separate anonymous reference for each unit and keep rows in arrival order. Simultaneous arrivals retain their file order. The default shift lasts 480 minutes. The example fits any shift of at least five minutes.

```csv
ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
DEMO-01,0,60,12,600,380,320,0
DEMO-02,0,90,12,600,380,320,1
DEMO-03,0.125,120,0.05,245,160,14,0
```

## Fields

| CSV column | Meaning | JavaScript property |
|---|---|---|
| `ref` | Unique, case-sensitive anonymous key. Use 1–40 ASCII letters, digits, hyphens or underscores. Start with a letter or digit. | `ref` string |
| `arrival_s` | Seconds since shift start when the unit becomes available. Zero and the exact shift end are allowed. | `at` integer milliseconds |
| `due_s` | Deadline in seconds since the same shift start. It must fall between arrival and shift end, inclusive. | `due` integer milliseconds |
| `kg` | Gross mass, including packaging, from 0.001 through 1,000,000 kg. | `mass` kilograms |
| `length_mm` | Base dimension along travel. | `length` metres |
| `width_mm` | Base dimension across travel. | `width` metres |
| `height_mm` | Vertical dimension in the intended orientation. | `height` metres |
| `review` | `1` always sends the unit to the dedicated manual exception bench. `0` leaves the equipment and routing checks in force. | `review` boolean |

Use whole millimetres from 1 through 1,000,000 per dimension. The broad input limits keep unusual freight visible in the workload. They do not establish operating limits. A unit can pass file validation and still fail [machine eligibility](MACHINE14.md). Manual routing records exception work. For a pallet it makes no claim that someone can lift it or that a specific handling aid is available.

## Prepare the file

1. Replace tracking numbers with fresh keys such as `DEMO-01`. Keep any key mapping private. Omit customer information and free text. Import the reference column as text in spreadsheets to preserve leading zeroes.
2. Use the exact header above. Enter unsigned decimal seconds and kilograms with up to three decimal places and a period as the decimal separator. Avoid thousands separators, units, spaces, formulas and scientific notation.
3. Save 1–100,000 data rows as comma-separated printable ASCII, up to 16,000,000 characters. An initial UTF-8 byte-order mark is optional. LF, CRLF and CR line endings are accepted. A single pair of double quotes may wrap a cell. Blank lines, embedded commas and multiline fields are rejected.
4. Check the selected shift length, a whole number of minutes from 1 through 1,440. An invalid row rejects the import. Row errors identify the location and rule without repeating the cell contents.

Save working copies under a private location such as `local/`. The checked-in example is synthetic and excluded from the repository's general CSV ignore rule. Keep private manifests and exported references out of public issues and commits.

## Use the parser

From the repository root, run the following in Node.js. The browser module exposes the same methods as `ShiftInput`.

```js
const fs = require('node:fs')
const input = require('./kit/shift-input.js')
const file = fs.readFileSync('examples/shift-manifest.csv', 'utf8')
const rows = input.parse(file, 480)
const copy = input.validate(rows, 480)
const csv = input.stringify(copy, 480)
console.log(rows.length, rows.filter(row => row.review).length) // 12, 2
```

Both `parse` and `validate` return fresh rows in the supplied order. Pass exactly the eight JavaScript properties listed above. Use whole milliseconds, whole grams expressed in kilograms and whole millimetres expressed in metres. `stringify` validates before writing and returns a canonical CSV string ending in a newline. Formatting such as quotes and trailing decimal zeroes can change while the values stay the same.

Run `node --test test/shift-input15.test.js` to check the example, timing and precision boundaries, invalid inputs, full-size round trips and browser parity.
