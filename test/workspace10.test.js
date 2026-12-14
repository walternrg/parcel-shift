'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {page,report,upload}=require('./browser9.js');
const {network:N,Model,design,normalize,preset,check}=require('../main.js');
const ui=(hash='#floor',paint=false)=>page(paint,{location:{hash},setTimeout(fn,ms){if(ms<1000)fn();return 1;}});
const delayed=()=>{const data=N.demo();data.legs[0].delay=75;return data;};

test('a direct network link computes the recovery curve, traces parcel 764 and retains the original reference',async()=>{
  const h=ui('#network');
  assert.match(h.el('recover').textContent,/313 gained/);
  h.click('traceCandidate');
  assert.match(h.el('body').textContent,/2.663 seconds after/);
  assert.match(h.el('body').textContent,/35.37 minutes after/);
  h.click('goNet');h.click('pickTime9');
  assert.match(h.el('timePreview').textContent,/1,227 on time/);
  h.click('pickTime3');h.click('takeTime');
  assert.match(h.el('body').textContent,/313 gained · 0 lost/);
  h.click('traceCandidate');assert.match(h.el('body').textContent,/14.45 minutes before/);
  h.click('goNet');h.click('netSave');
  const saved=JSON.parse(await h.downloads.at(-1).text());
  assert.equal(saved.legs[2].depart,870);
  h.click('netCsv');assert.equal(await h.downloads.at(-1).text(),N.csv(N.run(saved)));
  h.click('close');h.click('networkTab');h.click('resetNet');
  assert.match(h.el('body').textContent,/1,563/);
  h.click('close');assert.equal((await report(h)).summary.now,331000);
});

test('a connected floor opens as an editable project with the exact measured feed and stable network draw keys',async()=>{
  const h=ui();
  h.click('networkTab');h.click('inspect-MAD');h.click('intoFloor');
  h.click('apply');h.click('finish');
  const r=await report(h);
  const expected=N.run(delayed(),{keepHub:'MAD'}).hubProject;
  assert.deepEqual(r.config,expected);assert.equal(r.summary.counts.handed,1900);
  assert.equal(r.config.feed[1563].key,764);
  assert(check(r).ok);
});

test('a leg delay keeps its loading cutoff while rescheduling moves it, cancellation cannot carry parcels',async()=>{
  const h=ui('#network');
  h.click('editLeg-Early');h.el('delay').value='15';h.click('saveTrip');
  assert.match(h.el('body').textContent,/0 gained · 0 lost/);
  h.click('editLeg-Early');h.change('operates','cancel');h.click('saveTrip');
  assert(h.el('netSweep').disabled);
  h.click('netSave');
  const d=JSON.parse(await h.downloads[0].text());
  assert.equal(N.run(d).legs[2].loaded,0);
  h.click('editLeg-West');h.el('dep').value='0';h.click('saveTrip');
  assert.match(h.el('error').textContent,/Cutoff/);
});

test('network import validates demand, saves custom inputs and resists markup in labels',async()=>{
  const h=ui('#network');h.click('netSettings');
  h.el('netCode').value='{"version":1}';h.click('loadNet');
  assert(h.el('error').textContent);
  const d=N.demo();d.name='<em>Example</em>';
  await upload(h,'openNet',new Blob([JSON.stringify(d)]));h.click('loadNet');
  assert.equal(h.el('error').textContent,'');
  assert.match(h.el('body').innerHTML,/&lt;em&gt;Example/);
  assert.match(h.el('body').textContent,/1,807/);
  h.click('netSave');assert.deepEqual(JSON.parse(await h.downloads[0].text()),N.normalize(d));
  h.click('close');h.click('networkStudy');h.click('close');h.click('networkTab');
  assert.match(h.el('body').textContent,/1,807/);
});

test('traffic peak, staging, projects and verified reports share the simulated transfer ledger',async()=>{
  const h=ui('#floor',true);h.click('traffic');
  assert.match(h.el('heatNote').textContent,/38 completed/);
  h.click('hotTile');h.click('configure');h.el('laneGap').value='3.0123';h.click('update');
  assert.match(h.el('error').textContent,/three decimals/);
  h.el('laneGap').value='3.012';h.click('update');h.click('apply');h.click('finish');
  const m=new Model({...preset(),laneGap:3.012});
  assert.deepEqual(await report(h),m.advance(m.end).report());
  assert(!h.el('laneNote').hidden);
  h.click('forecast');assert.match(h.el('body').textContent,/Shared aisles/);
});

test('zero gap preserves original shape and keys cannot alias explicit or default identities',()=>{
  assert.deepEqual(normalize({...preset(),laneGap:0}),preset());
  const feed=[{at:0,kind:'regular',key:2},{at:1,kind:'heavy'}];
  const a={...preset(),volume:2,feed};
  assert.throws(()=>normalize(a),/duplicates/);
  feed[1].key=1;
  assert(!design.sameInput(a,{...a,feed:feed.map(({at,kind})=>({at,kind}))}));
  for(const v of [0,1.5,-1,100001])assert.throws(()=>normalize({...a,feed:[{...feed[0],key:v},feed[1]]}));
  for(const laneGap of [-1,0.0001,60.001,null,'3'])assert.throws(()=>normalize({...a,laneGap}));
});

test('the large example uses the actual benchmark input and runs two schedules from the direct link',()=>{
  const {scenario}=require('../tools/network-benchmark.js');
  assert.deepEqual(require('../examples/network-scale.json'),scenario('delayed'));
  const h=ui('#scale');
  assert.match(h.el('body').textContent,/97,546/);
  assert.match(h.el('body').textContent,/888 gained · 0 lost/);
  assert.match(h.el('body').textContent,/2,340 in the reference/);
  assert.equal(h.el('whichLeg').value,'Run20');
  assert(!h.find('sweeping'));
});
