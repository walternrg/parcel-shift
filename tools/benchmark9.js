#!/usr/bin/env node
'use strict';

// Keep deterministic results separate from the host's performance timings.
const assert=require('node:assert/strict');
const { performance }=require('node:perf_hooks');
const {createHash}=require('node:crypto');
const {Model}=require('../kit/engine.js');
const {preset}=require('../kit/config.js');
const {check}=require('../kit/check.js');

function run(config) {
  const outcomes=Buffer.alloc(config.volume),demand=createHash('sha256');
  let events=0,lastHandoffMs=0;
  const model=new Model(config,{onEvent(e) {
    events++;
    if(e.type==='offer') demand.update(e.id+','+e.at+','+e.kind+'\n');
    if(e.type==='handoff'||e.type==='refuse'){
      assert.equal(outcomes[e.id-1],0);
      outcomes[e.id-1]=e.type==='handoff'?1:2;
      if(e.type==='handoff')lastHandoffMs=e.at;
    }
  }});
  model.advance(model.end);
  const r=model.report();
  check(r);
  const {counts,meanFlowMs,totalMetres,stations,transfers}=r.summary;
  assert.equal(outcomes.filter(v=>v===1).length,counts.handed);
  assert.equal(outcomes.filter(v=>v===2).length,counts.refused);
  const outcomeDigest=createHash('sha256').update(outcomes).digest('hex');
  return {outcomes,demand:demand.digest('hex'),
    performance:{events,counts,lastHandoffMs,meanFlowMs,totalMetres,outcomeDigest,stations,transfers}};
}

function study() {
  const config=preset('sorter');
  const baseline=run(config);
  const sorter=config.stations.find(s=>s.id==='north');
  assert.equal(sorter.servers,2);
  sorter.servers=1;
  const changed=run(config);
  assert.equal(changed.demand,baseline.demand);
  let gained=0,lost=0;
  for(let i=0;i<config.volume;i++){
    const a=baseline.outcomes[i]===1,b=changed.outcomes[i]===1;
    if(!a&&b)gained++;
    if(a&&!b)lost++;
  }
  assert.equal(gained-lost,changed.performance.counts.handed-baseline.performance.counts.handed);
  return {preset:'sorter',seed:config.seed,minutes:config.minutes,volume:config.volume,
    demandDigest:baseline.demand,change:{station:'north',serversBefore:2,serversAfter:1},
    baseline:baseline.performance,changed:changed.performance,gained,lost};
}

function timing(repeats=5) {
  const config=preset('sorter');
  const measure=()=>{
    const t0=performance.now();
    const model=new Model(config);
    model.advance(model.end);
    const report=model.report();
    const t1=performance.now();
    check(report);
    const t2=performance.now();
    return {simulationMs:t1-t0,auditMs:t2-t1};
  };
  measure();
  const times=Array.from({length:repeats},measure);
  const median=k=>times.map(t=>t[k]).sort((a,b)=>a-b)[Math.floor(repeats/2)];
  const ms=median('simulationMs');
  return {node:process.version,platform:process.platform,arch:process.arch,
    volume:config.volume,minutes:config.minutes,warmups:1,repeats,
    medianSimulationMs:Math.round(ms*100)/100,medianAuditMs:Math.round(median('auditMs')*100)/100,
    simulatedOffersPerRealSecond:Math.round(config.volume*1000/ms)};
}

if(require.main===module){
  const mode=process.argv[2];
  if(mode==='--time')console.log(JSON.stringify(timing(),null,2));
  else if(mode==='--check'){
    const result=study();
    assert.deepEqual(result,require('../results/benchmark9.json'));
    console.log('Matched both 100,000-parcel forecasts, every station and link, demand and per-ID outcome checksums.');
  }else if(!mode)console.log(JSON.stringify(study(),null,2));
  else {console.error('Usage: node tools/benchmark9.js [--check|--time]');process.exitCode=1;}
}

module.exports={study,timing};

