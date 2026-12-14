'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const R=require('../kit/recovery.js');
const I=require('../kit/international.js');
const T=require('../kit/target.js');

test('one paired search evaluates exact service targets over 42 distinct timetables',()=>{
  const report=R.run(I.demo()),trials=R.targetTrials(report,20);
  const snapshot=JSON.stringify(trials);
  for(const [percent,required,id,hold,onTime,cost] of [
    [0,0,'keep',0,3703,0],
    [97,3919,'hold',10,3923,180],
    [98,3960,'extra',0,4001,1800],
    [99,4000,'extra',0,4001,1800],
    [99.03,4001,'extra',0,4001,1800],
    [99.04,4002,'both',1,4023,1818],
    [99.05,4002,'both',1,4023,1818],
    [100,4040,'both',2,4040,1836]
  ]){
    const s=T.solve(report,trials,percent),p=s.best;
    assert.deepEqual([s.percent,s.required,s.offered],[percent,required,4040]);
    assert.deepEqual([p.id,p.hold,p.onTime,p.cost,p.lost],[id,hold,onTime,cost,0]);
    assert.equal(s.rows.length,42);
    assert.equal(new Set(s.rows.map(r=>[r.id,r.hold].join('/'))).size,42);
    assert.ok(s.rows.every(r=>r.qualifies===(r.eligible&&r.onTime>=required)));
    assert.ok(s.rows.every(r=>!r.qualifies||r.cost>=cost));
    assert.deepEqual(s.frontier.map(r=>r.cost),[0,18,36,54,72,90,108,126,144,162,180,1800,1818,1836]);
    assert.ok(s.frontier.every((r,i,a)=>r.eligible&&(!i||r.onTime>a[i-1].onTime)));
    assert.equal(s.closest.onTime,4040);
  }
  const s=T.solve(report,trials,100);
  const chosen=R.run(I.demo(),{hold:s.best.hold}).plans.find(p=>p.id===s.best.id);
  assert.equal(chosen.result.parcels.filter(p=>p.status==='onTime').length,4040);
  assert.equal(s.best.label,'Hold 2 min + extra trip');
  assert.equal(s.best.gained,337);
  assert.equal(JSON.stringify(trials),snapshot);
  const browser={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/target.js'),'utf8'),browser);
  assert.equal(JSON.stringify(browser.ShiftTarget.solve(report,trials,100)),JSON.stringify(s));
});

test('a limited sweep never invents a combined option or silently discards a configured hold',()=>{
  const report=R.run(I.demo());
  const four=T.solve(report,null,97);
  assert.equal(four.rows.length,4);
  assert.equal(four.best.id,'extra');
  const solo=T.solve(report,R.holds(report,10),99.04);
  assert.equal(solo.rows.length,14);
  assert.ok(solo.rows.some(r=>r.id==='hold'&&r.hold===15));
  assert.equal(solo.best,null);
  assert.equal(solo.required-solo.closest.onTime,1);
  const limited=T.solve(report,R.targetTrials(report,1),100);
  assert.equal(limited.rows.length,6);
  assert.equal(limited.best,null);
  assert.equal(limited.closest.onTime,4023);
});

test('price, budget, lost deadlines and protected priority have distinct effects',()=>{
  const opts={hold:11,budget:198,missCost:0};
  for(const rules of [{maxLost:1},{protectPriority:-1}]){
    const r=R.run(I.demo(),{...opts,...rules});
    const t=T.solve(r,null,97.5);
    assert.equal(t.best,null);
    assert.equal(t.closest.id,'keep');
    assert.equal(t.rows[1].onTime,3944);
    assert.equal(t.rows[1].qualifies,false);
    assert.ok(t.rows[2].flags.includes('Over budget'));
  }
  const cleared=R.run(I.demo(),{...opts,protectPriority:-1,maxLost:1});
  assert.equal(cleared.best.id,'keep');
  const s=T.solve(cleared,null,97.5);
  assert.equal(s.best.id,'hold');
  assert.equal(s.best.value,-198);
  const trials=R.targetTrials(cleared,1);
  assert.throws(()=>T.solve(R.run(I.demo(),{...opts,budget:0}),trials,97),/Recompute/);
});

test('basis points avoid decimal ceiling errors and qualify only whole parcels',()=>{
  const r={options:{hold:1},plans:[{id:'keep',offered:10000,onTime:7,eligible:true,
    flags:[],gained:0,lost:0,cost:0,value:0,label:'Keep schedule'}]};
  assert.equal(T.solve(r,null,0.07).required,7);
  assert.equal(T.solve(r,null,0.08).best,null);
  for(const invalid of [NaN,Infinity,-1,100.01,99.001,0.0001,'97',null,undefined])
    assert.throws(()=>T.solve(r,null,invalid),/target/);
});

test('same-cost ties prefer more on time, then fewer losses, then input order',()=>{
  const plans=['keep','hold','extra','both'].map((id,i)=>({
    id,label:id,offered:100,onTime:i?91:90,gained:[0,2,1,1][i],lost:i===1?1:0,
    cost:0,value:0,eligible:true,flags:[]
  }));
  const s=T.solve({plans,options:{hold:1}},null,90);
  assert.deepEqual(s.frontier.map(x=>x.id),['extra']);
  assert.equal(s.best.id,'extra');
});
