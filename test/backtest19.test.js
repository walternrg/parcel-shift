'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const B=require('../kit/backtest.js'),C=require('../kit/cart.js'),S=require('../kit/shift.js');
const I=require('../kit/replay-input.js');

// Closed-form fixture, without using the engine to produce observations.
// Three one-second tasks, one second to load, a four-metre trip at 1 m/s
// with one second each to accelerate and brake, then one second to unload.
// Bay completion is 10 s after release. The cart returns before the next row.
function settings(limits={}){
  const plan={...S.defaults('orders'),minutes:480,staff:[1,1,1,1],seconds:[1,1,1,1],
    outage:{station:'intake',start:0,duration:0}};
  const cart=C.normalize({distance:4,batch:1,speed:1,resistance:0,accel:1,load:1,unload:1});
  return {plan,cart,limits:{...B.defaults,minShifts:1,...limits}};
}
function files(...days){
  const manifest=[I.manifestHeader],observations=[];
  days.forEach((day,d)=>day.forEach((item,i)=>{
    const {at=60000*i,due=at+10000,intake=at,bay=at+10000,mass=2,review=0}=item;
    const pair='PrivateShift'+d+',PrivateRef'+i;
    const time=x=>typeof x==='number'?x/1000:x;
    manifest.push([pair,time(at),time(due),mass,600,400,300,review].join(','));
    observations.push([pair,time(intake),time(bay)].join(','));
  }));
  return [manifest.join('\n'),[I.observationHeader,...observations.reverse()].join('\n')];
}
const run=(limits,...days)=>B.run(settings(limits),...files(...days));
// Avoid printing the entire report (including any leaked identifiers) on failure.
const privateReport=r=>assert.ok(!/PrivateShift|PrivateRef|"(ref|rows|actual|outliers|largest|shift)"\s*:/.test(JSON.stringify(r)),
  'Private trace data found in the report');

test('The same daily total hides two swapped deadline outcomes one millisecond from the cutoffs',()=>{
  const day=[{bay:10001},{due:69999,bay:69999,review:1}];
  const r=run({},day),d=r.days[0];
  assert.equal(r.status,'mismatch');
  assert.deepEqual(r.failures,['wrong']);
  assert.deepEqual([r.total.modelOnTime,r.total.observedOnTime,r.total.falseOnTime,r.total.falseMiss,r.total.wrong],[1,1,1,1,2]);
  assert.deepEqual(r.matrix,[[0,1,0],[1,0,0],[0,0,0]]);
  assert.deepEqual(d.times,{biasMs:0,maeMs:1,p95Ms:1});
  assert.equal(d.groups.standard.falseOnTime,1);
  assert.equal(d.groups.exceptions.falseMiss,1);
  assert.deepEqual([r.total.paired,r.total.falseOpen,r.total.falseComplete],[2,0,0]);
  privateReport(r);
});

test('Every cell of predicted by observed is counted once even when service and completion errors overlap',()=>{
  const day=Array.from({length:9},(_,i)=>{
    const due=i*60000+(i>=3&&i<6?9999:10000);
    return {due,mass:i>=6?91:2,review:i%3===1?1:0,bay:[due,due+1,'OPEN'][i%3]};
  });
  const r=run({maxWrongBps:6666},day),d=r.days[0];
  assert.deepEqual(d.matrix,[[1,1,1],[1,1,1],[1,1,1]]);
  assert.deepEqual(r.total,{items:9,scored:9,wrong:6,falseOnTime:2,falseMiss:2,falseComplete:2,falseOpen:2,
    unknownIntake:0,unknownBay:0,modelOnTime:3,observedOnTime:3,paired:4});
  for(const k of Object.keys(r.total))assert.equal(d.groups.standard[k]+d.groups.exceptions[k],r.total[k]);
  assert.deepEqual(d.times,{biasMs:0,maeMs:.5,p95Ms:1});
  assert.deepEqual(r.failures,['wrong']);
  assert.equal(run({maxWrongBps:6667},day).status,'within');
  const lateToOpen=run({},[{}, {due:60001,bay:'OPEN'}]);
  assert.deepEqual([lateToOpen.total.falseComplete,lateToOpen.total.falseOnTime,lateToOpen.total.wrong],[1,0,1]);
});

