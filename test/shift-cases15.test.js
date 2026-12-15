'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../kit/shift.js');
const {check}=require('../kit/shift-check.js');

const sum=a=>a.reduce((n,x)=>n+x,0);
const promised=r=>new Set(r.items.filter((item,i)=>item.end!==null&&item.end<=r.rows[i].due).map(item=>item.ref));
const difference=(a,b)=>[...a].filter(id=>!b.has(id));

// Derive the changes from individual dispatch times, independently of the
// comparison table. Every proposed move must conserve the entire headcount.
function verify(pair){
  const {base,trial,choice,options,gained,lost}=pair;
  for(const report of [base,trial]){
    const result=check(report);
    assert.equal(result.ok,true,result.errors.join(', '));
    const s=report.summary;
    assert.equal(s.onTime+s.late+s.unfinished,s.offered);
    assert.equal(s.unfinished,s.outside+sum(report.stations.map(x=>x.waiting+x.working+x.blocked)));
  }
  assert.deepEqual(trial.rows,base.rows);
  const a=promised(base),b=promised(trial);
  assert.deepEqual(gained,difference(b,a));
  assert.deepEqual(lost,difference(a,b));
  assert.equal(choice.gained,gained.length);
  assert.equal(choice.lost,lost.length);
  for(const row of options){
    assert.equal(sum(row.plan.staff),sum(base.plan.staff));
    assert.equal(row.summary.onTime,a.size+row.gained-row.lost);
    if(row.id==='uptime'){
      assert.equal(row.eligible,false);
      assert.equal(row.plan.outage.duration,0);
      continue;
    }
    assert.deepEqual(row.plan.outage,base.plan.outage);
    if(base.plan.protect&&row.lost)assert.equal(row.eligible,false);
    if(row.id.startsWith('move')){
      const delta=row.plan.staff.map((n,i)=>n-base.plan.staff[i]);
      assert.deepEqual(delta.slice().sort((x,y)=>x-y),[-1,0,0,1]);
      if(base.plan.automated)assert.equal(delta[1],0);
    }
  }
}

test('Four synthetic operations reproduce the published deadline, completion and staffing comparisons',()=>{
  for(const [id,selected,onTime,late,unfinished,gains] of [
    ['parcel','move03',1323,407,270,677],['orders','order',830,30,0,30],
    ['returns','base',439,54,17,0],['wholesale','order',1742,8,0,8]
  ]){
    const run=S.compare(S.defaults(id));
    verify(run);
    const s=run.base.summary;
    assert.deepEqual([s.onTime,s.late,s.unfinished],[onTime,late,unfinished]);
    assert.deepEqual([run.choice.id,run.choice.eligible,run.gained.length,run.lost.length],[selected,true,gains,0]);
    if(id!=='parcel')continue;
    assert.deepEqual(s.breakdown,{review:220,overweight:23,short:20,wide:17});
    assert.deepEqual(run.base.plan.staff,[2,0,1,1]);
    assert.deepEqual(run.trial.plan.staff,[1,0,1,2]);
    assert.equal(run.trial.stations[3].busyMs,2000*16000);
    assert.equal(run.trial.stations[1].finished,1720);
    assert.equal(run.trial.rows.filter(r=>r.at>=200*60000&&r.at<218*60000).length,264);
    for(const report of [run.base,run.trial]){
      const blocked=report.items.flatMap(item=>item.visits.filter(v=>
        v.finish!==null&&v.finish<218*60000&&v.left>=218*60000));
      assert.deepEqual(new Set(blocked.map(v=>v.station)),new Set(['intake','transfer','exceptions']));
    }
    assert.deepEqual([s.peakOutside,run.trial.summary.peakOutside],[332,59]);
    assert.deepEqual([s.peakOpen,run.trial.summary.peakOpen],[577,308]);
    assert.equal(run.options.find(c=>c.id==='uptime').summary.onTime,1473);
    const priority=run.options.find(c=>c.id==='order');
    assert.deepEqual([priority.gained,priority.lost,priority.eligible],[203,112,false]);
    // Even dispatch starting at t=0 cannot keep up with this workload.
    assert.ok(s.completed<=Math.floor((480-18)*60/16));
  }
});

