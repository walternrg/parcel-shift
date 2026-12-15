'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {study}=require('../tools/queue-purchase-study.js');

test('At three extra seconds the queue changes the buying decision. At four it runs out of space.',()=>{
  for(const n of [0,25,1.5,'1'])assert.throws(()=>study(n),RangeError);
  const report=study(2);
  assert.deepEqual([report.exampleSeed,report.firstSeed,report.lastSeed],[5721,992001,992002]);
  assert.equal(report.cost.space,150);
  assert.equal(report.busy.volume,2050);
  assert.equal(report.busy.example.plans.dueRoute.peakOutside,188);
  assert.equal(report.busy.holdout.plans.dueRoute.onTime,4100);
  assert.equal(report.busy.holdout.noDeadlineOrderFits,2);
  assert.deepEqual(report.offer,{kind:'handling',target:1.25,distance:5});
  const [fast,slow]=report.scenarios;
  assert.deepEqual(report.scenarios.map(r=>r.queue),[3,4].map(extra=>({extra,setup:0,perShift:0})));
  for(const key of ['example','holdout']){
    const a=fast[key],b=slow[key],n=key==='example'?1:2;
    assert.deepEqual(a.original,b.original);
    assert.deepEqual(a.original.best,{both:n});
    assert.deepEqual(a.expanded.best,{dueRoute:n});
    assert.deepEqual(a.expanded.advantageCents,{min:-2875000,max:-2875000});
    assert.deepEqual([a.changedPurchaseVerdicts,a.noDeadlineOrderFits],[n,0]);
    assert.deepEqual([b.changedPurchaseVerdicts,b.noDeadlineOrderFits],[0,n]);
    assert.deepEqual(b.expanded,b.original);
    for(const group of [a,b]){
      assert.equal(group.checks,8*n);
      assert.equal(Object.keys(group.plans).length,8);
      for(const p of Object.values(group.plans))assert.equal(p.onTime+p.late+p.unfinished,2000*n);
    }
  }
  assert.deepEqual(fast.holdout.plans.dueRoute,
    {onTime:4000,late:0,unfinished:0,peakOutside:138,overLimit:0});
  assert.deepEqual(slow.holdout.plans.dueRoute,
    {onTime:3839,late:43,unfinished:118,peakOutside:243,overLimit:2});
  assert.equal(fast.example.original.advantageCents.min,1125000);
  assert.doesNotMatch(JSON.stringify(report),/"rows"|"ref"|"items"|"visits"/);
});
