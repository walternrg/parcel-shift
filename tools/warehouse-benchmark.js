#!/usr/bin/env node
'use strict';

const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {performance}=require('node:perf_hooks');
const F=require('../kit/fulfillment.js');

// A synthetic eight-hour shift at the input limits for orders and lines.
// All generated fields use integer arithmetic so the fixture travels with Node.
function scenario(){
  let z=7113;
  const next=n=>{
    z=(Math.imul(1664525,z)+1013904223)>>>0;
    return Math.floor(n*z/4294967296);
  };
  const bins=[],receipts=[],orders=[],breaks=[],obstacles=[];
  for(const x of [2,3,8,9,14,15,20,21,26,27]){
    for(const y of [3,4,5,6,7,10,11,12,13,14]){
      const i=bins.length,sku='B'+String(i+1).padStart(3,'0');
      bins.push({x,y,sku,capacity:800,stock:i%10===0?200:650});
      if(i%10===0)receipts.push({at:(205+i)*60000,sku,units:i===0?250:550});
      if(i===99)receipts.push({at:5*60000,sku,units:250});
    }
  }
  for(const x of [2,8,14,20,26])obstacles.push({x,y:8,w:2,h:1});
  for(const [role,count] of [['picker',32],['packer',8]]){
    for(let worker=1;worker<=count;worker++){
      breaks.push({worker,role,at:(195+(worker%4)*30)*60000,duration:30*60000});
    }
  }
  for(let i=0;i<10000;i++){
    // Five distinct items for each original. Each hourly wave arrives in 49 minutes.
    const at=Math.floor(i/1250)*3600000+next(49*60000);
    const items=new Set();
    while(items.size<5)items.add(next(bins.length));
    const lines=Array.from(items,j=>({sku:bins[j].sku,units:next(4)?1:2}));
    const due=Math.min(480*60000,at+(next(3)?60:30)*60000);
    orders.push({id:'W'+(10001+i),at,due,lines});
  }
  return {name:'Two rack banks',version:1,width:30,depth:17,depot:{x:14,y:1},bins,receipts,orders,breaks,
    obstacles,minutes:480,pickers:32,packers:8,speed:1.25,pickSeconds:6,packSeconds:22,
    batch:4,cartUnits:30,packCapacity:48};
}

function study(){
  const input=scenario();
  const r=F.run(input),s=r.summary;
  const demand=createHash('sha256'),outcomes=createHash('sha256'),work=createHash('sha256');
  let lines=0,shipped=0;
  const bySku=new Map(r.bins.map(b=>[b.sku,{issued:0,committed:0}]));
  for(const o of r.orders){
    lines+=o.lines.length;
    demand.update(JSON.stringify([o.id,o.at,o.due,o.lines])+'\n');
    outcomes.update(JSON.stringify([o.id,o.status,o.reservedAt,o.pickStart,o.batch,o.returnedAt,
      o.packReady,o.packStart,o.end,o.picker,o.packer])+'\n');
    for(const l of o.lines){
      const b=bySku.get(l.sku);
      if(o.reservedAt!==null)b.committed+=l.units;
      if(o.end!==null){b.issued+=l.units;shipped+=l.units;}
    }
    if(o.end!==null){
      assert.equal(o.status,o.end<=o.due?'onTime':'late');
      assert(o.at<=o.reservedAt&&o.reservedAt<=o.pickStart&&o.pickStart<=o.returnedAt&&
        o.returnedAt<=o.packReady&&o.packReady<=o.packStart&&o.packStart<o.end);
    }
  }
  const last=new Map();
  for(const t of r.tasks){
    const worker=t.role+t.worker;
    assert(t.start>=(last.get(worker)||0)&&t.start<t.end&&t.start<r.end);
    last.set(worker,t.end);
    work.update(JSON.stringify([worker,t.start,t.end,t.type,t.batch,t.ids,t.sku,t.units,t.path])+'\n');
  }
  assert.equal(lines,50000);
  assert.equal(s.orders,10000);
  assert.equal(s.unitsShipped,shipped);
  assert(s.handed>0&&s.unfinished>0&&s.pickerBreakMs>0&&s.packerBreakMs>0);
  assert.deepEqual(F.snapshot(r).bins,r.bins);
  let inProcess=0,available=0,reserved=0,opening=0;
  for(const b of r.bins){
    const ledger=bySku.get(b.sku);
    assert.equal(b.shipped,ledger.issued);
    assert.equal(b.reserved+b.inProcess+b.shipped,ledger.committed);
    assert.equal(b.initial+b.received,b.available+b.reserved+b.inProcess+b.shipped);
    inProcess+=b.inProcess;available+=b.available;reserved+=b.reserved;opening+=b.initial;
  }
  assert.equal(opening+s.unitsReceived,available+reserved+inProcess+shipped);
  const {orders,units,handed,onTime,late,unfinished,overdue,short,waiting,picking,held,packQueue,packing,
    shortAtRelease,batches,peakPackQueue,pickerHoldMs,pickerBreakMs,packerBreakMs,p95Ms}=s;
  return {synthetic:true,seed:7113,minutes:input.minutes,pickers:input.pickers,packers:input.packers,
    bins:r.bins.length,orders,lines,units,handed,onTime,late,unfinished,overdue,short,waiting,picking,
    held,packQueue,packing,shortAtRelease,batches,tasks:r.tasks.length,metres:Math.round(1000*s.metres)/1000,
    peakPackQueue,pickerHoldMs,pickerBreakMs,packerBreakMs,p95Ms,
    stock:{opening,received:s.unitsReceived,rejected:s.unitsRejected,available,reserved,inProcess,shipped},
    demandSha256:demand.digest('hex'),outcomesSha256:outcomes.digest('hex'),tasksSha256:work.digest('hex')};
}

if(require.main===module){
  const mode=process.argv[2];
  if(process.argv.length>3||![undefined,'--scenario','--check','--time'].includes(mode)){
    console.error('Usage: node tools/warehouse-benchmark.js [--scenario | --check | --time]');
    process.exitCode=1;
  }else if(mode==='--scenario')console.log(JSON.stringify(scenario()));
  else if(mode==='--time'){
    const input=scenario(),start=performance.now();
    const r=F.run(input),elapsedMs=Math.round(performance.now()-start);
    console.log(JSON.stringify({node:process.version,arch:process.arch,platform:process.platform,
      orders:r.summary.orders,tasks:r.tasks.length,elapsedMs},null,2));
  }else if(mode==='--check'){
    assert.deepEqual(study(),require('../results/warehouse.json'));
    console.log('Matched 10,000 orders and 50,000 lines, inventory balances, staff assignments and route checksums.');
  }else console.log(JSON.stringify(study(),null,2));
}
module.exports={scenario,study};
