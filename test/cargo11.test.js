'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const N=require('../kit/network.js');
const {page}=require('./browser9.js');

test('seven empty slots can coexist with full weight and volume',()=>{
  const p=N.cargo();
  assert.deepEqual(p,require('../examples/cargo.json'));
  assert.deepEqual(N.normalize(N.normalize(p)),N.normalize(p));
  const r=N.run(p,{traceId:5,manifestLeg:'Van'});
  const [van,relief]=r.legs;
  assert.deepEqual([van.loaded,van.capacity,van.loadedGrams,van.loadedCm3],[5,12,100000,1000000]);
  assert.deepEqual(van.deniedBy,{slots:0,weight:1,volume:1,both:1});
  assert.deepEqual(r.manifest.map(m=>m.decision),['loaded','loaded','weight','volume','both','loaded','loaded','loaded']);
  assert.deepEqual(r.manifest.slice(1,5).map(m=>m.gramsLeft),[30000,30000,30000,30000]);
  assert.deepEqual([relief.loaded,relief.denied,relief.loadedGrams,relief.loadedCm3],[3,0,90000,1120000]);
  assert.deepEqual(r.parcels.map(p=>p.status),['onTime','onTime','late','late','late','onTime','onTime','onTime']);
  assert.equal(r.parcels[4].trace.find(e=>e.event==='full').reason,'both');
  assert.equal(r.parcels[4].trace.find(e=>e.event==='booked').leg,'Relief');
  assert.equal(r.parcels[7].volumeCm3,100000);
  assert.deepEqual(N.run(p,{manifestLeg:'Relief'}).manifest.map(m=>m.id),[3,4,5]);
  const bigger=N.cargo();
  Object.assign(bigger.legs[0],{maxWeightGrams:190000,maxVolumeCm3:2120000});
  const {proposal,gained,lost}=N.compare(p,bigger);
  assert.deepEqual([proposal.totals.onTime,gained,lost],[8,3,0]);
  assert.equal(N.csv(r).trim().split('\n').every(row=>row.split(',').length===8),true);
  assert.deepEqual(p,N.cargo());
});

test('generated demand carries measurements across hubs, with optional independent limits',()=>{
  const p=N.cargo();
  p.hubs.push({id:'Final',project:'minimal'});
  p.services=[{id:'One',route:['Hub','Depot','Final'],due:110,volume:3,weightGrams:20}];
  p.legs=[{id:'A',from:'Hub',to:'Depot',depart:15,minutes:1,capacity:4},
          {id:'B',from:'Depot',to:'Final',depart:25,minutes:1,capacity:4,maxWeightGrams:59}];
  const r=N.run(p,{manifestLeg:'B'});
  assert.deepEqual(r.legs.map(t=>[t.loaded,t.loadedGrams,t.loadedCm3]),[[3,60,null],[2,40,null]]);
  assert.deepEqual([r.totals.onTime,r.totals.noConnection],[2,1]);
  assert.equal(r.legs[1].deniedBy.weight,1);
  assert.deepEqual(r.manifest.map(m=>m.gramsLeft),[39,19,19]);
  delete p.legs[1].maxWeightGrams;
  delete p.services[0].weightGrams;
  assert(!('deniedBy' in N.run(p).legs[0]));
  p.legs[1].maxVolumeCm3=59;
  p.services[0].volumeCm3=20;
  assert.equal(N.run(p).legs[1].deniedBy.volume,1);
});

test('priority is stable, oversized freight retries, and a slot denial is counted once',()=>{
  const p=N.cargo();
  p.services=[30,100,20,10].map((weightGrams,i)=>({
    id:'Class'+i,route:['Hub','Depot'],due:60,priority:[2,1,0,3][i],weightGrams,
    volumeCm3:10,feed:[{kind:'regular',at:i*30000}]}));
  for(const t of p.legs)Object.assign(t,{maxWeightGrams:50,capacity:2});
  const r=N.run(p,{manifestLeg:'Van',traceId:2});
  assert.deepEqual(r.manifest.map(m=>[m.id,m.decision]),[[3,'loaded'],[2,'weight'],[1,'loaded'],[4,'slots']]);
  assert.deepEqual([r.legs[0].denied,r.legs[1].denied,r.totals.noConnection],[2,1,1]);
  assert.deepEqual(r.parcels[1].trace.filter(e=>e.event==='full').map(e=>e.reason),['weight','weight']);
  assert.equal(r.parcels[1].status,'noConnection');
});

