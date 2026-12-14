'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const F=require('../kit/fulfillment.js');
const S=require('../kit/slotting.js');

function tiny(sku,at=0){
  return {minutes:1,width:10,depth:6,pickers:1,packers:1,speed:1,pickSeconds:1,packSeconds:1,
    batch:1,cartUnits:2,packCapacity:1,depot:{x:1,y:1},
    bins:[{sku:'A',x:8,y:1,stock:8,capacity:10},{sku:'B',x:1,y:3,stock:4,capacity:10}],
    orders:[{id:'O1',at,due:at+6000,lines:[{sku,units:1}]}]};
}

test('the published example reruns with the exact second-day orders, receipts and team',()=>{
  const input=S.days(),copy=structuredClone(input);
  const r=S.run(input.training,input.holdout);
  assert.deepEqual(input,copy);
  assert.deepEqual(S.demo(),r);
  assert.equal(r.ranking.length,19);
  assert.equal(r.action.batch,5);
  assert.equal(r.action.swaps.length,3);
  assert.equal(r.label,r.ranking[0].label);
  const {batch,bins,...same}=r.project;
  const {batch:original,bins:before,...rest}=r.holdout;
  assert.equal(original,1);
  assert.equal(batch,r.action.batch);
  assert.deepEqual(same,rest);
  assert.equal(new Set(r.action.swaps.flatMap(s=>[s.a,s.b])).size,6);
  const inventory=arr=>arr.map(({sku,stock,capacity})=>({sku,stock,capacity}));
  const racks=arr=>arr.map(({x,y,capacity})=>[x,y,capacity]).sort();
  assert.deepEqual(inventory(bins),inventory(before));
  assert.deepEqual(racks(bins),racks(before));
  const base=F.run(input.holdout),alt=F.run(r.project);
  for(const [metrics,run] of [[r.reference,base],[r.proposal,alt]]){
    for(const key of ['orders','onTime','late','metres','unitsShipped','batches','p95Ms','pickerHoldMs'])
      assert.equal(metrics[key],run.summary[key]);
    assert.equal(metrics.people,5);
  }
  assert.equal(r.reference.onTime,263);
  assert.equal(r.proposal.onTime,268);
  assert.equal(r.delta.metres,-4516);
  assert.equal(r.delta.p95Ms,23122);
  assert.equal(r.decision,'tradeoff');
  assert.deepEqual(r.worst,{id:'O125',delayMs:155672});
  assert.deepEqual(r.rows.map(row=>row.id),base.orders.map(row=>row.id));
  assert.deepEqual(r.gained,r.rows.filter(row=>row.gain>0).map(row=>row.id));
  assert.deepEqual(r.lost,r.rows.filter(row=>row.gain<0).map(row=>row.id));
  assert.equal(r.delta.onTime,r.gained.length-r.lost.length);
  assert.equal(S.csv(r).trim().split('\n').length,271);
});

test('a demand reversal can harm an order without changing the chosen design',()=>{
  const a=tiny('A'),b=tiny('B'),c=tiny('A',100);
  b.bins.reverse();
  b.bins[0].stock=0;
  b.receipts=[{at:0,sku:'B',units:2}];
  const opts={maxBatch:1,maxSwaps:1,swapCost:7,missCost:10,hourly:36};
  const r=S.run(a,b,opts),good=S.run(a,c,opts);
  assert.deepEqual(r.action,good.action);
  assert.deepEqual(r.ranking,good.ranking);
  assert.equal(good.decision,'review');
  assert.deepEqual(good.gained,['O1']);
  assert.equal(good.delta.estimatedCost,-3);
  assert.equal(r.decision,'tradeoff');
  assert.deepEqual(r.action.swaps,[{a:'A',b:'B',from:[8,1],to:[1,3]}]);
  assert.deepEqual(r.lost,['O1']);
  assert.equal(r.rows[0].referenceEnd,4000);
  assert.equal(r.rows[0].proposalEnd,14000);
  assert.equal(r.worst.delayMs,10000);
  assert.equal(r.proposal.maxLateMs,8000);
  assert.equal(r.delta.estimatedCost,17);
  assert.equal(r.proposal.moveCost,7);
  assert.equal(r.proposal.missCost,10);
  assert(Math.abs(r.proposal.walkValue-.12)<1e-12);
  assert.equal(r.project.bins[0].stock,0);
  assert.deepEqual(r.project.receipts,b.receipts);
  assert.equal(S.csv(r).trim().split('\n')[1],'O1,0,6000,onTime,late,4000,14000,-1');
});

test('the original design survives ties and prohibited relocations',()=>{
  for(const mode of ['differentCapacity','noSwap','alreadyNear']){
    const a=tiny(mode==='alreadyNear'?'B':'A'),b=tiny('A',1);
    if(mode==='differentCapacity')a.bins[0].capacity=b.bins[0].capacity=12;
    const r=S.run(a,b,mode==='noSwap'?{maxSwaps:0}:{});
    assert.equal(r.decision,'keep');
    assert.equal(r.changed,false);
    assert.equal(r.ranking[0].index,0);
    assert(r.ranking.every(c=>c.moves===0));
    assert.deepEqual(r.project,r.holdout);
    assert.deepEqual(r.reference,r.proposal);
    assert.equal(r.worst,null);
  }
});

