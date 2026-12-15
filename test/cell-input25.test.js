'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const I=require('../kit/cell-input.js');
const header='day,pair,ready_s,due_front_s,due_rear_s,order';
const input=header+'\nS,P2,1.001,1.001,1.002,AB\nS,P1,1.001,86400,9,BA\nT,P2,0,0,0,BB\n';
const days=[
  {id:'S',pairs:[{id:'P2',at:1001,front:1001,rear:1002,order:'AB'},
    {id:'P1',at:1001,front:86400000,rear:9000,order:'BA'}]},
  {id:'T',pairs:[{id:'P2',at:0,front:0,rear:0,order:'BB'}]}
];
test('Pair CSV preserves simultaneous arrivals, position-specific promises and millisecond precision',()=>{
  assert.deepEqual(I.parse(input),days);
  assert.deepEqual(I.parse('\ufeff'+input.trimEnd().replaceAll('\n','\r\n').replaceAll('P2','"P2"')),days);
  assert.equal(I.csv(days),input);
  assert.deepEqual(I.parse(I.csv(days)),days);
  const copy=I.validate(days);
  copy[0].pairs[0].at=0;
  assert.equal(days[0].pairs[0].at,1001);
});

test('Pair CSV rejects reordered days, ambiguous units, invalid columns and unsafe or duplicate references',()=>{
  const bad=['',header+'\n',input+'\n',input.replace('rear','tail'),input+'S,P3,1,2,3,AA\n',
    input.replace('S,P1','S,P2'),input.replace('P1,1.001','P1,1'),input.replace(',AB',',AB,'),
    input.replace(',AB',',aa'),input.replace(',AB',',AC'),input.replace(',AB',''),
    ...['@x','=1','-4','+8','<a>','A b','é','a'.repeat(41),'a\t','"z','A,b'].map(x=>input.replace('P1',x)),
    ...['','-1','1.0000','1e1',' 3','+0','86400.001','1.','NaN','1.000'].map(x=>input.replace('1.002',x))];
  for(const x of bad)assert.throws(()=>I.parse(x));
  assert.throws(()=>I.parse(input.replace('86400','0')),/line 3/);
  assert.throws(()=>I.parse(input.replace('S,P1','<PRIVATE>,P1')),e=>!e.message.includes('PRIVATE'));
});

test('Structured input rejects malformed data and enforces day and volume limits before export',()=>{
  const [day]=days,[p]=day.pairs;
  for(const bad of [null,[],[null],[day,day],[{...day,comment:'extra'}],[{...day,pairs:[]}],
    [{...day,pairs:new Array(5001)}],new Array(101)])assert.throws(()=>I.validate(bad));
  for(const edit of [{at:1.1},{at:-1},{front:1000},{rear:86400001},{front:NaN},{rear:'1002'},
    {order:['AA']},{id:'=1'},{id:42},{comment:'extra'}]){
    assert.throws(()=>I.csv([{...day,pairs:[{...p,...edit}]}]));
  }
  const pairs=Array.from({length:5000},(_,i)=>({...p,id:'P'+i}));
  const tooMany=Array.from({length:21},(_,i)=>({id:'D'+i,pairs}));
  assert.throws(()=>I.validate(tooMany),/100,000/);
  assert.throws(()=>I.parse(header+'\n'+'D,P,0,1,1,AA\n'.repeat(100001)),/100,000/);
});

test('Each synthetic day reproduces independently with two thousand cartons and all four orders',()=>{
  const batch=I.sample();
  assert.equal(batch.length,8);
  assert.equal(batch[0].id,'D001');
  assert.deepEqual(I.sample(7,2),batch.slice(-2));
  assert.notDeepEqual(batch[0].pairs,batch[1].pairs);
  assert.deepEqual(I.parse(I.csv(batch)),batch);
  for(const day of batch){
    assert.equal(day.pairs.length,1000);
    assert.deepEqual([...new Set(day.pairs.map(x=>x.order))].sort(),['AA','AB','BA','BB']);
    for(const {at,front,rear} of day.pairs){
      assert.ok(at<430*60000);
      for(const due of [front,rear])assert.ok(due>=at+35*60000&&due<=Math.min(at+65*60000,480*60000));
    }
  }
  for(const args of [[0,1],[1.1,1],[1,0],[1,101],[1e9,2]])assert.throws(()=>I.sample(...args));
});
