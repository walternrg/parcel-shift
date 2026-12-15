'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const M=require('../kit/machine.js');
const heavy={mass:45,length:.68,height:.42,mu:.35,resistance:.06};
const light={mass:5,length:.60,height:.27,mu:.07,resistance:.025};
const pair={lead:heavy,follow:light,speed:.78,delay:120};
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<=t,a+' vs '+b);
const front=b=>b.x+b.l/2;

test('Mixed loads retain independent traction, drag and braking margins in either order',()=>{
  const equal=M.simulatePair({...pair,follow:heavy});
  const mixed=M.simulatePair(pair),reverse=M.simulatePair({...pair,lead:light,follow:heavy});
  assert.equal(equal.summary.end,'complete');
  assert.equal(mixed.summary.end,'overrun');
  assert.ok(mixed.summary.margin>.05&&mixed.summary.followMargin<=0);
  assert.ok(mixed.frames.at(-1).boxes[1].v>.15);
  assert.equal(reverse.summary.end,'overrun');
  assert.ok(reverse.summary.margin<=0&&reverse.summary.followMargin>0);
  const close=M.simulatePair({...pair,speed:.75}),slower=M.simulatePair({...pair,speed:.70});
  assert.equal(close.summary.end,'complete');
  assert.ok(close.summary.followMargin>0&&close.summary.followMargin<.01);
  assert.equal(slower.summary.end,'complete');
  assert.ok(slower.summary.followMargin>.05&&slower.summary.margin>.10);
  assert.ok(slower.summary.duration>close.summary.duration);
  assert.ok(slower.summary.minSupport>0);
  const last=slower.frames.at(-1).boxes;
  near(2.4-front(last[0]),slower.summary.margin);
  near(1.2-front(last[1]),slower.summary.followMargin);
  for(const frame of [...slower.frames].reverse()){
    assert.equal(slower.sample(frame.ms),frame);
    for(const [i,load] of [heavy,light].entries()){
      const box=frame.boxes[i];
      assert.equal(box.id,i+1);
      assert.equal(box.mass,load.mass);
      assert.equal(box.l,load.length);
      assert.equal(box.h,load.height);
    }
    near(frame.zones.reduce((sum,z)=>sum+z.load,0),heavy.mass+light.mass);
  }
});

test('Beam and brake events point to the state sampled by the controller at every time step',()=>{
  for(const step of [1,2,4]){
    const r=M.simulatePair({lead:heavy,follow:{mass:8},delay:41},step);
    assert.equal(r.summary.end,'complete');
    const at=code=>r.events.find(x=>x.code===code).ms;
    for(const [i,e] of r.events.entries()){
      assert.equal(r.sample(e.ms).ms,e.ms);
      if(i)assert.ok(e.ms>=r.events[i-1].ms);
    }
    assert.ok(r.frames.every((f,i)=>!i||f.ms>r.frames[i-1].ms));
    for(const [code,box,beam] of [['eye3',0,.8],['eye4',0,2],['brake3',1,.8]]){
      const t=at(code),f=r.sample(t);
      assert.ok(front(f.boxes[box])>=beam);
      assert.ok(front(f.boxes[box])-beam<=.78*step/1000+1e-8);
      assert.ok(front(r.sample(t-1).boxes[box])<beam);
    }
    assert.equal(at('brake')-at('eye4'),Math.ceil(41/step)*step);
    const command=r.sample(at('brake')).boxes[0];
    near(front(r.frames.at(-1).boxes[0])-front(command),r.summary.braking);
  }
});

test('Start checks cover a failing follower even when the lead could move',()=>{
  for(const [follow,reason] of [[{mass:51},'overload'],[{width:.59},'width'],[{length:.59},'support'],[{mu:.04},'stall']]){
    const r=M.simulatePair({follow});
    assert.equal(r.summary.end,reason);
    assert.equal(r.summary.duration,0);
    assert.equal(r.frames.length,1);
    assert.ok(r.frames[0].boxes.every(o=>o.v===0));
  }
  const limited=M.simulatePair({follow:heavy,torqueFactor:.5});
  assert.equal(limited.summary.end,'stall');
  assert.equal(limited.summary.duration,0);
  for(const bad of [{lead:{cg:.41,height:.4}},{follow:{offset:.31,length:.6}},
    {lead:{mass:NaN}},{follow:{speed:.3}},{torqueFactor:1.01},{torqueFactor:.49},{gear:19},{delay:1.5}]){
    assert.throws(()=>M.simulatePair(bad));
  }
});

test('A centered base can roll while a shifted load loses support or overloads a roller',()=>{
  // At induction the rear roller is 190 mm behind center. With the mass
  // 160 mm aft, static pitch moments put 75% on that one roller.
  const a=M.simulatePair({lead:{mass:50,offset:-.16}});
  assert.equal(a.summary.end,'load');
  assert.equal(a.summary.duration,0);
  const b=M.simulatePair({follow:{offset:-.20}});
  assert.equal(b.summary.end,'unstable');
  assert.equal(b.summary.duration,0);
  const lead={height:.7,cg:.62,offset:-.17};
  const tilted=M.simulatePair({lead});
  assert.equal(tilted.summary.end,'unstable');
  assert.ok(tilted.summary.duration>0&&tilted.summary.minSupport<=0);
  assert.equal(M.simulatePair({lead:{...lead,offset:0}}).summary.end,'complete');
});

test('An obstructed lead stays fixed and the follower is measured against the waiting boundary',()=>{
  const r=M.simulatePair({lead:{mass:12,length:.72},follow:{mass:5,length:.72},jam:true});
  assert.equal(r.summary.end,'blocked');
  const hit=r.events.find(e=>e.code==='impact');
  near(r.summary.impulse,12*.78,1e-6);
  near(r.summary.impact,.5*12*.78**2,1e-6);
  for(const f of r.frames){
    if(f.ms<hit.ms)continue;
    near(front(f.boxes[0]),1.15);
    near(f.boxes[0].v,0);
    assert.ok(front(f.boxes[1])<0);
  }
  near(r.summary.followMargin,-front(r.frames.at(-1).boxes[1]));
});

test('Mixed energy reconciles with parcel travel and the rotating zones, including a moving failure',()=>{
  for(const speed of [.70,.78]){
    const r=M.simulatePair({...pair,speed}),last=r.frames.at(-1),e=r.summary.energy;
    const rolling=[heavy,light].reduce((total,q,k)=>total+
      q.mass*9.80665*q.resistance*(last.boxes[k].x-r.frames[0].boxes[k].x),0);
    const kinetic=last.boxes.reduce((sum,b)=>sum+b.mass*b.v**2/2,0)+
      last.zones.reduce((sum,z)=>sum+10*z.v**2/2,0);
    near(e.kinetic,kinetic);
    near(e.rolling,rolling,.0001);
    assert.ok(e.input>0&&e.brake>0&&e.sliding>0&&e.impact===0);
    near(e.input,e.brake+e.rolling+e.sliding+e.impact+kinetic,1e-6);
    assert.equal(r.summary.solverLimitSteps,0);
    if(r.summary.end==='overrun')assert.ok(kinetic>0);
    else near(kinetic,0);
  }
});
