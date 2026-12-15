#!/usr/bin/env node
// Fixed designs and identical per-seed arrivals. Emit aggregates only.
'use strict';
const C=require('../kit/cart.js');
const {check}=require('../kit/cart-check.js');
const {isDeepStrictEqual:same}=require('node:util');

const exampleSeed=5721,first=991001;
const cases=[
  ['normal',{}],
  ['speed',{speed:1.05}],
  ['pause',{pause:45}],
  ['handling',{load:3.5,unload:3.5}],
  ['sort3',{},3],
  ['sort4',{},4]
];
function summarize(seeds,settings,extraSeconds){
  const stats={shifts:seeds.length,offered:0,base:0,trial:0,gained:0,lost:0,
    peakOutside:0,basePeakOutside:0,baseUnfinished:0,trialUnfinished:0,minimumTrial:Infinity,perfectShifts:0};
  for(const seed of seeds){
    const {base,trial,gained,lost}=C.order({...C.example(),seed},undefined,settings,extraSeconds);
    if(!check(base).ok||!check(trial).ok)throw Error('Invalid cart ledger for seed '+seed+'.');
    const seconds=base.floor.plan.seconds.slice();
    seconds[0]+=extraSeconds;
    if(base.floor.plan.priority!==false||trial.floor.plan.priority!==true||
      !same({...base.floor.plan,priority:true,seconds},trial.floor.plan)||
      !same(base.plan,trial.plan)||!same(base.floor.rows,trial.floor.rows))
      throw Error('Comparison changed more than queue policy or retrieval time for seed '+seed+'.');
    const a=base.summary,b=trial.summary;
    if(a.onTime+gained.length-lost.length!==b.onTime)
      throw Error('Unbalanced deadline changes for seed '+seed+'.');
    stats.offered+=a.offered;
    stats.base+=a.onTime;
    stats.trial+=b.onTime;
    stats.gained+=gained.length;
    stats.lost+=lost.length;
    stats.basePeakOutside=Math.max(stats.basePeakOutside,base.floor.summary.peakOutside);
    stats.peakOutside=Math.max(stats.peakOutside,trial.floor.summary.peakOutside);
    stats.baseUnfinished+=a.unfinished;
    stats.trialUnfinished+=b.unfinished;
    stats.minimumTrial=Math.min(stats.minimumTrial,b.onTime);
    if(b.onTime===b.offered)stats.perfectShifts++;
  }
  return stats;
}
function study(seeds=Array.from({length:24},(_,i)=>first+i)){
  // Optional short prefixes exercise the same code in unit tests.
  if(!Array.isArray(seeds)||seeds.length<1||seeds.length>24||
    Array.from(seeds).some((n,i)=>n!==first+i))
    throw RangeError('Use the first 1–24 consecutive seeds starting at 991001.');
  const scenarios=cases.map(([id,overrides,extraSeconds=0])=>{
    const settings=C.normalize({distance:5,breakAt:240,pause:30,...overrides});
    return {id,settings,extraSeconds,example:summarize([exampleSeed],settings,extraSeconds),
      holdout:summarize(seeds,settings,extraSeconds)};
  });
  return {exampleSeed,firstSeed:seeds[0],lastSeed:seeds.at(-1),scenarios};
}
if(require.main===module){
  if(process.argv.length>2){
    process.stderr.write('Run node tools/cart-study.js without arguments.\n');
    process.exitCode=1;
  }else process.stdout.write(JSON.stringify(study(),null,2)+'\n');
}
module.exports=Object.freeze({study});
