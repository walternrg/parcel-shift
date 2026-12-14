'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const F=require('../kit/field.js');
const C=require('../kit/config.js');
const Compare=require('../kit/compare.js');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const header='arrival_s,kind,status,end_s\n';
const straight=()=>({minutes:3,speed:1,stations:[
  {id:'source',type:'source',x:0,y:0,routes:[{to:'exit'}]},
  {id:'exit',type:'sink',x:1,y:0}
]});

test('observation CSV accepts quoted spreadsheet cells and tied arrivals at millisecond precision',()=>{
  const text='\ufeff"arrival_s",kind,"status",end_s\r\n"0.001",regular,handoff,5.1\r\n.001,flag,"refuse",.001\r\n60,heavy,unfinished,""\r\n';
  const rows=F.parse(text,1);
  assert.deepEqual(rows,[
    {id:1,at:1,kind:'regular',status:'handoff',end:5100},
    {id:2,at:1,kind:'flag',status:'refuse',end:1},
    {id:3,at:60000,kind:'heavy',status:'unfinished',end:null}
  ]);
  assert.deepEqual(F.parse(F.stringify(rows,1),1),rows);
  assert.throws(()=>F.stringify([...rows].reverse(),1));
  assert.throws(()=>F.stringify([{...rows[0],kind:'invalid'}],1));
  assert.throws(()=>F.stringify([{...rows[2],end:60000}],1));
  assert.throws(()=>F.stringify([{...rows[1],end:5}],1));
});

test('rejects ambiguous, incomplete, oversized or contradictory observations without quoting input values',()=>{
  const secret='SAMPLE_DO_NOT_ECHO';
  for (const bad of [
    '','0,regular,done,1','0,standard,handoff,1','0,regular,handoff,','0,heavy,refuse,',
    '1,regular,handoff,0','0.02,regular,refuse,0.03','0,regular,unfinished,0','60.01,flag,unfinished,',
    '59,flag,handoff,60.01','-1,flag,handoff,0','0.0001,flag,handoff,0','1e2,regular,unfinished,',
    '0,regular,handoff,1,'+secret,'0,'+secret+',handoff,2','0,regular,handoff,'+secret,
    '1,flag,unfinished,\n0,regular,handoff,1','0,regular,handoff,3\n\n'
  ]) assert.throws(()=>F.parse(header+bad,1),e=>!e.message.includes(secret));
  assert.throws(()=>F.parse('arrival_s,kind,status,end_s,'+secret+'\n',1),/four columns/);
  assert.throws(()=>F.parse(' '.repeat(8000001)),/8 million/);
  assert.throws(()=>F.parse(header+'0,flag,refuse,0\n'.repeat(100001)),/100,000/);
  assert.throws(()=>F.validate(straight(),header+'0,flag,handoff,1',{intervalMinutes:0}),/Chart interval/);
  assert.throws(()=>F.validate(straight(),header+'0,flag,handoff,1',{intervalMinutes:1.1}),/Chart interval/);
  assert.throws(()=>F.parse(header+'0,flag,handoff,1',1441),/Shift length/);
});

test('one second closed-form path verifies neutral arrival feed, class counts, matched errors and cutoff bins',()=>{
  const csv=header+'0,regular,handoff,1\n59,flag,handoff,61\n60,heavy,unfinished,\n90,regular,refuse,90\n179,flag,handoff,180\n180,heavy,unfinished,';
  const cfg=straight(), copy=structuredClone(cfg);
  const project=F.project(cfg,csv);
  assert.equal(project.volume,6);
  assert.deepEqual(project.feed,F.parse(csv,3).map(({at,kind})=>({at,kind})));
  assert.deepEqual(cfg,copy);
  const r=F.validate(cfg,csv,{intervalMinutes:1});
  assert.deepEqual([r.observed.handed,r.observed.refused,r.observed.unfinished],[3,1,2]);
  assert.deepEqual([r.predicted.handed,r.predicted.refused,r.predicted.unfinished],[5,0,1]);
  assert.deepEqual([r.matched.bothHanded,r.matched.sameStatus],[3,4]);
  assert.equal(r.matched.maeMs,1000/3);
  assert.equal(r.matched.biasMs,-1000/3);
  assert.equal(r.matched.p95AbsMs,1000);
  assert.equal(r.matched.confusion.refuse.handoff,1);
  assert.equal(r.matched.confusion.unfinished.handoff,1);
  assert.equal(r.matched.score,(2+1/301)/6);
  assert.deepEqual(r.intervals.map(i=>[i.observed,i.predicted,i.deltaTotal]),[[1,1,0],[1,3,2],[1,1,2]]);
  assert.equal(r.firstDrift.startMs,60000);
  assert.equal(r.peakDrift.startMs,60000);
  assert.deepEqual(r.byKind.map(k=>[k.kind,k.volume,k.matched.maeMs]),
    [['regular',2,0],['flag',2,500],['heavy',2,null]]);
  assert.equal(JSON.stringify(r).includes('"feed"'),false);
  assert.equal(F.validate(cfg,csv,{intervalMinutes:2}).intervals.at(-1).endMs,180000);
  const alternate=F.validate(cfg,csv.replace('handoff,1','unfinished,'));
  assert.deepEqual(alternate.predicted,r.predicted);
  assert.deepEqual(cfg,copy);
});

