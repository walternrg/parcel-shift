'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const Scene=require('../kit/scene.js');
const {preset}=require('../kit/config.js');
const {Model}=require('../kit/engine.js');
function config(){
  const c=preset('minimal');
  c.stations[1].variation=0;
  return {...c,volume:3,laneGap:5,feed:[0,0,5500].map((at,i)=>({at,kind:['regular','heavy','flag'][i]}))};
}
const sample=(m,at=m.now)=>Scene.sampleMotion(m.advance(at).view());
const parcel=(poses,id)=>poses.find(p=>p.id===id);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

test('staging, service, queue and exit preserve the same full-sized carton on both sides of event boundaries',()=>{
  const c=config(),m=new Model(c);
  let prev=[];
  const events=[3000,5000,8000,10000,13000,20000,22000,37000,39000];
  for(let t=0;t<=39001;t+=1){
    if(t%19!==0&&!events.some(e=>Math.abs(e-t)<=1))continue;
    const now=sample(m,t);
    assert.equal(now.length,new Set(now.map(p=>p.id)).size);
    assert.equal(now.length,m.summary().counts.offered-m.summary().counts.handed);
    for(const cur of now){
      assert.equal(cur.kind,c.feed[cur.id-1].kind);
      assert.equal(cur.size??1,1);
      const last=parcel(prev,cur.id);
      if(last)assert.ok(dist(cur,last)<.066,'parcel '+cur.id+' jumped at '+t);
    }
    prev=now;
  }
  assert.deepEqual(m.report(),new Model(c).advance(m.now).report());
});
test('another parcel leaving the queue cannot reshuffle the remaining shelf locations',()=>{
  const m=new Model(config());
  const before=sample(m,19999),after=sample(m,20000);
  assert.deepEqual(parcel(before,3),parcel(after,3));
  assert.equal(parcel(after,2).mode,'service');
  assert.equal(dist(parcel(before,2),parcel(after,2)),0);
  assert.ok(dist(parcel(after,2),parcel(sample(m,20910),2))>.8);
});
test('a stopped worker freezes the retrieval and resumes with the same progress',()=>{
  const m=new Model(config());
  m.advance(20300).command({id:'work',type:'stop'});
  const paused=parcel(sample(m),2);
  assert.deepEqual(parcel(sample(m,51234),2),paused);
  m.command({id:'work',type:'resume'});
  assert.deepEqual(parcel(sample(m),2),paused);
  assert.deepEqual(parcel(sample(m,51634),2),parcel(sample(new Model(config()),20700),2));
});
test('the portal clips the actual carton at the entrance and the exit',()=>{
  const m=new Model(config());
  const edge=(t,id)=>parcel(sample(m,t),id)?.cuts[0]?.limit;
  assert.ok(edge(0,1)>.34);
  assert.ok(edge(200,1)<.34);
  assert.equal(edge(1000,1),undefined);
  assert.ok(edge(21999,1)>.34);
  assert.equal(parcel(sample(m,22000),1),undefined);
});
test('a parallel station keeps stable server identities through the release of another job',()=>{
  const c=config();
  c.stations[1].servers=2;
  const m=new Model(c);
  assert.deepEqual(parcel(sample(m,19999),2),parcel(sample(m,20000),2));
  assert.equal(m.view().motion.jobs.length,2);
  assert.deepEqual(m.view().motion.jobs.map(j=>[j.id,j.bench]),[[2,1],[3,0]]);
});

test('the 2,000-parcel day conserves the complete visible ID set across every event, even in a five-deep queue',()=>{
  const c=preset('parcel'),times=new Map(),expected=new Set();
  const collect=new Model(c,{onEvent:e=>{
    if(!times.has(e.at))times.set(e.at,[]);
    if(['offer','refuse','handoff'].includes(e.type))times.get(e.at).push(e);
  }});
  collect.advance(collect.end);
  const m=new Model(c);
  let peak=0;
  for(const [t,changes] of times){
    const prev=new Map((t?sample(m,t-1):[]).map(p=>[p.id,p]));
    for(const e of changes)if(e.type==='offer')expected.add(e.id);else expected.delete(e.id);
    const poses=sample(m,t);
    assert.equal(poses.length,expected.size);
    const ids=new Set();
    for(const p of poses){
      assert.ok(!ids.has(p.id)&&expected.has(p.id));
      ids.add(p.id);
      if(prev.has(p.id))assert.ok(dist(p,prev.get(p.id))<.004,'position discontinuity for '+p.id+' at '+t);
    }
    for(const s of m.summary().stations)peak=Math.max(peak,s.waiting);
  }
  assert.equal(peak,5);
  assert.equal(m.summary().counts.offered,2000);
});
