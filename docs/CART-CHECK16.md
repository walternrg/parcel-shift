# Where did each carton finish?

A dispatch scan can occur before the cart even arrives. The cart ledger checks the destination handoff against each original deadline. A carton counts as delivered when unloading finishes. Any arrival still waiting, held, diverted or in transit at cutoff stays in the denominator.

## Recheck saved data

Use a single cart report with `floor`, `plan`, `trips`, `items` and `summary`. For a comparison, check `base` and `trial` separately. The saved data can contain every item reference. Keep it local.

```sh
node - my-report.json <<'JS'
const fs = require('node:fs')
const {check} = require('./kit/cart-check.js')
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const reports = data.base && data.trial ? [data.base, data.trial] : [data]
for (const report of reports) {
  const result = check(report)
  console.log(result)
  if (!result.ok) process.exitCode = 1
}
JS
```

The check returns `{ok:true,errors:[]}` on success. On failure it identifies the first inconsistent rule without printing the original references. Browser use requires the three scripts `kit/shift-check.js`, `kit/cart-motion.js` and `kit/cart-check.js` in that order. Call `ShiftCartCheck.check(report)`. No scheduler is needed.

## How to verify a blocked dispatch position

Suppose there are two staging places. The first carton boards at second 3. The next two enter staging at seconds 4 and 5. The fourth carton finishes its dispatch scan at second 6, just as the queue is full. The second carton boards at second 19. That makes second 19 the first legal release for the fourth carton. Those 13 seconds occupy a real dispatch position and can delay work upstream.

The checker sorts completed dispatch scans by finish time and then original row order. It removes units that cannot use the cart and checks their separate handoffs. For each remaining unit, it applies two clocks.

- The scan must be complete.
- If the unit is number 4 and there are two places, unit 2 must already have started loading. In general, subtract the number of places from the unit’s position to find which earlier boarding frees a space. The first units, up to the number of places, have no such constraint.

The later clock gives the exact release time. A missing earlier boarding means dispatch still holds the unit at cutoff. A pair frees both places together at the start of loading. Peak staging counts the queue after all simultaneous changes.

## What else is checked?

- The [floor check](SHIFT-CHECK15.md) verifies arrivals, visits, service intervals, positions, stopped time and worker totals. It allows completed dispatch work to remain in position while the cart check verifies the downstream hold.
- Load dimensions, mass, empty return feasibility and loaded motion determine which units need separate handling. The check follows the first two eligible waiting units, including the wait limit, pairing rules and a second arrival exactly at the limit.
- The [motion solver](CART-MOTION16.md) recomputes loaded and empty travel durations. Both turns, unloading, return and the next loading start must fit a single cart clock. The last trip can have a planned return after cutoff.
- An optional operator break begins at the scheduled minute. A trip already underway delays the whole break until the final turn ends, even if rest then extends past cutoff. No loading starts at the first instant of the break. Waiting continues while the operator is unavailable. A second carton that arrives during the break may join the first when work resumes.
- Original references remain in order. The five final states are upstream, diverted, staged, on the cart and delivered. Each unit has one state. Loading and unloading both count as time on the cart. A delivery exactly at its deadline is on time.

Run `node --test test/cart-check16.test.js` for a hand-calculated example, modified records, exact cutoff cases and replay of exported JSON.

The checker reuses the same cart motion equations. It can detect disagreement with those equations but cannot establish whether the inputs describe a real aisle, validate traction or load stability, or demonstrate that the assumed effort is appropriate for an operator. Check travel, handling and staging against observations before making an operational change.
