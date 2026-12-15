// Reproduce the planner's opening view from the default shift ledger.
'use strict';
const {join}=require('node:path');
const {run}=require('../kit/shift.js');
const replay=require('../kit/shift-replay.js').create(run());
const canvas=require('./png-canvas.js')(join(__dirname,'../docs/shift.png'),920,446);
const scene=require('../kit/shift-scene.js').create(canvas);
scene.draw(replay.sample(replay.focus));
scene.turn(-.111,.038);
scene.zoom(.961);
scene.destroy();
