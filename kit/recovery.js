// Paired courier decisions. The only edited inputs are the departure time
// and, optionally, a new same-lane trip. All services keep their promises.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./network.js'));
  else root.ShiftRecovery=make(root.ShiftNetwork);
})(globalThis,function(N){
  'use strict';
  const own=(a,k)=>Object.hasOwn(a,k);
  const assert=(ok,s)=>{if(!ok)throw RangeError(s);};
  const defaults=()=>({
    upstream:'West',connection:'Early',hold:15,extraAfter:20,extraSlots:400,
    holdPerMinute:18,extraCost:1800,missCost:12,budget:2500,maxLost:0,protectPriority:0
  });
  const demo=()=>{
    const network=N.demo();
    network.legs.find(l=>l.id==='West').delay=75;
    return network;
  };
  const ids=['keep','hold','extra','both'];
  const cents=v=>Math.round(v*100);
  function money(v,name,high){
    assert(Number.isFinite(v)&&v>=0&&v<=high&&cents(v)/100===v,
      name+' must be between 0 and '+high+' with at most two decimal places.');
  }
  function optionsFor(network,raw){
    const source=defaults();
    assert(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).every(k=>own(source,k)),
      'Check the recovery option names.');
    const o={...source,...raw};
    for(const [k,a,b] of [['hold',1,1440],['extraAfter',1,1440],['extraSlots',1,100000],
                          ['maxLost',0,100000],['protectPriority',-1,99]]){
      assert(Number.isInteger(o[k])&&o[k]>=a&&o[k]<=b,k+' must be a whole number from '+a+' to '+b+'.');
    }
    for(const k of ['holdPerMinute','extraCost','missCost','budget'])money(o[k],k,k==='budget'?1e9:1e6);
    const up=network.legs.find(t=>t.id===o.upstream),con=network.legs.find(t=>t.id===o.connection);
    assert(up&&con&&!up.cancelled&&!con.cancelled&&up.to===con.from&&up.depart<con.depart&&
      network.services.some(s=>s.route.some((h,i,r)=>h===up.from&&r[i+1]===up.to&&r[i+2]===con.to)),
      'Select two active, successive departures along one service with a later onward departure.');
    assert(con.depart+Math.max(o.hold,o.extraAfter)<=43200,'Proposed departures must be within 30 days of the network start.');
    assert(network.legs.length<512,'Leave one available departure for the extra trip.');
    return o;
  }
  function extraId(network){
    const taken=new Set(network.legs.map(t=>t.id));
    let id='Relief',n=1;
    while(taken.has(id))id='Relief'+(++n);
    return id;
  }
  function modified(cfg,o,id){
    const hold=id==='hold'||id==='both',extra=id==='extra'||id==='both';
    const t=cfg.legs.find(t=>t.id===o.connection);
    const legs=cfg.legs.map(l=>l===t&&hold?{...l,depart:l.depart+o.hold}:l);
    const relief=extra?extraId(cfg):null;
    // The second vehicle is booked against the ORIGINAL published clock.
    // It has its own independent departure and inherits no existing delay.
    if(extra)legs.push({...t,id:relief,depart:t.depart+o.extraAfter,capacity:o.extraSlots,delay:0});
    const cost=(hold?o.hold*cents(o.holdPerMinute):0)+(extra?cents(o.extraCost):0);
    const label={keep:'Keep schedule',hold:'Hold '+o.hold+' min',extra:'Extra trip +'+o.extraAfter+' min',both:'Hold '+o.hold+' min + extra trip'}[id];
    return {id,label,relief,cost:cost/100,network:N.normalize({...cfg,legs})};
  }
  function same(a,b){
    assert(a&&b&&a.id===b.id&&a.start===b.start&&a.kind===b.kind&&a.service===b.service&&
      a.due===b.due&&a.weightGrams===b.weightGrams&&a.volumeCm3===b.volumeCm3,
      'A parcel, service, measurement or promise changed between alternatives.');
  }
  function counts(t){
    const {offered,onTime,late,noConnection:stranded,unfinished,refused,closed}=t;
    const missed=offered-onTime,undelivered=missed-late;
    assert(undelivered===stranded+unfinished+refused+closed,'Incomplete destination ledger.');
    return {offered,onTime,late,missed,undelivered,stranded,unfinished,refused,closed};
  }
  function evaluate(candidate,reference,o){
    const {network,cost}=candidate,result=reference&&candidate.id==='keep'?reference:N.run(network);
    if(!reference)reference=result;
    const services=result.services.map((s,i)=>({
      id:s.id,priority:network.services[i].priority,...counts(s),
      before:reference.services[i].onTime,gained:0,lost:0
    }));
    const classes=new Map(services.map(s=>[s.id,s]));
    const gainedIds=[],lostIds=[];
    assert(reference.parcels.length===result.parcels.length,'Parcel manifest length changed.');
    let delayed=0,accelerated=0,completedLosses=0,completedGains=0;
    let worstDelayMs=0,worstId=null;
    const complete=p=>p.status==='onTime'||p.status==='late';
    for(let i=0;i<result.parcels.length;i++){
      const a=reference.parcels[i],b=result.parcels[i];
      same(a,b);
      if(a.status!=='onTime'&&b.status==='onTime'){gainedIds.push(a.id);classes.get(a.service).gained++;}
      if(a.status==='onTime'&&b.status!=='onTime'){lostIds.push(a.id);classes.get(a.service).lost++;}
      if(complete(a)&&complete(b)){
        const change=b.end-a.end;
        if(change<0)accelerated++;
        if(change>0)delayed++;
        if(change>worstDelayMs){worstDelayMs=change;worstId=a.id;}
      }else if(complete(a))completedLosses++;
      else if(complete(b))completedGains++;
    }
    const gained=gainedIds.length,lost=lostIds.length,net=gained-lost;
    const before=reference.totals.onTime;
    assert(before+net===result.totals.onTime&&services.every(s=>s.before+s.gained-s.lost===s.onTime),
      'Order changes do not reconcile with the service ledgers.');
    const protectedLost=services.reduce((n,s)=>n+(s.priority<=o.protectPriority?s.lost:0),0);
    const flags=[];
    if(cost>o.budget)flags.push('Over budget');
    if(lost>o.maxLost)flags.push('Too many newly missed promises');
    if(protectedLost)flags.push('Protected service loses an on-time parcel');
    const value=(net*cents(o.missCost)-cents(cost))/100;
    return {...candidate,...counts(result.totals),before,net,gained,lost,gainedIds,lostIds,services,
      protectedLost,eligible:!flags.length,flags,value,delayed,accelerated,completedLosses,completedGains,
      worstDelayMs,worstId,result};
  }
  // A zero gain in net value never justifies an intervention. A positive
  // estimate is still conditional on prices and operational availability.
  function choose(candidates){
    const acceptable=candidates.filter(p=>p.eligible&&(p.id==='keep'||p.hold===0||p.value>0));
    acceptable.sort((a,b)=>b.value-a.value||a.lost-b.lost||a.undelivered-b.undelivered||
      b.onTime-a.onTime||a.cost-b.cost||ids.indexOf(a.id)-ids.indexOf(b.id));
    return acceptable[0];
  }
  function* steps(raw,input={}){
    const network=N.normalize(raw),options=optionsFor(network,input),plans=[];
    for(const id of ids){
      const plan=evaluate(modified(network,options,id),plans[0]?.result,options);
      plans.push(plan);
      yield {done:plans.length,total:ids.length,label:plan.label};
    }
    return {network,options,plans,best:choose(plans)};
  }
  function* timeSteps(report,limit,withExtra){
    const cfg=N.normalize(report.network),options=optionsFor(cfg,report.options);
    const start=cfg.legs.find(t=>t.id===options.connection).depart;
    assert(Number.isInteger(limit)&&limit>=1&&limit<=45&&limit+start<=43200,
      'Choose a hold limit of 1–45 whole minutes within the network horizon.');
    // The current-case report can be held by the UI for a long time.
    // Compute a fresh reference from its inputs and never change the
    // requested hold or retain the extra trip from the four-plan study.
    // The target search also tests each hold with a relief trip. Drop detailed
    // ledgers as we go so memory use does not grow with the trial count.
    const rows=[],combined=[],total=(limit+1)*(withExtra?2:1);
    let reference,done=0;
    for(const extra of (withExtra?[false,true]:[false]))for(let hold=0;hold<=limit;hold++){
      const o={...options,hold};
      const id=extra?(hold?'both':'extra'):(hold?'hold':'keep');
      const p=evaluate(modified(cfg,o,id),reference,o);
      if(!hold&&!extra)reference=p.result;
      const {net,onTime,before,gained,lost,cost,value,eligible,protectedLost,flags,undelivered}=p;
      (extra?combined:rows).push({hold,net,onTime,before,gained,lost,cost,value,eligible,protectedLost,flags,undelivered});
      yield {done:++done,total,label:extra&&hold?'Hold '+hold+' min + extra trip':p.label};
    }
    return withExtra?{rows,combined}:{rows,best:choose(rows)};
  }
  function holdSteps(report,limit=20){return timeSteps(report,limit,false);}
  function targetSteps(report,limit=20){return timeSteps(report,limit,true);}
  function targetTrials(...args){return finish(targetSteps(...args));}
  function holds(...args){return finish(holdSteps(...args));}
  function finish(job){
    let step;
    do{step=job.next();}while(!step.done);
    return step.value;
  }
  function run(...args){return finish(steps(...args));}
  function select(report,id){
    const plan=report.plans.find(p=>p.id===id);
    assert(plan&&ids.includes(id),'Select keep, hold, extra or both.');
    return plan;
  }
  function trace(report,id,parcelId,{traceFloor=false}={}){
    const plan=select(report,id);
    assert(Number.isInteger(parcelId)&&parcelId>=1&&parcelId<=plan.offered,
      'Select an original parcel number from the network.');
    const path=network=>N.run(network,{traceId:parcelId,traceFloor}).parcels[parcelId-1];
    const before=path(report.network),after=path(plan.network);
    same(before,after);
    return {before,after};
  }
  function* stressSteps(report,id,delays=[0,30,45,60,75,90,105]){
    select(report,id);
    assert(Array.isArray(delays)&&delays.length>=2&&delays.length<=12&&
      new Set(delays).size===delays.length&&
      Array.from(delays).every(t=>Number.isInteger(t)&&t>=0&&t<=43200),
      'Choose 2–12 distinct delays in whole minutes from 0 to 43,200.');
    const scenarios=Array.from(delays).sort((a,b)=>a-b);
    const network=N.normalize(report.network),options=optionsFor(network,report.options);
    const first=network.legs.find(t=>t.id===options.upstream);
    const rows=[],total=scenarios.length*(id==='keep'?1:2);
    let done=0;
    for(const delay of scenarios){
      // Absolute feeder delay. A different inbound sequence changes floor
      // congestion, so recompute its own reference for every paired row.
      first.delay=delay;
      const ref=N.run(network);
      yield {done:++done,total,label:delay+' min · Keep schedule'};
      const p=evaluate(modified(network,options,id),ref,options);
      const {before,onTime,net,gained,lost,cost,value,eligible,flags,protectedLost,undelivered,stranded}=p;
      rows.push({delay,before,onTime,net,gained,lost,cost,value,eligible,flags,protectedLost,undelivered,stranded});
      if(id!=='keep')yield {done:++done,total,label:delay+' min · '+p.label};
    }
    const worstNet=Math.min(...rows.map(r=>r.net)),worstValue=Math.min(...rows.map(r=>r.value));
    const maxLost=Math.max(...rows.map(r=>r.lost)),robust=rows.every(r=>r.eligible&&r.value>=0);
    return {id,rows,worstNet,worstValue,maxLost,robust};
  }
  function stress(...args){return finish(stressSteps(...args));}
  function csv(report,id){
    const after=select(report,id).result.parcels,before=select(report,'keep').result.parcels;
    const rows=['id,service,kind,promise_ms,before_status,before_hub,before_event_ms,after_status,after_hub,after_event_ms,change_on_time'];
    for(let i=0;i<before.length;i++){
      const a=before[i],b=after[i];
      same(a,b);
      rows.push([a.id,a.service,a.kind,a.due,a.status,a.hub,a.end,b.status,b.hub,b.end,
        Number(b.status==='onTime')-Number(a.status==='onTime')].join(','));
    }
    return rows.join('\n')+'\n';
  }
  return Object.freeze({defaults,demo,run,steps,trace,stressSteps,stress,holds,holdSteps,targetSteps,targetTrials,csv});
});