test('P95 is nearest rank on joint completions, tests the exact limit and retains the sign of bias',()=>{
  const day=Array.from({length:20},()=>({}));
  day[0]={bay:9000,due:20000};day[1]={bay:75000,due:80000};
  const r=run({maxP95s:1},day);
  assert.equal(r.status,'within');
  assert.deepEqual(r.days[0].times,{p95Ms:1000,biasMs:-200,maeMs:300});
  day[0].bay=8999;
  const over=run({maxP95s:1},day);
  assert.equal(over.days[0].times.p95Ms,1001);
  assert.deepEqual(over.failures,['timing']);
  assert.equal(over.total.wrong,0);
  // An unpaired open item cannot change the percentile's denominator to 21.
  day.push({mass:91,bay:'OPEN'});
  assert.equal(run({maxP95s:1},day).days[0].times.p95Ms,1001);
});

test('A small day still fails when its one wrong prediction would disappear inside the pooled allowance',()=>{
  const normal=Array.from({length:100},()=>({}));
  const r=run({minShifts:3,maxWrongBps:50},normal,[{bay:10001}],normal);
  assert.ok(r.total.wrong*10000<r.total.scored*50);
  assert.equal(r.checks,3);
  assert.deepEqual(r.days.map(d=>d.status),['within','mismatch','within']);
  assert.deepEqual(r.matrix,[[200,1,0],[0,0,0],[0,0,0]]);
  assert.equal(r.status,'mismatch');
  const few=run({minShifts:3},normal,[{bay:10001}]);
  assert.equal(few.status,'incomplete');
  assert.deepEqual(few.gaps,['moreShifts']);
  assert.deepEqual(few.failures,['wrong']);
  const tie=run({maxWrongBps:50},[{bay:10001},...normal,...normal.slice(1)]);
  assert.equal(tie.total.scored,200);
  assert.equal(tie.status,'within');
  privateReport(r);
});

test('Unknown evidence never counts as agreement or zero timing error and known errors remain visible',()=>{
  const a=run({space:0},[{}, {intake:60001,bay:'UNKNOWN'}, {bay:130001}], [{intake:'UNKNOWN'}]);
  assert.equal(a.status,'incomplete');
  assert.equal(a.days[0].status,'incomplete');
  assert.deepEqual([a.total.items,a.total.scored,a.total.unknownIntake,a.total.unknownBay,a.total.paired],[4,3,1,1,3]);
  assert.deepEqual(a.matrix,[[2,1,0],[0,0,0],[0,0,0]]);
  assert.deepEqual(a.gaps.sort(),['missingBay','missingIntake']);
  assert.deepEqual(a.failures.sort(),['missedOverflow','wrong']);
  assert.deepEqual([a.queueDays,a.missedOverMs,a.days[1].queue],[1,1,null]);
  const open=run({},[{bay:'OPEN',mass:91}]);
  assert.equal(open.status,'incomplete');
  assert.deepEqual(open.gaps,['noPairs']);
  assert.deepEqual(open.days[0].times,{p95Ms:null,maeMs:null,biasMs:null});
  assert.equal(open.matrix[2][2],1);
  const unknown=run({},[{bay:'UNKNOWN'}]);
  assert.equal(unknown.total.scored,0);
  assert.equal(unknown.total.modelOnTime,0);
  assert.deepEqual(unknown.gaps.sort(),['missingBay','noPairs']);
  const denominator=run({maxWrongBps:4000},[{}, {bay:'UNKNOWN'}, {bay:130001}]);
  // One wrong of two known outcomes exceeds 40%. Dividing by three would hide it.
  assert.deepEqual(denominator.failures,['wrong']);
  assert.deepEqual(denominator.gaps,['missingBay']);
});

