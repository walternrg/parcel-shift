'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Z=require('../kit/solve.js'),I=require('../kit/cell-input.js'),S=require('../kit/spill.js');
const report=require('../examples/solve.json');
const {model,policy,choice,quoteOnly}=report,incident=I.sample(862,1)[0];
const cases=Z.scenarios(model,policy,[incident]).map(x=>x.info);
const late=cases.filter(x=>x.offset===900000&&x.key==='slow');
const staggered=late.find(x=>x.name==='staggered'&&x.receiverPad&&x.loaderPad);
const nearby=late.filter(x=>x.name==='sweep'&&x.recv[0]===staggered.recv[0]+35000);

test('A 35 s shift of both D862 faults cuts the $11,400 layout from four spare cartons to two',()=>{
  const plan=Z.families(model,policy).flat().find(x=>x.trigger===model.trigger&&x.protect&&x.fast&&
    x.intake===7&&x.cost===11400);
  assert.equal(plan.limit,184);
  const shifted=nearby.find(x=>x.receiverPad===20000&&x.loaderPad===20000);
  for(const key of ['recv','feed'])assert.deepEqual(shifted[key],staggered[key].map(t=>t+35000));
  const original=Z.replay(model,policy,incident,staggered,plan);
  const exposed=Z.replay(model,policy,incident,shifted,plan);
  assert.equal(plan.limit-original.after.summary.peak,4);
  assert.deepEqual(Z.reasons(original.after.summary,original.b,policy),[]);
  assert.equal(plan.limit-exposed.after.summary.peak,2);
  assert.deepEqual(Z.reasons(exposed.after.summary,exposed.b,policy),['reserve']);
  const fixed=Z.replay(model,policy,incident,shifted,choice);
  assert.equal(choice.limit-fixed.after.summary.peak,4);
  assert.deepEqual(Z.reasons(fixed.after.summary,fixed.b,policy),[]);
  for(const key of ['stops','stationStops']){
    assert.deepEqual(fixed.b[key].map(x=>x.at),fixed.a[key].map(x=>x.at));
    assert.deepEqual(fixed.b[key].map(x=>x.ms),[40000,40000]);
  }
});

test('D862 alone distinguishes the quoted recovery plan from the plan allowing slower restarts',()=>{
  // Search only the recovery and intake alternatives on one real-sized day.
  const p={...policy,retime:false,gripCost:-1,slotCost:-1,moveCost:-1};
  const study=Z.run(model,p,[incident],I.sample(12129,1));
  assert.equal(study.status,'passed');
  assert.deepEqual(study.choice,choice);
  assert.deepEqual(study.quoteOnly.plan,quoteOnly.plan);
  assert.equal(study.quoteOnly.nominalRuns,cases.filter(x=>!x.receiverPad&&!x.loaderPad).length);
  assert.equal(study.quoteOnly.exposed.failed,300);
  assert.equal(study.screen.after.failed,0);
  assert.equal(study.test.after.failed,0);
  assert.equal(choice.cost,11700);assert.equal(choice.intake,8);
  assert.equal(quoteOnly.plan.cost,10500);assert.equal(quoteOnly.plan.intake,4);
  for(const info of nearby){
    const {after,b}=Z.replay(model,policy,incident,info,quoteOnly.plan);
    assert.deepEqual(Z.reasons(after.summary,b,policy),info.receiverPad?['space']:[]);
  }
});

