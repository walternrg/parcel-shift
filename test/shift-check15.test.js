'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const S=require('../kit/shift.js');
const {check}=require('../kit/shift-check.js');

const end=1800000;
const row=(ref,at=0,due=end)=>({ref,at,due,mass:8,length:.6,width:.38,height:.32,review:false});
const settings={minutes:30,automated:false,staff:[1,1,1,1],seconds:[1,1,1,1],buffers:[0,1,0,0],
  outage:{station:'transfer',start:0,duration:1}};
const accept=x=>assert.deepEqual(check(x),{ok:true,errors:[]});
function reject(x,edit,pattern){
  const copy=structuredClone(x);
  edit(copy);
  const {ok,errors}=check(copy);
  assert.equal(ok,false);
  assert.match(errors[0],pattern);
}

// Hand-calculated ledger independent of the generator and simulator. A waits
// for transfer to restart. B occupies the intake seat for another 58 seconds.
// At cutoff C enters service and D is still outside the zero-buffer intake.
function ledger(){
  const visit=(station,entered,start,finish,left=finish)=>({station,entered,start,finish,left,slot:0,work:1000});
  const stats=(id,n,extra={})=>({id,servers:1,entered:n,started:n,finished:n,released:n,
    peakWaiting:0,waiting:0,working:0,blocked:0,busyMs:n*1000,blockedMs:0,waitMs:0,downMs:0,...extra});
  const item=(ref,end,visits)=>({ref,route:'transfer',reason:'',end,visits});
  return {
    plan:structuredClone(settings),grouped:false,profiles:[],
    rows:[row('A',0,62000),row('B',1000,62999),row('C',end),row('D',end)],
    items:[
      item('A',62000,[visit('intake',0,0,1000),visit('transfer',1000,60000,61000),visit('dispatch',61000,61000,62000)]),
      item('B',63000,[visit('intake',1000,1000,2000,60000),visit('transfer',60000,61000,62000),visit('dispatch',62000,62000,63000)]),
      item('C',null,[visit('intake',end,end,null)]),item('D',null,[])
    ],
    stations:[stats('intake',2,{entered:3,started:3,working:1,blockedMs:58000}),
      stats('transfer',2,{peakWaiting:1,waitMs:60000,downMs:60000}),stats('exceptions',0),stats('dispatch',2)],
    summary:{offered:4,completed:2,onTime:1,late:1,unfinished:2,outside:1,peakOutside:1,peakAt:end,
      peakOpen:2,peakOpenAt:1000,exceptions:0,breakdown:{},p95:62000}
  };
}

test('A hand-computed ledger balances without scheduler state or any module dependencies',()=>{
  const x=ledger(),before=structuredClone(x);
  accept(x);
  assert.deepEqual(x,before);
  const browser={ShiftCheck:'existing network checker'};
  runInNewContext(readFileSync(require.resolve('../kit/shift-check.js'),'utf8'),browser);
  assert.equal(browser.ShiftCheck,'existing network checker');
  assert.deepEqual(structuredClone(browser.ShiftCellCheck.check(x)),check(x));
});

test('Every reference, handoff, seat and outcome is accounted for',()=>{
  const x=ledger();
  reject(x,y=>y.items.pop(),/one result/);
  reject(x,y=>y.items.reverse(),/reference/);
  reject(x,y=>{y.rows[1].ref=y.items[1].ref='A';},/duplicate/);
  reject(x,y=>y.items[0].visits[1].entered++,/custody/);
  reject(x,y=>y.items[0].visits[0].slot++,/service position/);
  reject(x,y=>y.items[1].visits.pop(),/unaccounted/);
  reject(x,y=>y.items[0].visits[2].left++,/dispatch/);
  reject(x,y=>y.items[1].end--,/outcome/);
  reject(x,y=>y.items[2].visits[0].entered++,/path/);
  reject(x,y=>y.items[0].visits[1].work--,/budget/);
  reject(x,y=>y.rows[0].review=true,/route/);
  reject(x,y=>y.rows[0].due--,/onTime/);
});

test('Station and shift totals are recomputed including first peak times and open inventory',()=>{
  const x=ledger();
  for(const key of Object.keys(x.summary)){
    if(key==='breakdown')continue;
    reject(x,y=>y.summary[key]++,/shift total/);
  }
  for(const key of Object.keys(x.stations[0])){
    reject(x,y=>y.stations[0][key]++,/intake total/);
  }
  reject(x,y=>y.summary.breakdown.review=1,/breakdown/);
});

