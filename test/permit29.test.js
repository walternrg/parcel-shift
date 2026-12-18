'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Z=require('../kit/solve.js'),S=require('../kit/spill.js');

// Tiny integer-millisecond fixtures let the audit stop after every tick.
// All reference durations are fixed before the first admission.
const times={AA:1,AB:1,BA:2,BB:3};
const model={status:'ready',trigger:10,plan:{cutoff:300,goal:50,queueLimit:24,breakMs:100,
    latest:50,load:4,reset:0},
  fresh:{total:1},worn:{total:1},times:{nominal:times,slow:times},
  receiver:{slots:1,expanded:2,wearAfter:0,service:1,jamAt:0,jamMs:20,restoreMs:3}};
const policy={...Z.example(),loaderMs:15,loaderTarget:7,protectDeadlines:true,referenceCost:0};
const original=Z.baseline(model);
const upgrade={...original,protect:true,fast:true,gate:true};
const day=(...arrivals)=>({id:'D',pairs:arrivals.map((at,i)=>({id:'P'+i,at,order:'AA',front:200,rear:200}))});
function replay(d,feed,recv=[],plan=upgrade){
  const info={key:'nominal',feed,recv,loaderPad:0,receiverPad:0};
  const a=Z.config(model,policy,original,info),before=S.simulate(d,a);
  const b=Z.config(model,policy,plan,info,before.summary.stop);
  const after=S.simulate(d,b);
  return {a,b,before,after,...S.compare(d,before,after,a.cutoff)};
}

test('Waiting for the reference break protects a pair that arrives during the earlier idle gap',()=>{
  const d=day(0,15);
  d.pairs[1].front=28;
  const local=replay(d,[1],[],{...upgrade,gate:false}),gated=replay(d,[1]);
  assert.deepEqual([local.before.summary.stop,local.after.summary.stop,local.lost],[27,13,1]);
  assert.deepEqual([gated.b.trigger,gated.after.summary.stop,gated.lost],[27,27,0]);
  assert.equal(gated.before.rows[1].exit,28);
  assert.equal(gated.after.rows[1].exit,22);
});

test('An arrival at the trigger can start work. The latest permitted time caps a delayed reference',()=>{
  assert.equal(replay(day(0,10),[]).b.trigger,16);
  assert.equal(replay(day(0,11),[]).b.trigger,10);
  const q=replay(day(0,90),[1,14,28,42]);
  assert.equal(q.before.summary.stop,62);
  assert.equal(q.before.summary.breakOK,false);
  assert.equal(q.b.trigger,50);
  assert.equal(q.after.summary.stop,50);
  assert.equal(q.after.summary.breakOK,true);
});

test('Reference permission alone cannot guarantee a deadline. Faster admission can incur an interruption',()=>{
  const d=day(0,22);
  d.pairs[1].front=d.pairs[1].rear=124;
  const {before,after,b,gained,lost}=replay(d,[0,9]);
  assert.equal(before.summary.pass,true);
  assert.equal(after.summary.pass,true);
  assert.deepEqual([before.summary.stop,b.trigger,after.summary.stop],[10,10,20]);
  assert.deepEqual(before.rows.map(x=>x.exit),[117,123]);
  assert.deepEqual(after.rows.map(x=>x.exit),[21,127]);
  assert.deepEqual([gained,lost],[0,2]);
  assert.deepEqual(Z.reasons(after.summary,b,policy,lost),['promise']);
  assert.deepEqual(Z.reasons(after.summary,b,{...policy,protectDeadlines:false},lost),[]);
});

test('A gated plan requires a valid signal and an enabled reference controller',()=>{
  const info={key:'nominal',feed:[],recv:[]};
  for(const early of [undefined,null,NaN,9,10.5,Infinity])
    assert.throws(()=>Z.config(model,policy,upgrade,info,early),/reference/i);
  for(const patch of [{retime:false},{protectDeadlines:false},{referenceCost:-1}])
    assert.throws(()=>Z.config(model,{...policy,...patch},upgrade,info,10),/reference/i);
  assert.throws(()=>Z.config(model,policy,{...upgrade,trigger:11},info,10),/reference/i);
});

// Rebuild the two clocks using only observations through t. Compare the
// release of permission and the entire history already visible at t.
// The date of a still-future break is deliberately never compared.
function observed(result,t){
  const events=[];
  for(const [i,row] of result.rows.entries()){
    for(const phase of ['start','motion','stationary','reserve','done','free','serviceStart','exit'])
      if(row[phase]<=t)events.push([i,phase,row[phase]]);
  }
  return [result.summary.stop<=t?result.summary.stop:null,events];
}
test('Deleting all future fault starts and arrivals leaves prior permission, admissions and exits unchanged',()=>{
  let seed=4312;
  function random(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;}
  const samples=[
    [day(10,11,17),[2],[0]],
    [day(27,40),[2,18],[31]],
    [day(0,15),[1],[]],
    [day(0,22),[0,9],[]],
    [day(0,90),[1,14,28,42],[]],
    [day(0,0,10,16,24,27,46,72),[10,30,31],[5,24,48]]
  ];
  for(let i=0;i<20;i++){
    const starts=n=>Array.from({length:n},()=>random(86)).sort((a,b)=>a-b);
    const d=day(0,...starts(9));
    for(const x of d.pairs)x.order=['AA','AB','BA','BB'][random(4)];
    samples.push([d,starts(3),starts(4)]);
  }
  for(const [d,feed,recv] of samples){
    const full=replay(d,feed,recv);
    for(let t=0;t<=model.plan.cutoff;t++){
      const prefix={...d,pairs:d.pairs.filter(x=>x.at<=t)};
      if(!prefix.pairs.length){
        // Before the first observed arrival, the line is idle.
        const idle=t>=model.trigger;
        assert.equal(full.b.trigger<=t,idle);
        for(const x of [full.before,full.after])assert.deepEqual(observed(x,t),[idle?model.trigger:null,[]]);
        continue;
      }
      const short=replay(prefix,feed.filter(s=>s<=t),recv.filter(s=>s<=t));
      const permitted=t>=Math.min(model.plan.latest,short.before.summary.stop);
      assert.equal(full.b.trigger<=t,permitted);
      assert.deepEqual(observed(full.before,t),observed(short.before,t));
      assert.deepEqual(observed(full.after,t),observed(short.after,t));
    }
  }
});
