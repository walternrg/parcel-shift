'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const S=require('../kit/shift.js'),K=require('../kit/shift-check.js');
const {stress}=require('../kit/shift-stress.js');
const onTime=run=>new Set(run.items.filter((item,j)=>item.end!==null&&item.end<=run.rows[j].due).map(item=>item.ref));

test('The same parcel staffing change faces all four shocks without changing incoming demand',()=>{
  const pair=S.compare(S.defaults('parcel'));
  const original=JSON.stringify(pair),out=[...stress(pair)];
  assert.equal(JSON.stringify(pair),original);
  assert.deepEqual(out.map(r=>[r.id,r.base.onTime,r.trial.onTime,r.gained,r.lost]),[
    ['manual',836,1996,1160,0],['outage',1151,1996,845,0],
    ['buffers',1326,2000,674,0],['review',1334,1766,432,0]
  ]);
  for(const s of out){
    for(const x of [s.base,s.trial]){
      assert.equal(x.offered,2000);
      assert.equal(x.onTime+x.late+x.unfinished,x.offered);
      assert.equal(x.exceptions,s.id==='review'?452:280);
    }
    assert.equal(s.trial.onTime-s.base.onTime,s.gained-s.lost);
  }
  assert.doesNotMatch(JSON.stringify(out),/PK-|"ref"|"rows"|"items"/);
});

test('A priority rule that protected every original deadline can lose some during slower handling',()=>{
  const pair=S.compare(S.defaults('orders'));
  assert.equal(pair.choice.id,'order');
  assert.equal(pair.lost.length,0);
  const first=stress(pair).next().value;
  assert.deepEqual([first.gained,first.lost],[128,9]);
  // Cross-check with two separate simulations and sets of identities.
  const timely=[pair.base,pair.trial].map(({plan,rows})=>
    onTime(S.run({...plan,seconds:[74.4,61.2,126,22.8]},rows)));
  assert.equal(first.gained,[...timely[1]].filter(id=>!timely[0].has(id)).length);
  assert.equal(first.lost,[...timely[0]].filter(id=>!timely[1].has(id)).length);
});

test('A hand-selected alternative survives JSON roundtrip and later edits between yields',()=>{
  const report=JSON.parse(JSON.stringify(S.compare(S.defaults('orders'),undefined,'move01')));
  const plans=[report.base.plan,report.trial.plan],rows=report.base.rows;
  const iterator=stress(report);
  assert.equal(iterator.next().value.id,'manual');
  report.trial.plan={};report.base.rows=[];report.trial.rows[0].ref='PrivateRef';
  const shock=iterator.next().value;
  for(const [i,plan] of plans.entries()){
    const expected=S.run({...plan,outage:{...plan.outage,duration:32}},rows);
    assert.deepEqual(i?shock.trial:shock.base,expected.summary);
  }
  assert.doesNotMatch(JSON.stringify([...iterator]),/PrivateRef/);
});

test('Manual times, outages and buffers respect limits. Review counts only eligible transfers',()=>{
  const plan={...S.defaults('orders'),seconds:[.101,10,3001,2],buffers:[1,3,5,0],
    outage:{station:'intake',start:418,duration:2}};
  const rows=Array.from({length:11},(_,j)=>({ref:'Private-'+j,at:0,due:60000,mass:2,
    length:.35,width:.2,height:.2,review:j===2}));
  const report=S.compare(plan,rows,'base');
  const [slow,stop,half,review]=[...stress(report)];
  assert.deepEqual(slow.base,S.run({...plan,seconds:[.121,12,3600,2.4]},rows).summary);
  assert.deepEqual(stop.base,report.base.summary);
  assert.deepEqual(half.base,S.run({...plan,buffers:[0,1,2,0]},rows).summary);
  const changed=rows.map((r,i)=>i===10?{...r,review:true}:r);
  assert.deepEqual(review.base,S.run(plan,changed).summary);
  assert.equal(review.base.breakdown.review,2);
  assert.deepEqual(review.base,review.trial);
  assert.doesNotMatch(JSON.stringify(review),/Private-/);
});

test('Corrupt source or unpaired demand is rejected before a result is shown',()=>{
  const plan={...S.defaults('orders'),volume:12};
  const input=S.compare(plan);
  const broken=JSON.parse(JSON.stringify(input));
  broken.trial.summary.onTime++;
  assert.throws(()=>stress(broken).next(),/independent/);
  const different=S.run({...plan,seed:plan.seed+1});
  assert.throws(()=>stress({...input,trial:different}).next(),/identical/);
});

test('Browser generator checks both runs and stops before yielding a corrupted scenario',()=>{
  const plan={...S.defaults('orders'),volume:12};
  let calls=0;
  const context={ShiftCell:{...S,run(p,rows){
    const run=S.run(p,rows);
    if(++calls===4)run.stations[0].waiting++;
    return run;
  }},ShiftCellCheck:K};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/shift-stress.js'),'utf8'),context);
  const it=context.ShiftCellStress.stress(S.compare(plan));
  assert.equal(calls,0);
  assert.equal(it.next().value.id,'manual');
  assert.equal(calls,2);
  assert.throws(()=>it.next(),/independent/);
  assert.equal(calls,4);
});
