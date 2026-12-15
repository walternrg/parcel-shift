// Audit a two-up ledger against a trusted manifest, service plan and motion
// times. This file has no dependency on the scheduler or physics solver.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftTransferCheck=make();
})(globalThis,function(){
  'use strict';
  const phases=['start','motion','stationary','done','free'];
  class Violation extends Error{}
  function expect(ok,message){if(!ok)throw new Violation(message);}
  const record=x=>x&&typeof x==='object'&&!Array.isArray(x);

  // FIFO lets us check pressure in linear time without generating events.
  // With room for L pairs, arrival i puts the queue over capacity until
  // pair i-L starts. Take the union of these intervals, including ties.
  function pressure(pairs,rows,{queueLimit,cutoff}){
    const room=Math.floor(queueLimit/2);
    let taken=0,peak=0,overMs=0,until=0;
    for(let i=0;i<pairs.length;i++){
      const t=pairs[i].at;
      if(t>cutoff)break;
      while(taken<rows.length&&rows[taken].start!==null&&rows[taken].start<=t)taken++;
      peak=Math.max(peak,2*(i+1-taken));
      if(i-room<taken)continue;
      const end=rows[i-room].start??cutoff;
      overMs+=end-Math.max(t,until);
      until=end;
    }
    return {peak,overMs};
  }

  function audit({pairs},plan,times,stop,run){
    const {cutoff,load,unload,reset,breakMs,queueLimit,goal}=plan;
    const {rows,summary}=run||{};
    expect(Array.isArray(rows)&&rows.length===pairs.length&&record(summary),
      'Expected one record per pair and a shift summary.');
    const count={pairs:pairs.length,onTime:0,late:0,unfinished:0,busy:0,down:breakMs};
    let available=0;
    for(let i=0;i<pairs.length;i++){
      const p=pairs[i],r=rows[i],travel=times[p.order];
      expect(record(r)&&r.id===p.id,'Pair missing or out of FIFO order.');
      const ready=Math.max(available,p.at);
      // The full cycle, including reset, must fit before the reserved
      // stop. After the stop, a cycle may run past the shift boundary.
      const lastBefore=stop-(load+travel+unload+reset);
      const first=breakMs&&ready>lastBefore?Math.max(ready,stop+breakMs):ready;
      if(first>=cutoff){
        expect(phases.every(k=>r[k]===null),'Unstarted pair has a phase clock.');
        count.unfinished+=2;
        available=cutoff;
        continue;
      }
      expect(r.start===first,'Start disagrees with FIFO availability or the service stop.');
      expect(phases.every(k=>Number.isSafeInteger(r[k]))&&
        r.motion-r.start===load&&r.stationary-r.motion===travel&&
        r.done-r.stationary===unload&&r.free-r.done===reset,'Incorrect phase duration.');
      available=r.free;
      count.busy+=Math.min(cutoff,r.free)-r.start;
      if(r.done>cutoff)count.unfinished+=2;
      else for(const due of [p.front,p.rear]){
        if(r.done<=due)count.onTime++;
        else count.late++;
      }
    }
    Object.assign(count,pressure(pairs,rows,plan));
    count.idle=cutoff-count.busy-count.down;
    count.pass=count.unfinished===0&&count.peak<=queueLimit&&count.onTime*100>=2*count.pairs*goal;
    for(const k of Object.keys(count))
      expect(summary[k]===count[k],'Incorrect transfer summary for '+k+'.');
  }

  function check(day,plan,times,stop,run){
    try{audit(day,plan,times,stop,run);return {ok:true,errors:[]};}
    catch(e){return {ok:false,errors:[e instanceof Violation?e.message:'Unreadable transfer ledger.']};}
  }
  return Object.freeze({check});
});
