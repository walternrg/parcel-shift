# Can the illustrated conveyor meet the clock?

In the [Madrid replay](DOCK13.md), parcel 764 travels 3.204 m from the scanner to the sorter in 2.000 s. The illustrated move peaks at 1.907 m/s and needs 5.960 m/s² to accelerate and brake. That implies a minimum effective grip coefficient of 0.608 on a level surface.

Try a hypothetical conveyor capped at 1 m/s with 1 m/s² acceleration and braking and an effective grip coefficient of 0.35. Even with ideal control, that move would take at least 4.204 s. The complete comparison is below.

| Destination | Drawn distance (m) | Scheduled travel (s) | Drawn peak (m/s) | Peak acceleration magnitude (m/s²) | Minimum grip | Fastest travel (s) | Shortfall (s) |
|---|---:|---:|---:|---:|---:|---:|---:|
| Scanner | 2.866 | 2.000 | 1.706 | 5.331 | 0.544 | 3.866 | 1.866 |
| Sorter | 3.204 | 2.000 | 1.907 | 5.960 | 0.608 | 4.204 | 2.204 |
| Exit | 3.174 | 2.000 | 1.889 | 5.904 | 0.602 | 4.174 | 2.174 |

The three windows allow 6.000 s of travel. They fall short by 6.244 s in total under these assumptions. Each window is checked separately. Spare time on another leg cannot cancel an individual violation. The sum alone cannot predict a revised arrival time because a different transfer could change waiting times and reservations.

## Run the check

From the repository root, use Node.js or call `ShiftDockAudit.audit(clip, limits)` in the browser bundle.

```js
const { recovery, international, incident, dock } = require('./main.js')
const { audit } = require('./kit/dock-audit.js')
const plan = recovery.run(international.demo())
const clip = dock.create(incident.explain(plan, 'extra', 764).before)
const limits = { speed: 1, accel: 1, mu: 0.35 }
const result = audit(clip, limits)
console.table(result.runs)
console.log(result.status, result.profileOK, result.windowOK, result.extraSeconds)
```

Supply positive finite values. Use the maximum surface speed in m/s, the lower of available acceleration and braking magnitudes in m/s² at the intended load, and the dimensionless effective coefficient of static friction for the actual carton and surface. The sample values above are assumptions. A no-load speed rating alone cannot establish these inputs.

- **profileOK** checks the current animation. Each run must satisfy its speed, acceleration and grip limits. Inspect `speedOK`, `accelOK` and `gripOK` to locate the constraint.
- **windowOK** checks whether any ideal rest-to-rest profile could fit each window. A different ramp can sometimes fit even when the displayed motion fails.
- **extraSeconds** sums the positive differences between minimum and allotted times. Playback rate, compressed waits, service durations and waiting for launch do not count toward travel time.

Status `complete` means the clip has a visible parcel, a ready event and a consistent sequence of conveyor windows. For `absent`, `incomplete`, `empty` or `invalid`, the run list is empty and both verdicts and the shortfall are null. An unfinished trace may be drawn with different spacing, so the audit withholds a verdict for the entire path. A separate unresolved truck loading interval does not invalidate a complete conveyor path.

## Equations and limits

For a drawn distance `d` and a travel window `T`, [the dock animation](../kit/dock.js) spends a fraction `r = 0.16` of the window accelerating at a constant rate, then cruises, then uses the final 16% to brake. The area under its velocity curve gives the distance. The peak speed is `d / ((1 − r) T)` and the peak acceleration magnitude is `peakSpeed / (r T)`. The minimum grip is `peakAccel / g`.

For a level conveyor with fully supported cargo, the force to accelerate is `m a`. The [static friction limit](https://openstax.org/books/university-physics-volume-1/pages/6-2-friction) is `μ m g`, so mass cancels in the grip check. We use [standard gravity](https://physics.nist.gov/cgi-bin/cuu/Value?gn=) of 9.80665 m/s². The loaded drive can impose a tighter bound. Let `A = min(accel, μ g)` and `V = speed`.

- If `d ≤ V² / A`, the fastest ideal motion accelerates halfway, then brakes. It takes `2 √(d / A)` seconds.
- Otherwise it reaches the speed cap, cruises and brakes. It takes `d / V + V / A` seconds.

The check covers the straight, level runs drawn in the cutaway. Their lengths are illustrative even for an imported floor. Truck loading, turning, incline, uneven roller contact, jerk limits, drive sizing, structural strength, dynamic slip and interactions with other cartons are outside this calculation. A pass establishes only consistency with the supplied bounds. Network decisions and recorded timestamps stay unchanged. Compare the actual station spacing, loaded motion and contact conditions before relying on this screen.

Run `node --test test/dock-audit14.test.js` to compare the analytical peaks with sampled animation poses and check the timing bounds.

## Rerun the selected hub

In Recovery choose **moves above limits → Rerun MAD**. This optional trial adjusts only the selected hub’s transfer speed, reruns the network and checks the same parcel again. It retains the 16% ramp shape. The reduction factor is the largest of the peak speed ratio and the square root of the acceleration ratio across moves. The proposed speed rounds down to 0.001 m/s. If the speed falls below the floor model’s 0.2 m/s minimum, the option is unavailable. A changed hub or an unsuccessful follow-up check prevents the replacement.

With the default limits and parcel 764, the Madrid floor drops from 1.5 to 0.614 m/s. All three illustrated moves then fit their new windows. Under **Before**, the carton misses the cutoff by 11.318 s instead of 2.660 s. The extra-trip plan moves from 4,001 to 3,998 on-time shipments. **Restore previous run** returns to the saved comparison before making other scenario changes. This trial only checks the selected illustrated path. The [roller line](MACHINE14.md) provides a separate load-dependent experiment.
