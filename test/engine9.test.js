'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {Model,reproduce} = require('../kit/engine.js');
const {preset,presets} = require('../kit/config.js');

const route = (to,when='any',weight=1) => ({to,when,weight});
const row = (at=0,kind='regular') => ({at,kind});
const station = (m,id) => m.summary().stations.find(s => s.id === id);
const stop = id => ({type:'stop',id});
const resume = id => ({type:'resume',id});
function line(feed, ...processes) {
  const stations = [{id:'entry',type:'source',x:0,y:0}];
  for (const [i,patch] of processes.entries()) {
    stations.push({id:'p'+i,x:i+1,y:0,capacity:1,seconds:1,variation:0,...patch});
  }
  stations.push({id:'exit',type:'sink',x:stations.length,y:0});
  stations.forEach((s,i) => { if (stations[i+1]) s.routes = [route(stations[i+1].id)]; });
  return {width:Math.max(4,stations.length),depth:4,minutes:1,speed:1,feed,stations};
}
function balanced(m) {
  const v = m.view();
  const c = v.counts;
  assert.equal(c.offered,c.handed+c.refused+c.waiting+c.working+c.blocked+c.traveling);
  assert.equal(c.traveling,v.transfers.reduce((n,t)=>n+t.incoming,0));
  assert.equal(v.parcels.length,Math.min(250,c.traveling));
  assert.equal(v.parcels.length,new Set(v.parcels.map(p=>p.id)).size);
  for (const [i,s] of v.stations.entries()) {
    const node = v.config.stations[i];
    const occupied = s.working+s.waiting+s.blocked+s.incoming;
    assert.equal(s.id,node.id);
    assert(s.progress >= 0 && s.progress <= 1);
    assert(s.utilization >= 0 && s.utilization <= 1);
    assert(s.peak >= occupied);
    if (node.type === 'process') {
      assert(s.peak <= node.capacity);
      assert(s.working + s.blocked <= node.servers);
      assert.equal(s.started,s.done+s.working+s.blocked);
      assert.equal(s.idleMs+s.busyMs+s.pausedMs+s.blockedMs,node.servers*m.now);
    }
    if (node.type !== 'source') {
      const inCount = v.transfers.filter(t=>t.to===s.id).reduce((sum,t)=>sum+t.departed,0);
      assert.equal(inCount,s.done+occupied);
    }
    if (node.type !== 'sink') {
      const outCount = v.transfers.filter(t=>t.from===s.id).reduce((sum,t)=>sum+t.departed,0);
      assert.equal(outCount,s.done);
    }
  }
}

test('reserving a destination prevents overbooking and releases before a simultaneous offer',()=>{
  const events = [];
  const m = new Model(line([row(),row(),row(1999),row(2000)],{}),{onEvent:e=>events.push(e)});
  assert.equal(station(m,'p0').incoming,1);
  assert.equal(m.summary().counts.refused,1);
  m.advance(2000);
  assert.equal(station(m,'p0').done,1);
  assert.equal(station(m,'p0').incoming,1);
  assert.deepEqual(events.filter(e=>e.at===2000).map(e=>e.type),['finish','depart','offer','depart']);
  assert.deepEqual(m.trace(3).map(e=>e.type),['offer','refuse']);
  assert.equal(m.trace(4)[1].to,'p0');
  balanced(m);
  m.advance(m.end);
  assert.equal(m.summary().counts.handed,2);
  assert.equal(m.summary().meanFlowMs,3000);
  assert.equal(m.summary().totalMetres,4);
  assert.deepEqual(m.trace(1),events.filter(e=>e.id===1));
  balanced(m);
});

test('a stop freezes all parallel jobs, accrues paused server time and preserves waiting order',()=>{
  const m = new Model(line([row(),row(),row()],{capacity:3,servers:2,seconds:2}));
  m.advance(1500).command(stop('p0'));
  assert.equal(station(m,'p0').progress,.25);
  m.advance(4500);
  const atStop = station(m,'p0');
  assert.equal(atStop.working,2);
  assert.equal(atStop.waiting,1);
  assert.equal(atStop.busyMs,1000);
  assert.equal(atStop.pausedMs,6000);
  assert.equal(atStop.progress,.25);
  balanced(m);
  m.command(resume('p0')).advance(6000);
  assert.equal(station(m,'p0').done,2);
  assert.equal(station(m,'p0').meanWaitMs,5000/3);
  assert.equal(m.summary().counts.traveling,2);
  assert.equal(m.trace(3).find(e=>e.type==='start').at,6000);
  assert.deepEqual(m.trace(1).filter(e=>e.type==='stop'||e.type==='resume').map(e=>e.at),[1500,4500]);
  m.advance(9000);
  assert.equal(station(m,'p0').busyMs,6000);
  assert.equal(m.summary().counts.handed,3);
  assert.equal(m.trace(3).at(-1).at,9000);
  balanced(m);
  assert.deepEqual(reproduce(m.report()).report(),m.report());
});

