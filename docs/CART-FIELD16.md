# Check a cart model against timed trips

Use this comparison to ask whether a single speed setting predicts future trips more accurately. It tests straight, level travel from rest to rest. A full delivery also includes waiting, loading, unloading and repositioning. Keep those operations on separate clocks.

## Try the example first

The [sample observations](../examples/cart-observations.csv) are invented. The first eight trips fit a speed cap and the last five test the chosen value. With the default [cart motion settings](CART-MOTION16.md), the comparison gives these results.

| Timing model | Cap in m/s | Mean absolute error on five check trips | Signed mean error | Largest absolute error |
|---|---:|---:|---:|---:|
| Entered | 1.35 | 2.7148 s | −2.7148 s | 5.130 s on line 13 |
| Fitted on eight trips | 1.05 | 0.3112 s | −0.1276 s | 0.579 s on line 12 |

The original prediction finishes early by an average of 2.7148 seconds. The lower cap reduces mean absolute error on these five check trips by 2.4036 seconds. Real observations can give a negative gain. A speed setting that fits one sample can perform worse on a different shift.

## Record observations

1. Choose one cart configuration, floor condition and type of movement. Record ordinary work without asking anyone to alter their pace or payload.
2. Define the split before reviewing predictions. Mark earlier trips **fit** and reserve trips from a later day or full shift for **check**. Keep trips from the same delivery cycle in the same group. Include the range of distances, empty returns and loads the model will encounter.
3. Time each straight leg from first motion to rest at the destination. Measure the distance traveled by the cart center. Record payload separately from the cart's own mass. Use zero for an empty return.
4. List interrupted journeys separately and account for the interruption when evaluating the complete shift. An interrupted trip cannot isolate the straight travel component on its own. Document any exclusions before fitting.
5. Keep the four-column CSV local. Leave out names, references, addresses and exact timestamps. The supplied example is safe to share. Avoid publishing real observations or project files containing operational data.

```csv
distance_m,payload_kg,observed_s,split
12,0,12.650,fit
6,12,6.750,fit
8,20,9.020,check
```

| Column | Meaning |
|---|---|
| distance_m | Straight travel in metres from 3 through 40 |
| payload_kg | Mass on the cart in kilograms, including any carrier weight excluded from tare |
| observed_s | Positive travel duration in seconds, at most 86,400 |
| split | Exactly fit or check |

Supply 2–256 rows with at least one observation in each group. Each numeric field accepts unsigned decimal values with up to three decimal places. The file may contain up to 32,768 characters. Whole-cell double quotes, an initial byte order mark and common line endings are supported. Keep the header and column order unchanged.

The parser shares the motion engine's numeric payload range of 0 through 2,000,000 kg. This input range conveys no equipment rating. Check the specific equipment and handling procedure independently. Invalid rows or a modeled trip that fails to complete stop the entire analysis. The output identifies problematic lines without printing private cells.

## Read the result

The program varies only the speed cap. It uses the entered value and 49 grid points from 0.10 through 2.50 m/s in increments of 0.05 m/s. Distances and payloads come from each row. Tare, resistance, acceleration, driving force, braking force and power stay fixed. The [motion model](CART-MOTION16.md) may never reach the requested speed on a short or heavy trip.

Each observation receives equal weight. The selected cap minimizes total absolute error in milliseconds on **fit** observations alone. Among equal scores the nearest cap to the entered value wins, with the lower cap preferred at equal distance. The entered cap stays in place if it shares the best score. Several equally good caps can indicate that the observed trips reveal little about top speed.

After selection, both caps are scored on the same untouched **check** observations.

- **Mean absolute error** is the average size of a timing error, regardless of sign.
- **Bias** averages predicted time minus observed time. A negative value means the model is early on average. Early and late trips can cancel.
- **Worst error** is the largest absolute difference. The row number counts the header as line 1. The first tied row is shown.
- **Check gain** subtracts fitted mean absolute error from the entered model's error. A negative value means the fitted cap performed worse.

Treat a short check set as preliminary. If you change the model after seeing check results, reserve another untouched shift for the next comparison. Alignment on cart travel alone cannot verify staffing, dock capacity, deadline performance, human effort or equipment suitability. The fitted value describes a model parameter and imposes no operating speed.

## Reproduce offline

Run from the repository root with Node.js.

```sh
node - <<'JS'
const field = require('./kit/cart-field.js')
const result = field.analyze(field.example())
console.log(result)
JS
node --test test/cart-field16.test.js
```

For local measurements, pass the CSV string and your existing mechanics settings to `analyze(csv, plan)`. The call leaves the settings unchanged. It returns `count`, `entered`, `fitted`, `ties` and `checkGainMs`. Each model includes `speed` in m/s and separate `fit` and `check` summaries with `n`, `maeMs`, `biasMs`, `worstMs` and `worstLine`. Results exclude raw rows. The same functions are available as `ShiftCartField` in the standalone browser build.
