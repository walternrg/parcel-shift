'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../kit/fulfillment.js');
const D=require('../kit/dispatch.js');
const R=require('../kit/rescue.js');
const S=require('../kit/receipt-study.js');

test('one receipt change is checked on 30 different paired shifts with explicit harm counts',()=>{
  const r=S.demo();
  assert.deepEqual([r.id,r.sku,r.previous,r.at],['O085','S05',2880000,2160000]);
  assert.deepEqual(r.before,{packed:7919,onTime:5220,stranded:209});
  assert.deepEqual(r.after,{packed:8034,onTime:5622,stranded:8});
  assert.deepEqual([r.orders,r.gained,r.lost,r.worse],[8100,411,9,1]);
  assert.equal(r.shifts.length,30);
  assert.equal(r.shifts.filter(s=>s.lost>0).length,5);
  assert.deepEqual(r.shifts[1].lostIds,['O120','O126','O266']);
  for(const s of r.shifts){
    assert.equal(s.gained,s.gainedIds.length);
    assert.equal(s.lost,s.lostIds.length);
    assert.equal(s.gained-s.lost,s.after.onTime-s.before.onTime);
    assert.equal(new Set([...s.gainedIds,...s.lostIds]).size,s.gained+s.lost);
  }
  const text=S.csv(r);
  assert.equal(text.trim().split('\n').length,31);
  assert(!text.includes('O120'));
  assert(text.trim().split('\n').every(row=>row.split(',').length===12));
});

test('the independent rescue and dispatch engines reproduce the locked plan on a smaller wave',()=>{
  const training=F.demo(1702),p=F.demo(1704);
  p.orders=p.orders.slice(0,120);
  p.bins[4].stock=35;
  const copy=structuredClone(p),plan={depart:55,cutoff:9,promiseMinutes:74};
  const target=R.run(training,'O085',15);
  const r=S.run(training,[p],{id:'O085',minutes:15,plan});
  assert.equal(r.at,target.best.at);
  assert.equal(r.plan.capacity,135);
  assert.equal(r.plan.depart,55);
  assert.equal(r.plan.promiseMinutes,74);
  assert.deepEqual(p,copy);
  for(const [project,counts] of [[p,r.before],[R.move(p,target.index,target.best.at),r.after]]){
    const floor=F.run(project),d=D.run(floor,r.plan);
    assert.deepEqual(counts,{packed:floor.summary.onTime,onTime:d.totals.onTime,stranded:d.totals.stranded});
  }
});

test('a reused order stream, changed schedule and invalid options cannot enter evaluation',()=>{
  const train=F.demo(),p=F.demo(1703),clone=structuredClone(p);
  clone.orders[0].id='Renamed';
  assert.throws(()=>S.run(train,[p,clone]),/distinct/);
  assert.throws(()=>S.run(train,[train]),/distinct/);
  assert.throws(()=>S.run(train,[]),/1–32/);
  assert.throws(()=>S.run(train,Array(33).fill(p)),/1–32/);
  for(const change of [{receipts:[]},{packCapacity:1},{pickers:4},{breaks:[]},{batch:4}])
    assert.throws(()=>S.run(train,[{...p,...change}]),/same floor/);
  for(const opts of [{minutes:0},{id:'missing'},{plan:{capacity:0}},{extra:1},null])
    assert.throws(()=>S.run(train,[p],opts));
});

test('progress snapshots inputs before the first yield and supports cancellation',()=>{
  const p=F.demo(1703),job=S.steps(F.demo(),[p],{minutes:1});
  const events=[job.next().value];
  p.orders.pop();
  let next;
  while(!(next=job.next()).done)events.push(next.value);
  assert.equal(next.value.orders,270);
  assert.equal(events.length,5);
  assert(events.every((e,i)=>e.done===i+1&&e.total===events.length&&e.label));
  const cancel=S.demoSteps();
  assert.equal(cancel.next().value.total,92);
  assert.equal(cancel.return().done,true);
  assert.equal(cancel.next().done,true);
});

test('browser receives the same study as CommonJS',()=>{
  const ctx=vm.createContext({});
  for(const name of ['fulfillment','rescue','dispatch','receipt-study']){
    vm.runInContext(fs.readFileSync(require.resolve('../kit/'+name+'.js'),'utf8'),ctx);
  }
  const input=[F.demo(),[F.demo(1703)],{minutes:2}];
  assert.equal(JSON.stringify(ctx.ShiftReceiptStudy.run(...input)),JSON.stringify(S.run(...input)));
});
