# Parcel custody and scan reconciliation

[Open the review desk](index.html#custody) to check an expected manifest against observations from scales, label stations and outlet readers. One parcel can earn at most one confirmation. Reprinting a label earns none. The review runs separately from simulated floor handoffs.

## Try a bad read

1. Open **Scan audit**. PK-102 has body BIN-22 and should leave through Hill. The independent reader saw PK-999. Printing another copy left the hold in place.
2. Choose **Simulate rework**. A new inspection cites the failed event. Five more observations establish a fresh capture, authorization, applied revision 2, independent read and correct outlet. The original failure stays in the trace.
3. Return to the original example. Set **Through receipt** to 24 and choose **Go**. The outlet arrived before the read for PK-105. Step once to insert the delayed observation in event time. The physical exit was 1 ms late.
4. Go to 30, then step to 31. The same event ID now appears with two different timestamps. PK-106 loses confirmation until the source records are reconciled.

| [Synthetic log](../examples/custody.json) | Receipts | Confirmed | On time | Late | Pending | Unsafe and held |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | 41 | 3 | 2 | 1 | 2 | 3 |
| After PK-102 rework | 47 | 4 | 3 | 1 | 2 | 2 |

Confirmed includes both on-time and late exits. Pending means evidence is incomplete without a detected contradiction. A held parcel has conflicting or failed evidence. These three groups always sum to the manifest size. A hold calls for review of the record. It cannot establish whether a physical parcel is safe or unsafe.

## Use a scanner or import a shift

- Prepare anonymous aliases for every identifier. Keep the parcel ID separate from a stable physical body tag such as a fixture tag. An outlet code should identify the observed physical destination. Deriving it from the expected routing table would defeat the check.
- Choose **Load JSON** to paste a document or open a file up to 16 MB. Selecting a valid file replaces the local session immediately. Invalid documents leave the previous log intact. Browser inputs stay in memory until reload or replacement.
- Scan a body or parcel alias into the lookup field using a keyboard scanner that sends Enter. Matching is exact and case-sensitive. Ambiguity blocks new evidence until you select a parcel from **Manifest** or scan a unique code. Filter the manifest by status to review exceptions.
- At the latest receipt choose **Add observation**. Enter the actual event ID, body, device, elapsed time and evidence. Enter advances focus. **Record observation** appends the row and recomputes the decision. For practice, find BIN-24 and log outlet event Exit42 from Gate3 at 90000 ms, body BIN-24, label PK-104, revision 1 and route Hill. A deadline match is on time.
- Imported logs never get an automatic repair. To retry a local failure, inspect the body and submit a valid reset. Then complete all five checks again. A disputed identifier shared across records needs source reconciliation first.
- **Save full log** exports the complete JSON including rows beyond the current receipt. **Status CSV** exports one row per expected parcel at the selected boundary. Both include the aliases you supplied. Save before refreshing. Use the CLI for large logs and avoid opening codes with significant leading zeros as numbers in a spreadsheet.

## File contract

Version 1 uses one JSON object containing exactly `version`, `parcels` and `events`. This minimal manifest is ready for manual scanning.

```json
{
  "version": 1,
  "parcels": [{"id": "P1", "body": "B1", "route": "East", "due": 60000}],
  "events": [
    {"id": "A1", "parcel": "P1", "body": "B1", "device": "Scale1", "at": 100, "type": "capture", "grams": 420, "photo": "Photo1"}
  ]
}
```

Use 1–100,000 parcels and up to 600,000 observations. Each manifest ID and each body must be unique in its own column. Each event needs exactly the six common keys shown above plus the fields for its type. Event `parcel` must reference an expected ID. Every identifier is a 1–32 character code matching `[A-Za-z0-9][A-Za-z0-9_-]{0,31}`. Use integers for elapsed `at` and `due` in milliseconds from a single origin, from 0 through 2,592,000,000 inclusive. Use 1–10,000,000 grams and revisions 1–1,000,000. Extra fields, unsupported types and malformed rows reject the entire document.

| Event type | Additional keys | Decision rule |
| --- | --- | --- |
| `capture` | `grams`, `photo` | Positive weight and a fresh image reference on the expected body |
| `authorize` | `route` | Explicit route authorization matches the manifest |
| `apply` | `route`, `revision` | Expected route and a revision above every prior application |
| `verify` | `label`, `revision`, `route` | A different device reads the expected parcel ID, current revision and route |
| `outlet` | `label`, `revision`, `route` | A third device observes the same identity and revision at the required outlet |
| `print` | `revision` | Informational only. Never advances a parcel |
| `revoke` | None | Withdraw credit, including a previous confirmation |
| `reset` | `after` | Cite the failed event ID from a different device. Restart at capture |

The event array preserves receipt order. Within each parcel the engine evaluates observed time. Tied decisions, unexpected steps, reused photo references, extra decisions after an exit and mismatched reads all block confirmation. Information from later receipts can change earlier conclusions. An exact retransmission of the first event with the same ID is counted once. A changed payload locks every affected original. Body mismatches, photos shared across originals and a label naming another manifest parcel also lock affected originals. Local checks can still pass while a global dispute overrides the result.

## Automate a check

```sh
node kit/cli.js custody examples/custody.json
node kit/cli.js custody @demo --through 24 --trace PK-105
node kit/cli.js custody @corrected --trace PK-102
node kit/cli.js custody @demo --csv > parcel-status.csv
node kit/cli.js custody my-log.json --strict
```

The CLI accepts files up to 256 MB. Its default output contains aggregate counts. A trace includes the selected parcel and raw event aliases. Strict mode fails unless all expected parcels are confirmed on time and there are zero event ID conflicts. Both synthetic logs deliberately fail strict mode.

```js
const C = require('./kit/custody.js');
const log = C.demo();
const result = C.run(log, 25);
console.log(result.summary);
console.log(C.trace(result, 'PK-105'));
```

The browser exposes the same API as `ShiftCustody`. Pass the live result to `trace` since histories stay out of serialized summaries. `run` validates the whole file before evaluating the receipt prefix. `normalize` returns a validated copy. `csv` returns the same status report as the browser.

## What this establishes

The model checks consistency of supplied observations. It cannot authenticate devices or operators, inspect an image, validate a scale, verify synchronized clocks or prove where a parcel physically went. The log is editable JSON with no cryptographic signatures. Review aliases before sharing because the code format cannot guarantee anonymity. The tool has no live connection to a conveyor, carrier or warehouse management system.
