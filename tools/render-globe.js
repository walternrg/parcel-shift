// Deterministic offline network view. No external map tiles or font files.
'use strict';
const {join}=require('node:path');
const I=require('../kit/international.js');
const legs=require('../kit/network.js').run(I.demo()).legs.map(t=>({...t,volume:t.loaded}));
const scene=require('../kit/globe.js').create(require('./png-canvas.js')(join(__dirname,'../docs/globe.png'),700,420));
global.devicePixelRatio=1.2;
scene.draw({hubs:I.hubs(),legs,disrupted:'West',selected:'MAD'});
scene.destroy();