test('The diagnosis identifies the blocking pair and replays each combination of causes',()=>{
  const info=report.screen.before.worst.info;
  const diagnosis=Z.diagnose(model,policy,incident,info);
  assert.deepEqual(diagnosis,report.diagnosis);
  const {day,a,before}=Z.replay(model,policy,incident,info,null);
  assert.deepEqual(before.summary,report.screen.before.worst.summary);
  const block=diagnosis.block,i=before.rows.findIndex(row=>row.id===block.pair);
  assert.equal(before.rows[i-a.slots].id,block.waitingFor);
  assert.equal(before.rows[i-a.slots].exit,block.until);
  assert.equal(before.rows[i].stationary,block.from);
  assert.equal(before.rows[i].reserve,block.until);
  assert.ok(block.until>block.from);
  assert.equal(new Set(diagnosis.tests.map(x=>x.removed.join(','))).size,8);
  for(const row of diagnosis.tests){
    const cfg={...a};
    if(row.removed.includes('receiver'))cfg.stops=[];
    if(row.removed.includes('loader'))cfg.stationStops=[];
    if(row.removed.includes('grip'))cfg.wearAfter=5000;
    const {summary}=S.simulate(day,cfg);
    assert.equal(summary.onTime,before.summary.onTime+row.gained-row.lost);
    for(const k of ['peak','late','unfinished','blockedMs','breakOK'])assert.equal(row[k],summary[k]);
    assert.deepEqual(row.issues,Z.reasons(summary,cfg,policy));
  }
  assert.deepEqual(diagnosis.minimal,[]);
  const extra={...model,plan:{...model.plan,queueLimit:174}};
  assert.deepEqual(Z.diagnose(extra,policy,incident,info).minimal,[['receiver','loader']]);
  assert.throws(()=>Z.replay(model,policy,I.sample(1,1)[0],info,choice),/matching incident/);
});

test('Screening and confirmation use separate days and different slow-speed sweep offsets',()=>{
  const train=Z.screen(),hold=Z.holdout();
  assert.equal(new Set([...train,...hold].map(d=>d.id)).size,train.length+hold.length);
  assert.equal(hold[0].id,'D12129');
  const challenge=Z.scenarios(model,policy,[hold[0]],true).map(x=>x.info);
  function offsets(rows){
    const start=rows.find(x=>x.offset===0&&x.name==='staggered').recv[0];
    const sweep=rows.filter(x=>x.offset===0&&x.name==='sweep');
    assert.ok(sweep.every(x=>x.key==='slow'));
    return [...new Set(sweep.map(x=>x.recv[0]-start))];
  }
  const grid=offsets(cases),other=offsets(challenge);
  assert.equal(grid.length,96);
  assert.deepEqual(other,[-137000,37000,113000]);
  assert.ok(other.every(x=>!grid.includes(x)));
  assert.equal(report.screen.before.runs,train.length*cases.length);
  assert.equal(report.test.before.runs,hold.length*challenge.length);
});

test('Renaming days and pairs cannot disguise duplicate schedules in either cohort',()=>{
  const day=(id,at)=>({id,pairs:[{id:'P'+id,at,front:600000,rear:700000,order:'AB'}]});
  const a=day('A',1000),b=day('B',2000),copy=day('C',1000);
  for(const [train,hold] of [[[a],[copy]],[[a,copy],[b]],[[b],[a,copy]],[[a],[day('A',3000)]]])
    assert.throws(()=>Z.study(model,policy,train,hold).next(),/distinct days and schedules/);
});

test('The reference design ledger and final carton exits reconcile',()=>{
  const {ledger}=report,groups=Z.families(model,policy),plans=groups.flat();
  assert.equal(ledger.families,groups.length);
  assert.equal(ledger.plans,plans.length);
  assert.equal(ledger.overBudget,plans.filter(x=>x.cost>policy.budget).length);
  assert.equal(ledger.plans,ledger.excluded+ledger.pruned+ledger.passed);
  for(const {before,after,gained,lost} of [report.screen,report.test]){
    assert.equal(before.runs,after.runs);
    assert.equal(after.onTime,before.onTime+gained-lost);
    for(const x of [before,after])assert.equal(x.onTime+x.late+x.unfinished,x.runs*2000);
  }
});

test('The additional study freezes the verified plan and reconciles all 30 blocks',()=>{
  const x=require('../examples/solve-stress.json'),y=x.overview;
  assert.deepEqual(x.model,model);assert.deepEqual(x.policy,policy);assert.deepEqual(x.choice,choice);
  assert.equal(x.start,12177);assert.equal(x.days,3000);
  assert.equal(x.blocks.length,30);
  assert.equal(y.before.runs,y.after.runs);
  assert.equal(y.before.onTime+y.gained-y.lost,y.after.onTime);
  for(const [i,b] of x.blocks.entries())assert.equal(b.start,x.start+i*100);
  const sum=k=>x.blocks.reduce((n,b)=>n+b[k],0);
  for(const k of ['before','after'])assert.equal(sum(k),y[k].failed);
  for(const k of ['gained','lost','regressions'])assert.equal(sum(k),y[k]);
  assert.equal(y.after.failed,0);
  assert.ok(y.after.peak+policy.reserve<=choice.limit);
});
