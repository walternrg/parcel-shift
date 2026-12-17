'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {simulate,normalizeStops}=require('../kit/spill.js');
const {check}=require('../kit/spill-check.js');
const cfg={cutoff:100,goal:100,queueLimit:4,trigger:60,latest:75,breakMs:10,load:4,reset:1,
  times:{AA:3,AB:4,BA:2,BB:5},fresh:2,worn:3,wearAfter:9,slots:1,service:8};
const day=(...times)=>({id:'D',pairs:times.map((at,i)=>({id:'P'+i,order:'AA',at,front:100,rear:100}))});
const spans=(...windows)=>windows.map(([at,end])=>({at,ms:end-at}));
const d=day(0,0,0);
const c={...cfg,
  stationStops:spans([24,26],[17,21],[18,20],[0,3],[5,7],[6,9],[10,12],[13,16]),
  stops:spans([20,22],[17,20],[24,27],[28,30],[29,33],[38,41])};

test('Two interrupted machines retain partial work, overlap only within their own clocks and release at ties',()=>{
  const original=structuredClone(c);
  assert.deepEqual(normalizeStops(c.stops,100),spans([17,22],[24,27],[28,33],[38,41]));
  const r=simulate(d,c);
  assert.deepEqual(c,original);
  // P0 works 2 + 1 + 1 ms loading. The loader goes down exactly at
  // completion, leaving the following roller and transfer phases intact.
  // P0 processes 2 + 1 + 5 ms and exits exactly at the next stop.
  assert.deepEqual(r.rows,[
    {id:'P0',start:3,motion:13,stationary:16,reserve:16,done:18,free:19,serviceStart:22,exit:38},
    {id:'P1',start:21,motion:27,stationary:30,reserve:38,done:40,free:41,serviceStart:41,exit:49},
    {id:'P2',start:41,motion:45,stationary:48,reserve:49,done:51,free:52,serviceStart:51,exit:59}
  ]);
  const x=r.summary;
  assert.deepEqual([x.firstBlock,x.blocks,x.blockedMs,x.peak,x.firstOver,x.overMs,x.stop],[30,2,9,6,0,3,60]);
  assert.equal(x.onTime,6);assert.equal(x.pass,false);
  assert.deepEqual(simulate(d,{...c,stops:normalizeStops(c.stops,100),stationStops:normalizeStops(c.stationStops,100)}),r);
  for(const k of ['start','motion','reserve','done','free','serviceStart','exit']){
    const changed=structuredClone(r);
    changed.rows[0][k]++;
    assert.equal(check(d,c,changed).ok,false);
  }
  for(const k of ['stops','stationStops'])assert.equal(check(d,{...c,[k]:[]},r).ok,false);
});

test('An idle loader may take a break while down, a held pair cannot, and a restart tie admits work',()=>{
  const arrival=day(59);
  const run=(stationStops,latest=75)=>simulate(arrival,{...cfg,latest,stationStops,stops:[]});
  let x=run(spans([59,65],[68,72]));
  assert.equal(x.summary.stop,60);assert.equal(x.rows[0].start,72);
  x=run(spans([59,60]));
  assert.equal(x.rows[0].start,60);assert.equal(x.summary.stop,70);
  x=run(spans([60,82]));
  // At 59 only the nominal 10 ms cycle is known. The interruption
  // after admission cannot be used to reschedule the pair retroactively.
  assert.equal(x.rows[0].start,59);assert.equal(x.rows[0].motion,85);
  assert.equal(x.summary.stop,91);assert.equal(x.summary.breakOK,false);
  assert.equal(x.summary.pass,false);
  const forced=run(spans([78,86]),65);
  assert.equal(forced.summary.stop,65);assert.equal(forced.rows[0].start,75);
  assert.equal(forced.rows[0].motion,87);
});

