#!/usr/bin/env node
'use strict';

// A fixed synthetic network. All times in the timetable are minutes from start.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const Network = require('../kit/network.js');

function floor(seed,laneGap) {
  const step = (id,y,servers,seconds,machine)=>({
    id,x:8,y,servers,seconds,machine,capacity:80,variation:20,routes:[{to:'out'}]
  });
  return {
    name:'Parcel sort',width:16,depth:11,minutes:840,seed,speed:4,laneGap,
    stations:[
      {id:'entry',type:'source',x:1,y:5,routes:[{to:'scan'}]},
      {id:'scan',x:4,y:5,servers:3,seconds:.8,machine:true,capacity:200,variation:15,
        routes:[{to:'manual',when:'flag'},{to:'large',when:'heavy'},{to:'sort'}]},
      step('manual',8,2,14,false),step('large',2,4,18,false),step('sort',5,3,.85,true),
      {id:'out',type:'sink',x:14,y:5}
    ]
  };
}

const modes = ['scheduled','delayed','rescheduled'];
function scenario(mode = 'scheduled') {
  assert(modes.includes(mode),'Choose scheduled, delayed or rescheduled.');
  const hubs = ['East','West','Central','Depot'].map((id,i)=>({
    id,open:[0,0,140,300][i],project:floor(4100+i,i<2 ? 0 : .25)
  }));
  const services = [];
  for (const [origin,first] of [['East',0],['West',30]]) {
    for (const priority of [0,1]) {
      services.push({
        id:origin+(priority?'Standard':'Express'),route:[origin,'Central','Depot'],
        volume:priority?35000:15000,first,last:first+600,priority,due:priority?930:880,
        seed:5100+services.length,flagPct:3,heavyPct:5
      });
    }
  }
  const legs = [];
  for (let i=0;i<20;i++) {
    const from = i%2?'West':'East';
    legs.push({id:from+(1+Math.floor(i/2)),from,to:'Central',depart:90+i*30,
      minutes:70,cutoff:10,unload:28,capacity:5000});
    legs.push({id:'Run'+(i+1),from:'Central',to:'Depot',depart:205+i*30,
      minutes:120,cutoff:10,unload:28,capacity:5000});
  }
  if (mode!=='scheduled') legs.find(t=>t.id==='West10').delay=20;
  if (mode==='rescheduled') legs.find(t=>t.id==='Run20').depart+=15;
  return {name:'Regional sort and transfer',start:'2026-01-12T00:00:00Z',hubs,services,legs};
}

const outcomes = ['onTime','late','noConnection','refused','unfinished','closed'];
const sum = (rows,key)=>rows.reduce((total,row)=>total+row[key],0);

