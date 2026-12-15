'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const P=require('../kit/purchase.js'),C=require('../kit/cart.js');
const S=require('../kit/shift.js'),E=require('../kit/shift-examples.js');
const ids=['keep','route','equipment','both'];

test('Four checked runs isolate the dispatch upgrade from the shorter route and expose a cart time limit',()=>{
  const g=P.study();
  for(const [i,id] of ids.entries())
    assert.deepEqual(g.next(),{done:false,value:{id,checks:i+1}});
  const {done,value:r}=g.next();
  assert.equal(done,true);
  assert.equal(r.checks,4);
  assert.equal(g.next().done,true);
  assert.deepEqual(r.plan,C.example());
  assert.deepEqual([r.cart.pause,r.cart.breakAt,r.cart.distance],[30,240,12]);
  assert.deepEqual(r.offer,{kind:'dispatch',target:10,distance:5});
  const {metrics:m,decision:d}=r;
  assert.deepEqual(ids.map(id=>{
    const x=m[id];
    assert.equal(x.onTime+x.late+x.unfinished,x.offered);
    assert.equal(x.delivered,x.onTime+x.late);
    return [x.onTime,x.late,x.unfinished,x.peakOutside,x.gained,x.lost,d.plans[id].fits];
  }),[
    [942,585,473,505,0,0,false],[1868,132,0,76,926,0,true],
    [941,586,473,504,0,1,false],[1868,132,0,75,926,0,true]
  ]);
  assert.deepEqual(m.keep.bound,{trips:1000,cycleMs:34154,minimumMs:34135423});
  assert.deepEqual(m.keep.bound,m.equipment.bound);
  assert.deepEqual(m.route.bound,m.both.bound);
  // Even uninterrupted operation cannot cover the longer route.
  assert.ok(m.keep.bound.minimumMs>r.plan.minutes*60000);
  assert.ok(m.route.bound.minimumMs<(r.plan.minutes-r.cart.pause)*60000);
  assert.ok(m.equipment.blockedMs>m.keep.blockedMs);
  assert.deepEqual([d.best,d.alternative,d.purchase,d.maxPrice,d.advantage,d.payback],
    ['route','route','both',-375000,-2875000,null]);
  assert.deepEqual(r.comparison,{gained:0,lost:0,same:2000});
});

test('An upgrade that shortens both transfers recovers 76 deadlines but also loses two versus moving the bay alone',()=>{
  const options={offer:{kind:'handling',target:1}};
  const {metrics:m,decision:d,comparison}=P.run(options);
  assert.deepEqual([d.best,d.alternative,d.purchase,d.maxPrice,d.advantage,d.payback],
    ['both','route','both',3325000,825000,188]);
  assert.deepEqual(comparison,{gained:76,lost:2,same:1922});
  assert.equal(m.both.onTime,1942);
  assert.equal(m.both.gained,1000); // Relative to the original 12 m route.
  const {base,trial,gained,lost}=P.pair(options,d.alternative,d.purchase);
  assert.deepEqual(base.floor.rows,trial.floor.rows);
  assert.deepEqual(base.floor.plan,trial.floor.plan);
  assert.deepEqual(trial.plan,{...base.plan,load:1,unload:1});
  assert.deepEqual([base.summary.onTime,trial.summary.onTime],[m.route.onTime,m.both.onTime]);
  assert.equal(gained.length,comparison.gained);
  assert.deepEqual(lost,['PK-001521','PK-001386']);
  const outcomes=new Map([...gained.map(ref=>[ref,1]),...lost.map(ref=>[ref,-1])]);
  assert.equal(outcomes.size,78);
  base.floor.rows.forEach(({ref,due},i)=>{
    const onTime=r=>r.items[i].end!==null&&r.items[i].end<=due;
    assert.equal(Number(onTime(trial))-Number(onTime(base)),outcomes.get(ref)??0);
  });
});

test('Minimum time rounds odd counts up and omits the last empty return and both final turns',()=>{
  const rows=E.generate('parcel',{volume:3});
  // With 1 m/s² acceleration, a 1 m/s cap and no drag, each 4 m leg
  // takes 1 s to accelerate, 3 s to cruise and 1 s to brake.
  const cart={distance:4,speed:1,accel:1,resistance:0,load:1.1,unload:1.25,turn:2.125};
  const r=P.run({rows,cart,offer:{distance:3}});
  const first=1100+5000+1250,cycle=first+5000+2*2125;
  assert.deepEqual(r.metrics.keep.bound,{trips:2,cycleMs:cycle,minimumMs:cycle+first});
  assert.deepEqual(r.metrics.route.bound,{trips:2,cycleMs:cycle-2000,minimumMs:cycle+first-3000});
  const one=P.run({rows:rows.slice(0,1),cart});
  assert.equal(one.metrics.keep.bound.minimumMs,first);
  const singles=P.run({rows,cart:{...cart,batch:1}});
  assert.equal(singles.metrics.keep.bound.minimumMs,2*cycle+first);
});

