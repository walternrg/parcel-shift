'use strict';
const {Model,reproduce}=require('./kit/engine.js');
const {preset,presets,normalize,station}=require('./kit/config.js');
const {check}=require('./kit/check.js');
module.exports=Object.freeze({
  Model,reproduce,check,preset,presets,normalize,station,
  design:require('./kit/design.js'),
  compare:require('./kit/compare.js'),
  routes:require('./kit/routes.js'),
  arrivals:require('./kit/arrivals.js')
});
