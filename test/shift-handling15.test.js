'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {shift:S,shiftCheck:K,shiftReplay:R}=require('..');

test('Staffed pre-stage and retrieval charge handling once and omit exception jobs',()=>{
  const p={...S.defaults(),benchHandling:true,seconds:[8,5.001,68,16]};
  const row={ref:'A',at:0,due:120000,mass:10,length:.6,width:.4,height:.3,review:false};
  const run=S.run(p,[row,{...row,ref:'B',review:true}]);
  const cycle=run.clip(0).summary.duration;
  assert.deepEqual(run.items[0].visits.map(v=>v.work),[10500,cycle,18501]);
  assert.deepEqual(run.items[1].visits.map(v=>v.work),[8000,68000,16000]);
  assert.equal(K.check(run).ok,true);
  const service=run.items[0].visits[1];
  assert.deepEqual(R.create(run).sample(service.start+1000).machine,run.clip(0).sample(1000));
  run.plan.benchHandling=false;
  assert.equal(K.check(run).ok,false);
  assert.throws(()=>S.run({...S.defaults('orders'),benchHandling:true}));
});

test('A staffed handling budget changes the actual clock and peak queue for both plans',()=>{
  const r=S.compare({...S.defaults(),benchHandling:true});
  assert.ok(K.check(r.base).ok&&K.check(r.trial).ok);
  assert.deepEqual([r.base.summary.onTime,r.choice.id,r.trial.summary.onTime,r.trial.summary.peakOutside],[938,'move03',2000,69]);
  assert.equal(r.lost.length,0);
});

test('The staffed comparison retains the same assignment under unseen demand and tighter space',()=>{
  const p={...S.defaults(),benchHandling:true},totals=[0,0,0,0],miss=[];
  for(let seed=825001;seed<=825012;seed++){
    const r=S.compare({...p,seed},undefined,'move03');
    assert.ok(K.check(r.base).ok&&K.check(r.trial).ok);
    if(r.trial.summary.onTime<2000)miss.push(seed);
    [r.base.summary.onTime,r.trial.summary.onTime,r.gained.length,r.lost.length].forEach((x,i)=>totals[i]+=x);
  }
  assert.deepEqual(totals,[11085,23998,12913,0]);
  assert.deepEqual(miss,[825009,825012]);
  const rows=[...require('../kit/shift-stress.js').stress(S.compare(p))];
  assert.deepEqual(rows.map(x=>[x.base.onTime,x.trial.onTime,x.trial.peakOutside]),
    [[612,1995,99],[847,1992,83],[939,2000,191],[958,1766,204]]);
});
