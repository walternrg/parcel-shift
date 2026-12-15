'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../kit/cell.js'),physics=require('../examples/physics.json');
const plan={...C.example(),cutoff:180000,breakMs:20000,baseline:50000,earliest:30000,
  latest:90000,step:20000,goal:100,queueLimit:10,drift:2000};
const times={AA:11000,AB:8500,BA:9500,BB:9000};
const pair=(id,at,front=180000,rear=front,order='BB')=>({id,at,front,rear,order});
const day=(id,...pairs)=>({id,pairs});
const screen=[day('A',pair('P',45000,70000))],holdout=[day('B',pair('X',46000,69500))];

test('Use actual order-specific nominal and longest observed times, including extra conditions',()=>{
  const t=C.cycles(physics);
  assert.deepEqual(t.nominal,{AA:8954,AB:8764,BA:8484,BB:8294});
  assert.deepEqual(t.slow,{AA:11172,AB:10284,BA:9948,BB:9060});
  assert.deepEqual(t.counts,{AA:72,AB:72,BA:72,BB:72});
  for(const [k,w] of Object.entries(t.witness)){
    assert.equal(w.conditions.order,k);
    assert.equal(w.duration,t.slow[k]);
    assert.equal(w.speed,physics.selected);
  }
  const r=structuredClone(physics),extra=r.challenge.timings[0];
  extra.duration=12000;
  assert.deepEqual(C.cycles(r).witness[extra.conditions.order],extra);
});

test('A failed physics study withholds the schedule. Missing or contradictory timing evidence is rejected',()=>{
  for(const status of ['sensitive','no-fit','check-failed']){
    const r=C.study({...physics,status},plan,screen,holdout);
    assert.equal(r.status,'physics-blocked');assert.equal(r.stop,null);
    assert.equal(r.timing,undefined);assert.equal(r.test,undefined);
  }
  for(const mutate of [
    r=>r.chosen.pop(),r=>r.chosen.reverse(),r=>r.chosen[0].steps.reverse(),
    r=>r.chosen[0].steps[0].duration+=100,r=>r.chosen[0].steps[0].reasons.push('energy'),
    r=>r.checks[1].checks[0].ok=false,r=>r.challenge.timings.pop(),r=>r.challenge.misses++,
    r=>r.challenge.timings[0].margin=0,r=>r.challenge.timings[0].speed=.78
  ]){
    const r=structuredClone(physics);mutate(r);
    assert.throws(()=>C.cycles(r),/evidence/);
  }
});

test('Stop boundaries, ties and cutoff preserve individual promises and count every waiting carton',()=>{
  const p={...plan,cutoff:72000,latest:50000,queueLimit:1};
  const d=day('D',pair('a',8000,29000,28999),pair('b',8000,71000),pair('c',50000),pair('d',72000));
  const {rows,summary}=C.simulate(d,p,times,30000);
  assert.deepEqual(rows[0],{id:'a',start:8000,motion:14000,stationary:23000,done:29000,free:30000});
  assert.deepEqual(rows.map(x=>x.start),[8000,50000,null,null]);
  assert.deepEqual(summary,{pairs:4,onTime:3,late:1,unfinished:4,peak:4,overMs:64000,
    busy:44000,idle:8000,down:20000,pass:false});
  assert.equal(C.simulate(d,p,times,29999).rows[0].start,49999);
});

test('Discharge at cutoff counts even when reset extends past it. Drift never moves deadlines',()=>{
  const d=day('D',pair('a',159000),pair('b',179999));
  const at=C.trace(d,plan,times,50000),later=C.trace(C.shift(d,2000),plan,times,50000);
  assert.equal(at.summary.onTime,2);assert.equal(at.summary.busy,21000);
  assert.equal(at.summary.peak,2);assert.equal(later.summary.peak,0);
  assert.equal(later.summary.unfinished,4);assert.equal(later.rows[0].done,182000);
  assert.deepEqual(C.shift(d,-160000).pairs[0],pair('a',0));
  assert.equal(d.pairs[0].at,159000);
});

test('A flexible stop waits through tied arrivals, takes the first empty instant and enforces the final start',()=>{
  const d=day('D',pair('a',8000),pair('b',30000),pair('c',52000),pair('d',74001));
  assert.equal(C.idleStop(d,plan,times,30000),74000);
  assert.equal(C.idleStop(day('D',pair('x',30001)),plan,times,30000),30000);
  const p={...plan,latest:63000},stop=C.idleStop(d,p,times,30000);
  assert.equal(stop,63000);
  assert.deepEqual(C.simulate(d,p,times,stop).rows.map(x=>x.start),[8000,30000,83000,105000]);
});

test('A worse second set can reject a plan but cannot change either decision',()=>{
  const a=C.study(physics,plan,screen,holdout);
  const second=[day('C',pair('Q',59000,82000))],b=C.study(physics,plan,screen,second);
  assert.equal(a.status,'passed');assert.equal(b.status,'sensitive');assert.equal(b.budget,null);
  assert.equal(a.stop,70000);assert.equal(b.stop,a.stop);assert.deepEqual(b.options,a.options);
  assert.equal(a.stress.flexStatus,'passed');assert.equal(b.stress.flexStatus,'sensitive');
  assert.equal(b.stress.trigger,a.stress.trigger);assert.deepEqual(b.stress.options,a.stress.options);
  assert.equal(C.simulate(second[0],plan,b.timing.slow,90000).summary.pass,true);
  assert.equal(C.study(physics,{...plan,latest:50000},screen,holdout).status,'no-fit');
});

test('A single extra millisecond of unloading can force an entire pair past the stop',()=>{
  const r=C.study(physics,plan,screen,holdout),{tested,firstFailure:f}=r.budget;
  // Ready at 46 s. The slow BB request occupies 22.060 s before any extra delay.
  assert.equal(tested,1940);assert.equal(f.id,'B');assert.equal(f.extra,1941);
  const run=extra=>C.simulate(holdout[0],{...plan,unload:plan.unload+extra},r.timing.slow,r.stop);
  assert.equal(run(tested).rows[0].free,r.stop);assert.equal(run(tested).summary.pass,true);
  assert.equal(run(f.extra).rows[0].start,90000);assert.deepEqual(run(f.extra).summary,f.summary);
  assert.equal(f.summary.late,2);
});

test('Reject reused days even with renamed pairs, truncated intake and invalid search windows',()=>{
  for(const copy of [day('A',pair('X',46000,69500)),day('X',pair('other',45000,70000))])
    assert.throws(()=>C.study(physics,plan,screen,[copy]),/different/);
  assert.throws(()=>C.study(physics,plan,screen,[day('X',pair('x',180001,181000))]),/cutoff/);
  for(const change of [{latest:49000},{step:1},{drift:0},{load:0},{goal:101},{baseline:NaN}])
    assert.throws(()=>C.normalize({...plan,...change}));
});
