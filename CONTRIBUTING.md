# Contributing to Parcel Shift

Start with the smallest synthetic case that demonstrates the change. A new flow can often be expressed as one JSON file without changing the engine.

1. Start from [the minimal project](examples/minimal.json) or export a draft from the browser. Use stable IDs and anonymous sample data. Place local experiments under `local/`.
2. Run `node kit/cli.js validate local/my-project.json`. Check the same project in the browser. Explain which behavior you expected and what happened.
3. Put code changes in the source modules, then run `node build.js` to regenerate the standalone page. Update the shipped HTML in the same change. The browser and CLI must use the same model and schema.
4. Add a test that fails without your change. Run `npm run verify` to check the generated file, tests and all four benchmarks. If timing or routing changes intentionally, describe why the reference output should change and review the affected IDs before regenerating the benchmark.
5. For visual changes, inspect the dispatch cart, the shift planner, the powered roller line, the recovery desk, the globe, a small room and the 100,000-arrival example. Use `npm run preview` to rebuild the seven example images. The UI test harness uses a simulated DOM and the CPU renderer. Check the target browser separately for styling, scrolling and pointer behavior.
6. Describe tradeoffs. Compare the same arrival IDs, timing and classes. Report unfinished parcels and refusals as well as handoffs. Use fresh seeds when evaluating a change selected with earlier simulations.

A useful bug report includes the version, browser or Node version, seed, anonymous reproducer, sequence of actions and expected count or event. Avoid real manifests, customer records, identifiers, account details, private floor plans and third-party assets without permission. Review newly generated files before sharing.

Contributions are distributed under the project [MIT license](LICENSE).

For a courier change, run `npm run benchmark` and check the original IDs that change status. A capacity or timing change can gain one on-time handoff and lose another without moving the total. Include a minimal two-hub witness or a synthetic schedule with precise UTC times. Explain the expected behavior at the exact cutoff. Rebuild `docs/index.html` with `node build.js` after changing any application source. The archived 0.9 page stays unchanged.

For fulfillment changes, try `node kit/cli.js fulfillment examples/fulfillment.json`. Check bin stock and order counts before and after the change, including unfinished work. Use anonymous examples for [observed times](docs/ACTUALS11.md). For picking studies, keep the evaluation demand separate from training.

For connection recovery, start from [the international example](docs/INTERNATIONAL12.md). Explain how a change affects recovered and newly missed promises separately. Test both sides of a loading cutoff and check priority protection, budget rejection and the selected shipment in the browser.
