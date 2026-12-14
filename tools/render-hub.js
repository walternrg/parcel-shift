'use strict';
const {join}=require('node:path');
const surface=require('./png-canvas.js')(join(__dirname,'../docs/hub.png'),820,452);
const scene=require('../kit/hub-scene.js').create(surface);
scene.draw({stage:'gate',progress:1,loaded:false});
scene.destroy();
