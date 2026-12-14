/* Select a single receipt time on the training floor. Keep the carrier plan
 * and all other scheduled inputs fixed when checking later shifts. */
(function(root,make){
  if(typeof module==='object'&&module.exports)
    module.exports=make(require('./fulfillment.js'),require('./rescue.js'),require('./dispatch.js'));
  else root.ShiftReceiptStudy=make(root.ShiftFulfillment,root.ShiftRescue,root.ShiftDispatch);
})(globalThis,function(F,R,D){
  'use strict';
  function schedule(project){
    const {name,orders,bins,...fixed}=project;
    return JSON.stringify({...fixed,bins:bins.map(b=>[b.sku,b.x,b.y,b.capacity]).sort()});
  }
  function demand(p){
    // Catch the same example under new IDs, deadlines, row or line ordering.
    return p.orders.map(o=>JSON.stringify([o.at,o.lines.map(l=>[l.sku,l.units]).sort()])).sort().join('\n');
  }
  function prepare(training,holdouts){
    if(!Array.isArray(holdouts)||holdouts.length<1||holdouts.length>32)
      throw RangeError('Supply 1–32 separate evaluation shifts.');
    const fixed=schedule(training),seen=new Set([demand(training)]);
    return Array.from(holdouts,(raw,i)=>{
      const p=F.normalize(raw),key=demand(p);
      if(schedule(p)!==fixed)
        throw Error('Check shift '+(i+1)+'. Use the same floor, staff, work rules and scheduled receipts.');
      if(seen.has(key))throw Error('Use distinct arrivals or baskets on every evaluation shift.');
      seen.add(key);
      return p;
    });
  }
  const empty=()=>({packed:0,onTime:0,stranded:0});
  function evaluate(project,plan){
    const floor=F.run(project),dispatch=D.run(floor,plan);
    const {onTime,stranded}=dispatch.totals;
    return {floor,dispatch,counts:{packed:floor.summary.onTime,onTime,stranded}};
  }
  function pair(day,a,b){
    R.paired(a.floor,b.floor);
    const lostIds=[],gainedIds=[];
    for(const [i,x] of a.dispatch.orders.entries()){
      const y=b.dispatch.orders[i];
      if(x.id!==y.id||x.promise!==y.promise)throw Error('Dispatch orders or promises changed.');
      if(x.status==='onTime'&&y.status!=='onTime')lostIds.push(x.id);
      if(x.status!=='onTime'&&y.status==='onTime')gainedIds.push(x.id);
    }
    const gained=gainedIds.length,lost=lostIds.length;
    const before=a.counts,after=b.counts;
    if(gained-lost!==after.onTime-before.onTime)throw Error('Destination outcomes do not reconcile.');
    return {day,orders:a.dispatch.orders.length,before,after,gained,lost,lostIds,gainedIds};
  }
  function* steps(raw,holdouts,options={}){
    if(!options||typeof options!=='object'||Array.isArray(options)||
       Object.keys(options).some(k=>!['id','minutes','plan'].includes(k)))
      throw TypeError('Use id, minutes and plan for receipt study settings.');
    const training=F.normalize(raw),days=prepare(training,holdouts);
    // Resolve defaults from training only. Even a much larger evaluation day
    // receives exactly these slots, departure times and promise extension.
    const plan=D.normalize({orders:training.orders,end:training.minutes*60000},options.plan);
    const job=R.steps(training,options.id,options.minutes);
    let state=job.next(),done=0;
    const total=state.value.total+1+2*days.length;
    const progress=label=>({done:++done,total,label});
    while(!state.done){
      yield progress('Training · '+state.value.label);
      state=job.next();
    }
    const selected=state.value,{sku,at:previous}=selected.receipt,at=selected.best.at;
    const result={id:selected.id,plan,sku,previous,at,orders:0,before:empty(),after:empty(),
      gained:0,lost:0,worse:0,shifts:[]};
    yield progress('Locked receipt · '+sku);
    for(const [i,p] of days.entries()){
      const day=i+1;
      const a=evaluate(p,plan);
      yield progress('Shift '+day+' · current receipt');
      const b=evaluate(R.move(p,selected.index,at),plan);
      const row=pair(day,a,b);
      result.shifts.push(row);
      for(const k of ['orders','gained','lost'])result[k]+=row[k];
      for(const key of ['before','after']){
        for(const k of ['packed','onTime','stranded'])result[key][k]+=row[key][k];
      }
      if(row.after.onTime<row.before.onTime)result.worse++;
      yield progress('Shift '+day+' · proposed receipt');
    }
    return result;
  }
  function finish(job){
    let state;
    do{state=job.next();}while(!state.done);
    return state.value;
  }
  function run(...args){return finish(steps(...args));}
  function demoSteps(options){
    return steps(F.demo(1702),Array.from({length:30},(_,i)=>F.demo(1703+i)),options);
  }
  function demo(options){return finish(demoSteps(options));}
  function csv(result){
    const rows=['day,orders,previous_ms,proposed_ms,before_packed_on_time,after_packed_on_time,before_destination_on_time,after_destination_on_time,before_stranded,after_stranded,gained,lost'];
    for(const s of result.shifts)rows.push([s.day,s.orders,result.previous,result.at,s.before.packed,s.after.packed,
      s.before.onTime,s.after.onTime,s.before.stranded,s.after.stranded,s.gained,s.lost].join(','));
    return rows.join('\n')+'\n';
  }
  return Object.freeze({steps,run,demoSteps,demo,csv});
});
