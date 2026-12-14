'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page,report}=require('./browser9.js');
const C=require('../kit/config.js');
const D=require('../kit/design.js');
const T=require('../kit/trials.js');
const sync=()=>page(false,{setTimeout(fn,ms){if(ms<1000)fn();return 1;}});

test('case study runs the real planner, exports the tested pairs and opens an editable design',async()=>{
  const h=sync(),a=C.preset('ecommerce'),r=T.finish(T.search(a));
  const before=await report(h);
  h.click('caseStudy');
  assert.match(h.el('body').textContent,/12 fresh pairs/);
  assert.match(h.el('body').textContent,/12 wins/);
  assert.match(h.el('body').textContent,/14,841 gained/);
  assert.match(h.el('trialBars').innerHTML,/<svg/);
  assert.match(h.el('trialReadout').textContent,/Seed 1712/);
  h.click('trialDelta');assert.match(h.el('trialAxis').textContent,/Handoff change/);
  h.change('trialCursor','2');assert.match(h.el('trialReadout').textContent,/Seed 1707/);
  h.click('trialAbsolute');assert.match(h.el('trialLegend').textContent,/Baseline/);
  assert.match(h.el('body').textContent,/Order picking 6 → 5/);
  h.click('trialCsv');
  assert.equal(await h.downloads.at(-1).text(),T.csv(r));
  h.click('trialEdit');
  assert.equal(h.el('modal').open,false);
  assert.equal(h.el('editor').hidden,false);
  assert.equal(h.el('title').textContent,a.name);
  h.click('files');h.click('saveProject');
  assert.deepEqual(JSON.parse(await h.downloads.at(-1).text()),r.project);
  if(h.el('modal').open)h.click('close');
  h.click('cancel');
  assert.deepEqual(await report(h),before);
});

test('draft comparison shows matched shifts, labor costs, adjustable goals and returns to the draft',async()=>{
  const h=sync();
  h.click('build');h.change('choose','deskB');h.change('servers','2');
  h.click('trialsTab');assert.equal(h.el('trialMode').value,'compare');
  assert.equal(h.el('trialSearchFields').hidden,true);
  h.el('trialRuns').value=3;
  h.el('trialGoal').value=1900;
  h.el('trialRate').value=20;
  h.click('trialRun');
  assert.match(h.el('body').textContent,/3 matched pairs/);
  assert.match(h.el('trialLegend').textContent,/Goal 1,900/);
  assert.match(h.el('body').textContent,/Labor · USD320480\+160/);
  const a=C.preset('parcel'),b=D.clone(a);D.locate(b,'deskB').servers=2;
  h.click('trialCsv');
  assert.equal(await h.downloads.at(-1).text(),T.csv(T.finish(T.compare(a,b,{runs:3}))));
  h.click('trialSetup');assert.equal(h.el('trialGoal').value,'1900');
  h.change('trialMode','search');assert.equal(h.el('trialSearchFields').hidden,false);
  h.click('close');assert.equal(h.el('servers').value,'2');
});

test('search checks user values before it runs and explains noncomparable drafts',()=>{
  const h=sync();
  h.click('templates');h.click('load-minimal');h.click('trialsTab');
  assert.match(h.el('body').textContent,/different arrivals/);
  assert.equal(h.find('trialMode'),null);
  for(const [id,input,pattern] of [['trialRate',-1,/hourly/],['trialGoal',301,/goal/],['trialRuns',0,/runs/],['trialLimit',65,/limit/]]){
    const original=h.el(id).value;
    h.el(id).value=input;h.click('trialRun');
    assert.match(h.el('error').textContent,pattern);
    h.el(id).value=original;
  }
  h.el('trialRuns').value=2;
  h.click('trialRun');
  assert.match(h.el('body').textContent,/No eligible change/);
  assert.match(h.el('body').textContent,/2 ties/);
  assert.equal(h.el('error').textContent,'');
});

test('cancel or close during a search cannot replace the next displayed dialog',()=>{
  const timers=[];
  const h=page(false,{setTimeout(fn,ms){if(ms<1000)timers.push(fn);return 1;}});
  h.click('trialsTab');h.click('trialRun');
  assert(h.find('trialProgress'));
  h.click('trialCancel');
  timers.shift()();
  assert(h.find('trialRun'));
  h.click('trialRun');h.click('close');h.click('files');
  timers.shift()();
  assert(h.find('saveProject'));
  assert.equal(h.find('trialEdit'),null);
  assert.equal(timers.length,0);
});
