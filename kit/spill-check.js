// Reconcile a completed two-stage ledger against the shifted manifest and
// plan. No imports from either the scheduler or the motion model.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftSpillCheck=make();
})(globalThis,function(){
  'use strict';
  class Violation extends Error{}
  function expect(ok,message){if(!ok)throw new Violation(message);}
  const time=v=>Number.isSafeInteger(v)&&v>=0;

  // With space for L whole pairs, arrival i causes excess demand until
  // i-L is admitted. Union these intervals, counting tied events together.
  function pressure(pairs,rows,cutoff,limit){
    let admitted=0,peak=0,peakAt=0,firstOver=null,overMs=0,until=0;
    const room=Math.floor(limit/2);
    for(let i=0;i<pairs.length;i++){
      const at=pairs[i].at;
      if(at>cutoff)break;
      while(admitted<rows.length&&rows[admitted].start<=at)admitted++;
      const waiting=2*(i+1-admitted);
      if(waiting>peak){peak=waiting;peakAt=at;}
      if(i-room<admitted)continue;
      if(firstOver===null)firstOver=at;
      const end=Math.min(cutoff,rows[i-room].start);
      overMs+=end-Math.max(at,until);
      until=end;
    }
    return {peak,peakAt,firstOver,overMs};
  }

  function audit({pairs},cfg,{rows,summary}){
    const {cutoff,goal,queueLimit,trigger,latest,breakMs,load,reset,times,
      fresh,worn,wearAfter,slots,service,jamAt,jamMs}=cfg;
    expect(Array.isArray(pairs)&&Array.isArray(rows)&&rows.length===pairs.length&&summary&&time(summary.stop),
      'Expected a full pair ledger and stop time.');
    const stop=summary.stop,resume=stop+breakMs,end=jamAt+jamMs;
    let free=0,afterBreak=false,exited=0,prevExit=0;
    let maxOccupied=0,blockedMs=0,onTime=0,late=0,unfinished=0;
    let firstBlock=null,blocks=0,stationOnTime=0;
    for(let i=0;i<pairs.length;i++){
      const p=pairs[i],r=rows[i];
      expect(r&&r.id===p.id&&(!i||p.at>=pairs[i-1].at),'Missing or reordered pair.');
      expect(time(r.start)&&time(r.motion)&&time(r.stationary)&&time(r.reserve)&&
        time(r.done)&&time(r.free)&&time(r.serviceStart)&&time(r.exit),'Missing or invalid phase time.');
      const move=times[p.order],transfer=i<wearAfter?fresh:worn;
      const ready=Math.max(p.at,free),idle=Math.max(trigger,free);
      // Audit what the controller knew on admission. A later block can
      // make a previously feasible break late. It cannot undo that start.
      const fits=ready<=latest-load-move-transfer-reset;
      if(r.start<stop){
        expect(!afterBreak&&r.start===ready&&r.free<=stop&&p.at<=idle&&fits,
          'Incorrect admission or overlap before the break.');
      }else{
        if(!afterBreak){
          if(free>=latest||p.at>idle)expect(stop===idle,'Missed the first idle break.');
          else expect(!fits&&stop===latest,'Unexpected forced break.');
          afterBreak=true;
        }
        expect(r.start===Math.max(ready,resume),'Incorrect admission after the break.');
      }
      expect(r.motion-r.start===load&&r.stationary-r.motion===move&&r.reserve>=r.stationary&&
        r.done-r.reserve===transfer&&r.free-r.done===reset,'Incorrect transfer duration.');
      free=r.free;

      // Sweep reservations against actual exits. At a tie the prior
      // reservation is already released. A delayed transfer must start
      // exactly when a full receiver first has room for it.
      while(exited<i&&rows[exited].exit<=r.reserve)exited++;
      const occupied=i+1-exited;
      expect(occupied<=slots,'Receiver capacity exceeded.');
      if(r.reserve>r.stationary){
        expect(occupied===slots&&exited>0&&rows[exited-1].exit===r.reserve,
          'Blocked transfer without a matching release.');
        if(r.stationary<cutoff){
          if(!blocks)firstBlock=r.stationary;
          blocks++;
        }
        blockedMs+=Math.min(cutoff,r.reserve)-Math.min(cutoff,r.stationary);
      }
      if(r.reserve<=cutoff)maxOccupied=Math.max(maxOccupied,occupied);

      const available=Math.max(prevExit,r.done);
      expect(r.serviceStart===(available>=jamAt&&available<end?end:available),
        'Receiver did not take the next available pair.');
      // Only elapsed time outside the outage counts as processing.
      // Finishing exactly at its start is allowed, at its end is not.
      const paused=Math.max(0,Math.min(end,r.exit)-Math.max(jamAt,r.serviceStart));
      expect((r.exit<=jamAt||r.exit>end)&&r.exit-r.serviceStart-paused===service,
        'Incorrect receiver work or completion inside an outage.');
      prevExit=r.exit;
      if(r.done<=cutoff)stationOnTime+=Number(r.done<=p.front)+Number(r.done<=p.rear);
      if(r.exit>cutoff)unfinished+=2;
      else{
        const timely=Number(r.exit<=p.front)+Number(r.exit<=p.rear);
        onTime+=timely;
        late+=2-timely;
      }
    }
    if(!afterBreak)expect(stop===Math.max(trigger,free),'Incorrect break after the last admission.');
    const {peak,peakAt,firstOver,overMs}=pressure(pairs,rows,cutoff,queueLimit);
    const breakOK=stop>=trigger&&stop<=latest;
    const pass=breakOK&&peak<=queueLimit&&unfinished===0&&onTime*100>=2*pairs.length*goal;
    const counts={pairs:pairs.length,breakOK,peak,peakAt,firstOver,overMs,stationOnTime,onTime,late,
      unfinished,blockedMs,firstBlock,blocks,maxOccupied,drainedAt:prevExit,pass};
    for(const key of Object.keys(counts))expect(counts[key]===summary[key],'Incorrect line summary for '+key+'.');
  }
  function check(day,cfg,run){
    try{audit(day,cfg,run);return {ok:true,issues:[]};}
    catch(e){return {ok:false,issues:[e instanceof Violation?e.message:'Unreadable line ledger.']};}
  }
  return Object.freeze({check});
});