test('An overflow can be missed only at closing. A false alarm is counted separately.',()=>{
  const end=480*60000;
  const day=[{},{at:end-10000,due:end,bay:end},{at:end,due:end,intake:'OPEN',bay:'OPEN'}];
  const r=run({space:0,maxQueueError:1},day);
  assert.deepEqual([r.total.wrong,r.total.paired,r.total.modelOnTime],[0,2,2]);
  assert.deepEqual(r.failures,['missedOverflow']);
  assert.equal(r.missedOverMs,0);
  assert.equal(r.days[0].queue.missedOverflowAt,end);
  assert.equal(run({space:1,maxQueueError:1},day).status,'within');
  assert.deepEqual(run({space:1,maxQueueError:0},day).failures,['queueError']);
  const s=settings({space:0});
  s.plan.buffers[0]=0;
  const alarm=B.run(s,...files([{}, {at:0,due:60000,bay:30000}]));
  assert.deepEqual(alarm.failures,['falseOverflow']);
  assert.deepEqual([alarm.missedOverMs,alarm.falseOverMs],[0,1000]);
});

test('Progress and optional private traces cannot leak identifiers into the report or change the locked inputs',()=>{
  const original=settings(),before=structuredClone(original);
  const day=Array.from({length:10},(_,j)=>({bay:j*60000+11000}));
  const inputs=files(day,[{}]),traces=[];
  const g=B.study(original,...inputs,x=>traces.push(x));
  assert.deepEqual(g.next(),{done:false,value:{done:1,total:2}});
  assert.deepEqual(original,before);
  original.limits.maxWrongBps=10000;original.plan.seconds[0]=20;original.cart.load=30;
  assert.deepEqual(g.next(),{done:false,value:{done:2,total:2}});
  const end=g.next();
  assert.ok(end.done);
  const r=end.value;
  assert.deepEqual(r,B.run(before,...inputs));
  assert.equal(r.source,'import');
  assert.equal(traces.length,2);
  assert.equal(traces[0].shift,'PrivateShift0');
  assert.equal(traces[0].outliers.length,8);
  assert.equal(traces[0].largest.ref,'PrivateRef0');
  assert.equal(r.total.wrong,10);
  privateReport(r);
  const invalid=B.study(before,inputs[0],inputs[1].replace('PrivateShift1','Other'),()=>assert.fail('Incomplete import emitted a trace'));
  assert.throws(()=>invalid.next(),/unknown/);
});

test('Reject partial or out-of-bounds settings before scoring any arrival',()=>{
  const s=settings();
  for(const bad of [null,[],{}, {...s,private:1},{...s,plan:{}},{...s,cart:{}},{...s,limits:{}},
    {...s,cart:{...s.cart,pause:1,breakAt:s.plan.minutes}}])assert.throws(()=>B.normalize(bad));
  for(const [key,max] of Object.entries({minShifts:100,space:100000,maxWrongBps:10000,maxP95s:86400,maxQueueError:100000})){
    for(const wrong of [key==='minShifts'?0:-1,.5,max+1,'1',NaN])
      assert.throws(()=>B.normalize({...s,limits:{...s.limits,[key]:wrong}}));
    assert.equal(B.normalize({...s,limits:{...s.limits,[key]:max}}).limits[key],max);
  }
});

test('Three synthetic shifts include the hidden overflow despite perfect bay service on the first shift',()=>{
  const r=B.demo(),[day]=r.days;
  assert.equal(r.source,'synthetic');
  assert.equal(r.status,'mismatch');
  assert.deepEqual([r.checks,r.queueDays,r.total.items,r.total.scored],[3,3,6000,6000]);
  assert.deepEqual([day.summary.wrong,day.summary.modelOnTime,day.summary.observedOnTime],[0,2000,2000]);
  assert.deepEqual([day.queue.model.peak,day.queue.observed.peak,day.queue.missedOverMs],[134,162,593974]);
  assert.equal(day.times.p95Ms,336234);
  assert.ok(day.failures.includes('missedOverflow'));
  assert.deepEqual(r.matrix,[[5859,88,53],[0,0,0],[0,0,0]]);
  assert.equal(r.total.wrong,141);
  assert.equal(r.total.falseComplete,53);
  privateReport(r);
});
