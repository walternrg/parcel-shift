'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../kit/appointment.js'),C=require('../kit/continuity.js'),X=require('../kit/shift-examples.js');

function parcel(ref,at,allowance=600000){
  return {ref:'Private-'+ref,at,due:at+allowance,mass:8,length:.62,width:.4,height:.32,review:false};
}
const day=(at,allowance)=>({rows:[parcel('X',at,allowance)]});

test('Only authorized appointments may move and the stop interval must fit in the shift',()=>{
  const s=A.example(),end=s.base.plan.minutes*60;
  assert.deepEqual(A.normalize(s),s);
  for(const change of [
    {extra:true},{base:{...s.base,budget:0}},{index:-1},{index:C.layouts(s.base).length},
    {from:s.to},{from:-1},{to:end+1},{to:1.2},{from:s.maxAdvance*60-1},
    {maxAdvance:121},{step:0},{step:1,slip:0},{slip:-1},{slip:s.step+1},{slip:11,step:12},
    {maxAdvance:0,slip:1},{last:s.first-1},{first:-1},{last:s.first+121},
    {first:end/60-s.base.stop,last:end/60-s.base.stop+1},{reserve:-1},{reserve:s.base.space+1}
  ])assert.throws(()=>A.normalize({...s,...change}));
  assert.doesNotThrow(()=>A.normalize({...s,from:s.maxAdvance*60,to:end}));
});

test('Arrival changes include the start and exclude the end, preserve promises and retain tied parcel order',()=>{
  const s=A.example(),lo=s.from*1000,hi=s.to*1000,delta=s.maxAdvance*60000;
  const rows=[lo-delta,lo-1,lo,lo,hi-1,hi].map((at,i)=>parcel(i,at));
  rows[2].review=true;
  const prior=structuredClone(rows);
  const result=A.advance(s,rows,s.maxAdvance);
  assert.deepEqual([result.eligible,result.changed],[3,3]);
  assert.deepEqual(result.rows,[0,2,3,1,4,5].map(i=>({...prior[i],at:prior[i].at-(i>=2&&i<=4?delta:0)})));
  assert.deepEqual(rows,prior);
  assert.deepEqual(A.advance(s,rows,0),{rows:prior,eligible:3,changed:0});
  for(const minutes of [-1,.5,s.maxAdvance+1])assert.throws(()=>A.advance(s,rows,minutes));
});

test('A late truck removes the benefit of a five-minute lead and a failed holdout cannot change the selected lead',()=>{
  const s={...A.example(),maxAdvance:10,first:200,last:201},lo=s.from*1000;
  const training=[day(lo,0)],late=[day(s.to*1000,0),day(0)];
  const r=A.run(s,training);
  assert.deepEqual([r.status,r.lead],['unchecked',10]);
  const blocked=A.run({...s,maxAdvance:5},training);
  assert.deepEqual([blocked.status,blocked.best,blocked.check],['no-fit',null,null]);
  assert.equal(A.run({...s,maxAdvance:5,slip:0},training).lead,5);

  const g=A.study(s,training,late);
  assert.equal(g.next().value.phase,'screen');
  late[0].rows[0].due+=600000;
  s.slip=0;
  let u;
  do{u=g.next();}while(!u.done);
  const checked=u.value;
  assert.deepEqual(checked.selection,r.selection);
  assert.equal(checked.lead,r.lead);
  assert.equal(checked.status,'failed');
  assert.deepEqual(checked.check.failedShifts,[1]);
  assert.deepEqual(checked.check.byStart.map(z=>z.start),[200,201,null]);
  assert.equal(checked.check.tested,2*2*(2*2*3+1));
  assert.doesNotMatch(JSON.stringify(checked),/Private-|"ref"|"rows"|"items"/);
  assert.throws(()=>A.run(s,training,[{rows:[parcel('Y',lo,0)]}]),/identical/);
  assert.throws(()=>A.run(s,training,[{seed:1}]),/separate/);
  assert.throws(()=>A.run(s,[{seed:1}],[{seed:1}]),/distinct/);
});

test('The default independent grid covers each minute and response delay, both durations and one no-stop control',()=>{
  const s=A.example(),cases=A.cases(s,true);
  const triples=new Set(cases.map(x=>[x.start,x.duration,x.lag].join('/')));
  assert.equal(triples.size,82*3*2+1);
  assert.equal(cases.length,triples.size);
  assert.equal(cases.filter(x=>!x.duration).length,1);
  for(let start=160;start<=241;start++)for(const duration of [18,35])for(const lag of [0,1,2])
    assert.ok(triples.has([start,duration,lag].join('/')));
});

test('Both previous overflow witnesses clear the hard limit with original promises and maximum carrier delay',()=>{
  const s=A.example(),layout=C.layouts(s.base)[s.index],plan=s.base.plan;
  for(const [seed,start,lag,peak] of [[810022011,170,2,186],[810023700,184,0,173]]){
    const rows=X.generate(plan.id,{...plan,seed}),prior=structuredClone(rows);
    const pair=A.paired(s,layout,rows,s.maxAdvance-s.slip,{start,duration:35,lag});
    const {before,after}=pair;
    assert.equal(before.peak,peak);
    assert.ok(before.queue.overMs>0);
    assert.equal(pair.changed,240);
    assert.equal(after.offered,2000);
    assert.equal(after.onTime,before.onTime+pair.gained-pair.lost);
    assert.ok(after.onTime>=1900);
    assert.ok(after.peak<=s.base.space);
    assert.equal(after.queue.overMs,0);
    assert.equal(after.endMs-after.actualMs,s.base.cart.pause*60000);
    assert.deepEqual(rows,prior);
    assert.doesNotMatch(JSON.stringify(pair),/"ref"|"rows"|"items"/);
  }
});

test('The training reserve is distinct from hard space, service and break limits',()=>{
  const s=A.example(),m={peak:160,onTime:1900,offered:2000,endMs:s.base.plan.minutes*60000};
  assert.deepEqual(A.failures(s,m,true),[]);
  assert.deepEqual(A.failures(s,{...m,peak:170},true),['reserve']);
  assert.deepEqual(A.failures(s,{...m,peak:170}),[]);
  assert.deepEqual(A.failures(s,{...m,peak:171,onTime:1899,endMs:m.endMs+1}),['space','service','break']);
});
