'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {receiver:R,spill:S,transferInput:I,transfer:C,unload:U}=require('../main.js');
const saved=require('../examples/receiver.json'),proof=require('../examples/receiver-stress.json');
const physics=require('../examples/physics.json'),cell=require('../examples/cell.json');
const r=saved.model,incident=I.sample(862,1)[0],offset=900000;

test('Receiver clock is derived from two separately checked motions with the handshake charged once',()=>{
  assert.deepEqual(R.setup(physics,cell),r);assert.deepEqual(proof.model,r);
  assert.deepEqual(R.study(physics),saved);
  for(const [k,muB] of [['fresh',.07],['worn',.06]]){
    const motion=U.build(physics,cell,{...U.example(),muB},I.sample(1,1),I.sample(9,1));
    assert.equal(r[k].total,motion.compact.duration+r.unloader.wait);
    assert.equal(r[k].checked,288);
  }
  assert.equal(r.fresh.withinTarget,true);assert.equal(r.worn.withinTarget,false);
  const x=R.replay(r,incident,offset,'slow');
  assert.equal(x.before.rows[349].done-x.before.rows[349].reserve,4111);
  assert.equal(x.before.rows[350].done-x.before.rows[350].reserve,4343);
  assert.equal(x.day.pairs[0].front,incident.pairs[0].front);
  assert.equal(x.day.pairs[0].at,incident.pairs[0].at+offset);
  assert.equal(x.before.summary.firstBlock,12039763);
  assert.equal(x.before.summary.firstOver,12809000);
  assert.equal(x.before.summary.overMs,619586);
  assert.equal(x.after.summary.overMs,0);
  assert.equal(x.before.summary.stationOnTime-x.before.summary.onTime,3);
  assert.deepEqual([x.gained,x.lost],[24,3]);
});

test('Without congestion, station admissions match the earlier compact transfer while receiver exits remain later',()=>{
  for(const key of ['slow','nominal'])for(const off of [-offset,0,offset]){
    const {day,b,after}=R.replay(r,incident,off,key,'clear');
    const p={...r.plan,unload:b.fresh},stop=C.idleStop(day,p,b.times,b.trigger);
    const prior=C.trace(day,p,b.times,stop);
    assert.equal(stop,after.summary.stop);
    assert.equal(after.summary.peak,prior.summary.peak);
    for(const [i,row] of after.rows.entries()){
      assert.equal(row.start,prior.rows[i].start);
      assert.equal(row.done,prior.rows[i].done);
      assert.equal(row.exit,row.done+b.service);
    }
  }
});

test('Reallocating space can invalidate a passing buffer, and deadlines need not improve monotonically',()=>{
  const z=R.size(r,incident,offset,'slow');
  assert.deepEqual([z.minimum,z.sharedMinimum,z.through],[13,null,14]);
  const option=n=>z.options.find(o=>o.slots===n);
  assert.equal(option(12).peak,172);
  assert.equal(option(13).remaining,148);
  assert.equal(option(13).peak,170);
  assert.equal(option(13).blockedMs,0);
  assert.ok(option(10).late>option(9).late);
  for(const o of z.options){
    const model={...r,receiver:{...r.receiver,expanded:o.slots}};
    const y=R.replay(model,incident,offset,'slow','shared');
    assert.equal(y.after.summary.pass,o.sharedPass);
    assert.equal(y.after.summary.peak,o.peak);
  }
  const noSpace={...r,plan:{...r.plan,queueLimit:3}};
  assert.ok(!R.alternatives(noSpace).includes('shared'));
  assert.throws(()=>R.settings(noSpace,'slow','shared'));
  assert.equal(R.size({...r,receiver:{...r.receiver,expanded:5000}},incident,offset,'slow').through,66);
});

test('Single-stop capacity bound survives saturated demand and shifting stop phases',()=>{
  assert.deepEqual(r.envelope,{gap:19405,maxTransfer:4343,slots:14,outage:20467});
  const d={pairs:Array.from({length:130},(_,i)=>({id:'T'+i,at:0,front:9999999,rear:9999999,order:'BB'}))};
  const base=R.settings(r,'nominal');
  for(const [slots,jamMs] of [[2,r.envelope.outage],[r.envelope.slots,240000]])
    for(let i=0;i<256;i++){
      const x=S.simulate(d,{...base,slots,jamMs,jamAt:i*9533,wearAfter:i%129});
      assert.equal(x.summary.blockedMs,0);
    }
  const slower=R.setup(physics,cell,r.unloader,{...r.receiver,service:20000});
  assert.equal(slower.envelope,null);
  const bad={...base,slots:13,jamMs:240000,jamAt:base.load+base.times.BB+base.fresh};
  assert.ok(S.simulate(d,bad).summary.blockedMs>0);
});

test('A complete set of distinct outage starts preserves paired totals and exact failure witnesses',()=>{
  assert.deepEqual(R.batch(r,[incident]),proof.specific);
  assert.deepEqual(proof.challenge.map(c=>c.start),[3033,4033,5033]);
  for(const block of [proof.sweep,...proof.challenge]){
    const current=block.configs.current;
    for(const [k,z] of Object.entries(block.configs)){
      assert.equal(z.runs,block.starts.length*6*block.days);
      assert.equal(z.onTime+z.late+z.unfinished,z.runs*2000);
      assert.equal(z.onTime,current.onTime+z.gained-z.lost);
      assert.equal(z.failed===0,z.first===null);
      for(const item of [z.worst,z.first].filter(Boolean)){
        const {id,key,jamAt,offset:drift,...expected}=item;
        assert.ok(block.starts.includes(jamAt));
        const m=R.replay(r,I.sample(Number(id.slice(1)),1)[0],drift,key,k,jamAt);
        assert.deepEqual(m.after.summary,expected);
      }
    }
  }
  const total=(k,field)=>proof.challenge.reduce((n,b)=>n+b.configs[k][field],0);
  assert.deepEqual(['current','expanded','shared','restore'].map(k=>total(k,'failed')),[14,0,195,0]);
  assert.equal(total('restore','blockedMs'),0);
  assert.ok(total('expanded','blockedMs')>0);
  assert.equal(proof.sweep.starts.length,477);
  assert.equal(proof.sweep.configs.current.failed,282);
});

test('Failures are withheld for missing motion evidence, duplicate comparisons and invalid inputs',()=>{
  for(const extra of [{slots:0},{expanded:1},{service:.1},{jamAt:-1},{jamMs:1},{restoreMs:240001},
    {wearAfter:1.5},{muB:.071},{muB:.0601},{muB:NaN},{fake:true}])
    assert.throws(()=>R.setup(physics,cell,r.unloader,{...r.receiver,...extra}));
  assert.throws(()=>R.replay(r,incident,20,'slow'));
  assert.throws(()=>R.batch(r,[incident],[0,0]));
  assert.throws(()=>R.batch(r,[incident],[0],['expanded']));
  assert.throws(()=>R.replay(r,incident,0,'bad'));
  assert.throws(()=>R.replay(r,incident,0,'slow','unsupported'));
  const blocked=R.setup({...physics,status:'no-fit'},cell);
  assert.equal(blocked.status,'physics-blocked');
  assert.throws(()=>R.settings(blocked,'slow'));
  assert.equal(R.setup(physics,cell,{...r.unloader,liftN:100}).status,'geometry-blocked');
});