test('blocking after service pins the server, then cascades a release without repeating service',()=>{
  const m = new Model(line([row(),row(),row()],{capacity:3,seconds:.5},{seconds:4}));
  m.advance(2000);
  assert.equal(station(m,'p0').blocked,1);
  assert.equal(station(m,'p0').waiting,1);
  assert.equal(station(m,'p1').incoming,1);
  m.advance(6499);
  assert.equal(station(m,'p0').blockedMs,4499);
  m.advance(6500);
  assert.equal(station(m,'p0').working,1);
  assert.equal(station(m,'p0').done,2);
  assert.equal(station(m,'p1').incoming,1);
  assert.deepEqual(m.trace(2).filter(e=>e.station==='p0').map(e=>e.type),['arrive','start','finish','block','depart']);
  balanced(m);
  m.advance(m.end);
  assert.equal(station(m,'p0').blockedMs,9000);
  assert.equal(station(m,'p0').busyMs,1500);
  assert.equal(m.summary().counts.handed,3);
  balanced(m);
});

test('a stopped upstream server retains completed work when the destination frees',()=>{
  const m = new Model(line([row(),row()],{capacity:2,seconds:.5},{seconds:4}));
  m.advance(3000).command(stop('p0')).advance(8000);
  assert.equal(station(m,'p0').blocked,1);
  assert.equal(station(m,'p1').incoming,0);
  assert.equal(station(m,'p0').pausedMs,5000);
  assert.equal(station(m,'p0').blockedMs,1000);
  m.command(resume('p0'));
  assert.equal(station(m,'p1').incoming,1);
  assert.equal(m.trace(2).at(-1).at,8000);
  assert.equal(m.trace(2).at(-1).type,'depart');
  assert.equal(m.trace(1).some(e=>e.type==='stop'),false);
  balanced(m);
});

test('obstacles increase transfer time and in-flight positions follow aisle turns',()=>{
  const c = line([row()]);
  c.stations[1].x = 2;
  const direct = new Model(c).advance(2000);
  assert.equal(direct.summary().counts.handed,1);
  c.obstacles = [{x:1,y:0,w:1,h:1}];
  const m = new Model(c).advance(1500);
  assert.equal(m.view().parcels[0].x,.5);
  assert.equal(m.view().parcels[0].y,1);
  assert.equal(m.summary().totalMetres,1.5);
  m.advance(3999);
  assert.equal(m.summary().counts.traveling,1);
  m.advance(4000);
  assert.equal(m.summary().totalMetres,4);
  assert.equal(m.summary().counts.handed,1);
  c.obstacles[0].h = 4;
  assert.throws(()=>new Model(c));
});

test('a final handoff at cutoff counts, while one millisecond later stays in transit',()=>{
  const m = new Model(line([row(57000),row(57001),row(60000)],{servers:2,capacity:2}));
  assert.deepEqual(m.trace(3),[]);
  m.advance(60000);
  assert.equal(m.summary().counts.handed,1);
  assert.equal(m.summary().counts.traveling,2);
  assert.equal(m.trace(1).at(-1).at,60000);
  assert.equal(m.trace(2).at(-1).type,'depart');
  assert.equal(m.trace(3).at(-1).type,'depart');
  assert(Math.abs(m.summary().totalMetres-3.999) < 1e-9);
  assert.throws(()=>m.command(stop('p0')));
  balanced(m);
});

