// Paired line design search. Each day is an immutable manifest. Outage
// locations are stress inputs, never available to the admission controller.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cell.js'),require('./cell-input.js'),require('./receiver.js'),require('./spill.js'));
  else root.ShiftSolve=make(root.ShiftTransfer,root.ShiftCellInput,root.ShiftReceiver,root.ShiftSpill);
})(globalThis,function(C,I,R,S){
  'use strict';
  const minute=60000,int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
  const example=()=>({budget:12000,reserve:4,floorPairs:8,movePairs:4,slotCost:850,moveCost:400,intakeCost:300,
    receiverCost:6500,loaderCost:2800,gripCost:1200,loaderMs:120000,loaderTarget:20000,padMs:20000,retime:true});
  const screen=()=>[...I.sample(),...I.sample(862,1)],holdout=()=>I.sample(12129,48);
  const protectedPolicy=()=>({...example(),protectDeadlines:true,referenceCost:0});
  const protectedHoldout=()=>I.sample(15177,48);
  function normalize(p){
    const keys=Object.keys(p?.protectDeadlines===true?protectedPolicy():example());
    if(!p||typeof p!=='object'||Array.isArray(p)||keys.length!==Object.keys(p).length||!keys.every(k=>Object.hasOwn(p,k)))
      throw Error('Use the complete search settings.');
    if(!int(p.budget,0,1e8)||!int(p.reserve,0,1000)||!int(p.floorPairs,0,24)||!int(p.movePairs,0,24))
      throw Error('Check budget, intake reserve and available floor positions.');
    for(const k of keys.filter(k=>k.endsWith('Cost')))
      if(!int(p[k],-1,1e8))throw Error('Enter whole US dollars for each quote or −1 to exclude it.');
    if(!int(p.padMs,0,86400000)||!int(p.loaderMs,0,86400000)||!int(p.loaderTarget,0,p.loaderMs)||typeof p.retime!=='boolean')
      throw Error('Check the break choice and loader recovery time. Recovery cannot take longer than the stop.');
    return Object.fromEntries(keys.map(k=>[k,p[k]]));
  }
  function samples(r,first,second){
    if(r?.status!=='ready')throw Error('Qualify the roller and transfer before running the search.');
    const a=I.validate(first),b=I.validate(second);
    const ids=new Set(),patterns=new Set();
    for(const d of [...a,...b]){
      if(d.pairs.at(-1).at>r.plan.cutoff)throw Error('Include all arrivals in the original shift.');
      const pattern=d.pairs.map(x=>[x.at,x.order,x.front,x.rear].join('/')).join(',');
      if(ids.has(d.id)||patterns.has(pattern))throw Error('Use distinct days and schedules, including after renaming.');
      ids.add(d.id);patterns.add(pattern);
    }
    return [a,b];
  }
  function surge(pairs,cutoff){
    // First densest half-open 10-minute interval beginning at a release.
    let best=0,start=0,j=0;
    for(let i=0;i<pairs.length&&pairs[i].at<cutoff;i++){
      const t=pairs[i].at,until=Math.min(cutoff,t+10*minute);
      while(j<pairs.length&&pairs[j].at<until)j++;
      if(j-i>best){best=j-i;start=t;}
    }
    return start;
  }
  function scenarios(r,p,days,challenge=false){
    const result=[],{cutoff,drift}=r.plan,{jamAt,jamMs}=r.receiver;
    for(const raw of days)for(const offset of [-drift,0,drift]){
      const day=C.shift(raw,offset),peak=surge(day.pairs,cutoff),alternatives=[],seen=new Set();
      const add=(name,receiver,loader)=>{
        const times=(list,ms)=>ms?[...new Set(list.filter(t=>t>=0&&t<cutoff))].sort((a,b)=>a-b):[];
        const recv=times(receiver,jamMs),feed=times(loader,p.loaderMs),signature=JSON.stringify([recv,feed]);
        if(!seen.has(signature)){seen.add(signature);alternatives.push({name,recv,feed});}
      };
      // Pin the second start to the original fault calendar. A faster
      // recovery never changes the occurrence time of a subsequent fault.
      const next=peak+jamMs+minute;
      add('clear',[],[]);
      add('scheduled',[jamAt],[]);
      add('feed',[],[peak]);
      add('repeat',[peak,next],[]);
      add('together',[peak,next],[peak]);
      add('staggered',[peak,next],[peak+Math.floor(jamMs/2),next+jamMs+minute]);
      if(challenge){
        const t=Math.max(0,peak-72000);
        add('offset',[t,t+jamMs+17000],[t+31000,t+jamMs+83000]);
        add('tail',[Math.min(cutoff-1,peak+11*minute),Math.max(0,r.trigger-31000)],[peak+5*minute]);
      }
      // Sweep nearby outage times at slow speed. Screening uses a 5 s
      // grid. Confirmation tests different, off-grid phase shifts.
      if(jamMs||p.loaderMs){
        const offsets=challenge?[-137000,37000,113000]:
          Array.from({length:97},(_,i)=>(i-48)*5000).filter(Boolean);
        for(const delta of offsets)
          add('sweep',[peak+delta,next+delta],[peak+delta+Math.floor(jamMs/2),next+delta+jamMs+minute]);
      }
      for(const key of ['slow','nominal'])for(const a of alternatives){
        if(a.name==='sweep'&&key!=='slow')continue;
        // Same exogenous outage starts for each design. Let each quoted
        // restart time slip independently, capped by the original outage.
        const rx=a.recv.length?Math.min(p.padMs,jamMs-r.receiver.restoreMs):0;
        const ld=a.feed.length?Math.min(p.padMs,p.loaderMs-p.loaderTarget):0;
        const slips=[[0,0]];
        if(a.name!=='sweep'&&rx)slips.push([rx,0]);
        if(a.name!=='sweep'&&ld)slips.push([0,ld]);
        if((rx&&ld)||(a.name==='sweep'&&(rx||ld)))slips.push([rx,ld]);
        if(challenge&&a.name!=='sweep'&&Math.max(rx,ld)>1)slips.push([Math.floor(rx/2),Math.floor(ld/2)]);
        for(const [receiverPad,loaderPad] of slips)
          result.push({day,info:{id:day.id,offset,key,...a,receiverPad,loaderPad}});
      }
    }
    return result;
  }
  function baseline(r){
    return {trigger:r.trigger,slots:r.receiver.slots,protect:false,fast:false,maintain:false,
      bought:0,moved:0,intake:0,space:0,limit:r.plan.queueLimit,cost:0};
  }
  // The shadow grants permission once the unchanged controller begins
  // its break. In a replay the signal is represented by a timestamp.
  // No start is held in anticipation of this signal. The original
  // compulsory stop and the full break duration remain in force.
  function controlPlan(d,p){
    return d?.gate?{...d,gate:false,cost:d.cost-p.referenceCost}:null;
  }
  function config(r,p,d,info,referenceStop){
    const c=R.settings(r,info.key),rx=d.fast?r.receiver.restoreMs+(info.receiverPad||0):r.receiver.jamMs;
    const load=d.protect?p.loaderTarget+(info.loaderPad||0):p.loaderMs;
    const stops=(times,ms)=>ms?times.map(at=>({at,ms})):[];
    if(d.gate&&(!p.protectDeadlines||p.referenceCost<0||!p.retime||d.trigger!==r.trigger||
       !int(referenceStop,r.trigger,Number.MAX_SAFE_INTEGER)))throw Error('Missing valid reference break signal.');
    return {...c,trigger:d.gate?Math.min(c.latest,referenceStop):d.trigger,slots:d.slots,queueLimit:d.limit,wearAfter:d.maintain?5000:c.wearAfter,
      stops:stops(info.recv,rx),stationStops:stops(info.feed,load)};
  }
  function reasons(x,c,p,lost=0){
    const out=[];
    if(x.peak>c.queueLimit)out.push('space');
    else if(x.peak+p.reserve>c.queueLimit)out.push('reserve');
    if(x.onTime*100<2*x.pairs*c.goal)out.push('service');
    if(x.unfinished)out.push('cutoff');
    if(!x.breakOK)out.push('break');
    if(p.protectDeadlines&&lost>0)out.push('promise');
    return out;
  }
  function totals(){
    return {runs:0,failed:0,failedDays:0,space:0,reserve:0,service:0,cutoff:0,break:0,
      peak:0,blockedMs:0,overMs:0,late:0,onTime:0,unfinished:0,worstBps:10000,worst:null};
  }
  function severity(x,c,p){
    // Order examples for inspection only. Every breach is a hard veto.
    return [x.unfinished,Number(!x.breakOK),Math.max(0,Math.ceil(2*x.pairs*c.goal/100)-x.onTime),
      Math.max(0,x.peak+p.reserve-c.queueLimit),x.overMs,x.peak,x.late];
  }
  function compareKey(a,b){
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];
    return 0;
  }
  function count(z,x,c,p,info,days,lost=0){
    const issues=reasons(x,c,p,lost),rank=severity(x,c,p);
    if(p.protectDeadlines&&z.promise===undefined)z.promise=0;
    z.runs++;
    if(issues.length){z.failed++;days.add(info.id);z.failedDays=days.size;}
    for(const k of issues)z[k]++;
    for(const k of ['blockedMs','overMs','late','onTime','unfinished'])z[k]+=x[k];
    z.peak=Math.max(z.peak,x.peak);
    z.worstBps=Math.min(z.worstBps,Math.floor(x.onTime*10000/(2*x.pairs)));
    if(!z.worst||(!p.protectDeadlines||(issues.length>0)===(z.worst.issues.length>0)?
      compareKey(rank,severity(z.worst.summary,c,p))>0:issues.length>0))z.worst={info,issues,summary:x};
    return rank;
  }
  // A single bit for each on-time carton is enough to veto losses
  // during screening. Recount both full ledgers for the final decision.
  function promises(day,run,cutoff){
    const result=new Uint8Array(day.pairs.length);
    for(let i=0;i<result.length;i++){
      const t=run.rows[i].exit,x=day.pairs[i];
      if(t<=cutoff)result[i]=Number(t<=x.front)+2*Number(t<=x.rear);
    }
    return result;
  }
  function firstLoss(day,hits,run,cutoff){
    for(let i=0;i<hits.length;i++){
      const t=run.rows[i].exit,x=day.pairs[i];
      if((hits[i]&1)&&t>Math.min(cutoff,x.front))return {pair:x.id,side:'front',due:x.front,exit:t};
      if((hits[i]&2)&&t>Math.min(cutoff,x.rear))return {pair:x.id,side:'rear',due:x.rear,exit:t};
    }
    return null;
  }
  const outcome=()=>({gained:0,lost:0,regressions:0,maxLost:0,harmedCases:0,witness:null});
  function plus(t,m,info){
    t.gained+=m.gained;t.lost+=m.lost;
    if(m.lost>m.gained)t.regressions++;
    if(m.lost)t.harmedCases++;
    if(m.lost>t.maxLost){t.maxLost=m.lost;t.witness={info,...m};}
  }
  function measure(r,p,cases,choice,sort=false){
    const base=baseline(r),before=totals(),after=choice?totals():null,ids=new Set(),other=new Set();
    const normal=controlPlan(choice,p),control=normal?outcome():null,delta=outcome();
    for(const item of cases){
      const {day,info}=item,a=config(r,p,base,info),x=S.simulate(day,a);
      const rank=count(before,x.summary,a,p,info,ids);
      if(sort){
        item.rank=rank;
        if(p.protectDeadlines){
          item.hits=promises(day,x,a.cutoff);
          item.referenceStop=x.summary.stop;
        }
      }
      if(choice){
        const b=config(r,p,choice,info,x.summary.stop),y=S.simulate(day,b);
        const m=S.compare(day,x,y,a.cutoff);
        count(after,y.summary,b,p,info,other,m.lost);
        plus(delta,m,info);
        if(normal){
          const c=config(r,p,normal,info),ungated=c.trigger===b.trigger?y:S.simulate(day,c);
          plus(control,S.compare(day,x,ungated,a.cutoff),info);
        }
      }
    }
    const {gained,lost,regressions,maxLost}=delta;
    if(after&&before.onTime+gained-lost!==after.onTime)throw Error('Unreconciled final exits.');
    if(p.protectDeadlines)return {before,after,...delta,control};
    return {before,after,gained,lost,maxLost,regressions};
  }
  // Each layout states exactly where every position came from. A new
  // floor position holds one pair at intake OR at the receiver. Converting
  // a pair at intake removes two carton places. Cost is incremental USD.
  function families(r,p){
    const b=baseline(r),out=[],t=new Set([b.trigger]);
    if(p.retime)for(const s of [r.plan.earliest,r.plan.latest,r.trigger-r.plan.step,r.trigger+r.plan.step])
      if(s>=r.plan.earliest&&s<=r.plan.latest)t.add(s);
    const choices=enabled=>enabled?[false,true]:[false];
    const max=Math.min(p.floorPairs+p.movePairs,r.receiver.expanded-b.slots);
    for(const trigger of t)for(const fast of choices(p.receiverCost>=0&&r.receiver.restoreMs<r.receiver.jamMs))
      for(const protect of choices(p.loaderCost>=0&&p.loaderTarget<p.loaderMs))
        for(const maintain of choices(p.gripCost>=0&&r.worn.total>r.fresh.total&&r.receiver.wearAfter<5000))
          for(let add=0;add<=max;add++){
            const fixed=(fast?p.receiverCost:0)+(protect?p.loaderCost:0)+(maintain?p.gripCost:0);
            const options=[];
            for(let moved=0;moved<=Math.min(add,p.movePairs,Math.floor(b.limit/2));moved++){
              const bought=add-moved;
              if((bought&&p.slotCost<0)||(moved&&p.moveCost<0))continue;
              for(let intake=0;intake<=p.floorPairs-bought;intake++){
                const limit=b.limit+2*(intake-moved);
                if((intake&&p.intakeCost<0)||limit>10000)continue;
                const cost=fixed+bought*p.slotCost+moved*p.moveCost+intake*p.intakeCost;
                options.push({trigger,slots:b.slots+add,fast,protect,maintain,bought,moved,intake,space:bought+intake,limit,cost});
              }
            }
            if(options.length)out.push(options.sort(order));
          }
    if(p.protectDeadlines&&p.retime&&p.referenceCost>=0){
      // This is a separate controller option. Evaluate it at the original
      // trigger only. Duplicating the other triggers would imply foreknowledge.
      for(const family of out.filter(xs=>xs[0].trigger===r.trigger))
        out.push(family.map(d=>({...d,gate:true,cost:d.cost+p.referenceCost})));
    }
    return out.sort((a,b)=>order(a[0],b[0]));
  }
  const order=(a,b)=>a.cost-b.cost||a.space-b.space||a.moved-b.moved||a.slots-b.slots||
    a.trigger-b.trigger||Number(a.fast)-Number(b.fast)||Number(a.protect)-Number(b.protect)||Number(a.maintain)-Number(b.maintain)||Number(!!a.gate)-Number(!!b.gate);
  const better=(a,b)=>a.plan.cost-b.plan.cost||a.late-b.late||a.peak-b.peak||a.blockedMs-b.blockedMs||order(a.plan,b.plan);
  function category(d){
    if(d.fast||d.protect)return d.bought+d.moved>0?'combined':'recovery';
    return d.bought+d.moved?'buffer':d.maintain?'grip':'operations';
  }
  // A capacity label never changes admissions in this model. Run each
  // distinct timing once per case. Costs are nonnegative. A plan dearer
  // than a full passing plan in its class cannot win, even with zero misses.
  function* search(r,p,cases){
    const all=families(r,p),leaders={},ledger={plans:0,families:all.length,overBudget:0,excluded:0,pruned:0,passed:0,simulations:0};
    const sorted=cases.slice().sort((a,b)=>compareKey(b.rank,a.rank));
    const rejections={};
    for(const [i,options] of all.entries()){
      if(i%4===0)yield {phase:'search',index:i,count:all.length,simulations:ledger.simulations};
      const base=options[0],kind=category(base),best=leaders[kind];
      ledger.plans+=options.length;
      ledger.overBudget+=options.filter(o=>o.cost>p.budget).length;
      if(best&&base.cost>best.plan.cost){ledger.pruned+=options.length;continue;}
      // Do not discard costlier designs on evidence about a cheaper
      // layout's intake alone. Use the largest limit still in contention.
      const allowed=options.filter(d=>!best||d.cost<=best.plan.cost);
      ledger.pruned+=options.length-allowed.length;
      const maxLimit=Math.max(...allowed.map(d=>d.limit));
      let peak=0,late=0,blockedMs=0,failure=null;
      for(const {day,info,hits,referenceStop} of sorted){
        const c=config(r,p,base,info,referenceStop),run=S.simulate(day,c),x=run.summary;
        ledger.simulations++;peak=Math.max(peak,x.peak);late+=x.late;blockedMs+=x.blockedMs;
        const loss=p.protectDeadlines?firstLoss(day,hits,run,c.cutoff):null;
        const miss=reasons(x,{...c,queueLimit:maxLimit},p,loss?1:0);
        if(miss.length){
          failure={info,issues:miss,...(loss?{loss}:{}),summary:c.queueLimit===maxLimit?x:S.simulate(day,{...c,queueLimit:maxLimit}).summary,limit:maxLimit};
          break;
        }
      }
      if(failure){
        ledger.excluded+=allowed.length;
        const issue=failure.issues[0];
        if(!rejections[issue])rejections[issue]={plan:allowed.find(d=>d.limit===maxLimit),...failure};
        continue;
      }
      const passing=allowed.filter(d=>d.limit>=peak+p.reserve);
      ledger.excluded+=allowed.length-passing.length;ledger.passed+=passing.length;
      const winner={plan:passing[0],late,peak,blockedMs,kind};
      if(!best||better(winner,best)<0)leaders[kind]=winner;
    }
    if(ledger.plans!==ledger.excluded+ledger.pruned+ledger.passed)throw Error('Design count failed to reconcile.');
    return {ledger,shortlist:Object.values(leaders).sort(better),rejections};
  }
  function replay(model,policy,raw,info,choice){
    if(!raw||raw.id!==info.id)throw Error('Supply the matching incident day.');
    const day=C.shift(I.validate([raw])[0],info.offset);
    const a=config(model,policy,baseline(model),info),before=S.simulate(day,a);
    const b=choice?config(model,policy,choice,info,before.summary.stop):a,after=choice?S.simulate(day,b):before;
    const delta=S.compare(day,before,after,a.cutoff);
    return {day,info,a,b,before,after,...delta};
  }
  function diagnose(r,p,raw,info){
    const {day,a,before}=replay(r,p,raw,info,null),s=before.summary;
    const flags=['receiver','loader','grip'].filter(k=>k==='receiver'?a.stops.length:
      k==='loader'?a.stationStops.length:a.fresh<a.worn&&a.wearAfter<day.pairs.length);
    // Exhaust the subsets. A single outage can mask another one, so do
    // not sum effects or attribute a bottleneck from utilization alone.
    const tests=[];
    for(let mask=0;mask<2**flags.length;mask++){
      const removed=flags.filter((_,i)=>mask&(1<<i)),cfg={...a};
      if(removed.includes('receiver'))cfg.stops=[];
      if(removed.includes('loader'))cfg.stationStops=[];
      if(removed.includes('grip'))cfg.wearAfter=5000;
      const x=mask?S.simulate(day,cfg):before,delta=S.compare(day,before,x,a.cutoff);
      const issues=reasons(x.summary,cfg,p,delta.lost);
      tests.push({removed,issues,peak:x.summary.peak,late:x.summary.late,unfinished:x.summary.unfinished,
        blockedMs:x.summary.blockedMs,breakOK:x.summary.breakOK,...delta});
    }
    const minimal=tests.filter(x=>!x.issues.length&&!tests.some(y=>!y.issues.length&&y.removed.length<x.removed.length&&
      y.removed.every(k=>x.removed.includes(k)))).map(x=>x.removed);
    const i=before.rows.findIndex(row=>row.stationary===s.firstBlock);
    const block=i<0?null:{pair:before.rows[i].id,waitingFor:before.rows[i-a.slots].id,
      from:s.firstBlock,until:before.rows[i].reserve};
    return {info,tests,minimal,block};
  }
  // Expose a failure just outside the quoted tolerance on one screening
  // incident. Whole-second probes only, never binary-search an assumption
  // that missing a deadline or a break is monotone in outage length.
  function restartProbe(r,p,d,raw,info){
    const rx=d.fast&&info.recv.length?r.receiver.jamMs-r.receiver.restoreMs:0;
    const ld=d.protect&&info.feed.length?p.loaderMs-p.loaderTarget:0;
    if(Math.max(rx,ld)<=p.padMs)return null;
    const shots=[];
    for(const mode of ['both','receiver','loader']){
      const x=mode!=='loader'&&rx>p.padMs,y=mode!=='receiver'&&ld>p.padMs;
      if(mode==='both'?!(x&&y):!(x||y))continue;
      const room=Math.max(x?rx-p.padMs:0,y?ld-p.padMs:0);
      const until=Math.min(room,60000);
      let failure=null,checked=0,extra=0;
      while(extra<until){
        extra=Math.min(until,extra+1000);
        const res={...info,receiverPad:Math.min(rx,p.padMs+(x?extra:0)),
          loaderPad:Math.min(ld,p.padMs+(y?extra:0))};
        const q=replay(r,p,raw,res,d),s=q.after.summary;
        const issues=reasons(s,q.b,p,q.lost);
        checked++;
        if(!issues.length)continue;
        const pairs=Math.ceil(Math.max(0,s.peak+p.reserve-d.limit)/2);
        failure={info:res,issues,peak:s.peak,late:s.late,lost:q.lost,
          receiverMs:d.fast?r.receiver.restoreMs+res.receiverPad:r.receiver.jamMs,
          loaderMs:d.protect?p.loaderTarget+res.loaderPad:p.loaderMs,
          intakePairs:pairs,additionalFloor:Math.max(0,pairs+d.space-p.floorPairs)};
        break;
      }
      shots.push({mode,checked,extra,failure});
    }
    return {id:raw.id,stepMs:1000,shots};
  }
  // Recheck all screening calendars at the smallest failing extra delay
  // on the incident. Preserve the chosen equipment, policy and prices.
  // Additional intake space has no timing effect in this line model.
  function resize(r,p,d,days,probe){
    const misses=probe.shots.filter(x=>x.failure);
    if(!misses.length)return null;
    const padMs=p.padMs+Math.min(...misses.map(x=>x.extra)),alt={...p,padMs};
    const trials=scenarios(r,alt,days),base=baseline(r);
    let peak=-1,worst=null,otherFailures=0,lost=0,failed=0;
    for(const {day,info} of trials){
      const a=config(r,alt,base,info),before=S.simulate(day,a);
      const b=config(r,alt,d,info,before.summary.stop),after=S.simulate(day,b);
      const delta=S.compare(day,before,after,a.cutoff);
      const issues=reasons(after.summary,b,alt,delta.lost);
      if(issues.length)failed++;
      if(issues.some(k=>k!=='space'&&k!=='reserve'))otherFailures++;
      if(after.summary.peak>peak){peak=after.summary.peak;worst={info,issues};}
      lost+=delta.lost;
    }
    const pairs=Math.ceil(Math.max(0,peak+p.reserve-d.limit)/2);
    const limit=d.limit+pairs*2,additionalFloor=Math.max(0,d.space+pairs-p.floorPairs);
    const cost=pairs&&p.intakeCost<0?null:d.cost+pairs*p.intakeCost;
    const aboveBudget=cost===null?null:Math.max(0,cost-p.budget);
    return {padMs,runs:trials.length,failed,peak,worst,lost,otherFailures,pairs,limit,cost,additionalFloor,aboveBudget,
      fits:!otherFailures&&limit<=10000&&cost!==null&&!aboveBudget&&!additionalFloor};
  }
  function* study(model,input=example(),first=screen(),second=input?.protectDeadlines?protectedHoldout():holdout()){
    const policy=normalize(input),[a,b]=samples(model,first,second);
    const trials=scenarios(model,policy,a);
    yield {phase:'inspect',count:trials.length};
    const initial=measure(model,policy,trials,null,true),issue=initial.before.worst;
    const diagnosis=diagnose(model,policy,a.find(d=>d.id===issue.info.id),issue.info);
    const design=yield* search(model,policy,trials);
    let quoteOnly=null;
    if(policy.padMs&&initial.before.failed){
      yield {phase:'sensitivity'};
      const nominal=trials.filter(t=>!t.info.receiverPad&&!t.info.loaderPad);
      const q=yield* search(model,policy,nominal);
      const proposed=q.shortlist[0]?.plan;
      if(proposed)quoteOnly={plan:proposed,nominalRuns:nominal.length,exposed:measure(model,policy,trials,proposed).after};
    }
    const best=design.shortlist[0]?.plan;
    // Preserve a satisfactory starting plan at zero incremental cost.
    const choice=initial.before.failed===0?baseline(model):best&&best.cost<=policy.budget?best:null;
    const selection=choice?measure(model,policy,trials,choice):initial;
    if(selection.after?.failed)throw Error('Search disagrees with the selected plan replay.');
    const extra={};
    if(policy.protectDeadlines&&choice&&(choice.fast||choice.protect)){
      const issue=selection.after.worst.info;
      const active=i=>(choice.fast&&i.recv.length&&model.receiver.jamMs-model.receiver.restoreMs>policy.padMs)||
        (choice.protect&&i.feed.length&&policy.loaderMs-policy.loaderTarget>policy.padMs);
      const info=active(issue)?issue:trials.filter(t=>active(t.info)).sort((x,y)=>compareKey(y.rank,x.rank))[0]?.info;
      if(info){
        extra.probe=restartProbe(model,policy,choice,a.find(d=>d.id===info.id),info);
        if(extra.probe.shots.some(x=>x.failure)){
          yield {phase:'resize'};
          extra.probe.resize=resize(model,policy,choice,a,extra.probe);
        }
      }
    }
    yield {phase:'challenge',count:b.length};
    // Only now build validation scenarios. A failure cannot rerank or
    // modify the choice. An absent choice still gets a baseline check.
    const test=measure(model,policy,scenarios(model,policy,b,true),choice);
    const status=!choice?(best?'over-budget':'no-fit'):test.after.failed?'rejected':
      !initial.before.failed?'unchanged':'passed';
    return {version:policy.protectDeadlines?2:1,status,model,policy,trainingDays:a.length,testDays:b.length,diagnosis,
      ...design,choice,quoteOnly,screen:selection,test,...extra};
  }
  function run(...args){
    const it=study(...args);
    for(;;){const part=it.next();if(part.done)return part.value;}
  }
  function check(model,input,choice,days){
    const p=normalize(input);
    return measure(model,p,scenarios(model,p,I.validate(days),true),choice);
  }
  return Object.freeze({example,protectedPolicy,protectedHoldout,controlPlan,restartProbe,resize,normalize,screen,holdout,study,run,baseline,families,scenarios,config,reasons,diagnose,replay,check});
});
