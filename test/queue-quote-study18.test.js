'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {study}=require('../tools/queue-quote-study.js');

test('Fixed quote comparisons exclude a perfect shift that needs five extra outside spaces',()=>{
  for(const bad of [0,25,1.2,'2'])assert.throws(()=>study(bad));
  const {firstSeed,lastSeed,exampleSeed,holdoutShifts,checks,replayChecks,fifo,scenarios}=study(5);
  assert.deepEqual([firstSeed,lastSeed,exampleSeed,holdoutShifts,checks,replayChecks],[993001,993005,5721,5,144,6]);
  assert.deepEqual(scenarios.map(x=>x.extra),[3,3.25,4]);
  assert.deepEqual(fifo.example,{alternative:'route',purchase:'both',best:'both',advantage:1125000});
  assert.equal(fifo.holdout.positive,5);
  assert.deepEqual(fifo.holdout.advantage,{min:125000,max:1575000});
  const [fast,slower,slowest]=scenarios;
  assert.deepEqual(fast.example,{alternative:'dueRoute',purchase:'dueBoth',best:'dueRoute',advantage:-2875000});
  assert.deepEqual(fast.holdout.plans.dueRoute,{
    onTime:10000,late:0,unfinished:0,peakOutside:155,peakSeed:993005,fits:4});
  assert.equal(fast.holdout.plans.dueBoth.fits,5);
  assert.deepEqual(fast.holdout.selected,{alternative:'dueRoute',purchase:'dueBoth',
    positive:0,negative:4,tied:0,unavailable:1,advantage:{min:-2875000,max:-2875000}});
  const replay=fast.holdout.peakReplay;
  assert.equal(replay.seed,993005);
  assert.deepEqual(replay.alternative,{id:'dueRoute',peak:155,peakAt:23386255,
    firstOver:22895113,lastOver:23456088,overMs:362830,excess:5});
  assert.deepEqual(replay.purchase,{id:'dueBoth',peak:136,peakAt:23386255,
    firstOver:null,lastOver:null,overMs:0,excess:0});
  assert.deepEqual([replay.gained,replay.lost],[0,0]);
  for(const {holdout:h} of scenarios){
    assert.equal(Object.keys(h.plans).length,8);
    for(const m of Object.values(h.plans))assert.equal(m.onTime+m.late+m.unfinished,10000);
    for(const id of ['keep','route','equipment','both'])assert.deepEqual(h.plans[id],fast.holdout.plans[id]);
  }
  for(const {example,holdout:h} of [slower,slowest]){
    assert.deepEqual(example,fifo.example);
    assert.deepEqual(h.selected,fifo.holdout);
    assert.deepEqual(h.committedAt3s,{alternative:'dueRoute',purchase:'dueBoth',
      positive:0,negative:0,tied:0,unavailable:5,advantage:null});
  }
  assert.equal(slower.holdout.plans.dueRoute.onTime,10000);
  assert.equal(slower.holdout.plans.dueBoth.fits,1);
  assert.ok(slowest.holdout.plans.dueRoute.unfinished>0);
});
