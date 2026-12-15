'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../kit/cart.js'),S=require('../kit/shift.js'),{measure}=require('../kit/outside-queue.js');

// One receiver, 20 seconds per item and one 20-second bin per cycle.
const end=32*60000;
function run(times,buffer=0){
  const plan={...S.defaults('orders'),minutes:32,staff:[1,1,1,1],seconds:[20,1,1,1],
    buffers:[buffer,1,1,1],outage:{station:'dispatch',start:0,duration:0}};
  const rows=times.map((at,j)=>({ref:'Private-'+j,at,due:end,mass:3,length:.6,width:.35,height:.2,review:false}));
  return C.run(plan,rows);
}

test('Count only time before admission, even if an intake buffer has a long wait',()=>{
  const r=run([0,0],1);
  assert.equal(r.floor.items[1].visits[0].start,20000);
  assert.deepEqual(measure(r,0),{peak:0,peakAt:0,excess:0,firstOver:null,lastOver:null,overMs:0,
    series:Array(96).fill(0)});
});

test('A simultaneous arrival and admission causes no phantom peak, and gaps add no time',()=>{
  const r=run([0,0,20000,80000,80000]);
  const before=structuredClone(r);
  const series=Array(96).fill(0);
  series[0]=series[1]=series[4]=1;
  const q=measure(r,0);
  assert.deepEqual(q,{peak:1,peakAt:0,excess:1,overMs:60000,firstOver:0,lastOver:100000,series});
  assert.deepEqual(measure(r,1),{...q,excess:0,overMs:0,firstOver:null,lastOver:null});
  assert.doesNotMatch(JSON.stringify(q),/Private|ref|rows|items|visits/);
  assert.deepEqual(structuredClone(r),before);
});

test('The limit stops being exceeded on a bin boundary plus one millisecond',()=>{
  const r=run([1,2,3,4]);
  const q=measure(r,1);
  assert.deepEqual([q.firstOver,q.lastOver,q.overMs,q.excess],[3,40001,39998,2]);
  assert.deepEqual(q.series.slice(0,5),[3,3,2,1,0]);
});

test('Count unresolved demand through cutoff, including a peak on the final timestamp',()=>{
  const r=run([end-1,end-1,end]);
  assert.equal(r.floor.summary.outside,2);
  const series=Array(96).fill(0);
  series[95]=2;
  const q=measure(r,0);
  assert.deepEqual(q,{peak:2,peakAt:end,excess:2,firstOver:end-1,lastOver:end,overMs:1,series});
  assert.deepEqual(measure(r,1),{...q,firstOver:end,overMs:0,excess:1});
  const admitted=measure(run([end-20000,end-20000]),0);
  assert.equal(admitted.overMs,20000);
  assert.equal(admitted.lastOver,end);
});

test('Every deadline can be met while the 150-space limit is exceeded in multiple bursts',()=>{
  const plan=C.example();
  plan.seed=993005;plan.priority=true;plan.seconds[0]+=3;
  const r=C.run(plan,undefined,{distance:5,pause:30,breakAt:240});
  assert.equal(r.summary.onTime,2000);
  const {series,...timing}=measure(r,150);
  assert.deepEqual(timing,{peak:155,peakAt:23386255,excess:5,overMs:362830,firstOver:22895113,lastOver:23456088});
  assert.equal(series.length,96);
  assert.equal(series.indexOf(Math.max(...series)),77);
  assert.deepEqual(series.filter(x=>x>150),[154,155,154]);
});

test('Invalid limits, mismatched arrivals or a stale peak are rejected without disclosing references',()=>{
  const r=run([1,1]);
  for(const space of [-1,1.1,'1',null,Infinity,NaN,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>measure(r,space),/spaces/);
  assert.throws(()=>measure({},1),/ledger/);
  r.floor.summary.peakAt++;
  assert.throws(()=>measure(r,1),/summary/);
  r.floor.items[0].visits[0].entered=0;
  assert.throws(()=>measure(r,1),/Invalid arrival or admission in the intake ledger\.$/);
});
