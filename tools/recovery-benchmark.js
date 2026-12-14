#!/usr/bin/env node
'use strict';

// Independent accounting for one finite case. The four candidate timetables
// are constructed here directly, then simulated by the common network engine.
// No optimizer-produced project or decision metric supplies the expected value.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const N=require('../kit/network.js');
const I=require('../kit/international.js');
const R=require('../kit/recovery.js');
const fixture=require('../examples/international.json');
const sha=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const ids=[764,1978];
const sum=(rows,field)=>rows.reduce((s,r)=>s+r[field],0);

function scenario(hold=0,relief=false){
  const n=structuredClone(fixture),early=n.legs.find(t=>t.id==='Early');
  assert.equal(early.depart,1335);
  if(relief)n.legs.push({id:'Relief',from:'MAD',to:'BCN',depart:1355,
    cutoff:15,minutes:70,capacity:400,unload:60,delay:0});
  early.depart+=hold;
  return n;
}

function checkLedger(cfg,out){
  const services=new Map(cfg.services.map(s=>[s.id,s]));
  const counts=new Map(cfg.services.map(s=>[s.id,0]));
  assert.equal(out.parcels.length,4040);
  assert.equal(out.totals.offered,out.parcels.length);
  for(const [index,p] of out.parcels.entries()){
    const s=services.get(p.service);
    assert.equal(p.id,index+1);
    assert.equal(p.hub,s.route.at(-1));
    assert(p.start>=s.first*60000&&p.start<s.last*60000);
    assert.equal(p.due,s.due*60000);
    assert(Number.isSafeInteger(p.end)&&p.end>=p.start);
    assert.equal(p.status,p.end<=p.due?'onTime':'late');
    if(p.status==='onTime')counts.set(s.id,counts.get(s.id)+1);
  }
  assert.equal(out.services.length,services.size);
  for(const row of out.services){
    assert.equal(row.offered,services.get(row.id).volume);
    assert.equal(row.onTime,counts.get(row.id));
    assert.equal(row.late,row.offered-row.onTime);
  }
  assert.equal(out.totals.onTime,sum(out.services,'onTime'));
  assert.equal(out.totals.late,sum(out.services,'late'));
  assert.equal(out.totals.onTime+out.totals.late,4040);
  for(const h of out.hubs){
    const visits=sum(cfg.services.filter(s=>s.route.includes(h.id)),'volume');
    const ends=sum(cfg.services.filter(s=>s.route.at(-1)===h.id),'volume');
    assert.equal(h.arrivals,visits);
    assert.equal(h.final,ends);
    assert.equal(h.loaded,visits-ends);
    assert.equal(h.loaded,sum(out.legs.filter(t=>t.from===h.id),'loaded'));
  }
  for(const l of out.legs){
    assert(l.loaded>=0&&l.loaded<=l.capacity);
    assert(!l.denied||l.loaded===l.capacity);
  }
}

function auditChanges(base,out){
  const gained=[],lost=[];
  assert.equal(base.parcels.length,out.parcels.length);
  for(const [index,a] of base.parcels.entries()){
    const b=out.parcels[index];
    for(const k of ['id','service','kind','start','due'])assert.equal(a[k],b[k]);
    if(a.status==='onTime'&&b.status!=='onTime')lost.push(a.id);
    if(a.status!=='onTime'&&b.status==='onTime')gained.push(a.id);
  }
  assert.equal(out.totals.onTime,base.totals.onTime+gained.length-lost.length);
  return {gained,lost};
}

