# Compare a missed connection from the command line

From the project root with Node.js 22.2 or later, run these commands offline. The [international example](../examples/international.json) uses synthetic demand for 4,040 parcels. A 75-minute delay into Madrid leaves 337 late at their final modeled handoff. Holding the onward trip can rescue traffic from Miami while causing missed onward connections in Barcelona for parcels from Hong Kong.

```sh
node kit/cli.js recovery @international
node kit/cli.js recovery @international --service-ids
node kit/cli.js recovery @international --trace 764
node kit/cli.js recovery @international --plan hold --trace 1978
```

The default comparison evaluates exactly four alternatives. Each one starts with the same original parcels, service priorities, loading rules and deadlines. A gain means a parcel changes from a missed delivery promise to an on-time final handoff. A loss is the reverse. A parcel that arrives later and still meets its deadline counts in `delayed`, outside the losses.

| Alternative | On time | Gained | Lost | Intervention cost | Estimated net value | Eligible |
|---|---:|---:|---:|---:|---:|---|
| `keep` | 3,703 | 0 | 0 | 0 | 0 | Yes |
| `hold` for 15 minutes | 3,840 | 330 | 193 | 270 | 1,374 | No |
| `extra` at +20 minutes | 4,001 | 298 | 0 | 1,800 | 1,776 | Yes |
| `both` | 3,847 | 337 | 193 | 2,070 | −342 | No |

The original trip misses parcel 764. The extra trip takes it to Barcelona on time. Parcel 1978 shows why the 15-minute hold fails the service rules. It still makes the Madrid departure but misses its next connection in Barcelona and reaches Paris late. It is one of the 193 newly missed protected promises.

## Find the tipping point

```sh
node kit/cli.js recovery @international --holds 20
node kit/cli.js recovery @international --hold 10
node kit/cli.js recovery @international --hold 10 --plan hold --stress --delays 65,75,85
```

The first command tests **only** holding the original departure, one minute at a time from 0 to 20. An eligible 10-minute hold gains 220 promises at a cost of 180, producing an estimated net value of 2,460 under these prices. At 11 minutes, one formerly on-time protected parcel misses its deadline. Running the second command includes the 10-minute hold in a fresh four-way comparison.

The last command fixes that 10-minute hold and changes only the incoming delay, rerunning both the original and revised networks in every case.

| Feeder delay | Original on time | Revised on time | Gained | Lost | Net value | Eligible |
|---|---:|---:|---:|---:|---:|---|
| 65 min | 3,923 | 3,970 | 117 | 70 | 384 | No |
| 75 min | 3,703 | 3,923 | 220 | 0 | 2,460 | Yes |
| 85 min | 3,483 | 3,703 | 220 | 0 | 2,460 | Yes |

At 65 minutes, the hold raises the total but breaks 70 protected commitments. The stress result reports `robust: false`. Use `--delay 65` to select a new plan at that delay. The model gives no probability to any delay and makes no claim about real savings or available vehicles.

## Use a carrier schedule and manifest

```sh
node kit/cli.js network @international --project > network.json
node kit/cli.js recovery network.json --intake-template > arrivals.csv
node kit/cli.js recovery network.json --intake arrivals.csv --ref PS-000764
node kit/cli.js recovery network.json --intake arrivals.csv --csv > outcomes.csv
node kit/cli.js recovery network.json --intake arrivals.csv --project | node kit/cli.js network -
```

Edit the [network](NETWORK10.md) first. Update the epoch, floors, operating hours, timetable, departure limits, transit times, services, priorities and final promises. Follow the [intake guide](MANIFEST12.md) to replace the generated manifest with anonymous observations. The CSV starts with `ref,service,arrival,kind,weight_g,volume_cm3`. Provide an ISO timestamp including a UTC offset for each induction. Use the same service IDs as the network, with at least one parcel per service. An intake file replaces all generated arrivals. Up to 100,000 rows and 16 million ASCII characters are accepted. Either input may be `-` for standard input, once per command.

`--ref` matches the exact anonymous reference in the supplied CSV. `--trace` uses the 1-based simulation number, assigned in service order and then by induction time and reference. Only paired CSV output with `--intake` carries the supplied reference column. Traces expose route and service details. Exported networks include the applicable input feeds. Keep all private data, including filenames, out of public logs and version control.