test('temporary drift is visible even when counts recover, and missing samples stay null',()=>{
  const r=F.validate(straight(),header+'59,flag,handoff,59.5',{intervalMinutes:1});
  assert.equal(r.firstDrift.deltaTotal,-1);
  assert.equal(r.peakDrift.deltaTotal,-1);
  assert.equal(r.intervals.at(-1).deltaTotal,0);
  const t=F.validate(straight(),header+'180,flag,unfinished,');
  assert.equal(t.firstDrift,null);
  assert.equal(t.peakDrift,null);
  assert.equal(t.matched.maeMs,null);
  assert.equal(t.observed.p95FlowMs,null);
  assert.equal(t.byKind[0].matched.score,null);
  assert.equal(t.matched.score,0);
  assert.equal(t.intervals.length,1);
  const u=F.validate(straight(),header+Array.from({length:20},(_,i)=>'0,flag,handoff,'+(i+1)).join('\n'));
  assert.equal(u.observed.p95FlowMs,19000);
  assert.equal(u.matched.p95AbsMs,18000);
});

test('training never sees holdout outcomes, keeps the original feed and flags regressions',()=>{
  const c=C.preset('minimal');
  c.stations[1].seconds=20;
  c.stations[1].variation=0;
  c.feed=[{at:3,kind:'heavy'}];
  c.volume=1;
  const original=structuredClone(c);
  const train=header+'0,regular,handoff,35';
  const test1=header+'1,regular,handoff,26', test2=header+'1,regular,handoff,36';
  const a=F.calibrate(c,train,test1,'work'), b=F.calibrate(c,train,test2,'work');
  assert.equal(a.afterSeconds,30);
  assert.equal(a.training.afterScore,0);
  assert.equal(a.baseline.matched.maeMs,0);
  assert.equal(a.holdout.matched.maeMs,10000);
  assert.equal(a.improved,false);
  assert.equal(b.improved,true);
  assert.deepEqual(a.training,b.training);
  assert.deepEqual(a.project,b.project);
  assert.deepEqual(a.project.feed,c.feed);
  assert.notEqual(a.project.feed,c.feed);
  assert.deepEqual(c,original);
  assert.throws(()=>F.calibrate(c,train,train+'.000\r\n','work'),/separate shift/);
  assert.throws(()=>F.calibrate(c,train,test1,'in'),/process/);
  const tied=F.calibrate(c,header+'14400,regular,unfinished,',test1,'work');
  assert.equal(tied.afterSeconds,20);
  assert.equal(tied.improved,false);
});

test('the browser and Node exports reproduce synthetic days and retain individual disagreement',()=>{
  const box={ShiftConfig:C,ShiftCompare:Compare};
  vm.runInNewContext(read('kit/field.js'),box);
  const train=read('examples/observed-training.csv'), day=read('examples/observed-demo.csv');
  assert.equal(box.ShiftField.trainingDemo(),train);
  assert.equal(box.ShiftField.demo(),day);
  const r=F.calibrate(C.preset('parcel'),train,day,'sort');
  assert.equal(r.beforeSeconds,8);
  assert.equal(r.afterSeconds,10.5);
  assert(r.improved);
  assert.equal(r.holdout.predicted.handed,r.holdout.observed.handed);
  assert.equal(r.holdout.volume-r.holdout.matched.sameStatus,4);
  assert.equal(r.holdout.matched.bothHanded,1996);
  assert.equal(Math.round(r.holdout.matched.maeMs),26802);
  assert.equal(Math.round(r.baseline.matched.maeMs),107819);
  assert.ok(r.holdout.peakDrift.deltaTotal < r.baseline.peakDrift.deltaTotal);
});
