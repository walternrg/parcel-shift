'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {check}=require('../kit/spill-check.js');
const cfg={cutoff:157,goal:75,queueLimit:4,trigger:20,latest:75,breakMs:10,load:4,reset:1,
  times:{AA:10,AB:11,BA:12,BB:13},fresh:5,worn:8,wearAfter:2,slots:1,service:20,jamAt:24,jamMs:30};
const pair=(id,order,at,front,rear=front)=>({id,order,at,front,rear});
const row=(id,start,motion,stationary,reserve,done,free,serviceStart,exit)=>
  ({id,start,motion,stationary,reserve,done,free,serviceStart,exit});
const day={id:'D1',pairs:[
  pair('a','AA',0,69,68),pair('b','AB',20,74,94),
  pair('c','BA',20,129),pair('d','BB',25,157)
]};
// Five milliseconds of work precede the pause, fifteen follow it. Pair b
// releases the station exactly at latest. The worn transfer begins at c.
const run={rows:[
  row('a',0,4,14,14,19,20,19,69),row('b',20,24,35,69,74,75,74,94),
  row('c',85,89,101,101,109,110,109,129),row('d',110,114,127,129,137,138,137,157)
],summary:{pairs:4,stop:75,breakOK:true,peak:4,overMs:0,onTime:6,late:2,unfinished:0,
  blockedMs:36,maxOccupied:1,peakAt:25,firstOver:null,blocks:2,firstBlock:35,
  stationOnTime:8,drainedAt:157,pass:true}};
const ok=(...args)=>assert.deepEqual(check(...args),{ok:true,issues:[]});

test('Line audit reconciles hand-clocked work, a tied release and the deadline at cutoff',()=>{
  const args=[day,cfg,run],copy=structuredClone(args);
  ok(...args);
  assert.deepEqual(args,copy);
  const browser={};
  runInNewContext(readFileSync(require.resolve('../kit/spill-check.js'),'utf8'),browser);
  assert.equal(browser.ShiftSpillCheck.check(...args).ok,true);
  // Two pairs wait from 25 to 85. An odd place cannot fit half a pair.
  ok(day,{...cfg,queueLimit:3},{...run,summary:{...run.summary,firstOver:25,overMs:60,pass:false}});
  // Cutoff falls in the middle of d's wait, before c has left.
  ok(day,{...cfg,cutoff:128},{...run,summary:{...run.summary,stationOnTime:6,onTime:2,unfinished:4,blockedMs:35,pass:false}});
});

test('A reserved place counts before discharge, and a surprise block can make the break late',()=>{
  const d={id:'D2',pairs:[pair('a','AA',0,69),pair('b','AB',20,89),pair('c','BA',20,109)]};
  const c={...cfg,slots:2,jamAt:19};
  const x={rows:[
    row('a',0,4,14,14,19,20,49,69),row('b',20,24,35,35,40,41,69,89),
    row('c',41,45,57,69,77,78,89,109)
  ],summary:{pairs:3,stop:78,breakOK:false,peak:2,overMs:0,onTime:6,late:0,unfinished:0,
    blockedMs:12,maxOccupied:2,peakAt:20,firstOver:null,blocks:1,firstBlock:57,
    stationOnTime:6,drainedAt:109,pass:false}};
  ok(d,c,x);
  assert.equal(check(d,{...c,slots:1},x).ok,false);
  assert.equal(check(d,{...c,slots:3},x).ok,false);
  ok(d,{...c,latest:78},{...x,summary:{...x.summary,breakOK:true,pass:true}});
  // A 25 ms nominal cycle would end at 66. The checker must reject
  // claiming that it could not be admitted, despite the later blockage.
  const forecast=structuredClone(x);
  forecast.rows[2]=row('c',85,89,101,101,109,110,109,129);
  Object.assign(forecast.summary,{stop:75,breakOK:true,blockedMs:0,blocks:0,firstBlock:null,onTime:4,late:2,drainedAt:129});
  assert.equal(check(d,c,forecast).ok,false);
});

test('A forced break uses the whole nominal cycle including reset',()=>{
  const d={...day,pairs:day.pairs.slice(0,2)};
  const x={rows:[run.rows[0],row('b',50,54,65,69,74,75,74,94)],
    summary:{...run.summary,pairs:2,stop:40,peak:2,peakAt:20,onTime:2,blockedMs:4,blocks:1,
      firstBlock:65,stationOnTime:4,drainedAt:94,pass:false}};
  ok(d,{...cfg,latest:40},x);
  assert.equal(check(d,{...cfg,latest:41},x).ok,false);
  assert.equal(check(d,{...cfg,trigger:41,latest:41},x).ok,false);
});

