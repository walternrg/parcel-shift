# A morning connection in Madrid

A Miami feeder is 75 minutes late. Madrid can hold a Barcelona departure to catch more of that freight. But Barcelona also transfers freight from Hong Kong to Paris. How many existing deadlines does each option put at risk?

This [synthetic network](../examples/international.json) has 4,040 distinct parcels, 13,170 hub visits, 11 hubs on five continents, 12 scheduled departures and eight services. The times and rates are invented for the exercise. The city markers illustrate the network. They supply no travel-time estimates. An on-time outcome means the parcel left the **last modeled floor** by its service deadline.

## Follow two parcels

**764 · Miami to Barcelona.** The inbound parcel enters Madrid before the early cutoff. Scanning, sorting and transfer take it past the cutoff by 2.660 seconds. It catches the later departure and finishes 35 minutes 22.414 seconds after its promise. Adding a departure 20 minutes after the early one puts it 44 minutes 33.586 seconds ahead of the same promise.

**1978 · Hong Kong to Paris.** This parcel travels through Dubai, Madrid and Barcelona. Holding Madrid's departure for 15 minutes changes both its travel time and unloading position. At Barcelona, the parcel finishes sort 3.544 seconds after the Paris connection closes. It takes the later trip and turns an on-time handoff into a miss. Adding the separate departure keeps its original connection intact.

## Compare the same demand

The four choices below use the [recovery defaults](RECOVERY12.md). The 400-place extra trip leaves 20 minutes after the original departure even if the first trip moves. A timetable hold moves both loading and departure. An inbound delay moves the vehicle without reopening its loading window.

| Decision | On time | Late | Newly on time | Newly late | Extra cost | Estimated net value |
|---|---:|---:|---:|---:|---:|---:|
| Keep schedule | 3,703 | 337 | 0 | 0 | 0 | 0 |
| Hold 15 minutes | 3,840 | 200 | 330 | 193 | 270 | 1,374 |
| Add departure | 4,001 | 39 | 298 | 0 | 1,800 | 1,776 |
| Hold and add departure | 3,847 | 193 | 337 | 193 | 2,070 | −342 |

The extra departure carries 337 Miami and 63 Bogotá parcels. Another 200 take the late connection. The added trip still takes time to unload and process, so 39 Miami parcels miss their promise. Delaying the first departure instead pushes 193 AsiaExpress parcels onto the later Paris connection.

The example values a change in on-time status at 12 units per parcel, a hold at 18 units per minute and an extra departure at 1,800 units. Estimated net value is the on-time difference times 12, minus incremental spend. Default constraints allow no new misses. Use one currency and actual service penalties when adapting this test. This calculation omits many operating costs, including labor changes and future fleet positioning.

## Look between the fixed choices

A one-minute sweep reveals a different tradeoff. A 10-minute hold saves 220 deadlines, loses none and costs 180, giving an estimated net value of 2,460. The extra trip saves 78 more deadlines, but costs another 1,620. At 11 minutes, 242 gain and one loses its deadline. Parcel 2170 no longer catches the first Paris connection. The default guard against new misses excludes that choice. The four fixed choices do not exhaust the useful schedules.

The [frozen reference](../results/recovery.json) includes every hold from one through 15 minutes at the incident delay. For a different inbound delay, recompute the entire shift. Among the four fixed choices, a 65-minute Miami delay favors the current schedule, 75 minutes favors the extra trip and 85 minutes favors the 15-minute hold. These are individual cases with no probability weighting.

## Inspect the assumptions

The scenario begins at 10:00 UTC on 16 February 2026. The Madrid loading cutoff occurs at 08:00 UTC the next day. Use UTC elapsed minutes for schedule fields and elapsed milliseconds for recorded feed rows. Hub zones provide local displays. The carrier commitments use the same epoch across midnight.

| Service | Route | Booking priority | Parcels |
|---|---|---:|---:|
| Priority | MIA → MAD → BCN | 0 | 1,100 |
| Standard | BOG → MAD → BCN | 2 | 800 |
| AsiaExpress | HKG → DXB → MAD → BCN → CDG | 0 | 270 |
| AfricaSelect | NBO → DXB → MAD → MXP | 1 | 350 |
| GulfStandard | DXB → MAD → MXP → CPH | 2 | 300 |
| AtlanticSelect | GRU → MAD → MXP → CPH | 1 | 540 |
| IberiaStandard | MAD → MXP | 2 | 400 |
| FranceLocal | BCN → CDG | 1 | 280 |

- Each floor models receiving, scanning, sorting and handoff. Madrid and Barcelona use pooled transfers with no shared-aisle separation. Other hubs use a 0.75 m gap. Buffers and server counts remain finite. Change the layouts or aisle assumptions to model actual contention.
- Lower priority numbers book first, followed by earlier deadlines, ready times and original IDs. Unloading spreads each trip's booked freight evenly over the declared duration in booking order. The sequence materially affects connection times. See [network assumptions](NETWORK10.md).
- Trips in this example have parcel slots only. To model measured mass and volume, use the [cargo fields](CARGO11.md). The study assumes an extra vehicle, crew, dock and route slot can be secured at the stated cost. Check those constraints independently before using a plan.
- Change the service windows, feeds, volumes, priorities and deadlines in a copy of the input. Keep the same originals and promises when comparing actions. Retain anonymous IDs only and verify predictions against a separate observed shift.

## Reproduce the check

Run these from the repository root.

```sh
node tools/recovery-benchmark.js --check
node --test test/international12.test.js
```

The [benchmark](../tools/recovery-benchmark.js) independently constructs each timetable and reruns the common network engine. It checks parcel identities, service totals, deadlines, transport bookings, original IDs gained and lost, and the chosen fixed plan. Its hashes cover the demand, terminal outcomes, changes and two event histories per fixed plan. These checks establish repeatability and accounting consistency. They cannot establish real-world accuracy.

```js
const I = require('./kit/international.js')
const R = require('./kit/recovery.js')
const network = I.demo()
const result = R.run(network, I.settings())
console.table(R.trace(result, 'hold', 1978).after.trace)
console.table(R.trace(result, 'extra', 764).after.trace)
console.table(R.stress(result, 'extra', [65, 75, 85]).rows)
const revised = R.run(network, { ...I.settings(), hold: 10 })
console.log(revised.best.label, revised.best.value)
```
