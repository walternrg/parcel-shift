'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page,report,upload}=require('./browser9.js');
const {preset,Model,design,compare,routes,check,arrivals}=require('../main.js');

test('a two-tile public project uses defaults in all entry points',()=>{
  const project={stations:[{id:'a',type:'source',x:0,y:0,routes:[{to:'b'}]},{id:'b',type:'sink',x:2,y:0}]};
  const draft=design.evaluate(project);
  assert.equal(draft.ok,true);
  assert.equal(draft.plan.paths[0].distance,2);
  const model=new Model(project);
  assert.equal(model.config.width,16);
  assert(check(model.advance(model.end).report()).ok);
});

test('editing one branch never changes the original configuration or an earlier history entry',()=>{
  const cfg=preset('ecommerce'),original=JSON.stringify(cfg);
  const next=design.add(cfg,'pick','parallel',1);
  const inserted=design.add(next.config,'pick','insert',2);
  assert.equal(next.config.stations.find(s=>s.id==='pick').routes[2].to,next.id);
  assert.notEqual(next.id,inserted.id);
  const rerouted=design.remove(inserted.config,inserted.id);
  assert.deepEqual(rerouted,next.config);
  assert.equal(JSON.stringify(cfg),original);
  assert(routes.plan(rerouted).ok);
  assert.throws(()=>design.remove(cfg,'in'));
  assert.throws(()=>design.add(cfg,'pick','bogus'));
  assert.throws(()=>design.add(cfg,'pick','insert',200));
});

test('a single weight change serves the same originals with no extra staff',()=>{
  const a=preset('ecommerce'),b=design.clone(a);
  design.locate(b,'pick').routes[1].weight=1;
  const r=compare.pair(a,b);
  assert(r.same);
  assert.equal(r.reference.resources.people,r.proposal.resources.people);
  assert.equal(r.gained,1207);assert.equal(r.lost,0);
  assert.equal(r.proposal.summary.counts.handed,4500);
  assert.equal(compare.csv(r).trim().split('\n').length,9001);
  const alt=compare.pair(a,compare.addUnit(a,'packA'));
  assert.equal(alt.proposal.summary.counts.handed,4500);
  assert(alt.proposal.summary.meanFlowMs<r.proposal.summary.meanFlowMs);
  assert.equal(compare.pair(a,{...a,seed:1704}).gained,null);
});

test('room resize, labels, manual positioning and custom parcel mix persist',async()=>{
  const h=page();
  h.click('configure');
  for(const [id,value] of Object.entries({facility:'Salidas · Área 2',width:35,depth:18,minutes:120,volume:1300,flagPct:25,heavyPct:15,travel:2.5,seed:870}))h.el(id).value=value;
  h.change('pattern','front');h.el('place').value='fit';h.click('update');
  h.click('apply');
  const c=(await report(h)).config;
  assert.deepEqual([c.name,c.width,c.depth,c.minutes,c.volume,c.flagPct,c.heavyPct,c.speed,c.seed,c.pattern],
    ['Salidas · Área 2',35,18,120,1300,25,15,2.5,870,'front']);
  assert(routes.plan(c).ok);
});

test('all CSV arrivals survive import, reporting and re-export',async()=>{
  const h=page(),csv='arrival_s,kind\n0,regular\n0,heavy\n8.25,flag\n';
  h.click('files');h.click('importRows');
  await upload(h,'csvFile',new Blob(['bad\nrow']));
  assert(h.el('error').textContent);
  await upload(h,'csvFile',new Blob([csv]));
  h.click('apply');h.click('finish');
  const r=await report(h);assert.deepEqual(r.config.feed,arrivals.parse(csv));
  h.click('files');h.click('exportRows');
  assert.deepEqual(arrivals.parse(await h.downloads.at(-1).text()),r.config.feed);
});

test('workflow selection supports hand edits, cycle detection and the matched outcomes export',async()=>{
  const h=page();
  h.click('templates');h.click('load-ecommerce');h.click('apply');h.click('buildTab');
  h.click('map');h.click('node1');
  assert.equal(h.el('choose').value,'pick');
  h.change('weight1','1');h.change('choose','packA');h.change('to0','pick');
  assert(h.el('apply').disabled);
  h.click('undo');h.click('evaluate');
  assert.match(h.el('analysis').textContent,/1,207/);
  h.click('pairExport');
  assert.equal((await h.downloads.at(-1).text()).trim().split('\n').length,9001);
  h.click('accept');h.click('finish');assert.equal(h.count('handed'),4500);
});

test('stops are retained in forecasts, history dialogs and project JSON editing',async()=>{
  const h=page();h.click('stop');h.click('step');
  const a=await report(h);
  h.click('forecast');assert.match(h.el('body').textContent,/offline/);h.click('close');
  h.click('trace');assert.match(h.el('body').textContent,/Arrival/);h.click('close');
  h.click('license');assert.match(h.el('legal').textContent,/MIT License/);h.click('code');
  const raw=h.el('json').value;
  h.el('json').value='{}';h.click('useJson');assert(h.el('error').textContent);
  h.el('json').value=raw;h.click('useJson');h.click('cancel');
  assert.deepEqual(await report(h),a);
});

test('search offers non-staffing and staffing changes and can accept one',()=>{
  const h=page(false,{setTimeout:fn=>{fn();return 1;}});
  h.click('templates');h.click('load-ecommerce');h.click('apply');
  h.click('improve');h.click('search');
  assert.match(h.el('experiments').textContent,/weight 3 to 1/);
  assert.match(h.el('experiments').textContent,/worker/);
  h.click('try0');h.click('accept');h.click('finish');
  assert.equal(h.count('handed'),4500);
});
