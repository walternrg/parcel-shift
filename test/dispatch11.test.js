'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../kit/fulfillment.js');
const D=require('../kit/dispatch.js');
const {page,upload}=require('./browser9.js');
const min=60000;
function ledger(result){
  const {totals:t,orders,legs}=result;
  assert.equal(t.orders,orders.length);
  for(const key of ['onTime','late','unfinished','stranded'])
    assert.equal(t[key],orders.filter(o=>o.status===key).length);
  for(const leg of legs){
    assert.equal(leg.loaded,orders.filter(o=>o.leg===leg.id).length);
    assert.equal(leg.denied,orders.filter(o=>o[leg.id]==='slots').length);
    assert.equal(leg.missedCutoff,orders.filter(o=>o[leg.id]==='missedCutoff').length);
    assert(leg.loaded<=leg.capacity);
    for(const o of orders)if(o.leg===leg.id){
      assert(o.ready!==null&&o.ready<=leg.closeMs);
      assert.equal(o.arrival,leg.arrivalMs);
      assert.equal(o.arrival<=o.promise,o.status==='onTime');
    }
  }
  assert.equal(t.rolled,orders.filter(o=>o.leg==='relief').length);
  assert.equal(t.packed+t.unfinished,t.orders);
}

test('reconcile packing events, rollovers, stranding and real winners and losers for each schedule',()=>{
  const run=F.run(F.demo()),before=structuredClone(run);
  const pair=D.compare(run,{}, {depart:65});
  const {reference:r,proposal:q}=pair;
  ledger(r);ledger(q);
  assert.deepEqual(r.totals,{orders:270,packed:270,unfinished:0,primary:118,rolled:135,stranded:17,onTime:154,late:99});
  assert.deepEqual([q.totals.onTime,q.totals.stranded,pair.gained,pair.lost],[184,0,34,4]);
  assert.deepEqual(pair.lostIds,['O027','O028','O052','O054']);
  assert.equal(pair.gainedIds[0],'O118');
  assert.deepEqual(r.orders.map(o=>[o.id,o.ready,o.warehouseStatus]),run.orders.map(o=>[o.id,o.end,o.status]));
  assert.equal(r.orders.find(o=>o.id==='O118').primary,'missedCutoff');
  assert.equal(q.orders.find(o=>o.id==='O118').primary,'loaded');
  assert.equal(r.orders.find(o=>o.id==='O270').relief,'slots');
  assert.equal(q.orders.find(o=>o.id==='O270').leg,'relief');
  assert.deepEqual(D.sweep(run).map(p=>p.onTime),[139,138,144,154,184,173,152]);
  assert.equal(D.csv(q).trim().split('\n').length,271);
  assert.deepEqual(run,before);
});

test('a single millisecond decides a booking and an arrival, unfinished orders never compete',()=>{
  const data={end:20*min,orders:[
    {id:'B',at:0,due:11*min,end:10*min,status:'onTime'},
    {id:'A',at:0,due:11*min,end:10*min,status:'onTime'},
    {id:'D',at:0,due:15*min-1,end:10*min+1,status:'onTime'},
    {id:'U',at:0,due:10*min,end:null,status:'short'}
  ]};
  const plan={depart:11,cutoff:1,minutes:1,capacity:1,reliefDepart:15,reliefCapacity:2,promiseMinutes:1};
  const r=D.run(data,plan);
  ledger(r);
  assert.deepEqual(r.orders.map(o=>[o.id,o.primary,o.relief,o.status]),[
    ['B','slots','loaded','late'],['A','loaded',null,'onTime'],['D','missedCutoff','loaded','late'],['U',null,null,'unfinished']
  ]);
  assert.equal(r.orders[1].arrival,r.orders[1].promise);
  assert.equal(r.orders[2].arrival-r.orders[2].promise,1);
  const noRelief=D.run(data,{...plan,reliefCapacity:0});
  ledger(noRelief);
  assert.equal(noRelief.legs.length,1);
  assert.equal(noRelief.totals.stranded,2);
  assert.deepEqual(D.sweep(data,plan).map(x=>x.depart),[1,6,11]);
});

test('a real stock shortage stays unfinished through both bookings',()=>{
  const cfg=F.demo();
  cfg.receipts=[];
  for(const b of cfg.bins)b.stock=0;
  const run=F.run(cfg),r=D.run(run);
  ledger(r);
  assert.equal(r.totals.packed,0);
  assert.equal(r.totals.unfinished,run.orders.length);
  assert(r.orders.every(o=>o.warehouseStatus==='short'&&o.ready===null&&o.arrival===null));
  assert(r.legs.every(t=>t.loaded+t.denied+t.missedCutoff===0));
});

test('invalid schedules, clock data, and comparison changes to the promise are rejected',()=>{
  const run=F.run(F.demo());
  for(const bad of [{depart:1,cutoff:2},{capacity:0},{minutes:0},{minutes:1.2},{reliefDepart:60},
    {reliefCapacity:-1},{depart:43201},{promiseMinutes:NaN},{promise:0},null,[]])
    assert.throws(()=>D.run(run,bad),RangeError);
  assert.throws(()=>D.compare(run,{}, {promiseMinutes:64}),/promise/);
  run.orders[0].end=run.end+1;
  assert.throws(()=>D.run(run),/completion/);
  run.orders[0].id=run.orders[1].id;
  run.orders[0].end=null;
  assert.throws(()=>D.run(run),/unique/);
});

test('dispatch browser preview, order ledger, export, plan upload and editing share the same data',async()=>{
  const h=page(false,{location:{hash:'#dispatch'}});
  const run=F.run(F.demo());
  assert.match(h.el('dsPreview').textContent,/184 on time · 0 stranded · 34 gained · 4 lost/);
  assert.match(h.el('dsRows').textContent,/O270/);
  h.click('dsSave');
  const ref=h.downloads.at(-1);
  assert.deepEqual(JSON.parse(await ref.text()),D.run(run).plan);
  h.click('dsApply');
  assert.match(h.el('body').textContent,/34 gained · 4 lost · \+30 net/);
  assert.match(h.el('dsRows').textContent,/O027/);
  h.change('dsOrder','O118');h.click('dsFind');
  assert.match(h.el('dsRows').textContent,/O118Gained/);
  h.change('dsFilter','gained');h.click('dsNext');
  assert.match(h.el('dsRows').textContent,/O270/);
  h.click('dsCsv');
  assert.equal(await h.downloads.at(-1).text(),D.csv(D.run(run,{depart:65})));
  h.click('dsEdit');h.change('ds-cutoff','70');h.click('dsRun');
  assert.match(h.el('error').textContent,/Cutoff lead/);
  await upload(h,'dsImport',ref);
  h.click('dsRun');
  assert.equal(h.el('error').textContent,'');
  assert.equal(h.find('dsReset'),null);
  h.click('dsEdit');h.change('ds-reliefCapacity','0');h.click('dsRun');
  h.click('dsCsv');
  assert.equal(await h.downloads.at(-1).text(),D.csv(D.run(run,{reliefCapacity:0})));
});
