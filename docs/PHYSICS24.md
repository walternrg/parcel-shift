# What happens when the second carton slips?

[Run the mixed-load test](https://walternrg.github.io/parcel-shift/?v=0.24.0#physics) · [Downloadable data](../examples/physics.json) · [Model equations](MACHINE14.md) · [Parts and ratings](COMPONENTS14.md)

A successful stop with two heavy cartons can hide a problem with a lighter parcel. Run **A + A**, then **A + B**, then **Slower A + B**. The color identifies the position in the pair. Orange leads and teal follows. The crosses project each center of mass onto the side faces. A teal marker tracks the second carton’s leading edge along a 20 mm scale. Its yellow boundary moves from the waiting zone to the destination when the controller releases the next zone.

## A repeatable failure

| Input | Carton A | Carton B |
| --- | ---: | ---: |
| Mass | 45 kg | 5 kg |
| Length × width × height | 680 × 460 × 420 mm | 600 × 320 × 270 mm |
| Center of mass above base | 210 mm | 135 mm |
| Longitudinal offset | 0 | 0 |
| Grip coefficient | 0.35 | 0.07 |
| Rolling resistance coefficient | 0.06 | 0.025 |

These are constructed profiles. The example uses a level line, 18:1 gearing, 1.2 m/s² ramp, 120 ms response, and a 40 mm minimum stop margin. All three nominal runs below use the 2 ms step.

| Order and request | Lead clearance | Second clearance | Outcome |
| --- | ---: | ---: | --- |
| A + A at 0.78 m/s | 51.5 mm | 52.9 mm | Both stopped |
| A + B at 0.78 m/s | 51.5 mm | Crossed | Second moving at 0.195 m/s |
| A + B at 0.60 m/s | 177.5 mm | 133.9 mm | Both stopped |

The comparison changes several load properties together. The second carton’s low traction gives the rollers less braking authority. At steady 0.78 m/s a simple sliding estimate for B gives a deceleration of (0.07 + 0.025) × 9.80665 = 0.932 m/s². Coasting for 120 ms and then braking at this rate takes about 420 mm. The last beam is only 400 mm before the boundary. At 0.60 m/s the estimate drops to about 265 mm. The numerical solver also accounts for contact changes, roller inertia and discrete controller timing.

Select **Slow replay** to watch the last approach at quarter speed. A failed run stops at the first detected crossing. The small step overshoot cannot tell us where the carton would finally come to rest. The second carton’s reported clearance is the minimum over its waiting and destination boundaries while each was active.

## Checks that require no warehouse access

The simulator checks the actual production solver at 1, 2 and 4 ms. **Physics checks** shows all 17 comparisons for each step, including the unrounded values. The tests also inject wrong units, incorrect speed, a missing stop and incorrect support reactions to make sure the checker rejects them.

| Evidence | What is tested | What it leaves open |
| --- | --- | --- |
| [Interroll DC Platform USA, p. 75](https://www.interroll.com/fileadmin/Downloads/Catalogs/RollerDrive_and_Controls/DC_Platform_USA.pdf#page=75) | At 30 kg, resistance 0.04, radius 25 mm and 0.5 m/s, simulated zone effort reproduces the printed 11.8 N, 0.3 N·m and 5.9 W at one decimal place | A steady-state calculation cannot establish transient accuracy |
| Independent equations | Cruise, initial speed and displacement when ramp, torque or grip limits acceleration, slip, braking distance, impact impulse and energy, vertical and moment balance | These check the specified model and its units |
| [EC5000 manual, p. 32](https://www.interroll.com/fileadmin/Downloads/User_Manuals/RollerDrive/User_Manual_EC5000_EN.pdf#page=32) | A 50 W drive with 50 mm tube and 18:1 ratio has a rated 1.27 N·m. We test the rated value and 80% of it | The study only reduces torque. It does not cover full tolerance, peak torque, heating or drive curves |
| [RM 8310 data sheet](https://www.interroll.com/fileadmin/products/product_data/RM-8310/RM8310_EN.pdf#page=2) | Reference zone capacity and roller dimensions | A custom assembly cannot inherit every maximum simultaneously |

The manufacturer example uses gravity of 9.81 m/s². The simulator uses 9.80665. It reads zone 2 at one second and calculates torque and power from the simulated effort. The comparison requires agreement at the published precision. A separate tighter check uses the model's own gravity. The manufacturer has not validated this simulator.

## How the search makes its decision

**Edit loads** changes each carton independently. Enter the center height from the base and the forward offset from the geometric center. The reaction centroid moves to x + offset − acceleration × center height / gravity. We distribute load across discrete axes, remove supports with negative reactions and stop if the centroid leaves the supporting span. Normal loads use the previous integration step's acceleration. This is a longitudinal, quasi-static stability check. It stops before attempting to model a fall.

The grid contains four orders (AA, AB, BA, BB), two response delays (120 and 160 ms), two torque levels (80% and 100%), and independent grip multipliers of 80% and 100% for each position. That makes 64 combinations. Reducing grip leaves rolling resistance unchanged. A screen rejects an option on the first counterexample, so a failed row shows one witness. It tests the requested speed followed by lower multiples of 0.05 m/s down to 0.10 m/s. Gearing still limits actual speed.

- At 0.78 and 0.75 m/s the screen observed overruns. At 0.70 and 0.65 m/s it observed insufficient margin.
- At 0.60 m/s all 192 grid runs passed. The least clearance was 77.1 mm. Across the three time steps the largest difference was 2.2 mm in clearance and 9 ms in cycle duration. The software rejects differences above 10 mm or 60 ms. These are numerical consistency criteria chosen for this study.
- After selecting the first passing request, the model retests it and the original request on up to 96 additional combinations at 2 ms. It uses a fixed Halton sequence with bases 2, 3, 5 and 7 for delay, torque and the two grip factors, rounded to whole units. Duplicates and previously tested endpoints are excluded. The original missed at least one criterion in 92 cases. The selected request missed none. A new miss can reject the choice. It never triggers retuning on the extra cases.

This is a deterministic challenge, not a frequency estimate. The two-carton model does not establish hourly capacity. Changing the mixed test has no effect on the warehouse shift or network calculations.

## Accounting and reproduction

**Energy balance** shows mechanical drive work, mechanical braking, rolling losses, contact sliding, inelastic impacts and kinetic energy still present when the run ends. Work uses each impulse times the mean of its before and after velocities. Negative slip dissipation is reported separately as numerical contact gain. The residual excludes any such gain from the loss terms, so created energy remains visible. The screen rejects a solver iteration-limit hit or an absolute residual or contact gain above 0.000001 × max(1 J, positive input). A balanced ledger can still describe an inaccurate model if its inputs are wrong.

**Save run** exports a version 2 trajectory with the exact pair and time step. Recreate it with `machine.simulatePair(run.pair, run.stepMs)`. **Save study** exports the search, equation checks, rejected witnesses and the separate challenge summary. The settings use metres, kilograms and seconds except for response times in milliseconds and reserve in millimetres.

```sh
node tools/physics.js --reference
node tools/physics.js --verify
node tools/physics.js --example > settings.json
node tools/physics.js --run settings.json > study.json
npm run verify
```

Read the status before using results. `passed` covers only the declared cases. `sensitive` means the extra challenge rejected a provisional choice. `no-fit` means the search found no passing request. `check-failed` means a reference check failed.

The grip values, transmission losses, rotary inertia, 350 N roller threshold and synthetic controller timing are assumptions. The model can carry a carton briefly on belt-driven followers alone. The energy panel reports this exposure for the lead carton. Check the supplier’s direct drive support guidance. Deformable packaging, lateral skew, damage, belt fatigue, and operator interactions remain outside the model. Use the findings to challenge a design before purchasing. They cannot certify an installation or establish observed warehouse savings.
