'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {Model}=require('../kit/engine.js');
const {preset}=require('../kit/config.js');
const {check}=require('../kit/check.js');

function line(n=45) {
  return {
    width:5,depth:4,minutes:1,speed:1,
    feed:Array.from({length:n},()=>({at:0,kind:'regular'})),
    stations:[
      {id:'door',x:0,y:1,type:'source',routes:[{to:'desk'}]},
      {id:'desk',x:1,y:1,servers:2,seconds:2,variation:0,capacity:40,routes:[{to:'exit'}]},
      {id:'exit',type:'sink',x:2,y:1}
    ]
  };
}

test('closed form batch queue includes final millisecond, reserved places and two parallel servers',()=>{
  const m=new Model(line());
  const r=t=>{m.advance(t);return check(m.report()).counts;};
  assert.equal(r(0).traveling,40);
  assert.equal(r(0).refused,5);
  assert.equal(r(1000).waiting,38);
  assert.equal(r(2999).working,2);
  assert.equal(r(3000).traveling,2);
  assert.equal(r(3999).handed,0);
  assert.equal(r(4000).handed,2);
  assert.equal(r(41999).handed,38);
  assert.equal(r(42000).handed,40);
  assert.equal(r(60000).handed,40);
  // Batches of two finish at 4, 6, ..., 42 seconds. Queue waits are
  // 0, 2, ..., 38 seconds. Two workers each work forty seconds of sixty.
  const s=m.summary(),desk=s.stations[1];
  assert.equal(s.meanFlowMs,23000);
  assert.equal(s.totalMetres,80);
  assert.equal(desk.meanWaitMs,19000);
  assert.equal(desk.busyMs,80000);
  assert.equal(desk.idleMs,40000);
  assert.equal(desk.utilization,2/3);
  assert.deepEqual(s.transfers.map(t=>t.departed),[40,40]);
});

test('a five-second process stop shifts every handoff in the initial backlog by five seconds',()=>{
  const m=new Model(line());
  m.advance(2000).command({type:'stop',id:'desk'}).advance(6000);
  assert.equal(check(m.report()).counts.working,2);
  assert.equal(m.summary().stations[1].pausedMs,8000);
  m.advance(7000).command({type:'resume',id:'desk'}).advance(8999);
  assert.equal(check(m.report()).counts.handed,0);
  m.advance(9000);
  assert.equal(check(m.report()).counts.handed,2);
  m.advance(60000);
  assert.equal(check(m.report()).counts.handed,40);
  assert.equal(m.summary().stations[1].pausedMs,10000);
  assert.equal(m.summary().meanFlowMs,28000);
});

test('blocked work stays in custody until the reserved downstream place is released',()=>{
  const c=line(2);
  c.stations[1]={id:'desk',x:1,y:1,seconds:1,variation:0,capacity:2,routes:[{to:'sort'}]};
  c.stations.splice(2,0,{id:'sort',x:2,y:1,seconds:3,variation:0,capacity:1,routes:[{to:'exit'}]});
  c.stations[3].x=3;
  const m=new Model(c);
  for(let i=0;i<=11000;i+=500){
    m.advance(i);
    const {counts}=check(m.report());
    assert.equal(counts.blocked,Number(i>=3000&&i<6000));
    assert.equal(counts.handed,Number(i>=7000)+Number(i>=11000));
  }
  const s=m.summary();
  assert.equal(s.stations[1].blockedMs,3000);
  assert.equal(s.stations[1].meanWaitMs,500);
  assert.equal(s.meanFlowMs,9000);
  assert.equal(s.totalMetres,6);
});

test('a detour, a fractional second in transit and a final-millisecond offer reconcile',()=>{
  const c=line(3);
  c.stations.splice(1,1);
  c.stations[0].routes=[{to:'exit'}];
  c.obstacles=[{x:1,y:1}];
  c.speed=1.25;
  c.feed[1].at=56800;
  c.feed[2].at=60000;
  const m=new Model(c);
  assert.equal(m.plan.paths[0].distance,4);
  m.advance(800);
  assert.equal(m.summary().totalMetres,1);
  assert.equal(check(m.report()).counts.traveling,1);
  m.advance(60000);
  const out=check(m.report());
  assert.equal(out.counts.handed,2);
  assert.equal(out.counts.traveling,1);
  assert.equal(m.summary().totalMetres,8);
  assert.equal(m.summary().meanFlowMs,3200);
});

test('independent reader detects changed clocks, path, settings, totals and hidden losses',()=>{
  const r=new Model(line()).advance(60000).report();
  const tamper=fn=>{
    const changed=structuredClone(r);
    fn(changed,changed.summary,changed.summary.stations[1]);
    assert.throws(()=>check(changed),/Shift check failed/);
  };
  tamper(r=>r.version=2);
  tamper(r=>r.config.obstacles=[{x:0,y:1,w:1,h:1}]);
  tamper(r=>r.config.feed.pop());
  tamper(r=>r.config.stations[1].capacity=39);
  tamper(r=>r.config.stations[1].seconds=3);
  tamper(r=>r.config.stations[1].routes[0].to='desk');
  tamper(r=>r.config.stations[2].y=2);
  tamper(r=>r.plan.paths[0].points[1].y=2);
  tamper(r=>r.plan.paths[0].distance=2);
  tamper((r,s)=>s.commands.push({type:'stop',id:'desk',at:1000}));
  tamper((r,s)=>s.transfers[1].departed--);
  tamper((r,s)=>{s.transfers[0].metres--;s.totalMetres--;});
  tamper((r,s)=>{s.counts.refused--;s.counts.handed++;});
  tamper((r,s,desk)=>desk.peak=0);
  tamper((r,s,desk)=>desk.meanWaitMs++);
  tamper((r,s,desk)=>desk.utilization=1);
  tamper((r,s,desk)=>{desk.busyMs-=200;desk.idleMs+=200;desk.utilization=desk.busyMs/120000;});
  tamper((r,s)=>s.meanFlowMs++);
  assert.equal(check(r).ok,true);
});

test('aggregate audit runs in a browser realm without the engine or planner',()=>{
  const context=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../kit/check.js'),'utf8'),context);
  for(const name of ['parcel','forwarding','ecommerce','returns','minimal']){
    const m=new Model(preset(name));
    for(const ms of [0,100000,Math.floor(m.end*0.677),m.end]){
      const r=m.advance(ms).report();
      assert.equal(context.ShiftCheck.check(r).ok,true);
      assert.equal(check(r).stations,m.config.stations.length);
    }
  }
});

test('same 100,000 arrivals under two capacities reproduce the saved per-ID outcome checksums',()=>{
  const actual=require('../tools/benchmark9.js').study();
  assert.deepEqual(actual,require('../results/benchmark9.json'));
  assert.equal(actual.volume,100000);
  assert.equal(actual.baseline.counts.handed,100000);
  assert.equal(actual.changed.counts.handed,87948);
  assert.equal(actual.lost,12052);
  assert.equal(actual.gained,0);
});

