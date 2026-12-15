'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const S=require('../kit/shift.js');
const M=require('../kit/machine.js');
const R=require('../kit/shift-replay.js');

const end=30*60000;
const row=(ref,at=0,extra={})=>({ref,at,due:end,mass:8,length:.6,width:.38,height:.32,review:false,...extra});
const stop=(station,start=1,duration=1)=>({station,start,duration});
const manual={...S.defaults('orders'),minutes:30,staff:[1,1,1,1],seconds:[1,1,1,1],
  buffers:[0,0,0,0],outage:stop('intake',0,0)};
const powered={...S.defaults('parcel'),minutes:30,staff:[1,0,1,1],seconds:[1,0,1,20],
  buffers:[0,0,0,0],outage:stop('transfer',1,0)};

// A linear scan for each instant, independent of the replay's lookup index.
// A completed but unreleased visit occupies its seat at 100% progress.
function reconcile(run,replay,t){
  const {plan,rows,items}=run,pose=replay.sample(t);
  const totals={arrived:0,completed:0,onTime:0,open:0,outside:0};
  const {station,start,duration}=plan.outage,off=start*60000,on=off+duration*60000;
  const stations=run.stations.map(({id,servers})=>({
    id,servers,active:0,held:0,waiting:0,down:id===station&&off<=t&&t<on,
    refs:Array(servers).fill(null),pieces:Array(servers).fill(null),progress:Array(servers).fill(null)
  }));
  for(const [i,item] of items.entries()){
    const r=rows[i];
    if(r.at>t)continue;
    totals.arrived++;
    if(item.end!==null&&item.end<=t){
      totals.completed++;
      if(item.end<=r.due)totals.onTime++;
      continue;
    }
    totals.open++;
    const v=item.visits.findLast(x=>x.entered<=t);
    if(!v){totals.outside++;continue;}
    const s=stations.find(x=>x.id===v.station);
    if(v.start===null||v.start>t){s.waiting++;continue;}
    const held=v.finish!==null&&v.finish<=t;
    const elapsed=v.station===station?
      Math.max(0,Math.min(t,off)-v.start)+Math.max(0,t-Math.max(v.start,on)):t-v.start;
    s.active++;
    if(held)s.held++;
    assert.equal(s.refs[v.slot],null);
    s.refs[v.slot]=r.ref;
    s.pieces[v.slot]=r;
    s.progress[v.slot]=held?1:elapsed/v.work;
  }
  const where='at '+t+' ms';
  assert.deepEqual(replay.totals(t),totals,where);
  for(const key of Object.keys(totals))assert.equal(pose[key],totals[key],key+' '+where);
  assert.deepEqual(pose.stations,stations,where);
  assert.equal(pose.automated,plan.automated);
  assert.equal(!!pose.machine,plan.automated&&stations[1].active>0,where);
  assert.equal(pose.outside+pose.stations.reduce((n,s)=>n+s.active+s.waiting,0),pose.open,where);
}
function boundaries(run){
  const replay=R.create(run),o=run.plan.outage;
  const marks=new Set([0,replay.focus,replay.end,o.start*60000,(o.start+o.duration)*60000]);
  for(const r of run.rows)marks.add(r.at);
  for(const {visits} of run.items)for(const v of visits){
    for(const t of [v.entered,v.start,v.finish,v.left,replay.midpoint(v)])if(t!==null)marks.add(t);
  }
  // Seek backwards, across releases and immediate reuse of the same slot.
  for(const time of [...marks].sort((a,b)=>b-a)){
    for(const t of [time+1,time,time-1])if(t>=0&&t<=replay.end)reconcile(run,replay,t);
  }
  return replay;
}

test('Both queue policies agree with direct counts at every visit boundary and stop',()=>{
  const rows=Array.from({length:19},(_,j)=>row('Q'+j,53500+Math.floor(j/4)*1000,{
    due:70000+(19-j)*3000,review:j%3===1
  }));
  rows.push(row('Last',end));
  for(const station of ['intake','transfer','exceptions','dispatch']){
    for(const priority of [false,true]){
      const p={...manual,staff:[3,2,1,2],seconds:[2.001,3.005,5.123,4.001],buffers:[2,1,1,1],
        priority,outage:stop(station)};
      const run=S.run(p,rows);
      const replay=boundaries(run),last=replay.sample(end);
      assert.equal(last.completed,run.summary.completed);
      assert.equal(last.onTime,run.summary.onTime);
      assert.equal(last.open,1);
      assert.equal(last.stations[0].refs[0],'Last');
    }
  }
});

