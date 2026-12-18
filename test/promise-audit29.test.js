'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../kit/spill.js'),A=require('../kit/promise-audit.js');
const config={cutoff:100,goal:90,queueLimit:12,trigger:60,latest:75,breakMs:10,load:4,reset:1,
  times:{AA:3,AB:4,BA:2,BB:5},fresh:2,worn:3,wearAfter:9,slots:1,service:8,stops:[]};
const manifest=(...times)=>({id:'D',pairs:times.map((at,i)=>({id:'P'+i,at,order:'AA',front:100,rear:100}))});
function study(){
  const day=manifest(0,25,70,95,123);
  day.pairs[0].front=17;day.pairs[1].rear=42;
  day.pairs[4].front=15;day.pairs[4].rear=20;
  const before=S.simulate(day,{...config,stops:[{at:10,ms:8}]});
  const after=S.simulate(day,{...config,stationStops:[{at:25,ms:8}]});
  return {day,before,after};
}

test('A flat on-time total can conceal both a lost rear carton and a recovered front carton',()=>{
  const {day,before,after}=study();
  const original=structuredClone([day,before,after]);
  assert.equal(before.summary.onTime,after.summary.onTime);
  const result=A.inspect(day,before,after,100);
  assert.deepEqual(result,{gained:1,lost:1,kept:4,missed:4,changes:[
    {pair:'P0',side:'front',due:17,limit:17,before:25,after:17,kind:'gained',lateBy:0,delta:-8},
    {pair:'P1',side:'rear',due:42,limit:42,before:42,after:50,kind:'lost',lateBy:8,delta:8}
  ]});
  const first=A.explain(day,before,after,result.changes[0]);
  assert.equal(first.phase,'exit');assert.equal(first.at,17);assert.match(first.summary,/earlier/);
  const second=A.explain(day,before,after,result.changes[1]);
  assert.equal(second.pair,'P1');assert.equal(second.phase,'start');assert.equal(second.at,25);
  assert.match(second.summary,/later/);
  assert.deepEqual([day,before,after],original);
  assert.deepEqual(A.inspect(day,after,after,100),{gained:0,lost:0,kept:5,missed:5,changes:[]});
});

test('The cutoff wins over a later deadline. Exact ties count even if transfer finished earlier.',()=>{
  const day=manifest(83);day.pairs[0].front=200;day.pairs[0].rear=99;
  const before=S.simulate(day,config),after=S.simulate(day,{...config,service:9});
  const a=A.inspect(day,before,after,100);
  assert.deepEqual(a,{gained:0,lost:1,kept:0,missed:1,changes:[
    {pair:'P0',side:'front',due:200,limit:100,before:100,after:101,kind:'lost',lateBy:1,delta:1}
  ]});
  assert.equal(before.summary.stationOnTime,2);assert.equal(after.summary.stationOnTime,2);
  assert.equal(after.summary.unfinished,2);
  assert.equal(A.inspect(day,after,before,100).changes[0].lateBy,0);
});

test('A shifted release may miss its own deadline before admission, and both sides count independently',()=>{
  const day=manifest(83,125);
  const old=S.simulate(day,config),next=S.simulate(day,{...config,service:9});
  const x=A.inspect(day,old,next,100);
  assert.equal(x.missed,2);assert.equal(x.lost,2);
  assert.deepEqual(x.changes.map(c=>c.side),['front','rear']);
  assert.equal(x.changes[0].delta,1);
});

