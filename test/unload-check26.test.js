'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {check}=require('../kit/unload-check.js');

function law(d=1.05,t=3.29){
  return {distance:d,seconds:t,speed:15*d/(8*t),accel:10*d/(Math.sqrt(3)*t**2),jerk:60*d/t**3,
    move(u){
      return {x:d*u**3*(10-15*u+6*u**2),v:30*d/t*u**2*(1-u)**2,
        a:60*d/t**2*u*(1-u)*(1-2*u),j:60*d/t**3*(1-6*u+6*u**2)};
    }};
}
function sampleFault(transform){
  const r=law();
  return check({...r,move:u=>transform(u,r.move(u))});
}
function rejected(result){
  assert.equal(result.ok,false);
  assert.ok(result.checks.length>0&&result.checks.some(x=>!x.ok));
  assert.ok(result.checks.every(x=>Number.isFinite(x.actual)&&Number.isFinite(x.expected)));
  return result.checks.filter(x=>!x.ok).map(x=>x.name);
}
test('Independent control points, extrema and half-cycle integrals agree over the motion range',()=>{
  for(const [distance,seconds] of [[.5,120],[2,.5],[.79,11.1],[1.05,3.29]]){
    const r=law(distance,seconds),{move}=r;
    let n=0;
    const result=check({...r,move:u=>{n++;assert.ok(u>=0&&u<=1);return move(u);}});
    assert.ok(result.ok,JSON.stringify(result.checks.filter(x=>!x.ok)));
    assert.ok(n>500);
    assert.equal(new Set(result.checks.map(x=>x.name)).size,16);
    const value=name=>result.checks.find(x=>x.name===name).actual;
    assert.ok(Math.abs(value('Peak acceleration')/r.accel-1)<1e-8);
    assert.ok(Math.abs(value('Accelerating · work per mass')/(.5*r.speed**2)-1)<1e-8);
    assert.ok(Math.abs(value('Braking · work per mass')/(.5*r.speed**2)+1)<1e-8);
    assert.ok(Math.abs(value('Braking · travel')-distance/2)<1e-9);
  }
});
test('Peak claims, endpoint rest, interior derivatives and the work balance fail independently',()=>{
  const r=law();
  for(const [key,name] of [['speed','Peak speed'],['accel','Peak acceleration'],['jerk','Peak jerk']])
    assert.deepEqual(rejected(check({...r,[key]:r[key]*.99})),[name]);
  for(const [key,name] of [['x','Endpoint position error'],['v','Endpoint speed'],['a','Endpoint acceleration']])
    for(const end of [0,1])assert.ok(rejected(sampleFault((u,m)=>u===end?{...m,[key]:m[key]+.01}:m)).includes(name));
  // A pointwise fault in jerk leaves all endpoints, peaks and integrals intact.
  assert.deepEqual(rejected(sampleFault((u,m)=>u===.25?{...m,j:0}:m)),['Jerk · max profile error']);
  // Reversing just the braking force preserves its magnitude and corrupts
  // the sign of the specific work while leaving the speed trace unchanged.
  const names=rejected(sampleFault((u,m)=>u>.5?{...m,a:-m.a}:m));
  assert.ok(names.includes('Braking · work per mass'));
  assert.ok(names.includes('Braking · speed change'));
  assert.ok(!names.includes('Accelerating · work per mass'));
});
test('Malformed inputs and nonfinite samples return a bounded failure record in Node and the offline bundle',()=>{
  const ctx={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/unload-check.js'),'utf8'),ctx);
  for(const run of [check,ctx.ShiftUnloadCheck.check]){
    assert.equal(run(law()).ok,true);
    for(const r of [null,undefined,{},...[
      {seconds:0},{distance:NaN},{speed:Infinity},{jerk:-1},{accel:null},{move:()=>null},
      {move:()=>({x:0,v:NaN,a:0,j:Infinity})},{move:()=>({x:0,v:1e308,a:1e308,j:0})},
      {move(){throw Error('Private');}}
    ].map(x=>({...law(),...x}))]){
      const result=run(r);
      rejected(result);
      assert.doesNotMatch(JSON.stringify(result),/Private/);
    }
  }
});
