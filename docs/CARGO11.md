# Test a vehicle's payload limits

Open [Cargo](index.html#cargo) in the browser or choose **Cargo example** in the courier network. This [synthetic case](../examples/cargo.json) holds the route, schedule and eight parcels fixed. The first van has twelve slots, a 100 kg allowance and 1 m³ of space.

After booking parcels 1 and 2, the van has ten slots, 30 kg and 0.4 m³ left. The next three parcels each exceed a different combination of limits.

| Parcel | kg | m³ | Booking decision |
|---|---:|---:|---|
| 3 | 40 | 0.02 | Too heavy |
| 4 | 5 | 0.5 | Too bulky |
| 5 | 45 | 0.6 | Exceeds both limits |
| 6 | 20 | 0.2 | Loaded |
| 7 and 8 | 5 each | 0.1 each | Both loaded |

The van departs with seven empty slots and exactly zero remaining weight and volume allowance. Parcels 3–5 take the relief trip and arrive late. Select **Manifest** for the booking sequence, then select an ID for its complete route. Try **190 kg · 2.12 m³** to move all eight on time, or select a trip to set independent limits. Changing vehicle capacity leaves all handling times fixed in this example.

## Bring your own data

Start with a [network scenario](NETWORK10.md). The original parcel capacity remains mandatory. Four optional fields let a route planner add payload constraints.

| Placement | Field | Integer range | Meaning |
|---|---|---|---|
| Service or feed row | `weightGrams` | 1–1,000,000,000 | Mass of one packed parcel in grams |
| Service or feed row | `volumeCm3` | 1–1,000,000,000 | Occupied volume of one packed parcel in cubic centimetres |
| Departure | `maxWeightGrams` | 1–100,000,000,000,000 | Available payload mass in grams |
| Departure | `maxVolumeCm3` | 1–100,000,000,000,000 | Available volume in cubic centimetres |

Service values apply to each generated parcel and supply defaults for feed rows. A feed row can override either measurement independently. A service's existing `volume` field counts parcels. A parcel's handling class, including `heavy`, does not supply a weight.

Every parcel needs the measurement for each limited dimension on its route. This check covers all departures between relevant hubs, including fallback and cancelled trips. A missing measurement on an uncapped dimension makes the corresponding loaded total `null` if any such parcel boards. Empty trips have zero load. Leave a limit blank in the browser or omit its field in JSON to remove the constraint. The editor displays kg and m³ and accepts up to three and six decimal places respectively.

For example, a generated service can use `"weightGrams":2500` and `"volumeCm3":12000` for every parcel. A measured service can provide a mixed feed like this one.

```json
{
  "id": "Mixed",
  "route": ["Hub", "Depot"],
  "due": 60,
  "weightGrams": 2500,
  "volumeCm3": 12000,
  "feed": [
    {"at": 0, "kind": "regular"},
    {"at": 30000, "kind": "heavy", "weightGrams": 17000},
    {"at": 60000, "kind": "regular", "volumeCm3": 80000}
  ]
}
```

## Reproduce and audit

```sh
node kit/cli.js network @cargo
node kit/cli.js network @cargo --manifest Van
node kit/cli.js network examples/cargo.json --trace 3
```

```js
const {network: N} = require('./main.js')
const plan = N.cargo()
const result = N.run(plan, {manifestLeg:'Van'})
console.table(result.manifest)
console.log(result.legs[0].deniedBy)
const bigger = N.cargo()
Object.assign(bigger.legs[0], {maxWeightGrams:190000, maxVolumeCm3:2120000})
const pair = N.compare(plan, bigger)
console.log(pair.gained, pair.lost) // 3, 0
```

Bookings follow [network priority and timing](NETWORK10.md#dispatch-and-accounting). A parcel ready exactly at cutoff can board. Each trip scans the remaining queue once, loading each eligible parcel that fits. A parcel that fails keeps its place for the next trip. Smaller parcels further down the queue can board. This greedy rule does not search every possible loading combination.

The manifest for a single in-service trip lists the remaining transfer queue in decision order. Previously booked and unfinished parcels are absent. `missedCutoff` describes a parcel that became ready too late and does not consume space or count as denied. For eligible parcels, `slots` takes precedence once the slot count is exhausted. Otherwise `weight`, `volume` and `both` distinguish the limiting dimensions. These four mutually exclusive counts sum to `denied` for each cargo trip. Multiple denials can refer to the same original.

`N.manifest(plan, legId)` exports CSV including capacity left immediately after each decision and the eventual terminal status. Times are milliseconds from the common network start. Blank measurements mean unknown values and blank capacity fields mean uncapped dimensions. `N.csv(result)` retains its existing eight-column terminal format. `N.compare` rejects a changed effective parcel weight or volume, including changes inherited from service defaults.

**Scope.** The model sums supplied weight and volume. It assumes each package can use any available space. Shape, stackability, axle loads, load restraint, vehicle operating costs and loading time by parcel size require separate analysis. Treat this as a screening study before a physical loading check. Use anonymous measurements and calibrate the available allowances to the operation being studied.
