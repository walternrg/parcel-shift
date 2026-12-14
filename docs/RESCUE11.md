# How early must a receipt arrive?

Use an anonymous fulfillment project to ask whether advancing one scheduled stock receipt would protect more deadlines. Each candidate reruns the same orders, layout, staff, breaks, capacities and quantities. All times are elapsed milliseconds from opening.

```sh
node kit/cli.js rescue @demo --trace O085 --minutes 30
node kit/cli.js rescue @demo --trace O085 --csv > receipt-times.csv
node kit/cli.js rescue @demo --project > proposed-shift.json
node kit/cli.js fulfillment proposed-shift.json
```

The first command shows the selected order's timing. The CSV includes target timing for every trial. The project export includes the full order stream. Keep identifiers anonymous before importing or sharing.

## Four-aisle example

Order O085 needs two S05 units. Only one is free at release. Moving 200 incoming units from minute 48 to minute 36 is the smallest tested change that gets every order through on time. Minute 37 still leaves two orders late.

| Measure | Original | Proposed |
| --- | ---: | ---: |
| Orders on time | 257 of 270 | 270 of 270 |
| O085 completion, ms | 2,946,680 | 2,226,680 |
| 95th percentile order time, ms | 839,965 | 489,093 |
| Units shipped | 763 | 763 |
| Peak packing queue | 12 | 14 |

O085 is due at 2,285,573 ms. The earlier receipt saves its deadline while order O120 finishes 242,448 ms later and still meets its own deadline. Check the extra packing space and any customer impact before changing a schedule.

## Selection and limits

- Without an ID, the model selects the earliest due miss, including unfinished orders already due at closing. It selects the first scheduled receipt after release and through reservation or shift end for a SKU short at release. If no such receipt exists, select a different order with `--trace`.
- The baseline competes with each one-minute advance up to the selected limit of 1–120 minutes, default 30. The final candidate stops at opening if needed. Repeated runs can expose bottlenecks that move between stations.
- A candidate must preserve every previously on-time order, ship at least as many units, and avoid increasing rejected units or unfinished orders. Among these, most orders on time wins. Ties favor the latest receipt.
- A win for the whole shift can leave the chosen order short. Check `targetStatus` and `targetEnd`. The worst delay compares only orders completed in both runs. The model does not price expediting, check supplier feasibility or optimize combinations of receipts.

For an embedding, `require('../kit/rescue.js').run(project, id, minutes)` returns both summaries, candidate rows, gained and lost order IDs, the worst delay and a proposed project. Use `steps` for progress between runs. See [the timing and trade-off tests](../test/rescue11.test.js).
