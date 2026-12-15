'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../kit/physics.js'),M=require('../kit/machine.js');
function fixed(changes={}){
  const s=P.example();
  return {...s,line:{...s.line,...changes},gripPct:100,torquePct:100,delayMax:s.line.delay};
}
const key=c=>[c.order,c.delay,c.torque,c.front,c.rear].join('/');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);

test('Mixed search copies load profiles and refuses invalid or ambiguous ranges',()=>{
  const input=structuredClone(P.example()),s=P.normalize(input);
  assert.deepEqual(s,input);
  input.line.lead.mass=1;input.line.follow.mu=.5;input.reserve=0;
  assert.deepEqual(s,P.example());
  assert.ok(Object.isFrozen(s.line)&&Object.isFrozen(s.line.lead)&&Object.isFrozen(s.line.follow));
  assert.throws(()=>{s.line.follow.offset=.1;},TypeError);
  for(const changes of [
    {unknown:1},{line:{lead:{}}},{line:{...s.line,follow:null}},{line:{...s.line,torqueFactor:.9}},
    {reserve:-1},{reserve:400.1},{delayMax:s.line.delay-1},{delayMax:501},{delayMax:NaN},
    {torquePct:49},{torquePct:101},{gripPct:10},{gripPct:100.5}
  ])assert.throws(()=>P.normalize({...s,...changes}));
  assert.throws(()=>P.settings(s,{...P.nominal(s),order:'AC'},.7));
});

test('Order and per-position traction vary independently, with unique extra cases outside the search grid',()=>{
  const s=P.example(),grid=P.cases(s),extra=P.interior(s),seen=new Set();
  assert.equal(grid.length,64);
  assert.equal(extra.length,96);
  assert.deepEqual(extra,P.interior(s));
  const orders=['AA','AB','BA','BB'];
  for(const c of [...grid,...extra]){
    assert.ok(orders.includes(c.order));
    assert.ok(!seen.has(key(c)));seen.add(key(c));
    for(const [field,min,max] of [['front',80,100],['rear',80,100],['torque',80,100],['delay',120,160]])
      assert.ok(Number.isInteger(c[field])&&c[field]>=min&&c[field]<=max);
    const line=P.settings(s,c,.65);
    assert.equal(line.speed,.65);
    assert.equal(line.delay,c.delay);
    near(line.torqueFactor,c.torque/100);
    for(const [i,pos,pct] of [[0,'lead',c.front],[1,'follow',c.rear]]){
      const profile=c.order[i]==='A'?s.line.lead:s.line.follow;
      near(line[pos].mu,profile.mu*pct/100);
      assert.deepEqual({...line[pos],mu:profile.mu},profile);
    }
  }
  for(const order of orders){
    assert.equal(grid.filter(c=>c.order===order).length,16);
    assert.equal(extra.filter(c=>c.order===order).length,24);
  }
  assert.equal(P.cases(fixed()).length,4);
  assert.deepEqual(P.interior(fixed()),[]);
});

test('A slipping follower can pass the hard stop but fail the requested millimetres of reserve',()=>{
  const s=P.example(),c=P.nominal(s);
  assert.deepEqual(c,{order:'AB',delay:120,torque:100,front:100,rear:100});
  const failed=P.inspect(s,c,.78,2),reverse=P.inspect(s,P.nominal(s,'BA'),.78,2);
  assert.ok(failed.lead>0&&failed.follow<=0&&failed.finalSpeeds[1]>.15);
  assert.ok(reverse.lead<=0&&reverse.follow>0&&reverse.finalSpeeds[0]>.15);
  assert.ok(failed.reasons.includes('overrun'));
  const raw=M.simulatePair(P.settings(s,c,.75),2),nearMiss=P.inspect(s,c,.75,2);
  assert.ok(raw.summary.slip>0);
  assert.equal(nearMiss.end,'complete');
  near(nearMiss.margin,Math.min(raw.summary.margin,raw.summary.followMargin));
  assert.ok(nearMiss.margin*1000>7&&nearMiss.margin*1000<8);
  assert.deepEqual(nearMiss.reasons,['reserve']);
  const acceptable=P.inspect({...s,reserve:7},c,.75,2);
  assert.deepEqual(acceptable.reasons,[]);
  near(acceptable.margin,nearMiss.margin);
});

