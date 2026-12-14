'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const C = require('../kit/config.js');
const Routes = require('../kit/routes.js');
const schema = require('../project.schema.json');
const fixture = () => ({
  stations:[
    {id:'in',type:'source',x:0,y:1,routes:[{to:'work'}]},
    {id:'work',x:2,y:1,routes:[{to:'out'}]},
    {id:'out',type:'sink',x:5,y:1}
  ]
});

test('starter with omitted fields normalizes without changing the original',()=>{
  const project=fixture();
  const config=C.normalize(project);
  assert.equal(config.version,1);
  assert.equal(config.name,'My facility');
  assert.equal(config.volume,2000);
  assert.equal(config.minutes,480);
  assert.deepEqual(config.obstacles,[]);
  assert.deepEqual(config.stations[1],{
    ...C.station('work','process',2,1),routes:[{to:'out',when:'any',weight:1}]
  });
  assert.deepEqual(C.normalize(config),config);
  config.stations[1].routes[0].to='other';
  assert.deepEqual(project,fixture());
  project.stations[1].servers=12;
  assert.equal(C.normalize(project).stations[1].capacity,12);
  assert.doesNotThrow(()=>C.normalize({...fixture(),name:'Recepción · 東京'}));
});

test('each example is portable, routable and a fresh copy in Node and a browser context',()=>{
  const arena=vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../kit/config.js'),'utf8'),arena);
  const browser=arena.ShiftConfig;
  const names=C.presets();
  assert.deepEqual(names.map(p=>p.id),['parcel','forwarding','returns','ecommerce','sorter','minimal']);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.presets())),names);
  assert.deepEqual(C.preset(),C.preset('parcel'));
  for (const {id,name,description} of names) {
    assert.ok(description.length>10);
    const raw=JSON.parse(fs.readFileSync(path.join(__dirname,'../examples',id+'.json'),'utf8'));
    assert.equal(raw.$schema,'../project.schema.json');
    const c=C.preset(id);
    assert.equal(c.name,name);
    assert.deepEqual(c,C.normalize(raw));
    assert.equal(Object.hasOwn(c,'$schema'),false);
    assert.deepEqual(JSON.parse(JSON.stringify(browser.preset(id))),c);
    const plan=Routes.plan(c);
    assert.ok(plan.ok,plan.errors.join(' '));
    c.stations[0].routes[0].to='mutated';
    c.obstacles.push({x:0,y:0,w:4,h:2});
    assert.deepEqual(C.preset(id),C.normalize(raw));
  }
  for (const key of ['unknown','constructor','__proto__',true,null]) assert.throws(()=>C.preset(key),/Template/);
});

test('schema exposes all canonical public keys and default values',()=>{
  const raw=C.normalize(fixture());
  const same=(shape,value)=>assert.deepEqual(Object.keys(shape.properties).sort(),Object.keys(value).sort());
  same(schema,{...raw,laneGap:0,$schema:'project.schema.json',feed:[]});
  same(schema.$defs.station,raw.stations[1]);
  same(schema.$defs.route,raw.stations[0].routes[0]);
  same(schema.$defs.obstacle,C.preset('parcel').obstacles[0]);
  same(schema.$defs.offer,{key:1,at:0,kind:'regular'});
  for (const [shape,actual] of [[schema,raw],[schema.$defs.station,raw.stations[1]],
      [schema.$defs.route,raw.stations[0].routes[0]]]) {
    for (const [k,v] of Object.entries(shape.properties)) if ('default' in v) assert.deepEqual(actual[k],v.default);
  }
});

test('arrival rows keep order at ties, round-trip at cutoff and cannot be silently discarded',()=>{
  const feed=[{at:0,kind:'regular'},{at:0,kind:'flag'},{at:60000,kind:'heavy'}];
  const cfg=C.normalize({...fixture(),minutes:1,feed});
  assert.equal(cfg.volume,3);
  assert.deepEqual(cfg.feed,feed);
  assert.notEqual(cfg.feed[0],feed[0]);
  const reject=(rows,volume=rows?.length)=>assert.throws(()=>C.normalize({...fixture(),minutes:1,feed:rows,volume}));
  reject([]);
  reject(null);
  reject(feed,2);
  reject(feed.toReversed());
  reject([{at:60001,kind:'flag'}]);
  reject([{at:2.5,kind:'heavy'}]);
  reject([{at:0,kind:'standard'}]);
  reject([{...feed[0],customerId:'nonstandard'}]);
  reject(new Array(3));
  const maximum=Array(100000).fill(feed[0]);
  assert.equal(C.normalize({...fixture(),feed:maximum}).volume,100000);
  reject(maximum.concat(feed[0]));
});

test('project and station fields reject unknown keys, bad percentages and out-of-range settings',()=>{
  for (const patch of [
    {version:2},{version:'1'},{name:' '},{name:'x\nx'},{width:201},{depth:3},{volume:0},
    {seed:-1},{seed:4294967296},{minutes:1441},{pattern:'invalid'},{speed:.19},{speed:Infinity},
    {flagPct:60,heavyPct:41},{flagPct:-1},{volum:2},{obstacles:[{x:15,y:0,w:2}]},
    {obstacles:Array(101).fill({x:0,y:0})},{$schema:false}
  ]) assert.throws(()=>C.normalize({...fixture(),...patch}));
  for (const patch of [
    {id:'2a'},{id:'constructor'},{id:'a'.repeat(25)},{id:'a.'},{type:'induct'},
    {servers:2.5},{servers:65},{capacity:100001},{servers:2,capacity:1},{seconds:0},
    {seconds:NaN},{variation:91},{machine:1},{x:16},{y:-1},{name:'T'.repeat(49)},
    {routes:[{to:'out',when:'all'}]},{routes:[{to:'out',weight:0}]},
    {routes:[{to:'out',weigth:5}]},{routes:[{to:'out',weight:1001}]}
  ]) {
    const p=fixture();
    Object.assign(p.stations[1],patch);
    assert.throws(()=>C.normalize(p));
  }
  const high=fixture();
  Object.assign(high.stations[1],{seconds:.1,servers:64,capacity:100000,variation:90});
  assert.doesNotThrow(()=>C.normalize({...high,width:200,depth:200,minutes:1440,volume:100000,speed:5,
    seed:4294967295,flagPct:65,heavyPct:35}));
});

