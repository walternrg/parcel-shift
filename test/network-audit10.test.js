'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const N=require('../kit/network.js');
const {Model}=require('../kit/engine.js');
const {check}=require('../kit/check.js');

const minute=60000;
const row=(at,kind='regular')=>({at,kind});
const direct=()=>({
  width:16,depth:4,minutes:90,speed:1,
  stations:[{id:'gate',type:'source',x:0,y:0,routes:[{to:'end'}]},
    {id:'end',type:'sink',x:1,y:0}]
});
const hub=(id,project=direct(),open=0)=>({id,project,open});
const leg=(id,depart,capacity=10,options={})=>({id,from:'A',to:'B',minutes:1,depart,capacity,...options});
const service=(id,feed,options={})=>({id,feed,due:10,route:['A','B'],...options});
// Deliberately list hubs in reverse order. Labels span a DST transition.
const plan=(services,legs,hubs=[hub('B'),hub('A')])=>({
  version:1,name:'Transfer test',start:'2026-03-08T06:59:00Z',services,legs,hubs
});

function audit(r) {
  const terminal=['onTime','late','refused','closed','noConnection','unfinished'];
  function ledger(total,rows){
    assert.equal(total.offered,rows.length);
    for(const status of terminal)
      assert.equal(total[status],rows.filter(p=>p.status===status).length,status);
  }
  ledger(r.totals,r.parcels);
  for(const t of r.services)ledger(t,r.parcels.filter(p=>p.service===t.id));
  for(const [i,p] of r.parcels.entries()){
    assert.equal(p.id,i+1);
    assert(terminal.includes(p.status)&&Number.isSafeInteger(p.end)&&p.end>=p.start);
    if(p.status==='onTime')assert(p.end<=p.due);
    if(p.status==='late')assert(p.end>p.due);
    if(!p.trace)continue;
    assert.equal(p.trace[0].at,p.start);
    assert.equal(p.trace.at(-1).at,p.end);
    assert.equal(p.trace.at(-1).event,p.status);
    assert.equal(p.trace.at(-1).hub,p.hub);
    for(let j=1;j<p.trace.length;j++)assert(p.trace[j-1].at<=p.trace[j].at);
  }
  for(const h of r.hubs){
    const inbound=r.legs.filter(t=>t.to===h.id).reduce((a,t)=>a+t.loaded,0);
    const outbound=r.legs.filter(t=>t.from===h.id).reduce((a,t)=>a+t.loaded,0);
    const finals=r.parcels.filter(p=>p.hub===h.id);
    assert.equal(h.loaded,outbound);
    assert.equal(h.arrivals,finals.length+outbound);
    assert(h.arrivals>=inbound);
    assert.equal(h.handed,h.final+h.loaded+h.noConnection);
    assert.equal(h.arrivals,h.handed+h.closed+h.refused+h.unfinished);
    for(const k of ['closed','refused','unfinished','noConnection'])
      assert.equal(h[k],finals.filter(p=>p.status===k).length);
  }
  for(const t of r.legs){
    assert(t.loaded<=t.capacity&&t.loaded>=0);
    if(t.cancelled)assert.equal(t.loaded+t.denied,0);
  }
}

test('one batch exercises all six terminal outcomes with a single custody record per original',()=>{
  const feed=[row(0),row(0),row(0),row(4000),row(minute),row(minute+1)];
  const p=plan([service('metro',feed,{due:3})],[leg('run',1,2,{unload:1})],
    [hub('B'),hub('A',{...direct(),minutes:1,laneGap:2})]);
  const expected=['onTime','late','refused','noConnection','unfinished','closed'];
  for(let traceId=1;traceId<=feed.length;traceId++){
    const r=N.run(p,{traceId});
    audit(r);
    assert.deepEqual(r.parcels.map(x=>x.status),expected);
    assert.deepEqual(r.parcels.map(x=>x.end),[151000,181000,0,60000,60000,60001]);
    assert.deepEqual(r.parcels.filter(x=>x.trace).map(x=>x.id),[traceId]);
  }
});

test('late departure keeps the original cutoff and can miss a connection by one second',()=>{
  const p=plan([service('through',[row(59000),row(59001)],{route:['A','B','C']})],
    [leg('first',2,2,{cutoff:1,delay:4}),leg('second',7,2,{from:'B',to:'C',delay:1})],
    [hub('C'),hub('B'),hub('A')]);
  const base=N.run(p,{traceId:1});
  audit(base);
  assert.deepEqual(base.parcels.map(x=>[x.hub,x.end,x.status]),
    [['B',421000,'noConnection'],['A',60001,'noConnection']]);
  const tagged=base.parcels[0].trace;
  assert.deepEqual(tagged.map(e=>[e.event,e.at]),[
    ['inbound',59000],['intake',59000],['ready',60000],['booked',60000],
    ['depart',360000],['land',420000],['inbound',420000],['intake',420000],
    ['ready',421000],['noConnection',421000]
  ]);
  // The same physical departure time with a revised advertised time admits
  // the parcel. The one-millisecond miss at the first hub stays a miss.
  const revised=structuredClone(p);
  Object.assign(revised.legs[1],{depart:8,delay:0});
  const {gained,lost,proposal}=N.compare(p,revised);
  audit(proposal);
  assert.equal(base.legs[1].departMs,proposal.legs[1].departMs);
  assert.deepEqual([gained,lost],[1,0]);
  assert.deepEqual(proposal.parcels.map(x=>x.status),['onTime','noConnection']);
});

