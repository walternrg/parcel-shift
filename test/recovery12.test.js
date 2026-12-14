'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const N=require('../kit/network.js');
const R=require('../kit/recovery.js');

// Each floor takes exactly one second. Two delayed feeder originals are
// ready at 20:01, after the 19:00 close. A local original is ready at 00:01.
// Holding the connection to 35:00 misses the local original's 30:00 promise.
function fixture(){
  const project={minutes:120,speed:1,stations:[
    {id:'in',x:0,y:0,type:'source',routes:[{to:'out'}]},
    {id:'out',x:1,y:0,type:'sink'}
  ]};
  return {start:'2026-01-01T00:00:00Z',hubs:['A','B','C'].map(id=>({id,project})),
    services:[
      {id:'Feeder',route:['A','B','C'],volume:2,due:45,priority:1},
      {id:'Local',route:['B','C'],volume:1,due:30,priority:0}
    ],
    legs:[
      {id:'West',from:'A',to:'B',depart:5,minutes:5,delay:10,capacity:2},
      {id:'Early',from:'B',to:'C',depart:20,minutes:5,cutoff:1,capacity:3}
    ]};
}
const prices={holdPerMinute:0.1,extraCost:100,missCost:3,budget:10};
test('a net improvement cannot conceal a displaced protected service',()=>{
  const report=R.run(fixture(),prices),[keep,hold]=report.plans;
  assert.equal(keep.onTime,1);assert.equal(keep.stranded,2);
  assert.deepEqual(hold.gainedIds,[1,2]);assert.deepEqual(hold.lostIds,[3]);
  assert.equal(hold.net,1);assert.equal(hold.protectedLost,1);
  assert.equal(hold.completedGains,2);assert.equal(hold.completedLosses,0);
  assert.equal(hold.cost,1.5);assert.equal(hold.value,1.5);
  assert.equal(hold.delayed,1);assert.equal(hold.worstDelayMs,900000);
  assert.equal(hold.worstId,3);assert.equal(hold.eligible,false);
  assert.deepEqual(hold.services.map(s=>[s.id,s.before,s.onTime,s.gained,s.lost]),
    [['Feeder',0,2,2,0],['Local',1,0,0,1]]);
  assert.equal(report.best.id,'keep');
  assert.equal(R.run(fixture(),{...prices,maxLost:1}).best.id,'keep');
  assert.equal(R.run(fixture(),{...prices,protectPriority:-1}).best.id,'keep');
  const allowed={...prices,maxLost:1,protectPriority:-1};
  assert.equal(R.run(fixture(),allowed).best.id,'hold');
  assert.equal(R.run(fixture(),{...allowed,budget:1.49}).best.id,'keep');
  assert.equal(R.run(fixture(),{...allowed,budget:1.50}).best.id,'hold');
  assert.equal(R.run(fixture(),{...allowed,missCost:1.5}).best.id,'keep');
  assert.equal(R.run(fixture(),{...allowed,missCost:1.51}).best.id,'hold');
});
test('relief inherits physical constraints, retains independent clock and avoids ID collisions',()=>{
  const network=fixture();
  network.services.forEach(s=>{s.weightGrams=500;s.volumeCm3=1;});
  Object.assign(network.legs[1],{delay:2,maxWeightGrams:550,maxVolumeCm3:5});
  network.legs.push({...network.legs[1],id:'Relief',cancelled:true});
  const {plans,best}=R.run(network,{...prices,extraCost:1.99,extraSlots:50,extraAfter:5});
  const [keep,hold,extra,both]=plans;
  assert.equal(best.id,'extra');
  assert.equal(extra.relief,'Relief2');
  assert.equal(extra.network.legs.at(-1).delay,0);
  assert.equal(hold.network.legs[1].delay,2);
  assert.equal(both.network.legs[1].depart,35);
  assert.equal(both.network.legs.at(-1).depart,25);
  const trip=extra.result.legs.at(-1);
  assert.deepEqual([trip.capacity,trip.loaded,trip.denied,trip.deniedBy.weight],[50,1,1,1]);
  assert.equal(extra.value,1.01);assert.equal(extra.onTime,2);assert.equal(extra.stranded,1);
  assert.equal(extra.lost,0);assert.equal(keep.undelivered,2);
  const {before,after}=R.trace({plans,network},'extra',1);
  assert.equal(before.status,'noConnection');
  assert.equal(after.status,'onTime');
  assert.equal(after.end,30*60000+1000);
  assert.equal(after.trace.find(t=>t.leg==='Relief2').at,24*60000);
});
test('the Atlantic case preserves originals, exact terminal events and all service totals',()=>{
  const data=R.demo(),copy=structuredClone(data);
  const r=R.run(data);assert.deepEqual(data,copy);
  assert.deepEqual(r.plans.map(p=>[p.id,p.onTime,p.gained,p.lost,p.cost,p.value]),[
    ['keep',1563,0,0,0,0],['hold',1876,313,0,270,3486],
    ['extra',1861,298,0,1800,1776],['both',1826,263,0,2070,1086]
  ]);
  assert.equal(r.best.id,'hold');
  for(const plan of r.plans){
    assert.deepEqual(plan.network.services,r.network.services);
    assert.equal(plan.missed,plan.late+plan.stranded+plan.closed+plan.refused+plan.unfinished);
    assert.equal(plan.services.reduce((n,s)=>n+s.onTime,0),plan.onTime);
    assert.equal(plan.services.reduce((n,s)=>n+s.lost,0),plan.lost);
    assert.equal(plan.services.reduce((n,s)=>n+s.gained,0),plan.gained);
    assert.equal(plan.gained-plan.lost,plan.onTime-r.plans[0].onTime);
    assert.deepEqual(plan.result,N.run(plan.network));
  }
  const t=R.trace(r,'hold',764);
  assert.equal(t.before.trace.find(e=>e.event==='ready'&&e.hub==='MAD').at-840*60000,2663);
  assert.equal(t.before.status,'late');assert.equal(t.after.status,'onTime');
  const rows=R.csv(r,'hold').trimEnd().split('\n');
  assert.equal(rows.length,1901);
  assert.equal(rows[764],'764,Priority,regular,59400000,late,BCN,61522417,onTime,BCN,58533110,1');
  assert.equal(rows.filter(line=>line.endsWith(',1')).length,313);
});
test('stress freezes action but recomputes reference, value and constraints per delay',()=>{
  const r=R.run(R.demo()),prior=structuredClone(r.network);
  const s=R.stress(r,'hold');
  assert.deepEqual(s.rows.map(x=>x.delay),[0,30,45,60,75,90,105]);
  assert.deepEqual(s.rows.map(x=>x.net),[0,0,0,8,313,330,331]);
  assert.deepEqual(s.rows.map(x=>x.value),[-270,-270,-270,-174,3486,3690,3702]);
  assert.deepEqual([s.worstNet,s.worstValue,s.maxLost,s.robust],[0,-270,0,false]);
  assert.equal(R.stress(r,'hold',[105,90,75]).robust,true);
  assert.equal(R.stress(r,'keep').robust,true);
  assert.deepEqual(r.network,prior);
  const other=R.stress(R.run(R.demo(),{hold:25}),'hold',[75,60]);
  assert.deepEqual(other.rows.map(row=>[row.delay,row.before,row.net,row.protectedLost,row.eligible]),
    [[60,1861,-209,209,false],[75,1563,97,0,true]]);
});
test('iterators snapshot demand, support cancellation and agree across Node and browser',()=>{
  const c=fixture(),o={...prices},g=R.steps(c,o),first=g.next();
  assert.deepEqual(first.value,{done:1,total:4,label:'Keep schedule'});
  c.legs[0].delay=0;o.maxLost=1;o.protectPriority=-1;
  let step;
  do{step=g.next();}while(!step.done);
  const report=step.value;
  assert.deepEqual(report,R.run(fixture(),prices));
  const delays=[20,0],s=R.stressSteps(report,'extra',delays);
  assert.equal(s.next().value.total,4);
  delays.length=0;
  assert.equal(s.next().value.done,2);
  assert.equal(s.return().done,true);
  const env={ShiftNetwork:N};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../kit/recovery.js'),'utf8'),env);
  const other=env.ShiftRecovery.run(fixture(),prices);
  assert.equal(JSON.stringify(other),JSON.stringify(report));
  assert.equal(env.ShiftRecovery.csv(other,'extra'),R.csv(report,'extra'));
});
test('invalid assumptions, inactive or disconnected legs and incompatible inputs fail before scoring',()=>{
  for(const o of [null,[],{unknown:1},{maxLost:-1},{protectPriority:100},{hold:0},{extraAfter:1.5},
    {holdPerMinute:0.125},{extraCost:-.1},{budget:NaN},{missCost:1e6+1},{upstream:'unknown'},
    {connection:'West'},{extraSlots:100001}]){
    assert.throws(()=>R.run(fixture(),o));
  }
  const cancelled=fixture();cancelled.legs[0].cancelled=true;
  assert.throws(()=>R.run(cancelled),/active/);
  const limit=fixture();limit.legs[1].depart=43200;
  assert.throws(()=>R.run(limit),/30 days/);
  const disconnected=fixture();disconnected.services[0].route=['A','B'];
  assert.throws(()=>R.run(disconnected),/successive/);
  const r=R.run(fixture());
  for(const d of [null,[0],[0,-1],[3,3],[0,2.5],[1,43201],Array.from({length:13},(_,i)=>i)]){
    assert.throws(()=>R.stress(r,'hold',d));
  }
  assert.throws(()=>R.trace(r,'extra',4));assert.throws(()=>R.csv(r,'typo'));
});
test('one extra minute protects more inbound freight while costing a downstream promise',()=>{
  const network=require('../kit/international').demo(),report=R.run(network);
  assert.equal(report.best.id,'extra');
  const decision=R.holds(report);
  assert.equal(decision.best.hold,10);
  assert.equal(decision.rows.length,21);
  assert.deepEqual([0,10,11,15].map(i=>{
    const p=decision.rows[i];
    return [p.hold,p.onTime,p.gained,p.lost,p.protectedLost,p.cost,p.value,p.eligible];
  }),[
    [0,3703,0,0,0,0,0,true],
    [10,3923,220,0,0,180,2460,true],
    [11,3944,242,1,1,198,2694,false],
    [15,3840,330,193,193,270,1374,false]
  ]);
  const edge=R.run(network,{hold:11});
  assert.deepEqual(edge.plans[1].lostIds,[2170]);
  const {before,after}=R.trace(edge,'hold',2170);
  assert.equal(before.status,'onTime');assert.equal(after.status,'late');
  const north=edge.plans[1].result.legs.find(x=>x.id==='North');
  assert.equal(after.trace.find(e=>e.event==='ready'&&e.hub==='BCN').at-north.closeMs,1043);
  assert.equal(report.options.hold,15);
  const ten=R.run(network,{hold:decision.best.hold});
  assert.equal(ten.best.id,'hold');
  const shock=R.stress(ten,'hold',[60,75]);
  assert.deepEqual(shock.rows.map(x=>[x.gained,x.lost,x.value]),[[7,70,-936],[220,0,2460]]);
  assert.equal(shock.robust,false);
});
test('holds use the original schedule, honor the cost floor and limit the search horizon',()=>{
  const input=fixture(),r=R.run(input,{...prices,extraSlots:1});
  const a=R.holds(r,8);
  assert.deepEqual(a.rows.map(x=>x.hold),[0,1,2,3,4,5,6,7,8]);
  assert.equal(a.best.hold,2);
  for(const row of a.rows.slice(1)){
    const p=R.run(input,{...r.options,hold:row.hold}).plans[1];
    for(const key of Object.keys(row).filter(k=>k!=='hold'))assert.deepEqual(row[key],p[key]);
  }
  assert.equal(R.holds(R.run(input,{...prices,budget:0})).best.hold,0);
  for(const limit of [0,46,-1,null,2.5,'4'])assert.throws(()=>R.holds(r,limit));
  const sequence=R.holdSteps(r,1);
  assert.deepEqual(sequence.next().value,{done:1,total:2,label:'Keep schedule'});
  assert.deepEqual(sequence.next().value,{done:2,total:2,label:'Hold 1 min'});
  assert.equal(sequence.next().value.best.hold,0);
});