`recovery @demo` uses the smaller four-hub example with a 75-minute feeder delay. The earlier `network @demo` command retains its original on-schedule input. Both commands accept `@international`.

## Check against measured outcomes

```sh
node kit/cli.js recovery network.json --intake arrivals.csv --observed-template > simulated.csv
node kit/cli.js recovery network.json --intake arrivals.csv --observed measured.csv
node kit/cli.js recovery network.json --intake arrivals.csv --observed measured.csv --csv > audit.csv
```

The first command demonstrates the format using **simulated** terminal events. Prepare `measured.csv` separately from independent records of the same operation. Use `ref,status,terminal` and exactly one row per reference. If you omit `--intake`, use the generated references in the template. Either CSV can come from standard input when the other inputs are files.

Only the original schedule gets scored. Every reference, status and terminal timestamp must be present. The summary separates false on-time predictions from false misses. Even when both totals agree, the wrong parcels may be counted. `maeMs` and `p95Ms` measure absolute handoff errors among parcels with a known handoff in both records. Use `--service-ids` for a named service breakdown or `--csv` for paired records with references. See the [observation format](MANIFEST12.md) for accepted statuses and timestamp rules.

## Assumptions and controls

| Option | Default | Interpretation |
|---|---:|---|
| `--upstream` / `--connection` | West / Early | Active consecutive departures along a service. Change both IDs for a different lane. |
| `--delay` | From network | Absolute feeder delay, 0–43,200 whole minutes. The planned feeder loading cutoff stays fixed. |
| `--hold` | 15 | Move the connection and its cutoff by 1–1,440 whole minutes. |
| `--extra-after` | 20 | Relief departure offset from the original scheduled connection, 1–1,440 whole minutes. |
| `--extra-slots` | 400 | Relief parcel slots, 1–100,000. Relief inherits the original trip’s mass and volume limits. |
| `--hold-per-minute` | 18 | Cost of waiting one minute. |
| `--extra-cost` | 1,800 | Fixed cost of operating the additional trip. |
| `--miss-cost` | 12 | Estimated value per additional on-time final handoff. |
| `--budget` | 2,500 | Maximum intervention cost. |
| `--max-lost` | 0 | Maximum newly missed promises across all services, 0–100,000. |
| `--protect-priority` | 0 | Forbid losing any on-time parcel in priorities 0 through this threshold, inclusive. Valid thresholds are 0–99. Set −1 to disable this specific constraint. |

Enter costs in one currency, with up to two decimal places. Prices must be between zero and one million, with a budget ceiling of one billion. Estimated net value equals `(gained - lost) × missCost - intervention cost`. These example prices serve as assumptions. Replace them before interpreting the ranking. Check the [recovery rules](RECOVERY12.md) for limits.

## Output contracts

- The default JSON uses ordinal service numbers. `--service-ids` adds service and selected departure IDs. `best` is the preferred eligible plan among the alternatives tested. `--plan keep|hold|extra|both` sets `selected` for inspection without changing `best`.
- Choose a single output mode. `--trace ID` or `--ref REF` returns the original and selected journeys. Trace times are elapsed milliseconds from the network epoch. `--csv` includes one row per original with both outcomes and an on-time change of −1, 0 or 1.
- `--project` exports the selected network to run again or open in Network. Ineligible plans remain inspectable through the comparison, traces and paired CSV. Attempting to export an ineligible network exits nonzero.
- `--holds N` tests only the original connection for 0 through N minutes, with N from 1 to 45. The best row is included. Omit fixed plan, hold and relief options in this mode.
- `--stress` fixes one selected plan across feeder delays of 0, 30, 45, 60, 75, 90 and 105 minutes. `--delays M,N,...` supplies 2–12 distinct whole minutes. `robust` requires every tested row to remain eligible and have nonnegative estimated value.
- `--intake-template` alone exports generated rows for the specified network. A failure writes a diagnostic to standard error without writing partial results to standard output.

For earlier commands see [warehouse and dispatch](CLI11.md) and [network and staffing](CLI10.md).
