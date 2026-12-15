'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {page,upload}=require('./browser9.js');
const T=require('../kit/quote-trials.js'),R=require('../kit/quote-risk.js'),I=require('../kit/replay-input.js');
const [first,second]=require('../examples/quote-cases.json');
const save=async h=>{h.click('qrSave');return JSON.parse(await h.downloads.at(-1).text());};

test('Repricing uses a fixed plan and a disjoint 24-shift check, even when it fails',()=>{
  const r=R.evaluate(first,{},second);
  assert.deepEqual(first.settings,T.example());
  assert.deepEqual(first.seeds,R.sampleDays(false).map(d=>d.seed));
  assert.deepEqual(second.seeds,R.sampleDays(true).map(d=>d.seed));
  assert.deepEqual([r.checks,r.repeat.checks,r.offered,r.repeat.offered],[144,576,12000,48000]);
  assert.deepEqual([r.status,r.best,r.eligible,r.plans.route.worstGap,r.plans.both.worstGap],
    ['reversal','route',['route','both'],725000,2116667]);
  assert.deepEqual(r.cases.map(k=>k.advantage),[725000,-2066667,541666,-2116667]);
  assert.deepEqual(r.ceiling,{id:'both',price:383333,binding:'joint'});
  assert.deepEqual([r.repeat.id,r.repeat.plan.peak,r.repeat.failedShifts,r.repeat.plan.worstGap],['route',166,[],808333]);
  assert.equal(R.score(first,{space:150}).status,'no-fit');
  assert.equal(R.score(first,{space:159}).status,'one-side');
  assert.equal(R.score(first,{minBps:9500}).status,'no-fit');
  for(const [space,id,peak] of [[227,'dueBoth',234],[228,'dueRoute',235]]){
    const result=R.evaluate(first,{space},second);
    assert.deepEqual([result.best,result.repeat.id,result.repeat.failedShifts,result.repeat.plan.peak],
      [id,id,[5,8,14,15],peak]);
    assert.equal(result.repeat.plan.eligible,false);
    assert.equal(result.repeat.plan.worstGap,null);
  }
  assert.throws(()=>R.evaluate(first,{},first),/separate shifts/);
  const changed=structuredClone(second);changed.settings.stop++;
  assert.throws(()=>R.evaluate(first,{},changed),/same settings/);
});

test('Quote screen updates price and per-shift limits immediately, and retains no stale verdict',{timeout:180000},async()=>{
  const h=page(false,{location:{hash:'#risk'}}),{click,el}=h;
  const output=()=>el('qrResults').textContent;
  const field=(key,v)=>{el(key).value=v;el(key).oninput();};
  assert.equal(el('error').textContent,'');
  assert.match(output(),/Saves \$7,250/);
  assert.match(output(),/Adds \$21,166.67/);
  assert.deepEqual(await save(h),R.evaluate(first,{},second));
  click('qrStep228');assert.match(output(),/fails on 4 of 24/);
  click('qrInspect');assert.ok(el('qrCheckDetails').open);
  field('qrSpace',150);assert.match(output(),/No plan meets/);
  assert.doesNotMatch(output(),/Equipment price ceiling/);
  click('qrReset');field('qrPrice','3833.33');
  assert.equal((await save(h)).cases[3].advantage,0);
  field('qrPrice','3833.34');assert.equal((await save(h)).cases[3].advantage,-1);
  field('qrFloor',95);assert.match(output(),/smallest peak.*227/);
  field('qrPrice','22.999');assert.ok(el('qrSave').hidden);
  assert.doesNotMatch(output(),/smallest peak/);
  click('qrReset');
  const pending=click('qrRerun');click('qrDemo');await pending;
  assert.match(output(),/Synthetic sample/);
  click('close');assert.match(el('purchase').textContent,/limit 170/);
});

test('Local files and an open shift share the same trial model. A repeated shift code blocks comparison',{timeout:180000},async()=>{
  const h=page(false,{location:{hash:'#cart'}}),{el,click}=h;
  const row='Private-A,0,600,8,620,400,320,0\n';
  click('ctDemand');await upload(h,'ctCsv',new Blob([I.manifestHeader.slice(6)+'\n'+row]));
  click('ctBuy');await click('pcRisk');
  assert.equal(el('error').textContent,'');
  assert.equal((await save(h)).offered,1);
  const file=day=>new Blob([I.manifestHeader+'\nPrivate-'+day+','+row]);
  const set=day=>{click('qrEdit');el('qrFirst').files=[file('One')];el('qrSecond').files=[file(day)];};
  set('Two');await click('qrRun');assert.equal(el('error').textContent,'');
  const r=await save(h);
  assert.equal(r.source,'manifest');assert.equal(r.repeat.id,r.best);
  assert.doesNotMatch(JSON.stringify(r),/Private-|"ref"|"rows"/);
  set('One');await click('qrRun');assert.match(el('error').textContent,/distinct shift codes/);
  assert.ok(el('qrSave').hidden);
  set('Two');const pending=click('qrRun');click('close');await pending;
  assert.ok(!el('modal').open&&el('qrSave').hidden);
});
