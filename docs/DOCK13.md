# Follow a single shipment

[Open the Madrid transfer](https://walternrg.github.io/parcel-shift/#motion) and press **Play path**. The orange marker follows parcel 764. Leave the speed on **Guided** for a 21.1-second overview. Choose **1×** to watch elapsed simulation time or **½×** to inspect contact with the belt. Drag the timeline to move in either direction. Playback stops after departure. The time below the scene is local to Madrid.

## Why the original trip leaves without parcel 764

The synthetic example follows one shipment across the [international network](INTERNATIONAL12.md). Select **Before** and **Cutoff**. At 09:00 the carton is still at the sorting station. It has another 660 milliseconds there, then a two-second ride to the gate. Select **Ready** to see the arrival. Select **After** to inspect the same carton with the extra departure available.

| Madrid time | Modeled event |
|---|---|
| 08:59:43.637 | The hub offers the carton to intake. |
| 08:59:45.637 | Scanning starts. |
| 08:59:56.410 | The carton leaves the scanner. |
| 08:59:58.410 | Sorting starts. |
| 09:00:00.000 | Booking closes for the original trip. |
| 09:00:00.660 | The carton leaves the sorter. |
| 09:00:02.660 | The gate records the carton as ready. |
| 09:15:00.000 | The original vehicle departs without it. |
| 09:20:00.000 | Booking closes for the additional trip in the proposed schedule. |
| 09:35:00.000 | The additional vehicle departs with it. |

**Outcome** shows the final network handoff result. The 3D camera stays at the local transfer hub. **Full journey** lists events at the other hubs.

## Reproduce a frame

```js
const { recovery, international, incident, dock } = require('./main.js')
const report = recovery.run(international.demo())
const pair = incident.explain(report, 'extra', 764)
const clip = dock.create(pair.before)
console.log(clip.sample(clip.cutoff))
console.table(pair.before.p.floor.filter(e => e.hub === 'MAD'))
```

The network records local floor events only when tracing a selected original. Each carries its original ID, local ID, hub and timestamp in integer milliseconds from the network start. A departure with a reserved launch time stays put until that time. The same sample drives the carton, scan and operator gesture, dock plate, vehicle, camera target, time and caption. Changing the camera or playback rate leaves all bookings and outcomes unchanged. Guided playback shortens stationary intervals and labels accelerated waits. The slider always uses that same expanded view of the moving intervals.

## What is measured by the simulation

The model determines offer, queue, launch, service, readiness, booking and departure times. The cutaway maps these events to an illustrative straight line, including when an imported floor has a different layout. A motion profile accelerates and brakes over each travel interval. The shutter light shows booking state. Background cartons and the far truck illustrate the surrounding equipment.

For a booked trip, the near vehicle uses an illustrative 4.8-second loading cycle beginning at cutoff. Its bridge takes 0.5 seconds to extend, the carton takes 3.8 seconds to cross and the bridge retracts in 0.5 seconds. This does not estimate the time to load a vehicle. If the timetable leaves less than 4.8 seconds, the view stays at the gate and flags the unresolved movement. No parcel is drawn on the conveyor for missing or refused intake. The truck pulls away over the first 2.4 seconds after departure. Its wheel angle follows distance and the carton travels with the bed. The visualization does not solve rigid-body contact, collision response, loading capacity in cubic space or braking under load.

See also [parcel floor handoffs](FLOOR-MOTION13.md) and [order picking and packing](PICK-MOTION13.md). Run `node --test test/dock13.test.js` after `node build.js` to check both schedules, motion bounds, reversible sampling and playback controls.
