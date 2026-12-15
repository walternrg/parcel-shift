// Reproduce a two-piece transfer on the default shift.
'use strict';
const {join}=require('node:path');
const report=require('../kit/cart.js').run();
const replay=require('../kit/cart-replay.js').create(report);
const pair=report.trips.find(t=>t.indices.length===2&&t.indices.every(i=>report.floor.rows[i].height>=.38));
const canvas=require('./png-canvas.js')(join(__dirname,'../docs/cart.png'),920,440);
const scene=require('../kit/cart-scene.js').create(canvas);
scene.view('follow');
scene.draw(replay.sample(pair?pair.arrive-1840:replay.focus));
scene.turn(-.035,-.028);
scene.zoom(.941);
scene.destroy();
