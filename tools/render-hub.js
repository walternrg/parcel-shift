'use strict';
const {join}=require('node:path');
const surface=require('./png-canvas.js')(join(__dirname,'../docs/hub.png'),820,452);
const scene=require('../kit/hub-scene.js').create(surface);
const {incident,recovery,international,dock}=require('../main.js');
const clip=dock.create(incident.explain(recovery.run(international.demo()),'extra').before);
scene.draw({pose:clip.sample(clip.cutoff)});
scene.destroy();
