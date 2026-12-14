'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const network=require('../kit/network.js');
const stress=require('../kit/stress.js');

function small(){
  const project={minutes:180,speed:1,stations:[
    {id:'entry',x:0,y:0,type:'source',routes:[{to:'out'}]},
    {id:'out',x:1,y:0,type:'sink'}
  ]};
  return {start:'2026-01-01T00:00:00Z',hubs:['A','B','C'].map(id=>({id,project})),
    services:[{id:'line',route:['A','B','C'],volume:1,due:60}],
    legs:[
      {id:'first',from:'A',to:'B',depart:5,minutes:5,capacity:1,delay:30},
      {id:'second',from:'B',to:'C',depart:20,cutoff:1,minutes:5,capacity:1}
    ]};
}

test('Atlantic study distinguishes the best worst-case count from preventing losses',()=>{
  const source=network.demo(),copy=structuredClone(source);
  const r=stress.run(source,'West','Early');
  assert.deepEqual(source,copy);
  assert.deepEqual(r.delays,[0,30,45,60,75,90,105]);
  assert.deepEqual(r.changes,[0,5,10,15,20,25,30,35,40,45]);
  assert.equal(r.offered,1900);
  assert.equal(r.baseline.worst,902);
  assert.deepEqual(r.best,{change:25,worst:1453,minNet:-209,totalOnTime:11095,gained:1075,lost:527});
  const safe=r.ranking.find(s=>s.change===15);
  assert.equal(safe.worst,1233);
  assert.equal(safe.gained,982);
  assert.equal(safe.lost,0);
  assert(r.rows.every((cell,i)=>cell===r.matrix[i][5]));
  for(const row of r.matrix){
    assert.equal(row.length,10);
    for(const c of row){
      assert.equal(c.net,c.gained-c.lost);
      assert.equal(c.onTime,row[0].onTime+c.net);
    }
  }
  const a=network.demo();a.legs[0].delay=60;
  const b=structuredClone(a);b.legs[2].depart+=25;
  const x=network.compare(a,b);
  assert.deepEqual(r.rows[3],{delay:60,change:25,onTime:x.proposal.totals.onTime,
    gained:x.gained,lost:x.lost,net:x.gained-x.lost});
  const lines=stress.csv(r).trim().split('\n');
  assert.equal(lines.length,71);
  assert.equal(lines.slice(1).filter(row=>row.endsWith(',1')).length,7);
  assert(lines.includes('West,Early,60,25,1900,1861,1652,0,209,-209,1'));
});

test('delay replaces the upstream delay and change moves the connecting cutoff',()=>{
  const a=small(),delays=[30,0];
  const r=stress.run(a,'first','second',delays);
  assert.deepEqual(delays,[30,0]);
  assert.deepEqual(r.delays,[0,30]);
  assert.equal(a.legs[0].delay,30);
  assert.equal(r.matrix[0][0].onTime,1);
  assert.equal(r.matrix[1][0].onTime,0);
  // The inbound lands at minute 40. A minute-40 departure closes at 39.
  // A minute-45 departure closes at 44 and gets there before the promise.
  assert.equal(r.matrix[1][4].onTime,0);
  assert.equal(r.matrix[1][5].onTime,1);
  assert.equal(r.best.change,25);
  assert.equal(r.best.worst,1);
  assert.equal(r.matrix[1][7].onTime,0);
  assert.equal(r.matrix[0][7].lost,1);
  assert.equal(stress.run(a,'first','second',[0,1]).best.change,0);
});

test('only active successive links of a common service are compatible',()=>{
  const source=small(),pairs=stress.pairs(source);
  assert.deepEqual(pairs,[{upstream:'first',connection:'second'}]);
  for(const [a,b] of [['first','first'],['second','first'],['first','x'],['x','second']])
    assert.throws(()=>stress.run(source,a,b),/successive/);
  for(const adjust of [
    n=>n.legs[0].cancelled=true,
    n=>n.legs[1].cancelled=true,
    n=>n.legs[1].depart=5,
    n=>n.legs[1].depart=43196,
    n=>n.services=[{id:'one',route:['A','B'],volume:1,due:60},{id:'two',route:['B','C'],volume:1,due:60}]
  ]){
    const n=small();adjust(n);
    assert.deepEqual(stress.pairs(n),[]);
    assert.throws(()=>stress.run(n,'first','second'),/successive/);
  }
});

test('validate row and run budgets, including the last advertised minute',()=>{
  const a=small();
  for(const d of [null,[],[0],[0,0],[-1,0],[1.5,2],[0,'1'],[0,43201],[0,,1],Array.from({length:13},(_,i)=>i)])
    assert.throws(()=>stress.run(a,'first','second',d),/distinct/);
  const progress=Array.from(stress.steps(a,'first','second',Array.from({length:12},(_,i)=>i)));
  assert.equal(progress.length,120);
  assert(progress.every((x,i)=>x.total===120&&x.done===i+1&&x.delay===Math.floor(i/10)&&x.change===i%10*5));
  a.legs[1].depart=43195;
  const short=stress.run(a,'first','second',[0,43200]);
  assert.deepEqual(short.changes,[0,5]);
  assert.equal(short.matrix.length,2);
  assert.equal(short.best.change,0);
});

test('a yielded study snapshots its inputs and can be cancelled between network runs',()=>{
  const a=small(),d=[0,30],g=stress.steps(a,'first','second',d);
  assert.deepEqual(g.next().value,{done:1,total:20,delay:0,change:0});
  d[1]=10;a.legs[0].cancelled=true;
  let state;
  do{state=g.next();}while(!state.done);
  assert.deepEqual(state.value,stress.run(small(),'first','second',[0,30]));
  const aborted=stress.steps(small(),'first','second');
  assert(!aborted.next().done);
  assert(aborted.return().done);
  assert(aborted.next().done);
});
