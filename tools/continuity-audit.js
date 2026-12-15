#!/usr/bin/env node
// A fixed, synthetic replication of the two limiting events. The inputs come
// only from the checked-in example. No search runs on these extra shifts.
'use strict';
const {createHash}=require('node:crypto');
const {continuity:D,cart:C,cartCheck:K,shiftExamples:X}=require('..');
const study=require('../examples/continuity.json');
const baseline=810023001,count=1000;
function audit(){
  const {settings:s,check:b,selection:a}=study,d=a.list[study.best];
  const old=new Set([...a.seeds,...b.seeds]),scope={};
  const events=[b.high,b.low].map(({start,duration,lag})=>({start,duration,lag}));
  const jobs=events.map(c=>D.scenario(s,d,c));
  const metrics=events.map(()=>({failed:0,serviceMisses:0,overflow:0,breakMisses:0,maxOpen:0,peaks:[],worst:null,lowest:null}));
  let failed=0;
  for(let seed=baseline;seed<baseline+count;seed++){
    if(old.has(seed))throw Error('Seed already used by the screening or check batch.');
    const rows=X.generate(s.plan.id,{...s.plan,seed});
    let bad=false;
    for(const [i,{plan,cart}] of jobs.entries()){
      const r=C.run(plan,rows,cart,scope),m=metrics[i];
      if(!K.check(r).ok||r.summary.offered!==rows.length||r.rest.end-r.rest.start!==60000*s.cart.pause||
        r.rest.start<60000*cart.breakAt||r.items.some((x,j)=>x.ref!==rows[j].ref||r.floor.rows[j].due!==rows[j].due))
        throw Error('Replicated shift could not be reconciled.');
      const {onTime,unfinished}=r.summary,{peakOutside:peak}=r.floor.summary;
      const overflow=peak>s.space,late=onTime*10000<s.minBps*rows.length,rest=r.rest.end>s.plan.minutes*60000;
      if(overflow)m.overflow++;
      if(late)m.serviceMisses++;
      if(rest)m.breakMisses++;
      if(overflow||late||rest){m.failed++;bad=true;}
      m.maxOpen=Math.max(unfinished,m.maxOpen);
      m.peaks.push(peak);
      if(!m.worst||m.worst.peak<peak)m.worst={seed,peak,onTime};
      if(!m.lowest||m.lowest.onTime>onTime)m.lowest={seed,peak,onTime};
    }
    if(bad)failed++;
  }
  const cases=metrics.map(({peaks,...m},i)=>{
    peaks.sort((a,b)=>a-b);
    return {...events[i],...m,p50:peaks[Math.ceil(count*.5)-1],p95:peaks[Math.ceil(count*.95)-1],p99:peaks[Math.ceil(count*.99)-1]};
  });
  return {version:1,studyHash:createHash('sha256').update(JSON.stringify(study)).digest('hex'),index:d.index,
    firstSeed:baseline,shifts:count,arrivals:count*s.plan.volume,checks:count*events.length,failed,cases};
}
if(require.main===module){
  const result=audit();
  if(process.argv[2]==='--verify'){
    require('node:assert/strict').deepEqual(result,require('../examples/continuity-audit.json'));
    console.log('The independent synthetic replications match the saved results.');
  }else process.stdout.write(JSON.stringify(result,null,2)+'\n');
}
module.exports={audit};
