'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../kit/custody.js');

// A manifest with one independent body tag and its five pieces of proof.
function sample(){
  const p={id:'P1',body:'B1',route:'Gate1',due:500};
  const events=['capture','authorize','apply','verify','outlet'].map((type,i)=>({
    id:'Scan'+i,parcel:p.id,body:p.body,device:'D'+i,at:100*(i+1),type,
    ...[ {grams:520,photo:'ImgA'}, {route:p.route}, {revision:2,route:p.route},
      {revision:2,route:p.route,label:p.id}, {revision:2,route:p.route,label:p.id} ][i]
  }));
  return {version:1,parcels:[p],events};
}
const result=m=>C.run(m).parcels[0];
const extra=(type,fields={})=>({id:'Extra',parcel:'P1',body:'B1',device:'Other',at:600,type,...fields});

test('training log and all receipt prefixes reconcile each original exactly once',()=>{
  const m=C.demo(),untouched=structuredClone(m);
  assert.deepEqual(m,require('../examples/custody.json'));
  for(let i=0;i<=m.events.length;i++){
    const r=C.run(m,i),s=r.summary;
    assert.equal(s.events,i);
    assert.equal(s.parcels,s.confirmed+s.pending+s.held);
    assert.equal(s.confirmed,s.onTime+s.late);
    assert.equal(r.parcels.reduce((a,p)=>a+p.observations,0),i);
  }
  assert.deepEqual(C.run(m).summary,{parcels:8,events:41,confirmed:3,onTime:2,late:1,held:3,
    pending:2,duplicates:1,conflicts:1,outOfOrder:1,reworked:1});
  assert.deepEqual(m,untouched);
  assert.equal(C.trace(C.run(m),'PK-103').parcel.reasonCode,'route');
  assert.equal(C.trace(C.run(m),'PK-104').parcel.stage,'outlet');
  const corrected=C.correctionDemo();
  assert.deepEqual(corrected.events.slice(0,41),m.events);
  const r=C.run(corrected),t=C.trace(r,'PK-102');
  assert.equal(t.parcel.status,'onTime');assert.equal(t.parcel.revision,2);
  assert.equal(t.parcel.reworks,1);assert.equal(t.events[3].action,'held');
  assert.equal(r.summary.confirmed,4);
  assert.equal(C.csv(r).trimEnd().split('\n').length,9);
  assert.match(C.csv(r),/PK-102,BIN-22,Hill,90000,onTime,complete,onTime,2,85800,11,1/);
});

test('strict state transitions, independence and deadline equality',()=>{
  const m=sample();
  ['capture','authorize','apply','verify','outlet','complete'].forEach((stage,n)=>{
    const p=C.run(m,n).parcels[0];
    assert.equal(p.stage,stage);
    assert.equal(p.status,n===5?'onTime':'pending');
  });
  m.parcels[0].due--;
  assert.equal(result(m).status,'late');
  for(const [i,fields,code] of [
    [0,{body:'Other'},'body'],[1,{route:'Elsewhere'},'route'],[3,{device:'D2'},'independence'],
    [4,{device:'D2'},'independence'],[4,{device:'D3'},'independence'],[3,{label:'Other'},'identity'],
    [4,{label:'Other'},'identity'],[3,{revision:1},'revision'],[4,{revision:3},'revision'],
    [4,{route:'Elsewhere'},'route'],[2,{at:200},'ambiguous']
  ]){
    const x=sample();Object.assign(x.events[i],fields);
    const p=result(x);
    assert.equal(p.status,'held');assert.equal(p.reasonCode,code);
    assert.equal(p.completedAt,null);
  }
  for(let i=0;i<4;i++){
    const x=sample();x.events.splice(i,1);
    assert.equal(result(x).status,'held');
  }
});

test('exact retransmission deduplicates regardless of property order, a changed ID payload suspends both bodies',()=>{
  const m=sample(),e=m.events[4];
  m.events.push(Object.fromEntries(Object.entries(e).reverse()));
  const r=C.run(m);
  assert.equal(r.summary.duplicates,1);assert.equal(r.summary.confirmed,1);
  assert.equal(C.trace(r,'P1').events[5].duplicate,5);
  m.parcels.push({id:'P2',body:'B2',route:'Gate1',due:900});
  m.events.push({...e,parcel:'P2',label:'P2',body:'B2',at:700});
  const changed=C.run(m);
  assert.equal(changed.summary.conflicts,1);
  assert.equal(changed.summary.held,2);
  for(const p of changed.parcels){assert.equal(p.reasonCode,'conflict');assert(p.locked);}
  assert.equal(C.trace(changed,'P1').events[4].action,'conflict');
  assert.equal(C.trace(r,'P1').parcel.status,'onTime');
  const reissue=sample();reissue.events.push({...e,id:'FreshID',at:700});
  assert.equal(result(reissue).status,'held');
});

