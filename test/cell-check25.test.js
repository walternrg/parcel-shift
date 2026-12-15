'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {check}=require('../kit/cell-check.js');

const plan={cutoff:1000,load:10,unload:20,reset:10,breakMs:100,queueLimit:3,goal:95};
const times={AA:60,AB:70,BA:80,BB:90};
const pair=(id,order,at,front,rear)=>({id,order,at,front,rear});
const row=(id,start=null,motion=null,stationary=null,done=null,free=null)=>
  ({id,start,motion,stationary,done,free});
const day={id:'D1',pairs:[
  pair('a','AA',0,90,89),pair('b','AA',100,190,190),pair('c','AB',100,400,399),
  pair('d','BA',150,520,520),pair('e','BB',200,649,649),pair('f','AA',410,750,751),
  pair('g','AA',910,1000,1000),pair('h','AA',1000,1000,1000)
]};
// Hand-clocked. The stop begins at b's release. Three pairs are waiting
// at 200. At 410 a withdrawal and a new arrival leave two pairs waiting.
// Pressure exceeds three places from 150 through 530. The final reset
// extends past cutoff, but g's two parcels still meet their deadlines.
const run={rows:[
  row('a',0,10,70,90,100),row('b',100,110,170,190,200),
  row('c',300,310,380,400,410),row('d',410,420,500,520,530),
  row('e',530,540,630,650,660),row('f',660,670,730,750,760),
  row('g',910,920,980,1000,1010),row('h')
],summary:{pairs:8,onTime:10,late:4,unfinished:2,peak:6,overMs:380,busy:750,idle:150,down:100,pass:false}};
const ok=(...args)=>assert.deepEqual(check(...args),{ok:true,errors:[]});

test('Transfer check reconciles FIFO, tied arrivals and deadlines offline',()=>{
  const args=[day,plan,times,200,run],old=structuredClone(args);
  ok(...args);
  ok(day,{...plan,queueLimit:4},times,200,{...run,summary:{...run.summary,overMs:100}});
  assert.deepEqual(args,old);
  const browser={ShiftCellCheck:'preserved'};
  runInNewContext(readFileSync(require.resolve('../kit/cell-check.js'),'utf8'),browser);
  assert.equal(browser.ShiftCellCheck,'preserved');
  assert.equal(browser.ShiftTransferCheck.check(...args).ok,true);
});

test('Transfer check detects forged clocks, missing pairs, changed inputs and summaries',()=>{
  function reject(edit){
    const args=structuredClone([day,plan,times,200,run]);
    edit(args[4],args);
    assert.equal(check(...args).ok,false);
  }
  for(const k of ['start','motion','stationary','done','free']){
    reject(x=>x.rows[1][k]++);
    reject(x=>x.rows[7][k]=1000);
    reject(x=>delete x.rows[7][k]);
    reject(x=>x.rows[2][k]=String(x.rows[2][k]));
  }
  for(const k of Object.keys(run.summary))
    reject(x=>x.summary[k]=k==='pass'?true:x.summary[k]+1);
  reject(x=>x.rows.pop());
  reject(x=>x.rows.reverse());
  reject(x=>x.rows[2]=row('c'));
  reject(x=>x.rows[3]=row('d',411,421,501,521,531));
  reject((x,args)=>args[0].pairs[1].front--);
  reject((x,args)=>args[2].BA--);
  reject((x,args)=>args[3]--);
});

test('One millisecond beyond cutoff changes two timely discharges to unfinished',()=>{
  const d=structuredClone(day),x=structuredClone(run);
  d.pairs[6].at++;
  x.rows[6]=row('g',911,921,981,1001,1011);
  Object.assign(x.summary,{onTime:8,unfinished:4,busy:749,idle:151});
  ok(d,plan,times,200,x);
  x.summary.late+=2;
  x.summary.unfinished-=2;
  assert.equal(check(d,plan,times,200,x).ok,false);
});

test('Reset overlap defers a whole slot and exact goal and peak boundaries pass',()=>{
  const d={id:'D2',pairs:[pair('a','AA',0,288,289)]};
  const p={...plan,goal:50,queueLimit:2};
  const x={rows:[row('a',199,209,269,289,299)],
    summary:{pairs:1,onTime:1,late:1,unfinished:0,peak:2,overMs:0,busy:100,idle:800,down:100,pass:true}};
  ok(d,p,times,99,x);
  assert.equal(check(d,{...p,goal:51},times,99,x).ok,false);
  assert.equal(check(d,p,times,100,x).ok,false);
  x.rows[0]=row('a',0,10,70,90,100);
  Object.assign(x.summary,{peak:0,onTime:2,late:0});
  ok(d,p,times,100,x);
  Object.assign(x.summary,{down:0,idle:900});
  ok(d,{...p,breakMs:0},times,99,x);
});

test('Waiting through cutoff counts every tied arrival without charging extra time',()=>{
  const d={id:'D3',pairs:[pair('a','AA',850,1000,1000),pair('b','AA',1000,1000,1000)]};
  const x={rows:[row('a'),row('b')],
    summary:{pairs:2,onTime:0,late:0,unfinished:4,peak:4,overMs:0,busy:0,idle:900,down:100,pass:false}};
  ok(d,plan,times,900,x);
  x.summary.overMs=150;
  ok(d,{...plan,queueLimit:0},times,900,x);
});

test('Malformed transfer records fail closed without echoing input',()=>{
  for(const input of [null,[],{...run,rows:null},{...run,summary:null},
    {get rows(){throw Error('PrivatePair');}}]){
    const out=check(day,plan,times,200,input);
    assert.equal(out.ok,false);
    assert.doesNotMatch(out.errors[0],/PrivatePair/);
  }
});
