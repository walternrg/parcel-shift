'use strict';
const {Model,reproduce}=require('./kit/engine.js');
const {preset,presets,normalize,station}=require('./kit/config.js');
const {check}=require('./kit/check.js');
module.exports=Object.freeze({
  Model,reproduce,check,preset,presets,normalize,station,
  target:require('./kit/target.js'),
  recovery:require('./kit/recovery.js'),
  manifest:require('./kit/manifest.js'),
  international:require('./kit/international.js'),
  shift:require('./kit/shift.js'),
  shiftInput:require('./kit/shift-input.js'),
  shiftCheck:require('./kit/shift-check.js'),
  shiftExamples:require('./kit/shift-examples.js'),
  shiftStress:require('./kit/shift-stress.js'),
  shiftReplay:require('./kit/shift-replay.js'),
  machine:require('./kit/machine.js'),
  machineNetwork:require('./kit/machine-network.js'),
  dockAudit:require('./kit/dock-audit.js'),
  dock:require('./kit/dock.js'),
  incident:require('./kit/incident.js'),
  fulfillment:require('./kit/fulfillment.js'),
  actuals:require('./kit/actuals.js'),
  rescue:require('./kit/rescue.js'),
  slotting:require('./kit/slotting.js'),
  waves:require('./kit/waves.js'),
  custody:require('./kit/custody.js'),
  receiptStudy:require('./kit/receipt-study.js'),
  dispatch:require('./kit/dispatch.js'),
  stress:require('./kit/stress.js'),
  trials:require('./kit/trials.js'),
  field:require('./kit/field.js'),
  network:require('./kit/network.js'),
  design:require('./kit/design.js'),
  compare:require('./kit/compare.js'),
  routes:require('./kit/routes.js'),
  arrivals:require('./kit/arrivals.js')
});