test('cross-parcel body, photo and label claims suspend both owners even without a direct scan',()=>{
  for(const [index,patch,reason] of [[0,{body:'B2'},'body'],[3,{label:'P2'},'collision'],[0,null,'photo']]){
    const m=sample();
    m.parcels.push({id:'P2',body:'B2',route:'Gate2',due:800});
    if(patch)Object.assign(m.events[index],patch);
    else m.events.push({...m.events[0],id:'New',body:'B2',parcel:'P2'});
    const r=C.run(m);
    assert.equal(r.summary.held,2);
    for(const p of r.parcels){assert(p.locked);assert.equal(p.reasonCode,reason);}
  }
});

test('late receipt can supply missing proof or withdraw confirmation without changing earlier snapshots',()=>{
  const m=C.demo();
  assert.equal(C.trace(C.run(m,24),'PK-105').parcel.status,'held');
  const t=C.trace(C.run(m,25),'PK-105');
  assert.equal(t.parcel.status,'late');
  assert.equal(t.parcel.completedAt-t.parcel.due,1);
  assert.equal(t.events[3].row,25);assert(t.events[3].delayed);
  assert.equal(t.events[4].row,24);
  assert.equal(C.trace(C.run(m,30),'PK-106').parcel.status,'onTime');
  assert.equal(C.trace(C.run(m,31),'PK-106').parcel.status,'held');
  const n=sample();n.events.push(extra('print',{revision:3}));
  assert.equal(result(n).status,'onTime');
  n.events.push(extra('revoke',{at:350,id:'R'}));
  const a=C.run(n);assert.equal(a.summary.confirmed,0);
  assert.equal(a.parcels[0].reasonCode,'revoked');
  const view=C.trace(a,'P1');
  view.events[0].at=0;view.parcel.status='onTime';
  assert.equal(C.trace(a,'P1').events[0].at,100);assert.equal(C.trace(a,'P1').parcel.status,'held');
});

test('an inspection must cite a failure, use another device and precede fresh checks on a higher revision',()=>{
  const original=sample();original.events[3].label='Unknown';
  original.events.push({...original.events[3],label:'P1',at:550,id:'Again'});
  assert.equal(result(original).reasonCode,'identity');
  for(const [after,device] of [['Again','Review'],['Scan3','D3']]){
    const m=structuredClone(original);m.events.push(extra('reset',{after,device}));
    assert.equal(result(m).reasonCode,'reset');
    assert.equal(result(m).failure,'Scan3');
    m.events.push(extra('reset',{id:'InvalidSwap',after:'Extra',device:'D3',at:650}));
    assert.equal(result(m).reworks,0);
  }
  original.events.push(extra('reset',{after:'Scan3'}));
  assert.equal(result(original).stage,'capture');
  assert.equal(result(original).highestApplied,2);
  const retry=sample().events.map(e=>({...e,id:'R'+e.id,at:e.at+600}));
  const stale=structuredClone(original);
  stale.events.push(...retry);
  assert.equal(result(stale).reasonCode,'photo');
  retry[0].photo='ImgB';original.events.push(...retry);
  assert.equal(result(original).reasonCode,'revision');
  for(const e of retry)if(e.revision)e.revision=3;
  assert.equal(result(original).status,'late');
  assert.equal(result(original).reworks,1);
});

test('reject malformed proofs, unexpected fields and invalid cutoffs without echoing private input',()=>{
  for(const bad of [null,{},[],{...sample(),version:'1'},{...sample(),parcels:[]},
    {...sample(),events:new Array(600001)},{...sample(),parcels:new Array(100001)}])assert.throws(()=>C.run(bad));
  for(const patch of [{grams:0},{grams:0.5},{at:1.25},{at:-1},{photo:''},{type:'toString'},
    {parcel:'SECRET'},{device:'=SECRET'},{device:'SECRET\n'},{id:'X'.repeat(33)},{note:'SECRET'}]){
    const m=sample();Object.assign(m.events[0],patch);
    assert.throws(()=>C.normalize(m),error=>!error.message.includes('SECRET'));
  }
  const m=sample();
  m.parcels.push({...m.parcels[0],id:'P2'});
  assert.throws(()=>C.normalize(m),/reuses/);
  for(const limit of [-1,1.2,null,6])assert.throws(()=>C.run(sample(),limit),RangeError);
  assert.throws(()=>C.trace(C.run(sample()),'absent'),/parcel ID/);
});

test('interleaved station batches preserve distinct bodies and independent decisions',()=>{
  const m={version:1,parcels:[],events:[]},one=sample();
  for(let i=0;i<3000;i++)m.parcels.push({...one.parcels[0],id:'P'+i,body:'B'+i});
  for(const e of one.events)for(const p of m.parcels){
    const row={...e,id:e.id+p.id,parcel:p.id,body:p.body};
    if(row.label)row.label=p.id;
    if(row.photo)row.photo+=p.id;
    m.events.push(row);
  }
  const r=C.run(m);
  assert.equal(r.summary.confirmed,3000);
  assert.equal(C.trace(r,'P2999').events[4].row,15000);
});
