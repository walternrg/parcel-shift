'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const U=require('../kit/unload.js'),M=require('../kit/machine.js'),P=require('../kit/physics.js');
const C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const physics=require('../examples/physics.json'),cell=require('../examples/cell.json');
const g=9.80665,near=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,a+' vs '+b);
const day=(id,due=3600000)=>[{id,pairs:[{id:'1',at:1500000,order:'AB',front:due,rear:due}]}];
const build=(changes={},report=physics,second=day('Y'))=>
  U.build(report,cell,{...U.example(),...changes},day('X'),second);

test('All 288 roller stops supply transfer geometry. Waiting clearance cannot substitute for a parked center',()=>{
  const r=build(),s=r.support;
  assert.equal(s.tests,288);
  assert.equal(s.tests,physics.chosen.flatMap(x=>x.steps).length+physics.challenge.timings.length);
  for(const [pose,least] of [[s.example,false],[s.least,true]]){
    const pair=P.settings(physics.settings,pose.conditions,r.speed);
    const f=M.simulatePair(pair,pose.step).frames.at(-1);
    const scene=U.scene(r,'proposed',least);
    assert.deepEqual(scene.boxes.map(b=>b.x),f.boxes.map(b=>b.x));
    for(const [i,b] of scene.boxes.entries()){
      const u=b.x-(i===0?1.2:0);
      const rails=scene.blades.filter(z=>z>=u-b.length/2+.005&&z<=u+b.length/2-.005);
      assert.equal(b.belts,rails.length);
      near(b.margin,Math.min(u+b.offset-rails[0],rails.at(-1)-u-b.offset));
    }
  }
  // A tighter waiting boundary can change minimum clearance without
  // moving the parked follower. Preserve the end positions for transfer.
  const tighter=structuredClone(physics);
  for(const row of tighter.chosen)for(const m of row.steps)m.follow=m.margin=.05;
  assert.deepEqual(build({},tighter).support,s);
  near(s.least.margin,.137089401033);
});

test('Missing or invalid stops, lost support, blocked drive and failed physics withhold the forecast',()=>{
  for(const mutate of [r=>r.challenge.parked.pop(),r=>r.chosen[0].steps[0].parked=null,
    r=>r.challenge.parked[0][1]=NaN]){
    const r=structuredClone(physics);mutate(r);
    assert.throws(()=>build({},r));
  }
  const shifted=structuredClone(physics);shifted.challenge.parked.at(-1)[1]=.35;
  for(const r of [build({},shifted),build({drag:65}),build({offset:130}),build({liftN:634})]){
    assert.equal(r.status,'geometry-blocked');assert.ok(r.support.issues.length);
    assert.equal(r.proposed,undefined);assert.equal(r.compact,undefined);
  }
  assert.equal(build({},{...physics,status:'sensitive'}).status,'physics-blocked');
  for(const change of [{gap:61},{distance:679},{muB:.0701},{target:Infinity},{watts:0},{wait:-1},{extra:1}])
    assert.throws(()=>U.normalize({...U.example(),...change}));
});

test('Vertical load includes moving hardware. A stronger lift cannot retain an unrestrained carton past gravity',()=>{
  const r=build({liftN:635}),s=r.unloader;
  // Approximate peak lift acceleration directly from velocities.
  const t=s.lift/1000,dt=t/4000,v=u=>U.move(s.stroke/1000,t,u).v;
  let peak=0,impulse=0;
  for(let i=0;i<4000;i++){
    const a=(v((i+1)/4000)-v(i/4000))/dt;
    peak=Math.max(peak,a);impulse+=(s.liftKg+45)*(g+a)*dt;
  }
  near(impulse,60*g*t);near(r.support.need,60*(g+peak),.0001);
  assert.ok(r.support.need>634&&r.support.need<635);
  const fast=build({lift:84,liftN:5000}),slower=build({lift:85,liftN:5000});
  assert.ok(fast.support.up>g&&fast.support.need<5000);
  assert.equal(fast.status,'geometry-blocked');
  assert.ok(slower.support.up<g&&slower.proposed);
});

