'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../kit/quote-risk.js'),T=require('../kit/quote-trials.js');
const ids=['keep','route','equipment','both'];

// Small ledgers for checking the arithmetic independently of the simulator.
// Each column of a late-count fixture is one operating case, in the order below.
function fixture(late={},cost={},counts=[50],queue){
  const settings=T.normalize({purchase:{offer:{kind:'handling',target:1.25,distance:5},queue,
    cost:{price:6,routeCost:0,lateCost:1,unfinishedCost:3,perShift:0,shifts:1,space:10,...cost}},
    slower:2.25,stop:35});
  const options=queue?[...ids,'dueKeep','dueRoute','dueEquipment','dueBoth']:ids;
  const cases=['quoted','slow','stop','joint'].map((id,i)=>({id,days:counts.map(offered=>({
    metrics:Object.fromEntries(options.map(k=>{
      const n=late[k]?.[i]??0;
      return [k,{offered,onTime:offered-n,late:n,unfinished:0,special:0,peakOutside:0}];
    }))
  }))}));
  return {source:'manifest',settings,shifts:counts.length,checks:counts.length*(queue?24:12),
    offered:counts.reduce((a,b)=>a+b,0),seeds:null,cases};
}

test('A commitment minimizes the worst missed saving even if equipment wins three cases and the mean',()=>{
  const t=fixture({keep:[12,12,21,21],route:[15,15,23,23],equipment:[3,3,12,20],both:[10,18,22,27]});
  const original=structuredClone(t),r=R.score(t);
  assert.deepEqual(r.cases.map(c=>c.advantage),[3,3,3,-5]);
  assert.deepEqual(r.cases.map(c=>c.best),['equipment','equipment','equipment','keep']);
  assert.deepEqual([r.status,r.best,r.plans.keep.worstGap,r.plans.equipment.worstGap,
    r.plans.equipment.worstCase],['reversal','keep',3,5,'joint']);
  assert.deepEqual(r.ceiling,{id:'equipment',price:1,binding:'joint'});
  const tie=R.score(t,{price:1});
  assert.deepEqual(tie.cases.map(c=>c.advantage),[8,8,8,0]);
  assert.equal(tie.cases[3].best,'keep');
  assert.equal(tie.best,'equipment');
  assert.equal(R.score(t,{price:2}).cases[3].advantage,-1);
  assert.equal(R.score(t,{price:5}).best,'keep'); // Equal maximum gaps of 4.
  assert.deepEqual(t,original);
});

test('The ceiling requires one fixed upgrade even if some equipped plan is cheapest in every case',()=>{
  const t=fixture({keep:[10,10,20,20],route:[13,13,19,19],
    equipment:[2,3,30,31],both:[13,15,11,13]},{price:5});
  const r=R.score(t);
  assert.deepEqual(r.cases.map(c=>c.alternative),['keep','keep','route','route']);
  assert.deepEqual(r.cases.map(c=>c.best),['equipment','equipment','both','both']);
  assert.deepEqual(r.cases.map(c=>c.advantage),[3,2,3,1]);
  // Even for free, the first upgrade loses 12 cents in joint, the second
  // loses 5 cents in slow. Choosing an upgrade after the fact would give +6.
  assert.deepEqual(r.ceiling,{id:'both',price:-5,binding:'slow'});
  assert.deepEqual(ids.map(k=>r.plans[k].worstGap),[4,6,19,12]);
  assert.equal(r.best,'keep');
  assert.equal(R.score(t,{price:0}).ceiling.price,-5);
});

