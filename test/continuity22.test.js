'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {continuity:D,cart:C,cartCheck:K,shiftExamples:E}=require('..');
const demo=require('../examples/continuity.json');
function small(){
  const s=D.example();
  Object.assign(s.plan,{automated:false,benchHandling:false,staff:[1,1,1,2]});
  return {...s,routes:[{distance:12,setup:0},{distance:5,setup:100}],earliest:190,latest:195,
    fromExceptions:0,fromStage:0,minBps:10000};
}
function day(due=600000,at=0){
  return {rows:[{ref:'Private-X',at,due,mass:8,length:.62,width:.4,height:.32,review:false}]};
}

test('Active stop uses only observations so far, with restart taking precedence over a simultaneous request',()=>{
  const s=D.example();
  assert.deepEqual([0,1,2,3,4,20,35].map(t=>D.request(s,179,t,2)),[240,240,240,240,182,182,182]);
  assert.equal(D.request(s,179,35,2,'start'),240);
  assert.equal(D.request(s,180,35,2,'start'),182);
  assert.equal(D.request(s,190,35,2,'fixed'),240);
  assert.equal(D.request(s,190,35,2),192);
  assert.equal(D.request(s,239,35,2),240);
  assert.equal(D.request(s,241,35,0),240);
});

test('All layouts conserve internal waiting places, staffing, cart motion settings and the whole break',()=>{
  const s=D.example(),before=structuredClone(s),layouts=D.layouts(s);
  assert.equal(layouts.length,36);
  for(const d of layouts){
    const {plan,cart}=D.scenario(s,d,{start:179,duration:35,lag:2});
    assert.deepEqual(plan.buffers,[160+d.exceptions+d.staging,42,24-d.exceptions,36]);
    assert.equal(plan.buffers.reduce((n,x)=>n+x,cart.spaces),274);
    assert.deepEqual(plan.staff,s.plan.staff);
    assert.deepEqual(cart,{...s.cart,distance:d.distance,spaces:12-d.staging,breakAt:182});
    assert.equal(d.setup,s.routes.find(r=>r.distance===d.distance).setup+(d.staging+d.exceptions)*2500);
  }
  assert.deepEqual(s,before);
  for(const change of [{fromStage:11},{fromExceptions:25},{step:0},{lag:6},{rule:'future'},
    {latest:301},{stop:241},{routes:[s.routes[0],s.routes[0]]},{moveCost:Number.MAX_SAFE_INTEGER}]){
    assert.throws(()=>D.normalize({...s,...change}));
  }
});

test('Check every minute, response lag and duration, preserving an isolated nominal start and no stop',()=>{
  const s=small(),r=D.run(s,[day()],[day(610000)]);
  assert.equal(r.status,'passed');
  const expected=[189,190,191,192,193,194,195,196,200];
  assert.deepEqual(r.check.range,[189,196]);
  assert.deepEqual(r.check.minutes.map(x=>x.start),[...expected,null]);
  assert.deepEqual(r.check.lags,[0,1,2]);
  assert.deepEqual(r.check.durations,[35,18]);
  assert.equal(r.check.tested,expected.length*3*2+1);
  assert.equal(r.check.checks,2*(5*3+2+3)+1);
  assert.equal(r.earlier.start,180);
  assert.equal(r.check.latest.endMs-r.check.latest.actualMs,1800000);
  const fixed=D.schedule({...s,rule:'fixed',stop:18},true);
  assert.equal(fixed.cases.length,expected.length+1);
});

test('A lower setup price resolves a service tie. An untouched shift may fail even when the alternative would pass',()=>{
  const s=small(),a=[day()],b=[day(47000),day(610000)];
  const g=D.study(s,a,b);
  assert.equal(g.next().value.phase,'screen');
  b[0].rows[0].due=620000;s.routes[0].setup=900;
  let next;do{next=g.next();}while(!next.done);
  const r=next.value;
  assert.deepEqual(r.selection.ranked,[0,1]);
  assert.deepEqual([r.best,r.check.index,r.status,r.settings.routes[0].setup],[0,0,'failed',0]);
  assert.deepEqual(r.check.failedShifts,[1]);
  assert.equal(r.check.tested,2*r.check.cases);
  assert.deepEqual(r.check.first.reasons,['service']);
  assert.doesNotMatch(JSON.stringify(r),/Private-X|"rows"|"ref"/);
  const alt=D.run(s,a,[day(47000),day(610000)]);
  assert.equal(alt.best,1);assert.equal(alt.status,'passed');
  assert.throws(()=>D.run(s,a,[{rows:[{...a[0].rows[0],ref:'Other'}]}]),/identical demand/);
  assert.throws(()=>D.run(s,[{seed:2}],[{seed:2}]),/distinct/);
  assert.throws(()=>D.run(s,a,[{seed:2}]),/separate/);
});

