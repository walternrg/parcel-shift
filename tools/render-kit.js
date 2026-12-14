// Render the README illustration from the configurable project floor using the CPU fallback.
'use strict';
const { join } = require('node:path');
const canvas = require('./png-canvas.js')(join(__dirname, '../docs/kit.png'));
require('../kit/scene.js');
// Every moving feature in this frame samples the model's 331-second state.
const {Model}=require('../kit/engine.js');
const {preset}=require('../kit/config.js');
const scene=window.ShiftScene.create(canvas);
const model=new Model(preset('parcel'));
scene.draw(model.advance(331000).view(),{selected:'deskA',paths:true,labels:true});