test('Protecting a deadline checks the affected IDs even when priority increases the aggregate',()=>{
  const p=S.defaults('returns');
  const inspected=S.compare(p,undefined,'order');
  verify(inspected);
  assert.deepEqual([inspected.choice.eligible,inspected.gained.length,inspected.lost.length],[false,56,13]);
  const free=S.compare({...p,protect:false});
  verify(free);
  assert.equal(free.choice.id,'order');
  assert.deepEqual(free.lost,inspected.lost);
  assert.equal(free.trial.summary.onTime,482);
  // Removing the outage would recover more promises, but is outside the
  // staffing and priority decision even when protection is switched off.
  assert.equal(free.options.find(c=>c.id==='uptime').summary.onTime,483);
  assert.ok(!S.compare({...p,outage:{...p.outage,duration:0}}).options.some(c=>c.id==='uptime'));
});

test('Zero waiting places allow immediate handoff, hold completed work upstream and retain unslotted arrivals',()=>{
  const plan={...S.defaults('orders'),staff:[1,1,1,1],buffers:[0,0,0,0],
    seconds:[1,1,1,2],outage:{station:'dispatch',start:0,duration:1}};
  const rows=[62,64,66].map((due,i)=>({ref:'C'+i,at:0,due:1000*due,mass:6,length:.4,width:.3,height:.2,review:false}));
  const pair=S.compare(plan,rows);
  verify(pair);
  const {items,stations,summary}=pair.base;
  assert.ok(stations.every(s=>s.peakWaiting===0&&s.waitMs===0));
  assert.equal(summary.peakOutside,2);
  // The first transfer and second intake both finish at 2 seconds, then
  // both remain occupied until the exit reopens at exactly 60 seconds.
  for(const v of [items[0].visits[1],items[1].visits[0]])assert.deepEqual([v.finish,v.left],[2000,60000]);
  assert.equal(items[2].visits[0].entered,60000);
  assert.deepEqual(items.map(item=>item.end),[62000,64000,66000]);
  assert.equal(summary.onTime,3);
  assert.ok(!pair.options.some(c=>c.id.startsWith('move')));
});

test('The same reassignment misses deadlines under tighter storage or extra review demand',()=>{
  const p=S.defaults('parcel');
  for(const [patch,before,after,late,unfinished] of [
    [{buffers:[0,0,0,0]},1212,1932,68,0],[{reviewPct:20},1317,1712,161,127]
  ]){
    const run=S.compare({...p,...patch},undefined,'move03');
    verify(run);
    const s=run.trial.summary;
    assert.deepEqual([run.base.summary.onTime,s.onTime,s.late,s.unfinished],[before,after,late,unfinished]);
    if(patch.buffers)assert.equal(s.peakOutside,348);
  }
});

test('One fixed reallocation across 12 new paired parcel seeds recovers 8,416 promises with none newly missed',()=>{
  const gains=[],losses=[],before=[],after=[];
  for(let seed=825001;seed<=825012;seed++){
    const p={...S.defaults('parcel'),seed};
    const run=S.compare(p,undefined,'move03');
    verify(run);
    assert.equal(run.choice.id,'move03');
    assert.deepEqual(run.trial.plan.staff,[1,0,1,2]);
    before.push(run.base.summary.onTime);
    after.push(run.trial.summary.onTime);
    gains.push(run.gained.length);
    losses.push(run.lost.length);
  }
  assert.deepEqual([Math.min(...before),Math.max(...before),sum(before)],[1265,1319,15584]);
  assert.deepEqual([Math.min(...after),Math.max(...after),sum(after)],[2000,2000,24000]);
  assert.deepEqual([Math.min(...gains),Math.max(...gains),sum(gains),sum(losses)],[681,735,8416,0]);
});
