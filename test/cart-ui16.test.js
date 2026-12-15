'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {page,read,upload}=require('./browser9.js');
const C=require('../kit/cart.js'),K=require('../kit/cart-check.js'),F=require('../kit/cart-field.js');

test('Bay replay, distance and break trials, held-out checks and private imports share one checked comparison',
  {timeout:180000},async()=>{
  const h=page(false,{location:{hash:'#cart'}}),{click,el}=h;
  const text=k=>el(k).textContent,at=()=>Number(el('ctSeek').value);
  const pressed=k=>el(k).getAttribute('aria-pressed')==='true';
  const save=async(button,name)=>{
    const n=h.downloads.length;
    click(button);
    assert.equal(h.downloads.length,n+1,text('error'));
    assert.equal(h.filenames.at(-1),name);
    return h.downloads.at(-1).text();
  };
  const seek=t=>{el('ctSeek').value=t;el('ctSeek').oninput();};
  assert.ok(pressed('cartTab')&&!el('cartCell').hidden&&el('shiftCell').hidden);
  assert.equal(text('ctCheck'),'Both checked');
  assert.match(text('ctSource'),/2,000 items.*4 on floor.*1 cart operator/);
  assert.match(text('ctScore'),/1,110.*1,995.*885/);
  assert.match(text('ctEffect'),/5 arrived late/);
  assert.ok(pressed('ctBase')&&pressed('ctFollow')&&pressed('ctD5'));
  click('ctFull');
  const peak=at();
  assert.match(text('ctBacklog'),/12 \/ 12/);
  click('ctTrial');assert.equal(at(),peak);
  click('ctFinish');assert.equal(text('ctDone'),'2,000');
  click('ctBase');assert.equal(text('ctDone'),'1,633');
  assert.equal(at(),480*60000);

  click('ctMiss');
  assert.equal(el('ctSearch').value,'PK-001008');
  assert.match(text('body'),/1\.677 s late/);
  click('ctJumptrial');
  assert.ok(pressed('ctTrial')&&pressed('ctSeg1'));
  assert.match(text('ctRefs'),/PK-001008/);
  click('ctSeg4');assert.equal(text('ctKg'),'0 kg');
  assert.match(text('ctBadge'),/Return/);
  const instant=at();
  click('ctD4');
  assert.equal(at(),instant);
  assert.ok(pressed('ctD4')&&el('ctMiss').disabled);
  assert.match(text('ctScore'),/1,110.*2,000/);
  click('ctD3');
  assert.ok(pressed('ctD3')&&!el('ctMiss').disabled);
  assert.match(text('ctScore'),/1,110.*1,997/);
  click('ctBreak');
  assert.equal(at(),instant);
  assert.match(text('ctScore'),/1,941/);
  seek(250*60000);
  assert.match(text('ctBadge'),/Operator break/);
  assert.equal(text('ctVelocity'),'0.00 m/s');
  click('ctBreak');
  assert.match(text('ctScore'),/1,997/);

  click('ctField');click('ctExample');
  assert.match(text('ctErrors'),/8 fit.*5 held out/);
  assert.match(text('ctErrors'),/1\.05 m\/s/);
  assert.deepEqual(JSON.parse(await save('ctSaveFit','cart-fit.json')),
    {synthetic:true,measurements:F.analyze(F.example())});
  await upload(h,'ctObservations',new Blob(['Private-invalid']));
  assert.ok(el('modal').open&&text('error')&&!h.find('ctUseFit'));
  assert.doesNotMatch(text('error'),/Private-invalid/);
  await upload(h,'ctObservations',new Blob([read('examples/cart-observations.csv')]));
  assert.match(text('ctErrors'),/Local observations/);
  click('ctUseFit');
  assert.ok(!el('modal').open,text('error'));
  assert.match(text('ctConditions'),/1\.05 m\/s.*local timing fit/);

  // An oversize load stays unresolved. Empty trips must leave no stale
  // controls, payload or delivery count from the previous replay.
  const csv='ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review\n'+
    'Private-Case,0,150,50,1800,640,540,1\n';
  const score=text('ctScore');
  click('ctDemand');
  await upload(h,'ctCsv',new Blob([csv+csv.split('\n')[1]+'\n']));
  assert.match(text('error'),/repeats/);
  assert.doesNotMatch(text('error'),/Private-Case/);
  assert.equal(text('ctScore'),score);
  await upload(h,'ctCsv',new Blob([csv]));
  assert.ok(!el('modal').open,text('error'));
  assert.ok(el('ctPrev').disabled&&el('ctNext').disabled&&el('ctFull').disabled);
  assert.ok(el('ctPhases').hidden&&el('ctRefs').hidden);
  assert.match(text('ctFinding'),/1 outside deck envelope/);
  click('ctFinish');assert.equal(text('ctDone'),'0');
  click('ctMiss');
  assert.equal(el('ctSearch').value,'Private-Case');
  assert.equal(h.find('ctJumptrial'),null);
  assert.match(text('body'),/Outside deck envelope/);
  click('close');
  click('ctExport');
  const output=await save('ctSaveSummary','cart-summary.json');
  assert.doesNotMatch(output,/Private-Case/);
  assert.equal(JSON.parse(output).trial.summary.special,1);
  const report=JSON.parse(await save('ctFullReport','cart-report.json'));
  assert.ok(K.check(report.base).ok&&K.check(report.trial).ok);
  assert.equal(await save('ctChanges','cart-changes.csv'),C.changes(report));
  assert.equal(await save('ctManifest','cart-arrivals.csv'),csv);
  click('close');

  click('ctStart');click('ctPlay');h.frame(0);h.frame(50);
  assert.equal(at(),50);
  click('shiftTab');h.frame(50);
  assert.ok(pressed('shiftTab')&&el('cartCell').hidden);
  click('cartTab');h.frame(100);h.frame(50);
  assert.equal(at(),50);
  assert.match(text('ctPlay'),/Play/);
  click('shiftTab');h.change('scPreset','returns');click('scTrial');click('scCart');
  assert.ok(pressed('cartTab')&&!el('cartCell').hidden);
  assert.match(text('ctSource'),/trial.*510 items.*5 on floor/);
  assert.equal(el('ctSeek').max,360*60000);
});
