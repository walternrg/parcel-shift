# Follow one carton on the parcel floor

Choose **Parcel floor**, then zoom in on a transfer. Fixed conveyor beds show the paths between equipment. Each carton emerges from a covered intake port and passes through a dispatch opening. The visible part at each opening is clipped to the port edge. No extra service time is added at either end.

At an occupied process station, a carton brakes on the last inbound tile. If it must wait and an adjacent shelf fits, it moves onto the shelf. Starting work brings it back onto the table. The operator reaches for it after the return stroke. A stop during retrieval or processing freezes the corresponding job. The same job resumes with the remaining service time. A blocked carton stays at the station until a transfer can be booked.

The traffic overlay hides the conveyor beds to reveal completed visits on the underlying tiles. Refer to the [traffic guide](SCENE10.md) for the counts.

## How to audit a frame

Use the engine time in milliseconds. Each call to the motion sampler returns positions in floor coordinates, independent of the camera, previous frame and playback rate.

```js
const { Model } = require('./kit/engine.js')
const { preset } = require('./kit/config.js')
const { sampleMotion } = require('./kit/scene.js')
const model = new Model(preset('parcel'))
const view = model.advance(331000).view()
console.table(sampleMotion(view))
```

Each sample has a parcel ID, class, mode and coordinates. Modes are staged, travel, waiting, service and blocked. Height is the base of the carton. The optional cuts list describes intake and exit masks. The engine still reports exact route positions in `view.parcels`. The final transfer brakes into the illustrated receiving lip, then completes the remaining distance during service. An aisle hold at a process station lowers a tray and returns it before launch. These strokes use the existing event intervals.

A single workbench represents a station group. It shows up to nine service positions as compact symbols for simultaneous servers. Their positions persist when another job finishes. One worker illustrates the first position. The display samples the first six waiting items per station and up to 250 transfers. On crowded floors, extra items can enter or leave that sample. Exact counts, capacity and deadlines come from the model. Each available shelf bank holds three positions. When space runs out, cartons can share a position or the intake lip. The 2,000-parcel example checks every active ID on both sides of event boundaries, including queues of five. Labels, floor arrows, arm movement, bed widths and shelf transfers are illustrative. The renderer does not certify physical clearance or simulate a vehicle fleet.

Run `node --test test/floor-motion13.test.js test/scene9.test.js test/scene10.test.js` to check movement across event boundaries, queue identity, pause and resume, port clipping, camera behavior and rendering.
