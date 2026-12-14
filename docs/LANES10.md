# Can two lines share one aisle?

A pair of deliberately small, synthetic shifts isolates the effect of sharing the floor. Both use the same three workers, the same 80 arrivals, identical processing times and the same four route lengths of 2, 3, 5 and 5 metres. Both run for 60 seconds. Only the two exit positions change.

In [Shared aisle](../examples/crossing.json), two flows enter a narrow corridor from opposite ends. In [Parallel aisles](../examples/parallel.json), the same two flows have independent paths to their exits. Use **Open / save** to open the first project, then **Run design**. Open the second project as a draft and compare it against the first. To reproduce the comparison on the command line, run both commands from the repository root.

```sh
node kit/cli.js batch examples/crossing.json --runs 1 --compare examples/parallel.json
node kit/cli.js batch examples/crossing.json --runs 1 --compare examples/parallel.json --set laneGap=0
```

| Aisle setting | Layout | Handed off | Refused at intake | Unfinished | Blocked server-seconds |
|---|---|---:|---:|---:|---:|
| 1 s | Shared | 13 | 53 | 14 | 143 |
| 1 s | Parallel | 80 | 0 | 0 | 0 |
| Off | Shared | 80 | 0 | 0 | 0 |
| Off | Parallel | 80 | 0 | 0 | 0 |

**Follow parcel 2.** At 4 seconds, both stations have finished their first parcel. Parcel 1 reserves the shared aisle first. It passes the far end of that aisle at 8 seconds. Parcel 2 needs that same tile one second into its trip. Its first available launch is at 8 seconds so it reaches the tile at 9 seconds. It reaches Exit B at 13 seconds. On the parallel layout, it leaves at 4 seconds and reaches Exit B at 9 seconds.

As more parcels arrive, each outbound staging slot fills. Workers hold completed parcels, the station buffers fill and intake starts turning parcels away. The 143 blocked seconds sum time across three workers. Both projects use deterministic times and a fixed arrival file, so additional seeds add no information to this example.

This stress test demonstrates one mechanism under deliberately high load. The improvement depends on the path geometry, dispatch policy, arrival pattern and tiny buffers. It cannot predict the gains at another facility. A longer measured gap, a queue before intake or a different right-of-way policy may change the result.

## How to configure the aisle

Set `laneGap` on the project in seconds. Values from 0.001 through 60 with up to three decimals enable shared reservations. Omitting the field or setting it to zero keeps independent travel with no simultaneous-use limit. Existing projects retain their original behavior.

With reservations enabled, the model rounds each metre of travel up to a whole millisecond. Independent travel rounds once for the entire trip. At 3 m/s, a three-metre trip therefore takes 1,002 ms with reservations or 1,000 ms without them.

```js
const stepMs = Math.ceil(1000 / project.speed)
const headwayMs = Math.max(stepMs, Math.round(project.laneGap * 1000))
```

Headway means the minimum elapsed time between consecutive uses of a shared position. It cannot fall below the time to cover one metre. For example, at 1.25 m/s and a requested 0.5 s gap, one metre takes 0.8 s. The effective minimum is 0.8 s, or at most 4,500 passages per hour at a single uninterrupted point. A later reservation farther along the route can delay a launch beyond this minimum.

## What one reservation covers

Each transfer reserves two kinds of resources along its chosen path.

- Each interior one-metre tile has one clock shared by all directions. Two routes crossing at a single tile compete there.
- Each adjacent pair of tiles has one clock shared by both directions. The path includes the first and last links into its stations. Endpoint station tiles have their own process capacity rules.

For a planned launch at time `t`, the parcel passes tile `i` and enters segment `i → i+1` at `t + i × stepMs`. Subtracting each offset from the resource's next available time gives a constraint on the launch time. The latest constraint, or the current time if later, determines when it starts moving. The engine books the whole path together. Travel then continues at constant speed with no intermediate stop.

The scheduler preserves booking order at every shared resource. A trip cannot slip ahead of an earlier reservation, even when there is room for it to finish first. This deliberately conservative rule avoids partial reservations that could deadlock. It can overstate congestion relative to a dispatcher that sequences traffic in batches or permits overtaking.

Each distinct origin and destination pair has one place to stage a booked parcel. Once booked, the parcel releases its server, holds its downstream position and counts in transit. A staged parcel remains at the origin with zero distance traveled until its launch. If the staging place is already occupied or the destination is full, a process holds its finished parcel on the server. An intake offer facing either condition is refused. When both apply, destination capacity takes precedence. There is no external backlog or retry queue.

At equal timestamps, previously booked launches open their staging places before service completions, then arrivals at stations and finally new intake offers. Stopping a process freezes its own jobs, including those held on servers. Transfers already booked continue through that stop.

## Inspecting the result

With reservations enabled, each entry in `summary.transfers` gains these fields.

| Field | Meaning |
|---|---|
| `laneWaiting` | Zero or one booked parcel awaiting launch. Already included in `incoming` and the shift's `traveling` count. |
| `laneWaitMs` | Sum of elapsed staging time, including only the elapsed part of a current wait. It excludes time held on a server. |
| `laneBlocks` | Number of distinct completed jobs on this route observed waiting for a full staging place while the destination has room. One job can encounter both a full destination and a full staging place. |
| `laneRefused` | Intake offers refused on this route specifically because its staging place was occupied and the destination had space. Included in total refusals. |

A route's moving count is `incoming - laneWaiting`. Its completed trip count is `departed - incoming`. The station ledger's `blockedMs` includes all causes of holding completed work on a server while the station is running. Summing staging and worker clocks measures different resources that can be waiting at the same instant.

A `depart` event records a confirmed booking. With lanes enabled it includes planned `launchAt` and planned `laneWaitMs`. Its `duration` is moving time alone. A separate `launch` event records actual motion, including immediate launches. A booking still staged at cutoff has no launch event. The `block` and `refuse` events identify `reason` as `lane` or `capacity`. A job first held by destination capacity emits `wait-lane` if it subsequently encounters a full staging place while the destination has room.

Staged entries in `view().parcels` carry `laneWaiting: true`. The separate `view().active` list contains a representative original ID and class for each working or blocked station. The renderer samples visual objects while all ledgers count the full shift.

## Limits and verification

This is a grid scheduling model. It omits parcel dimensions, turning envelopes, acceleration, rigid-body contacts, passing clearance, equipment conflicts outside the modeled resources and pedestrian interactions. A reservation is a timing constraint, never a claim of physical or safety clearance. Compare the simulated gap and blocked durations against observations at actual shared points.

The [lane tests](../test/lanes10.test.js) check the two layouts, reconstruct passage times from public booking events, exercise stops and measure the regional sorter with 100,000 offers. Run `node --test test/lanes10.test.js` for this suite. The [independent reader](../kit/check.js) also checks aggregate timing and capacity bounds. Individual reservations require the event stream or a deterministic reconstruction.
