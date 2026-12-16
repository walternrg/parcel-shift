// Check downstream failures using the same motion evidence, manifests
// and station controller for each comparison. No assumed exit at transfer.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cell.js'),require('./cell-input.js'),require('./unload.js'),require('./spill.js'));
  else root.ShiftReceiver=make(root.ShiftTransfer,root.ShiftCellInput,root.ShiftUnload,root.ShiftSpill);
})(globalThis,function(C,I,U,S){
  'use strict';
  const example=()=>({slots:2,expanded:13,service:14000,jamAt:12000000,jamMs:240000,
    restoreMs:20000,wearAfter:350,muB:.06});
  function normalize(input,p,u){
    const keys=Object.keys(example());
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
      !keys.every(k=>Object.hasOwn(input,k)))throw Error('Supply all eight receiver inputs.');
    const {slots,expanded,service,jamAt,jamMs,restoreMs,wearAfter,muB}=input;
    const valid=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
    if(!valid(slots,1,5000)||!valid(expanded,slots,5000))throw Error('Use 1–5,000 paired positions. Keep the second layout at least as large as the first.');
    if(!valid(service,1,600000)||!valid(jamAt,0,p.cutoff)||!valid(jamMs,0,86400000)||
       !valid(restoreMs,0,jamMs))throw Error('Check the receiver cycle, stop time and duration. The shorter outage must fit inside the original.');
    if(!valid(wearAfter,0,5000)||!Number.isFinite(muB)||muB>u.muB||muB<.01||
      Math.abs(muB*1000-Math.round(muB*1000))>1e-7)throw Error('Set 0–5,000 initial pairs and grip B between 0.010 and '+u.muB+' in steps of 0.001.');
    return {slots,expanded,service,jamAt,jamMs,restoreMs,wearAfter,muB};
  }
  // No-delay reservation gap >= g. For service <= g, work on all prior
  // pairs, including a single interruption of length J, completes by
  // reserve_i + maxTransfer + service + J. B*g at least that long means
  // the position has always cleared before the next request B pairs later.
  function bound(g,maxTransfer,service,slots,jamMs){
    if(service>g)return null;
    const allowance=slots*g-maxTransfer-service;
    return {gap:g,maxTransfer,slots:Math.ceil((maxTransfer+service+jamMs)/g),
      outage:allowance<0?null:allowance};
  }
  function setup(physics,cell,fixture=U.example(),input=example()){
    const p=cell.plan,u=U.normalize(fixture),r=normalize(input,p,u);
    const base={version:1,plan:p,physics:physics.settings,unloader:u,receiver:r};
    if(physics.status!=='passed'||!cell.stress)return {...base,status:'physics-blocked'};
    const fresh=U.compactCycle(physics,u),worn=U.compactCycle(physics,{...u,muB:r.muB});
    if(fresh.status!=='qualified'||worn.status!=='qualified')
      return {...base,status:'geometry-blocked',issues:fresh.issues||worn.issues};
    const {timing,stress}=cell;
    const gap=p.load+p.reset+fresh.total+Math.min(...Object.values(timing.nominal),...Object.values(timing.slow));
    const envelope=bound(gap,worn.total,r.service,r.slots,r.jamMs);
    return {...base,status:'ready',trigger:stress.trigger,speed:timing.speed,
      times:{nominal:timing.nominal,slow:timing.slow},fresh,worn,envelope};
  }
  function settings(r,key,which='current',jamAt=r.receiver.jamAt){
    if(r.status!=='ready'||!['slow','nominal'].includes(key))throw Error('No qualified line timings.');
    const {cutoff,goal,queueLimit,latest,breakMs,load,reset}=r.plan;
    const {slots,expanded,service,jamMs,restoreMs,wearAfter}=r.receiver;
    const c={cutoff,goal,queueLimit,trigger:r.trigger,latest,breakMs,load,reset,times:r.times[key],
      fresh:r.fresh.total,worn:r.worn.total,wearAfter,slots,service,jamAt,jamMs};
    switch(which){
      case 'current':return c;
      case 'clear':return {...c,wearAfter:5000,jamMs:0};
      case 'grip':return {...c,jamMs:0};
      case 'stop':return {...c,wearAfter:5000};
      case 'expanded':return {...c,slots:expanded};
      case 'shared':{
        const remaining=queueLimit-2*(expanded-slots);
        if(remaining<0)throw Error('Insufficient intake space for this exchange.');
        return {...c,slots:expanded,queueLimit:remaining};
      }
      case 'restore':return {...c,jamMs:restoreMs};
      default:throw Error('Unknown receiver layout.');
    }
  }
  function alternatives(r){
    const keys=['clear','grip','stop','current','expanded','restore'];
    if(r.plan.queueLimit>=2*(r.receiver.expanded-r.receiver.slots))keys.push('shared');
    return keys;
  }
  // One matched day. Retain the two complete event ledgers for replay.
  function replay(r,raw,offset,key,which='expanded',jamAt=r.receiver.jamAt){
    if(![-r.plan.drift,0,r.plan.drift].includes(offset))throw Error('Use one of the three arrival offsets.');
    const day=C.shift(I.validate([raw])[0],offset);
    const a=settings(r,key,'current',jamAt),b=settings(r,key,which,jamAt);
    const before=S.simulate(day,a),after=S.simulate(day,b);
    return {day,offset,key,which,a,b,before,after,...S.compare(day,before,after,a.cutoff)};
  }
  // Scan every integer size. A change in blocking may shift the break,
  // so extra space need not improve every deadline. The shared-space
  // comparison changes a feasibility limit, never the offered workload.
  function size(r,raw,offset,key){
    const {day,a,before}=replay(r,raw,offset,key,'current');
    const through=Math.min(5000,a.slots+64,Math.max(r.receiver.expanded,r.envelope?.slots||0,a.slots+1));
    const options=[];
    for(let slots=a.slots;slots<=through;slots++){
      const run=slots===a.slots?before:S.simulate(day,{...a,slots});
      const x=run.summary,addedCartons=2*(slots-a.slots),remaining=a.queueLimit-addedCartons;
      const sharedPass=remaining<0?null:x.pass&&x.peak<=remaining;
      options.push({slots,addedCartons,remaining,sharedPass,...x,...S.compare(day,before,run,a.cutoff)});
    }
    return {id:raw.id,key,offset,through,minimum:options.find(x=>x.pass)?.slots??null,
      sharedMinimum:options.find(x=>x.sharedPass)?.slots??null,options};
  }
  function aggregate(){
    return {runs:0,failed:0,failedDays:0,overflow:0,lateBreaks:0,missedGoal:0,incomplete:0,
      peak:0,overMs:0,maxOccupied:0,blockedMs:0,onTime:0,late:0,unfinished:0,gained:0,lost:0,first:null,worst:null};
  }
  // Each outage time is an alternative shift, never multiple events on
  // the same clock. A failed day is counted once per configuration.
  function batch(r,days,starts=[r.receiver.jamAt],keys=alternatives(r)){
    if(r.status!=='ready'||!Array.isArray(starts)||!starts.length||new Set(starts).size!==starts.length||
      !Array.isArray(keys)||!keys.includes('current')||new Set(keys).size!==keys.length||
      keys.some(k=>!alternatives(r).includes(k)))throw Error('Check comparison inputs.');
    const configs=Object.fromEntries(keys.map(k=>[k,aggregate()]));
    for(const raw of I.validate(days)){
      const failures=new Set();
      for(const offset of [-r.plan.drift,0,r.plan.drift]){
        const day=C.shift(raw,offset);
        for(const key of ['slow','nominal'])for(const jamAt of starts){
          const a=settings(r,key,'current',jamAt),base=S.simulate(day,a);
          for(const k of keys){
            const c=settings(r,key,k,jamAt),run=k==='current'?base:S.simulate(day,c);
            const x=run.summary,z=configs[k];
            z.runs++;
            if(!x.pass){
              failures.add(k);z.failed++;
              if(!z.first)z.first={id:raw.id,offset,key,jamAt,...x};
            }
            if(!z.worst||x.peak>z.peak||x.peak===z.peak&&x.late+x.unfinished>z.worst.late+z.worst.unfinished)
              z.worst={id:raw.id,offset,key,jamAt,...x};
            if(x.peak>c.queueLimit)z.overflow++;
            if(!x.breakOK)z.lateBreaks++;
            if(x.onTime*100<2*x.pairs*c.goal)z.missedGoal++;
            if(x.unfinished)z.incomplete++;
            z.peak=Math.max(z.peak,x.peak);z.maxOccupied=Math.max(z.maxOccupied,x.maxOccupied);
            z.overMs+=x.overMs;z.blockedMs+=x.blockedMs;
            z.onTime+=x.onTime;z.late+=x.late;z.unfinished+=x.unfinished;
            if(k!=='current'){
              const change=S.compare(day,base,run,c.cutoff);
              z.gained+=change.gained;z.lost+=change.lost;
            }
          }
        }
      }
      for(const k of failures)configs[k].failedDays++;
    }
    return {days:days.length,starts,configs};
  }
  function study(physics,plan=C.example(),fixture=U.example(),input=example(),screen=I.sample(),test=I.sample(9,24)){
    const cell=C.study(physics,plan,screen,test),r=setup(physics,cell,fixture,input);
    if(r.status!=='ready')return {model:r};
    return {model:r,screen:batch(r,screen),test:batch(r,test)};
  }
  return Object.freeze({example,normalize,setup,settings,alternatives,replay,size,batch,study});
});
