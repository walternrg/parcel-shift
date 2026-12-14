# Connecting hubs and testing departures

[Parcel Shift](../README.md) runs each hub as a separate warehouse. A parcel becomes eligible for its next departure when it reaches a modeled exit. The next floor receives that parcel only after the trip and its share of unloading. A warehouse can finish its work on time while a connection still fails.

## A parcel misses the cutoff by 2.663 seconds

The [Atlantic connections example](../examples/network-demo.json) sends 1,100 priority parcels from Miami and 800 standard parcels from Bogotá through Madrid to Barcelona. All schedules, routes and capacities are synthetic.

Try this from the repository root in Node.js. The first leg, `West`, arrives 75 minutes late. Test what happens if the scheduled Madrid departure called `Early` moves later.

```js
const {network} = require('./main.js')
const delayed = network.demo()
delayed.legs[0].delay = 75
const before = network.run(delayed, {traceId:764})
console.table(before.parcels[763].trace)
console.table(network.sweep(delayed, 'Early'))

const revised = structuredClone(delayed)
revised.legs.find(t => t.id === 'Early').depart += 15
const {reference, proposal, gained, lost} = network.compare(delayed, revised)
console.log(reference.totals, proposal.totals, gained, lost)
```

Parcel 764 is ready in Madrid at 50,402,663 ms. Booking closes at 50,400,000 ms. It takes the later connection and finishes 35 minutes and 22.417 seconds past its promise. With the 15-minute schedule change, it catches `Early` and finishes 14 minutes and 26.890 seconds ahead of its promise.

| Scenario | On time | Late | Refused | Other outcomes |
|---|---:|---:|---:|---:|
| Original timetable, no delay | 1,807 | 0 | 93 | 0 |
| West delayed 75 min | 1,563 | 337 | 0 | 0 |
| Same delay, Early rescheduled +10 min | 1,782 | 118 | 0 | 0 |
| Same delay, Early rescheduled +15 min | 1,876 | 24 | 0 | 0 |
| Same delay, Early rescheduled +20 min | 1,768 | 132 | 0 | 0 |
| Same delay, Early rescheduled +45 min | 1,227 | 673 | 0 | 0 |

Among the tested five-minute increments, **+15 minutes** gains 313 on-time parcels and loses zero relative to the delayed case. All 800 standard parcels remain on time. Waiting longer gives priority parcels less time to clear Barcelona. The best tested shift applies only to this incident and these assumptions.

**Rescheduling changes who can board.** Increasing `depart` also moves the booking cutoff. Adding 15 minutes to `Early.delay` instead leaves that cutoff fixed. With the same delayed inbound leg, that alternative still finishes only 1,563 parcels on time.

**The original timetable has a different problem.** Unloading from Miami and Bogotá overlaps at Madrid. The scan station reaches its limit of 180 reserved and occupied places even though its shift-wide utilization is only about 16%. Madrid refuses 93 intake offers. Separating the arrivals with a 75-minute delay clears that burst but loses connections. To see why original 946 was refused, use its local Madrid ID, 1177, from the network trace.

```sh
node kit/cli.js network @demo --trace 946
node kit/cli.js network @demo --hub MAD | node kit/cli.js trace - 1177
node kit/cli.js network @demo --hub MAD | node kit/cli.js run -
```

## Create a scenario

This complete two-hub example has two parcels and space for one on the only departure. Save it as `pair.json` and run `node kit/cli.js network pair.json --csv`.

```json
{
  "version": 1,
  "name": "Express pair",
  "start": "2026-02-16T18:00:00Z",
  "hubs": [
    {"id":"A","project":"minimal"},
    {"id":"B","open":60,"zone":"America/Bogota","project":"minimal"}
  ],
  "services": [
    {"id":"Express","route":["A","B"],"due":100,
     "feed":[{"at":1000,"kind":"regular"},{"at":7500,"kind":"heavy"}]}
  ],
  "legs": [
    {"id":"Run1","from":"A","to":"B","depart":30,"cutoff":5,
     "minutes":40,"capacity":1,"unload":2}
  ]
}
```