test('only elapsed deadlines count as misses, with no fabricated completion times',()=>{
  const a=tiny('A'),b=tiny('B');
  b.bins[1].stock=0;
  b.orders.push({id:'O2',at:2000,due:62000,lines:[{sku:'B',units:1}]});
  const r=S.run(a,b,{missCost:5});
  assert.equal(r.reference.short,2);
  assert.equal(r.reference.misses,1);
  assert.equal(r.reference.missCost,5);
  assert.equal(r.proposal.maxLateMs,null);
  assert.equal(r.delta.p95Ms,null);
  assert.equal(r.worst,null);
  assert.equal(r.decision,'tradeoff');
  assert.equal(S.csv(r).trim().split('\n')[1],'O1,0,6000,short,short,,,0');
});

test('a search rejects relabeled demand, different operating conditions and invalid budgets',()=>{
  const a=tiny('A'),b=tiny('B');
  const duplicate=tiny('A');
  duplicate.orders[0].id='Other';
  duplicate.orders[0].due=57000;
  assert.throws(()=>S.run(a,duplicate),/different holdout/);
  for(const edit of [{packCapacity:3},{batch:2},{pickers:2},{speed:1.1},{cartUnits:1},
    {depot:{x:2,y:1}},{obstacles:[{x:1,y:2}]},{breaks:[{worker:1,role:'picker',at:1,duration:1}]}])
    assert.throws(()=>S.run(a,{...b,...edit}),/same floor/);
  for(const options of [{limit:0},{limit:65},{maxBatch:17},{maxSwaps:-1},{maxSwaps:1.1},
    {missCost:Infinity},{swapCost:NaN},{hourly:-1},{extra:2},null,[]])
    assert.throws(()=>S.run(a,b,options),/options|must be/);
});

test('generation bounds alternatives, supports cancellation, and snapshots immutable shift inputs',()=>{
  const {training:a,holdout:b}=S.days(),opts={limit:2,maxBatch:4,maxSwaps:2};
  const job=S.steps(a,b,opts),events=[job.next().value];
  const intact=structuredClone(b);
  b.orders[0].id='Changed';
  let next;
  while(!(next=job.next()).done)events.push(next.value);
  assert.deepEqual(next.value.holdout,intact);
  assert.deepEqual(events.map(x=>x.phase),['train','train','train','holdout','holdout']);
  assert(events.every((x,i)=>x.total===5&&x.done===i+1));
  assert(next.value.ranking.every(x=>x.moves<=2&&x.batch<=4));
  const early=S.demoSteps();
  assert.equal(early.next().done,false);
  assert.deepEqual(early.return(),{done:true,value:undefined});
  assert.equal(early.next().done,true);
});

test('browser and CommonJS APIs agree on the same inputs',()=>{
  const ctx=vm.createContext({});
  for(const name of ['fulfillment','slotting']){
    const code=fs.readFileSync(require.resolve('../kit/'+name+'.js'),'utf8');
    vm.runInContext(code,ctx);
  }
  const a=tiny('A'),b=tiny('B');
  assert.equal(JSON.stringify(ctx.ShiftSlotting.run(a,b)),JSON.stringify(S.run(a,b)));
});

test('thirty unseen streams reveal regressions hidden by a positive total',()=>{
  const holdouts=Array.from({length:30},(_,i)=>F.demo(1703+i));
  const options={missCost:12,swapCost:15};
  const r=S.series(F.demo(1702),holdouts,options);
  assert.deepEqual(r.action,S.demo(options).action);
  assert.equal(r.ranking.length,19);
  assert.equal(r.shifts.length,30);
  assert.equal(r.reference.orders,8100);
  assert.equal(r.reference.unitsShipped,22760);
  assert.equal(r.proposal.unitsShipped,22760);
  assert.equal(r.reference.onTime,7919);
  assert.equal(r.proposal.onTime,7961);
  assert.equal(r.reference.metres,211722);
  assert.equal(r.proposal.metres,79282);
  assert.equal(r.proposal.moveCost,45);
  assert.equal(r.shifts[0].proposal.moveCost,45);
  assert(r.shifts.slice(1).every(row=>row.proposal.moveCost===0));
  assert.equal(r.delta.estimatedCost,-459);
  assert.deepEqual([r.wins,r.ties,r.losses],[14,9,7]);
  assert.deepEqual([r.gained,r.lost],[59,17]);
  assert.equal(r.gained-r.lost,r.delta.onTime);
  assert.equal(r.shifts.filter(row=>row.delta.p95Ms>0).length,17);
  assert.equal(r.proposal.p95Ms,undefined);
  assert.equal(r.decision,'tradeoff');
  assert.deepEqual(r.worstDay,{day:6,deltaOnTime:-2});
  const worst=S.run(F.demo(1702),holdouts[r.worstDay.day-1],{missCost:12});
  assert.deepEqual(r.shifts[5].delta,worst.delta);
});

test('series checks every holdout against training and previous holdouts',()=>{
  const a=tiny('A'),b=tiny('B'),c=tiny('A',1);
  assert.throws(()=>S.series(a,[]),/1–32/);
  assert.throws(()=>S.series(a,Array(33).fill(b)),/1–32/);
  assert.throws(()=>S.series(a,[b,a]),/different holdout/);
  assert.throws(()=>S.series(a,[b,c,{...b,name:'Copied'}]),/different holdout/);
  assert.throws(()=>S.series(a,[b,{...c,packCapacity:2}]),/same floor/);
  const r=S.series(a,[b,c]),reversed=S.series(a,[c,b]);
  assert.deepEqual(r.ranking,reversed.ranking);
  assert.deepEqual(r.action,reversed.action);
  assert.deepEqual(r.delta,reversed.delta);
  assert.equal(r.gained,1);
  assert.equal(r.lost,1);
  assert.equal(S.series(a,[c,b],{maxSwaps:0}).decision,'keep');
});
