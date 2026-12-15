'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page,upload}=require('./browser9.js'),{transfer:C,transferInput:I,transferCheck:V}=require('../main.js');
const physics=require('../examples/physics.json'),example=require('../examples/cell.json'),stress=require('../examples/cell-stress.json');
const open=()=>page(false,{location:{hash:'#cell'}});
const json=async h=>JSON.parse(await h.downloads.at(-1).text());

test('Station example covers all 288 accepted motions, locks both choices and preserves independent failure evidence',()=>{
  const r=C.study(physics);
  assert.deepEqual(r,example);
  assert.equal(r.stop,280*60000);
  assert.equal(r.stress.trigger,265*60000);
  assert.equal(r.stress.fixedStatus,'no-fit');
  assert.equal(r.stress.flexStatus,'passed');
  assert.equal(r.test.slow.gained,6694);assert.equal(r.test.slow.lost,0);
  assert.deepEqual(Object.values(r.timing.counts),[72,72,72,72]);
  assert.equal(r.budget.firstFailure.extra,1508);
  const stale=structuredClone(physics);
  stale.settings.line.follow.mass=99;assert.throws(()=>C.cycles(stale),/evidence/);
  for(const a of [stress.first,stress.replay,stress.second]){
    assert.equal(a.trigger,r.stress.trigger);
    assert.equal(a.failures.flatMap(x=>x.misses).length,a.runs-a.passed);
  }
  assert.equal(stress.replay.unload,4250);
  assert.equal(stress.first.passed,5987);
  assert.equal(stress.second.passed,6000);
  assert.equal(stress.replay.peak,170);
});

test('Browser opens the limiting day and exports checkable ledgers and actual limiting trajectory',async()=>{
  const h=open(),{click,el}=h,body=()=>el('body').textContent;
  assert.match(body(),/4 days exposed/);
  click('tcSave');assert.deepEqual(await json(h),example);
  click('tcFailures');assert.match(el('tcGraph').textContent,/93.50%/);
  click('tcLedger');
  const {day,lines,times}=await json(h);
  assert.equal(day.id,'D353');
  assert.equal(lines[0].summary.late,130);
  for(const z of lines){
    assert.ok(V.check(day,z.plan,times,z.stop,z).ok);
    assert.equal(z.stop,C.idleStop(day,z.plan,times,example.stress.trigger));
  }
  assert.equal(lines[1].summary.pass,true);
  h.change('tcMiss','0');click('tcDayFile');
  assert.deepEqual(I.parse(await h.downloads.at(-1).text()),I.sample(353,1));
  click('tcBack');click('tcWhy');assert.match(body(),/6,694/);
  click('tcTimes');assert.match(body(),/11.172 s/);click('tcBA');
  assert.equal(el('modal').open,false);
  click('mcExport');const m=await json(h);
  assert.equal(m.summary.duration,example.timing.slow.BA);
  assert.equal(m.pair.lead.mass,5);assert.equal(m.pair.follow.mass,45);
  click('phCapacity');click('tcEdit');el('tc_queueLimit').value='0';click('tcApply');
  assert.match(body(),/Failed screening/);assert.equal(h.find('tcFailures'),null);
  click('close');click('phEdit');el('phJam').checked=true;await click('phApply');click('phCapacity');
  assert.equal(el('modalTitle').textContent,'No shift forecast');
});

test('Imported arrivals replace both groups atomically and cannot inherit the large synthetic study',async()=>{
  const h=open(),{el,click}=h;
  const csv=(id,ready)=>new Blob(['day,pair,ready_s,due_front_s,due_rear_s,order\n'+id+',One,'+ready+',3600,7200,BA\n']);
  click('tcEdit');await upload(h,'tcScreen',csv('First',0));click('tcApply');
  assert.match(el('error').textContent,/both valid/);
  await upload(h,'tcTest',csv('Other',0));click('tcApply');
  assert.match(el('error').textContent,/different/);
  await upload(h,'tcTest',csv('Other',20));click('tcApply');
  assert.match(el('body').textContent,/Imported/);assert.equal(h.find('tcFailures'),null);
  h.change('tcOffset','0');h.change('tcKey','nominal');click('tcLedger');
  const ledger=await json(h);
  assert.equal(ledger.day.id,'Other');assert.equal(ledger.day.pairs[0].at,20000);
  assert.equal(ledger.mode,'nominal');assert.equal(ledger.lines.length,3);
  click('tcEdit');click('tcReset');assert.match(el('body').textContent,/4 days exposed/);
});