test('Both ledgers must match the manifest, the shift boundary and all reported deadline totals',()=>{
  for(const bad of [0,-1,NaN,1.2,86400001,undefined,'100']){
    const {day,before,after}=study();
    assert.throws(()=>A.inspect(day,before,after,bad));
  }
  for(const side of ['before','after']){
    for(const change of [r=>r.rows.pop(),r=>r.rows.push(r.rows[0]),r=>r.rows.reverse(),
      r=>r.rows[0].id='wrong',r=>r.rows[1].exit=r.rows[1].serviceStart,r=>r.rows[2].exit=Infinity,
      r=>r.rows[4].exit++,r=>r.rows[0].start=-1,r=>r.rows[0].motion=1.5,
      ...['pairs','late','onTime','unfinished','stationOnTime','drainedAt'].map(k=>r=>r.summary[k]++)]){
      const x=study();change(x[side]);
      assert.throws(()=>A.inspect(x.day,x.before,x.after,100));
    }
  }
  for(const key of ['P1','=P','-4','@bad','A\nB',12]){
    const {day,before,after}=study();
    day.pairs[0].id=before.rows[0].id=after.rows[0].id=key;
    assert.throws(()=>A.inspect(day,before,after,100));
  }
  const {day,before,after}=study();
  const c=A.inspect(day,before,after,100).changes[0];
  assert.throws(()=>A.explain(day,before,after,{...c,pair:'Other'}));
  assert.throws(()=>A.explain(day,before,after,{...c,due:c.due+1}));
});

test('CSV only writes checked anonymous columns and rejects formulas, forged values or control characters',()=>{
  const {day,before,after}=study(),{changes}=A.inspect(day,before,after,100);
  const header='pair,side,kind,due_ms,limit_ms,before_ms,after_ms,late_by_ms,delta_ms\n';
  assert.equal(A.csv([]),header);
  assert.equal(A.csv(changes.map(c=>({...c,private:'never export'}))),
    header+'P0,front,gained,17,17,25,17,0,-8\nP1,rear,lost,42,42,42,50,8,8\n');
  for(const bad of [{pair:'=1+1'},{pair:'1,2'},{pair:'\tABC'},{pair:'A\rB'},{side:'-f'},
    {kind:'+g'},{kind:'lost'},{before:'25'},{after:17.5},{limit:18},{delta:0},{lateBy:8}])
    assert.throws(()=>A.csv([{...changes[0],...bad}]));
});

test('D862 traces two missed promises back to a different pair moving across the break',()=>{
  const Z=require('../kit/solve.js'),r=require('../examples/solve.json'),info=r.screen.after.worst.info;
  const raw=Z.screen().find(x=>x.id===info.id);
  const {day,before,after}=Z.replay(r.model,r.policy,raw,info,r.choice);
  const {changes,gained,lost,kept,missed}=A.inspect(day,before,after,r.model.plan.cutoff);
  assert.deepEqual([gained,lost,kept,missed],[77,2,1878,43]);
  const losses=changes.filter(c=>c.kind==='lost');
  assert.deepEqual(losses.map(c=>[c.pair,c.side,c.lateBy]),[['P0668','front',583858],['P0659','rear',460485]]);
  for(const change of losses){
    const x=A.explain(day,before,after,change);
    assert.deepEqual([x.pair,x.phase,x.at,x.before,x.after],['P0643','start',17135799,17135799,18795940]);
    assert.match(x.summary,/before the break to after/);
  }
});

test('Independent event comparison matches the simulator on varied admissions, stops, capacities and deadlines',()=>{
  let seed=501;
  function draw(bound){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%bound;}
  for(let i=0;i<200;i++){
    let t=0;
    const day=manifest(...Array.from({length:1+draw(12)},()=>t+=draw(16)));
    for(const p of day.pairs){p.front=draw(120);p.rear=draw(120);}
    const stop=()=>Array.from({length:draw(4)},()=>({at:draw(101),ms:1+draw(20)}));
    const run=()=>S.simulate(day,{...config,trigger:draw(76),service:1+draw(14),slots:1+draw(4),
      stationStops:stop(),stops:stop()});
    const a=run(),b=run(),result=A.inspect(day,a,b,100);
    assert.deepEqual({gained:result.gained,lost:result.lost},S.compare(day,a,b,100));
    for(const c of result.changes){
      const trace=A.explain(day,a,b,c);
      const j=day.pairs.findIndex(p=>p.id===trace.pair);
      assert.equal(trace.before,a.rows[j][trace.phase]);assert.equal(trace.after,b.rows[j][trace.phase]);
      assert.equal(Math.sign(trace.after-trace.before),Math.sign(c.delta));
      assert.ok(trace.at<=Math.min(c.before,c.after));
    }
  }
});
