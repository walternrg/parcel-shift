'use strict';
const {join}=require('node:path');
const surface=require('./png-canvas.js')(join(__dirname,'../docs/machine.png'),920,470);
const scene=require('../kit/machine-scene.js').create(surface);
const clip=require('../kit/machine.js').simulate();
scene.draw(clip.sample(2120));
scene.destroy();