test('One failure eliminates a candidate in all cases and repricing cannot buy space or service',()=>{
  const t=fixture({keep:[0,0,1,1],route:[0,0,0,0],equipment:[0,0,0,0],both:[0,0,0,0]},
    {routeCost:2,space:2},[95,5]);
  for(const c of t.cases){
    const m=c.days[1].metrics;
    m.keep.peakOutside=3;
    m.route.peakOutside=2;
    m.equipment.peakOutside=4;
    m.both.peakOutside=5;
    if(c.id==='stop'||c.id==='joint')Object.assign(m.keep,{onTime:4,late:1});
    else m.keep.peakOutside=0;
  }
  // The smallest day has 4/5 on time. Pooling the 100 items would hide it.
  const r=R.score(t,{minBps:8001,price:0}),m=r.plans.keep.metrics.stop;
  assert.deepEqual([m.lowest,m.missedSpace,m.missedService,m.failures,m.firstFailure],
    [{shift:2,onTime:4,offered:5},1,1,1,{shift:2,space:true,service:true}]);
  assert.deepEqual([r.status,r.eligible,r.best,r.ceiling,r.steps],['one-side',['route'],'route',null,[2,4,5]]);
  assert.deepEqual([r.cases[0].nominal,r.cases[0].best,r.cases[0].advantage],['keep','route',null]);
  assert.equal(r.plans.keep.worstGap,null);
  assert.equal(R.score(t,{minBps:8001,space:5}).plans.keep.eligible,false);
  assert.equal(R.score(t,{minBps:8000,space:3}).plans.keep.eligible,true);
  const none=R.score(t,{space:1});
  assert.deepEqual([none.status,none.best,none.ceiling,none.eligible],['no-fit',null,null,[]]);
  assert.ok(none.cases.every(c=>c.best===null&&c.advantage===null));
});

test('Charge setup once, count special loads once, round projected cents once and keep shifts equally weighted',()=>{
  const t=fixture({},{price:9,routeCost:4,perShift:2,lateCost:1,unfinishedCost:2,shifts:3},[2,99],
    {extra:3,setup:7,perShift:3});
  for(const c of t.cases)for(const m of Object.values(c.days[0].metrics))
    Object.assign(m,{onTime:0,late:1,unfinished:1,special:1});
  const r=R.score(t);
  // 3 cents on shift one and 0 on shift two. 1.5 per shift × 3 rounds to 5.
  assert.deepEqual(Object.values(r.plans).map(v=>v.metrics.quoted.total),[5,9,20,24,21,25,36,40]);
  assert.deepEqual([r.plans.dueBoth.upfront,r.plans.dueBoth.metrics.quoted.special],[20,1]);
  assert.equal(r.ceiling.price,-6);
  t.settings.purchase.cost.shifts=Number.MAX_SAFE_INTEGER;
  assert.throws(()=>R.score(t),/exact cent range/);
});

test('Cost ties prefer no purchase even with a higher setup fee, then lower setup and template order',()=>{
  const t=fixture({keep:[5,5,5,5],route:[1,1,1,1],equipment:[3,3,3,3],both:[1,1,1,1]},
    {price:0,routeCost:2});
  const r=R.score(t);
  assert.deepEqual([r.status,r.best,r.ceiling.price],['tie','route',0]);
  assert.ok(r.cases.every(c=>c.advantage===0&&c.best==='route'&&c.purchase==='equipment'));
  assert.equal(R.score(fixture({},{price:0})).best,'keep');
});

test('Scoring rejects broken totals, malformed cases, unsafe edits and relaxing mandatory service',()=>{
  const t=fixture({},{requireAll:true});
  assert.equal(R.score(t).minBps,10000);
  for(const edits of [null,[],{price:-1},{price:1.2},{price:Number.MAX_SAFE_INTEGER+1},
    {space:-1},{space:'10'},{minBps:9999},{minBps:10001},{slower:10}])
    assert.throws(()=>R.score(t,edits));
  for(const edit of [x=>x.cases.pop(),x=>x.cases.reverse(),x=>x.cases[1].days.pop(),
    x=>x.checks=0,x=>x.seeds=[42],x=>x.offered++,x=>x.cases[0].days[0].metrics.keep.late++,
    x=>x.cases[2].days[0].metrics.route.special++,x=>x.cases[3].days[0].metrics.equipment.peakOutside=51,
    x=>delete x.cases[3].days[0].metrics.both]){
    const invalid=structuredClone(t);edit(invalid);assert.throws(()=>R.score(invalid));
  }
});
