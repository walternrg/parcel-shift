# Can two cartons clear in 4.25 seconds?

[Open the powered handoff](https://walternrg.github.io/parcel-shift/?v=0.26.0#unload) · [Simulation results](../examples/unload.json) · [3,000-day comparison](../examples/unload-stress.json)

The [previous station study](CELL25.md) found that 4.25 seconds per pair was the first tested unloading assumption that cleared the earlier failures. This study asks whether a particular mechanical concept could meet that budget, and what happens if it cannot.

## Decision in the example

Two independently driven sets of raised belts transfer the stopped cartons sideways at the same time. The receiver has two separate lanes. Compare moving each carton 1,050 mm with moving it 680 mm. Keep the same 0.60 m/s roller request, load profiles, drive assumptions and flexible stop rule. All arrival files and unloader parameters in this example are synthetic.

| Quantity | 1,050 mm | 680 mm |
| --- | ---: | ---: |
| Horizontal travel | 3.604 s | 2.901 s |
| Total including 0.960 s of fixed phases | 4.564 s | 3.861 s |
| Including another 0.250 s per pair | 4.814 s | 4.111 s |
| Delayed time relative to target | 564 ms over | 139 ms under |
| Required input grip on both belts with the delay, rounded up | 0.099 | 0.064 |
| Peak queue without extra wait | 172 | 166 |
| Peak queue with extra wait | 176 | 168 |

The lower-grip 5 kg carton limits the common acceleration. With 170 places the compact arrangement has only two spare places at the delayed peak. A 680 mm move with grip B reduced from 0.070 to 0.060 needs 4.343 seconds with the wait. A high volume of passing synthetic runs cannot resolve an uncertain friction input.

**The operating question is whether enough space and grip are available together.** With the example settings, 747 mm is the longest whole-millimetre move in the requested range meeting the target with the added wait. At 748 mm the time budget fails. Only the two explicitly modeled layouts receive queue tests. A time threshold alone cannot certify service, capacity or the behavior of the flexible stop.

## What is modeled

1. Run the [mixed-carton roller study](PHYSICS24.md). Any failed qualification withholds the transfer schedule. Keep both final longitudinal center positions for every accepted run. The trailing carton's smallest clearance can occur at an earlier waiting point. Using that minimum to infer the parked position would be incorrect.
2. Check every stopped pair against a hypothetical lift in each 1.2 m zone. In the example, 64 combinations at three solver steps plus 96 additional cases give 288 stopped pairs. Five cross belts have centerlines at 480, 600, 720, 840 and 960 mm from each zone start. Only centerlines at least 5 mm inside the base count. The longitudinal mass center must lie at least 10 mm inside the outer supporting centerlines. Each carton must fit its own zone. The smallest example margin is 137.1 mm. Select **Least support** to see the parked pair that produced it.
3. After a 160 ms response both lifts rise 12 mm in 300 ms. Both cartons follow one rest-to-rest motion. Allow 200 ms to confirm clearance and 300 ms to return the empty lifts. The schedule counts both cartons as discharged after lowering, a conservative station-ready definition. The existing 1 s reset follows separately. The extra-wait scenario charges another 250 ms per pair. The player displays the mechanical cycle without that extra wait.
4. Feed the resulting whole-millisecond time into the [FIFO station](CELL25.md). Keep the stop trigger selected from the original screening shifts, recomputing the first clear instant each day. Preserve every pair, order, arrival scenario and individual promise. The example loads in 6 s and stops for 35 minutes once the station clears from minute 265, by minute 310. Demand beyond available space remains visible.

**Equipment context.** [Interroll RM 8731 product sheet, page 2](https://www.interroll.com/fileadmin/products/product_data/RM-8731/RM8731_EN.pdf#page=2) gives a standard-service 50 kg load limit, 1 m/s belt speed and 0.3 s lift time, subject to combination restrictions. Its blade intervals use multiples of 90 mm. This custom study uses 120 mm pitch to match the existing roller model and a 620 mm transfer width. The product sheet is a comparison point. The catalog does not establish that the proposed arrangement fits, has the assumed forces or follows this control law.

## Motion and support equations

The normalized time is $u=t/T$ over the travel phase. A fifth-order [rest-to-rest time law](https://modernrobotics.northwestern.edu/nu-gm-book-resource/9-1-and-9-2-point-to-point-trajectories-part-2-of-2/) sets initial and final speed and acceleration to zero. For displacement $D$ in metres and $T$ in seconds,

$$
y=D(10u^3-15u^4+6u^5),\qquad
v_{max}=\frac{15D}{8T},\quad
a_{max}=\frac{10\sqrt{3}D}{3T^2},\quad
j_{max}=\frac{60D}{T^3}.
$$

Jerk is the derivative of acceleration. The bound is one-sided at the endpoints. The motor is assumed to track the requested profile. Travel duration is the longest of the individual minimum times for the following constraints, rounded upward to an integer millisecond.

- **Speed, acceleration and jerk** use the configured limits, initially 0.8 m/s, 1.2 m/s² and 5 m/s³.
- **Traction** requires $a_{max}\leq g\mu r f$ on each lane, where $g=9.80665$ m/s². The belt inputs are 0.30 and 0.07. Assume retention $r=0.80$ and permitted utilization $f=0.85$. This gives a 0.4668 m/s² design limit for B. Edit the belt coefficients separately from the input roller friction. Required grip is obtained by solving the same inequality for $\mu$ after deducting the wait and fixed phases from the target.
- **Stability** uses the distance $b$ from the lateral mass center to the closest possible support edge. Conservatively take half the width less the whole seam, the allowed lateral offset and 10 mm of reserve. Require $b>0$ and $a_{max}h\leq gb$ for mass center height $h$. Longitudinal support and lift geometry are checked separately. This calculation assumes rigid flat bases and aligned, coplanar receiving belts.
- **Horizontal drive** requires $(m+m_e)a_{max}+F_d\leq F_{max}$ for each mass $m$. The example uses equivalent moving mass $m_e=10$ kg, running drag $F_d=10$ N and 65 N of force per lane. The product of that force requirement and peak speed must stay within 40 W of mechanical power per lane. This conservative bound combines peaks that occur at different times. Solve the monotone power constraint by bisection. Assume equal braking capacity.
- **Vertical drive** uses the same position law on the stroke. Check the larger of loaded lift force $(m+m_l)(g+a_{up})$ and empty return force $m_l(g+a_{down})$ with 15 kg of moving hardware per lane. Upward travel deceleration at or above gravity blocks the study. The vertical force requirement is about 635 N against the example 800 N limit. Vertical power, structure and lift mechanism transmission are unspecified.

### Forcing the original time

At 1,050 mm with no extra waiting, the 4.25 s request leaves 3.29 s to move. The required peak acceleration of 0.5601 m/s² exceeds even the assumed full static friction limit of 0.5492 m/s² on B. For this diagnostic, follow the belt while the velocity change is within the available static impulse. After sliding begins, limit acceleration to 80% of the available static limit until belt speed is recovered. See [OpenStax on static and kinetic friction](https://openstax.org/books/university-physics-volume-1/pages/6-2-friction). The ratio is an assumption.

At 2, 1 and 0.5 ms steps, the diagnostic predicts about 23 mm of peak position error. Total relative sliding is about 42 mm, with the carton ending about 4 mm behind target. These are three different measures. The calculation assumes a continuous surface through any residual coast. It cannot predict an impact, spill or packaging damage. A drive or stability violation suppresses the forced-motion diagnostic. An early slip result never shortens the shift clock.

[An independent implementation](../kit/unload-check.js) evaluates the commanded trajectory in a Bézier basis at 1,025 points, checks endpoints and peak derivatives, and integrates displacement, velocity change and work per unit mass separately through acceleration and braking. These 16 checks verify equations. They do not measure real grip or prove machine performance.

## Longer challenge

Each of the 3,000 days contains 2,000 synthetic cartons. There are six tests per day per configuration, crossing three arrival offsets with two cycle-time models. The first two blocks reuse the preceding station study. Day 2033 through 3032 use new seeds from the same generator. Pass criteria per scenario are 95% or more on time, zero unfinished, and at most 170 waiting.

| Configuration | Failed scenarios / 18,000 | Peak days 33–1032 | Peak days 1033–2032 | Peak days 2033–3032 |
| --- | ---: | ---: | ---: | ---: |
| 1,050 mm | 3 | 172 | 158 | 162 |
| 1,050 mm with wait | 6 | 176 | 162 | 164 |
| 680 mm | 0 | 166 | 150 | 152 |
| 680 mm with wait | 0 | 168 | 152 | 156 |

The same demands recur under different conditions. A passing day can contain late cartons. These counts provide reproducible counterexamples and comparisons, with no estimate of field reliability.

### Open assumptions

The transfer requires clear side exits in place of the illustrated roller guides, adequate space between assemblies, equal surface speeds and heights across the seam, and two receiving lanes cleared before the next pair. The delay is an imposed wait. The study does not simulate receiver evacuation, random downstream blocks, damage, flexible packaging, yaw, lift compliance, frame strength or thermal limits. It checks a motion concept and the timing consequences. A purchase decision would need evidence for the loads, geometry, achievable timing and downtime at the proposed installation.

## Reproduce or change the inputs

Use Node.js 22.2 or later from the repository root.

```sh
node tools/physics.js --verify
node tools/cell.js --verify
node tools/unload.js --verify
node tools/unload-stress.js --verify
npm run verify
```

The extended command verifies its input study against the saved motion results before replaying all 72,000 scenario runs. The browser uses the published extended summaries only for the unchanged example. For edited plans or imports it recomputes the active screening and test sets.

```sh
node tools/unload.js --example > SETTINGS.json
node tools/unload.js --screen > SCREEN.csv
node tools/unload.js --holdout > HOLDOUT.csv
node tools/unload.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
```

Use the [station CSV format](CELL25.md). In `unloader` distances, gap, offset and stroke are millimetres. Timing fields are milliseconds. Grip percentages are integers. Other fields use SI units. The plan's initial unload assumption determines the original stop policy. Both trial layouts replace that unload time. The CLI recomputes the roller study from settings.

Check `status` before reading times. A failed roller study yields `physics-blocked`. Missing support, inadequate lift or insufficient force against drag yields `geometry-blocked`. Otherwise `status` evaluates the proposed route. Each layout has its own `pass` flag requiring its time budget with the additional wait and all active screening and test scenarios both with and without that wait. The separately saved 3,000-day experiment supplies additional evidence. In JavaScript, call `unload.study(physics.run(settings), plan, unloader, screen, holdout)` with trusted in-process results.
