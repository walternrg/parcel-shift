'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page}=require('./browser9.js');
const {unload:U,transferInput:I}=require('../main.js');
const fixture=require('../examples/unload.json'),physics=require('../examples/physics.json');
const cell=require('../examples/cell.json'),stress=require('../examples/unload-stress.json');
const json=async h=>JSON.parse(await h.downloads.at(-1).text());

test('Faster command causes sliding only when available static grip is exceeded',()=>{
  const {proposed,compact}=fixture;
  assert.deepEqual(U.study(physics),fixture);
  assert.equal(proposed.forced.status,'slip');assert.equal(compact.forced.status,'tracks');
  const [v]=proposed.forced.rows;
  assert.equal(v.key,'B');assert.ok(v.stable);
  assert.ok(proposed.requested.accel>v.mu*9.80665);
  assert.deepEqual(v.runs.map(x=>x.step),[2,1,.5]);
  for(const z of v.runs){
    assert.ok(z.maxError>.023&&z.maxError<.024);
    assert.ok(z.error<0&&z.slip>=z.maxError);
  }
  assert.ok(compact.minGrip>.063&&compact.minGrip<.064);
  const run=changes=>U.build(physics,cell,{...U.example(),...changes},I.sample(1,1),I.sample(9,1));
  assert.equal(run({muB:.064}).compact.pass,true);
  assert.equal(run({muB:.063}).compact.pass,false);
  assert.equal(run({muB:.06}).compact.duration+250,4343);
  assert.equal(run({muB:.08}).proposed.forced.status,'reserve');
  assert.equal(run({speed:.4}).proposed.forced.status,'drive');
  assert.equal(run({offset:128}).proposed.forced.status,'support');
  assert.equal(run({target:500}).proposed.forced.status,'no-time');
});

test('Each long-run queue maximum can be reproduced from one synthetic day and a locked stop rule',()=>{
  assert.equal(stress.trigger,fixture.trigger);
  assert.deepEqual(stress.groups.map(g=>g.start),[33,1033,2033]);
  const peaks=[];
  for(const block of stress.groups){
    assert.equal(block.cases.length,4);
    for(const entry of block.cases){
      assert.equal(entry.runs,6000);
      assert.equal(entry.unload,fixture[entry.key].duration+(entry.timing==='delayed'?fixture.unloader.wait:0));
      const n=Number(entry.worst.id.slice(1));
      assert.ok(n>=block.start&&n<block.start+1000);
      assert.deepEqual(U.batch(cell,I.sample(n,1),entry.unload).worst,entry.worst);
      if(entry.key==='compact'){
        assert.equal(entry.passed,entry.runs);assert.equal(entry.failedDays,0);
        if(entry.timing==='delayed')peaks.push(entry.peak);
      }
    }
  }
  assert.deepEqual(peaks,[168,152,156]);
});

test('The offline transfer view plays actual poses, compares both routes and withholds a result after lost support',async()=>{
  const h=page(false,{location:{hash:'#unload'}}),{el,click}=h,t=id=>el(id).textContent;
  assert.match(t('modalTitle'),/4.25 s/);assert.match(t('body'),/2 spare/);
  assert.match(t('ulReason'),/23.3 mm/);assert.match(t('ulClock'),/4.564 s/);
  click('ulSave');assert.deepEqual(await json(h),fixture);
  click('ulPhysics');assert.match(t('body'),/Independent trajectory checks · 16/);assert.match(t('body'),/0.099/);
  click('ulHome');click('ulcompact');click('ulPose');click('ulPlay');
  for(let j=0;j<20;j++)h.frame(50);
  assert.match(t('ulPhase'),/Move across/);
  click('ulPlay');const t0=t('ulClock');h.frame(50);assert.equal(t('ulClock'),t0);
  el('ulSeek').value=3861;el('ulSeek').oninput();
  assert.equal(t('ulPhase'),'Ready · 680 mm');assert.match(t('ulRead'),/0.000 m\/s/);
  click('ulStress');click('ulBlocks');assert.deepEqual(await json(h),stress);
  click('ulHome');click('ulEdit');el('ul_gap').value=65;click('ulApply');
  assert.match(t('error'),/shorter route/);
  el('ul_gap').value=20;el('ul_offset').value=130;click('ulApply');
  assert.equal(t('modalTitle'),'Transfer blocked');assert.equal(h.find('ulPlay'),null);
  click('ulEdit');el('ul_offset').value=20;el('ul_muB').value=.06;click('ulApply');
  assert.match(t('body'),/Neither route fits/);click('ulStress');
  assert.equal(h.find('ulBlocks'),null);click('ulHome');click('ulBack');
  assert.match(t('modalTitle'),/station/);click('tcUnload');assert.match(t('body'),/Neither route fits/);
});