test('capacity respects priority then promise and counts repeated denials separately from lost IDs',()=>{
  const p=plan([service('ordinary',[row(0)],{priority:1,due:5}),
    service('fast',[row(250)],{priority:0,due:8}),service('faster',[row(500)],{priority:0,due:6})],
    [leg('last',3,1),leg('cancelled',1,3,{cancelled:true}),leg('first',2,1)]);
  const r=N.run(p,{traceId:1});
  audit(r);
  assert.deepEqual(r.legs.map(t=>[t.loaded,t.denied]),[[1,1],[0,0],[1,2]]);
  assert.deepEqual(r.parcels[0].trace.filter(e=>e.event==='full').map(e=>e.leg),['first','last']);
  assert.deepEqual(r.parcels.map(x=>x.end),[180000,241000,181000]);
  assert.equal(r.totals.noConnection,1);
  p.legs.forEach(t=>t.cancelled=true);
  const none=N.run(p,{keepHub:'B'});
  audit(none);
  assert.equal(none.totals.noConnection,3);
  assert.equal(none.hubProject,null);
});

test('cross-hub keys, local IDs and draw identity survive reversed arrival order and unloading',()=>{
  const b=direct();
  b.stations[0].routes=[{to:'desk'}];
  b.stations[1].x=2;
  b.stations.push({id:'desk',x:1,y:0,seconds:5,variation:70,servers:4,routes:[{to:'end'},{to:'exit'}]},
    {id:'exit',x:1,y:1,type:'sink'});
  const p=plan([service('regular',[row(0),row(1000)]),
    service('priority',[row(2000,'heavy'),row(3000,'flag')],{priority:0})],
    [leg('first',1,2,{unload:1}),leg('last',3,2)],[hub('B',b),hub('A')]);
  function resolve(input,order){
    const result=N.run(input,{traceId:3,keepHub:'B'});
    audit(result);
    const {hubProject:project,parcels}=result;
    assert.deepEqual(project.feed.map(x=>x.key),order);
    const intake=parcels[2].trace.find(e=>e.event==='intake'&&e.hub==='B');
    assert.equal(project.feed[intake.localId-1].key,3);
    const floor=new Model(project);
    floor.advance(floor.end);
    assert.equal(check(floor.report()).counts.handed,4);
    const draws=[];
    for(const [index,row] of project.feed.entries()){
      const original=parcels[row.key-1],events=floor.trace(index+1);
      assert.equal(original.kind,row.kind);
      assert.equal(original.end,events.at(-1).at);
      draws[row.key-1]=[events.find(e=>e.type==='start').duration,events.at(-1).station];
    }
    return draws;
  }
  const baseline=resolve(p,[3,4,1,2]);
  p.legs[0].delay=3;
  assert.deepEqual(resolve(p,[1,2,3,4]),baseline);
});

test('early arrivals wait for a local opening and the promise includes the last millisecond',()=>{
  const b=direct();
  b.stations[1].x=15;
  b.speed=.25;
  const p=plan([service('sameDay',[row(0)],{due:6})],[leg('first',1)],
    [{...hub('B',b,5),zone:'America/New_York'},hub('A')]);
  const before=structuredClone(p);
  const r=N.run(p,{traceId:1,keepHub:'B'});
  audit(r);
  assert.deepEqual(p,before);
  assert.deepEqual([r.name,r.start,r.version],[p.name,p.start,p.version]);
  assert.equal(r.hubs.find(h=>h.id==='B').early,1);
  assert.equal(r.hubProject.feed[0].at,0);
  assert.equal(r.parcels[0].end,6*minute);
  assert.equal(r.totals.onTime,1);
  assert.equal(N.csv(r).trim().split('\n')[1],'1,sameDay,regular,0,360000,onTime,B,360000');
  const proposal=structuredClone(p);
  proposal.hubs[0].project.speed=15000/60000.5;
  const comparison=N.compare(p,proposal);
  assert.equal(comparison.proposal.parcels[0].end,360001);
  assert.deepEqual([comparison.gained,comparison.lost],[0,1]);
  r.hubProject.stations[0].x=4;
  assert.deepEqual(p,before);
});

