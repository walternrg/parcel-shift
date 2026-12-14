'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {Model}=require('../kit/engine.js');
const {check}=require('../kit/check.js');
const {preset,presets}=require('../kit/config.js');

const row=(at,kind='regular')=>({at,kind});
const gate=(id,x,y)=>({id,x,y,type:'sink'});
const enter=(x,y,...routes)=>({id:'in',type:'source',x,y,routes});
const bench=(id,x,y,to)=>({id,x,y,seconds:1,variation:0,routes:[{to}]});
const direct=()=>({
  width:6,depth:4,speed:1,minutes:1,laneGap:3,feed:[row(0),row(0),row(0),row(0)],
  stations:[enter(0,1,{to:'out'}),gate('out',2,1)]
});
function reject(report,change,pattern=/Shift check failed/) {
  const r=structuredClone(report);
  change(r,r.summary,r.summary.transfers[0]);
  assert.throws(()=>check(r),pattern);
}

test('one reserved transfer accumulates queue time without traveling until its launch',()=>{
  const m=new Model(direct());
  for(const [ms,handed,meters,wait,held] of [
    [0,0,0,0,1],[1500,0,1.5,1500,1],[2000,1,2,2000,1],
    [2999,1,2,2999,1],[3000,1,2,3000,0],[5000,2,4,3000,0]
  ]){
    const r=m.advance(ms).report();
    const {counts}=check(r);
    const t=r.summary.transfers[0];
    assert.equal(counts.handed,handed);
    assert.equal(counts.traveling,2-handed);
    assert.equal(counts.refused,2);
    assert.equal(t.laneRefused,2);
    assert.equal(t.laneWaiting,held);
    assert.equal(t.laneWaitMs,wait);
    assert.equal(t.metres,meters);
    if(ms===1500)reject(r,(r,s,t)=>t.laneWaitMs--,/cannot be reconciled/);
  }
  const final=m.report();
  assert.equal(final.summary.meanFlowMs,3500);
  reject(final,(r,s,t)=>t.laneWaitMs--);
  reject(final,(r,s,t)=>t.laneRefused--);
  reject(final,(r,s,t)=>t.laneBlocks++);
  reject(final,(r,s,t)=>t.laneWaiting=1);
  reject(final,(r,s,t)=>delete t.laneRefused);
  reject(final,r=>r.config.laneGap=3.001,/Shared aisle/);
});

test('partial movement obeys simultaneous in-flight spacing and excludes the staging slot',()=>{
  const p=direct();
  p.stations[1].x=4;
  p.laneGap=.001; // Effective gap is one second at 1 m/s.
  p.feed=[row(0),row(1000),row(2000),row(3000),row(3000)];
  const r=new Model(p).advance(3000).report();
  assert.equal(check(r).counts.traveling,5);
  assert.equal(r.summary.totalMetres,6);
  assert.equal(r.summary.transfers[0].laneWaiting,1);
  reject(r,(r,s,t)=>{t.metres=s.totalMetres=5.999;},/spacing/);
  reject(r,(r,s,t)=>t.laneWaiting=2);
  reject(r,(r,s,t)=>t.laneWaiting=0);
  reject(r,(r,s,t)=>t.laneWaitMs=3001);
});

test('blocked service can wait on an aisle even when the destination is an unbounded exit',()=>{
  const p=direct();
  p.laneGap=1;
  p.feed=[row(0),row(1000),row(2000)];
  p.stations=[enter(0,1,{to:'work'}),{...bench('work',1,1,'out'),seconds:.1},gate('out',2,1)];
  const m=new Model(p).command({type:'stop',id:'work'})
    .advance(4000).command({type:'resume',id:'work'}).advance(4800);
  const r=m.report();
  assert.equal(check(r).counts.blocked,1);
  assert.equal(r.summary.transfers[1].laneBlocks,1);
  assert.equal(r.summary.transfers[1].laneWaitMs,600);
  assert.equal(r.summary.stations[1].blockedMs,500);
  reject(r,(r,s)=>s.transfers[1].laneBlocks=0);
  reject(r,(r,s)=>s.transfers[1].laneBlocks=4);
  m.command({type:'stop',id:'work'}).advance(5500);
  assert.equal(check(m.report()).counts.blocked,1);
  assert.equal(m.summary().transfers[1].laneWaiting,0);
  m.command({type:'resume',id:'work'}).advance(7100);
  assert.equal(check(m.report()).counts.handed,3);
  assert.equal(m.summary().stations[1].blockedMs,500);
});