// Recount terminal rows separately from the network's own counters. Verify
// both sides of each hub boundary from the timetable and the service routes.
function audit(cfg,result) {
  const {totals,hubs,services,legs,parcels} = result;
  const demand = createHash('sha256'), terminal = createHash('sha256');
  const grouped = new Map(cfg.services.map(s=>[s.id,{s,
    counts:Object.fromEntries(outcomes.map(k=>[k,0]))}]));
  assert.equal(parcels.length,100000);
  assert.equal(totals.offered,parcels.length);
  assert.equal(sum(cfg.services,'volume'),parcels.length);
  assert.equal(sum(services,'offered'),parcels.length);
  assert.equal(outcomes.reduce((n,key)=>n+totals[key],0),parcels.length);
  assert.equal(services.length,cfg.services.length);
  assert.equal(hubs.length,cfg.hubs.length);
  assert.deepEqual(new Set(services.map(s=>s.id)),new Set(grouped.keys()));
  assert.deepEqual(new Set(hubs.map(h=>h.id)),new Set(cfg.hubs.map(h=>h.id)));
  assert.deepEqual(legs.map(t=>t.id),cfg.legs.map(t=>t.id));
  for (const [i,p] of parcels.entries()) {
    const {s,counts} = grouped.get(p.service);
    assert.equal(p.id,i+1);
    assert(s.route.includes(p.hub));
    assert(Number.isSafeInteger(p.start) && Number.isSafeInteger(p.end) && p.end>=p.start);
    assert(p.start>=s.first*60000 && p.start<s.last*60000);
    assert.equal(p.due,s.due*60000);
    assert(outcomes.includes(p.status));
    if (p.status==='onTime' || p.status==='late') {
      assert.equal(p.hub,s.route.at(-1));
      assert.equal(p.status,p.end<=p.due?'onTime':'late');
    }
    counts[p.status]++;
    demand.update([p.id,p.service,p.kind,p.start,p.due].join(',')+'\n');
    terminal.update([p.id,p.status,p.hub,p.end].join(',')+'\n');
  }
  for (const row of services) {
    const {s,counts} = grouped.get(row.id);
    assert.equal(row.offered,s.volume);
    for (const status of outcomes) assert.equal(row[status],counts[status]);
  }
  for (const status of outcomes) assert.equal(sum(services,status),totals[status]);
  for (const h of hubs) {
    const sources = cfg.services.filter(s=>s.route[0]===h.id);
    assert.equal(h.arrivals,sum(sources,'volume')+sum(legs.filter(t=>t.to===h.id),'loaded'));
    assert.equal(h.loaded,sum(legs.filter(t=>t.from===h.id),'loaded'));
    assert.equal(h.arrivals,h.closed+h.refused+h.unfinished+h.handed);
    assert.equal(h.handed,h.loaded+h.noConnection+h.final);
  }
  for (const status of outcomes.slice(2)) assert.equal(sum(hubs,status),totals[status]);
  assert.equal(sum(hubs,'final'),totals.onTime+totals.late);
  for (const [i,t] of legs.entries()) {
    const l = cfg.legs[i];
    assert.equal(t.from,l.from);
    assert.equal(t.to,l.to);
    assert.equal(t.capacity,l.capacity);
    assert.equal(t.closeMs,(l.depart-l.cutoff)*60000);
    assert.equal(t.departMs,(l.depart+(l.delay||0))*60000);
    assert.equal(t.arrivalMs,t.departMs+l.minutes*60000);
    assert(Number.isInteger(t.loaded) && t.loaded>=0 && t.loaded<=l.capacity);
    assert(Number.isInteger(t.denied) && t.denied>=0);
    if (t.denied) assert.equal(t.loaded,l.capacity);
  }
  // At least one service must encounter allocation pressure.
  assert(legs.some(t=>t.denied>0));
  const visits = sum(hubs,'arrivals');
  assert.equal(visits,totals.offered+sum(legs,'loaded'));
  return {
    demand:demand.digest('hex'),
    report:{totals,visits,fullDepartures:legs.filter(t=>t.loaded===t.capacity).length,
      lastLoad:legs.find(t=>t.id==='Run20').loaded,
      terminalSha256:terminal.digest('hex')}
  };
}

function impact(before,after) {
  let gained=0,lost=0;
  for (const [i,p] of before.parcels.entries()) {
    const q = after.parcels[i];
    if (p.status==='onTime' && q.status!=='onTime') lost++;
    if (p.status!=='onTime' && q.status==='onTime') gained++;
  }
  assert.equal(gained-lost,after.totals.onTime-before.totals.onTime);
  return {gained,lost};
}

function study() {
  const plans = modes.map(scenario);
  const pair = Network.compare(plans[0],plans[1]);
  const recovered = Network.run(plans[2]);
  const [a,b,c] = [pair.reference,pair.proposal,recovered].map((r,i)=>audit(plans[i],r));
  assert.equal(a.demand,b.demand);
  assert.equal(a.demand,c.demand);
  const disruption = impact(pair.reference,pair.proposal);
  const recovery = impact(pair.proposal,recovered);
  assert.deepEqual(disruption,{gained:pair.gained,lost:pair.lost});
  assert.equal(a.report.visits,300000);
  assert.equal(a.report.fullDepartures,40);
  assert(b.report.totals.noConnection>0 && disruption.lost>0);
  assert.equal(c.report.totals.noConnection,0);
  assert(recovery.gained>recovery.lost);
  const {hubs,services,legs} = plans[0];
  return {
    synthetic:true,originals:a.report.totals.offered,hubs:hubs.length,
    services:services.length,departures:legs.length,
    demandSha256:a.demand,scheduled:a.report,
    delayed:{...b.report,versusScheduled:disruption},
    rescheduled:{...c.report,versusDelayed:recovery}
  };
}

function main(args) {
  const [mode,name] = args;
  if (mode==='--scenario' && args.length===2 && modes.includes(name)) {
    console.log(JSON.stringify(scenario(name),null,2));
    return;
  }
  if (args.length>1 || (mode!==undefined && !['--check','--time'].includes(mode))) {
    console.error('Usage: node tools/network-benchmark.js [--check | --time | --scenario scheduled|delayed|rescheduled]');
    process.exitCode=1;
    return;
  }
  const start = performance.now();
  const report = study();
  const elapsedMs = Math.round(performance.now()-start);
  if (mode==='--check') {
    assert.deepEqual(report,require('../results/network-benchmark.json'));
    console.log('Matched 100,000 originals across three schedules, including terminal times and IDs.');
  } else if (mode==='--time') {
    console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,
      schedules:3,originalsPerSchedule:report.originals,elapsedMs},null,2));
  } else console.log(JSON.stringify(report,null,2));
}
if (require.main===module) main(process.argv.slice(2));
module.exports={scenario,study};

