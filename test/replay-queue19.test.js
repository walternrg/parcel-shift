'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const C=require('../kit/cart.js'),S=require('../kit/shift.js'),Q=require('../kit/outside-queue.js');
const {compare}=require('../kit/replay-queue.js');
const end=32*60000; // 96 bins, 20 seconds each.
function run(times,seconds=20,buffer=0){
  const plan={...S.defaults('orders'),minutes:32,staff:[1,1,1,1],seconds:[seconds,1,1,1],
    buffers:[buffer,2,2,2],outage:{station:'dispatch',start:0,duration:0}};
  const rows=times.map((at,i)=>({ref:'Private-'+i,at,due:end,mass:3,length:.6,width:.35,height:.2,review:false}));
  return C.run(plan,rows);
}
const actual=times=>times.map((intake,i)=>({ref:'Private-'+i,intake,bay:'UNKNOWN'}));
function measured(r,space){
  const {peak,peakAt,overMs,series}=Q.measure(r,space);
  return {peak,peakAt,overMs,series};
}

test('Identical peaks, durations and chart bars can still hide a missed five-second overflow',()=>{
  const r=run([0,0,15000],5);
  const x=compare(r,actual([0,0,20000]),0);
  assert.deepEqual(x.model,measured(r,0));
  assert.deepEqual(x.model.series,[1,...Array(95).fill(0)]);
  assert.deepEqual(x.observed,{...x.model,peakAt:15000});
  assert.deepEqual([x.maxUnder,x.maxUnderAt,x.maxOver,x.maxOverAt],[1,15000,1,0]);
  assert.deepEqual([x.model.overMs,x.missedOverflow,x.missedOverflowAt,x.missedOverMs],[5000,true,15000,5000]);
  assert.deepEqual([x.falseOverflow,x.falseOverflowAt,x.falseOverMs],[true,0,5000]);
  assert.doesNotMatch(JSON.stringify(x),/Private-|ref|rows|visits/);
});

test('Measure only the portions of observed overflow the model misses, with simultaneous events combined',()=>{
  const r=run([0,0,20000,80000,80000]);
  const x=compare(r,actual([0,20000,40001,80000,110000]),0);
  assert.deepEqual(x.model,measured(r,0));
  assert.equal(x.observed.peak,1);
  assert.equal(x.observed.peakAt,0);
  assert.deepEqual(x.observed.series.slice(0,7),[1,1,1,0,1,1,0]);
  assert.deepEqual([x.model.overMs,x.observed.overMs,x.missedOverflowAt,x.missedOverMs],[60000,70001,40000,10001]);
  assert.deepEqual([x.maxUnder,x.maxUnderAt,x.maxOver,x.maxOverAt],[1,40000,0,null]);
  const full=compare(r,actual([0,20000,40001,80000,110000]),1);
  assert.equal(full.observed.overMs,0);
  assert.equal(full.missedOverflow,false);
  assert.equal(full.missedOverflowAt,null);
  assert.deepEqual([full.falseOverflow,full.falseOverflowAt,full.falseOverMs],[false,null,0]);
});

test('Count false alerts only outside shared overflows, including a cutoff-only false alarm',()=>{
  const r=run([0,0,20000,80000,80000]);
  const x=compare(r,actual([0,10000,25000,80000,95000]),0);
  assert.deepEqual([x.model.overMs,x.observed.overMs],[60000,30000]);
  assert.deepEqual([x.falseOverflow,x.falseOverflowAt,x.falseOverMs],[true,10000,30000]);
  assert.deepEqual([x.missedOverflow,x.missedOverflowAt,x.missedOverMs],[false,null,0]);
  const last=compare(run([end,end]),actual([end,end]),0);
  assert.deepEqual([last.falseOverflow,last.falseOverflowAt,last.falseOverMs],[true,end,0]);
});

test('The last millisecond and the closing snapshot are distinct for open and admitted items',()=>{
  const r=run([0,end-1,end]);
  const x=compare(r,actual([0,null,null]),1);
  assert.deepEqual(x.model,measured(r,1));
  assert.deepEqual(x.observed,{peak:2,peakAt:end,overMs:0,series:[...Array(95).fill(0),2]});
  assert.deepEqual([x.missedOverflow,x.missedOverflowAt,x.missedOverMs],[true,end,0]);
  const y=compare(r,actual([0,end,null]),0);
  assert.deepEqual([y.observed.peak,y.observed.peakAt,y.observed.overMs,y.missedOverMs],[1,end-1,1,1]);
  assert.equal(compare(r,actual([0,'UNKNOWN',null]),0),null);
});

test('Internal waiting counts as admitted, and one unknown intake with a known bay prevents scoring',()=>{
  const r=run([0,0],20,1);
  assert.equal(r.floor.items[1].visits[0].start,20000);
  const a=actual([0,0]);
  const x=compare(r,a,0);
  assert.deepEqual(x.model,x.observed);
  assert.equal(x.model.peak,0);
  assert.deepEqual([x.maxUnderAt,x.maxOverAt,x.missedOverflowAt],[null,null,null]);
  a[1]={...a[1],intake:'UNKNOWN',bay:60000};
  assert.equal(compare(r,a,0),null);
});

test('Two priority and arrival-order ledgers reconcile in Node and browser without modifying inputs',()=>{
  const plan=C.example(),base=C.run(plan),other=C.run({...plan,priority:true},base.floor.rows,{distance:5});
  const a=other.floor.items.map(i=>({ref:i.ref,intake:i.visits[0]?.entered??null,bay:'UNKNOWN'}));
  const before=structuredClone(a),x=compare(base,a,100);
  assert.deepEqual(x.model,measured(base,100));
  assert.deepEqual(x.observed,measured(other,100));
  const context={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/replay-queue.js'),'utf8'),context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.ShiftReplayQueue.compare(base,a,100))),x);
  assert.deepEqual(a,before);
});

test('Reject malformed times, mismatched references and inconsistent model summaries without exposing data',()=>{
  const r=run([10,20]),a=actual([10,20]);
  for(const bad of [-1,1.5,'1',NaN])assert.throws(()=>compare(r,a,bad),/spaces/);
  for(const bad of [a.slice(1),a.slice().reverse(),...[-1,19,20.2,end+1,NaN,undefined,'20'].map(t=>actual([10,t]))])
    assert.throws(()=>compare(r,bad,0),e=>!e.message.includes('Private-'));
  r.floor.summary.outside++;
  assert.throws(()=>compare(r,a,0),/summary/);
  r.floor.items[0].visits[0].entered=0;
  assert.throws(()=>compare(r,a,0),/admission/);
});
