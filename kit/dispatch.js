/* Book finished warehouse orders directly. Packing already supplied a ready
 * time, so an additional intake floor here would double-count handling. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftDispatch=make();
})(globalThis,function(){
  'use strict';
  const min=60000,limit=43200;
  const fields=['depart','cutoff','capacity','minutes','reliefDepart','reliefCapacity','promiseMinutes'];
  const assert=(ok,message)=>{if(!ok)throw RangeError(message);};
  const integer=(x,lo,hi,label)=>{
    assert(Number.isSafeInteger(x)&&x>=lo&&x<=hi,label+' must be an integer from '+lo+' to '+hi+'.');
    return x;
  };
  function checkPlan(plan) {
    assert(plan&&typeof plan==='object'&&!Array.isArray(plan)&&Object.keys(plan).every(k=>fields.includes(k)),
      'Check the dispatch plan fields.');
  }
  function normalize(warehouse,plan={}){
    assert(Array.isArray(warehouse?.orders)&&warehouse.orders.length>0&&warehouse.orders.length<=10000,
      'Supply a fulfillment run with 1–10,000 orders.');
    const shift=integer(warehouse.end/min,1,1440,'Shift minutes');
    const slots=Math.ceil(warehouse.orders.length/2);
    checkPlan(plan);
    const p={depart:Math.ceil(shift/2),capacity:slots,minutes:30,reliefCapacity:slots,promiseMinutes:65,...plan};
    integer(p.depart,0,limit,'Departure');
    if(!Object.hasOwn(p,'cutoff'))p.cutoff=Math.min(5,p.depart);
    integer(p.cutoff,0,p.depart,'Cutoff lead');
    integer(p.capacity,1,100000,'Capacity');
    integer(p.minutes,1,limit,'Transit');
    integer(p.promiseMinutes,0,limit,'Promise extension');
    integer(p.reliefCapacity,0,100000,'Relief capacity');
    if(!Object.hasOwn(p,'reliefDepart'))p.reliefDepart=Math.min(limit,Math.max(p.depart+1,shift+p.cutoff));
    integer(p.reliefDepart,p.reliefCapacity?p.depart+1:0,limit,'Relief departure');
    return p;
  }
  function run(warehouse,options={}){
    const plan=normalize(warehouse,options),seen=new Set();
    const orders=Array.from(warehouse.orders,o=>{
      assert(typeof o?.id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(o.id)&&!seen.has(o.id),
        'Supply unique fulfillment order IDs.');
      seen.add(o.id);
      integer(o.at,0,warehouse.end,'Release');
      integer(o.due,o.at,limit*min,'Packing deadline');
      if(o.end!==null)integer(o.end,o.at,warehouse.end,'Pack completion');
      assert(typeof o.status==='string'&&/^[A-Za-z]+$/.test(o.status),'Supply each warehouse status.');
      return {id:o.id,warehouseStatus:o.status,ready:o.end,due:o.due,promise:o.due+plan.promiseMinutes*min,
        primary:null,relief:null,leg:null,arrival:null,status:o.end===null?'unfinished':'stranded'};
    });
    const totals={orders:orders.length,packed:0,unfinished:0,primary:0,rolled:0,stranded:0,onTime:0,late:0};
    // All orders share one service priority. Earliest promise gets first
    // choice, then earliest ready time and the original case-sensitive ID.
    const queue=orders.filter(o=>o.ready!==null).sort((a,b)=>
      a.promise-b.promise||a.ready-b.ready||(a.id<b.id?-1:a.id>b.id?1:0));
    totals.packed=queue.length;
    const legs=[];
    function book(id,depart,capacity){
      const t={id,capacity,departMs:depart*min,closeMs:(depart-plan.cutoff)*min,arrivalMs:(depart+plan.minutes)*min,
        loaded:0,missedCutoff:0,denied:0};
      legs.push(t);
      for(const o of queue){
        if(o.leg!==null)continue;
        if(o.ready>t.closeMs){o[id]='missedCutoff';t.missedCutoff++;continue;}
        if(t.loaded===capacity){o[id]='slots';t.denied++;continue;}
        t.loaded++;
        o[id]='loaded';o.leg=id;o.arrival=t.arrivalMs;
        o.status=o.arrival<=o.promise?'onTime':'late';
      }
    }
    book('primary',plan.depart,plan.capacity);
    if(plan.reliefCapacity)book('relief',plan.reliefDepart,plan.reliefCapacity);
    for(const o of orders){
      totals[o.status]++;
      if(o.leg==='primary')totals.primary++;
      if(o.leg==='relief')totals.rolled++;
    }
    assert(totals.orders===totals.unfinished+totals.stranded+totals.onTime+totals.late&&
      totals.packed===totals.primary+totals.rolled+totals.stranded&&totals.primary+totals.rolled===totals.onTime+totals.late,
      'Dispatch ledger mismatch.');
    return {plan,totals,legs,orders};
  }
  function impact(reference,proposal){
    const gainedIds=[],lostIds=[];
    for(const [i,before] of reference.orders.entries()){
      const after=proposal.orders[i];
      if(before.status==='onTime'&&after.status!=='onTime')lostIds.push(before.id);
      if(before.status!=='onTime'&&after.status==='onTime')gainedIds.push(before.id);
    }
    return {gained:gainedIds.length,lost:lostIds.length,gainedIds,lostIds};
  }
  function compare(warehouse,base,proposed){
    checkPlan(proposed);
    const reference=run(warehouse,base);
    const proposal=run(warehouse,{...reference.plan,...proposed});
    assert(reference.plan.promiseMinutes===proposal.plan.promiseMinutes,'Keep the downstream promise extension fixed.');
    return {reference,proposal,...impact(reference,proposal)};
  }
  function sweep(warehouse,options={}){
    const reference=run(warehouse,options),p=reference.plan;
    const tests=[];
    for(let change=-15;change<=15;change+=5){
      const depart=p.depart+change;
      if(depart<p.cutoff||depart>limit||p.reliefCapacity&&depart>=p.reliefDepart)continue;
      const proposal=change?run(warehouse,{...p,depart}):reference;
      const {gained,lost}=impact(reference,proposal);
      tests.push({change,depart,close:depart-p.cutoff,...proposal.totals,gained,lost});
    }
    return tests;
  }
  function csv(r){
    const header='id,warehouse_status,ready_ms,packing_due_ms,promise_ms,primary,relief,leg,arrival_ms,status';
    return header+'\n'+r.orders.map(o=>[o.id,o.warehouseStatus,o.ready,o.due,o.promise,o.primary,o.relief,o.leg,
      o.arrival,o.status].join(',')).join('\n')+'\n';
  }
  return Object.freeze({run,normalize,compare,sweep,csv});
});
