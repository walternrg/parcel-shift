#!/usr/bin/env node
// Freeze timing, handling and stop policy before generating new days.
'use strict';
const U=require('../kit/unload.js'),I=require('../kit/cell-input.js');
const {isDeepStrictEqual}=require('node:util');
function run(){
  const cell=require('../examples/cell.json'),r=U.study(require('../examples/physics.json'));
  if(!isDeepStrictEqual(r,require('../examples/unload.json'))||cell.stress.trigger!==r.trigger)
    throw Error('Regenerate the example first.');
  const layouts={};
  for(const key of ['proposed','compact']){
    const m=r[key];
    layouts[key]={standard:m.duration,delayed:m.duration+r.unloader.wait};
  }
  const groups=[];
  for(const start of [33,1033,2033]){
    const cases=[];
    for(const [key,times] of Object.entries(layouts))for(const [timing,unload] of Object.entries(times)){
      const acc={key,timing,unload,days:0,failedDays:0,runs:0,passed:0,late:0,unfinished:0,overMs:0,peak:0,worst:null};
      for(let i=0;i<1000;i+=50){
        const x=U.batch(cell,I.sample(start+i,50),unload);
        for(const k of ['days','failedDays','runs','passed','late','unfinished','overMs'])acc[k]+=x[k];
        if(!acc.worst||x.peak>acc.peak||x.peak===acc.peak&&x.worst.late>acc.worst.late)acc.worst=x.worst;
        acc.peak=Math.max(acc.peak,x.peak);
      }
      cases.push(acc);
    }
    groups.push({start,cases});
  }
  return {version:1,trigger:r.trigger,queueLimit:r.plan.queueLimit,groups};
}
if(require.main===module){
  const result=run();
  if(process.argv[2]==='--verify'){
    if(!isDeepStrictEqual(result,require('../examples/unload-stress.json')))throw Error('Unloader challenge changed.');
    console.log('All three 1,000-day unloader blocks match.');
  }else console.log(JSON.stringify(result));
}
module.exports={run};
