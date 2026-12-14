'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Model,reproduce} = require('../kit/engine.js');
const {check} = require('../kit/check.js');
const {preset} = require('../kit/config.js');

const row = (at, kind='regular') => ({at,kind});
const entry = (x,y,...routes) => ({id:'in',type:'source',x,y,routes});
const sink = (id,x,y) => ({id,type:'sink',x,y});
const via = (id,x,y,seconds,to) => ({id,x,y,seconds,variation:0,routes:[{to}]});
const transfer = (m,id) => m.summary().transfers.find(t=>t.from===id);
const trace = (m,k,type) => m.trace(k).filter(e=>e.type===type);
const direct = () => ({
  minutes:1, speed:1, feed:[row(0),row(0),row(0),row(1000)],
  stations:[entry(0,0,{to:'out'}),sink('out',3,0)]
});

test('zero gap keeps legacy timing and ledgers, while positive gap enforces per-metre travel time',()=>{
  const c = {...direct(), speed:3, feed:[row(0)]};
  const free = new Model(c).advance(1000);
  assert.equal(free.summary().counts.handed,1);
  assert.deepEqual(new Model({...c,laneGap:0}).advance(1000).report(),free.report());
  assert(!('laneWaitMs' in transfer(free,'in')));
  const finite = new Model({...c,laneGap:.001}).advance(1001);
  assert.equal(finite.summary().counts.handed,0);
  assert.equal(finite.advance(1002).summary().counts.handed,1);
  assert(check(finite.report()).ok);
});

test('one staged transfer reserves its landing place and stays at the origin until launch',()=>{
  const m = new Model({...direct(),laneGap:.1});
  // A positive gap below one tile time still enforces one tile per second.
  const view = m.advance(500).view();
  assert.deepEqual(view.parcels.map(p=>[p.id,p.x,!!p.laneWaiting]),[[1,.5,false],[2,0,true]]);
  assert.equal(view.stations[1].incoming,2);
  assert.equal(view.counts.traveling,2);
  assert.equal(view.totalMetres,.5);
  assert.equal(transfer(m,'in').laneWaitMs,500);
  assert.equal(trace(m,2,'depart')[0].launchAt,1000);
  assert.equal(trace(m,2,'launch').length,0);
  assert.equal(trace(m,3,'refuse')[0].reason,'lane');
  assert(check(m.report()).ok);
  // At a tie, a launch makes its staging slot available to that instant's arrival.
  m.advance(1000);
  assert.equal(trace(m,2,'launch')[0].at,1000);
  assert.equal(trace(m,4,'depart')[0].launchAt,2000);
  assert.equal(transfer(m,'in').laneWaiting,1);
  assert(check(m.report()).ok);
  m.advance(5000);
  assert.equal(m.summary().counts.handed,3);
  assert.deepEqual(transfer(m,'in'), {from:'in',to:'out',departed:3,incoming:0,metres:9,
    laneWaiting:0,laneWaitMs:2000,laneBlocks:0,laneRefused:1});
  assert(check(m.report()).ok);
});

test('perpendicular paths compete at their single common tile, unrelated legs run together',()=>{
  const c = {
    minutes:1, speed:1, laneGap:1.5, feed:[row(0),row(0,'heavy')],
    stations:[
      entry(0,0,{to:'a'},{to:'b',when:'heavy'}),
      via('a',0,2,1,'east'),via('b',2,0,1,'north'),
      sink('east',4,2),sink('north',2,4)
    ]
  };
  const m = new Model(c).advance(5000);
  assert.deepEqual(m.view().parcels.map(p=>[p.x,p.y]), [[2,2],[2,.5]]);
  assert.equal(transfer(m,'a').laneWaitMs,0);
  assert.equal(transfer(m,'b').laneWaitMs,1500);
  assert(check(m.report()).ok);
  m.advance(8500);
  assert.equal(trace(m,1,'handoff')[0].at,7000);
  assert.equal(trace(m,2,'handoff')[0].at,8500);
  assert.equal(m.summary().totalMetres,12);
  assert(check(m.report()).ok);
});

