'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {machine:{simulate,simulateOne}}=require('../main.js');

const near=(actual,expected,epsilon=1e-7)=>assert.ok(Math.abs(actual-expected)<=epsilon,
  'Expected '+actual+' to be within '+epsilon+' of '+expected);
function finiteRun(run){
  assert.equal(run.summary.closest,null);
  JSON.stringify(run,(_,value)=>{
    if(typeof value==='number')assert.ok(Number.isFinite(value));
    return value;
  });
  assert.ok(run.frames.every(f=>f.boxes.length===1&&f.boxes[0].id===1));
  assert.ok(run.events.every(e=>!['follow','clear','wait','brake3','collision'].includes(e.code)));
}

test('The isolated cycle powers only the three participating zones and carries one measured load',()=>{
  const run=simulateOne(),pair=simulate();
  finiteRun(run);
  assert.deepEqual(Object.keys(run.summary),Object.keys(pair.summary));
  assert.equal(pair.summary.duration,6086);
  assert.equal(run.summary.duration,4260);
  assert.equal(run.summary.duration,pair.summary.arrived);
  assert.equal(run.summary.end,'complete');
  assert.equal(run.summary.arrived,run.summary.duration);
  assert.equal(run.summary.followerOnlyMs,pair.summary.followerOnlyMs);
  assert.deepEqual(run.frames[0].boxes[0],pair.frames[0].boxes[0]);
  assert.deepEqual(run.events.map(e=>e.code),['start','eye3','eye4','brake','park','complete']);
  for(const f of run.frames){
    assert.equal(run.sample(f.ms),f);
    assert.deepEqual(f.zones[0],{travel:0,v:0,eye:false,mode:'idle',load:0,force:0});
    near(f.zones.reduce((total,z)=>total+z.load,0),run.config.mass);
    const a=f.boxes[0];
    f.zones.forEach((z,i)=>{
      const beam=-2.4+i*1.2+.8;
      assert.equal(z.eye,beam>=a.x-a.l/2&&beam<=a.x+a.l/2);
    });
  }
  const last=run.frames.at(-1);
  assert.ok(last.boxes[0].v<1e-5&&last.zones.every(z=>z.v<1e-5));
  assert.ok(last.zones.slice(0,3).every(z=>z.mode==='idle'&&z.load===0));
  assert.equal(last.zones[3].mode,'hold');
  assert.ok(last.clearance>0);
});

test('A 50 kg transfer starts under the gearbox force limit and records one carton only',()=>{
  const run=simulateOne({mass:50,gear:18});
  finiteRun(run);
  const force=1.27*.82/.025;
  near(run.sample(104).boxes[0].a,(force-50*.06*9.80665)/(50+10));
  assert.equal(run.summary.end,'complete');
  assert.ok(run.summary.duration>4260);
  near(run.summary.peakLoad,50);
  near(run.summary.peakForce,force);
  assert.ok(run.summary.peakPower<=.82*50+1e-6);
  assert.ok(run.summary.peakNormal<=350);
});

test('Commissioning check separates sensor delay from deceleration on a dry, level transfer',()=>{
  for(const step of [1,2,4]){
    const run=simulateOne({speed:.60,gear:30,accel:1.2,delay:100},step);
    const {summary:s,events}=run;
    assert.equal(s.end,'complete');
    const at=code=>events.find(e=>e.code===code).ms;
    assert.equal(at('brake')-at('eye4'),100);
    near(s.braking,.60**2/(2*1.2),1e-5);
    near(s.stopping,s.braking+.60*.100,.60*step/1000+1e-6);
    near(s.margin+s.stopping,.4);
  }
});

test('Low grip causes a real overrun at speed and is recoverable at a slower setting',()=>{
  const setup={mu:.07,resistance:.025,speed:1,accel:2,delay:120};
  const run=simulateOne(setup);
  finiteRun(run);
  assert.equal(run.summary.end,'overrun');
  assert.equal(run.summary.arrived,null);
  assert.ok(run.summary.margin<=0&&run.frames.at(-1).boxes[0].v>.3);
  assert.ok(run.summary.slip>0);
  assert.equal(simulateOne({...setup,speed:.48}).summary.end,'complete');
});

test('The obstruction absorbs one impact and the covered beam stops the line',()=>{
  const run=simulateOne({jam:true,mass:8});
  finiteRun(run);
  const {summary:s,events}=run;
  assert.equal(s.end,'blocked');
  assert.equal(s.arrived,null);
  assert.equal(events.filter(e=>e.code==='impact').length,1);
  assert.deepEqual(events.slice(-3).map(e=>e.code),['impact','beamTimeout','blocked']);
  near(s.impact,8*.78**2/2);
  near(s.impulse,8*.78);
  assert.ok(run.frames.every(f=>f.boxes[0].x+.3<=1.15+1e-9));
  assert.ok(run.frames.at(-1).zones.every(z=>z.v<1e-5));
});

test('Isolated transfers reject invalid settings, stage oversize cartons and preserve actual stalls',()=>{
  for(const [setup,code] of [[{mass:51},'overload'],[{width:.581},'width'],
    [{length:.599},'support'],[{mu:.05},'stall'],[{mass:50,resistance:.1},'stall']]){
    const run=simulateOne(setup);
    finiteRun(run);
    assert.equal(run.summary.end,code);
    assert.equal(run.summary.arrived,null);
    assert.equal(run.summary.duration,0);
    assert.equal(run.frames[0].staged,code!=='stall');
    near(run.summary.peakLoad,code==='stall'?run.config.mass:0);
    assert.ok(run.frames[0].zones.every(z=>z.v===0&&z.force===0));
  }
  for(const invalid of [{gear:11},{mu:NaN},{delay:2.5},{mass:0},{count:1},{jam:1},{width:Infinity}])
    assert.throws(()=>simulateOne(invalid),RangeError);
  assert.throws(()=>simulateOne({},3),RangeError);
});