test('a later cutoff can swap beneficiaries while net on-time volume stays flat',()=>{
  const p=plan([service('first',[row(0)],{priority:1,due:6}),
    service('next',[row(3*minute)],{priority:0,due:10})],[leg('van',2,1)]);
  const frozen=structuredClone(p);
  const rows=N.sweep(p,'van');
  assert.deepEqual(p,frozen);
  assert.deepEqual(Array.from(N.steps(p,'van')),rows);
  assert.deepEqual(rows.map(row=>row.change),Array.from({length:10},(_,i)=>i*5));
  assert.deepEqual(rows.slice(0,3),[
    {change:0,onTime:1,gained:0,lost:0},
    {change:5,onTime:1,gained:1,lost:1},
    {change:10,onTime:0,gained:0,lost:1}
  ]);
  for(const r of rows){
    const q=structuredClone(p);
    q.legs[0].depart+=r.change;
    const x=N.compare(p,q);
    assert.deepEqual([r.onTime,r.gained,r.lost],[x.proposal.totals.onTime,x.gained,x.lost]);
  }
  p.legs[0].depart=43197;
  assert.deepEqual(N.sweep(p,'van').map(r=>r.change),[0]);
  p.legs[0].cancelled=true;
  assert.throws(()=>N.sweep(p,'van'));
});

test('the published Madrid example identifies the exact refusal and near-miss across two origins',()=>{
  const p=N.demo();
  const original=N.run(p,{traceId:946,keepHub:'MAD'});
  audit(original);
  const madrid=new Model(original.hubProject);
  madrid.advance(madrid.end);
  const local=original.parcels[945].trace.find(e=>e.hub==='MAD'&&e.event==='intake').localId;
  assert.equal(local,1177);
  assert.equal(madrid.config.feed[local-1].key,946);
  assert.equal(madrid.trace(local).at(-1).reason,'capacity');
  assert.equal(check(madrid.report()).counts.refused,93);
  assert.equal(original.totals.refused,93);
  p.legs.find(t=>t.id==='West').delay=75;
  const before=N.run(p,{traceId:764});
  const late=before.parcels[763],close=before.legs.find(t=>t.id==='Early').closeMs;
  const ready=late.trace.find(e=>e.hub==='MAD'&&e.event==='ready').at;
  assert.equal(ready-close,2663);
  assert.equal(late.end-late.due,2122417);
  p.legs.find(t=>t.id==='Early').depart+=15;
  const after=N.run(p,{traceId:764});
  const rescued=after.parcels[763];
  assert.equal(rescued.due-rescued.end,866890);
  assert.equal(rescued.trace.find(e=>e.hub==='MAD'&&e.event==='ready').at,ready);
  assert.deepEqual(rescued.trace.filter(e=>e.event==='booked').map(e=>e.leg),['West','Early']);
  assert.equal(after.services.find(s=>s.id==='Standard').onTime,800);
});

test('network comparison rejects changed input provenance, invalid routes and missing trace targets',()=>{
  const p=plan([service('a',[row(0),row(500)])],[leg('one',1)]);
  const edit=fn=>{const q=structuredClone(p);fn(q);return q;};
  for(const fn of [
    q=>q.start='2026-03-08T07:00:00Z',q=>q.services[0].id='other',
    q=>q.services[0].due++,q=>q.services[0].feed[1].at++,
    q=>q.services[0].feed[0].kind='flag',q=>q.services[0].feed.pop()
  ])assert.throws(()=>N.compare(p,edit(fn)));
  for(const fn of [
    q=>q.start='2026-02-29T00:00:00Z',q=>q.hubs[0].zone='NoSuchZone',
    q=>q.legs.push(leg('return',2,1,{from:'B',to:'A'})),q=>q.legs.push(leg('one',2)),
    q=>q.services[0].route=['A','C'],q=>q.services[0].feed.reverse(),
    q=>q.legs[0].capacity=0,q=>q.legs[0].cutoff=2,
    q=>q.hubs[0].project.feed=[row(0)],q=>q.services.push({id:'big',volume:99999,due:10,route:['A','B']})
  ])assert.throws(()=>N.normalize(edit(fn)));
  for(const opts of [{traceId:0},{traceId:3},{keepHub:'missing'}])assert.throws(()=>N.run(p,opts));
});

test('100,000 originals keep their identities through a 99,999-place departure',()=>{
  const p=plan([service('batch',undefined,{volume:99999}),service('rush',[row(0)],{priority:0})],
    [leg('trunk',1,99999)]);
  const r=N.run(p,{traceId:100000,keepHub:'B'});
  assert.equal(r.totals.offered,100000);
  assert.equal(r.totals.noConnection,1);
  assert.equal(r.totals.onTime,99999);
  assert.equal(r.parcels[99998].status,'noConnection');
  assert.equal(r.parcels[99999].status,'onTime');
  const local=r.parcels[99999].trace.find(e=>e.event==='intake'&&e.hub==='B').localId;
  assert.equal(local,99999);
  assert.equal(r.hubProject.feed[local-1].key,100000);
});