test('A blocked seat stays occupied, and a downstream opening must allow a handoff',()=>{
  const x=ledger();
  reject(x,y=>y.plan.buffers[1]=0,/buffer exceeded/);
  reject(x,y=>y.plan.staff[1]=y.stations[1].servers=2,/idle/);
  reject(x,y=>{
    y.items[1].visits[0].left=y.items[1].visits[1].entered=60500;
    y.stations[0].blockedMs+=500;
    y.stations[1].waitMs-=500;
  },/delayed handoff/);
  const p={...S.defaults('orders'),...settings,staff:[2,1,1,1],buffers:[0,0,0,0]};
  const stopped=S.run(p,[row('A'),row('B',5000)]);
  accept(stopped);
  // The two work intervals do not overlap, but the first seat is blocked.
  reject(stopped,y=>y.items[1].visits[0].slot=0,/double-booked/);
});

test('Service pauses across a stop, may finish at its start, and may release during downtime',()=>{
  const p={...S.defaults('orders'),...settings,outage:{station:'intake',start:1,duration:1}};
  const x=S.run(p,[row('A',59000),row('B',60000)]);
  accept(x);
  assert.equal(x.items[0].visits[0].finish,60000);
  assert.equal(x.items[1].visits[0].start,120000);
  reject(x,y=>y.items[0].visits[0].finish=120000,/clock/);
  reject(x,y=>y.items[1].visits[0].entered=y.items[1].visits[0].start=60000,/during a stop/);
  const paused=S.run(p,[row('A',59500)]);
  accept(paused);
  assert.equal(paused.items[0].visits[0].finish,120500);
  reject(paused,y=>y.items[0].visits[0].finish=60500,/clock/);
  const held=S.run({...p,buffers:[0,0,0,0],seconds:[1,60,1,1]},[row('A'),row('B')]);
  accept(held);
  assert.equal(held.items[1].visits[0].left,61000);
});

test('Cutoff includes exact completions, new service, queues and unreleased work',()=>{
  const p={...S.defaults('orders'),...settings};
  const x=S.run(p,[row('A',end-3000),row('B',end-1000),row('C',end)]);
  accept(x);
  assert.equal(x.summary.onTime,1);
  assert.equal(x.items[1].visits[1].start,end);
  const stopped=S.run({...p,outage:{station:'transfer',start:0,duration:30}},[row('A'),row('B'),row('C')]);
  accept(stopped);
  assert.equal(stopped.summary.p95,null);
  assert.equal(stopped.items[0].visits[1].start,end);
  assert.equal(stopped.items[1].visits[1].start,null);
  reject(stopped,y=>y.items[1].visits[1].slot=0,/waiting/);
  reject(stopped,y=>y.items[0].visits[1].finish=end+1000,/clock/);
  const blocked=S.run({...p,seconds:[1,3600,1,1]},[row('A'),row('B'),row('C'),row('D')]);
  accept(blocked);
  assert.equal(blocked.stations[0].blocked,1);
  assert.equal(blocked.summary.outside,1);
  reject(blocked,y=>y.items[2].visits[0].finish=null,/should have completed/);
});

test('Powered cycles must match the saved drive, exact or grouped profile and exception screen',()=>{
  const p=S.defaults('parcel'),a=row('A'),b={...row('B'),height:.401};
  const x=S.run(p,[a,b]);
  accept(x);
  assert.equal(x.items[1].reason,'tall');
  reject(x,y=>y.rows[0].height=.401,/route/);
  reject(x,y=>y.items[1].reason='review',/reason/);
  reject(x,y=>y.profiles[0].summary.duration++,/budget/);
  reject(x,y=>y.profiles[0].config.delay++,/profile/);
  reject(x,y=>y.profiles[0].config.mass='8',/profile/);
  reject(x,y=>y.profiles.pop(),/profile/);
  const failed=S.run({...p,mu:.01},[a]);
  accept(failed);
  assert.equal(failed.items[0].reason,'line-stall');
  const blocked=S.run({...p,mu:.0601,resistance:.06},[a]);
  accept(blocked);
  assert.equal(blocked.items[0].reason,'line-blocked');
  const rows=Array.from({length:13},(_,i)=>({...row('C'+i),mass:i+1}));
  const grouped=S.run(p,[...rows,b]);
  accept(grouped);
  assert.equal(grouped.grouped,true);
  assert.equal(grouped.items.at(-1).reason,'tall');
  reject(grouped,y=>y.grouped=false,/profile/);
});

test('Failures identify a rule without revealing manifest data or runtime messages',()=>{
  for(const x of [null,{},[],{get plan(){throw Error('Private-cell');}},ledger()]){
    if(x?.rows)x.rows[0].ref='Private-cell';
    const {ok,errors}=check(x);
    assert.equal(ok,false);
    assert.equal(errors.length,1);
    assert.doesNotMatch(errors[0],/Private-cell/);
  }
});

test('All four example runs survive JSON export and an independent read',()=>{
  for(const id of ['parcel','orders','returns','wholesale']){
    const run=S.run(S.defaults(id));
    accept(JSON.parse(JSON.stringify(run)));
  }
});
