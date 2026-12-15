// One indexed, two-carton station. The line starts and finishes empty.
// Schedule a full load / move / unload / reset slot for each fixed pair.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./physics.js'),require('./cell-input.js'),require('./cell-check.js'));
  else root.ShiftTransfer=make(root.ShiftPhysics,root.ShiftCellInput,root.ShiftTransferCheck);
})(globalThis,function(P,I,V){
  'use strict';
  const orders=['AA','AB','BA','BB'],min=60000;
  const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
  const example=()=>({cutoff:480*min,load:6000,unload:6000,reset:1000,breakMs:35*min,
    baseline:175*min,earliest:145*min,latest:310*min,step:15*min,queueLimit:170,goal:95,drift:15*min});
  function normalize(x){
    const keys=Object.keys(example());
    if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k)))
      throw Error('Supply the complete station plan.');
    const {cutoff,load,unload,reset,breakMs,baseline,earliest,latest,step,queueLimit,goal,drift}=x;
    if(!int(cutoff,min,1440*min)||!int(breakMs,1,cutoff)||!int(baseline,0,cutoff-breakMs)||
        !int(earliest,0,baseline)||!int(latest,baseline,cutoff-breakMs)||!int(step,1,cutoff))
      throw Error('Include the current start in the search window and finish the whole stop by cutoff.');
    if(Math.floor((latest-earliest)/step)>47)throw Error('Use at most 48 start times plus the current stop.');
    if(!int(load,1,600000)||!int(unload,1,600000)||!int(reset,0,600000))
      throw Error('Allow positive loading and unloading times, and 0–600 seconds to reset. Maximum 600 seconds per operation.');
    if(!int(drift,1,Math.min(cutoff,60*min)))throw Error('Test an arrival shift of up to 60 minutes within the shift.');
    if(!int(queueLimit,0,10000)||!int(goal,1,100))throw Error('Use 0–10,000 waiting places and a whole percentage from 1 to 100.');
    return {cutoff,load,unload,reset,breakMs,baseline,earliest,latest,step,queueLimit,goal,drift};
  }

  // Use a completed in-process study or the bundled reproducible example.
  // CLI callers rerun physics on settings. There is no report import.
  function cycles(r){
    if(r?.status!=='passed')throw Error('No qualifying speed. Check the mixed-load test first.');
    const s=P.normalize(r.settings),grid=P.cases(s),extra=P.interior(s),q=r.challenge,last=r.results.at(-1);
    const demand=ok=>{if(!ok)throw Error('Missing or inconsistent mixed-load evidence. Run the physics test again.');};
    demand(q?.settingsKey===JSON.stringify(s)&&!s.line.jam&&r.version===1&&r.selected>=.1&&r.selected<=s.line.speed&&last?.speed===r.selected&&last.first===null&&
      last.tested===grid.length*3&&r.conditions===grid.length&&r.chosen.length===grid.length&&
      r.checks.length===3&&r.steps.length===3&&q?.misses===0&&q.first===null&&q.tested===extra.length&&q.timings?.length===extra.length);
    const steps=[2,1,4];
    for(const [i,step] of steps.entries()){
      const a=r.checks[i];
      demand(r.steps[i]===step&&a.step===step&&a.ok&&a.checks.length===17&&a.checks.every(c=>c.ok));
    }
    const same=(a,b)=>['order','delay','torque','front','rear'].every(k=>a[k]===b[k]);
    const nominal={},slow={},witness={},counts={AA:0,AB:0,BA:0,BB:0};
    function add(c,m,step){
      const k=c.order;
      demand(m.step===step&&m.speed===r.selected&&int(m.duration,1,60000)&&Number.isFinite(m.margin)&&m.margin*1000+1e-7>=s.reserve);
      if(step===2&&same(c,P.nominal(s,k)))nominal[k]=m.duration;
      if(!slow[k]||m.duration>slow[k]){
        slow[k]=m.duration;
        witness[k]={conditions:{...c},step,speed:m.speed,duration:m.duration,margin:m.margin};
      }
      counts[k]++;
    }
    for(const [i,c] of grid.entries()){
      const row=r.chosen[i];
      demand(same(row.conditions,c)&&row.steps.length===3);
      for(const [j,step] of steps.entries()){
        const m=row.steps[j];
        demand(m.end==='complete'&&m.reasons.length===0&&m.solverLimitSteps===0&&Number.isFinite(m.lead)&&
          Number.isFinite(m.follow)&&m.margin===Math.min(m.lead,m.follow));
        add(c,m,step);
      }
      const spread=k=>Math.max(...row.steps.map(m=>m[k]))-Math.min(...row.steps.map(m=>m[k]));
      demand(spread('duration')<=60&&spread('lead')<=.01&&spread('follow')<=.01);
    }
    demand(Math.max(...Object.values(slow))===last.longest);
    for(const [i,c] of extra.entries()){
      const m=q.timings[i];
      demand(same(m.conditions,c));add(c,m,2);
    }
    demand(orders.every(k=>nominal[k]&&slow[k]>=nominal[k]));
    return {speed:r.selected,counts,nominal,slow,witness};
  }

  // Sweep the two ordered streams together. Simultaneous admissions and
  // ready events are atomic. A pair in the fixture occupies no waiting bay.
  function pressure(pairs,rows,p,points){
    let a=0,b=0,t=0,waiting=0,peak=0,overMs=0;
    const n=pairs.length;
    while(a<n||b<n&&rows[b].start!==null){
      const at=Math.min(pairs[a]?.at??Infinity,rows[b]?.start??Infinity);
      if(at>p.cutoff)break;
      if(waiting>p.queueLimit)overMs+=at-t;
      while(a<n&&pairs[a].at===at)a++;
      while(b<n&&rows[b].start===at)b++;
      waiting=2*(a-b);t=at;peak=Math.max(peak,waiting);
      if(points)points.push([t,waiting]);
    }
    if(waiting>p.queueLimit)overMs+=p.cutoff-t;
    if(points)points.push([p.cutoff,waiting]);
    return {peak,overMs};
  }
  function schedule(day,p,times,stop){
    const {cutoff,load,unload,reset,breakMs,goal,queueLimit}=p,rows=[];
    let next=0,busy=0,onTime=0,late=0;
    for(const x of day.pairs){
      const duration=times[x.order],slot=load+duration+unload+reset;
      let start=Math.max(x.at,next);
      if(start<stop+breakMs&&start+slot>stop)start=stop+breakMs;
      if(start>=cutoff){
        rows.push({id:x.id,start:null,motion:null,stationary:null,done:null,free:null});
        next=cutoff;continue;
      }
      const motion=start+load,stationary=motion+duration,done=stationary+unload,free=done+reset;
      rows.push({id:x.id,start,motion,stationary,done,free});
      next=free;busy+=Math.min(cutoff,free)-start;
      if(done<=cutoff){
        const hit=Number(done<=x.front)+Number(done<=x.rear);
        onTime+=hit;late+=2-hit;
      }
    }
    const pairs=rows.length,unfinished=2*pairs-onTime-late,{peak,overMs}=pressure(day.pairs,rows,p);
    const pass=unfinished===0&&peak<=queueLimit&&onTime*100>=2*pairs*goal;
    return {rows,summary:{pairs,onTime,late,unfinished,peak,overMs,busy,idle:cutoff-busy-breakMs,down:breakMs,pass}};
  }
  function audited(day,p,times,stop){
    const run=schedule(day,p,times,stop),check=V.check(day,p,times,stop,run);
    if(!check.ok)throw Error('Station ledger failed an independent time or parcel count check.');
    return run;
  }
  function bounded(days,p){
    const ds=I.validate(days);
    if(ds.some(d=>d.pairs.at(-1).at>p.cutoff))throw Error('A pair arrives after cutoff. Include the entire intake window.');
    return ds;
  }
  function simulate(day,plan,times,stop){
    const p=normalize(plan),[d]=bounded([day],p);
    if(!int(stop,0,p.cutoff-p.breakMs)||!orders.every(k=>int(times?.[k],1,60000)))throw Error('Invalid stop or order timings.');
    return schedule(d,p,times,stop);
  }
  function trace(day,p,times,stop){
    const run=audited(day,p,times,stop),points=[[0,0]];
    pressure(day.pairs,run.rows,p,points);
    return {...run,points};
  }
  function totals(list){
    let passed=0,parcels=0,onTime=0,late=0,unfinished=0,peak=0,overMs=0;
    for(const x of list){
      if(x.pass)passed++;
      parcels+=2*x.pairs;onTime+=x.onTime;late+=x.late;unfinished+=x.unfinished;
      peak=Math.max(peak,x.peak);overMs+=x.overMs;
    }
    return {days:list.length,passed,parcels,onTime,late,unfinished,peak,overMs};
  }
  function compare(days,p,times,stop){
    const rows=days.map(day=>{
      const a=audited(day,p,times,p.baseline),b=audited(day,p,times,stop);
      let gained=0,lost=0;
      for(const [i,x] of day.pairs.entries())for(const due of [x.front,x.rear]){
        const hit=r=>r.done!==null&&r.done<=Math.min(p.cutoff,due);
        const before=hit(a.rows[i]),after=hit(b.rows[i]);
        if(after&&!before)gained++;
        if(before&&!after)lost++;
      }
      if(a.summary.onTime+gained-lost!==b.summary.onTime)throw Error('Unreconciled parcel promises.');
      return {id:day.id,before:a.summary,after:b.summary,gained,lost};
    });
    const sum=k=>rows.reduce((n,r)=>n+r[k],0);
    return {before:totals(rows.map(x=>x.before)),after:totals(rows.map(x=>x.after)),gained:sum('gained'),lost:sum('lost'),rows};
  }
  function search(days,p,times){
    const starts=new Set([p.baseline]);
    for(let t=p.earliest;t<=p.latest;t+=p.step)starts.add(t);
    const options=[...starts].sort((a,b)=>a-b).map(stop=>({
      stop,...totals(days.map(d=>schedule(d,p,times,stop).summary))
    }));
    // Keep an adequate baseline. Otherwise use only the screening cohort.
    const best=options.find(x=>x.stop===p.baseline&&x.passed===x.days)||
      options.slice().sort((a,b)=>b.passed-a.passed||a.unfinished-b.unfinished||b.onTime-a.onTime||
        a.peak-b.peak||a.overMs-b.overMs||Math.abs(a.stop-p.baseline)-Math.abs(b.stop-p.baseline)||a.stop-b.stop)[0];
    return {options,stop:best.stop,fit:best.passed===days.length};
  }

  // Extra unload time can only delay discharges and subsequent admissions.
  // Find the first whole millisecond that breaks any locked test shift.
  function tolerance(days,p,times,stop){
    const max=Math.min(60000,600000-p.unload);
    const first=extra=>{
      const changed={...p,unload:p.unload+extra};
      for(const d of days)if(!schedule(d,changed,times,stop).summary.pass)return d;
      return null;
    };
    let lo=0,hi=max;
    if(!first(max))return {tested:max,firstFailure:null};
    while(lo+1<hi){
      const mid=Math.floor((lo+hi)/2);
      if(first(mid))hi=mid;else lo=mid;
    }
    const d=first(hi);
    return {tested:lo,firstFailure:{id:d.id,extra:hi,summary:audited(d,{...p,unload:p.unload+hi},times,stop).summary}};
  }
  // At each available instant from the trigger onward, stop if the queue
  // is empty. Otherwise admit work unless it would run past the hard limit.
  // A tied arrival counts as waiting. No lookahead at later demand or due times.
  function idleStop(day,p,times,trigger){
    let free=0;
    for(const x of day.pairs){
      const now=Math.max(trigger,free);
      if(x.at>now)return Math.min(p.latest,now);
      free=Math.max(free,x.at)+p.load+times[x.order]+p.unload+p.reset;
      if(free>=p.latest)return p.latest;
    }
    return Math.min(p.latest,Math.max(free,trigger));
  }
  function shift(day,offset){
    return {id:day.id,pairs:day.pairs.map(x=>({...x,at:Math.max(0,x.at+offset)}))};
  }
  function robustness(a,b,p,timing,choice){
    const variants=ds=>[-p.drift,0,p.drift].map(offset=>({offset,days:ds.map(d=>shift(d,offset))}));
    const screening=variants(a);
    // Both timing sets matter. A shorter cycle can expose an earlier gap.
    const options=choice.options.map(({stop:trigger})=>{
      const list=[],fixed=[];
      for(const {days} of screening)for(const times of [timing.slow,timing.nominal])for(const d of days){
        list.push(schedule(d,p,times,idleStop(d,p,times,trigger)).summary);
        fixed.push(schedule(d,p,times,trigger).summary);
      }
      return {trigger,...totals(list),fixed:totals(fixed)};
    });
    const best=options.slice().sort((a,b)=>b.passed-a.passed||a.unfinished-b.unfinished||b.onTime-a.onTime||
      a.peak-b.peak||a.overMs-b.overMs||b.trigger-a.trigger)[0];
    const {trigger}=best;
    function evaluate(sets){
      const results=[];
      for(const {offset,days} of sets)for(const key of ['slow','nominal']){
        const times=timing[key],before=[],fixed=[],flexible=[],stops=[];
        for(const d of days){
          const t=idleStop(d,p,times,trigger);
          stops.push(t);
          before.push(audited(d,p,times,p.baseline).summary);
          fixed.push(audited(d,p,times,choice.stop).summary);
          flexible.push(audited(d,p,times,t).summary);
        }
        const issues=list=>days.filter((d,i)=>!list[i].pass).map(d=>d.id);
        results.push({offset,key,before:totals(before),fixed:totals(fixed),flexible:totals(flexible),
          first:Math.min(...stops),last:Math.max(...stops),forced:stops.filter(t=>t===p.latest).length,
          fixedMisses:issues(fixed),flexMisses:issues(flexible)});
      }
      return results;
    }
    const selection=evaluate(screening),test=evaluate(variants(b));
    const verdict=k=>selection.some(x=>x[k].passed<x[k].days)?'no-fit':test.some(x=>x[k].passed<x[k].days)?'sensitive':'passed';
    return {trigger,options,selection,test,fixedStatus:verdict('fixed'),flexStatus:verdict('flexible')};
  }
  function study(report,plan=example(),screen=I.sample(),holdout=I.sample(9,24)){
    const p=normalize(plan),a=bounded(screen,p),b=bounded(holdout,p);
    const ids=new Set(a.map(d=>d.id)),pattern=d=>d.pairs.map(x=>[x.at,x.front,x.rear,x.order].join('/')).join(',');
    const seen=new Set(a.map(pattern));
    if(b.some(d=>ids.has(d.id)||seen.has(pattern(d))))throw Error('Use different day IDs and different shifts for screening and the second test.');
    const input={version:1,plan:p,physics:report.settings,physicsStatus:report.status};
    if(report.status!=='passed')return {...input,status:'physics-blocked',stop:null};
    const timing=cycles(report),choice=search(a,p,timing.slow),{stop,options}=choice;
    const check=ds=>({slow:compare(ds,p,timing.slow,stop),nominal:compare(ds,p,timing.nominal,stop)});
    const selection=check(a),test=check(b);
    const status=!choice.fit?'no-fit':test.slow.after.passed!==b.length?'sensitive':'passed';
    const budget=status==='passed'?tolerance([...a,...b],p,timing.slow,stop):null;
    const stress=robustness(a,b,p,timing,choice);
    return {...input,status,timing,stop,options,selection,test,budget,stress};
  }
  return Object.freeze({example,normalize,cycles,simulate,trace,idleStop,shift,study});
});
