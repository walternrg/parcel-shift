#!/usr/bin/env node
// Reproduce with node tools/earlier-notice.js. No search on the fresh shifts.
'use strict';
const {continuity:D,planSearch:P,shiftExamples:X}=require('..');
const study=require('../examples/continuity.json');
const settings=D.normalize(study.settings),chosen=study.selection.list[study.best];
const candidate=[160,2,8,100,4]; // Intake, transfer, exceptions, dispatch, staging.
const sum=a=>a.reduce((n,x)=>n+x,0);

function scenario(start,lag,layout,notice){
  const duration=settings.stop;
  const {plan,cart}=D.scenario(settings,chosen,{start,duration,lag});
  if(layout==='redistributed'){
    plan.buffers=candidate.slice(0,4);
    cart.spaces=candidate[4];
  }
  const places=[...plan.buffers,cart.spaces];
  if(sum(places)!==274)throw Error('Internal waiting places changed.');
  if(notice==='onset'){
    // Begin response at the stop. Check again before the request. A restart
    // at that instant takes priority, and the fallback remains the last minute.
    const ready=Math.max(settings.earliest,start+lag);
    cart.breakAt=ready<=settings.latest&&ready<start+duration?ready:settings.latest;
  }
  const info={start,duration,lag,layout,places,notice,request:cart.breakAt};
  return {info,plan,cart};
}

function replay(firstSeed,shifts,jobs){
  const scope={},cases=jobs.map(({info})=>({...info,failed:0,overflow:0,serviceMisses:0,
    breakMisses:0,maxOpen:0,worst:null,lowest:null}));
  let failedShifts=0;
  for(let seed=firstSeed;seed<firstSeed+shifts;seed++){
    // All comparisons use the exact same arrivals, parcel attributes and deadlines.
    const rows=X.generate(settings.plan.id,{...settings.plan,seed});
    let failed=false;
    for(const [i,{plan,cart}] of jobs.entries()){
      const m=P.checked(plan,rows,cart,scope),z=cases[i];
      if(m.offered!==settings.plan.volume||m.onTime+m.late+m.unfinished!==m.offered||
         m.request!==z.request||m.endMs-m.actualMs!==settings.cart.pause*60000)
        throw Error('Synthetic shift did not reconcile.');
      const overflow=m.peak>settings.space,service=m.onTime*10000<settings.minBps*m.offered;
      const missedBreak=m.endMs>plan.minutes*60000;
      if(overflow)z.overflow++;
      if(service)z.serviceMisses++;
      if(missedBreak)z.breakMisses++;
      if(overflow||service||missedBreak){z.failed++;failed=true;}
      z.maxOpen=Math.max(z.maxOpen,m.unfinished);
      const point={seed,peak:m.peak,onTime:m.onTime,unfinished:m.unfinished};
      if(!z.worst||point.peak>z.worst.peak)z.worst=point;
      if(!z.lowest||point.onTime<z.lowest.onTime)z.lowest=point;
    }
    if(failed)failedShifts++;
  }
  return {firstSeed,shifts,arrivals:shifts*settings.plan.volume,checks:shifts*jobs.length,failedShifts,cases};
}

function audit(){
  const fixed=(start,lag)=>scenario(start,lag,'redistributed','onset');
  const compare=(start,lag)=>[
    scenario(start,lag,'v0.22','window'),scenario(start,lag,'v0.22','onset'),
    scenario(start,lag,'redistributed','window'),fixed(start,lag)
  ];
  return {version:1,source:'synthetic',outsideLimit:settings.space,minBps:settings.minBps,
    breakMinutes:settings.cart.pause,distance:chosen.distance,parcelsPerShift:settings.plan.volume,
    knownEarly:replay(810022001,24,compare(170,2)),
    knownRare:replay(810023700,1,compare(184,0)),
    validation:replay(830023001,1000,[fixed(170,2),fixed(184,0),fixed(160,2)])};
}
if(require.main===module)process.stdout.write(JSON.stringify(audit(),null,2)+'\n');
module.exports={audit};
