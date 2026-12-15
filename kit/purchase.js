// Compare an equipment quote against the same operation with route and queue changes.
// Keep just one shift ledger at a time. A single byte per item preserves exact
// outcome pairs without retaining any references in the exported report.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cart.js'),require('./cart-check.js'),require('./cart-motion.js'),require('./purchase-cost.js'),require('./shift.js'));
  else root.ShiftPurchase=make(root.ShiftCart,root.ShiftCartCheck,root.ShiftCartMotion,root.ShiftPurchaseCost,root.ShiftCell);
})(globalThis,function(C,K,M,E,S){
  'use strict';
  const ids=Object.freeze(['keep','route','equipment','both']);
  const dueIds=Object.freeze(['dueKeep','dueRoute','dueEquipment','dueBoth']);
  const allIds=Object.freeze([...ids,...dueIds]);
  const tasks=Object.freeze({intake:0,exceptions:2,dispatch:3,handling:-1});
  const defaults=Object.freeze({kind:'dispatch',target:10,distance:5});
  function fields(o,keys){
    if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).some(k=>!keys.includes(k)))
      throw RangeError('Check the purchase comparison fields.');
  }
  function normalize(options={}){
    fields(options,['plan','rows','offer','cart','cost','queue']);
    const plan=S.normalize(options.plan===undefined?C.example():options.plan);
    if(options.cart!==undefined)fields(options.cart,Object.keys(C.defaults));
    const pause=options.cart?.pause??(plan.minutes>30?30:0);
    const cart=C.normalize({pause,breakAt:Math.max(0,Math.min(Math.floor(plan.minutes/2),plan.minutes-pause)),...options.cart});
    if(cart.breakAt+cart.pause>plan.minutes)throw RangeError('Planned break must fit within the shift.');
    const proposal=options.offer===undefined?{}:options.offer;
    fields(proposal,Object.keys(defaults));
    const offer={...defaults,...proposal};
    const {kind,target,distance}=offer;
    if(typeof kind!=='string'||!Object.hasOwn(tasks,kind))throw RangeError('Choose an equipment task.');
    if(kind!=='dispatch'&&!Object.hasOwn(proposal,'target'))throw RangeError('Enter the proposed task time.');
    if(!Number.isFinite(distance)||distance<3||distance>40||Math.round(distance*1000)/1000!==distance)
      throw RangeError('Use a proposed route of 3–40 m with up to three decimal places.');
    if(!Number.isFinite(target)||Math.round(target*1000)/1000!==target||
       (kind==='handling'?target<1||target>120:target<.1||target>3600))
      throw RangeError(kind==='handling'?'Use 1–120 seconds for each transfer, up to three decimals.':'Use 0.1–3,600 seconds per task, up to three decimals.');
    const config={plan,cart,offer,cost:E.normalize(options.cost)};
    if(options.queue!==undefined){
      if(plan.priority)throw RangeError('This shift already uses deadline order. Start from arrival order to test both policies.');
      const queue=E.normalizeQueue(options.queue);
      const longest=Math.max(plan.seconds[0],kind==='intake'?target:0);
      if(Math.round(longest*1000)+Math.round(queue.extra*1000)>3600000)
        throw RangeError('Intake including the added pick time must fit within 3,600 seconds.');
      config.queue=queue;
    }
    return config;
  }
  function scenario(config,id){
    const due=dueIds.indexOf(id);
    if(due>=0&&config.queue)id=ids[due];
    if(!ids.includes(id))throw RangeError('Unknown purchase option.');
    const plan={...config.plan,seconds:config.plan.seconds.slice()},cart={...config.cart};
    const {kind,distance,target}=config.offer;
    if(id==='route'||id==='both')cart.distance=distance;
    if(id==='equipment'||id==='both'){
      if(kind==='handling')cart.load=cart.unload=target;
      else plan.seconds[tasks[kind]]=target;
    }
    // A quoted intake time replaces the base task only. Charge the same
    // retrieval penalty under either equipment choice, exactly once.
    if(due>=0){
      plan.priority=true;
      plan.seconds[0]=(Math.round(plan.seconds[0]*1000)+Math.round(config.queue.extra*1000))/1000;
    }
    return {plan,cart};
  }
  function checked(config,id,rows,scope){
    const {plan,cart}=scenario(config,id);
    const result=C.run(plan,rows,cart,scope);
    const verify=K.check(result);
    if(!verify.ok)throw Error('Failed to check '+id+' · '+verify.errors[0]);
    return result;
  }
  // Empty travel in both directions is optimistic. Added mass cannot improve
  // acceleration or braking in this model. The last delivery needs no return.
  function lowerBound(cart,count,legs){
    const empty=M.run(cart,0);
    if(!empty.ok)return null;
    const ms=v=>Math.round(1000*v);
    const trips=Math.ceil(count/cart.batch);
    // At exact millisecond boundaries the motion solver can round a
    // theoretically equal empty trip one tick above an actual loaded trip.
    const outbound=legs.reduce((v,t)=>Math.min(v,t.arrive-t.depart),empty.duration);
    const first=ms(cart.load)+outbound+ms(cart.unload);
    const cycle=first+2*ms(cart.turn)+empty.duration;
    return {trips,cycleMs:cycle,minimumMs:(trips-1)*cycle+first};
  }
  const state=(r,j)=>r.items[j].end===null?2:r.items[j].end<=r.floor.rows[j].due?0:1;
  function measure(r){
    const {onTime,late,unfinished,offered,special,delivered,trips}=r.summary;
    const {peakOutside,peakAt}=r.floor.summary;
    return {onTime,late,unfinished,offered,special,delivered,trips,peakOutside,peakAt,
      blockedMs:r.floor.stations[3].blockedMs,bound:lowerBound(r.plan,offered,r.trips)};
  }
  function difference(a,b){
    let gained=0,lost=0;
    if(a.length!==b.length)throw Error('Demand changed during comparison.');
    for(let i=0;i<a.length;i++){
      if(a[i]===0&&b[i]!==0)lost++;
      if(a[i]!==0&&b[i]===0)gained++;
    }
    return {gained,lost,same:a.length-gained-lost};
  }
  // Advance once per complete option so a browser can yield between large runs.
  function* study(options={},scope={}){
    const config=normalize(options),metrics={},states={};
    let rows=options.rows,checks=0;
    for(const id of config.queue?allIds:ids){
      const r=checked(config,id,rows,scope);
      if(!checks)rows=r.floor.rows;
      const values=new Uint8Array(rows.length);
      for(let j=0;j<rows.length;j++){
        if(r.items[j].ref!==rows[j].ref||r.floor.rows[j].due!==rows[j].due)
          throw Error('Item identity or deadline changed during comparison.');
        values[j]=state(r,j);
      }
      states[id]=values;
      const {gained,lost}=difference(states.keep,values);
      metrics[id]={...measure(r),gained,lost};
      if(metrics[id].onTime!==metrics.keep.onTime+gained-lost)throw Error('Paired deadline counts did not balance.');
      yield {id,checks:++checks};
    }
    const original=E.evaluate(Object.fromEntries(ids.map(id=>[id,metrics[id]])),config.cost);
    const decision=config.queue?E.evaluateQueue(metrics,config.cost,config.queue):original;
    const {alternative,purchase}=decision;
    const comparison=alternative&&purchase?difference(states[alternative],states[purchase]):null;
    const report={version:config.queue?2:1,...config,metrics,decision,comparison,checks};
    if(config.queue){
      report.original=original;
      // A common setup charge shifts every due-order option equally. Compare
      // the best fitting one to the best original plan, including equipment.
      const due=dueIds.filter(id=>decision.plans[id].fits);
      const minTotal=due.reduce((v,id)=>Math.min(v,decision.plans[id].total),Infinity);
      report.queueSetupLimit=due.length&&original.best?
        original.plans[original.best].total-(minTotal-config.queue.setup):null;
    }
    return report;
  }
  function run(options){
    const g=study(options);
    for(;;){const step=g.next();if(step.done)return step.value;}
  }
  // Only retain the full ledgers when following a specific pair in 3D.
  function pair(options,from='keep',to='equipment',scope={}){
    const config=normalize(options);
    const base=checked(config,from,options?.rows,scope),trial=checked(config,to,base.floor.rows,scope);
    const gained=[],lost=[];
    base.items.forEach((item,j)=>{
      if(item.ref!==trial.items[j].ref||base.floor.rows[j].due!==trial.floor.rows[j].due)throw Error('Mismatched shipments.');
      const before=state(base,j)===0,after=state(trial,j)===0;
      if(before!==after)(after?gained:lost).push(item.ref);
    });
    return {base,trial,gained,lost};
  }
  return Object.freeze({tasks,ids,dueIds,allIds,defaults,normalize,scenario,study,run,pair});
});