function witness(cfg,out,id){
  const {trace,...parcel}=N.run(cfg,{traceId:id}).parcels[id-1];
  assert.deepEqual(parcel,out.parcels[id-1]);
  const route=cfg.services.find(s=>s.id===parcel.service).route;
  const pick=event=>trace.filter(e=>e.event===event);
  const intake=pick('intake'),ready=pick('ready'),booked=pick('booked'),depart=pick('depart'),land=pick('land');
  assert.deepEqual(intake.map(e=>e.hub),route);
  assert.equal(booked.length,route.length-1);
  assert.equal(trace.at(-1).at,parcel.end);
  assert.equal(trace.at(-1).event,parcel.status);
  for(let i=1;i<trace.length;i++)assert(trace[i].at>=trace[i-1].at);
  for(const [i,e] of booked.entries()){
    const trip=cfg.legs.find(t=>t.id===e.leg);
    assert.equal(trip.from,route[i]);
    assert.equal(trip.to,route[i+1]);
    assert.equal(e.at,(trip.depart-trip.cutoff)*60000);
    assert(ready[i].at<=e.at);
    assert.equal(depart[i].leg,e.leg);
    assert.equal(land[i].leg,e.leg);
    assert.equal(depart[i].at,(trip.depart+trip.delay)*60000);
    assert.equal(land[i].at,depart[i].at+trip.minutes*60000);
    assert(intake[i+1].at<=land[i].at+trip.unload*60000);
  }
  const [hub,leg]=id===764?['MAD','Early']:['BCN','North'];
  const first=cfg.legs.find(t=>t.id===leg);
  const gapMs=ready.find(e=>e.hub===hub).at-(first.depart-first.cutoff)*60000;
  return {id,route:booked.map(e=>e.leg),status:parcel.status,firstCutoffGapMs:gapMs,
    endMinusPromiseMs:parcel.end-parcel.due,traceSha256:sha(trace)};
}

function study(){
  assert.deepEqual(I.demo(),fixture);
  const base=N.run(fixture),report=R.run(fixture,I.settings());
  const rows=[];
  for(const [id,hold,relief] of [['keep',0,false],['hold',15,false],['extra',0,true],['both',15,true]]){
    const candidate=scenario(hold,relief),out=N.run(candidate);
    checkLedger(candidate,out);
    const {gained,lost}=auditChanges(base,out);
    const cost=18*hold+(relief?1800:0);
    const value=(gained.length-lost.length)*12-cost;
    const eligible=cost<=2500&&!lost.length;
    const expected=report.plans.find(p=>p.id===id);
    assert.deepEqual(expected.network,N.normalize(candidate));
    assert.deepEqual(expected.gainedIds,gained);
    assert.deepEqual(expected.lostIds,lost);
    assert.deepEqual(expected.result.parcels,out.parcels);
    assert.deepEqual([expected.gained,expected.lost,expected.cost,expected.value,expected.eligible],
      [gained.length,lost.length,cost,value,eligible]);
    for(const s of expected.services){
      assert.equal(s.lost,lost.filter(i=>out.parcels[i-1].service===s.id).length);
      assert.equal(s.gained,gained.filter(i=>out.parcels[i-1].service===s.id).length);
    }
    const witnesses=ids.map(i=>witness(candidate,out,i));
    rows.push({id,onTime:out.totals.onTime,late:out.totals.late,gained:gained.length,lost:lost.length,cost,value,eligible,
      terminalSha256:sha(out.parcels.map(p=>[p.id,p.hub,p.status,p.end])),
      changesSha256:sha({gained,lost}),witnesses});
  }
  const best=rows.filter(r=>r.eligible).sort((a,b)=>b.value-a.value)[0];
  assert.equal(report.best.id,best.id);
  const holds=[];
  for(let minutes=1;minutes<=15;minutes++){
    const cfg=scenario(minutes),out=N.run(cfg);
    checkLedger(cfg,out);
    const {gained,lost}=auditChanges(base,out);
    holds.push([minutes,gained.length,lost.length,(gained.length-lost.length)*12-minutes*18]);
  }
  return {synthetic:true,orders:base.parcels.length,hubs:base.hubs.length,
    visits:sum(base.hubs,'arrivals'),demandSha256:sha(base.parcels.map(p=>[p.id,p.service,p.kind,p.start,p.due])),
    fixedPlans:rows,fixedChoice:best.id,holdColumns:['minutes','gained','lost','value'],holds};
}

if(require.main===module){
  const mode=process.argv[2];
  if(process.argv.length>3||![undefined,'--check'].includes(mode)){
    console.error('Usage: node tools/recovery-benchmark.js [--check]');
    process.exitCode=1;
  }else if(mode==='--check'){
    assert.deepEqual(study(),require('../results/recovery.json'));
    console.log('Matched 4,040 originals, four courier plans, eight parcel traces and 15 hold times.');
  }else console.log(JSON.stringify(study(),null,2));
}
module.exports={study,scenario};
