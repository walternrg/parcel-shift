# Bring a carrier intake into a recovery study

Use a fixed manifest to test a departure decision against shipments that actually entered the network. A row represents one original parcel offered at its first hub. The [network project](NETWORK10.md) supplies the origin, destination, route, promise and priority for each service. A transfer scan at a later hub would count the parcel twice.

The [recovery model](RECOVERY12.md) still simulates the handling and transport after that offer. Real input times alone cannot establish that its forecast is accurate.

## Try a complete round trip

Run these commands from the source directory.

```sh
node kit/cli.js recovery @international --intake-template > intake.csv
node kit/cli.js recovery @international --intake intake.csv
node kit/cli.js recovery @international --intake intake.csv --ref PS-000764
node kit/cli.js recovery @international --intake intake.csv --csv > paired-outcomes.csv
```

The first command exports one row per original in the supplied project. The international example provides synthetic inputs. The same command on a project with fixed feeds includes the feed's actual times, classes and effective measurements. All template references are newly generated, starting at `PS-000001`. Keep any project with real data and its exports private.

The paired file starts with `ref,id,service,kind`. In the international example, look for `PS-000764` and compare the two statuses. `change_on_time` is 1 for a newly on-time original, −1 for a new miss and 0 otherwise. A zero can hide a different failure or a changed delivery time. Inspect both statuses, final hubs and event times. A closing, refusal or missed connection timestamp describes the terminal event and does not mean the shipment was delivered. Time columns ending in `_ms` use elapsed milliseconds from the shared UTC start.

## Prepare a manifest

1. Configure an accurate network and operating windows. Use one service per combination of route, priority and promised deadline. Include only the services active during the study. The project must already validate before the import.
2. Export one row for each attempted origin intake, including parcels the hub declined or received after closing. Reconcile counts against the source by service. An import rejects a missing service but cannot know that a valid service is missing half its rows.
3. Replace external tracking numbers with stable, unique anonymous tokens. Retain the private mapping separately. Never put names, addresses, contact information, real labels or shipment contents in the file. The reader checks syntax and cannot tell if a valid token hides personal information.
4. Use the time the parcel was offered to the facility. Preserve its source offset or convert to UTC. Avoid using the time a later scan was synchronized. Run the alternative and original schedules against this one file, then compare the affected references against independently observed terminal records before acting.

This two-parcel CSV fits the separate `@demo` example, which starts at `2026-02-16T18:00:00Z`. The Priority offer is 1.250 seconds from opening. The Standard offer follows 6 minutes later.

```csv
ref,service,arrival,kind,weight_g,volume_cm3
Local-01,Priority,2026-02-16T13:00:01.250-05:00,regular,500,2000
Local-02,Standard,2026-02-16T18:06:01.250Z,flag,1400,4500
```

| Field | Accepted values |
|---|---|
| `ref` | One unique token across the entire file. Use 1–40 ASCII letters, digits, underscores or hyphens, starting with a letter or digit. Leading zeros and case are significant. |
| `service` | Exact, case-sensitive project service ID. Each service requires at least one row. A row enters at that service's first hub. |
| `arrival` | `YYYY-MM-DDTHH:MM` with optional seconds and up to three fractional second digits. Append `Z` or an explicit signed `HH:MM` offset up to 14 hours. Unknown `-00:00`, missing offsets and impossible dates fail. |
| `kind` | `regular`, `flag` or `heavy`. This classification never supplies a numeric weight. |
| `weight_g` | Optional whole grams from 1 to 1,000,000,000. Blank inherits the service default. |
| `volume_cm3` | Optional whole cubic centimetres over the same range. Blank inherits the service default. |

Keep the first four columns in order. Omit either optional column or both, or keep the comma for a blank cell. Include the same number of cells in every row. Simple double-quoted cells and LF, CRLF or CR separators are supported. Use plain ASCII with an optional initial UTF-8 byte order mark. Embedded commas, quotes, extra spaces, blank rows and additional columns fail. The import supports 1–100,000 originals and up to 16 million characters.

Origin events must fall within 30 days of the UTC network start, including both endpoints. The offset defines the instant. The hub's display zone does not override or verify it. The two recorded times `01:30:00-04:00` and `01:30:00-05:00` on the same date are one hour apart. Parcels before a hub's opening wait for it to open. Parcels after closing remain visible as `closed`. Where any departure on the route has a [payload limit](CARGO11.md), each applicable row must provide that measurement directly or inherit it from its service.

## API and identity guarantees

```js
const {manifest, recovery} = require('./main.js')
const source = recovery.demo()
const text = manifest.template(source)
const {network, refs} = manifest.read(source, text)
const report = recovery.run(network)
const pairs = manifest.writePairs(report, report.best.id, refs)
console.log(refs[763], pairs.split('\n')[764])
```

