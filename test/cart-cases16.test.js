'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../kit/cart.js');
const {check}=require('../kit/cart-check.js');

const distances=[12,5,4,3];
const timely=(r,j)=>r.items[j].end!==null&&r.items[j].end<=r.floor.rows[j].due;
function run(plan,rows,distance,pause=0){
  const result=C.run(plan,rows,{distance,...(pause?{pause,breakAt:240}:{})});
  assert.deepEqual(check(result),{ok:true,errors:[]});
  const {items,summary:s}=result;
  assert.equal(s.offered,2000);
  assert.equal(s.onTime,items.filter((_,j)=>timely(result,j)).length);
  assert.equal(s.onTime+s.late+s.unfinished,s.offered);
  if(pause){
    assert.ok(result.rest.start>=240*60000);
    assert.equal(result.rest.end-result.rest.start,30*60000);
  }else assert.equal(result.rest,null);
  return result;
}
function different(a,b){
  const gains=[],losses=[];
  a.items.forEach((x,j)=>{
    assert.equal(b.items[j].ref,x.ref);
    const before=timely(a,j),after=timely(b,j);
    if(before!==after)(after?gains:losses).push(x.ref);
  });
  return [gains,losses];
}

test('Dispatch can meet all 2,000 deadlines while three cart trips still miss five promises',()=>{
  const plan=C.example();
  assert.deepEqual(plan.staff,[1,0,1,2]);
  assert.equal(plan.benchHandling,true);
  const a=run(plan,undefined,12),b=run(plan,a.floor.rows,5);
  assert.deepEqual([a.summary.onTime,a.summary.late,a.summary.upstream,a.summary.staged],[1110,523,355,12]);
  assert.deepEqual([b.floor.summary.onTime,b.summary.onTime,b.summary.late,b.summary.unfinished],[2000,1995,5,0]);
  assert.deepEqual(different(a,b).map(x=>x.length),[885,0]);
  assert.deepEqual(b.items.flatMap((x,j)=>timely(b,j)?[]:[[x.ref,x.trip+1,x.end-b.floor.rows[j].due]]),[
    ['PK-001008',647,1677],['PK-000976',647,1677],['PK-001109',648,25461],
    ['PK-001073',651,96813],['PK-000969',651,96813]
  ]);
  assert.equal(b.trips[646].delivered,16993677);
  for(const j of b.trips[646].indices)assert.equal(b.floor.rows[j].due,16992000);
  const c=run(plan,a.floor.rows,4),d=run(plan,a.floor.rows,3);
  assert.deepEqual([a,b,c,d].map(r=>[r.floor.summary.peakOutside,r.summary.trips,r.summary.paired]),
    [[401,817,816],[76,1004,996],[69,1006,994],[69,1021,979]]);
  assert.equal(c.summary.onTime,2000);
  assert.deepEqual(different(c,d),[[],['PK-000990','PK-001060','PK-001154']]);
  assert.deepEqual(different(b,d).map(x=>x.length),[5,3]);
  const j=c.items.findIndex(x=>x.ref==='PK-001154');
  const witness=r=>{
    const v=r.floor.items[j].visits[1];
    assert.equal(v.station,'exceptions');
    return [v.entered,v.start-v.entered,r.items[j].end-r.floor.rows[j].due];
  };
  assert.deepEqual(witness(c),[15700196,498822,-140665]);
  assert.deepEqual(witness(d),[15560916,1010707,192334]);
  assert.deepEqual(distances.map(distance=>run(plan,a.floor.rows,distance,30).summary.onTime),[942,1868,1920,1941]);
});

test('Fixed lane comparisons on twelve fresh shifts reverse rank with a scheduled cart break',()=>{
  const totals=[[0,0,0,0],[0,0,0,0]],changes=[[0,0,0],[0,0,0]];
  for(let seed=825001;seed<=825012;seed++){
    const plan={...C.example(),seed};
    let rows;
    for(const k of [0,1]){
      let four;
      for(const [i,d] of distances.entries()){
        const result=run(plan,rows,d,k*30);
        rows??=result.floor.rows;
        totals[k][i]+=result.summary.onTime;
        if(d===4)four=result;
        if(d===3){
          const [gains,losses]=different(four,result);
          changes[k][0]+=gains.length;
          changes[k][1]+=losses.length;
          if(gains.length>losses.length)changes[k][2]++;
        }
      }
    }
  }
  assert.deepEqual(totals,[[13057,23928,23993,23981],[11161,22492,23108,23398]]);
  assert.deepEqual(changes,[[0,12,0],[322,32,12]]);
});
