'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page}=require('./browser9.js'),Z=require('../kit/solve.js');
const r=require('../examples/protect.json'),long=require('../examples/protect-stress.json');
const open=(options={})=>page(false,{location:{hash:'#protect'},...options});
const body=h=>h.el('body').textContent;

test('A break pushes one front carton late. The protected replay and exports agree with all three runs.',async()=>{
  const h=open();
  assert.match(body(h),/10,752 designs/);
  assert.match(body(h),/8,862 → 0 newly missed/);
  h.click('pmSee');
  assert.match(h.el('pmCard').textContent,/P0644 · front/);
  for(const t of ['04:58:41.000','04:45:44.464','05:11:59.172','04:37:14.403','13 min 18.172 s late'])
    assert(h.el('pmCard').textContent.includes(t));
  h.click('pmAlt');h.click('pmExport');
  const [hardware,guarded]=await Promise.all(h.downloads.map(x=>x.text()));
  assert.match(hardware,/P0644,front,lost,/);assert.doesNotMatch(guarded,/,lost,/);
  h.change('pmPick',1);
  assert.doesNotMatch(h.el('pmCard').textContent,/P0644 · front/);
  h.change('pmCase',2);
  assert.match(h.el('pmCard').textContent,/P0668 · front/);
  assert.match(h.el('pmCard').textContent,/P0643 started loading/);
  h.change('pmCase',6);h.click('pmAll');
  const x=JSON.parse(await h.downloads.at(-1).text());
  assert.equal(x.selected.day.id,long.overview.control.witness.info.id);
  assert.equal(x.base.lost,long.overview.control.maxLost);
  assert.equal(x.outcome.lost,0);
});

test('The extended fixed plan, reference inputs and every 100-shift block reconcile',()=>{
  assert.equal(r.status,'passed');assert.equal(r.choice.gate,true);
  assert.equal(r.test.lost,0);assert.equal(r.test.control.lost,8862);
  assert.equal(r.test.before.failedDays,13);assert.equal(r.test.gained,82210);
  for(const k of ['model','policy','choice'])assert.deepEqual(long[k],r[k]);
  assert.equal(long.start,15225);assert.equal(long.days,3000);
  const v=long.overview;
  assert.equal(v.after.failed,0);assert.equal(v.before.failedDays,1104);
  assert.equal(v.after.runs,594000);assert.equal(v.lost,0);
  assert.equal(v.gained,v.after.onTime-v.before.onTime);
  assert.equal(v.control.lost,long.blocks.reduce((n,b)=>n+b.control.lost,0));
  assert.equal(v.control.lost,542352);
  for(const [i,b] of long.blocks.entries()){
    assert.equal(b.start,long.start+i*100);
    assert.equal(b.lost,0);assert.equal(b.after,0);
  }
});

test('The first failing restart step prompts an all-screen capacity check without changing the choice',()=>{
  const {probe,choice,policy,model}=r;
  const base=r.screen.after.worst.info;
  const raw=Z.screen().find(d=>d.id===base.id);
  const {resize,...expected}=probe;
  assert.deepEqual(Z.restartProbe(model,policy,choice,raw,base),expected);
  assert.deepEqual(probe.shots.map(x=>x.extra),[9000,14000,15000]);
  for(const [i,x] of probe.shots.entries()){
    const info=x.failure.info;
    const earlier={...info,receiverPad:info.receiverPad-(i===2?0:1000),loaderPad:info.loaderPad-(i===1?0:1000)};
    const prev=Z.replay(model,policy,raw,earlier,choice),now=Z.replay(model,policy,raw,info,choice);
    assert.deepEqual(Z.reasons(prev.after.summary,prev.b,policy,prev.lost),[]);
    assert.deepEqual(Z.reasons(now.after.summary,now.b,policy,now.lost),['reserve']);
    assert.equal(x.failure.intakePairs,1);
  }
  assert.equal(resize.peak,186);assert.equal(resize.pairs,2);assert.equal(resize.cost,12300);
  assert.equal(resize.aboveBudget,300);assert.equal(resize.fits,false);assert.equal(choice.cost,11700);
  const y=Z.replay(model,policy,raw,resize.worst.info,choice);
  assert.equal(y.after.summary.peak,resize.peak);
  const h=open();h.click('pmBeyond');assert.match(body(h),/restart 49 s/);
  h.click('szEvidence');assert.match(body(h),/180 of 5,994/);assert.match(body(h),/\$300 over budget/);
  h.click('pmSize');assert.match(h.el('szRead').textContent,/186 \/ 186/);
});

test('A controller quote can be excluded without waiving protection. The previous mode remains available.',()=>{
  const inputs=[];
  class Worker{postMessage(data){inputs.push(data);} terminate(){}}
  const h=page(false,{location:{hash:'#solve'},Worker});
  assert.match(body(h),/8,992 were newly missed/);
  h.click('pmProtect');h.click('szLimits');
  h.el('pmCost').value=-1;h.click('szStart');
  assert.equal(inputs[0].settings.policy.referenceCost,-1);
  assert.equal(inputs[0].settings.policy.protectDeadlines,true);
  h.click('szCancel');h.change('pmRule',0);assert.equal(h.el('pmCost').disabled,true);
  h.click('szStart');assert.deepEqual(JSON.parse(JSON.stringify(inputs[1].settings.policy)),Z.example());
  h.click('szCancel');h.click('szDecision');assert.match(body(h),/8,862 → 0/);
});
