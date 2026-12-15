'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../kit/purchase.js'),C=require('../kit/cart.js'),S=require('../kit/shift.js');
const offer={kind:'handling',target:1.25};
const options={offer,queue:{extra:3}};

test('Identical shipments reverse a purchase conclusion when both sides may pick by deadline',()=>{
  const r=P.run(options),d=r.decision;
  assert.equal(r.checks,8);
  assert.equal(r.version,2);
  assert.equal(r.queueSetupLimit,5475000);
  assert.deepEqual(Object.keys(r.metrics),P.allIds);
  assert.deepEqual(r.original,P.run({offer}).decision);
  assert.deepEqual([r.original.best,r.original.advantage,r.original.payback],['both',1125000,173]);
  assert.deepEqual([d.best,d.alternative,d.purchase,d.advantage,d.maxPrice],['dueRoute','dueRoute','dueBoth',-2875000,-375000]);
  assert.deepEqual([r.metrics.dueRoute.onTime,r.metrics.dueRoute.peakOutside,d.plans.dueRoute.total],[2000,134,200000]);
  assert.deepEqual(r.comparison,{gained:0,lost:0,same:2000});
  const pair=P.pair(options,'route','dueRoute');
  assert.equal(pair.lost.length,0);
  assert.equal(pair.gained.length,132);
  assert.deepEqual(pair.base.floor.rows,pair.trial.floor.rows);
  assert.deepEqual(pair.base.plan,pair.trial.plan);
  assert.ok(pair.trial.floor.plan.priority);
  assert.equal(pair.trial.floor.plan.seconds[0],11);
  assert.doesNotMatch(JSON.stringify(r),/PK-|"ref"|"rows"/);
});

test('Both policies compete when the queue change has a cost, and non-fitting policies cannot win',()=>{
  const costly=P.run({offer,queue:{extra:3,setup:5500000,perShift:1}});
  assert.equal(costly.decision.best,'both');
  assert.equal(costly.queueSetupLimit,5474750);
  assert.equal(costly.decision.advantage,25250);
  assert.deepEqual([costly.decision.alternative,costly.decision.purchase],['dueRoute','both']);
  const r=P.run({offer,queue:{extra:4}});
  for(const id of P.dueIds)assert.equal(r.decision.plans[id].fits,false);
  assert.deepEqual([r.metrics.dueRoute.peakOutside,r.metrics.dueRoute.onTime],[238,1917]);
  assert.equal(r.decision.best,'both');
  assert.equal(r.queueSetupLimit,null);
  assert.equal(r.decision.advantage,r.original.advantage);
  assert.deepEqual(r.comparison,{gained:80,lost:0,same:1920});
});

test('Retrieval is added exactly once on top of an intake quote, never on an already prioritized shift',()=>{
  const r=P.normalize({offer:{kind:'intake',target:6.001},queue:{extra:2.002}});
  assert.deepEqual(P.allIds.map(id=>P.scenario(r,id).plan.seconds[0]),[8,8,6.001,6.001,10.002,10.002,8.003,8.003]);
  assert.deepEqual(r.plan,C.example());
  assert.throws(()=>P.normalize({plan:{...C.example(),priority:true},queue:{extra:1}}),/already/);
  assert.throws(()=>P.normalize({offer:{kind:'intake',target:3599.999},queue:{extra:.002}}),/3,600/);
  assert.throws(()=>P.scenario(P.normalize(),'dueBoth'),/Unknown/);
  const short=P.normalize({plan:{...C.example(),minutes:30,outage:{station:'dispatch',start:0,duration:0}}});
  assert.equal(short.cart.pause,0);
});

test('An optimistic cart bound cannot contradict a completed shift at a rounding boundary',()=>{
  const plan={...S.defaults('returns'),minutes:89,seconds:[.1,.1,.1,.1],outage:{station:'intake',start:0,duration:0}};
  const cart={accel:1,resistance:.02,distance:3,speed:1.25,tare:30,force:180,power:500,brake:100,batch:1,pause:0,wait:0,load:1.034,unload:1,turn:2};
  const rows=Array.from({length:401},(_,i)=>({ref:'C'+i,at:0,due:5340000,mass:12,length:.6,width:.38,height:.32,review:false}));
  const {metrics:m}=P.run({plan,cart,rows});
  assert.equal(m.keep.delivered,401);
  assert.ok(m.keep.bound.minimumMs<=5340000);
});

test('Meeting all deadlines without room for the queue cannot justify buying or skipping a machine',()=>{
  const plan={...C.example(),volume:2050};
  const r=P.run({...options,plan,cost:{requireAll:true}});
  assert.equal(r.metrics.dueRoute.onTime,2050);
  assert.equal(r.metrics.dueRoute.peakOutside,188);
  assert.equal(r.metrics.dueBoth.peakOutside,174);
  assert.equal(r.decision.best,null);
  assert.equal(r.decision.advantage,null);
  assert.equal(r.queueSetupLimit,null);
  for(const [space,expected] of [[174,'dueBoth'],[188,'dueRoute']]){
    const d=P.run({...options,plan,cost:{requireAll:true,space}}).decision;
    assert.equal(d.best,expected);
    if(space===174)assert.equal(d.advantage,null);
  }
  assert.throws(()=>P.normalize({cost:{requireAll:'true'}}),/deadline/);
});