**Clock.** Set `start` to a UTC timestamp with seconds fixed at zero in the format shown. Schedule fields use integer **minutes** from this common start, or durations in minutes. Feed rows, trace events and CSV times use integer **milliseconds** from the same start. A hub's `zone` is for local display. It never shifts the schedule. Convert an event to UTC with `new Date(Date.parse(scenario.start) + event.at).toISOString()`.

**Identifiers.** Use unique IDs within each list. Begin with an ASCII letter, then use letters, digits, underscores or hyphens up to 24 characters in total. IDs are case-sensitive. Names accept 1–80 characters. The version defaults to 1 and the name to `Courier network`. Unknown fields are rejected.

| Input | Rules |
|---|---|
| `hubs` | Up to 64 hubs. Each requires `id` and `project`. Optional `name` defaults to the ID, `zone` to UTC and `open` to minute 0. Use an IANA time zone supported by the runtime. |
| `project` | A [floor project](CONFIG9.md) object or a preset name such as `minimal`. Omit the floor feed. Incoming services determine intake volume, class and time. The project's duration, seed, staffing, layout and [shared aisles](LANES10.md) still apply. |
| `services` | 1–256 services. Each specifies `id`, an ordered `route` of at least two hubs, and `due` between 1 and 43,200. Due is the final handoff deadline for the entire service. Optional `priority` is 0–99 and defaults to 1. Smaller values board first. |
| Generated demand | Supply `volume`. One seeded draw per equal time interval places arrivals between `first` and `last`. Both default to minute 0 when omitted. If only `first` is given, all arrive then. `seed` defaults to 1 and accepts 0–4,294,967,295. Integer `flagPct` and `heavyPct` default to zero and must sum to at most 100. |
| Fixed demand | Supply `feed` with sorted rows of `at` from 0 to 2,592,000,000 ms and `kind` equal to `regular`, `flag` or `heavy`. Volume defaults to the row count and must match it. Each service needs at least one parcel. Combined demand is capped at 100,000 originals. |
| `legs` | 1–512 departures. Each requires `id`, distinct hub IDs `from` and `to`, scheduled minute `depart`, transit duration `minutes` of at least one and parcel `capacity` from 1 to 100,000. Repeat a hub pair with different IDs for multiple trips. |
| Trip adjustments | Optional `cutoff` is the lead time before departure, from zero through `depart`. `delay` is additional time before movement. `unload` is a total duration of 0–1,440 minutes. All three default to zero. Set `cancelled` to true to skip a trip. |

Unless a tighter range is given, minute inputs accept 0–43,200. Derived arrival or closing times may extend beyond that input range. Each consecutive hub pair on a service must have a listed leg. The full graph, including cancelled trips, must be acyclic. Represent successive visits with different hub IDs. Each such ID has its own resources.

## Dispatch and accounting

1. **Intake.** Process hubs in upstream-to-downstream order. Sort inbound parcels by arrival time, then original ID. Early arrivals wait for opening and count in `early`. A hub closes at `open + project.minutes`. Intake exactly at closing still gets offered. A later arrival ends as `closed`.
2. **Floor.** Each accepted original follows the [station workflow](ENGINE9.md). Any exit releases it to the next hub in its service route or completes its final handoff. Service priority applies to booking. Station queues use the floor's ordinary arrival order.
3. **Booking.** For each hub pair, skip cancelled trips and order the others by booking close, actual departure and leg ID. A parcel is eligible when ready by `depart - cutoff`, inclusive. Allocate places by priority, earliest promise, earliest readiness and then original ID. Freight keeps its booking through a delay. A full trip increments `denied` for each eligible parcel left behind. Those parcels can try later trips. One original may be denied several times and still arrive on time.
4. **Transit.** Actual departure is `depart + delay`. Landing adds `minutes`. Unloading releases parcels evenly in booking order. Original number `i` in the load, counting from one, reaches intake after an additional `ceil(unload × 60000 × i / loaded)` ms. Zero unload releases the entire load together.

The CSV from the two-hub example contains one terminal row per original in its network ID order.

```csv
id,service,kind,start_ms,promise_ms,status,hub,event_ms
1,Express,regular,1000,6000000,onTime,B,4342117
2,Express,heavy,7500,6000000,noConnection,A,1500000
```

