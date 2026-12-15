#!/usr/bin/env node
// Revisit both published failures, then challenge one frozen plan with fresh
// demand. No choice in this file depends on the output of the challenge.
'use strict';
const {isDeepStrictEqual}=require('node:util');
const A=require('../kit/appointment.js'),C=require('../kit/continuity.js');
const notice=require('./earlier-notice.js');
function audit(){
  const s=A.normalize(A.example()),d=C.layouts(s.base)[s.index],scope={};
  const lead=25;
  if(s.maxAdvance!==lead||s.slip!==5)throw Error('Review the locked appointment before changing the example.');
  const test=(start,lag,delay)=>({start,lag,duration:s.base.stop,delay});
  const compare=(start,lag)=>[null,5,0].map(delay=>test(start,lag,delay));
  function replay(firstSeed,shifts,tests){
    const cases=tests.map(x=>({...x,failed:0,overflow:0,serviceMisses:0,breakMisses:0,
      maxOpen:0,lowest:null,worst:null,exhaustedReserve:0}));
    let failedShifts=0;
    for(let seed=firstSeed;seed<firstSeed+shifts;seed++){
      const original=A.demand(s,{seed}),rows=new Map([[null,original]]);
      let failed=false;
      for(const c of cases){
        if(!rows.has(c.delay)){
          const moved=A.advance(s,original,lead-c.delay);
          if(moved.changed!==240)throw Error('Unexpected appointment size.');
          rows.set(c.delay,moved.rows);
        }
        const m=A.runCase(s,d,rows.get(c.delay),c,scope);
        const reasons=A.failures(s,m);
        if(reasons.length){failed=true;c.failed++;}
        if(reasons.includes('space'))c.overflow++;
        if(reasons.includes('service'))c.serviceMisses++;
        if(reasons.includes('break'))c.breakMisses++;
        if(m.peak>s.base.space-s.reserve)c.exhaustedReserve++;
        c.maxOpen=Math.max(c.maxOpen,m.unfinished);
        const p={seed,peak:m.peak,onTime:m.onTime,offered:m.offered};
        if(!c.worst||m.peak>c.worst.peak)c.worst=p;
        if(!c.lowest||m.onTime<c.lowest.onTime)c.lowest=p;
      }
      if(failed)failedShifts++;
    }
    return {firstSeed,shifts,checks:shifts*cases.length,failedShifts,cases};
  }
  const examples=[[810022011,170,2],[810023700,184,0],[810023700,160,2]].map(([seed,start,lag])=>{
    const c=test(start,lag,s.slip),original=A.demand(s,{seed});
    return {seed,...c,...A.paired(s,d,original,lead-c.delay,c,scope)};
  });
  return {version:1,source:'synthetic',lead,examples,
    early:replay(810022001,24,compare(170,2)),
    repeat:replay(810023001,1000,[...compare(184,0),...compare(191,0)]),
    fresh:replay(820024001,1000,[test(160,2,5),test(170,2,5),test(184,0,5),test(191,0,5)]),
    interior:replay(820025001,100,[1,2,3,4].flatMap(n=>[test(160,2,n),test(184,0,n)])),
    beyond:replay(810023700,1,[10,15,20].map(n=>test(160,2,n))),
    alternative:notice.audit()};
}
if(require.main===module){
  const out=audit();
  if(process.argv[2]==='--verify'){
    const demo=require('../examples/appointment.json');
    if(demo.lead!==out.lead||!isDeepStrictEqual(out,require('../examples/appointment-proof.json')))
      throw Error('Appointment challenge differs from the published results.');
    console.log('Appointment challenge matches a complete rerun.');
  }else process.stdout.write(JSON.stringify(out)+'\n');
}
module.exports={audit};
