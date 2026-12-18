'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {aggregate,locked}=require('../tools/protect-stress.js');
const frozen={model:{status:'ready'},policy:{protectDeadlines:true},choice:{cost:11700}};
const phase={after:{failed:0},lost:0};
const study={...frozen,status:'passed',trainingDays:9,testDays:48,screen:phase,test:phase};

function fixture(){
  const before={runs:100,failed:7,failedDays:5,space:4,reserve:3,service:0,cutoff:0,
    break:0,promise:0,blockedMs:200,overMs:50,late:100,onTime:199900,unfinished:0,peak:100,worstBps:9900};
  const after={...before,failed:0,failedDays:0,space:0,reserve:0,blockedMs:20,overMs:0,
    late:20,onTime:199980,peak:86,worstBps:9950};
  return Array.from({length:30},(_,i)=>{
    const start=15225+i*100,worst={info:{id:'D'+start}};
    return {start,before:{...before,worst},after:{...after,worst},gained:80,lost:0,
      regressions:0,harmedCases:0,maxLost:0,
      control:{gained:90,lost:10,harmedCases:3,regressions:1,maxLost:6}};
  });
}

test('Extend only a frozen protected decision that cleared both earlier stages',()=>{
  assert.deepEqual(locked(study),frozen);
  for(const x of [{status:'rejected'},{choice:null},{policy:{}},{screen:{...phase,lost:1}},
      {test:{...phase,after:{failed:1}}},{testDays:47}])
    assert.throws(()=>locked({...study,...x}),/passing protected/);
});

test('Reconcile the same 30 blocks in any worker order and keep failures visible',()=>{
  const blocks=fixture();
  const target=blocks.at(-1);
  Object.assign(target.after,{failed:2,failedDays:2,promise:2,worstBps:9780,peak:144,late:24,onTime:199976});
  Object.assign(target,{lost:4,harmedCases:2,maxLost:3,regressions:1});
  const x=aggregate(frozen,blocks);
  assert.deepEqual(x,aggregate(frozen,blocks.reverse()));
  assert.equal(x.days,3000);assert.equal(x.start,15225);
  assert.equal(x.blocks.at(-1).start+99,18224);
  assert.equal(x.overview.after.failed,2);
  assert.equal(x.overview.after.witness.info.id,'D18125');
  assert.equal(x.overview.after.worstBps,9780);
  assert.equal(x.overview.before.onTime+x.overview.gained-x.overview.lost,x.overview.after.onTime);
  assert.equal(x.overview.harmedCases,2);assert.equal(x.overview.maxLost,3);
  assert.deepEqual(x.overview.control,{gained:2700,lost:300,regressions:30,harmedCases:90,maxLost:6,witness:null});
  for(const b of blocks)b.control=null;
  assert.equal(aggregate(frozen,blocks).overview.control,null);
});

test('Reject missing, duplicated, mismatched and unreconciled challenge blocks',()=>{
  assert.throws(()=>aggregate(frozen,fixture().slice(1)),/block/);
  for(const change of [x=>x.start+=100,x=>x.control=null,x=>x.after.runs++,
    x=>x.before.onTime--,x=>x.gained++,x=>x.harmedCases=2,x=>x.control.maxLost=0]){
    const rows=fixture();change(rows[0]);assert.throws(()=>aggregate(frozen,rows));
  }
});
