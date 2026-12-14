# Shift planning with matched trials

**Can ten people finish 4,500 orders?** Open the staffing example on the warehouse screen. It runs a search each time you open it. The team, parcel mix, speeds, buffers and outcomes are synthetic.

The example starts with six people picking orders and one person at packing line A. The model assigns 60% of orders outside the heavy branch to that line. Moving one picker to line A relieves its queue and reduces refusals at intake. Three training shifts select this change from nine alternatives and the original design. The following twelve pairs test that selection.

| Order fulfillment, seeds 1705–1716 | Baseline | Selected design |
|---|---:|---:|
| Workers | 10 | 10 |
| Handoffs across 12 shifts | 39,159 | 54,000 |
| Average handoffs per shift | 3,263.25 | 4,500 |
| Lowest shift count | 3,217 | 4,500 |
| Average of shift P95 times | 26.91 min | 4.81 min |
| Shifts reaching 4,500 | 0 | 12 |

The increase ranged from 1,187 to 1,283 handoffs per shift. Under these assumptions, the staffing change improved all twelve comparisons. Before trying this on site, verify that a picker can run a second packing position, that the bench has space and equipment, and that measured picking and packing times support the model.

## Try your own plan

1. Open **Plan** on a running shift to search for changes. To compare an idea you already have, edit a station in **Build**, then choose **Plan** with the draft still open. If demand changes, use the draft as a new baseline or restore the original arrival settings.
2. Set a handoff goal. A goal of 1,950 means a simulated shift succeeds at 1,950 or more. Set an hourly labor cost in USD to see a simple full-shift estimate. The goal and cost affect reporting only. Leave the cost at zero to omit it.
3. Run the study. For long searches the browser yields between simulations. **Cancel** returns to the settings. A single large shift may take time to finish.
4. Read the poorest change and the number of shifts that met the goal. Switch the chart from **Handoffs** to **Change** to inspect small differences. Move the slider to see individual seeds. Check refusals, unfinished work and differences by class before deciding.
5. **Export CSV** saves a row for each evaluation pair. **Open in Build** puts the selected project in the editor. The active shift remains unchanged until you run the draft. Save the project separately to keep its exact settings and any imported arrivals.

Both designs start empty at time zero without the live shift's stop commands. The starting seed, duration, volume and demand settings must match. Each simulation pair checks that every original ID arrives at the same time with the same class. A fixed arrival file repeats the same demand on each seed. Routing and service variation can still change. If the model is fully deterministic on a fixed file, additional seeds can repeat exactly the same result.

## Reproduce the study

Run from the repository root with Node.js.

```sh
node kit/cli.js optimize @ecommerce
node kit/cli.js optimize @ecommerce --csv
node kit/cli.js optimize @ecommerce --project > proposal.json
node kit/cli.js trials @ecommerce --compare proposal.json --seed 1705 --runs 12
```

The last command independently replays the same evaluation pairs. Choose a new, unused seed range for a further test. See the [trial implementation](../kit/trials.js) and [tests](../test/trials10.test.js) for exact behavior.

```js
const {preset, trials} = require('./main.js')
const baseline = preset('ecommerce')
const selected = trials.finish(trials.search(baseline, {
  train: 3, runs: 12, limit: 12, extra: 0
}))
console.log(selected.label, selected.interval, selected.byKind)
const next = trials.finish(trials.compare(
  {...baseline, seed: 5000}, {...selected.project, seed: 5000}, {runs: 32}
))
console.log(next.wins, next.ties, next.losses)
console.log(trials.csv(next))
```

For custom interfaces, consume either generator with `.next()`. Each step yields `{done, total, phase, label}` after one simulated shift. The numeric `done` counts finished simulations. When the iterator itself reports `done === true`, its final value is the report. Call `.return()` to stop. In the standalone page the equivalent API is `ShiftTrials`.

## How selection works

| Setting | Default | Accepted values |
|---|---:|---|
| Evaluation pairs, `runs` | 12 | 2–128 |
| Training shifts per design, `train` | 3 | 1–16 |
| Maximum alternatives, `limit` | 12 | 1–64 |
| Additional staff allowed, `extra` | 0 | 0–8 |

Direct comparisons only use `runs`. Search always includes the original design, then alternates among available families of edits until it reaches the budget or runs out of changes.

- Change one split between distinct parallel processes of the same resource type and identical outgoing rules. Candidate ratios include estimated service capacity, equal shares and, for two branches, 2 to 1 or 1 to 2. A direct exit cannot receive an automatically optimized split.
- Move one worker between staffed processes. The donor keeps at least one worker. Expected demand by class and the original split weights give a rough ordering of possible moves.
- If allowed, add workers at one process up to the requested limit. Every staffing change respects station capacity and the 64-server ceiling. Machines and storage capacity stay fixed.

This bounded search examines one edit at a time. It can miss better combinations. Treat worker skills and route compatibility as site-specific assumptions. A matching destination alone cannot establish that two processes do the same job.

The ranking favors the most handoffs in a design's worst training shift, then higher average handoffs, fewer average refusals, fewer workers, and shorter average P95. A remaining tie favors the earlier candidate, starting with the original design. Training uses consecutive seeds starting at the project seed. The winner is locked before the next seeds are simulated. Results include any regressions. The focused [counterexample test](../test/trials10.test.js) shows a split that improves P95 in training yet loses handoffs on all three evaluation shifts.

## Reading the report

- **Change** is proposal minus baseline. A win means strictly more handoffs, regardless of staffing or speed. The observed minimum and maximum changes appear in `interval`. The sample standard deviation of these changes is `sd`. This spread describes the evaluated seeds. It cannot establish real-world uncertainty.
- **Gained and lost** count parcels that reach an exit under exactly one design. Counts accumulate over all evaluation shifts, also by class in `byKind`. A net increase can hide harm to specific parcels.
- **P95** uses the nearest rank of elapsed milliseconds from arrival to handoff among completed parcels in each shift. Averages give every shift equal weight. If any shift has zero handoffs, the corresponding average P95 and its difference are unavailable. CSV uses a blank field.
- **Privacy** matters for reproducibility. The JavaScript report includes the selected project and any imported feed. The CLI prints this project only with `--project`. Trial CSV contains numeric summary data without individual arrival records or station names.
- **Repeated tuning** on the same evaluation seeds makes the evaluation part of the design process. Reserve fresh shifts for the final check. Validate against observations from a separate real shift before relying on simulated improvements.