test('Over-budget layouts never run. A break delayed past cutoff fails even when every item is timely',()=>{
  const s=small();s.routes=[s.routes[0]];
  const r=D.run({...s,budget:99,fromStage:4,moveCost:25},[day()]);
  assert.equal(r.status,'unchecked');assert.deepEqual(r.selection.ranked,[0]);
  const bad=r.selection.list[1];
  assert.equal(bad.tested,0);assert.deepEqual(bad.first.reasons,['budget']);
  s.plan.outage.station='intake';
  const late=D.run({...s,earliest:450,latest:450,stop:18,rule:'fixed'},[day(28800000,26931000)],[day()]);
  assert.equal(late.status,'no-fit');assert.equal(late.best,null);assert.equal(late.check,null);
  const f=late.selection.list[0].first;
  assert.equal(f.onTime,1);assert.deepEqual(f.reasons,['break']);
  assert.equal(f.endMs-f.actualMs,1800000);assert.ok(f.endMs>28800000);
});

test('The example discloses the earlier failure and recomputes worst held-out ledgers without cached cycles',()=>{
  const {settings:s,selection:a,check:b,earlier,paired}=demo,d=a.list[demo.best];
  assert.deepEqual(s,D.example());
  assert.deepEqual(D.samples().map(batch=>batch.map(x=>x.seed)),[a.seeds,b.seeds]);
  assert.deepEqual([a.ranked.length,d.distance,d.exceptions,d.staging,d.setup],[6,3,8,8,340000]);
  assert.deepEqual([b.index,b.tested,b.checks,b.high.peak,b.low.onTime,b.maxOpen],[d.index,9096,8856,154,1972,0]);
  assert.deepEqual(b.failedShifts,[]);
  assert.deepEqual([demo.status,earlier.start,earlier.high.peak,earlier.failedShifts.length],['sensitive',170,186,18]);
  for(const z of paired.stages){
    assert.equal(z.onTime+z.late+z.unfinished,b.offered);
    assert.equal(z.onTime,paired.stages[0].onTime+z.gained-z.lost);
  }
  for(const x of [b.high,b.low,b.exceptionLow,earlier.high]){
    const rows=E.generate(s.plan.id,{...s.plan,seed:b.seeds[x.shift-1]});
    const plan={...s.plan,buffers:[176,42,16,36],outage:{station:'dispatch',start:x.start,duration:x.duration}};
    const run=C.run(plan,rows,{...s.cart,distance:3,spaces:4,breakAt:Math.max(180,x.start)+x.lag});
    assert.ok(K.check(run).ok);
    assert.deepEqual([run.summary.onTime,run.floor.summary.peakOutside,run.rest.start,run.rest.end],
      [x.onTime,x.peak,x.actualMs,x.endMs]);
    const exceptions=rows.filter((row,j)=>run.floor.items[j].reason);
    const timely=run.items.filter((o,j)=>run.floor.items[j].reason&&o.end!==null&&o.end<=rows[j].due);
    assert.deepEqual([exceptions.length,timely.length],[x.exceptionCount,x.exceptionOnTime]);
  }
});

test('Independent rare overflow is bound to the selected study and reconstructs at event resolution',()=>{
  const audit=require('../examples/continuity-audit.json');
  assert.equal(audit.studyHash,require('node:crypto').createHash('sha256').update(JSON.stringify(demo)).digest('hex'));
  assert.equal(audit.index,demo.best);
  assert.deepEqual([audit.shifts,audit.failed,audit.arrivals,audit.checks],[1000,1,2000000,2000]);
  const point=audit.cases[0],day={seed:point.worst.seed},m={...point,...point.worst};
  const trace=D.trace(demo,m,day);
  assert.deepEqual([trace.onTime,trace.peak,trace.peakAt,trace.overMs],[1983,173,13246844,47740]);
  assert.equal(trace.lastOver-trace.firstOver,trace.overMs);
  assert.ok(trace.timeline.every(x=>x.waiting>=0&&x.waiting===x.arrived-x.admitted));
  assert.equal(trace.timeline.find(x=>x.waiting===173).at,trace.peakAt);
  assert.throws(()=>D.trace(demo,{...m,peak:170},day),/does not match/);
  assert.doesNotMatch(JSON.stringify(trace),/"ref"|"rows"|"items"/);
});
