#!/usr/bin/env node
// The specific failure is a previously published example. Keep thresholds
// and settings fixed when testing the later, disjoint synthetic day IDs.
'use strict';
const {isDeepStrictEqual}=require('node:util');
const R=require('../kit/receiver.js'),I=require('../kit/cell-input.js');
const P=require('../kit/physics.js'),C=require('../kit/cell.js');
function run(){
  const physics=P.run(P.example()),cell=C.study(physics);
  const r=R.setup(physics,cell);
  const variants=['current','expanded','shared','restore'];
  if(!isDeepStrictEqual(r,require('../examples/receiver.json').model))
    throw Error('Update and check the reference settings first.');
  const known=I.sample(862,1);
  const specific=R.batch(r,known);
  const sweep=R.batch(r,known,Array.from({length:477},(_,i)=>i*60000),variants);
  const challenge=[];
  // Five separate four-minute outages, never combined in a single shift.
  for(const start of [3033,4033,5033]){
    const starts=[175,200,225,265,310].map(m=>m*60000);
    const summary={start,days:1000,starts,configs:{}};
    for(let i=0;i<1000;i+=50){
      const part=R.batch(r,I.sample(start+i,50),starts,variants);
      for(const key of variants){
        const b=part.configs[key],a=summary.configs[key];
        if(!a){summary.configs[key]=b;continue;}
        if(!a.first)a.first=b.first;
        if(b.peak>a.peak||b.peak===a.peak&&b.worst.late+b.worst.unfinished>a.worst.late+a.worst.unfinished)a.worst=b.worst;
        for(const k of ['peak','maxOccupied'])a[k]=Math.max(a[k],b[k]);
        for(const k of ['runs','failed','failedDays','overflow','lateBreaks','missedGoal','incomplete','overMs','blockedMs','onTime','late','unfinished','gained','lost'])a[k]+=b[k];
      }
    }
    challenge.push(summary);
  }
  return {version:1,model:r,specific,sweep,challenge};
}
if(require.main===module){
  const result=run();
  if(process.argv[2]==='--verify'){
    if(!isDeepStrictEqual(result,require('../examples/receiver-stress.json')))throw Error('Receiver stress study changed.');
    console.log('Receiver sweep and three 1,000-day challenge blocks match.');
  }else console.log(JSON.stringify(result));
}
module.exports=Object.freeze({run});
