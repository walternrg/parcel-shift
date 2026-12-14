# Would an earlier stock receipt help orders reach their destination?

Moving one scheduled receipt can change which orders make a departure. This study chooses a time using **one training shift**, then checks the same change on separate shifts from release through delivery. It keeps cart policy, staffing, receipt quantities, vehicle slots and promised times fixed in each pair.

## Try 30 synthetic shifts

```sh
node -e "const study = require('./kit/receipt-study.js'); process.stdout.write(study.csv(study.demo()))"
```

The [receipt search](RESCUE11.md) on seed 1702 identifies order O085 and selects an earlier arrival for 200 units of S05, moving it from minute 48 to minute 36. The warehouse then runs twice for each seed from 1703 through 1732. The [carrier plan](DISPATCH11.md) provides 135 places on each of two departures at minutes 60 and 125. Booking closes five minutes before departure. Travel takes 30 minutes and the destination promise extends the packing deadline by 65 minutes.

| 30 evaluation shifts | Receipt at minute 48 | Receipt at minute 36 |
|---|---:|---:|
| Orders offered | 8,100 | 8,100 |
| Packed by the packing deadline | 7,919 | 8,034 |
| At destination by the promise | 5,220 | 5,622 |
| Packed without a booked place | 209 | 8 |

**The net gain of 402 on-time deliveries includes nine orders that lost on-time service.** The change helps 411. Twenty-one shifts improve, eight tie and one worsens. Five shifts harm at least one order. In shift two, seed 1704, O120, O126 and O266 lose on-time status while one order gains it. That shift drops from 187 to 185 on time.

## Check your own shifts

```js
const F = require('./kit/fulfillment.js')
const study = require('./kit/receipt-study.js')
const training = F.demo(1702)
const holdouts = Array.from({ length: 30 }, (_, i) => F.demo(1703 + i))
const plan = {
  depart: 60, cutoff: 5, capacity: 135, reliefDepart: 125,
  reliefCapacity: 135, minutes: 30, promiseMinutes: 65
}
const report = study.run(training, holdouts, { id: 'O085', minutes: 30, plan })
console.log(report.before, report.after, report.gained, report.lost)
console.table(report.shifts.filter(s => s.lost).map(s => ({
  day: s.day, gained: s.gained, lost: s.lost, ids: s.lostIds.join(' ')
})))
```

- Supply 1–32 [fulfillment projects](FULFILLMENT11.md) with distinct order histories. Use the same floor, SKU positions and capacities, work rules, breaks and scheduled receipts. Opening quantities may vary by day. Each shift starts from its own declared stock. No previous shift's unfinished work or inventory carries over.
- The training order ID is optional. By default the search targets the earliest missed packing deadline. The chosen order needs a release shortage with a later scheduled receipt. The outer `minutes` sets the maximum advance from 1 to 120 whole minutes, default 30. The search can keep the original time. Inside `plan`, `minutes` is carrier travel time. All carrier defaults are resolved once from training, even for evaluation shifts with different volumes.
- The checker rejects repeated arrivals and baskets even if names, IDs, line order or deadlines change. It cannot detect all overlap between histories. Choose fresh, representative evaluation days and avoid retuning against the same observations.
- In `before` and `after`, `packed` counts on-time packing, `onTime` counts on-time destination arrivals and `stranded` counts packed orders without a booked place. The field `worse` counts days with fewer on-time destination arrivals. Each shift lists gained and lost order IDs. The CSV gives numeric daily counts without order IDs. Times `at` and `previous` are milliseconds from shift start.
- In a browser use `ShiftReceiptStudy`. The `steps` and `demoSteps` iterators yield `{done,total,label}`. Call `.next()` until the final report is returned, or `.return()` to cancel. Synchronous `run` and `demo` return the report directly.

The simulation assumes the earlier receipt is feasible. Confirm supplier availability, receiving labor, dock access, storage headroom and carrier booking rules before any trial. Simulation outputs do not establish real delivery performance. See the [implementation](../kit/receipt-study.js) and [tests](../test/receipt-study11.test.js).