`start_ms` is the first inbound time, including any wait before opening in the resulting elapsed time. `promise_ms` is the service deadline. `hub` and `event_ms` identify where and when the terminal outcome was recorded. Only `onTime` and `late` represent completed final handoffs. This export has a different schema from the single-floor observation CSV.

| Terminal status | Recorded event |
|---|---|
| `onTime` or `late` | Final handoff at or before the promise, or after it, respectively. |
| `noConnection` | No usable departure remains. Recorded at the later of readiness and the last active booking close. With all trips cancelled, recorded at readiness. |
| `refused` | A floor rejects intake because the selected destination or staging place has no room. |
| `unfinished` | A parcel remains inside a floor at that shift's cutoff. |
| `closed` | Arrival falls after the destination shift ends. |

For each hub, arrivals equal closed, refused, unfinished and handed parcels combined. Handed parcels split into final handoffs, onward loads and failed connections. Sum terminal statuses across services to reconcile originals. Summing hub arrivals counts parcels repeatedly as they move.

## CLI and JavaScript reference

Each [CLI](CLI10.md) invocation accepts one output option. Supply a scenario path, `@demo` or `-` for standard input. The default JSON summary contains totals, service ledgers, hubs and legs.

```sh
node kit/cli.js network @demo --project > original.json
node -e "const n=require('./original.json'); n.legs[0].delay=75; console.log(JSON.stringify(n))" > delayed.json
node kit/cli.js network delayed.json --sweep Early
node kit/cli.js network delayed.json --trace 764
node kit/cli.js network delayed.json --csv > outcomes.csv
node kit/cli.js network @demo --compare delayed.json
node kit/cli.js network delayed.json --hub MAD > madrid.json
```

Use `require('./main.js').network` in Node or `ShiftNetwork` in the standalone app. The [implementation](../kit/network.js) exports these functions.

| Function | Result |
|---|---|
| `demo()`, `normalize(data)` | A fresh example or a validated copy with defaults and expanded floors. |
| `run(data, {traceId, keepHub})` | A full result including `parcels`. Both options are optional. The requested original gains a `trace` list. A requested floor appears as `hubProject` or null when it had no in-shift offers. The CLI rejects an empty hub export. |
| `csv(result)` | Terminal outcome CSV for a full run. |
| `compare(a, b)` | Full `reference` and `proposal` plus counts of original IDs gaining or losing on-time status. Both scenarios must match start, ordered service IDs, origin and final hubs, promises, and original demand times and classes. |
| `sweep(data, legId)`, `steps(data, legId)` | An array or a generator of changes from 0 through +45 minutes in five-minute steps within the departure limit. Each row reports on-time count, gains and losses versus change zero. Choose an active trip. |

Original IDs start at one and follow service order, then feed order within each service. Within a hub, a trace's `intake.localId` is the one-based floor ID. Exported hub projects preserve the original ID in `feed[].key` for consistent random draws across reordered arrivals. Keep that JSON when reproducing a floor. The two-column arrival CSV drops draw keys.

## Calibrate before using a timetable

Start with anonymized inbound scans, each floor's observed handoffs or refusals, real departure cutoffs, actual timings, vehicle limits and unloading scans. Reconcile time zones and clock drift before assigning elapsed times. Separate shifts used for fitting from later shifts reserved for testing. Compare simulated queue peaks, refusals and completion times at each hub first. Then compare boarding, carried-over demand, missed connections, and final handoff error by service on the reserved dates. Include peak days and disruptions. Record discrepancies even when the total on-time count looks right.

The network has one shift per hub, fixed itineraries, parcel slots, [optional mass and volume limits](CARGO11.md) and evenly paced unloading. It assumes unlimited waiting outside a hub before opening and after a floor handoff. There is no shared vehicle fleet, geometric packing, dock contention, mid-trip diversion, customs time distribution or automatic next-day recovery. Model relevant handling as explicit floor steps where feasible. A timetable sweep explores one fixed scenario. A courier would still need trials across measured demand and delay conditions, plus independent operating review, before changing a real schedule.
