'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {page,read,upload}=require('./browser9.js');
const S=require('../kit/shift.js'),I=require('../kit/shift-input.js');
const {check}=require('../kit/shift-check.js');
const {stress}=require('../kit/shift-stress.js');

test('The bundled planner compares, replays, imports and exports a checked shift',async()=>{
  // Reuse the page and its actual powered example. Run scheduled work one
  // callback at a time to exercise closing a dialog between comparisons.
  const tasks=[];
  const h=page(false,{location:{hash:'#shift'},setTimeout(fn,ms){if(ms<1000)tasks.push(fn);}});
  const {el,click,change}=h,text=k=>el(k).textContent;
  const pressed=k=>el(k).getAttribute('aria-pressed')==='true';
  const at=()=>Number(el('scSeek').value);
  const save=async(button,filename)=>{
    const before=h.downloads.length;
    click(button);
    assert.equal(h.downloads.length,before+1,text('error'));
    assert.equal(h.filenames.at(-1),filename);
    return h.downloads.at(-1).text();
  };

  assert.ok(pressed('shiftTab')&&!el('shiftCell').hidden&&el('parcelWorkspace').hidden);
  assert.equal(text('scChecked'),'Ledger checked');
  assert.match(text('scSub'),/2,000 items/);
  assert.match(text('scScore'),/1,323.*2,000.*677/);
  assert.ok(pressed('scOptmove03')&&pressed('scBase'));
  assert.match(text('scTag'),/kg.*m\/s/);
  click('scTag');
  assert.match(el('scRef').value,/^PK-/);
  assert.match(el('body').innerHTML,/data-col="Replay"/);
  click('close');

  // The outage vanishes only on the no-stop trial. Selecting a plan or
  // switching between timelines must preserve the instant under inspection.
  click('scStop');
  assert.equal(at(),200*60000);
  assert.equal(text('scStation3A'),'Stopped');
  click('scOptuptime');
  assert.ok(pressed('scTrial')&&el('scStop').disabled);
  assert.match(text('scProtect'),/excluded/i);
  assert.notEqual(text('scStation3A'),'Stopped');
  click('scBase');
  assert.equal(text('scStation3A'),'Stopped');
  click('scBest');
  assert.ok(pressed('scOptmove03')&&pressed('scTrial'));
  assert.equal(at(),200*60000);
  assert.equal(text('scStation3A'),'Stopped');

  click('scStart');change('scRate','30');click('scPlay');
  h.frame(0);h.frame(50);
  assert.equal(at(),1500);
  click('floorTab');h.frame(100);h.frame(100);click('shiftTab');h.frame(100);
  assert.equal(at(),1500);
  assert.match(text('scPlay'),/Play/);
  click('scEnd');
  assert.equal(at(),480*60000);
  assert.equal(text('scPlay'),'Replay');
  el('scSeek').value=12345;el('scSeek').oninput();
  assert.equal(text('scClock'),'00:00:12');
  assert.equal(el('scSeek').getAttribute('aria-valuetext'),text('scClock'));

  // Copy a drive choice to the shift edit form without committing an edit.
  click('machineTab');change('mcGear','21');click('mcShift');
  assert.ok(pressed('shiftTab')&&el('modal').open);
  assert.equal(el('scFgear').value,'21');
  click('close');
  change('scPreset','orders');
  assert.ok(pressed('scOptorder'));
  assert.match(text('scSub'),/860 items/);

  const csv=read('examples/shift-manifest.csv');
  const before=text('scScore');
  click('scImport');
  const sample=await save('scSample','example-shift.csv');
  assert.equal(I.parse(sample,420).length,32);
  const invalid=csv.replace('DEMO-01','PrivateRef').replace('DEMO-02','PrivateRef');
  await upload(h,'scCsv',new Blob([invalid]));
  assert.match(text('error'),/repeats/);
  assert.doesNotMatch(text('error'),/PrivateRef/);
  await upload(h,'scConfig',new Blob(['{"PrivateRef":']));
  assert.equal(text('error'),'Choose valid JSON.');
  assert.ok(el('modal').open);
  assert.equal(text('scScore'),before);
  await upload(h,'scCsv',new Blob([csv]));
  assert.ok(!el('modal').open,text('error'));
  assert.match(text('scSub'),/Imported.*12 items/);

  // A manual exception stays traceable under both plans. Clicking a visit
  // seeks to its station and the correct side of the paired history.
  click('scRoutes');click('scReviewExample');
  assert.equal(el('scRef').value,'DEMO-02');
  assert.match(text('body'),/Marked for review/);
  el('scRef').value='PrivateRef';click('scFind');
  assert.match(text('error'),/No exact match/);
  assert.doesNotMatch(text('error'),/PrivateRef/);
  el('scRef').value='DEMO-02';click('scFind');click('scGo4');
  assert.ok(!el('modal').open&&pressed('scTrial')&&pressed('scStation2'));
  assert.match(text('scTag'),/DEMO-02/);

  click('scEdit');
  assert.equal(h.find('scFvolume'),null);
  el('scFstaff0').value=0;click('scApply');
  assert.ok(el('modal').open&&text('error'));
  el('scFstaff0').value=2;el('scFwork0').value=10.125;
  el('scFwait0').value=0;el('scFduration').value=0;
  click('scApply');
  assert.ok(!el('modal').open,text('error'));
  assert.ok(el('scStop').disabled&&!h.find('scOptuptime'));
  click('scOptorder');click('scPeak');
  const plan={...S.defaults('orders'),volume:12,staff:[2,2,1,1],seconds:[10.125,51,105,19],
    buffers:[0,30,12,36],outage:{station:'transfer',start:152,duration:0}};
  const expected=S.compare(plan,I.parse(csv,plan.minutes),'order');
  assert.equal(at(),expected.trial.summary.peakOpenAt);

  click('scExport');
  assert.equal(await save('scData','shift-arrivals.csv'),csv);
  assert.equal(await save('scChanges','shift-changes.csv'),S.changes(expected));
  const settings=await save('scPlan','shift-current.json');
  assert.deepEqual(JSON.parse(settings),plan);
  assert.deepEqual(JSON.parse(await save('scSaveTrial','shift-trial.json')),expected.trial.plan);
  const report=JSON.parse(await save('scReport','shift-report.json'));
  assert.equal(report.demand,'csv');
  assert.equal(report.choice.id,'order');
  for(const side of ['base','trial']){
    assert.deepEqual(check(report[side]),{ok:true,errors:[]});
    assert.deepEqual(report[side],expected[side]);
  }
  click('close');

  click('scStress');click('close');click('scStress');
  assert.ok(el('scStressSave').disabled);
  for(let i=0;i<8&&tasks.length;i++)tasks.shift()();
  assert.equal(tasks.length,0);
  assert.ok(!el('scStressSave').disabled,text('error'));
  assert.match(el('scShocks').innerHTML,/data-col="Trial peak outside"/);
  assert.match(el('scShocks').innerHTML,/data-col="Trial unfinished"/);
  const data=await save('scStressSave','shift-stress.json');
  assert.doesNotMatch(data,/DEMO-/);
  const summary=JSON.parse(data);
  assert.equal(summary.demand,'csv');
  assert.deepEqual(summary.results.slice(1),[...stress(expected)]);
  click('close');

  // Restoring settings keeps the imported list. Switching examples is an
  // explicit replacement and canceling the first attempt leaves it intact.
  click('scImport');await upload(h,'scConfig',new Blob([settings]));
  assert.ok(!el('modal').open,text('error'));
  assert.match(text('scSub'),/Imported.*12 items/);
  change('scPreset','returns');
  assert.equal(el('scPreset').value,'orders');
  click('close');
  assert.match(text('scSub'),/Imported.*12 items/);
  change('scPreset','returns');click('scReplace');
  assert.equal(el('scPreset').value,'returns');
  assert.match(text('scSub'),/Synthetic.*510 items/);
  assert.equal(text('error'),'');
});