test('Side motion starts only after the lift, comes to rest before confirmation and rewinds deterministically',()=>{
  const r=build(),s=r.unloader;
  for(const name of ['compact','proposed']){
    const m=r[name],begin=s.response+s.lift,end=begin+m.travel,f=t=>U.frame(r,name,t);
    assert.equal(m.duration,end+s.confirm+s.lower);
    assert.equal(f(0).lift,0);near(f(s.response+s.lift/2).lift,.5);
    for(const t of [0,s.response,begin,end,end+s.confirm,m.duration]){
      near(f(t).v,0);near(f(t).a,0);near(f(t).y,t>=end?m.mm/1000:0);
    }
    const mid=f(begin+m.travel/2);
    near(mid.y,m.mm/2000);near(mid.v,m.peak.speed);near(mid.lift,1);
    near(f(end+s.confirm+s.lower/2).lift,.5);near(f(m.duration).lift,0);
    assert.deepEqual(mid,f(begin+m.travel/2));
    assert.throws(()=>f(-1));assert.throws(()=>f(m.duration+1));
  }
});

test('The limiting constraint changes with belt grip, mass, stability and drive settings',()=>{
  const r=build(),s=r.unloader;
  near(r.support.limits.B.grip,.07*.8*.85*g);
  assert.equal(r.proposed.limit,'B grip');
  assert.ok(r.proposed.peak.accel<=r.support.limits.B.grip&&r.proposed.requested.accel>r.support.limits.B.grip);
  assert.equal(build({gripPct:66}).compact.pass,false);
  assert.equal(build({muB:.2}).status,'passed');
  for(const [changes,limit] of [[{force:20},'A force'],[{watts:8},'power'],[{speed:.2},'speed'],
    [{offset:127},'B stability'],[{jerk:.1},'jerk'],[{accel:.15},'acceleration']]){
    const m=build(changes).proposed;
    assert.equal(m.limit,limit);assert.ok(m.duration>r.proposed.duration);
    assert.ok(m.peak.force<=(changes.force??s.force)&&m.peak.powerBound<=(changes.watts??s.watts));
    assert.equal(m.audit.ok,true);
  }
});

test('The longest admissible travel includes a wait on every pair and rounds motion time up',()=>{
  const r=build();
  assert.equal(r.maxDistance,747);
  assert.equal(build({distance:747}).proposed.duration,4000);
  assert.equal(build({distance:748}).proposed.pass,false);
  assert.equal(build({wait:389}).compact.pass,true);
  assert.equal(build({wait:390}).maxDistance,null);
  assert.equal(build({target:500}).proposed.requested,null);
  const missed=build({muB:.2},physics,day('Y',1500000));
  assert.ok(missed.proposed.slack>=missed.unloader.wait);
  assert.equal(missed.status,'miss');assert.equal(missed.proposed.delayed.test.failedDays,1);
});

test('Preserve the stop trigger and recalculate the daily stop and queue for each transfer duration',()=>{
  const r=U.study(physics);
  assert.equal(r.trigger,cell.stress.trigger);assert.equal(r.trigger,265*60000);
  assert.equal(r.proposed.duration,4564);assert.equal(r.compact.duration,3861);
  assert.equal(r.proposed.pass,false);assert.equal(r.compact.pass,true);
  for(const m of [r.proposed,r.compact])for(const [which,wait] of [['standard',0],['delayed',250]]){
    const q=m[which].test,w=q.worst,plan={...cell.plan,unload:m.duration+wait};
    assert.equal(q.runs,144);assert.equal(q.parcels,288000);assert.equal(q.unload,plan.unload);
    const d=I.sample(9,24).find(x=>x.id===w.id),shift=C.shift(d,w.offset),times=cell.timing[w.key];
    const stop=C.idleStop(shift,plan,times,r.trigger),run=C.simulate(shift,plan,times,stop);
    assert.equal(w.stop,stop);assert.equal(run.summary.peak,q.peak);assert.equal(run.summary.late,w.late);
    assert.equal(q.spare,plan.queueLimit-q.peak);
  }
});
