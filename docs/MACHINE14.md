# Two cartons on a powered roller line

[Open the machine](https://walternrg.github.io/parcel-shift/#machine) or open **docs/index.html** and choose **Machine**. Select **Heavy → Compare drives**. Select a gear, press **Run** and use **Drive** to inspect the front of zone 3. The orange stripes show motor roller rotation. The yellow marks on the belts move with the transmission. The front covers are cut away.

[![Two cartons transferring through a four-zone line](machine.png)](https://walternrg.github.io/parcel-shift/#machine)

## What changes a decision?

Two 45 kg cartons start at rest 1.2 m apart. Each one moves two zones. The controller requests 0.78 m/s and a 1.2 m/s² ramp. These are simulated times until both have stopped. The input resistance is the only difference between rows.

| Resistance coefficient | 18:1 | 21:1 | 30:1 |
|---|---:|---:|---:|
| 0.06 | 8.134 s | **7.366 s** | 7.470 s |
| 0.08 | 10.638 s | 8.458 s | **7.664 s** |

The 30:1 drive has a 0.60 m/s speed ceiling. Its additional torque matters more as resistance rises. At 0.06 the two fastest cycles differ by only 104 ms. A measured ranking could reverse. Do not extrapolate two starts to parcels per hour. See the [parts and ratings](COMPONENTS14.md), including variations in drive torque and the distinction between a component rating and an assembly limit.

## Failure cases

- **Jam → Sensor → Event log** shows a rigid stop at x = 1.150 m. The lead carton contacts it at 2.480 s. Its incident energy is 3.65 J and momentum is 9.36 N·s. The rollers continue slipping until the blocked beam times out. The drives settle at 4.352 s. No peak impact force is inferred without compliance and contact time.
- **Low grip** combines a grip coefficient of 0.07, a rolling coefficient of 0.025, a 1 m/s request, 2 m/s² ramp and 120 ms delay. A carton reaches its reserved boundary with residual velocity. The simulation ends there. Reduce the request to 0.48 m/s and run again. Changing several inputs together demonstrates a failure mode, not its frequency.
- **Overload** keeps both 58 kg cartons beside the line. Inputs outside the width or base-length screens also remain off the conveyor. Insufficient starting force inhibits a carton already on the line.
- **Edit setup** accepts dimensions in millimetres. Try a 500 mm base at the 120 mm pitch. Even a light carton fails the five-pitch screen. Try a 600 mm base to restore eligibility. The model assumes a flat, rigid and opaque carton with a centered mass.

## Dynamics and control

Coordinates are metres, velocity is m/s and time is stored in integer ms. The line is level. Each of four zones has one rotational degree of freedom for ten mechanically coupled rollers. The carton has one longitudinal degree of freedom. Zones can have different surface velocities. A carton crossing a seam can load and draw traction from two zones at once.

1. For a tube of radius 0.025 m the tangential force budget is rated output torque × 0.82 divided by radius. The same assumed loss factor gives a 41 W proxy cap per zone. The servo also limits force by this power divided by the larger of current and requested step velocity. The approximation treats acceleration and braking symmetrically. It omits peak boost, measured motor curves, regeneration, electrical transients and heating.
2. The 10 kg equivalent rotary mass approximates ten steel shells. A hollow tube with 25 mm outer radius, 23.5 mm inner radius, 584 mm assumed length and density 7,850 kg/m³ gives about 1.05 kg. Sum each shell’s polar inertia divided by the squared outer radius. The resulting 9.87 kg is rounded. Rotor, gearbox and belt inertia are unmeasured.
3. Each step locates the roller axes under each base. Vertical reactions sum to weight. The reaction centroid is the center of mass shifted by −a h/(2g) using the previous acceleration and carton height h. Equal support stiffness gives a linear load gradient. Unloaded end rollers drop out. The model stops if the resultant leaves the support polygon. An instantaneous impact resets this approximation. No rotational fall is drawn.
4. A projected impulse solver couples roller surface speed to carton speed, with separate limits for drive torque, available grip μN and opposing rolling resistance c mg. Each contact accumulates a bounded impulse. Stick occurs when the impulse can eliminate relative motion. Slip occurs when it cannot. Relative speed is reported separately from drive speed. Time steps are 2 ms with at most 128 iterations and a 10⁻¹⁰ N·s impulse-change tolerance. Position and rotation integrate the mean endpoint velocities.
5. Each beam is 0.4 m before its zone end. The receiving drive is started in advance. An ideal position estimate releases the second carton once the first clears zone 2 by 40 mm. Its next advance requires the same clearance at zone 3. A stop request acts after the configured delay. A beam-3 blockage lasting longer than carton length divided by commanded speed plus 0.9 s stops all drives. These are illustrative control rules. The controller is not vendor firmware.
6. Contact at the stop is inelastic. Carton contact also terminates a run. Other terminal conditions include leaving the reserved zone, exceeding a load screen, loss of support, a blocked line at rest and the 60 s observation horizon. Only two parked cartons and stopped drives count as completion.

A direct motor roller is not always under the carton. The nominal lead carton moves for **1.538 s** on belt-driven followers alone. The controller assumes those belts transmit torque. The [supplier guidance](COMPONENTS14.md) calls for a motor roller beneath the load. This mismatch needs a loaded transfer test and potentially closer drive spacing. A completed model run does not clear this issue.

## What the network sees

**Test Madrid network** uses the lead carton’s distance divided by elapsed travel time to its first complete stop. The default result is 2.816 m in 4.260 s, about 0.661 m/s. A separate copy of the 4,040-parcel example uses this average on all three 3 m Madrid links. The original service promises, IDs, sorting times and scheduled trips are preserved. The network recomputes arrival times and queues. It does not impose the two-carton controller on every shipment. Failed tests or rates below 0.20 m/s supply no revised forecast.

The 15-minute hold still produces 3,840 on-time parcels, but three IDs gain a deadline and three lose one. Download the changed IDs to verify. The independent [motion audit](DOCK-AUDIT14.md) checks an illustrated path against ideal speed and ramp limits. Its rerun uses a different timing assumption.

## Calibration and reproducibility

Before using the numbers for purchasing or planning, record the actual carton mass, dimensions and base material, gearing, drive settings and synchronized beam and motor timestamps. Measure time to steady speed and travel after the final beam. Repeat with representative light and heavy cartons, wear and surface conditions. Keep separate trials for evaluating errors. The nominal simulation predicts 286 mm past the beam, leaving 114 mm of the assumed 400 mm. A real stop distance has not been measured.

The mechanism does not model lateral skew, flexible mailers, deformation, multi-axis impacts, frame stress, belt fatigue, operator interaction or emergency-stop performance. The close-up and scale model are for planning. Structural and safety sign-off require independent engineering.

```js
const { machine, machineNetwork } = require('./main.js')
const trial = machine.simulate({ mass: 45, gear: 21 })
console.table(trial.events)
console.log(trial.summary, trial.sample(1200))
console.table(machineNetwork.compare(trial.config).rows)
```

**Export data** saves the exact settings, summary, events and frames. The sampler returns the last saved state at or before a timestamp, at most 8 ms apart. Treat the frames as read-only. The second argument to `simulate` accepts a 1, 2 or 4 ms integration step for convergence studies. The public package uses synthetic inputs throughout.