test('opposing transfers in a narrow aisle reserve the entire route before either enters it',()=>{
  const c = {
    width:6,depth:4,minutes:1,speed:1,laneGap:1,feed:[row(0),row(0,'heavy')],
    stations:[
      entry(2,0,{to:'a'},{to:'b',when:'heavy'}),
      via('a',1,1,2,'east'),via('b',4,1,1,'west'),
      sink('east',4,3),sink('west',1,3)
    ],
    obstacles:[{x:2,y:1,w:2},{x:2,y:3,w:2}]
  };
  const m=new Model(c).advance(7999);
  assert.equal(transfer(m,'b').laneWaitMs,3999);
  assert.equal(transfer(m,'b').metres,0);
  assert(check(m.report()).ok);
  assert.equal(m.advance(8000).view().parcels[0].x,4);
  assert.equal(transfer(m,'b').laneWaiting,0);
  m.advance(13000);
  assert.deepEqual([1,2].map(k=>trace(m,k,'launch').at(-1).at),[4000,8000]);
  assert.deepEqual([1,2].map(k=>trace(m,k,'handoff')[0].at),[9000,13000]);
  assert(check(m.report()).ok);
});

test('relocating exits changes congestion with equal distances, workers, service times and offers',()=>{
  const crossing = require('../examples/crossing.json');
  const parallel = require('../examples/parallel.json');
  const aligned = structuredClone(crossing);
  aligned.name = parallel.name;
  Object.assign(aligned.stations[3],{x:1,y:6});
  Object.assign(aligned.stations[4],{x:4,y:6});
  assert.deepEqual(aligned,parallel);
  assert.equal(crossing.laneGap,1);
  for(const [laneGap,crossed] of [[0,true],[0,false],[1,true],[1,false]]){
    const c = {...(crossed ? crossing : parallel),laneGap};
    const m = new Model(c).advance(60000);
    const {counts,stations,transfers} = m.summary();
    assert.deepEqual(m.plan.paths.map(p=>p.distance),[2,3,5,5]);
    const outcomes = [counts.handed,counts.refused,counts.offered-counts.handed-counts.refused,
      stations.reduce((n,s)=>n+s.blockedMs,0),transfers.reduce((n,t)=>n+(t.laneWaitMs||0),0)];
    assert.deepEqual(outcomes,laneGap&&crossed?[13,53,14,143000,111000]:[80,0,0,0,0]);
    assert(check(m.report()).ok);
  }
});

const burst = () => ({
  minutes:1, speed:1, laneGap:1, feed:[row(0),row(1000),row(2000,'heavy')],
  stations:[
    entry(0,0,{to:'a'}),
    {...via('a',1,0,1,'out'),servers:3,capacity:3},
    sink('out',2,0)
  ]
});
const interrupt = (m,from,to) => m.advance(from).command({id:'a',type:'stop'})
  .advance(to).command({id:'a',type:'resume'});

test('a full launch slot pins a server, staged traffic continues during a stop and never repeats service',()=>{
  const m = interrupt(new Model(burst()),0,3000).advance(4000);
  assert.equal(m.summary().counts.blocked,1);
  assert.equal(transfer(m,'a').laneBlocks,1);
  assert.equal(trace(m,3,'block')[0].reason,'lane');
  assert.deepEqual(m.view().active,[{station:'a',id:3,kind:'heavy'}]);
  assert(check(m.report()).ok);
  interrupt(m,4500,5500);
  assert.equal(trace(m,2,'launch').at(-1).at,5000);
  assert.equal(trace(m,3,'depart').at(-1).at,5500);
  assert.equal(m.summary().stations[1].blockedMs,500);
  assert.equal(transfer(m,'a').laneWaitMs,1000);
  assert(check(m.report()).ok);
  m.advance(7000);
  assert.equal(trace(m,3,'start').length,1);
  assert.equal(transfer(m,'a').laneWaitMs,1500);
  assert.equal(m.summary().counts.handed,3);
  assert.deepEqual(reproduce(m.report()).report(),m.report());
  assert(check(m.report()).ok);
});