// These fabricated ledgers preserve custody, route distances, staffing,
// mean flow and per-route throughput. Only the shared resource is impossible.
function crossing(p,ms) {
  const valid=new Model({...p,laneGap:1}).advance(ms).report();
  assert.equal(check(valid).counts.handed,1);
  const unrestricted=new Model(p).advance(ms).report();
  assert.equal(check(unrestricted).counts.handed,2);
  reject(unrestricted,(r,s)=>{
    r.config.laneGap=1;
    for(const t of s.transfers)Object.assign(t,{laneWaiting:0,laneWaitMs:0,laneBlocks:0,laneRefused:0});
  },/Shared aisle/);
}
test('two perpendicular paths cannot pass through a shared cell in the same time slot',()=>{
  crossing({
    width:5,depth:5,speed:1,minutes:1,feed:[row(0),row(0,'heavy')],
    stations:[enter(0,0,{to:'a',when:'heavy'},{to:'b'}),
      bench('a',0,2,'east'),bench('b',2,0,'north'),gate('east',4,2),gate('north',2,4)]
  },7000);
});
test('opposite directions share a segment even when each tile visit fits individually',()=>{
  // The heavy parcel leaves one second later and has a one-metre shorter
  // inbound leg. The two benches both finish at second four. At second six
  // their parcels would swap tiles (2,2) and (3,2) without a shared segment.
  crossing({
    width:6,depth:5,speed:1,minutes:1,feed:[row(0),row(1000,'heavy')],
    stations:[enter(2,0,{to:'a',when:'heavy'},{to:'b'}),
      bench('a',1,1,'east'),bench('b',4,1,'west'),gate('east',4,3),gate('west',1,3)],
    obstacles:[{x:2,y:1,w:2},{x:2,y:3,w:2}]
  },9000);
});

test('disabled lanes, invalid spacing, isolated bookings and ambiguous feed keys are rejected',()=>{
  const p=direct();
  p.feed=[{...row(0),key:100000},row(10000)];
  const r=new Model(p).advance(20000).report();
  assert.equal(check(r).counts.handed,2);
  for(const gap of [null,false,'1',-.1,60.001,.0019,0,undefined])
    reject(r,r=>r.config.laneGap=gap);
  for(const key of [2,0,100001,1.5,'1',null])
    reject(r,r=>r.config.feed[0].key=key,/arrival key/);
  reject(r,(r,s,t)=>{t.laneWaitMs=3002;s.meanFlowMs+=1501;},/other traffic/);
  const legacy=new Model({...p,laneGap:0}).advance(20000).report();
  assert.equal(check(legacy).counts.handed,2);
  reject(legacy,(r,s,t)=>t.laneWaiting=0,/unexpected aisle/);
  reject(legacy,r=>r.config.laneGap=1,/invalid aisle/);
});

test('the standalone reader audits partial and complete runs without importing simulator code',()=>{
  const env=vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../kit/check.js'),'utf8'),env);
  for(const {id} of presets()){
    const m=new Model({...preset(id),laneGap:.5});
    for(const at of [0,19435,Math.floor(m.end/3),m.end]){
      const report=m.advance(at).report();
      const out=env.ShiftCheck.check(report);
      assert.equal(out.ok,true);
      assert.equal(out.now,at);
      if(id==='sorter'&&at===m.end){
        assert.equal(out.counts.handed,60168);
        assert.equal(out.counts.refused,39832);
      }
    }
  }
});
