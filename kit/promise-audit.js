// Independent reconciliation of matching FIFO ledgers. The transfer clock
// is for diagnosis. A carton keeps its promise only at receiver exit.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftPromiseAudit=make();
})(globalThis,function(){
  'use strict';
  const ref=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(id);
  const time=(n,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
  const sides=['front','rear'],dayMs=86400000;
  function requireRow(p,r,previous){
    if(!r||r.id!==p.id||!time(r.start)||!time(r.motion)||!time(r.stationary)||!time(r.reserve)||
      !time(r.done)||!time(r.free)||!time(r.serviceStart)||!time(r.exit)||
      r.start<p.at||r.start<(previous?.free??0)||r.motion<=r.start||r.stationary<=r.motion||
      r.reserve<r.stationary||r.done<=r.reserve||r.free<r.done||r.serviceStart<r.done||
      r.serviceStart<(previous?.exit??0)||r.exit<=r.serviceStart)
      throw Error('Expected a matching pair and ordered event times in both ledgers.');
  }
  function verify(day,before,after,cutoff){
    const pairs=day?.pairs;
    if(!Array.isArray(pairs)||pairs.length<1||pairs.length>5000)
      throw Error('Expected one complete shift of pairs.');
    const used=new Set();
    let ready=0;
    for(const p of pairs){
      // A release shifted later may already have missed a promise.
      if(!ref(p?.id)||used.has(p.id)||!time(p.at,90000000)||p.at<ready||
        !time(p.front,dayMs)||!time(p.rear,dayMs))throw Error('Check the anonymous IDs, releases and deadlines.');
      used.add(p.id);ready=p.at;
    }
    for(const run of [before,after]){
      const rows=run?.rows,s=run?.summary;
      if(!Array.isArray(rows)||rows.length!==pairs.length||s?.pairs!==pairs.length||!time(s.stop))
        throw Error('Expected a complete receiver ledger and summary for the same shift.');
      let late=0,unfinished=0,stationOnTime=0;
      for(let i=0;i<pairs.length;i++){
        const p=pairs[i],r=rows[i];
        requireRow(p,r,rows[i-1]);
        if(cutoff===undefined)continue;
        if(r.exit>cutoff)unfinished+=2;
        else late+=Number(r.exit>p.front)+Number(r.exit>p.rear);
        if(r.done<=cutoff)stationOnTime+=Number(r.done<=p.front)+Number(r.done<=p.rear);
      }
      if(cutoff!==undefined&&(s.late!==late||s.unfinished!==unfinished||s.stationOnTime!==stationOnTime||
        s.onTime!==2*pairs.length-late-unfinished||s.drainedAt!==rows.at(-1).exit))
        throw Error('The deadline counts disagree with a receiver summary.');
    }
  }
  function inspect(day,before,after,cutoff){
    if(!time(cutoff,dayMs)||!cutoff)throw Error('Supply the shift cutoff in whole milliseconds.');
    verify(day,before,after,cutoff);
    const changes=[];
    let gained=0,lost=0,kept=0,missed=0;
    for(const [i,p] of day.pairs.entries()){
      const a=before.rows[i].exit,b=after.rows[i].exit;
      for(const side of sides){
        const due=p[side],limit=Math.min(cutoff,due),old=a<=limit,next=b<=limit;
        if(old===next){if(old)kept++;else missed++;continue;}
        if(old)lost++;else gained++;
        changes.push({pair:p.id,side,due,limit,before:a,after:b,kind:old?'lost':'gained',
          lateBy:Math.max(0,b-limit),delta:b-a});
      }
    }
    if(kept+lost!==before.summary.onTime||kept+gained!==after.summary.onTime||
      gained+lost+kept+missed!==day.pairs.length*2)throw Error('Unreconciled carton promises.');
    return {gained,lost,kept,missed,changes};
  }
  function requireChange(c){
    if(!ref(c?.pair)||!sides.includes(c.side)||!time(c.due,dayMs)||!time(c.limit,c.due)||
      !time(c.before)||!time(c.after)||(c.before<=c.limit)===(c.after<=c.limit)||
      c.kind!==(c.after>c.limit?'lost':'gained')||c.delta!==c.after-c.before||
      c.lateBy!==Math.max(0,c.after-c.limit))throw Error('Expected a verified carton deadline change.');
  }
  function csv(changes){
    if(!Array.isArray(changes))throw Error('Expected a list of changes.');
    const lines=['pair,side,kind,due_ms,limit_ms,before_ms,after_ms,late_by_ms,delta_ms'];
    // The only text columns are a restricted anonymous ID and two enums.
    // Never interpolate unverified strings or additional attached fields.
    for(const c of changes){
      requireChange(c);
      lines.push([c.pair,c.side,c.kind,c.due,c.limit,c.before,c.after,c.lateBy,c.delta].join(','));
    }
    return lines.join('\n')+'\n';
  }

  const event={start:'started loading',motion:'finished loading',stationary:'stopped on the rollers',
    reserve:'reserved a receiver position',done:'finished transferring',free:'freed the loading station',
    serviceStart:'started receiver processing',exit:'left the receiver'};
  const prior={exit:'serviceStart',free:'done',done:'reserve',stationary:'motion',motion:'start'};
  function explain(day,before,after,change){
    requireChange(change);
    verify(day,before,after);
    let i=day.pairs.findIndex(p=>p.id===change.pair);
    if(i<0||day.pairs[i][change.side]!==change.due||before.rows[i].exit!==change.before||
      after.rows[i].exit!==change.after)throw Error('The change does not belong to these ledgers.');

    // Follow only a delay that actually propagated. Another pair may
    // have diverged early in the day and cleared long before this wave.
    // At a join, follow the event that set the later run's start time.
    const loss=change.kind==='lost',late=loss?after:before,early=loss?before:after;
    let phase='exit';
    for(;;){
      const row=late.rows[i],other=early.rows[i],prev=late.rows[i-1];
      if(phase==='start'){
        if(prev&&row.start===prev.free&&prev.free>early.rows[i-1].free){i--;phase='free';continue;}
        break;
      }
      if(phase==='serviceStart'){
        if(row.serviceStart===row.done){phase='done';continue;}
        if(prev&&row.serviceStart===prev.exit&&prev.exit>early.rows[i-1].exit){i--;phase='exit';continue;}
        break;
      }
      if(phase==='reserve'){
        if(row.reserve===row.stationary){phase='stationary';continue;}
        // Without a layout, a blocked transfer identifies a wait but
        // cannot establish that both layouts needed the same release.
        break;
      }
      const upstream=prior[phase];
      if(row[upstream]<=other[upstream])break;
      phase=upstream;
    }
    const a=before.rows[i],b=after.rows[i],pair=a.id,old=a[phase],next=b[phase];
    const seconds=Math.abs(next-old)/1000;
    let summary=pair+' '+event[phase]+' '+seconds+' s '+(loss?'later':'earlier')+'.';
    if(phase==='start'&&early.rows[i].start<early.summary.stop&&late.rows[i].start>=late.summary.stop){
      summary+=loss?' Loading moved from before the break to after it.':' Loading moved from after the break to before it.';
    }
    return {at:Math.min(old,next),pair,phase,before:old,after:next,summary};
  }
  return Object.freeze({inspect,explain,csv});
});