test('Closing instant includes exact deadline completion, waiting and held work, and arrivals outside intake',()=>{
  const closing=S.run(manual,[row('Exact',end-3000),row('Late',end-3000,{due:end-1}),row('New',end)]);
  const clock=boundaries(closing);
  assert.equal(clock.sample(end-1).completed,0);
  assert.deepEqual(clock.totals(end),{arrived:3,completed:1,onTime:1,open:2,outside:0});
  const blocked=S.run({...manual,buffers:[0,1,0,0],seconds:[1,3600,1,1]},
    [row('Working'),row('Waiting'),row('Held'),row('Outside',end)]);
  const pose=boundaries(blocked).sample(end);
  assert.equal(pose.stations[0].held,1);
  assert.equal(pose.stations[1].waiting,1);
  assert.equal(pose.outside,1);
  assert.equal(pose.open,4);
  const fullStop=S.run({...manual,outage:stop('intake',0,30)},[row('First'),row('Second')]);
  const replay=boundaries(fullStop);
  assert.equal(replay.sample(end-1).outside,2);
  assert.deepEqual(replay.sample(end).stations[0].progress,[0]);
  assert.equal(replay.sample(end).outside,1);
});

test('Powered replay splits handling in whole milliseconds and freezes the exact line frame across a stop',()=>{
  // 2.002 * 500 is just below 1001 in binary. Loading must still take
  // 1001 ms, followed by motion and 1001 ms of unloading.
  const p={...powered,seconds:[1,2.002,1,1],outage:stop('transfer')};
  const run=S.run(p,[row('A',56000)]),replay=boundaries(run);
  const v=run.items[0].visits[1],clip=M.simulateOne({mass:8}),cycle=clip.summary.duration;
  assert.equal(v.start,57000);
  assert.equal(v.work,cycle+2002);
  assert.equal(v.finish,57000+v.work+60000);
  assert.equal(replay.focus,replay.midpoint(v));
  assert.equal(replay.focus,57000+Math.floor(v.work / 2)+60000);
  const unload=58001+cycle+60000;
  for(const [t,ms] of [[57000,0],[58000,0],[58001,0],[58008,7],[58009,8],[59000,999],
    [59999,1998],[60000,1999],[90000,1999],[119999,1999],[120000,1999],[120001,2000],
    [replay.focus,Math.floor(cycle/2)],[unload-1,cycle-1],[unload,cycle],[v.finish-1,cycle]]){
    const f=replay.sample(t);
    assert.deepEqual(f.machine,clip.sample(ms),'line frame at '+t+' ms');
    assert.equal(f.stations[1].down,t>=60000&&t<120000);
  }
  assert.equal(replay.sample(v.finish).machine,null);
  assert.equal(replay.sample(v.finish).stations[3].refs[0],'A');
});

test('A new carton replaces its predecessor at handoff and stays parked under dispatch backpressure',()=>{
  const run=S.run(powered,[row('A'),row('B',0,{mass:45,length:.72,width:.54,height:.42}),row('C',0,{review:true})]);
  const replay=boundaries(run),first=run.items[0].visits[1],second=run.items[1].visits[1];
  assert.equal(first.left,second.start);
  assert.ok(second.left>second.finish);
  assert.equal(replay.sample(second.start-1).machine.boxes[0].mass,8);
  const clip=M.simulateOne({mass:45,length:.72,width:.54,height:.42});
  for(const t of [second.start,second.start+1000,second.finish,second.left-1]){
    const f=replay.sample(t);
    assert.equal(f.stations[1].refs[0],'B');
    assert.equal(f.stations[1].held,Number(t>=second.finish));
    assert.deepEqual(f.machine,clip.sample(Math.min(t-second.start,clip.summary.duration)));
  }
  assert.equal(replay.sample(second.left).machine,null);
  assert.equal(replay.sample(second.left).stations[3].refs[0],'B');
  assert.equal(replay.sample(run.items[2].visits[1].start).stations[2].refs[0],'C');
});

test('Grouped motion uses the representative profile while the station retains original measurements',()=>{
  const rows=Array.from({length:13},(_,i)=>row('G'+i,0,{mass:i+1,length:.66,width:.33,height:.28}));
  const run=S.run(powered,rows),replay=R.create(run);
  assert.equal(run.grouped,true);
  const t=run.items[0].visits[1].start+1000,f=replay.sample(t);
  assert.deepEqual(f.stations[1].pieces[0],rows[0]);
  assert.deepEqual(f.machine,M.simulateOne({mass:5}).sample(1000));
  const failed=S.run({...powered,mu:.01},[row('Stalled')]);
  const exception=boundaries(failed).sample(1000);
  assert.equal(exception.machine,null);
  assert.deepEqual(exception.stations[2].refs,['Stalled']);
});

test('Random seeking is repeatable in browser and Node and sampling rejects invalid timestamps',()=>{
  const browser={};
  runInNewContext(readFileSync(require.resolve('../kit/shift-replay.js'),'utf8'),browser);
  const run=S.run(manual,[row('A'),row('B',1000)]),before=JSON.stringify(run);
  const node=R.create(run),web=browser.ShiftCellReplay.create(run);
  for(const t of [node.end,1000,0,node.focus,1999,2000,1000])
    assert.deepEqual(structuredClone(web.sample(t)),node.sample(t));
  assert.equal(JSON.stringify(run),before);
  for(const t of [-1,end+1,.5,NaN,Infinity,'0',null,undefined])assert.throws(()=>node.sample(t),RangeError);
});