test('An off-grid request is checked first. Only survivors retain all three time-step replays',()=>{
  const input=structuredClone(fixed({speed:.73})),before=structuredClone(input);
  const it=P.study(input);
  const first=it.next();
  assert.deepEqual(first.value,{speed:.73,tested:1,total:12,count:1});
  input.line.follow.mass=88;input.reserve=399;
  let step,n=1;
  do{
    step=it.next();
    if(!step.done)assert.equal(step.value.count,++n);
  }while(!step.done);
  const r=step.value;
  assert.deepEqual(r.settings,before);
  assert.deepEqual(r.results.map(x=>x.speed),[.73,.70]);
  assert.ok(r.results[0].first.reasons.includes('reserve'));
  assert.equal(r.status,'passed');
  assert.equal(r.selected,.70);
  assert.equal(r.chosen.length,4);
  assert.equal(r.tested,n);
  assert.equal(r.challenge.tested,0);
  for(const c of r.chosen){
    assert.deepEqual(c.steps.map(x=>x.step).sort(),[1,2,4]);
    assert.ok(c.steps.every(x=>x.speed===r.selected&&x.margin*1000>=r.settings.reserve));
  }
});

test('Slowing the request cannot remove a blockage, bypass geometry or create a nonexistent speed',()=>{
  for(const [change,reason] of [[{jam:true},'blocked'],[{lead:{mass:51}},'overload'],
    [{follow:{length:.50}},'support'],[{follow:{width:.59}},'width']]){
    const r=P.run(fixed(change));
    assert.equal(r.status,'no-fit');
    assert.equal(r.selected,null);
    assert.equal(r.results.length,1);
    assert.ok(r.results[0].first.reasons.includes(reason));
    assert.deepEqual(r.chosen,[]);
  }
  const limit=P.run({...fixed({speed:.1}),reserve:400});
  assert.equal(limit.status,'no-fit');
  assert.equal(limit.selected,null);
  assert.deepEqual(limit.results.map(x=>x.speed),[.1]);
});

test('Published mixed-load evidence matches the selected grid and the separate challenge ledger',()=>{
  const r=require('../examples/physics.json'),s=P.example();
  assert.deepEqual(r.settings,s);
  assert.deepEqual(r.original,P.inspect(s,P.nominal(s),s.line.speed,2));
  assert.deepEqual(r.control,P.inspect(s,P.nominal(s,'AA'),s.line.speed,2));
  assert.equal(r.selected,.6);
  assert.equal(r.status,'passed');
  assert.deepEqual(r.chosen.map(z=>key(z.conditions)),P.cases(s).map(key));
  const accepted=r.results.at(-1),all=r.chosen.flatMap(z=>z.steps);
  assert.equal(r.tested,r.results.reduce((n,x)=>n+x.tested,0));
  assert.equal(accepted.tested,r.conditions*3);
  assert.equal(accepted.tested,all.length);
  assert.ok(all.every(x=>x.end==='complete'&&!x.reasons.length&&x.margin*1000>=s.reserve));
  assert.equal(accepted.worst.margin,Math.min(...all.map(x=>x.margin)));
  const h=r.challenge;
  assert.equal(h.tested,P.interior(s).length);
  assert.equal(h.originalMisses-h.recovered+h.regressed,h.misses);
  assert.equal(h.misses,0);
  assert.equal(h.first,null);
  assert.ok(P.interior(s).some(c=>key(c)===key(h.worst.conditions)));
  assert.deepEqual(h.worst,P.inspect(s,h.worst.conditions,r.selected,2));
});
