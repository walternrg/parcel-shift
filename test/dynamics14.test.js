'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {simulate,support}=require('../kit/machine.js');

// Independent checks on limiting cases. The reference calculations do not
// call the drive, traction or timing routines used by the simulation.
const g=9.80665;
function near(actual,expected,tol=1e-7){
  assert.ok(Math.abs(actual-expected)<=tol,actual+' differs from '+expected+' by more than '+tol);
}
const nominal=simulate();
const heavy=simulate({mass:50,gear:30,accel:.2,resistance:.12,speed:.25});
const obstructed=simulate({jam:true});

test('Vertical reactions balance gravity and account for the overturning moment at a seam',()=>{
  const carton={x:0,mass:30,l:.60,h:.40,a:0};
  const flat=support(carton);
  // Roller centres at ±60, ±180 and ±300 mm, three in each zone.
  assert.equal(flat.count,6);
  assert.equal(flat.stable,true);
  near(flat.peak,30*g/6);
  near(flat.loads[1],15*g);
  near(flat.loads[2],15*g);
  // The linear load gradient must give moment -m*a*h/2. The sum of
  // squared distances across these six supports is 0.252 m².
  const shifted=support({...carton,a:2});
  const gradient=-(30*2*.20)/.252;
  near(shifted.loads[1],15*g-.54*gradient);
  near(shifted.loads[2],15*g+.54*gradient);
  near(shifted.peak,5*g-.30*gradient);
  assert.equal(support({...carton,a:2*g}).stable,false);
});

test('Start from rest accounts for roller inertia and steady resistance before changing zones',()=>{
  const t=.104,frame=nominal.sample(104);
  near(frame.boxes[0].v,1.2*t);
  near(frame.boxes[0].x-nominal.frames[0].boxes[0].x,.5*1.2*t*t);
  near(frame.zones[1].travel,.5*1.2*t*t);
  near(frame.zones[1].force,(12+10)*1.2+12*g*.06,1e-5);
  near(frame.boxes[1].v,0);
});

test('A slow ramp at high resistance still launches when rated drive force exceeds drag',()=>{
  // A short iteration budget can leave this carton incorrectly at rest.
  const force=2.13*.82/.025;
  const accel=(force-50*g*.12)/(50+10);
  assert.ok(accel>0&&accel<.2);
  const frame=heavy.sample(104);
  near(frame.boxes[0].a,accel,1e-5);
  near(frame.boxes[0].v,accel*.104,1e-5);
  near(frame.zones[1].force,force,1e-5);
  assert.equal(heavy.summary.end,'complete');
});

test('With insufficient grip the carton accelerates at the friction limit as rollers outrun it',()=>{
  const run=simulate({mu:.10,resistance:.06,speed:.35});
  const f=run.sample(104),box=f.boxes[0];
  const accel=(.10-.06)*g;
  near(box.a,accel);
  near(box.v,.104*accel);
  near(f.zones[1].v,.104*1.2);
  near(box.slip,.104*(1.2-accel));
});

test('Sensor lag adds travel to the kinematic stopping distance and results converge at 1 ms',()=>{
  const fine=simulate({},1);
  // The reference drive cruises at 0.78 m/s, then brakes at 1.2 m/s².
  const braking=.78**2/(2*1.2);
  for(const run of [nominal,fine]){
    assert.equal(run.summary.end,'complete');
    near(run.summary.braking,braking,1e-5);
    near(run.summary.stopping,.78*.040+braking,.78*.002+1e-5);
    near(run.summary.stopping+run.summary.margin,.40);
  }
  near(nominal.summary.duration,fine.summary.duration,6);
  near(nominal.summary.margin,fine.summary.margin,.002);
});

test('A blocked carton loses its incident momentum once and remains against the stop',()=>{
  const {summary:s,frames,events}=obstructed;
  assert.equal(s.end,'blocked');
  near(s.impact,.5*12*.78**2);
  near(s.impulse,12*.78);
  assert.equal(events.filter(e=>e.code==='impact').length,1);
  for(const f of frames){
    const a=f.boxes[0];
    assert.ok(a.x+a.l/2<=1.15+1e-10);
    if(f.impact){
      near(a.x+a.l/2,1.15);
      near(a.v,0);
      near(f.impact,s.impact);
    }
  }
  assert.ok(frames.at(-1).zones.every(z=>z.v<1e-5));
});

test('Sampled load is conserved through transfers and motors stay within the force and power budgets',()=>{
  for(const run of [nominal,heavy,obstructed]){
    assert.ok(run.summary.peakPower<=50*.82+1e-6);
    const maxForce=(run===heavy?2.13:1.27)*.82/.025;
    assert.ok(run.summary.peakForce<=maxForce+1e-6);
    for(const f of run.frames){
      near(f.zones.reduce((sum,z)=>sum+z.load,0),2*run.config.mass);
      assert.ok(f.zones.every(z=>z.load>=0&&z.load<=50+1e-7&&z.v>=0));
      assert.ok(f.boxes.every(b=>b.rollers>=5&&b.peak<=350&&b.v>=0));
      const [a,b]=f.boxes;
      assert.ok(a.x-a.l/2>=b.x+b.l/2);
    }
  }
});