test('missed cutoffs do not consume space, and cancelled trips never acquire manifests',()=>{
  const p=N.cargo();
  p.legs[0].cutoff=19;
  const r=N.run(p,{manifestLeg:'Van'});
  assert.equal(r.legs[0].denied,0);
  assert.equal(r.manifest.filter(m=>m.decision==='missedCutoff').length,6);
  assert.match(N.manifest(p,'Van'),/Van,3,Express,regular,\d+,40000,20000,missedCutoff,10,30000,400000,/);
  p.legs[0].cancelled=true;
  assert.equal(N.run(p).legs[0].loaded,0);
  for(const id of ['Van','missing',undefined])assert.throws(()=>N.manifest(p,id),/departure in service/);
});

test('validate physical demand even on fallback legs and compare effective dimensions',()=>{
  for(const key of ['weightGrams','volumeCm3']){
    const p=N.cargo();
    for(const value of [0,-1,0.1,NaN,null,'20',1e9+1]){
      p.services[0].feed[0][key]=value;
      assert.throws(()=>N.normalize(p),new RegExp(key));
    }
    const q=N.cargo();
    delete q.services[0][key];
    q.legs[1].cancelled=true;
    delete q.legs[0][key==='weightGrams'?'maxWeightGrams':'maxVolumeCm3'];
    assert.throws(()=>N.run(q),/row 7/);
    const next=N.cargo();
    next.services[0].feed[0][key]++;
    assert.throws(()=>N.compare(N.cargo(),next),/parcel demand/);
    next.services[0].feed[0][key]--;
    next.services[0].feed[6][key]=next.services[0][key];
    assert.equal(N.compare(N.cargo(),next).gained,0);
  }
  for(const key of ['maxWeightGrams','maxVolumeCm3']){
    const p=N.cargo();
    p.legs[1][key]=1e14+1;
    assert.throws(()=>N.normalize(p),new RegExp(key));
  }
});

test('browser cargo example, manifest, trace and limits reconcile with the model',async()=>{
  const h=page(false,{setTimeout(){return 1;}});
  h.click('networkStudy');h.click('cargoCase');
  assert.match(h.el('body').textContent,/Weight and volume · 1/);
  assert.doesNotMatch(h.el('body').textContent,/Miami/);
  h.click('manifest-Van');
  assert.match(h.el('manifestRows').textContent,/Weight and volume/);
  h.click('manifestCsv');
  assert.equal(await h.downloads.at(-1).text(),N.manifest(N.cargo(),'Van'));
  h.click('inspectParcel-3');
  assert.match(h.el('body').textContent,/Denied · Weight/);
  h.click('goNet');h.click('largerVan');
  assert.match(h.el('body').textContent,/3 gained · 0 lost/);
  h.click('resetNet');h.click('payload-Van');
  h.change('maxKg','190.00001');h.click('saveTrip');
  assert.match(h.el('error').textContent,/decimal places/);
  h.change('maxKg','190.001');h.change('maxCube','2.120001');h.click('saveTrip');h.click('netSave');
  const updated=JSON.parse(await h.downloads.at(-1).text());
  assert.deepEqual([updated.legs[0].maxWeightGrams,updated.legs[0].maxVolumeCm3],[190001,2120001]);
  h.click('editLeg-Van');h.change('maxKg','');h.change('maxCube','');h.click('saveTrip');h.click('netSave');
  const uncapped=JSON.parse(await h.downloads.at(-1).text());
  assert(!('maxWeightGrams' in uncapped.legs[0]));
  assert(!('maxVolumeCm3' in uncapped.legs[0]));
});