test('Exits at outage start are final and a tied arrival does not trigger a break',()=>{
  const d={...day,pairs:day.pairs.slice(0,2)};
  const c={...cfg,jamAt:39,jamMs:11};
  const x={rows:[row('a',0,4,14,14,19,20,19,39),row('b',20,24,35,39,44,45,50,70)],
    summary:{...run.summary,pairs:2,stop:45,peak:0,peakAt:0,onTime:4,late:0,blockedMs:4,
      blocks:1,stationOnTime:4,drainedAt:70}};
  ok(d,c,x);
  const delayed=structuredClone(x);
  delayed.rows[0].exit=50;
  assert.equal(check(d,c,delayed).ok,false);
});

test('Events at cutoff affect peak, later events only affect the drain log',()=>{
  const d={id:'D3',pairs:[pair('a','AA',100,90),pair('b','AA',100,100),pair('c','AA',101,100)]};
  const c={...cfg,cutoff:100,queueLimit:0};
  const x={rows:[
    row('a',100,104,114,114,119,120,119,139),row('b',120,124,134,139,144,145,144,164),
    row('c',145,149,159,164,172,173,172,192)
  ],summary:{pairs:3,stop:20,breakOK:true,peak:2,overMs:0,onTime:0,late:0,unfinished:6,
    blockedMs:0,maxOccupied:0,peakAt:100,firstOver:100,blocks:0,firstBlock:null,
    stationOnTime:0,drainedAt:192,pass:false}};
  ok(d,c,x);
  ok(d,{...c,cutoff:114},{...x,summary:{...x.summary,peak:4,peakAt:101,overMs:14,maxOccupied:1}});
  assert.equal(check(d,c,{...x,summary:{...x.summary,stop:21}}).ok,false);
});

test('Reject incorrect clocks, pair order, invented totals and unreadable ledgers',()=>{
  function reject(edit){
    const x=structuredClone(run);
    edit(x);
    const result=check(day,cfg,x);
    assert.equal(result.ok,false);
    assert.ok(result.issues.length);
  }
  for(const key of Object.keys(run.rows[0])){
    reject(x=>x.rows[1][key]+=1);
    reject(x=>delete x.rows[3][key]);
  }
  for(const key of Object.keys(run.summary))
    reject(x=>x.summary[key]=typeof x.summary[key]==='boolean'?!x.summary[key]:x.summary[key]+1);
  reject(x=>x.rows.reverse());
  reject(x=>x.rows.pop());
  assert.equal(check(day,{...cfg,wearAfter:3},run).ok,false);
  for(const bad of [null,[],{rows:null},{get rows(){throw Error('PrivatePair');}}]){
    const result=check(day,cfg,bad);
    assert.equal(result.ok,false);
    assert.doesNotMatch(result.issues[0],/PrivatePair/);
  }
});

test('Production schedule agrees with the hand ledger and a millisecond census on 1,000 short shifts',()=>{
  const {simulate}=require('../kit/spill.js');
  assert.deepEqual(simulate(day,cfg),run);
  let seed=8084;
  function draw(n){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(n*seed/4294967296);
  }
  for(let i=0;i<1000;i++){
    const cutoff=draw(180)+2,latest=draw(cutoff),fresh=draw(8)+1;
    const c={cutoff,latest,trigger:draw(latest+1),breakMs:draw(cutoff-latest)+1,queueLimit:draw(12),
      goal:draw(100)+1,slots:draw(5)+1,load:draw(5)+1,reset:draw(5),times:{AA:3,AB:5,BA:2,BB:1},
      fresh,worn:fresh+draw(8),wearAfter:draw(12),service:draw(20)+1,jamAt:draw(cutoff+1),jamMs:draw(40)};
    let at=0;
    const pairs=Array.from({length:draw(12)+1},(_,j)=>
      pair('P'+j,['AA','BB','AB','BA'][draw(4)],at+=draw(10),draw(cutoff+1),draw(cutoff+1)));
    const {rows,summary}=simulate({id:'D',pairs},c);
    let peak=0,maxOccupied=0,overMs=0,blockedMs=0;
    for(let t=0;t<=cutoff;t++){
      let waiting=0,occupied=0;
      for(let j=0;j<rows.length;j++){
        const r=rows[j];
        if(pairs[j].at<=t&&t<r.start)waiting+=2;
        if(r.reserve<=t&&t<r.exit)occupied++;
        if(t<cutoff&&r.stationary<=t&&t<r.reserve)blockedMs++;
      }
      if(t<cutoff&&waiting>c.queueLimit)overMs++;
      peak=Math.max(peak,waiting);
      maxOccupied=Math.max(maxOccupied,occupied);
    }
    assert.deepEqual([summary.peak,summary.maxOccupied,summary.overMs,summary.blockedMs],
      [peak,maxOccupied,overMs,blockedMs]);
  }
});