test('exact classes take precedence, weights split remaining demand and blockers never reroute',()=>{
  const cfg = {
    volume:10000,minutes:120,seed:42,pattern:'front',flagPct:10,heavyPct:5,
    stations:[
      {id:'entry',type:'source',x:2,y:2,routes:[route('a','any',3),route('b'),route('scale','heavy'),route('check','flag')]},
      {id:'a',type:'sink',x:2,y:1},{id:'b',type:'sink',x:1,y:2},
      {id:'scale',type:'sink',x:2,y:3},{id:'check',type:'sink',x:3,y:2}
    ]
  };
  function assignments(c) {
    const seen=[];
    const m = new Model(c,{onEvent:e=>{
      if (e.type==='offer') seen.push([e.kind]);
      if (e.type==='depart') seen[e.id-1].push(e.to);
    }});
    m.advance(m.end);
    assert.equal(m.summary().counts.handed,10000);
    return seen;
  }
  const list=assignments(cfg);
  for (const [kind,to] of list) {
    if (kind==='regular') assert(['a','b'].includes(to));
    if (kind==='heavy') assert.equal(to,'scale');
    if (kind==='flag') assert.equal(to,'check');
  }
  const ratio = list.filter(r=>r[1]==='a').length / list.filter(r=>r[0]==='regular').length;
  assert(ratio>.72 && ratio<.78);
  assert.deepEqual(assignments({...cfg,stations:cfg.stations.slice().reverse()}),list);
  const feed=[row(0,'heavy'),row(0,'heavy'),row(0,'regular')];
  const stations=cfg.stations.map(s=>s.id==='scale'?{...s,type:'process',capacity:1,routes:[route('a')]}:s);
  const m=new Model({...cfg,volume:3,stations,feed});
  assert.equal(m.summary().counts.refused,1);
  assert.equal(m.trace(2).at(-1).to,'scale');
});

test('generated patterns keep original IDs and classes across retiming and branch changes',()=>{
  const rows=pattern=>{
    const result=[];
    const m=new Model({stations:line([]).stations,pattern,minutes:120,volume:1200},{
      onEvent:e=>{if (e.type==='offer') result.push([e.id,e.kind,e.at]);}
    });
    m.advance(m.end);
    return result;
  };
  const even=rows('even'),waves=rows('waves'),front=rows('front');
  for (const [i,e] of even.entries()) {
    assert.equal(e[0],i+1);
    assert.equal(waves[i][1],e[1]);
    assert.equal(front[i][1],e[1]);
    assert(waves[i][2]%1800000<1080000);
    assert(front[i][2]<4320000);
    assert(e[2]>=6000*i && e[2]<6000*(i+1));
  }
});

test('a stoppage branches a live run, with deterministic traces and no missed commands',()=>{
  const c={...preset('parcel'),pattern:'waves'};
  const live = new Model(c).advance(60000);
  const prior = live.report();
  const control = reproduce(prior);
  const id = c.stations.find(s=>s.type==='process' && s.id==='sort').id;
  live.command(stop(id)).advance(720000);
  control.advance(720000);
  assert.equal(live.summary().counts.offered,control.summary().counts.offered);
  assert(live.summary().counts.handed<control.summary().counts.handed);
  assert(live.summary().counts.refused>control.summary().counts.refused);
  assert(live.summary().counts.blocked>0);
  balanced(live);
  live.command(resume(id)).advance(live.end);
  assert.deepEqual(reproduce(live.report()).report(),live.report());
  assert.deepEqual(prior.summary.commands,[]);
  balanced(live);
});

test('invalid commands, traces or advances cannot mutate the run, and reports are detached',()=>{
  const c=line([row()],{});
  const m=new Model(c).advance(1250);
  const base=m.report();
  for (const cmd of [stop('entry'),stop('exit'),stop('other'),resume('p0'),{type:'move',id:'p0'}]) {
    assert.throws(()=>m.command(cmd));
  }
  for (const t of [0,1250.1,-10,60001,NaN,Infinity,'1250']) assert.throws(()=>m.advance(t));
  for (const id of [0,2,1.5,null,'1']) assert.throws(()=>m.trace(id));
  assert.throws(()=>reproduce({...base,version:0}));
  assert.throws(()=>new Model(c,{onEvent:1}));
  c.stations.length=0;
  c.feed[0].kind='heavy';
  const mut=m.report();
  mut.config.stations.length=0;
  mut.plan.paths[0].points.length=0;
  mut.summary.counts.offered=0;
  assert.deepEqual(m.report(),base);
});