test('Explicit receiver calendars override the legacy stop and retain the exact original shape',()=>{
  for(let jamAt=0;jamAt<=100;jamAt+=2)for(const jamMs of [0,1,3,11,90]){
    const stops=jamMs?[{at:jamAt,ms:jamMs}]:[],legacy=simulate(d,{...cfg,jamAt,jamMs});
    assert.deepEqual(simulate(d,{...cfg,stops,stationStops:[]}),legacy);
    assert.deepEqual(simulate(d,{...cfg,jamAt:90,jamMs:12,stops}),legacy);
  }
  const late=simulate(day(91),{...cfg,stops:spans([100,112],[100,120])});
  assert.equal(late.rows[0].done,100);assert.equal(late.rows[0].exit,128);
  assert.equal(late.summary.stationOnTime,2);assert.equal(late.summary.unfinished,2);
});

test('Invalid outage fields fail in both production and an independent audit',()=>{
  const valid=simulate(d,c);
  for(const k of ['stops','stationStops'])for(const invalid of [
    null,{},'array',[null],[[]],[{}],new Array(2),[{at:10,ms:0}],[{at:0,ms:-1}],
    [{at:101,ms:1}],[{at:-1,ms:3}],[{at:0,ms:86400001}],[{at:1.5,ms:4}],[{at:1,ms:3.7}],
    [{at:1,ms:Infinity}],[{at:0,ms:2,extra:true}]
  ]){
    const bad={...c,[k]:invalid};
    assert.throws(()=>simulate(d,bad));
    assert.equal(check(d,bad,valid).ok,false);
  }
  assert.throws(()=>simulate(d,cfg));
});

// A direct per-millisecond reference. At each admission decision it only
// sees arrivals to date and current loader availability. Work remaining
// drops once per online tick, independently for each machine.
function reference({pairs},cfg){
  const down=(list,t)=>list.some(s=>s.at<=t&&t<s.at+s.ms);
  function complete(list,at,left){
    while(left>0){
      if(!down(list,at))left--;
      at++;
    }
    return at;
  }
  const rows=[];
  let t=0,stop=null;
  for(const [i,p] of pairs.entries()){
    const move=cfg.times[p.order],transfer=i<cfg.wearAfter?cfg.fresh:cfg.worn;
    for(;;){
      const ready=p.at<=t&&!down(cfg.stationStops,t);
      if(stop===null&&t>=cfg.trigger&&(!ready||t>=cfg.latest)){
        stop=t;t+=cfg.breakMs;
      }else if(!ready)t++;
      else if(stop===null&&t+cfg.load+move+transfer+cfg.reset>cfg.latest){
        stop=cfg.latest;t=stop+cfg.breakMs;
      }else break;
    }
    const start=t,motion=complete(cfg.stationStops,start,cfg.load),stationary=motion+move;
    let reserve=stationary;
    while(rows.filter(r=>r.exit>reserve).length>=cfg.slots)reserve++;
    const done=reserve+transfer,free=done+cfg.reset;
    let serviceStart=done;
    while(rows.some(r=>r.exit>serviceStart)||down(cfg.stops,serviceStart))serviceStart++;
    const exit=complete(cfg.stops,serviceStart,cfg.service);
    rows.push({id:p.id,start,motion,stationary,reserve,done,free,serviceStart,exit});
    t=free;
  }
  return {rows,stop:stop??Math.max(t,cfg.trigger)};
}
test('Repeated, overlapping and simultaneous failures match 2,000 tick-by-tick reference shifts',()=>{
  let seed=423;
  function draw(n){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return Math.floor(seed/4294967296*n);
  }
  for(let j=0;j<2000;j++){
    const cutoff=20+draw(130),latest=draw(cutoff),fresh=1+draw(6);
    const stops=()=>Array.from({length:draw(10)},()=>({at:draw(cutoff+1),ms:1+draw(25)}));
    const plan={...cfg,cutoff,latest,trigger:draw(latest+1),breakMs:1+draw(cutoff-latest),
      load:1+draw(8),reset:draw(4),fresh,worn:fresh+draw(6),wearAfter:draw(9),slots:1+draw(3),
      service:1+draw(17),stationStops:stops(),stops:stops()};
    let at=0;
    const input=day(...Array.from({length:1+draw(10)},()=>at+=draw(15)));
    for(const p of input.pairs)p.order=['AA','AB','BA','BB'][draw(4)];
    const expected=reference(input,plan),actual=simulate(input,plan);
    assert.deepEqual(actual.rows,expected.rows);
    assert.equal(actual.summary.stop,expected.stop);
  }
});
