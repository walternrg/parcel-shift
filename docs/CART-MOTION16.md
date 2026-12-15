# How a cart crosses one aisle

A leg starts at rest, accelerates, cruises if there is enough distance, then brakes to rest at the far end. The empty return uses the same equations with zero payload. Handling, waiting, turning and the worker's availability belong to the shift schedule.

## A 12 m example

The synthetic cart weighs 35 kg empty. With the same speed setting, adding weight can consume more effort before it costs much time.

| Payload | Gross mass | One-way time | Peak applied force | Positive work at the cart |
|---:|---:|---:|---:|---:|
| 0 kg | 35 kg | 10.577 s | 36.6 N | 125.1 J |
| 54 kg | 89 kg | 10.581 s | 93.0 N | 318.1 J |
| 108 kg | 143 kg | 11.356 s | 95.0 N | 511.1 J |

The 108 kg example tests the force ceiling in isolation. The default schedule has a 90 kg payload limit and would reject that load.

A loaded leg at 54 kg and a separate empty return occupy **21.158 seconds of motion**. A calculation at constant 1.35 m/s gives only 17.778 seconds because it skips both starts and both stops. Neither total includes handling or waiting.

These numbers describe a hypothetical level aisle. The inputs are adjustable planning assumptions. They do not establish human capability, cart capacity, safe loads, staffing suitability or site performance. Mechanical work in joules excludes metabolism and other duties.

## Reproduce the calculation

Run from the repository root in Node.js.

```sh
node - <<'JS'
const M = require('./kit/cart-motion.js')
for (const kg of [0, 54, 108]) {
  const leg = M.run(M.defaults, kg)
  if (!leg.ok) throw Error(leg.reason)
  console.log(kg, leg.duration, leg.peakForce, leg.workJ)
}
JS
node --test test/cart-motion16.test.js
```

The standalone page exposes the same module as `ShiftCartMotion`. Call `normalize(plan)` to extract only its mechanics fields. Omitted fields use defaults. Provided values must be finite numbers inside the inclusive ranges below. These bounds limit the simulation inputs. They are not equipment ratings.

| Field | Default | Allowed range | Meaning |
|---|---:|---:|---|
| `distance` | 12 | 3–40 | Straight path in metres, one way |
| `tare` | 35 | 5–300 | Empty cart mass in kg |
| `speed` | 1.35 | 0.1–2.5 | Walking speed ceiling in m/s |
| `accel` | 0.8 | 0.1–3 | Magnitude limit for acceleration and deceleration in m/s² |
| `force` | 95 | 1–500 | Forward effort ceiling in N |
| `power` | 100 | 1–1,000 | Positive mechanical power ceiling in W |
| `brake` | 110 | 1–500 | Available opposing effort in N, additional to rolling drag |
| `resistance` | 0.025 | 0–0.15 | Rolling resistance coefficient |

`run(plan, payloadKg)` computes a single leg. The payload defaults to 0 kg. The caller checks geometry and cart capacity separately. Read `ok` before charging any time. A stalled cart has insufficient forward force to exceed rolling resistance. A leg longer than 24 hours is classified as a timeout. Both return a null duration, a reason and stationary samples at the origin. An invalid numeric input raises an error.

For a successful leg, `duration` is the elapsed time rounded up to a whole millisecond. A fractional remainder is spent at rest. Evaluate `sample(ms)` at any time, in any order, to get position `x`, speed `v`, signed acceleration `a` and signed applied `force`. Positive points toward that leg's destination. The result also reports gross `mass`, rolling drag `rolling`, `peakSpeed`, maximum absolute `peakForce`, `peakPower` for driving, `workJ` for positive work and `brakeJ` for mechanical energy absorbed by opposing effort.

## Equations and numerical checks

Let **m** be tare plus payload and **R** be constant rolling drag, equal to mass times 9.80665 m/s² times the resistance coefficient. While moving, the signed applied force equals **m a + R**. With acceleration limit **c**, the initial applied force **F** is the smaller of the force setting and **R + m c**. Initial acceleration **A** is **(F − R) / m**. The stopping deceleration **B** is the smaller of **c** and **(brake + R) / m**. When rolling drag alone exceeds the requested deceleration, positive effort is needed even during the stop.

The initial force holds until the cart reaches the speed ceiling, must start braking, or reaches the power limit **P** at speed **k = P / F**. Braking from speed **v** needs a distance **v² / (2 B)**. The solver reserves this distance before accepting a peak speed. At a sustained cruise the applied force only balances rolling drag.

During a power-limited ramp, **m dv/dt = P / v − R**. To integrate this without a simulation time step, change variables to **dt/du = v/k**. Starting at the power transition, define **q = R u / (m k)**. Velocity then follows

```math
v(u) = k + A u (1 - e^{-q})/q.
```

At zero drag the ratio tends to 1. Integrating **v/k** gives elapsed time. Integrating **v²/k** gives distance. The module uses series expansions for the small differences of exponentials near zero drag, then bisection for the stopping boundary and for random-access time samples. It never assumes that a power-limited cart can reach its speed ceiling.

The tests compare the analytic no-drag profiles, sample a loaded leg at half-millisecond intervals, and integrate signed drive power independently. Each complete leg starts and ends at rest, so positive work minus absorbed braking work equals rolling drag times distance. The tests also exercise stalls, very low power, short legs, out-of-order clock reads and browser parity.

## Limits to check at a site

This straight-line model excludes slopes, steering, orientation changes, caster swivel and breakaway resistance, wheel rotational inertia, obstacles, competing traffic, tip stability, worker fatigue and jerk limits. Measure real loaded and empty runs separately. Use site-specific handling limits, route geometry and equipment data. Reserve separate shifts to check whether predictions hold under different demand.