test('interruptions preserve all calendars and server budgets irrespective of frame partitioning',()=>{
  let seed=4242;
  function next(n) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  }
  for (const {id} of presets().filter(p=>p.id!=='sorter')) {
    const cfg={...preset(id),volume:400,minutes:30};
    const process=cfg.stations.filter(s=>s.type==='process');
    const m=new Model(cfg);
    const stopped=new Set();
    for (let i=0;i<85;i++) {
      m.advance(Math.floor(i*m.end/85));
      const id=process[next(process.length)].id;
      m.command(stopped.has(id)?resume(id):stop(id));
      if (stopped.has(id)) stopped.delete(id);
      else stopped.add(id);
      balanced(m);
    }
    m.advance(m.end);
    const original=m.report();
    const copy=new Model(cfg);
    for (const cmd of original.summary.commands) {
      while (copy.now+3333<cmd.at) copy.advance(copy.now+3333).view();
      copy.advance(cmd.at).command(cmd);
    }
    assert.deepEqual(copy.advance(m.end).report(),original);
    assert.deepEqual(reproduce(original).report(),original);
  }
});

test('100,000 transport reservations are counted independently of the viewport sample cap',()=>{
  const c={stations:line([]).stations,volume:100000,minutes:1,pattern:'front',speed:.2};
  const m=new Model(c).advance(20000);
  assert(m.summary().counts.traveling>10000);
  assert.equal(m.view().parcels.length,250);
  balanced(m);
  m.advance(m.end);
  assert.equal(m.summary().counts.handed,100000);
  assert.equal(m.summary().meanFlowMs,5000);
  assert.equal(m.summary().totalMetres,100000);
  assert(!('events' in m.report()));
  balanced(m);
});

test('a 64-node path releases blocked work across many stations without discrete frame stepping',()=>{
  const c=line(Array.from({length:64},(_,i)=>row(i*1200)),...Array.from({length:62},(_,i)=>({seconds:i===61?10:.1})));
  c.minutes=20;
  const m=new Model(c).advance(100000);
  balanced(m);
  assert(m.summary().counts.blocked>10);
  m.advance(m.end);
  assert(m.summary().counts.handed>50);
  assert.equal(m.summary().counts.handed+m.summary().counts.refused,64);
  balanced(m);
});


test('a merge keeps the oldest eligible blocked origin first under simultaneous deadlines',()=>{
  // Two equal-length legs feed a single reserved merge. Newer work that
  // finishes on A waits behind a B job that has already finished.
  const cfg={
    minutes:1,speed:1,feed:[row(0,'heavy'),row(),row(0,'heavy')],
    stations:[
      {id:'entry',type:'source',x:0,y:0,routes:[route('a','heavy'),route('b')]},
      {id:'a',x:0,y:1,capacity:2,seconds:1,variation:0,routes:[route('merge')]},
      {id:'b',x:1,y:0,capacity:1,seconds:1,variation:0,routes:[route('merge')]},
      {id:'merge',x:1,y:1,capacity:1,seconds:3,variation:0,routes:[route('exit')]},
      {id:'exit',type:'sink',x:1,y:2}
    ]
  };
  const m=new Model(cfg).advance(3000);
  assert.equal(m.summary().counts.blocked,2);
  m.advance(6000);
  assert.equal(station(m,'b').done,1);
  assert.equal(station(m,'a').blocked,1);
  assert.equal(m.trace(2).at(-1).at,6000);
  const branch=new Model(cfg).advance(3000).command(stop('b')).advance(6000);
  assert.equal(station(branch,'b').blocked,1);
  assert.equal(station(branch,'a').done,2);
  branch.command(resume('b')).advance(10000);
  assert.equal(station(branch,'b').done,1);
  assert.deepEqual(branch.trace(2).filter(e=>e.type==='depart').map(e=>e.at),[0,10000]);
  balanced(branch);
  const tie=new Model(cfg).advance(1500).command(stop('a')).command(resume('a')).advance(6000);
  assert.deepEqual(tie.summary().counts,m.summary().counts);
  assert.deepEqual(tie.summary().stations,m.summary().stations);
});

test('the browser build executes with the same project, service clocks and deterministic routes',()=>{
  const vm=require('node:vm');
  const fs=require('node:fs');
  const env=vm.createContext({});
  for(const file of ['config','routes','engine']){
    vm.runInContext(fs.readFileSync(require.resolve('../kit/'+file+'.js'),'utf8'),env);
  }
  const run=api=>{
    const m=new api.Model(preset('forwarding')).advance(102000);
    const desk=m.config.stations.find(s=>s.type==='process');
    return m.command(stop(desk.id)).advance(117000).command(resume(desk.id)).advance(820000).report();
  };
  assert.deepEqual(JSON.parse(JSON.stringify(run(env.ShiftEngine))),run({Model}));
});

