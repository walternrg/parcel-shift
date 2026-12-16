// Finite receiving positions. Time in integer ms. Capacity is reserved
// before either carton leaves the roller station and held to final exit.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./spill-check.js'));
  else root.ShiftSpill=make(root.ShiftSpillCheck);
})(globalThis,function(V){
  'use strict';
  const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  function validate(day,c){
    if(!int(day?.pairs?.length,1,5000)||!Array.isArray(day.pairs)||
       !int(c?.cutoff,1,86400000)||!int(c.goal,1,100)||!int(c.queueLimit,0,10000)||
       !int(c.breakMs,1,c.cutoff)||!int(c.latest,0,c.cutoff-c.breakMs)||!int(c.trigger,0,c.latest)||
       !int(c.load,1,600000)||!int(c.reset,0,600000)||!int(c.fresh,1,600000)||!int(c.worn,c.fresh,600000)||
       !int(c.wearAfter,0,5000)||!int(c.slots,1,5000)||!int(c.service,1,600000)||
       !int(c.jamAt,0,c.cutoff)||!int(c.jamMs,0,86400000)||
       !['AA','AB','BA','BB'].every(k=>int(c.times?.[k],1,60000)))throw Error('Check receiver, shift and transfer settings.');
    let last=0;
    const ids=new Set();
    for(const x of day.pairs){
      // Late releases keep their original promises, even if already overdue.
      if(typeof x?.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x.id)||ids.has(x.id)||
        !int(x.at,last,90000000)||!int(x.front,0,86400000)||!int(x.rear,0,86400000)||
        typeof x.order!=='string'||!/^[AB]{2}$/.test(x.order))throw Error('Check the order, ID and times of each pair.');
      last=x.at;ids.add(x.id);
    }
  }

  // Merge admissions and releases atomically. Preserve demand above the
  // physical limit for diagnosis. A violation disqualifies that layout.
  function pressure(pairs,rows,limit,cutoff){
    let a=0,b=0,prior=0,peak=0,overMs=0,firstOver=null,peakAt=0,waiting=0;
    while(a<pairs.length||b<rows.length){
      const t=Math.min(pairs[a]?.at??Infinity,rows[b]?.start??Infinity);
      if(t>cutoff)break;
      if(waiting>limit)overMs+=t-prior;
      while(a<pairs.length&&pairs[a].at===t)a++;
      while(b<rows.length&&rows[b].start===t)b++;
      waiting=2*(a-b);prior=t;
      if(waiting>limit&&firstOver===null)firstOver=t;
      if(waiting>peak){peak=waiting;peakAt=t;}
    }
    if(waiting>limit)overMs+=cutoff-prior;
    return {peak,peakAt,firstOver,overMs};
  }
  function schedule({pairs},c){
    const {cutoff,queueLimit,latest,trigger,breakMs,reset,load,times,service,slots,jamAt,jamMs}=c;
    const resume=jamAt+jamMs,rows=[];
    let free=0,stop=null,depart=0,head=0,maxOccupied=0,blockedMs=0,firstBlock=null,blocks=0;
    let onTime=0,late=0,unfinished=0,stationOnTime=0;
    for(let i=0;i<pairs.length;i++){
      const x=pairs[i],travel=times[x.order],transfer=i<c.wearAfter?c.fresh:c.worn;
      let start=Math.max(x.at,free);
      // Admit using the known cycle only. No knowledge of future failures
      // or of incoming work beyond a presently empty queue. Record any
      // overrun caused by a blocked pair rather than moving the break back.
      if(stop===null){
        const now=Math.max(trigger,free);
        if(free>=latest)stop=free;
        else if(x.at>now)stop=now;
        else if(start+load+travel+transfer+reset>latest)stop=latest;
        if(stop!==null)start=Math.max(start,stop+breakMs);
      }
      const motion=start+load,stationary=motion+travel;
      const reserve=Math.max(stationary,i>=slots?rows[i-slots].exit:0);
      if(reserve>stationary&&stationary<cutoff){
        if(firstBlock===null)firstBlock=stationary;
        blockedMs+=Math.min(cutoff,reserve)-stationary;blocks++;
      }
      if(reserve<=cutoff){
        while(head<i&&rows[head].exit<=reserve)head++;
        maxOccupied=Math.max(maxOccupied,i+1-head);
      }
      const done=reserve+transfer;
      free=done+reset;
      let serviceStart=Math.max(done,depart);
      if(serviceStart>=jamAt&&serviceStart<resume)serviceStart=resume;
      // A completion at jamAt has already finished. Work in flight is
      // retained, so an interrupted pair consumes exactly service ms online.
      depart=serviceStart+service;
      if(serviceStart<jamAt&&depart>jamAt)depart+=jamMs;
      rows.push({id:x.id,start,motion,stationary,reserve,done,free,serviceStart,exit:depart});
      if(done<=cutoff)stationOnTime+=Number(done<=x.front)+Number(done<=x.rear);
      if(depart>cutoff)unfinished+=2;
      else{
        const hit=Number(depart<=x.front)+Number(depart<=x.rear);
        onTime+=hit;late+=2-hit;
      }
    }
    if(stop===null)stop=Math.max(trigger,free);
    const breakOK=stop>=trigger&&stop<=latest;
    const q=pressure(pairs,rows,queueLimit,cutoff);
    const pass=breakOK&&!unfinished&&q.peak<=queueLimit&&onTime*100>=2*pairs.length*c.goal;
    return {rows,summary:{pairs:pairs.length,stop,breakOK,...q,blockedMs,firstBlock,blocks,maxOccupied,
      stationOnTime,onTime,late,unfinished,drainedAt:depart,pass}};
  }
  function simulate(day,cfg){
    validate(day,cfg);
    const r=schedule(day,cfg),audit=V.check(day,cfg,r);
    if(!audit.ok)throw Error('Receiver ledger disagrees with independent event checks. Results withheld.');
    return r;
  }
  function compare(day,a,b,cutoff){
    let gained=0,lost=0;
    for(const [i,x] of day.pairs.entries()){
      if(a.rows[i].id!==x.id||b.rows[i].id!==x.id)throw Error('Unmatched pair in comparison.');
      for(const due of [x.front,x.rear]){
        const end=Math.min(cutoff,due),before=a.rows[i].exit<=end,after=b.rows[i].exit<=end;
        if(before&&!after)lost++;
        if(after&&!before)gained++;
      }
    }
    if(a.summary.onTime+gained-lost!==b.summary.onTime)throw Error('Parcel promises failed to reconcile.');
    return {gained,lost};
  }
  return Object.freeze({simulate,compare});
});
