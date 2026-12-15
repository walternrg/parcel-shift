'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {planSearch:D,cart:C,cartCheck:K,purchase:P,shiftExamples:E,replayInput:I}=require('..');
const demo=require('../examples/plan-search.json'),{execute}=require('../tools/plan-search.js');
const {page}=require('./browser9.js');
const item=(at=0,due=600000)=>({ref:'Private-1',at,due,mass:8,length:.62,width:.4,height:.32,review:false});
const day=(...rows)=>({rows});
function small(){
  const s=D.example(),p=s.trial.purchase;
  delete p.queue;
  Object.assign(p.plan,{staff:[1,1,1,2],benchHandling:false,automated:false,volume:2,
    outage:{station:'dispatch',start:100,duration:0}});
  Object.assign(s.trial,{slower:1.25,stop:0});
  return {...s,earliest:240,latest:240,react:false,drift:0,budget:0,minBps:10000};
}

test('All original requests miss at least one limit. Selection freezes the plan for the separate sample',()=>{
  const {selection:a,conditions:c,repeat:b}=demo;
  assert.deepEqual(JSON.parse(execute(['--example'])),D.example());
  assert.deepEqual(demo.settings,D.example());
  assert.deepEqual(D.samples().map(group=>group.map(x=>x.seed)),[a.seeds,b.seeds]);
  assert.deepEqual([a.shifts,a.offered,a.designs.length,c.length,a.checks,b.shifts,b.offered,b.checks],[6,12000,64,14,247,24,48000,168]);
  assert.equal(a.designs.filter(x=>x.originalTime&&x.failure).length,8);
  assert.deepEqual(a.qualified.map(i=>{
    const x=a.designs[i];assert.equal(x.tested,a.shifts*c.length);
    return [x.id,x.minute,x.worstCost];
  }),[['route',null,2975000],['both',null,5158333],['both',200,7383333]]);
  const x=b.designs[0];
  assert.deepEqual([demo.status,demo.best,b.designs.length,x.tested,x.id,x.minute,x.low.onTime,x.high.peak,x.failedShifts],
    ['sensitive',a.qualified[0],1,336,'route',null,1932,148,[]]);
  assert.equal(demo.edges.checks,96);
  assert.deepEqual(demo.edges.cases.map(e=>[e.start,e.request,e.low.onTime,e.high.peak,e.failedShifts.length]),
    [[179,240,1763,181,24],[180,180,1926,176,1],[240,240,1932,50,0],[241,240,1929,50,0]]);
  assert.ok(x.byCase.every(y=>y.onTime+y.late+y.unfinished===48000));
});
test('Direct uncached cart ledgers reproduce the paired comparison, including deadlines and request delay',()=>{
  const p=demo.settings.trial.purchase,t=demo.timing,d=demo.repeat.designs[0];
  assert.equal(d.low.shift,t.shift);
  const seed=demo.repeat.seeds[t.shift-1],rows=E.generate(p.plan.id,{...p.plan,seed});
  const {start,duration}=demo.conditions[t.scenario],{plan,cart}=P.scenario(p,d.id);
  plan.outage={...plan.outage,start,duration};
  const outcomes=[t.scheduled,t.selected].map(x=>{
    const r=C.run(plan,rows,{...cart,breakAt:x.request});
    assert.ok(K.check(r).ok);
    assert.equal(r.summary.onTime,x.onTime);
    assert.equal(r.floor.summary.peakOutside,x.peak);
    assert.equal(r.rest.start,x.actualMs);
    assert.equal(r.rest.end-r.rest.start,1800000);
    assert.equal(Math.max(...x.queue.series),x.peak);
    return r.items.map((o,j)=>o.end!==null&&o.end<=rows[j].due);
  });
  const [a,b]=outcomes;
  assert.deepEqual([t.gained,t.lost],[b.filter((v,i)=>v&&!a[i]).length,a.filter((v,i)=>v&&!b[i]).length]);
  assert.deepEqual([t.scheduled.onTime,t.selected.onTime,t.gained,t.lost],[1783,1932,149,0]);
});
test('Stop rule observes only starts in the authorized window. Schedule is included between grid points',()=>{
  const s={...small(),earliest:225,latest:250,step:10,react:true},d={minute:null};
  assert.deepEqual([null,0,224,225,231,250,255].map(t=>D.bell(d,s,t)),[250,250,250,225,231,250,250]);
  assert.equal(D.bell({minute:0},s,231),0);
  const r=D.run(s,[day(item())]),a=r.selection;
  assert.equal(r.status,'unchecked');
  assert.equal(r.conditions.length,1);
  assert.deepEqual(a.qualified.map(i=>a.designs[i].minute),[240,225,235,245,250,null]);
  assert.equal(a.checks,5);
  assert.ok(a.designs.filter(x=>x.upfront).every(x=>x.failure.reasons[0]==='budget'&&!x.tested));
  assert.equal(r.timing,null);
});
test('Holdout failures remain visible, run to completion and never trigger reselection. Manifests are snapshotted',()=>{
  const s=small(),first=[day(item())],other=[day(item(0,100)),day(item(500))];
  const g=D.study(s,first,other);assert.equal(g.next().done,false);
  other[0].rows[0].due=609000;s.minBps=1;
  let part;do{part=g.next();}while(!part.done);
  const r=part.value,x=r.repeat.designs[0];
  assert.equal(r.status,'failed');assert.equal(x.id,'keep');assert.equal(x.tested,2);
  assert.deepEqual(x.failedShifts,[1]);assert.equal(x.failure.reasons[0],'service');
  assert.equal(x.worstCost,undefined);assert.equal(r.settings.minBps,10000);
  assert.doesNotMatch(JSON.stringify(r),/Private-|"rows"|"ref"|"items"/);
});
test('A delayed break ending past cutoff disqualifies a plan even at 100% service',()=>{
  const s={...small(),earliest:450,latest:450};
  const r=D.run(s,[day(item(26960000,28800000))],[day(item())]);
  assert.equal(r.status,'no-fit');assert.equal(r.repeat,null);assert.equal(r.best,null);
  const f=r.selection.designs[0].failure;
  assert.equal(f.onTime,1);assert.deepEqual(f.reasons,['break']);assert.ok(f.endMs>28800000);
});
test('Compare exact rates, reject repeated demand even under new codes and preserve required service',()=>{
  const s=small(),pair=day(item(0,1),{...item(),ref:'Private-2'});
  assert.equal(D.run({...s,minBps:5000},[pair]).status,'unchecked');
  assert.equal(D.run({...s,minBps:5001},[pair]).status,'no-fit');
  const a=day(item()),b=day({...item(),ref:'Other'});
  assert.throws(()=>D.run(s,[a],[b]),/identical demand/);
  assert.throws(()=>D.run(s,[{seed:2}],[{seed:2}]),/distinct/);
  assert.throws(()=>D.run(s,[a],[{seed:1}]),/separate/);
  assert.throws(()=>D.run({...s,drift:101},[a]),/inside/);
  assert.throws(()=>D.run({...s,step:0},[a]),/window/);
  s.trial.purchase.cost.requireAll=true;
  assert.throws(()=>D.normalize({...s,minBps:9999}),/all-deadlines/);
  s.trial.purchase.cart.pause=0;
  assert.throws(()=>D.normalize(s),/break/);
});
test('Scoped physical cycles match the unshared model and do not leak mutable summaries',()=>{
  const p=D.example().trial.purchase,scope={},rows=[item()];
  const r=C.run(p.plan,rows,p.cart),a=C.run(p.plan,rows,p.cart,scope);
  assert.deepEqual(a.floor.profiles,r.floor.profiles);
  a.floor.profiles[0].summary.duration=0;
  const b=C.run(p.plan,rows,p.cart,scope);
  assert.deepEqual(b.floor.profiles,r.floor.profiles);
  assert.deepEqual(b.floor.clip(0).summary,r.floor.clip(0).summary);
  assert.deepEqual(b.summary,r.summary);
});
test('Offline search shows failure evidence, rejects duplicates, checks local shifts and cancels without stale output',{timeout:180000},async()=>{
  const h=page(false,{location:{hash:'#search'}}),{el,click}=h;
  const save=async()=>{click('psSave');return JSON.parse(await h.downloads.at(-1).text());};
  assert.equal(el('error').textContent,'');
  assert.match(el('psBody').textContent,/fails at the break window boundary/);
  assert.match(el('psBody').textContent,/24 of 24 shifts missed a limit/);
  assert.match(el('psBody').textContent,/149 newly on time/);
  click('psCell53');assert.match(el('psDetail').textContent,/45 spaces short/);
  assert.deepEqual(await save(),demo);
  click('psSetup');el('psStep').value=0;click('psNow');
  assert.match(el('error').textContent,/window/);assert.ok(el('psSave').hidden);
  const file=(name,at)=>new Blob([I.manifestHeader+'\n'+name+',Private-A,'+at+',600,8,620,400,320,0\n']);
  function set(at){
    click('psSetup');el('psEarly').value=240;el('psReact').value='no';el('psBudget').value=0;
    el('psFirst').files=[file('First',0)];el('psSecond').files=[file('Second',at)];
  }
  set(0);await click('psFiles');assert.match(el('error').textContent,/identical demand/);
  set(1);await click('psFiles');assert.equal(el('error').textContent,'');
  const result=await save();assert.equal(result.status,'passed');assert.equal(result.source,'manifest');
  assert.doesNotMatch(JSON.stringify(result),/Private-A|"rows"/);
  click('psSetup');const pending=click('psNow');click('psCancel');await pending;
  assert.ok(el('psSave').hidden);assert.ok(h.find('psFirst'));
  click('close');click('pcSearch');assert.equal(el('psReact').value,'no');
});
