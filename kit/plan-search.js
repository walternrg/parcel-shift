// Search fixed operating policies. Stop on the first counterexample for
// rejected designs. Evaluate the selected rule on a separate set, unchanged.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./quote-trials.js'),require('./purchase.js'),
    require('./purchase-cost.js'),require('./cart.js'),require('./cart-check.js'),require('./shift-examples.js'),require('./shift-input.js'),require('./outside-queue.js'));
  else root.ShiftPlanSearch=make(root.ShiftQuoteTrials,root.ShiftPurchase,root.ShiftPurchaseCost,root.ShiftCart,root.ShiftCartCheck,root.ShiftExamples,root.ShiftInput,root.ShiftOutsideQueue);
})(globalThis,function(T,P,E,C,K,X,I,Q){
  'use strict';
  const number=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
  const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  const gear=id=>['equipment','both','dueEquipment','dueBoth'].includes(id);
  function example(){
    return {trial:T.example(),earliest:180,latest:240,step:10,react:true,drift:10,minBps:9500,budget:5000000};
  }
  function normalize(x){
    if(!exact(x,['trial','earliest','latest','step','react','drift','minBps','budget']))throw Error('Supply complete search settings.');
    const trial=T.normalize(x.trial),{plan,cart,cost}=trial.purchase;
    const {earliest,latest,step,react,drift,minBps,budget}=x;
    if(!cart.pause)throw Error('This search requires a scheduled cart break. Add one in Cart first.');
    if(!number(earliest,0,plan.minutes-cart.pause)||!number(latest,earliest,plan.minutes-cart.pause)||
      !number(step,1,1440)||Math.ceil((latest-earliest)/step)>12)
      throw Error('Use a valid break window with up to 13 grid times. Allow for the full break.');
    if(typeof react!=='boolean'||!number(drift,0,Math.min(plan.outage.start,plan.minutes-trial.stop-plan.outage.start)))
      throw Error('Keep early and late stops inside the shift.');
    if(!number(minBps,1,10000)||cost.requireAll&&minBps!==10000)
      throw Error('Enter a positive service target up to 100%. Honor any all-deadlines requirement.');
    if(!number(budget,0,Number.MAX_SAFE_INTEGER))throw Error('Use a nonnegative setup budget in cents.');
    return {trial,earliest,latest,step,react,drift,minBps,budget};
  }
  // Observing a start inside the window can advance the break request.
  // Duration, demand, future events and stop end are never used for this rule.
  function bell(candidate,s,signal){
    if(candidate.minute!==null)return candidate.minute;
    return signal!==null&&signal>=s.earliest&&signal<=s.latest?signal:s.latest;
  }
  function choices(s){
    const {purchase:p}=s.trial,ids=p.queue?P.allIds:P.ids,times=new Set();
    for(let k=s.earliest;k<=s.latest;k+=s.step)times.add(k);
    times.add(s.latest);
    if(p.cart.breakAt>=s.earliest&&p.cart.breakAt<=s.latest)times.add(p.cart.breakAt);
    const result=[];
    for(const minute of [...times].sort((a,b)=>a-b).concat(s.react?[null]:[])){
      for(const id of ids){
        const {upfront,recurring}=E.charges(id,p.cost,p.queue);
        result.push({id,minute,upfront,recurring,originalTime:minute===p.cart.breakAt});
      }
    }
    return result;
  }
  function scenarios(s){
    const {purchase:{plan,offer},slower,stop}=s.trial,at=plan.outage.start;
    const out=[],seen=new Set();
    for(const start of [at-s.drift,at+s.drift,at])for(const duration of [stop,plan.outage.duration,0]){
      for(const target of [slower,offer.target]){
        const x={start:duration?start:at,duration,target},key=JSON.stringify(x);
        if(!seen.has(key)){out.push(x);seen.add(key);}
      }
    }
    return out;
  }
  const sameDemand=(a,b)=>a.at===b.at&&a.due===b.due&&a.mass===b.mass&&a.review===b.review&&
    a.length===b.length&&a.width===b.width&&a.height===b.height;
  function sample(days,plan,seen,manifests){
    if(!Array.isArray(days)||days.length<1||days.length>24)throw Error('Use 1–24 shifts per sample.');
    let count=0;
    const seeds=[],input=[];
    for(const x of days){
      if(exact(x,['seed'])&&number(x.seed,1,1e9)){
        if(seen.has(x.seed))throw Error('Each synthetic shift needs a distinct seed.');
        seen.add(x.seed);seeds.push(x.seed);count+=plan.volume;input.push({seed:x.seed});
      }else if(exact(x,['rows'])&&Array.isArray(x.rows)){
        count+=x.rows.length;
        if(count<=250000){
          const rows=I.validate(x.rows,plan.minutes);
          if(manifests.some(prev=>prev.length===rows.length&&prev.every((r,i)=>sameDemand(r,rows[i]))))
            throw Error('Two shifts have identical demand. Use separate observations even if the codes differ.');
          manifests.push(rows);input.push({rows});
        }
      }else throw Error('Supply synthetic seeds or complete shift manifests.');
      if(count>250000)throw Error('Limit each sample to 250,000 arrivals.');
    }
    if(seeds.length&&seeds.length!==days.length)throw Error('Keep local and synthetic shifts separate.');
    return {input,seeds:seeds.length?seeds:null,offered:count,shifts:input.length};
  }
  function simulate(s,d,c,rows,start,scope,observe){
    const p=s.trial.purchase;
    const {cart,plan}=P.scenario({...p,offer:{...p.offer,target:c.target}},d.id);
    plan.outage={...plan.outage,start:c.start,duration:c.duration};
    return checked(plan,rows,{...cart,breakAt:start},scope,observe);
  }
  function checked(plan,rows,cart,scope,observe){
    const start=cart.breakAt;
    const r=C.run(plan,rows,cart,scope);
    if(!K.check(r).ok||r.summary.offered!==rows.length||!r.rest||r.rest.end-r.rest.start!==cart.pause*60000||
       r.rest.start<start*60000||rows.some((row,j)=>r.items[j].ref!==row.ref||!sameDemand(row,r.floor.rows[j])||r.floor.rows[j].ref!==row.ref))
      throw Error('Search stopped because a checked ledger failed to reconcile.');
    if(observe)observe(r);
    const {offered,onTime,late,unfinished,special}=r.summary;
    const {peakOutside:peak,peakAt}=r.floor.summary;
    return {offered,onTime,late,unfinished,special,peak,peakAt,request:start,actualMs:r.rest.start,endMs:r.rest.end};
  }
  const lower=(x,y)=>x.onTime*y.offered<y.onTime*x.offered;
  function violations(s,m){
    const {cost,plan}=s.trial.purchase;
    const reasons=[];
    if(m.peak>cost.space)reasons.push('space');
    if(m.onTime*10000<m.offered*s.minBps)reasons.push('service');
    if(m.endMs>plan.minutes*60000)reasons.push('break');
    return reasons;
  }
  function record(s,d,m,i,j){
    const item={...m,shift:i+1,scenario:j};
    const a=d.byCase[j]??={onTime:0,late:0,unfinished:0,special:0,peak:0};
    for(const k of ['onTime','late','unfinished','special'])a[k]+=m[k];
    a.peak=Math.max(a.peak,m.peak);
    if(!d.low||lower(m,d.low))d.low=item;
    if(!d.high||m.peak>d.high.peak)d.high=item;
    if(!d.last||m.actualMs>d.last.actualMs)d.last=item;
    const reasons=violations(s,m);
    if(reasons.length){
      d.failure??={...item,reasons};
      if(d.failedShifts.at(-1)!==i+1)d.failedShifts.push(i+1);
    }
    d.tested++;
  }
  function finish(s,d,n){
    if(d.failure){
      // Partial counts cannot be priced or presented as a full evaluation.
      if(!d.complete)for(const k of ['low','high','last','byCase'])delete d[k];
      return;
    }
    const {cost}=s.trial.purchase,N=BigInt(n);
    for(const a of d.byCase){
      const fixed=N*BigInt(d.recurring);
      const variable=BigInt(cost.lateCost)*BigInt(a.late)+BigInt(cost.unfinishedCost)*BigInt(a.unfinished);
      a.total=Number(BigInt(d.upfront)+((fixed+variable)*BigInt(cost.shifts)+N/2n)/N);
      if(!Number.isSafeInteger(a.total))throw Error('Cost exceeds the exact cent range.');
    }
    d.worstCost=Math.max(...d.byCase.map(a=>a.total));
  }
  function ranking(a,b){
    return a.worstCost-b.worstCost||a.upfront-b.upfront||b.low.onTime*a.low.offered-a.low.onTime*b.low.offered||
      a.high.peak-b.high.peak||Number(a.minute===null)-Number(b.minute===null)||Number(gear(a.id))-Number(gear(b.id))||
      Number(b.originalTime)-Number(a.originalTime)||a.index-b.index;
  }
  function* search(s,list,conditions,batch,verify){
    const {seeds,offered,shifts}=batch,plan=s.trial.purchase.plan;
    const designs=list.map((d,index)=>({...d,index,byCase:[],tested:0,failedShifts:[],failure:d.upfront>s.budget?{reasons:['budget']}:null}));
    const scope={};
    let checks=0;
    for(let i=0;i<shifts;i++){
      const day=batch.input[i],rows=day.rows??X.generate(plan.id,{...plan,seed:day.seed});
      const cache=new Map();
      for(let j=0;j<conditions.length;j++){
        const c=conditions[j];
        for(const d of designs){
          if(d.failure&&!verify)continue;
          const minute=bell(d,s,c.duration?c.start:null);
          const key=[d.id,minute,c.start,c.duration,gear(d.id)?c.target:0].join('/');
          if(!cache.has(key)){
            cache.set(key,simulate(s,d,c,rows,minute,scope));checks++;
            yield {phase:verify?'check':'search',shift:i+1,shifts,checks,remaining:designs.filter(x=>!x.failure).length};
          }
          record(s,d,cache.get(key),i,j);
        }
      }
      if(!verify&&designs.every(d=>d.failure))break;
    }
    for(const d of designs){d.complete=d.tested===shifts*conditions.length;finish(s,d,shifts);}
    const qualified=designs.filter(d=>!d.failure).sort(ranking).map(d=>d.index);
    return {shifts,offered,seeds,checks,qualified,designs};
  }
  // Diagnostic only. Isolate timing on the selected plan's lowest-service
  // shift. Compare outcomes item by item without retaining either ledger.
  function* isolate(s,d,conditions,batch){
    const x=d.low,{plan,cart,cost}=s.trial.purchase;
    if(x.request===cart.breakAt)return null;
    const day=batch.input[x.shift-1],rows=day.rows??X.generate(plan.id,{...plan,seed:day.seed});
    const scope={},before=new Uint8Array(rows.length),c=conditions[x.scenario];
    let gained=0,lost=0;
    function replay(minute,trial){
      let queue;
      const result=simulate(s,d,c,rows,minute,scope,r=>{
        queue=Q.measure(r,cost.space);
        r.items.forEach((item,j)=>{
          const ok=item.end!==null&&item.end<=rows[j].due;
          if(!trial)before[j]=Number(ok);
          else if(ok&&!before[j])gained++;
          else if(!ok&&before[j])lost++;
        });
      });
      return {...result,queue};
    }
    const scheduled=replay(cart.breakAt,false);
    yield {phase:'compare',shift:x.shift,shifts:batch.shifts,checks:1};
    const selected=replay(x.request,true);
    if(Object.keys(selected).some(k=>k!=='queue'&&selected[k]!==x[k])||
       scheduled.onTime+gained-lost!==selected.onTime)
      throw Error('The paired break replay did not match the selected shift.');
    return {shift:x.shift,scenario:x.scenario,scheduled,selected,gained,lost,checks:2};
  }
  // A stop just outside the request window can change the action abruptly.
  // Challenge that boundary after selection. Never tune against these results.
  function* boundary(s,d,batch){
    if(d.minute!==null||!s.trial.stop)return null;
    const {plan}=s.trial.purchase,scope={},duration=s.trial.stop,target=s.trial.slower;
    const starts=[...new Set([s.earliest-1,s.earliest,s.latest,s.latest+1])];
    const cases=starts.filter(start=>start>=0&&start+duration<=plan.minutes)
      .map(start=>({start,request:bell(d,s,start),failedShifts:[],low:null,high:null,first:null}));
    if(!cases.length)return null;
    let checks=0;
    for(let i=0;i<batch.shifts;i++){
      const day=batch.input[i],rows=day.rows??X.generate(plan.id,{...plan,seed:day.seed});
      for(const z of cases){
        const m={...simulate(s,d,{start:z.start,duration,target},rows,z.request,scope),shift:i+1};
        if(!z.low||lower(m,z.low))z.low=m;
        if(!z.high||m.peak>z.high.peak)z.high=m;
        const reasons=violations(s,m);
        if(reasons.length){
          z.failedShifts.push(i+1);
          z.first??={...m,reasons};
        }
        yield {phase:'boundary',shift:i+1,shifts:batch.shifts,checks:++checks};
      }
    }
    return {duration,target,checks,cases,passed:cases.every(z=>!z.first)};
  }
  function batches(plan,days,other){
    const seen=new Set(),manifests=[];
    const first=sample(days,plan,seen,manifests);
    const second=other===undefined?null:sample(other,plan,seen,manifests);
    if(second&&!!first.seeds!==!!second.seeds)throw Error('Keep local and synthetic samples separate.');
    return [first,second];
  }
  function* study(settings,days,other){
    const s=normalize(settings),list=choices(s),conditions=scenarios(s);
    const [first,second]=batches(s.trial.purchase.plan,days,other);
    const selection=yield* search(s,list,conditions,first,false);
    const best=selection.qualified[0]??null;
    const repeat=best!==null&&second?yield* search(s,[list[best]],conditions,second,true):null;
    const edges=repeat?yield* boundary(s,list[best],second):null;
    const status=best===null?'no-fit':!repeat?'unchecked':!repeat.qualified.length?'failed':
      edges&&!edges.passed?'sensitive':'passed';
    const timing=best===null?null:yield* isolate(s,repeat?repeat.designs[0]:selection.designs[best],conditions,repeat?second:first);
    return {version:1,settings:s,source:first.seeds?'synthetic':'manifest',conditions,selection,best,repeat,status,timing,edges};
  }
  function run(...args){
    const g=study(...args);
    for(;;){const x=g.next();if(x.done)return x.value;}
  }
  const seeds=(start,n)=>Array.from({length:n},(_,i)=>({seed:start+i}));
  const samples=()=>[seeds(996001,6),seeds(999101,24)];
  const demo=()=>run(example(),...samples());
  return Object.freeze({example,normalize,bell,study,run,samples,demo,checked,batches});
});
