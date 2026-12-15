# Reading the workcell replay

The left benches show intake. The middle section shows either the powered roller line or manual work. Exceptions go to the rear desk. The right benches show dispatch. The signal towers show one state per area, in order of priority.

| Lit lens | State |
| --- | --- |
| Top, red | Scheduled stop |
| Middle, amber | At least one item waiting |
| Bottom, mint | At least one occupied position |
| None | Idle |

A worker represents a staffed position and stays visible between tasks. A carton remains on its bench while service is paused or the next area is full. Waiting items count in the queue totals only. The empty cages and stacked totes are fixtures. Use the clock and the counts to follow a handoff. The replay changes which station shows the piece at the recorded events. It does not simulate walks or carrying paths between desks.

## What is drawn to scale

The 4.8 m line reuses the [roller model](MACHINE14.md), including shaft positions, drive motion, sensors and the sampled carton. The shift times one isolated transfer from zone 2 to zone 4. The first zone is unused. The carton rests at the start and end for the load and unload allowances. When the shift groups products into weight bands, the line shows the simulated representative carton.

Manual desks use the original length, width and height for all four generated examples. The drawing accommodates lengths of 240–920 mm, widths of 150–660 mm and heights of 100–480 mm. A piece outside any of those ranges appears as a 600 × 380 × 320 mm marker. This substitution affects only the picture. The original dimensions still determine routing.

Desk heights, reach, tool movements and floor clearances are illustrative. The worker gestures follow elapsed service time. The scene cannot establish ergonomic suitability, safe lifting loads or a buildable floor plan.