test('every station is reachable, outgoing rules cover every class and loops fail',()=>{
  const bad=(edit,regex)=>{
    const project=fixture();edit(project.stations);
    assert.throws(()=>C.normalize(project),regex);
  };
  bad(s=>s[1].type='source',/exactly one source/);
  bad(s=>s[0].type='process',/exactly one source/);
  bad(s=>s[2].type='process',/sink/);
  bad(s=>s.push({...s[1]}),/twice/);
  bad(s=>s.push({type:'sink',id:'nowhere',x:2,y:2}),/unreachable/);
  bad(s=>s[1].routes[0].to='dangling',/missing station/);
  bad(s=>s[2].routes=[{to:'work'}],/exit/);
  bad(s=>s[1].routes[0].to='in',/source/);
  bad(s=>s[1].routes[0].to='work',/itself/);
  bad(s=>s[1].routes[0].when='heavy',/each parcel class/);
  bad(s=>{
    s[1].routes.push({to:'loop'});
    s.push({id:'loop',x:3,y:2,routes:[{to:'work'}]});
  },/cycle/);
  const full=fixture();
  full.stations[0].routes=['regular','flag','heavy'].map(when=>({when,to:'work'}));
  full.stations.reverse();
  assert.doesNotThrow(()=>C.normalize(full));
  assert.doesNotThrow(()=>C.normalize({stations:[fixture().stations[0],{id:'work',type:'sink',x:6,y:5}]}));
});

test('64 reachable nodes are supported, a 65th exceeds the project format',()=>{
  const stations=Array.from({length:64},(_,i)=>({
    id:'s'+i,x:i,y:0,type:!i?'source':i===63?'sink':'process',
    routes:i===63?[]:[{to:'s'+(i+1)}]
  }));
  const valid=C.normalize({width:64,stations});
  assert.ok(Routes.plan(valid).ok);
  assert.throws(()=>C.normalize({width:64,stations:stations.concat(stations[0])}),/64 entries/);
});


test('order fulfillment addresses a bottleneck by changing one weight or staffing one more person',()=>{
  const {Model}=require('../kit/engine.js');
  function run(change) {
    const p=C.preset('ecommerce');
    const get=id=>p.stations.find(s=>s.id===id);
    change(get);
    const people=p.stations.reduce((acc,s)=>acc+(s.type==='process'&&!s.machine?s.servers:0),0);
    const m=new Model(p);
    const {offered,handed,refused}=m.advance(m.end).summary().counts;
    return {people,offered,handed,refused,pending:offered-handed-refused};
  }
  const original=run(()=>{});
  assert.deepEqual(original,{people:10,offered:4500,handed:3293,refused:1158,pending:49});
  const hire=run(get=>get('packA').servers++);
  const route=run(get=>get('pick').routes.find(r=>r.to==='packA').weight=1);
  assert.deepEqual(route,{people:10,offered:4500,handed:4500,refused:0,pending:0});
  assert.deepEqual(hire,{...route,people:11});
});

test('32 matched order fulfillment days distinguish time in the system from completions',()=>{
  const {Model}=require('../kit/engine.js');
  const {check}=require('../kit/check.js');
  const totals=Array.from({length:3},()=>({handed:0,refused:0,pending:0,flowMs:0,complete:0}));
  for (let seed=7001;seed<=7032;seed++) {
    let sameOffers;
    for (const [index,aggregate] of totals.entries()) {
      const config=C.preset('ecommerce');
      config.seed=seed;
      const get=id=>config.stations.find(s=>s.id===id);
      if (index===1) get('packA').servers=2;
      if (index===2) get('pick').routes.find(r=>r.to==='packA').weight=1;
      const offers=[];
      const m=new Model(config,{onEvent:e=>{if(e.type==='offer') offers.push(e.id,e.at,e.kind);}});
      m.advance(m.end);
      const report=m.report();
      check(report);
      const {counts:{offered,handed,refused},meanFlowMs}=report.summary;
      assert.equal(offered,4500);
      assert.equal(offers.length,offered*3);
      if (index===0) sameOffers=offers;
      else assert.deepEqual(offers,sameOffers);
      aggregate.handed+=handed;
      aggregate.refused+=refused;
      aggregate.pending+=offered-handed-refused;
      aggregate.flowMs+=Math.round(meanFlowMs*handed);
      aggregate.complete+=Number(handed===offered);
    }
  }
  assert.deepEqual(totals,[
    {handed:103933,refused:38431,pending:1636,flowMs:98376058074,complete:0},
    {handed:144000,refused:0,pending:0,flowMs:20674024490,complete:32},
    {handed:144000,refused:0,pending:0,flowMs:34666288524,complete:32}
  ]);
});
