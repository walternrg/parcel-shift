'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {incident,recovery,international,dock}=require('../main.js');
const {audit}=require('../kit/dock-audit.js');
const pair=incident.explain(recovery.run(international.demo()),'extra',764);
const before=dock.create(pair.before),after=dock.create(pair.after);
const limits={speed:1,accel:1,mu:.35};
const near=(x,y,eps=1e-10)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y);

function line(dist,ms){
  return {start:0,end:ms,ready:ms,sample:()=>({present:true}),
    runs:[{a:0,b:ms,from:0,to:dist,label:'test'}]};
}

test('Analytical demands match the recorded dock motion in both ramps and at cruise',()=>{
  const poses=before.marks.map(before.sample);
  const report=audit(before,limits);
  assert.equal(report.status,'complete');
  assert.equal(report.profileOK,false);
  assert.equal(report.windowOK,false);
  near(report.extraSeconds,6.244);
  assert.deepEqual(report.runs.map(r=>r.label),['scan','sort','out']);
  for(const [i,r] of report.runs.entries()){
    const {a,b}=before.runs[i],x=t=>before.sample(t).x;
    const velocity=t=>(x(t+10)-x(t-10))/.02;
    const acceleration=t=>(x(t+10)-2*x(t)+x(t-10))/.01**2;
    near(r.meters,x(b)-x(a));
    near(r.peakSpeed,velocity((a+b)/2));
    near(r.peakAccel,acceleration(a+100));
    near(r.peakAccel,-acceleration(b-100));
    near(r.requiredMu*9.80665,r.peakAccel);
    near(r.minSeconds,r.meters+1);
    near(r.extraSeconds,r.minSeconds-2);
  }
  assert.deepEqual(audit(after,limits),report);
  assert.deepEqual(before.marks.map(before.sample),poses);
  assert.equal(before.ready-before.cutoff,2660);
});

test('Minimum time covers triangular, boundary and cruising profiles in either direction',()=>{
  // 4 m/s cap, 2 m/s². Accelerating to full speed and braking takes 8 m.
  const config={speed:4,accel:2,mu:1};
  for(const [meters,ms] of [[2,2000],[8,4000],[12,5000]]){
    for(const sign of [-1,1]){
      const exact=audit(line(sign*meters,ms),config);
      near(exact.runs[0].minSeconds,ms/1000);
      assert.ok(exact.windowOK);
      assert.equal(exact.extraSeconds,0);
      const short=audit(line(sign*meters,ms-1),config);
      assert.equal(short.windowOK,false);
      near(short.extraSeconds,.001);
    }
  }
});

test('Grip and programmed acceleration constrain both acceleration and braking',()=>{
  const x=line(2,2000);
  const ideal=audit(x,{speed:4,accel:8,mu:1});
  assert.equal(ideal.profileOK,true);
  const limited=audit(x,{speed:4,accel:8,mu:2/9.80665});
  assert.equal(limited.windowOK,true);
  assert.equal(limited.profileOK,false);
  const [run]=limited.runs;
  assert.ok(run.speedOK&&run.accelOK&&!run.gripOK);
  near(limited.limits.effectiveAccel,2);
  near(run.minSeconds,2);
  const slow=audit(x,{speed:4,accel:1,mu:1}).runs[0];
  assert.ok(slow.speedOK&&!slow.accelOK&&slow.gripOK);
  near(slow.minSeconds,2*Math.sqrt(2));
  const capped=audit(x,{speed:.5,accel:8,mu:1}).runs[0];
  assert.ok(!capped.speedOK&&capped.accelOK&&capped.gripOK);
  near(capped.minSeconds,4.0625);
  assert.ok(audit(x,{speed:run.peakSpeed,accel:run.peakAccel,mu:run.requiredMu}).profileOK);
});

test('Reserved launch times exclude staging and slack on another leg cannot erase a shortfall',()=>{
  const clip=dock.create({hub:'A',at:[0,13000],p:{floor:[
    {type:'offer',hub:'A',at:0},
    {type:'depart',hub:'A',to:'scan',at:0,launchAt:2000,duration:1000},
    {type:'depart',hub:'A',to:'out',at:3000,duration:10000}
  ]}});
  const result=audit(clip,limits);
  assert.deepEqual(result.runs.map(r=>r.seconds),[1,10]);
  assert.deepEqual(result.runs.map(r=>r.windowOK),[false,true]);
  near(result.extraSeconds,4.622);
});

test('Missing, refused, partial, empty and inconsistent paths never pass by default',()=>{
  const refused=dock.create({hub:'A',p:{end:1,floor:[
    {type:'offer',hub:'A',at:1},{type:'refuse',hub:'A',at:1}]},at:[1]});
  const unfinished=dock.create({...pair.before,at:[pair.before.at[0]]});
  const partial={...before,ready:before.end+1},truncated={...before,runs:before.runs.slice(0,-1)};
  const malformed=[
    {...before,runs:[before.runs[0],before.runs[0]]},
    {...before,runs:[before.runs[0],before.runs[2]]},
    {...before,ready:before.ready-1},line(NaN,100),line(1,0),line(1,-100)
  ];
  for(const [status,clips] of Object.entries({absent:[undefined,refused],
    incomplete:[unfinished,partial,truncated],empty:[{...before,runs:[]}],invalid:malformed})){
    for(const clip of clips){
      const result=audit(clip,limits);
      assert.equal(result.status,status);
      assert.deepEqual(result.runs,[]);
      assert.equal(result.profileOK,null);
      assert.equal(result.windowOK,null);
      assert.equal(result.extraSeconds,null);
    }
  }
});

test('Reject invalid limits and behave identically without Node globals',()=>{
  for(const key of Object.keys(limits)){
    for(const value of [0,-1,Infinity,NaN,'1',null,undefined]){
      assert.throws(()=>audit(before,{...limits,[key]:value}),RangeError);
    }
  }
  assert.throws(()=>audit(before,{...limits,speed:Number.MIN_VALUE}),RangeError);
  const sandbox={};
  runInNewContext(readFileSync(require.resolve('../kit/dock-audit.js'),'utf8'),sandbox);
  assert.equal(JSON.stringify(sandbox.ShiftDockAudit.audit(before,limits)),JSON.stringify(audit(before,limits)));
});
