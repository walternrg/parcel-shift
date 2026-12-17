'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {webcrypto}=require('node:crypto'),{page}=require('./browser9.js'),cli=require('../tools/solve.js');
const I=require('../kit/cell-input.js');
const base=require('../examples/solve.json');
const open=options=>page(false,{location:{hash:'#solve'},...options});
const header='day,pair,ready_s,due_front_s,due_rear_s,order\n';
const first=header+'DayA,A,0,5000,6000,AB\n',second=header+'DayB,B,1.25,5000,6000,BA\n';

test('Find fixes opens precomputed, seeks to ledger events and exports inputs separately',async()=>{
  const h=open();
  assert.equal(h.el('modalTitle').textContent,'Find and fix failures');
  assert.match(h.el('body').textContent,/\$11,700/);
  assert.match(h.el('body').textContent,/8,992 were newly missed/);
  h.click('szTrace');
  assert.match(h.el('szPlot').innerHTML,/class="solvePlot"/);
  assert.match(h.el('szRead').textContent,/224 \/ 170/);
  h.click('szJump0');
  assert.equal(h.el('szTime').value,String(base.diagnosis.block.from));
  h.el('szTime').value=0;h.el('szTime').oninput();
  assert.match(h.el('szRead').textContent,/00:00:00/);
  h.change('szPick',4);h.click('szLedger');
  const ledger=JSON.parse(await h.downloads.at(-1).text());
  assert.deepEqual(ledger.plan,base.quoteOnly.plan);
  assert.equal(ledger.after.summary.peak,base.quoteOnly.exposed.worst.summary.peak);
  h.click('szEvidence');h.click('szReport');h.click('szConfig');h.click('szFirst');
  assert.deepEqual(JSON.parse(await h.downloads[1].text()),base);
  assert.deepEqual(JSON.parse(await h.downloads[2].text()),cli.execute(['--example']));
  assert.equal(I.parse(await h.downloads[3].text()).length,base.trainingDays);
  h.click('szDecision');h.click('szRun');assert.match(h.el('error').textContent,/workers/);
});

test('Local input requires both files and never reuses a failed replacement. Cancellation drops stale replies.',async()=>{
  const jobs=[];
  class Worker{
    constructor(){jobs.push(this);}
    postMessage(m){this.input=m;}
    terminate(){this.stopped=true;}
  }
  const h=open({Worker});
  h.click('szLimits');
  const file=async(k,s)=>{h.el(k).files=[new Blob([s])];await h.change(k,'file');};
  await file('sz_first',first);h.click('szStart');assert.match(h.el('error').textContent,/both valid/);
  await file('sz_second',second);await file('sz_second','wrong');h.click('szStart');
  assert.match(h.el('error').textContent,/both valid/);assert.equal(jobs.length,0);
  await file('sz_second',second);
  h.el('sz_budget').value=9000;h.click('szStart');
  assert.equal(jobs[0].input.settings.policy.budget,9000);
  assert.equal(jobs[0].input.first[0].id,'DayA');
  assert.equal(jobs[0].input.second[0].id,'DayB');
  jobs[0].onmessage({data:{progress:{phase:'search',index:1,count:24}}});
  assert.match(h.el('szStage').textContent,/1 \/ 24/);
  h.click('szCancel');assert(jobs[0].stopped);
  jobs[0].onmessage({data:{result:base}});
  assert.equal(h.el('sz_budget').value,'9000');
  h.click('szStart');h.click('close');assert(jobs[1].stopped);
});

test('The packed worker recalculates a full decision and binds the exact manifests',async()=>{
  const h=open(),out=[],self={crypto:webcrypto,postMessage:m=>out.push(m)};
  vm.runInNewContext(h.el('solveWorker').textContent,{self,TextEncoder});
  const settings=cli.execute(['--example']);
  settings.physics.gripPct=settings.physics.torquePct=100;
  settings.physics.delayMax=settings.physics.line.delay;
  settings.policy={...settings.policy,floorPairs:0,movePairs:0,retime:false,receiverCost:-1,loaderCost:-1,gripCost:-1};
  const data={settings,first:I.parse(first),second:I.parse(second)};
  await self.onmessage({data});
  const {result,error}=out.at(-1);
  assert(!error,error);assert.equal(result.status,'unchanged');
  const hash=days=>require('node:crypto').createHash('sha256').update(I.csv(days)).digest('hex');
  const {manifests,...decision}=JSON.parse(JSON.stringify(result));
  assert.deepEqual(manifests,{screen:hash(data.first),holdout:hash(data.second)});
  assert.deepEqual(decision,cli.run(settings,data.first,data.second));
  await self.onmessage({data:{...data,second:data.first}});
  assert.match(out.at(-1).error,/different/);
});

test('The receiver opens the active line and returns to the original incident',()=>{
  const h=page(false,{location:{hash:'#receiver'}});
  h.click('spSolve');assert.equal(h.el('sz_slots').value,'2');
  assert.match(h.el('body').textContent,/Receiver study/);
  h.click('szBack');assert(h.el('spSolve'));
});
