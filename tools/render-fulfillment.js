// Render a real fulfillment snapshot through the floor's CPU fallback.
'use strict';
const { join } = require('node:path');
const canvas = require('./png-canvas.js')(join(__dirname, '../docs/fulfillment.png'));
const F = require('../kit/fulfillment.js');
const scene = require('../kit/pick-scene.js').create(canvas);
const result = F.run(F.demo());
scene.draw(result, 1525500, { routes: true, labels: true });
scene.destroy();
