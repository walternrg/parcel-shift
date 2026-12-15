'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const C=require('../kit/cart.js'),K=require('../kit/cart-check.js');
const {study}=require('../tools/cart-study.js');
const {page}=require('./browser9.js');
const settings={distance:5,breakAt:240,pause:30};

test('Retrieval is charged at intake on exactly the trial floor, preserving both demand and equipment',()=>{
  const p=C.example();
  const r=C.order(p,undefined,settings,4);
  assert.ok(K.check(r.base).ok&&K.check(r.trial).ok);
  assert.deepEqual(r.base.floor.rows,r.trial.floor.rows);
  assert.deepEqual(r.base.plan,r.trial.plan);
  assert.equal(p.seconds[0],8);
  assert.equal(r.base.floor.plan.seconds[0],8);
  assert.equal(r.trial.floor.plan.seconds[0],12);
  assert.deepEqual([r.base.summary.onTime,r.trial.summary.onTime,r.gained.length,r.lost.length],[1868,1917,107,58]);
  assert.equal(r.trial.floor.summary.peakOutside,238);
  assert.throws(()=>C.order(p,undefined,settings,-1));
  assert.throws(()=>C.order(p,undefined,settings,3600));
  assert.throws(()=>C.order(p,undefined,settings,.1234));
});

test('The queue study runs fixed normal, motion, break, handling and pickup conditions on a fresh seed',()=>{
  const report=study([991001]);
  assert.deepEqual(report.scenarios.map(({holdout:h})=>[h.base,h.trial,h.gained,h.lost,h.peakOutside]),[
    [1871,2000,129,0,72],[1828,2000,172,0,82],[1792,1993,201,0,129],
    [1803,2000,197,0,109],[1871,2000,129,0,136],[1871,1925,111,57,241]
  ]);
});

test('Queue deep link compares like routes and lets a reviewer see the new misses',{timeout:180000},()=>{
  const h=page(false,{location:{hash:'#queue'}}),{el,click}=h;
  const text=k=>el(k).textContent;
  assert.equal(el('ctOrder').getAttribute('aria-pressed'),'true');
  assert.match(text('ctScore'),/1,868.*2,000.*132/);
  click('ctD3');
  assert.match(text('ctConditions'),/adds 3 s/);
  assert.match(text('ctScore'),/1,868.*2,000/);
  click('ctD4');
  assert.match(text('ctEffect'),/107 newly on time.*58 newly missed/);
  click('ctTrace');assert.match(text('body'),/Lost \(58\)/);click('close');
  click('ctEdit');assert.equal(el('ctFextra').value,'4');
  assert.equal(el('ctFdistance').value,'5');
  el('ctFextra').value=3;click('ctApply');assert.ok(!el('modal').open,text('error'));
  assert.match(text('ctScore'),/1,868.*2,000/);
  click('ctLayout');assert.match(text('ctBase'),/12 m/);
  click('ctOrder');assert.match(text('ctBase'),/Arrival order/);
});
