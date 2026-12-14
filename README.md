# Parcel Shift

**A warehouse simulator you can reshape.** Draw a room, set up your own process, and run identical parcels through two designs. Trace a single order or run batches of 100,000 arrivals per shift. Use the visual editor, the command line or the JavaScript API.

[Download the standalone app](Parcel-Shift-0.9.html) · [Six starting projects](examples/) · [Project format](docs/CONFIG9.md) · [CLI](docs/CLI9.md) · [Engine](docs/ENGINE9.md) · [MIT license](LICENSE)

![The parcel hub with two staffed scan desks, automated stations and colored transfer routes](docs/kit.png)

## Open the simulator

Download the repository ZIP and extract it. Open **Parcel-Shift-0.9.html** in a modern desktop browser. If GitHub shows HTML source, use its download button to save the actual file first. There is no network service, sign-in or install step. The app starts 331 simulated seconds into a sample shift. **Reset** returns to zero.

1. Choose **Templates → Blank workflow** for an intake, workbench and exit. Other templates cover a parcel hub, freight forwarding, returns, order fulfillment and regional sorting.
2. In **Facility & shift**, set the room dimensions, shift duration, arrival count, transfer speed and parcel mix. When making the room smaller, choose **Rearrange stations to fit**. Move any fixed obstacles inside the new room first.
3. Choose **Build**. Drag a station or type its coordinates. Each tile is one metre. The southwest station tile is (0, 0). Use **+ Add** to insert a step between stations, split a line in parallel, add an exit or block a rectangle. Undo a change or discard the whole draft.
4. Open **Workflow** to see the connections. Select a station and choose a worker pool or machines. Enter the number of parallel units, timing, variation and total space. The station reserves room for incoming parcels. It holds a finished item if the next step is full.
5. Select **Run design**. Stop a station during a shift, inspect its upstream queues, resume it and trace an original by ID. **Forecast** projects forward with current stops in effect. **Compare** starts both plans from zero without interruptions.
6. Use **Open / save** before closing the page. A project JSON file is a reusable design, while a shift report also records the clock, station commands, paths and counts. A report can be checked, reconstructed and resumed.

## Try a staffing decision

Choose **Templates → Order fulfillment → Run design**. Choose **Test a change → Search variations**. The search tests small routing and staffing changes, including the following alternatives. Select one to inspect the comparison and export outcome rows.

| Same 4,500 arrivals on seed 1702 | Staff | Handoffs | Refused | Unfinished |
|---|---:|---:|---:|---:|
| Original split | 10 | 3,293 | 1,158 | 49 |
| Add one worker at packing line A | 11 | 4,500 | 0 | 0 |
| Shift work toward line B | 10 | 4,500 | 0 | 0 |

To reproduce the routing change manually, select **Build → Order picking**. Under **Send parcels to**, change the Packing line A weight from 3 to 1. Keep line B at 2. This changes the expected split from 60/40 to roughly 33/67 for orders outside the heavy branch.

In [32 additional synthetic shifts](docs/CONFIG9.md), both alternatives reached 144,000 handoffs. The added worker also shortened mean time to handoff by about 97 seconds compared with routing alone. Check service time as well as completion count. Results depend on these illustrative assumptions.

## Bring your own data

Use a two-column arrival CSV sorted by seconds since shift start. Classes are regular, flag and heavy. No tracking numbers, addresses or customer names are needed.

```csv
arrival_s,kind
0,regular
5.25,flag
10,heavy
```

The imported rows replace generated arrivals. Custom routing rules prioritize exact class matches, then use the fallback group named **Other** in the editor and `any` in JSON. Weights represent relative probabilities. Every process has a separate, stationary resource pool. The [project schema](project.schema.json) describes fields and ranges. The runtime also validates graph structure, routing and room occupancy.

Before using a result for an operating decision, measure arrivals, service times by station, outages, queues, walking or transport times and actual handoffs. Fit on one set of shifts and compare predicted refusals, time to completion and queues against separate days. Keep operational rows and layouts private. Saved reports and projects can include an entire imported manifest.

## Developer quick start

Use Node.js 22.2 or later. No dependencies need to be installed. The tests and builder use Node built-ins. Run these commands in the extracted directory.

```sh
node build.js
npm test
node kit/cli.js list
node kit/cli.js run @parcel
node kit/cli.js batch @ecommerce --runs 8 --change pick.to.packA.any=1
node kit/cli.js run @sorter --report | node kit/cli.js verify -
node tools/benchmark9.js --check
```

In a Node program in the same directory, use elapsed integer milliseconds. A subscriber can collect events without the 3D renderer.

```js
const { Model, preset, check } = require('./main.js')
const project = preset('parcel')
const shift = new Model(project)
shift.advance(60_000).command({ type: 'stop', id: 'sort' })
shift.advance(180_000).command({ type: 'resume', id: 'sort' })
shift.advance(shift.end)
console.log(check(shift.report()).counts)
console.log(shift.trace(1))
```

| Extension | Start here |
|---|---|
| Set up a site, add nodes and change rules | [Projects](docs/CONFIG9.md) and [editing functions](kit/design.js) |
| Run parameter sweeps, CSV inputs and matched tests | [CLI reference](docs/CLI9.md) |
| Write a policy or subscribe to live events | [Engine reference](docs/ENGINE9.md) and [simulation code](kit/engine.js) |
| Modify pathfinding and automatic placement | [Routing](docs/ROUTES9.md) |
| Customize the 3D view and replace visual assets | [Scene](docs/SCENE9.md) |
| Verify counts, timing and capacity | [Independent audit](docs/CHECK9.md) and [benchmark report](results/benchmark9.json) |

## What the numbers mean

This is a discrete-event process and queue model. A handoff occurs at a modeled exit. An arrival refused at intake is counted once and leaves. Accepted parcels still in the system at cutoff are reported separately. Each simulation supports a 4–200 m span per axis, up to 64 stations including one source and multiple exits, 100 obstacles, up to 64 parallel servers per process, and up to 100,000 arrivals over 1–1,440 minutes.

The workflow is acyclic. Model a second inspection with another station. Shared transport lanes have travel time and unlimited simultaneous capacity. The renderer shows representative equipment, workers and queue contents, plus up to 250 simultaneous transfers. A station always takes one logical tile even when it represents many workers. The model does not calculate rigid-body contact, ergonomic clearance, labor sharing, damage, replenishment or equipment cost. A valid plan still needs real-world engineering and operational review.

## Contribute

See [CONTRIBUTING.md](CONTRIBUTING.md) for a reproducible way to propose a workflow or model change. Parcel Shift is released under the [MIT license](LICENSE). Keep the copyright and license notice with copies and substantial portions of the software.

