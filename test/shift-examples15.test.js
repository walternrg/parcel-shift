'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {presets,generate}=require('../kit/shift-examples.js');
const input=require('../kit/shift-input.js'),machine=require('../kit/machine.js');

const key=({mass,length,width,height})=>[mass,length,width,height].join('/');
const profiles=rows=>new Map(rows.map(r=>[key(r),r]));
const valid=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;

test('Four shift examples produce importable demand, multiple deadlines and an outage during a surge',()=>{
  assert.deepEqual(presets.map(p=>[p.id,p.automated]),[
    ['parcel',true],['orders',false],['returns',false],['wholesale',true]]);
  assert.equal(presets[0].volume,2000);
  assert.equal(presets[0].minutes,480);
  for(const p of presets){
    for(const list of [p.staff,p.seconds,p.buffers,p.labels])assert.equal(list.length,4);
    assert.ok(p.staff.every((n,i)=>i===1&&p.automated?n===0:valid(n,1,4)));
    assert.ok(p.seconds.every(n=>n>=3&&n<=180));
    assert.ok(p.buffers.every(n=>valid(n,0,200)));
    assert.ok(p.labels.every(s=>s.trim().length>0));
    const {station,start,duration}=p.outage;
    assert.ok(['intake','transfer','exceptions','dispatch'].includes(station));
    assert.ok(valid(start,0,p.minutes-1)&&valid(duration,1,p.minutes-start));
    const rows=generate(p.id);
    assert.equal(rows.length,p.volume);
    assert.deepEqual(input.parse(input.stringify(rows,p.minutes),p.minutes),rows);
    assert.ok(rows.every(r=>r.at<r.due));
    assert.ok(new Set(rows.map(r=>r.due)).size>=3);
    const peak=rows.filter(r=>r.at>=start*60000&&r.at<(start+duration)*60000);
    assert.ok(peak.length>p.volume*duration/p.minutes,p.name+' outage should catch above-average demand.');
    assert.ok(profiles(rows).size<=8);
  }
});

test('Powered cases finish the real transfer model or fail the exact preflight screen, without a duplicate review',()=>{
  for(const {id} of presets.filter(p=>p.automated)){
    const status=new Set();
    for(const [bulkyPct,reviewPct] of [[0,100],[100,0]]){
      const rows=generate(id,{volume:1000,bulkyPct,reviewPct});
      assert.ok(rows.every(r=>r.review===(reviewPct===100)));
      let heavy=false;
      for(const {mass,length,width,height} of profiles(rows).values()){
        const {end}=machine.simulateOne({mass,length,width,height}).summary;
        if(bulkyPct===0){
          assert.equal(end,'complete');
          if(mass>=30)heavy=true;
        }else status.add(end);
      }
      if(!bulkyPct)assert.ok(heavy);
    }
    assert.deepEqual([...status].sort(),['overload','support','width']);
  }
});

test('Demand mix changes retain each arrival and promise. Manual oversized work joins the review queue once',()=>{
  for(const {id,automated} of presets){
    const config={minutes:30,volume:1000,seed:1};
    const a=generate(id,{...config,reviewPct:0,bulkyPct:0});
    const b=generate(id,{...config,reviewPct:6.5,bulkyPct:12});
    const promise=({ref,at,due})=>[ref,at,due];
    assert.deepEqual(a.map(promise),b.map(promise));
    assert.ok(!a.some(r=>r.review));
    assert.equal(b.filter((r,i)=>key(r)!==key(a[i])).length,120);
    assert.equal(b.filter(r=>r.review).length,automated?65:185);
    assert.ok(generate(id,{...config,reviewPct:0,bulkyPct:100}).every(r=>r.review===!automated));
  }
});

test('Browser and Node produce identical seeded examples without shared mutable state',()=>{
  const sandbox={};
  vm.runInNewContext(readFileSync(require.resolve('../kit/shift-examples.js'),'utf8'),sandbox);
  const first=generate('orders',{volume:50,seed:71});
  const snap=JSON.stringify(first);
  first[0].mass=100;
  assert.equal(JSON.stringify(generate('orders',{volume:50,seed:71})),snap);
  assert.equal(JSON.stringify(sandbox.ShiftExamples.generate('orders',{volume:50,seed:71})),snap);
  assert.notEqual(JSON.stringify(generate('orders',{volume:50,seed:72})),snap);
});

test('One through 100,000 units fit the shift, and invalid demand settings fail before generation',()=>{
  const single=generate('returns',{volume:1,minutes:30,seed:1,reviewPct:0,bulkyPct:0});
  assert.equal(input.validate(single,30).length,1);
  const batch=generate('wholesale',{minutes:1440,volume:100000,seed:1e9,reviewPct:55,bulkyPct:45});
  assert.equal(batch.length,100000);
  assert.equal(new Set(batch.map(r=>r.ref)).size,100000);
  assert.ok(batch.every((r,i)=>r.at>=(batch[i-1]?.at??0)&&r.at<r.due&&r.due<=86400000));
  assert.equal(batch.filter(r=>r.review).length,55000);
  assert.ok(new Set(batch.map(key)).size<=8);
  for(const id of [undefined,'unknown','toString','__proto__'])assert.throws(()=>generate(id));
  for(const bad of [null,[],42,{seed:0},{seed:1e9+1},{seed:.5},{seed:'7'},{minutes:29},{minutes:1441},
    {minutes:30.1},{volume:0},{volume:1.2},{volume:100001},{reviewPct:-1},{bulkyPct:-.1},
    {reviewPct:'0'},{bulkyPct:null},{reviewPct:NaN},{bulkyPct:Infinity},{reviewPct:50.1,bulkyPct:50}])
    assert.throws(()=>generate('parcel',bad));
});