Import validates the whole file before returning a new network. It replaces every service's generator or prior feed with the measured rows. The source project remains unchanged. The engine assigns numeric IDs in project service order, then by UTC arrival within each service, with ASCII reference order resolving ties. Shuffling rows leaves assignments stable. Changing the reference set or the service order can change assignments and the seeded handling draws associated with those IDs. Keep the same reference tokens for tied offers throughout an experiment.

`refs[id - 1]` holds the anonymous reference for a numeric parcel ID. Keep the original frozen array with that import. Paired export verifies the binding against start, service order, origins, timestamps, classes and measurements. A copied array cannot carry the in-memory binding. Identical physical input rows under two different sets of reference tokens cannot be distinguished from the network alone. Keep each source CSV and its own array together. Project JSON and simulation traces omit this map. Re-import the original CSV to recover the reference mapping in another session.

See the [manifest checks](../test/manifest12.test.js) for edge cases and the [CLI guide](CLI12.md) for operational options.

## Check the original schedule against independently observed outcomes

Keep the decision and outcome periods separate. Save the actual network, timetable, disruption settings, intake and promises for a shift. Record the original model's predictions before scoring. Use independent terminal events from that same shift. A proposed recovery cannot be scored against outcomes from an operation that never ran it.

The first command below writes **simulated** outcomes for a format check. Comparing those predictions with themselves always gives perfect agreement. Use independent records in `observed.csv` for a field comparison.

```sh
node kit/cli.js recovery @international --intake intake.csv --observed-template > simulated-outcomes.csv
node kit/cli.js recovery @international --intake intake.csv --observed observed.csv
node kit/cli.js recovery @international --intake intake.csv --observed observed.csv --service-ids
node kit/cli.js recovery @international --intake intake.csv --observed observed.csv --csv > checked-orders.csv
```

The outcome header and these two illustrative rows match the miniature `@demo` intake above. The example timestamps describe hypothetical events.

```csv
ref,status,terminal
Local-01,late,2026-02-17T11:00:00Z
Local-02,onTime,2026-02-17T05:00:00-05:00
```

- Supply one terminal event per original reference, in any order. A missing, repeated or unknown reference invalidates the comparison. Never drop refused or stranded parcels to improve a score. If some outcomes are unknown, reconcile them first.
- `onTime` and `late` mean an actual final handoff at the modeled destination. A timestamp exactly at the service promise is on time. The checker rejects a status contradicting its timestamp. The time of a departure or first delivery attempt is not a substitute for the modeled destination milestone.
- `refused` means a hub declined intake. `closed` indicates arrival after closing. `unfinished` is confirmed work remaining at the agreed end of a floor shift. `noConnection` means no remaining transport could take the shipment. Record when that failure was established. These are final non-deliveries for the model horizon. Do not mark an unresolved tracking record as a confirmed failure.
- Every terminal row needs a timestamp with an explicit UTC offset or Z. It cannot precede the origin offer. Terminal events can extend beyond the 30-day intake window.
- Use the same CSV character and quoting rules as the intake. If the network supplies its own demand and no private reference map, the template assigns synthetic `PS-000001`-style references. These generated IDs refer only to that exact input stream.

The comparison scores the **keep** schedule across all originals and each service, regardless of the proposed intervention. `falseOnTime` counts predicted successes that did not occur. `falseMiss` counts actual on-time parcels that the model predicted would miss. `statusMismatches` also counts substitutions between different failure modes. Two opposite errors can leave the aggregate on-time count unchanged.

`precision` is the share of predicted on-time parcels that actually arrived on time. `recall` is the share of observed on-time parcels the model recognized. Both are fractions between zero and one, with null for an empty denominator. The timing sample `timed` contains only pairs with final handoffs in both records. Signed `handoff_error_ms` is modeled minus observed, so a negative value means the forecast was early. `maeMs` is the mean absolute error and `p95Ms` uses the nearest-rank 95th percentile of absolute errors. Both are null with no matched handoffs. Always read those errors alongside the coverage count and the status disagreements.

```js
const simulated = manifest.observedTemplate(report, refs)
const formatCheck = manifest.observed(report, refs, simulated)
console.log(formatCheck.summary)
console.table(formatCheck.services)
const checked = manifest.observedCsv(formatCheck)
```

The matched export includes all references, both terminal timestamps in elapsed milliseconds, statuses, a mismatch flag and the signed handoff error where available. Keep it private. The checker does not authenticate events or diagnose which intermediate location caused a mismatch.