test('An empty cart that cannot start has no time bound and no successful or missing custody records',()=>{
  const rows=E.generate('parcel',{volume:8});
  const r=P.run({rows,cart:{force:1}});
  for(const x of Object.values(r.metrics)){
    assert.equal(x.bound,null);
    assert.deepEqual([x.offered,x.trips,x.delivered,x.special,x.unfinished],[8,0,0,8,8]);
  }
});

test('Partial cart settings retain the pause unless explicitly changed, and each proposal isolates its own task',()=>{
  for(const [kind,i] of [['intake',0],['exceptions',2],['dispatch',3]]){
    const c=P.normalize({cart:{wait:2},offer:{kind,target:4.125}});
    assert.deepEqual([c.cart.wait,c.cart.pause,c.cart.breakAt],[2,30,240]);
    const seconds=c.plan.seconds.slice();
    seconds[i]=4.125;
    const before=structuredClone(c);
    for(const id of ids){
      const s=P.scenario(c,id);
      assert.deepEqual(s.plan,{...c.plan,seconds:id==='both'||id==='equipment'?seconds:c.plan.seconds});
      assert.deepEqual(s.cart,{...c.cart,distance:id==='both'||id==='route'?5:12});
    }
    assert.deepEqual(c,before);
  }
  assert.equal(P.normalize({cart:{pause:0}}).cart.pause,0);
  const q=P.normalize({plan:S.defaults('returns'),cart:{speed:1}});
  assert.deepEqual([q.cart.pause,q.cart.breakAt],[30,180]);
  const r=P.run({offer:{kind:'exceptions',target:20}});
  assert.deepEqual([r.metrics.equipment.gained,r.metrics.equipment.lost],[2,2]);
  assert.deepEqual(r.comparison,{gained:4,lost:1,same:1995});
});

test('Every shift preset reuses the exact private manifest and omits rows, references and trips from the aggregate',()=>{
  for(const id of ['parcel','orders','returns','wholesale']){
    const rows=E.generate(id,{volume:6,seed:12}).map((row,i)=>({...row,ref:'Private-Case-'+i}));
    rows[1].length=1.65;
    const options={plan:S.defaults(id),rows,offer:{kind:'intake',target:3.5}};
    const before=structuredClone(options);
    const r=P.run(options);
    for(const x of Object.values(r.metrics)){
      assert.deepEqual([x.offered,x.delivered,x.unfinished,x.special],[6,5,1,1]);
      assert.equal(typeof x.trips,'number');
    }
    assert.doesNotMatch(JSON.stringify(r),/Private-Case|"ref"|"rows"|"items"|"visits"/);
    const {base,trial}=P.pair(options);
    for(const x of [base,trial])assert.deepEqual(x.floor.rows,rows);
    assert.equal(trial.floor.plan.seconds[0],3.5);
    assert.deepEqual(options,before);
  }
});

test('Purchase checks refuse unknown inputs, impossible targets and a break beyond the shift',()=>{
  for(const o of [null,[],{bogus:1},{offer:null},{offer:{unknown:1}},{offer:{kind:'toString'}},
    {offer:{kind:'intake'}},{offer:{kind:'handling',target:.999}},{offer:{kind:'handling',target:120.001}},
    {offer:{target:0}},{offer:{target:3601}},{offer:{target:2.1111}},{offer:{target:NaN}},
    {offer:{distance:2.999}},{offer:{distance:40.001}},{offer:{distance:4.1234}},{offer:{distance:'5'}},
    {cart:{missing:1}},{cart:{breakAt:451}},{cart:{batch:3}},{plan:{...C.example(),fee:1}},
    {cost:{price:-1}},{cost:{tax:1}}])assert.throws(()=>P.normalize(o));
  assert.throws(()=>P.run({rows:[]}));
  assert.throws(()=>P.pair({},'other','equipment'),/Unknown/);
  assert.throws(()=>P.scenario(P.normalize(),'not-a-plan'),/Unknown/);
});

test('No comparison is priced if every plan exceeds the available outside space',()=>{
  const r=P.run({cost:{space:74}});
  assert.equal(r.comparison,null);
  assert.equal(r.decision.best,null);
  assert.equal(r.decision.advantage,null);
  assert.equal(r.checks,4);
});
