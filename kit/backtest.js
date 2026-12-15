// Backtest one operating plan on matched shifts. Observations are available
// only to the scorer. The simulator sees arrivals and the fixed plan alone.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cart.js'),require('./cart-check.js'),
    require('./shift.js'),require('./replay-input.js'),require('./replay-queue.js'));
  else root.ShiftBacktest=make(root.ShiftCart,root.ShiftCartCheck,root.ShiftCell,root.ShiftReplayInput,root.ShiftReplayQueue);
})(globalThis,function(C,K,S,I,Q){
  'use strict';
  const defaults=Object.freeze({space:150,minShifts:3,maxWrongBps:50,maxP95s:120,maxQueueError:10});
  const labels=Object.freeze({
    missingIntake:'Missing intake times',missingBay:'Missing bay outcomes',noPairs:'No matched unload times',
    moreShifts:'Too few shifts',missedOverflow:'Unpredicted overflow',falseOverflow:'False overflow alarm',
    queueError:'Queue error above limit',wrong:'Outcome errors above limit',timing:'Bay time error above limit'
  });
  function example(){
    const plan=C.example();plan.priority=true;plan.seconds[0]=11;
    return {plan,cart:C.normalize({distance:5,pause:30,breakAt:240}),limits:{...defaults}};
  }
  function exact(x,expected){
    if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==expected.length||
      expected.some(k=>!Object.hasOwn(x,k)))throw TypeError('Supply complete plan, cart and limit settings.');
  }
  function normalize(settings){
    exact(settings,['plan','cart','limits']);
    exact(settings.plan,Object.keys(C.example()));
    exact(settings.cart,Object.keys(C.defaults));
    exact(settings.limits,Object.keys(defaults));
    const plan=S.normalize(settings.plan),cart=C.normalize(settings.cart),limits={...settings.limits};
    if(cart.breakAt+cart.pause>plan.minutes)throw RangeError('Fit the cart break inside the shift.');
    for(const [key,hi] of Object.entries({space:100000,minShifts:100,maxWrongBps:10000,maxP95s:86400,maxQueueError:100000})){
      const x=limits[key];
      if(!Number.isInteger(x)||x<(key==='minShifts'?1:0)||x>hi)throw RangeError('Check the '+key+' limit.');
    }
    return {plan,cart,limits};
  }
  function forecast(plan,rows,cart){
    const r=C.run(plan,rows,cart);
    if(!K.check(r).ok)throw Error('The predicted shift did not pass its ledger checks.');
    return r;
  }
  const state=(t,due)=>t===null?2:t<=due?0:1;
  function counts(){
    return {items:0,scored:0,wrong:0,falseOnTime:0,falseMiss:0,falseComplete:0,falseOpen:0,
      unknownIntake:0,unknownBay:0,modelOnTime:0,observedOnTime:0,paired:0};
  }
  function timing(errors,signed){
    if(!errors.length)return {p95Ms:null,biasMs:null,maeMs:null};
    errors.sort((a,b)=>a-b);
    return {p95Ms:errors[Math.ceil(.95*errors.length)-1],biasMs:signed/errors.length,
      maeMs:errors.reduce((a,b)=>a+b,0)/errors.length};
  }
  function score(run,actual,limits,inspect){
    const {rows,items}=run.floor;
    const queue=Q.compare(run,actual,limits.space);
    const matrix=Array.from({length:3},()=>[0,0,0]);
    const summary=counts(),errors=[],outliers=[],groups={standard:counts(),exceptions:counts()};
    let signed=0,largest=null;
    for(let j=0;j<rows.length;j++){
      const {due,ref}=rows[j],{bay,intake}=actual[j],predicted=run.items[j].end;
      const group=items[j].route==='exceptions'?groups.exceptions:groups.standard;
      const inc=k=>{summary[k]++;group[k]++;};
      inc('items');
      if(intake==='UNKNOWN')inc('unknownIntake');
      if(bay==='UNKNOWN'){inc('unknownBay');continue;}
      const p=state(predicted,due),a=state(bay,due);
      matrix[p][a]++;inc('scored');
      if(p===0)inc('modelOnTime');
      if(a===0)inc('observedOnTime');
      if(p!==a){
        inc('wrong');
        if(p===0)inc('falseOnTime');
        if(a===0)inc('falseMiss');
        if(p===2)inc('falseOpen');
        if(a===2)inc('falseComplete');
        if(inspect&&outliers.length<8)outliers.push({ref,predicted,bay,due});
      }
      if(p!==2&&a!==2){
        inc('paired');
        const e=predicted-bay;
        signed+=e;errors.push(Math.abs(e));
        if(inspect&&(!largest||Math.abs(e)>Math.abs(largest.predicted-largest.bay)))largest={ref,predicted,bay,due};
      }
    }
    if(summary.items!==summary.scored+summary.unknownBay||
       summary.modelOnTime-summary.observedOnTime!==summary.falseOnTime-summary.falseMiss)
      throw Error('Inconsistent matched outcomes.');
    if(inspect)inspect({outliers,largest});
    const gaps=[],failures=[],times=timing(errors,signed);
    if(summary.unknownIntake)gaps.push('missingIntake');
    if(summary.unknownBay)gaps.push('missingBay');
    if(!summary.paired)gaps.push('noPairs');
    if(queue?.missedOverflow)failures.push('missedOverflow');
    if(queue?.falseOverflow)failures.push('falseOverflow');
    if(queue&&Math.max(queue.maxUnder,queue.maxOver)>limits.maxQueueError)failures.push('queueError');
    // Compare integer counts, before rounding a displayed percentage.
    if(summary.wrong*10000>summary.scored*limits.maxWrongBps)failures.push('wrong');
    if(times.p95Ms!==null&&times.p95Ms>limits.maxP95s*1000)failures.push('timing');
    return {summary,matrix,groups,times,queue,failures,gaps,
      groupedMass:run.floor.grouped,status:gaps.length?'incomplete':failures.length?'mismatch':'within'};
  }
  // Never pool away a bad day. Unknown outcome times stay out of both
  // denominators, while the manifest total remains visible.
  function finish(settings,days,source){
    const total=counts(),matrix=Array.from({length:3},()=>[0,0,0]);
    const gaps=new Set(),failures=new Set();
    let missedOverMs=0,falseOverMs=0,queueDays=0;
    if(days.length<settings.limits.minShifts)gaps.add('moreShifts');
    for(const d of days){
      for(const key of Object.keys(total))total[key]+=d.summary[key];
      d.matrix.forEach((row,i)=>row.forEach((n,j)=>matrix[i][j]+=n));
      d.gaps.forEach(k=>gaps.add(k));d.failures.forEach(k=>failures.add(k));
      if(d.queue){queueDays++;missedOverMs+=d.queue.missedOverMs;falseOverMs+=d.queue.falseOverMs;}
    }
    return {version:1,source,settings,status:gaps.size?'incomplete':failures.size?'mismatch':'within',
      gaps:[...gaps],failures:[...failures],total,matrix,checks:days.length,queueDays,missedOverMs,falseOverMs,days};
  }
  function* study(settings,manifest,observations,inspect){
    const config=normalize(settings),{plan,cart,limits}=config;
    const input=I.parse(manifest,observations,plan.minutes),days=[];
    for(const {rows,actual,shift} of input){
      const run=forecast(plan,rows,cart);
      days.push(score(run,actual,limits,inspect?x=>inspect({shift,...x}):null));
      yield {done:days.length,total:input.length};
    }
    return finish(config,days,'import');
  }
  // Planted discrepancies for demonstration. These are not measurements.
  // Never use a demo to change the evidence state of a purchase.
  function* rehearsal(inspect){
    const config=example(),{plan,cart,limits}=config,days=[];
    for(const [i,seed] of [5721,994001,994002].entries()){
      const expected=forecast({...plan,seed},undefined,cart);
      const p=structuredClone(plan),c={...cart};
      if(i===0)p.seconds[0]+=.25;
      if(i===1)c.load=c.unload=3.5;
      if(i===2)p.outage.duration=40;
      const other=forecast(p,expected.floor.rows,c);
      const actual=other.items.map(({ref,end},j)=>({ref,intake:other.floor.items[j].visits[0]?.entered??null,bay:end}));
      const day=score(expected,actual,limits,inspect?x=>inspect({shift:'Demo '+(i+1),...x}):null);
      days.push({...day,seed});
      yield {done:days.length,total:3};
    }
    return finish(config,days,'synthetic');
  }
  function exhaust(g){
    for(;;){const step=g.next();if(step.done)return step.value;}
  }
  const run=(settings,manifest,observations)=>exhaust(study(settings,manifest,observations));
  const demo=()=>exhaust(rehearsal());
  return Object.freeze({defaults,labels,example,normalize,study,run,rehearsal,demo});
});
