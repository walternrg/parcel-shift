'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../kit/space-study.js'),C=require('../kit/cart.js');

const row=(i,due=900000,at=0,mass=7)=>({ref:'Private-'+i,at,due,mass,length:.6,width:.38,height:.26,review:false});
const settings={queue:{extra:3,setup:37,perShift:4},offer:{kind:'dispatch',target:1,distance:5},
  cost:{price:101,perShift:3,routeCost:17,lateCost:7,unfinishedCost:13,shifts:5}};

test('Unequal manifest days get equal weight and each plan rounds only once after five shifts',()=>{
  const h=S.create(settings,'keep','dueBoth'),end=480*60000;
  // Day one gains a deadline. Day two includes a late delivery, an
  // overweight carton and an arrival at cutoff. Both last items stay open.
  const days=[[row(1,50000)],[row(1,0),row(2,900000,180000),row(3,900000,240000,100),row(4,end,end)]];
  const before=structuredClone(days);
  days.forEach(h.add);
  const r=h.report();
  assert.deepEqual(days,before);
  assert.equal(r.source,'manifest');
  assert.deepEqual(r.days.map(d=>[d.seed,d.base.offered,d.trial.offered]),[[null,1,1],[null,4,4]]);
  assert.deepEqual([r.checks,r.offered,r.gained,r.lost,r.jointDays],[4,5,1,0,2]);
  const counts=x=>[x.onTime,x.late,x.unfinished,x.special];
  assert.deepEqual(counts(r.base),[1,2,2,1]);
  assert.deepEqual(counts(r.trial),[2,1,2,1]);
  // The special carton is charged once within unfinished. Costs are cents.
  const base=Math.round(5*(2*7+2*13)/2);
  const trial=101+17+37+5*(3+4)+Math.round(5*(7+2*13)/2);
  assert.deepEqual(r.projectionCents,{base,trial,advantage:base-trial});
  assert.doesNotMatch(JSON.stringify(r),/Private-|"(rows|ref|items|visits|trips|mass|arrival)"/);
  const saved=structuredClone(r);
  r.config.cost.price=0;r.days[1].base.series[0]=1234;r.days.pop();days[0][0].due=0;
  assert.deepEqual(h.report(),saved);
});

test('A gained deadline on one day does not conceal a loss on the next',()=>{
  const h=S.create({queue:{extra:3}},'keep','dueEquipment');
  h.add([row(0,54000)]);
  h.add([58000,46000,120000,120000].map((due,i)=>row(i,due)));
  const r=h.report();
  assert.deepEqual(r.days.map(d=>[d.gained,d.lost]),[[1,0],[0,1]]);
  assert.deepEqual([r.gained,r.lost,r.base.onTime,r.trial.onTime],[1,1,2,2]);
});

test('One overflow blocks the full projection until the same fixed plans fit every shift',()=>{
  function run(space){
    const h=S.create({cost:{space},queue:{extra:3},offer:{kind:'handling',target:1.25}},'dueRoute','dueBoth');
    h.sample(993001);h.sample(993005);
    return h.report();
  }
  const low=run(154),exact=run(155);
  for(const r of [low,exact]){
    assert.equal(r.source,'synthetic');
    assert.deepEqual(r.days.map(d=>d.seed),[993001,993005]);
    assert.deepEqual([r.offered,r.base.onTime,r.trial.onTime],[4000,4000,4000]);
    assert.deepEqual([r.base.peak,r.trial.peak,r.needed,r.base.worst,r.trial.worst],[155,136,155,1,1]);
  }
  assert.deepEqual([low.base.excess,low.base.overDays,low.base.overMs,low.trial.overDays],[1,1,7333,0]);
  assert.equal(low.jointDays,1);
  assert.equal(low.projectionCents,null);
  assert.deepEqual([exact.base.excess,exact.base.overDays,exact.base.overMs,exact.jointDays],[0,0,0,2]);
  const base=200000,trial=base+2500000+250*1500;
  assert.deepEqual(exact.projectionCents,{base,trial,advantage:base-trial});
});

test('Manifest errors and mixed sources leave previous results intact',()=>{
  assert.throws(()=>S.create({rows:[row(1)]},'keep','equipment'),/separately/);
  const local=S.create({},'keep','equipment');
  assert.throws(()=>local.report(),/at least one/);
  for(const rows of [null,{},[],[row(1),row(1)],[row(1,0,2)]]){
    assert.throws(()=>local.add(rows),err=>!err.message.includes('Private-'));
  }
  local.add([row(1)]);
  const before=local.report();
  assert.throws(()=>local.sample(993001),/separate/);
  assert.throws(()=>local.add([row(2),row(2)]),/repeats/);
  assert.deepEqual(local.report(),before);
  const plan={...C.example(),volume:3},h=S.create({plan},'route','both');
  for(const seed of [0,1.5,NaN,1000000001,'2',plan.seed])assert.throws(()=>h.sample(seed),/seed/);
  h.sample(1);
  assert.throws(()=>h.sample(1),/seed/);
  assert.throws(()=>h.add([row(1)]),/separate/);
  assert.equal(h.report().days.length,1);
});

test('Select one eligible plan per side and keep the training shift out of the 24 samples',()=>{
  assert.deepEqual(S.choices(),{alternatives:['keep','route'],purchases:['equipment','both']});
  assert.deepEqual(S.choices(settings.queue),{alternatives:['keep','route','dueKeep','dueRoute'],
    purchases:['equipment','both','dueEquipment','dueBoth']});
  for(const pair of [['both','route'],['keep','keep'],['dueKeep','equipment'],['keep','dueBoth'],['other','both']])
    assert.throws(()=>S.create({},...pair),/Select/);
  const plan={...C.example(),volume:1,seed:993005},h=S.create({plan},'keep','both');
  const seeds=S.seeds(plan.seed);
  assert.deepEqual(seeds,Array.from({length:25},(_,i)=>993001+i).filter(s=>s!==plan.seed));
  seeds.forEach(h.sample);
  assert.throws(()=>h.sample(1),/24/);
  assert.deepEqual(h.report().days.map(d=>d.seed),seeds);
});

test('An unsafe projection fails instead of silently losing cents',()=>{
  const h=S.create({cost:{lateCost:Number.MAX_SAFE_INTEGER,shifts:2}},'keep','equipment');
  h.add([row(0,0)]);
  assert.throws(()=>h.report(),/cent range/);
});

test('A fixed pair does not price an unrelated option outside the exact cent range',()=>{
  const h=S.create({cost:{price:Number.MAX_SAFE_INTEGER,routeCost:1,perShift:0}},'keep','equipment');
  h.add([row(0)]);
  assert.equal(h.report().projectionCents.trial,Number.MAX_SAFE_INTEGER);
});

test('Requiring every deadline withholds costs when space is sufficient but one side misses',()=>{
  const h=S.create({...settings,cost:{...settings.cost,requireAll:true}},'keep','dueBoth');
  h.add([row(1,50000)]);
  const r=h.report();
  assert.deepEqual([r.base.late,r.trial.late,r.jointDays,r.serviceBlocked,r.projectionCents],[1,0,1,true,null]);
});
