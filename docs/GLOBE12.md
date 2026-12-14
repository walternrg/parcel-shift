# Follow a delayed lane across hubs

Open [Global routes](https://walternrg.github.io/parcel-shift/#globe). The orange route starts in Miami and reaches Madrid. The globe presents the selected plan’s active links. It is a static result until you change the plan or the view.

![The Atlantic network with Miami highlighted, three inbound routes over the Atlantic and several closely spaced European hubs](globe.png)

## Inspect a hub

1. Drag the sphere or use the arrow keys. Pinch, scroll or use the plus and minus controls to zoom.
2. Select any visible pin or code. Its arrival and handling counts refer to the selected plan. **Enter** chooses the hub closest to the center of the visible hemisphere.
3. Use the hub selector to focus a location behind the horizon, such as Hong Kong. **Home** or **Fit** restores the opening camera.

Orange marks the selected late feeder. Turquoise lines show other active connections. White leader lines link hub markers to their labels. The selected hub has a larger ring. In the demo, Madrid and Barcelona are close together. Their labels can be easier to select than their pins.

## Read the geography correctly

- Hub positions in the [sample data](../kit/international.js) represent cities. They do not describe the physical positions of a carrier’s facilities.
- Each line follows the short great-circle path between two coordinates, lifted above a unit sphere. The arc height, relief lighting, terminator and marker size are for legibility. They do not indicate altitude, current vehicle position or local time.
- Scheduled departures with the same origin and destination share a line. Line thickness varies with the square root of combined loaded counts relative to the busiest displayed lane. The disrupted lane uses a fixed emphasis. Use the underlying shipment records to distinguish co-routed trips. A hub transfer is a handling event, so adding hub counts can double-count an original shipment.
- Pins and routes behind the globe are occluded. A high arc can appear above the horizon before its endpoint becomes visible. A crowded view prioritizes selected and disrupted labels. Zoom or use the hub selector to inspect other IDs.
- The hand-drawn continental silhouettes are schematic. They omit many small islands and have no political boundaries. The map never supplies distances, routing constraints, transit times or delivery predictions to the scheduling engine.

## Use the offline renderer

Include [the renderer](../kit/globe.js) and a focusable canvas with CSS dimensions and `touch-action: none`. A 2D canvas receives the software-rendered sphere, so a WebGL context, a map provider and external assets are unnecessary.

```js
const globe = ShiftGlobe.create(canvas)
const view = {
  hubs: ShiftInternational.hubs(),
  legs: ShiftInternational.demo().legs,
  selected: 'MAD',
  disrupted: 'West',
  onPick(id) {
    view.selected = id
    globe.draw(view)
  }
}
globe.draw(view)
globe.focus('HKG')
globe.zoom(1.2)
globe.reset()
```

Each hub needs a string ID and finite latitude and longitude in degrees, called `lat` and `lon`. Omitted coordinates leave a location unmapped. IDs in the view are abbreviated to six uppercase characters. Each leg has an ID, origin `from`, destination `to` and optional nonnegative `volume`. Filter cancelled trips before drawing. Calling `draw` preserves the camera. Call `destroy()` when the canvas is removed.

Run `node tools/render-globe.js` to regenerate the image from the same drawing code. Run `node --test test/globe12.test.js` for geographic edge cases, horizon visibility, interaction, resizing and camera reset checks.
