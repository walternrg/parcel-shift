# Parcel Shift

**Would a faster machine actually get more orders out on time?**

Parcel Shift is a free, MIT-licensed simulator for warehouses and courier networks. Test an equipment quote against changes to the route and the order of work. Follow individual shipments in 3D to see where they waited and which deadlines changed. Run offline in a browser or with Node.js.

**[Protect individual deadlines](https://walternrg.github.io/parcel-shift/?v=0.29.0#protect)** · **[Find and fix failures](https://walternrg.github.io/parcel-shift/?v=0.29.0#solve)** · **[Test a receiver stop](https://walternrg.github.io/parcel-shift/?v=0.29.0#receiver)** · **[Test the unloader](https://walternrg.github.io/parcel-shift/?v=0.29.0#unload)** · **[Test a full station shift](https://walternrg.github.io/parcel-shift/?v=0.29.0#cell)** · **[Test mixed cartons](https://walternrg.github.io/parcel-shift/?v=0.29.0#physics)** · **[Prevent queue overflow](https://walternrg.github.io/parcel-shift/?v=0.29.0#appointment)** · **[Test stop recovery](https://walternrg.github.io/parcel-shift/?v=0.29.0#continuity)** · [Find a workable plan](https://walternrg.github.io/parcel-shift/?v=0.29.0#search) · [Stress test a quote](https://walternrg.github.io/parcel-shift/?v=0.29.0#risk) · [Check recorded shifts](https://walternrg.github.io/parcel-shift/?v=0.29.0#backtest) · [Test 24 shifts](https://walternrg.github.io/parcel-shift/?v=0.29.0#space) · [Try Before you buy](https://walternrg.github.io/parcel-shift/?v=0.29.0#buy) · [Compare cart routes](https://walternrg.github.io/parcel-shift/#cart) · [Download the source](https://github.com/walternrg/parcel-shift/archive/refs/heads/main.zip) · [Use local data](docs/SHIFT-INPUT15.md) · [Contribute](CONTRIBUTING.md)

## Did the fix make someone else's delivery late?

[Inspect an affected carton](https://walternrg.github.io/parcel-shift/?v=0.29.0#protect) using **Cartons**. On synthetic day D15177, the upgraded equipment cleared its queue earlier. A 35-minute break began 15 seconds before the next pair arrived. The front carton of P0644 went from 12 minutes early to 13 minutes late.

The protected search rejects any design that turns even one on-time carton into a miss. It can also test a different break rule. A simulation of the original line runs alongside the upgrade and signals when that line begins its break. The upgraded line can keep working until the signal arrives. The full break and latest start still apply.

| Same 48 synthetic test days, 9,504 paired cases | Recovered deadlines | Newly missed | Cases with any new miss |
| --- | ---: | ---: | ---: |
| Equipment change alone | 91,036 | 8,862 | 2,611 |
| Same equipment with coordinated break | 82,210 | 0 | 0 |

The selected design cost $11,700 in the example, assuming no extra integration cost. On [3,000 more simulated days](examples/protect-stress.json) the protected plan made **zero previously on-time cartons late** in 594,000 comparisons. It still left 1,268,736 late carton outcomes across those repeated cases. Counts reflect hypothetical stress tests on one type of paired line.

**Where it fails** · The example assumes 20-second restarts with 20 seconds of additional delay allowed. With both restarts at 49 seconds in a D862 incident, the plan loses its required spare space. Repeating the wider screening study with the same equipment calls for four more carton places and $12,300 total, beyond both the budget and available floor space. Choose **Evidence** to inspect the calculation or **Set limits** to use local shifts and prices.

[See the example, limitations and reproducible commands](docs/PROTECT29.md).

[![An operator moving two cartons to a shipping bay on a roller platform cart](docs/cart.png)](https://walternrg.github.io/parcel-shift/?v=0.29.0#buy)

## Which fix survives a bad shift?

[Run the automatic search](https://walternrg.github.io/parcel-shift/?v=0.29.0#solve). Start with two cartons per cycle. The solver finds the busiest ten minutes, tests overlapping and repeated equipment stops and traces the first blocked pair. Remove each problem in the replay to see which limits still fail.

On synthetic day D862, **224 cartons needed 170 waiting places**. Even removing both sets of stops left 170 waiting, with no room for the required four spare places. The example search considered 8,960 combinations of new or reused space, grip maintenance, break timing and restart improvements.

| Illustrative change | Cost | Screening result |
| --- | ---: | --- |
| Target 20-second restarts on both machines and add 8 intake places | $10,500 | Fails 300 cases when restarts slip |
| Same targets and 14 extra intake places | $11,400 | Moving the stops 35 seconds leaves just two spare places |
| Same targets and 16 extra intake places | $11,700 | Passes 5,994 cases, including restarts taking 40 seconds |

The final design was fixed before testing 48 different synthetic days. The starting line failed on 17 days. The proposed design passed every tested case, although 174 of the 9,504 paired comparisons had more late cartons. Scenarios reuse the same shifts. These counts do not predict failure rates at a site.

Choose **Set limits** to change quotes, exclude actions, set a budget and load two sets of anonymous shifts. **Trace failure** shows the timed events. **Evidence** lists vetoes, deadline tradeoffs and the additional 3,000-day check. [Review assumptions and reproduce the study](docs/SOLVE28.md) before relying on a result.

## What happens when the receiving line stops?

[Follow the first blocked pair](https://walternrg.github.io/parcel-shift/?v=0.29.0#receiver). The compact transfer from the previous study had two spare intake places. After 350 pairs, reduce the assumed grip on one belt. Stop the downstream processor for four minutes during a surge. The station has to hold pair P0422 for 214 seconds.

| Same 2,000 cartons on synthetic day D862 | Peak / intake places | Late | Shift |
| --- | ---: | ---: | --- |
| Two receiving positions, one per pair | 192 / 170 | 58 | Fail |
| Thirteen positions using extra space | 170 / 170 | 37 | Pass |
| Thirteen positions using intake space | 170 / 148 | 37 | Fail |
| Two positions with restart in 20 seconds | 170 / 170 | 37 | Pass |

**Check where the extra space comes from.** On 3,000 new synthetic days, each tested 30 ways, the original layout failed 14 scenarios. Adding 11 pair positions cleared every tested case when intake kept all its space. Taking 22 places away from intake caused 195 failures. Restoring service in 20 seconds also cleared the tests. The model cannot establish whether a site can achieve that recovery time.

Choose **Size the buffer** to check each position count, or **Compare shifts** to replay a case where all 2,000 cartons met their deadlines and intake still overflowed. [Inspect the model and reproduce the challenge](docs/RECEIVER27.md).

## Can two cartons actually unload in 4.25 seconds?

[Replay the powered handoff](https://walternrg.github.io/parcel-shift/?v=0.29.0#unload). Both cartons start where the roller solver leaves them. Compare two sideways transfers using the same loads, drive assumptions and stop policy. The 5 kg carton limits acceleration because of its lower assumed grip.

| Example route | Transfer | With 250 ms extra wait | Peak waiting with delay |
| --- | ---: | ---: | ---: |
| 1,050 mm | 4.564 s | 4.814 s | 176 of 170 |
| 680 mm | 3.861 s | 4.111 s | 168 of 170 |

The shorter route meets the shift requirements on 3,000 synthetic days under both timing assumptions. It has **two spare places** at the delayed peak. Lowering one belt friction input from 0.07 to 0.06 pushes the delayed transfer to 4.343 seconds. Check that assumption before treating the layout as viable.

[See the equations, hardware reference and limits](docs/UNLOAD26.md) · [Reproduce the extended test](tools/unload-stress.js)

## Would a passing stop test keep up for a whole shift?

[Run 2,000 parcels through one paired transfer station](https://walternrg.github.io/parcel-shift/?v=0.29.0#cell). Hold the roller speed, two carton types, deadlines and 35 minutes of downtime fixed. Changing when the station pauses takes the example from 0 to 68 passing scenarios out of 72. Waiting for the queue to clear within a fixed window passes all 72.

Then four of the next 1,000 synthetic days break the flexible rule. Select **Inspect failures & fix** to see why. On one shift, 194 cartons need 170 waiting places and 130 miss their deadlines. The first tested unload time that clears every repeat is 4.25 seconds per pair. That leaves zero spare waiting places at peak. The result is a target to investigate, with no evidence that a physical unloader can meet it.

[Reproduce the test, import anonymous pairs or inspect the assumptions](docs/CELL25.md). All example days are synthetic.

## What can two identical cartons hide?

[Replay the mixed-load failure](https://walternrg.github.io/parcel-shift/?v=0.29.0#physics). Two 45 kg cartons stop inside their zones. Replace the second with a 5 kg low-grip carton and it crosses its boundary at 0.195 m/s. Compare that run with a lower request, edit either load or inspect the 3D replay at quarter speed.

The simulator checks its force, torque and power against a published Interroll calculation. It also checks motion, support reactions and energy accounting. The example tests 64 combinations at three time steps and challenges the chosen request on 96 additional cases. [See the equations, limits and reproducible tests](docs/PHYSICS24.md). These are synthetic engineering checks. No warehouse deployment or measured field accuracy is claimed.

## Can you fix an overflow before buying equipment?

[Compare two inbound appointments](https://walternrg.github.io/parcel-shift/?v=0.29.0#appointment). The same 240 parcels arrive earlier with their original deadlines. On one synthetic shift the outside queue falls from 186 to 72. On a second, a 47.74-second overflow disappears and 17 more parcels finish on time.

**Test how late the supplier can be.** Select the 02:40 stress case and set the delay to ten minutes. The first plan needs 180 places against a limit of 170. If a 35-minute advance is possible, the revised plan needs 126 places on that same shift. A fixed-arrival floor change failed on fresh shifts. Both appointment examples depend on earlier supplier release and dock availability.

[Read the evidence and test your own shifts](docs/APPOINTMENT23.md). Each appointment was checked on 24 separate synthetic days, with 23,664 cases per plan. No observed warehouse performance is implied.

## Would 24 good shifts be enough to buy equipment?

[Replay a 47.74-second overflow](https://walternrg.github.io/parcel-shift/?v=0.29.0#continuity). A 2,000-parcel shift delivers 1,983 on time and still runs out of waiting space. Inspect the exact arrival and admission events that pushed the queue from a 170-place limit to 173.

The planner screens 36 layouts with the same staff, machines and total waiting places. The selected layout moves 16 places to intake, shortens the cart route and recognizes a stop already in progress when the break window opens. It meets the 95% on-time and 170-place limits on all 24 separate synthetic shifts across 379 cases each.

**Two checks reveal where it fails.** A stop ten minutes before the window causes 18 of those shifts to overflow. Then one of 1,000 additional synthetic shifts overflows when we retest just the two limiting stop times. [Inspect the assumptions, reproduce the larger check or use anonymous shift files](docs/CONTINUITY22.md).

## Can one minute change the decision?

[Search 64 plans](https://walternrg.github.io/parcel-shift/?v=0.29.0#search) for an eight-hour shift handling 2,000 parcels with 170 waiting spaces and a 95% on-time target. All eight options with the original break request fail. Three pass after allowing other request times. The lowest projected worst-case cost comes from shortening the route to 5 m, keeping arrival order and requesting a full 30-minute break when dispatch stops inside an approved window.

**That plan is sensitive to when the stop begins.** On 24 additional synthetic shifts it passes every main case. Move the start of a 35-minute stop one minute before the window opens and all 24 shifts miss a limit. The operator waits for the fallback time. At the window opening, one shift still needs six more spaces.

Inspect a rejected plan to see the first failure. Compare the same parcels under two break schedules, then [run the search with local arrival files](docs/PLAN-SEARCH21.md). The search holds staffing fixed. Validate the signal, schedule, costs and route on site before committing money.

## What if the machine runs slower than quoted?

[Stress test a $25,000 quote](https://walternrg.github.io/parcel-shift/?v=0.29.0#risk) on six synthetic shifts. Compare eight fixed plans, then check the selected plan on 24 other shifts. With 170 outside spaces and no service minimum, two plans survive every case. Both shorten the route. Only one buys equipment.

| Operating conditions | Projected effect of buying over 250 shifts |
|---|---:|
| 1.25 seconds to load and again to unload, 18-minute dispatch stop | Saves $7,250 |
| 2.25 seconds at each end, 18-minute stop | Adds $20,666.67 |
| 1.25 seconds at each end, 35-minute stop | Saves $5,416.66 |
| 2.25 seconds at each end, 35-minute stop | Adds $21,166.67 |

**Enter 95% on time per shift.** None of the plans qualifies at 170 spaces. Then try **228**. The short route with deadline order and no purchase fits the first six shifts. It still exceeds capacity on four of the 24 additional shifts. [Read the assumptions and run a local study](docs/QUOTE-RISK20.md).

## Would the model have caught last week's overflow?

[Replay three synthetic shifts](https://walternrg.github.io/parcel-shift/?v=0.29.0#backtest). On the first shift both runs deliver all 2,000 parcels on time. A quarter second of extra intake work per item changes the peak queue from 134 to **162**. With 150 places, the model misses almost ten minutes of overflow. The other two shifts show the effects of slow loading and a longer stoppage.

In **Cart → Before you buy → Check recorded shifts**, compare a fixed operating plan with anonymous arrival, intake and unloading records. Set error limits first. The report flags missed and false overflows, incorrect delivery predictions and missing observations. [Run a local backtest](docs/BACKTEST19.md) with up to 100 shifts and 250,000 arrivals. The test covers the current operation. A proposed change still needs evidence from a pilot.

## Can a warehouse hit every deadline and still run out of room?

[Compare two fixed plans on 24 shifts](https://walternrg.github.io/parcel-shift/?v=0.29.0#space). Both deliver all 48,000 synthetic parcels on time. On shift 5 the plan without new equipment needs **155 places outside intake**. Only 150 are available. It spends just over six minutes above the limit.

Select **Test with 155 spaces**. If those five places are already available, the equipment adds $28,750 over 250 shifts without recovering a single deadline. Change the extra pickup time from 3 to 3.25 seconds and even the equipped plan needs 164 places at peak. [See how to test your own shifts](docs/SPACE18.md) with up to 24 local CSVs, one per shift.

## When does a $25,000 upgrade pay off?

In **[Before you buy](https://walternrg.github.io/parcel-shift/?v=0.29.0#buy)**, a warehouse moves a cart drop-off from 12 m to 5 m away. The equipment quote halves loading and unloading time. Try **Off**, **+3 s** and **+4 s** to see what happens when a worker can pick the earliest deadline first.

| Picking rule on the 5 m route | On time without upgrade | On time with upgrade | Peak waiting without upgrade | Cost of adding equipment over 250 shifts |
|---|---:|---:|---:|---:|
| Arrival order | 1,868 | 1,948 | 76 | $11,250 less |
| By deadline, 3 s extra | 2,000 | 2,000 | 134 | $28,750 more |
| By deadline, 4 s extra | 1,917 | 1,944 | 238 | Both exceed the 150-item limit |

The [eight-plan study](docs/PURCHASE-STUDY17.md) compares the cheapest feasible option with and without equipment. Each option can keep the old route or use the new one. Each sees the same 2,000 synthetic arrivals, staff and cutoffs. The illustration assumes a $2,000 route change, free queue setup and no additional queue operating expense. **Edit quote & costs** lets you replace these assumptions. Use **Compare in 3D** to inspect the deliveries behind the totals.

**Try 2,050 items and select Require all deadlines.** At +3 s, the short route meets all 2,050 deadlines with or without equipment. It needs 188 waiting spaces without the upgrade and 174 with it. No plan meets both requirements with only 150 spaces. The comparison leaves the price verdict blank.

To test your operation, open **Cart → Choose shift**, load an anonymous CSV and choose **Before you buy**. Data stays in the browser. Check queue access, travel time, peak waiting space and delivery costs on site before making a purchase. To repeat the comparison across 24 additional synthetic shifts, run `node tools/queue-purchase-study.js`.

## What does one second per item cost?

Open **[Compare queue order](https://walternrg.github.io/parcel-shift/#queue)**. The example has four floor workers, a dedicated cart operator, a 5 m route, an 18-minute dispatch stop and a 30-minute operator break. An item counts as delivered when unloading at the bay finishes. The trial takes the earliest known deadline first in upstream queues. Both plans load the cart in staging order.

Choose **3 s**, then **4 s** for the extra effort to retrieve the right item at intake. Watch both the gained and the newly missed deadlines.

| Synthetic shift | On time at bay | Gained | Newly missed | Peak outside intake |
|---|---:|---:|---:|---:|
| Arrival order | 1,868 | 0 | 0 | 76 |
| Earliest due, no added pick time | 2,000 | 132 | 0 | 73 |
| Earliest due, 3 s extra | 2,000 | 132 | 0 | 134 |
| Earliest due, 4 s extra | 1,917 | 107 | 58 | 238 |

Use **Trace items** to see the particular shipments behind those counts. Across [24 additional synthetic shifts](docs/CART-ORDER16.md), the 3 s trial met all 48,000 deadlines. Allowing 4 s left 1,984 missed. The crossover depends on the assumptions. Confirm retrieval time, available staging space and the ability to access each queue before applying a change.

## Follow a loaded cart

In **[Cart](https://walternrg.github.io/parcel-shift/#cart)**, select **First trial miss** and **View trip 647**. The first pair misses by 1.677 seconds. The [two route plans](docs/CART16.md) use continuous cart coverage. Test a break and compare both at the same instant. A full staging area ties up dispatch positions and can block work all the way back to receiving.

- The [motion model](docs/CART-MOTION16.md) uses cart and payload mass, rolling resistance, push force, power, acceleration and braking. The [3D replay](docs/CART-SCENE16.md) follows the trip clock through loading, travel, unloading and empty return.
- **Check real times** fits a speed cap on a subset of [anonymous observations](docs/CART-FIELD16.md) and reports error on separate trips. The bundled observations are synthetic. A closer timing fit alone cannot verify an entire shift.
- **Choose shift** includes parcels, fulfillment, returns and wholesale. For a custom operation, open Shift, import anonymous arrivals and select **Test this plan**. One dedicated operator is added to the selected floor. Working data stays in the browser.
- Every comparison has a [separate ledger check](docs/CART-CHECK16.md). The [cart CLI](docs/CART-CLI16.md) and the browser use the same event engine.

Run the cart comparison and the six-condition queue study from the repository root with Node.js 22.2 or later.

```sh
node tools/cart.js
node tools/cart-study.js
```

## Where would one more pair of hands help?

**[Open the shift planner](https://walternrg.github.io/parcel-shift/#shift)**. This workspace measures dispatch completion. Use Cart to include the following trip to the shipping bay.

[![Four people processing a simulated shift at receiving, a roller line, the rear review bench and dispatch](docs/shift.png)](https://walternrg.github.io/parcel-shift/#shift)

Choose **Parcel cross-dock**, **Order fulfillment**, **Returns inspection** or **Wholesale cases**. Set staffing, queue space, task times and downtime. Import an [anonymous CSV](examples/shift-manifest.csv) locally, or try the synthetic examples without uploading anything.

In the [2,000-item example](docs/SHIFT15.md), moving one of four people from receiving to dispatch raises on-time completions from 1,323 to 2,000. The trial still needs space for **59 waiting units outside intake**. Choose **Assign to staff** to count conveyor handling at the benches. Choose **Stress test** to see what happens with slower work, a longer stop, less space or more exceptions.

- Use **Stop event** to compare the [3D workstations](docs/SHIFT-SCENE15.md) at the same instant. Click an item reference to inspect the handoff times.
- The [independent ledger check](docs/SHIFT-CHECK15.md) reconciles arrivals, individual visits, queue capacity and time spent stopped or blocked. [Stress results](docs/SHIFT-STRESS15.md) show who loses a deadline under each change.
- All published cases use invented demand. Check handling equipment, staffing, floor space and cycle times against actual operations before deciding.

Run from the source directory with Node.js 22.2 or later.

```sh
node tools/shift.js parcel
node tools/shift.js returns --export plan > returns-plan.json
node tools/shift.js --plan returns-plan.json --manifest examples/shift-manifest.csv
```

## Other workspaces

**[Open the 3D hub](https://walternrg.github.io/parcel-shift/)** · [Test a powered conveyor](https://walternrg.github.io/parcel-shift/#machine) · [Follow parcel 764](https://walternrg.github.io/parcel-shift/#motion) · [Set a service target](https://walternrg.github.io/parcel-shift/#target) · [Explore global routes](https://walternrg.github.io/parcel-shift/#globe) · [Read a decision brief](https://walternrg.github.io/parcel-shift/#decision) · [Try a warehouse shift](https://walternrg.github.io/parcel-shift/#warehouse)

[![Cutaway of a cross-dock with an orange marker on the selected shipment](docs/hub.png)](https://walternrg.github.io/parcel-shift/)

## Which drive moves two 45 kg cartons faster?

[![Powered roller line with a cutaway transmission and two cartons](docs/machine.png)](https://walternrg.github.io/parcel-shift/#machine)

Open **[Machine](https://walternrg.github.io/parcel-shift/#machine) → Heavy → Compare drives**. On a level line with a rolling resistance coefficient of 0.06, the simulated 21:1 gearbox wins by 104 ms. Increase resistance to 0.08 and the 30:1 gearbox finishes first. Try **Jam → Sensor → Run** at quarter speed to see the carton stop before the rollers do.

The [contact model](docs/MACHINE14.md) uses [manufacturer ratings](docs/COMPONENTS14.md) and explicit assumptions for losses, grip and control timing. The frame and drives have not been tested at a facility. **Test Madrid network** shows how a different transfer time changes individual deadlines. In Recovery, the [motion check](docs/DOCK-AUDIT14.md) can rerun the selected hub when its illustrated motion exceeds the given speed or acceleration.

## One late feeder, two competing promises

A Miami departure is 75 minutes late. Madrid can wait for that freight, but some parcels from Hong Kong still have to connect in Barcelona for Paris. The [synthetic case](docs/INTERNATIONAL12.md) follows 4,040 original parcels across 11 hubs on five continents. The comparison ends at the final modeled hub handoff.

| Madrid → Barcelona | On time | Recovered | Newly missed | Added cost | Estimated net benefit |
|---|---:|---:|---:|---:|---:|
| Original timetable | 3,703 | 0 | 0 | $0 | $0 |
| Hold 15 min | 3,840 | 330 | 193 | $270 | $1,374 |
| Additional 400 slots at +20 min | 4,001 | 298 | 0 | $1,800 | $1,776 |
| Hold 15 min and add the trip | 3,847 | 337 | 193 | $2,070 | −$342 |
| Hold 10 min, found by search | 3,923 | 220 | 0 | $180 | $2,460 |

The example assigns $12 to each net gain in on-time handoffs. It protects existing on-time commitments and assumes a $2,500 budget. With these assumptions, **the extra trip saves 78 more deadlines than the 10-minute hold at an additional $1,620**. Change the costs, limits and priority rules before drawing conclusions for your operation.

1. Choose **Track → Play path**. Parcel 764 is still sorting when Madrid’s cutoff passes. It reaches the gate 2.660 seconds later. Select **After → Play path** to watch it board the extra trip.
2. Select **Hold 15 min → Full journey**. Parcel 1978 misses its onward connection by 3.544 seconds. All event times use the local hub’s time zone.
3. Choose **Find best hold**. A 10-minute hold saves 220 deadlines without losing any. At minute 11, **Trace the affected parcel** shows why parcel 2170 misses the cutoff by 1.043 seconds.
4. Select **Find best hold → Compare 10 min hold → Test delays**. At a 65-minute feeder delay, the same hold causes 70 new misses. Export the results or open a row to recompute the scenario.
5. Save a **Decision brief** with schedule times, alternatives and service impacts. Confirm trip availability and staffing before acting on any model output.

[![Interactive globe with scheduled transport links across the Atlantic and into Europe](docs/globe.png)](https://walternrg.github.io/parcel-shift/#globe)

**Global routes** lets you select a hub and open its processing floor. The [globe](docs/GLOBE12.md) shows aggregate traffic. The [3D dock](docs/DOCK13.md) tracks one shipment continuously. **Guided** shortens stationary waits. Choose **½×** to inspect a handoff or drag the slider to seek. Clock times come from simulated queues, capacity and scheduled trips. Neither view is a live vehicle tracker or a survey of a real facility.

The [parcel floor](docs/FLOOR-MOTION13.md) and [fulfillment workspace](docs/PICK-MOTION13.md) start at 1×. Workers, cartons, carts and progress counters share the simulation clock. Motion is illustrative. Validate contact, clearance and handling times against your own equipment.

## Plan to a service target

[Choose a target](https://walternrg.github.io/parcel-shift/#target) and compare the least expensive schedules that qualify. In this example the search tests 42 timetables. It tries each whole-minute hold from zero through 20, first alone and then with the same extra departure. Budget and priority rules apply to every trial.

| Required on time | Minimum parcels | Least expensive qualifying plan | Actual on time | Added cost |
|---|---:|---|---:|---:|
| 97% | 3,919 | Hold 10 min | 3,923 | $180 |
| 99% | 4,000 | Extra trip | 4,001 | $1,800 |
| 99.05% | 4,002 | Hold 1 min and add the trip | 4,023 | $1,818 |
| 100% | 4,040 | Hold 2 min and add the trip | 4,040 | $1,836 |

The 100% plan costs $36 more than adding the trip alone. It gets the remaining 39 parcels through on time. **1,324 final handoffs still finish later** than under the original timetable. Check those parcels and the physical availability of both trips.

Select **100% → Inspect qualifying plan → Test delays**. When the reported delay rises from 75 minutes to 80, the same plan leaves 105 late. Select **80 min** to rerun the search. A seven-minute hold plus the extra trip reduces that to seven. The tool reports the shortfall and the closest eligible timetable. A different route, departure or vehicle might do better.

Targets apply to all original parcels, including any that never finish. Counts round up to the next whole parcel. Service penalties, prices and operating assumptions are invented. Results concern a single modeled incident. The [command-line guide](docs/CLI12.md) includes reproducible target runs.

## Check the model on your own network

Use **Open data** to edit a [network](examples/international.json), import [anonymous arrivals](docs/MANIFEST12.md) and compare the original schedule with independent terminal records. Check false on-time predictions, false misses and handoff timing errors by service. Keep at least one operating day apart from tuning. Agreement with the original timetable alone cannot establish the effect of a proposed change.

Use the [recovery API](docs/RECOVERY12.md) or [command line](docs/CLI12.md) for repeatable studies. A separate 100,000-parcel example is available from the bottom of Recovery. Keep manifests and results private. All published examples are synthetic.

## Start in a browser

Open the [live simulator](https://walternrg.github.io/parcel-shift/) without installing anything. For offline use, download the [source ZIP](https://github.com/walternrg/parcel-shift/archive/refs/heads/main.zip), extract it and open **docs/index.html**. Everything runs locally. In Recovery, use **Open data** for inputs and **Decision brief** for results. In the floor editors use **Open / save**. The browser keeps edits in memory.

The examples are synthetic. This is a planning and verification tool. It does not control equipment or commit live inventory transactions.

## Follow one missing unit

[Open the warehouse](https://walternrg.github.io/parcel-shift/#warehouse) · [Fix a shortage](https://walternrg.github.io/parcel-shift/#rescue) · [Test 30 shifts](https://walternrg.github.io/parcel-shift/#series) · [Audit scans](https://walternrg.github.io/parcel-shift/#custody)

[![Three pickers following computed routes in the four-aisle sample](docs/fulfillment.png)](https://walternrg.github.io/parcel-shift/#warehouse)

In **Fulfillment**, select **First missed deadline · O085**. The order needs two units of S05, but only one is free. The stock arrives almost ten minutes after the packing deadline. Select a timestamp to inspect the floor, or **Test earlier stock** to move just that receipt. Staffing, stock quantity and the other orders stay fixed.

| Compare the same 270 orders | Original receipt at minute 48 | Proposed receipt at minute 36 |
|---|---:|---:|
| Packed on time | 257 | 270 |
| Peak queue for packing | 12 | 14 |
| Packed orders left without transport | 17 | 0 |
| Arrived on time at the modeled destination | 154 | 188 |
| Arrived late | 99 | 82 |

**Minute 37 still leaves two orders late at packing.** At minute 36, all meet the packing deadline, although O120 finishes four minutes later than before. Select **Use proposed time → Plan departures**. The transport plan still leaves 82 late. The two departures, cutoff, transit time, vehicle slots and delivery promises are editable. Check the real availability of replenishment before treating this as an option.

See the [receipt experiment](docs/RESCUE11.md), [departure model](docs/DISPATCH11.md) and [command-line reproduction](docs/CLI11.md).

## Follow the change through 30 more shifts

[Compare packing and arrival deadlines](https://walternrg.github.io/parcel-shift/#delivery). Freeze the training decision at minute 36 and run 30 independent synthetic shifts with the same departure plan. Among 8,100 orders, on-time packing rises from 7,919 to 8,034 and on-time arrivals rise from 5,220 to 5,622. **411 orders gain their deadline, while nine lose it.**

Open shift 2. O120 and O126 both pack by their warehouse deadlines, yet miss the first departure under the revised plan. O266 loses space on the relief trip. One other order gains its deadline, leaving that shift two worse overall.

Use **Use my shifts** to evaluate other fulfillment projects against the current training floor. Select the receipt, supply independent order histories and adjust the two-trip plan. See the [evaluation guide](docs/RECEIPT-STUDY11.md).

## Check the cost of an improvement

[Run 30 new shifts](https://walternrg.github.io/parcel-shift/#series). The model searches 19 designs on one training shift and locks the selected bin assignments and cart policy before evaluation. On 8,100 other orders, walking falls from 211,722 m to 79,282 m. On-time packing rises from 7,919 to 7,961. That net gain of 42 hides **59 newly on-time orders and 17 newly late orders**. Seven days finish with fewer on-time orders. Inspect shift 6 for O117 and O139.

Use **Optimize layout** with a second project to try your own demand. See [selection rules and multi-day API](docs/SLOTTING11.md). Each simulated shift starts with its own inventory. The examples give no estimate of performance at a particular site.

## Bring your own operation

| Task | Where to begin |
|---|---|
| Recreate a picking shift | Use [a fulfillment project](examples/fulfillment.json), **Shift settings**, and **Orders & stock**. Set stock, pick faces, receipts, breaks, cart limits and packing space. Review the [model](docs/FULFILLMENT11.md) and [3D assumptions](docs/PICK-SCENE11.md). |
| Use recorded order lines | In **Open / save → Import order lines and stock**, download the current inputs as [CSV templates](docs/WAVES11.md). Keep identifiers anonymous. |
| Test the forecast | [Compare observed packing times](https://walternrg.github.io/parcel-shift/#actuals) for an independent shift. Every ID must appear. Check [timing errors and wrong decisions](docs/ACTUALS11.md), including unfinished work. |
| Investigate a label mix-up | [Scan audit](https://walternrg.github.io/parcel-shift/#custody) retains contradictory evidence and shows how rework changes each decision. [Event format and limitations](docs/CUSTODY11.md). |
| Plan freight capacity | [Cargo](https://walternrg.github.io/parcel-shift/#cargo) shows how a van can leave with seven empty slots while at both weight and volume limits. [Inspect a manifest](docs/CARGO11.md). |
| Model inbound parcels and sorting | [Parcel floor](https://walternrg.github.io/parcel-shift/#floor) opens the station editor, staffing experiments and observed floor validation. It retains earlier floor projects. The 0.9 HTML remains archived. |

The pick-and-pack study feeds its own two-departure plan. The separate network simulator models multiple parcel-processing floors with scheduled connections. Scan audit evaluates supplied event histories. Save each project in its own format.

![Parcel processing floor with two workbenches, a verification station and dispatch lanes](docs/kit.png)


## Investigate a smaller four-hub network

In the separate [1,900-parcel example](docs/NETWORK10.md), Miami and Bogotá feed Madrid. Madrid sorts the combined freight for Barcelona. Every parcel has a service promise at the final hub. The Miami departure is 75 minutes late.

1. In **Network**, select **Trace #764**. It misses the Madrid loading cutoff by 2.663 seconds. The next connection leaves it 35 minutes late.
2. Return to the network. Select **+15** in the chart, then apply that departure time. The original demand stays fixed. Trace the same parcel again. It finishes 14 minutes early.
3. Select **Reset to reference**. After testing departure times, select **Test multiple delays**. Each row represents another possible inbound delay. Select a cell to inspect gains and losses, then export the matrix.
4. On the network screen, select **Madrid** under Hub performance. Open it in Build, then **Run design → Finish → Traffic**. Each parcel has the same random draw key it had in the full network. Use the local intake number from its journey to trace the floor events.

| Madrid schedule in the 75-minute delay scenario | On time | Late | No final handoff |
|---|---:|---:|---:|
| Current departure | 1,563 | 337 | 0 |
| 15 minutes later | 1,876 | 24 | 0 |
| 45 minutes later | 1,227 | 673 | 0 |

The best move depends on the objective. Across [70 timetable tests](docs/STRESS10.md), moving the departure 25 minutes later maximized the worst on-time count, yet cost 209 on-time handoffs in one case. Moving it 15 minutes later preserved every previously on-time parcel across the seven tested delays. Those delays have no assumed probabilities.

## Try a larger network

Choose **100k example** in Network. Four hubs share 40 departures. A feeder delay of 20 minutes strands 2,340 parcels. Moving the last departure 15 minutes later gives all 2,340 a connection. **Only 888 more finish on time.** The [benchmark](docs/SCALE10.md) checks original IDs, terminal times and every hub count for three schedules.

In **Recovery → 100,000-parcel network → Service target**, the original timetable reaches 96,658 on time. A 98% target selects a two-minute hold and an extra trip with 2,500 slots for 98,066 on time. None of the 42 choices meets 99% within the limits. A seven-minute hold and the extra trip reach 98,468, leaving a shortfall of 532. Neither choice causes a new miss in this case. Reproduce the comparison with the same synthetic inputs.

```sh
node kit/cli.js recovery examples/network-scale.json --upstream West10 --connection Run20 --extra-slots 2500 --target 99
```

All published cases use synthetic data. These tests establish repeatability under the specified rules. They provide no estimate of a particular carrier’s performance.

## Questions you can test

| Decision | How to examine it |
|---|---|
| Can the same team clear a backlog? | Open the [staffing case](docs/TRIALS10.md) below the floor. A search moves one of ten workers from picking to packing. Across 12 new synthetic shifts, handoffs increase from 39,159 to 54,000. Review the time to handoff as well as the count. |
| Do two workstations compete for the same aisle? | Set **Facility & shift → Shared aisle spacing** above zero. Compare [crossing](examples/crossing.json) and [parallel](examples/parallel.json) layouts with equal travel distances. Inspect [reservation rules and limitations](docs/LANES10.md). |
| How close are predictions to actual work? | Open **Validate → Try two synthetic shifts**. Fit one service time on a training day. On the second day, mean absolute timing error falls from 107.8 s to 26.8 s, while status mismatches increase from two to four. [Reproduce both metrics](docs/FIELD10.md). |
| Where is a queue forming? | Stop a station and advance time. In **Forecast** inspect blocking, active work and staged transfers. **Traffic** counts completed trips through each aisle tile. A busy tile alone doesn’t prove a bottleneck. |

## Test an independent courier shift

**[Run a private carrier pilot](docs/PILOT.md)** with a fixed intake manifest and independent final outcomes. The included four-parcel exercise shows how two incorrect predictions disappear in an apparently perfect total.

- **Parcel floor** — Start with a [floor template](docs/CONFIG9.md) or a blank workflow. Move stations, set service times and resource pools, and route regular, flagged and heavy freight. Import anonymous arrivals with the two-column header `arrival_s,kind`.
- **Courier** — In **Network → Open / edit JSON**, use the [example](examples/network-demo.json) as a starting point. Enter the UTC start, hub time zones and operating windows, floor projects, arrival streams, scheduled legs, capacity, loading cutoffs, unloading times and promises. Select an individual departure for a change or cancellation.
- **Field check** — Gather one anonymous row per attempted intake, including failures. Use the [CSV format and separate training and check days](docs/FIELD10.md). For a real pilot, compare the model against measured outcomes before using recommendations. Review late, refused and stranded parcels by service as well as totals.

There is no sign-in, telemetry or upload service in the simulator. Projects and exports can contain private arrival rows and layouts. Use the offline copy for sensitive work, store exports privately and contribute only invented examples.

For data formats and limits, read the [network guide](docs/NETWORK10.md), [field validation guide](docs/FIELD10.md) and [command reference](docs/CLI10.md).

## Run from source

Node.js 22.2 or later. No third-party packages or installation step.

```sh
npm run verify
node kit/cli.js recovery @international --target 100
node kit/cli.js recovery @international --holds 20
node kit/cli.js recovery @international --plan hold --trace 1978
node kit/cli.js fulfillment @demo --trace O085
node kit/cli.js rescue @demo --project | node kit/cli.js dispatch -
node kit/cli.js network @demo --stress West,Early
node kit/cli.js network examples/network-scale.json --trace 100000
node kit/cli.js optimize @ecommerce --extra-workers 0 --train 3 --runs 12
node kit/cli.js field @parcel --observed examples/observed-demo.csv --calibrate examples/observed-training.csv --station sort
```

The network command’s `@demo` is the original timetable. The browser connection study adds the 75-minute inbound delay. Recreate the incident with the same JavaScript API used by the browser.

```js
const {network} = require('./main.js')
const plan = network.demo()
plan.legs.find(t => t.id === 'West').delay = 75
console.table(network.sweep(plan, 'Early'))
console.table(network.run(plan, {traceId: 764}).parcels[763].trace)
```

| Extend or verify | References |
|---|---|
| Program a layout and modify routing | [Project schema](project.schema.json) · [Editing API](kit/design.js) · [Pathfinding](docs/ROUTES9.md) |
| Run time forward and inspect events | [Engine](docs/ENGINE9.md) · [Aisles](docs/LANES10.md) · [Network](docs/NETWORK10.md) |
| Check results independently | [Floor audit](docs/CHECK9.md) · [Transfer audit](docs/CHECK10.md) · [Network scale checks](tools/network-benchmark.js) |
| Edit the interface | [3D renderer](docs/SCENE9.md) · [Traffic](docs/SCENE10.md) · [Page source](kit/page.html) · [Builder](build.js) |

## Scope

The [warehouse benchmark](results/warehouse.json) simulates 10,000 orders with 50,000 lines, 100 bins and 105,049 tasks. It verifies outcomes, work histories and stock conservation, including 761 unfinished orders. This mode permits up to 256 bins and 32 workers per role. Timed paths go around obstacles, but workers can pass through each other. Cart turns and case transfers are illustrative.

The [network example](https://walternrg.github.io/parcel-shift/#scale) allows up to 100,000 original parcels, 64 hubs, 256 services and 512 departures. Each hub has one shift and an acyclic floor workflow with up to 64 stations. Separate visits to the same location need separate hub IDs. Processing stations use dedicated resources. Shared aisle reservations are optional. Tiles are schematic. Vehicle contact, physical clearance and worker ergonomics require separate engineering checks.

Network trips have fixed travel times and parcel slots with optional aggregate mass and volume limits. A service follows a declared route. Final handoff means the parcel reached the last modeled hub exit. Customs decisions, geometric cargo fit, fleet availability, driver hours and doorstep delivery are outside this model. See [network assumptions](docs/NETWORK10.md) before interpreting results.

[Contributions](CONTRIBUTING.md) are welcome under the [MIT license](LICENSE).