test('landing capacity takes priority over launch space and job lane holds count only once',()=>{
  const c=burst();
  c.laneGap=2; c.feed=[row(0),row(2000),row(4000)];
  c.stations[1].routes=[{to:'b'}];
  c.stations[2].x=3;
  c.stations.push({...via('b',2,0,.1,'out'),capacity:2});
  const m = interrupt(new Model(c),0,5000).advance(6000);
  assert.equal(trace(m,3,'block')[0].reason,'capacity');
  assert.equal(transfer(m,'a').laneBlocks,0);
  m.advance(7100);
  assert.equal(trace(m,3,'wait-lane')[0].at,7100);
  assert.equal(transfer(m,'a').laneBlocks,1);
  interrupt(m,7200,7300);
  assert.equal(transfer(m,'a').laneBlocks,1);
  assert(check(m.report()).ok);
  m.advance(m.end);
  assert.equal(m.summary().counts.handed,3);
  assert.equal(transfer(m,'a').laneBlocks,1);
  assert(check(m.report()).ok);
});

test('departure stream obeys every shared tile and undirected segment gap through interventions',()=>{
  // Expand the public event stream into passage times without relying on
  // the simulation's reservation arrays, private clocks or resource keys.
  for(const id of ['parcel','ecommerce','forwarding']){
    const c={...preset(id),minutes:30,volume:1400,laneGap:1.333};
    const bookings=[], m = new Model(c,{onEvent:e=>{if(e.type==='depart')bookings.push(e);}});
    const station=c.stations.find(s=>s.type==='process').id;
    m.advance(200000).command({id:station,type:'stop'}).advance(245000).command({id:station,type:'resume'});
    for(let time=250000;time<m.end;time+=177777) assert(check(m.advance(time).report()).ok);
    m.advance(m.end);
    const step=Math.ceil(1000/c.speed), gap=Math.max(1333,step);
    const last=new Map();
    function pass(resource,at){
      if(last.has(resource)) assert(at-last.get(resource)>=gap,resource+' reserved too soon');
      last.set(resource,at);
    }
    for(const b of bookings){
      const r=m.plan.paths.find(p=>p.from===b.station&&p.to===b.to);
      assert.equal(b.duration,r.distance*step);
      assert.equal(b.launchAt,b.at+b.laneWaitMs);
      const points=r.points.map(p=>p.x+','+p.y);
      for(let i=0;i<r.distance;i++){
        const at=b.launchAt+i*step;
        if(i) pass(points[i],at);
        pass([points[i],points[i+1]].sort().join('/'),at);
      }
    }
    assert(check(m.report()).ok);
    assert.deepEqual(reproduce(m.report()).report(),m.report());
  }
});

test('100,000 offered parcels balance on the regional sorter with half-second lane gap',()=>{
  const m=new Model({...preset('sorter'),laneGap:.5});
  const s=m.advance(m.end).summary();
  assert.deepEqual(s.counts,{offered:100000,handed:60168,refused:39832,working:0,waiting:0,blocked:0,traveling:0});
  const sum=k=>s.transfers.reduce((a,t)=>a+t[k],0);
  assert.equal(sum('laneRefused'),37506);
  assert.equal(sum('laneBlocks'),6240);
  assert.equal(sum('laneWaitMs'),132555930);
  assert(check(m.report()).ok);
});

test('cross-hub draw keys retain service and routing draws when arrival order changes',()=>{
  const base = {
    minutes:3,speed:1,seed:198,
    stations:[
      entry(0,0,{to:'a'}),
      {...via('a',1,0,1,'east'),variation:60,routes:[{to:'east'},{to:'north'}]},
      sink('east',2,0),sink('north',1,1)
    ]
  };
  const run = keys=>{
    const draws=[];
    const feed=keys.map((key,i)=>({...row(i*3000),key}));
    const m=new Model({...base,feed},{onEvent:e=>{
      if(e.type==='start') draws[keys[e.id-1]]=[e.duration];
      if(e.type==='depart'&&e.station==='a') draws[keys[e.id-1]].push(e.to);
    }});
    m.advance(m.end);
    assert.equal(m.summary().counts.handed,keys.length);
    assert.deepEqual(reproduce(m.report()).report(),m.report());
    return draws;
  };
  const keys=Array.from({length:35},(_,i)=>i+1);
  const standard=run(keys);
  assert.equal(new Set(standard.slice(1).map(r=>r[1])).size,2);
  assert.deepEqual(run(keys.toReversed()),standard);
});
