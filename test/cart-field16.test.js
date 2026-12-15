'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const F=require('../kit/cart-field.js'),M=require('../kit/cart-motion.js');
const header='distance_m,payload_kg,observed_s,split';
const example=readFileSync(join(__dirname,'../examples/cart-observations.csv'),'utf8');
const csv=(...rows)=>[header,...rows].join('\n')+'\n';
const timed=(speed,distance,payload,split,extra=0)=>
  [distance,payload,(M.run({speed,distance},payload).duration+extra)/1000,split].join(',');

test('The shipped example reproduces the timing comparison on separate trips',()=>{
  assert.equal(example,F.example());
  const data=Object.freeze({...M.defaults,distance:22,localNote:'PrivateRef'});
  const x=F.analyze(example,data);
  assert.equal(x.count,13);
  assert.deepEqual(x.entered.check,{n:5,maeMs:2714.8,biasMs:-2714.8,worstMs:5130,worstLine:13});
  assert.deepEqual(x.fitted.check,{n:5,maeMs:311.2,biasMs:-127.6,worstMs:579,worstLine:12});
  assert.equal(x.fitted.speed,1.05);
  assert.equal(x.fitted.fit.n,8);
  assert.equal(x.checkGainMs,2403.6);
  assert.equal(x.ties,1);
  assert.deepEqual(x,F.analyze(example));
  assert.doesNotMatch(JSON.stringify(x),/PrivateRef|payload|observed_s|distance_m/);
  const quoted='\ufeff'+example.trimEnd().split('\n').map(line=>line.split(',').map(v=>'"'+v+'"').join(',')).join('\r\n');
  assert.deepEqual(F.analyze(quoted),x);
});

test('Check timings never influence cap selection, even when the fitted model gets worse',()=>{
  const fit=[timed(.95,18,0,'fit'),timed(.95,12,28,'fit')];
  const a=F.analyze(csv(...fit,timed(.95,25,0,'check')));
  const b=F.analyze(csv(timed(1.35,32,7,'check'),...fit,timed(1.35,8,24,'check')));
  assert.equal(a.fitted.speed,.95);
  assert.equal(a.fitted.speed,b.fitted.speed);
  assert.equal(a.fitted.fit.maeMs,0);
  assert.equal(b.fitted.fit.maeMs,0);
  assert.equal(b.entered.check.maeMs,0);
  assert.ok(a.checkGainMs>0&&b.checkGainMs<0);
});

test('Repeated measurements keep full weight and signed bias differs from absolute error',()=>{
  const x=F.analyze(csv(timed(1.35,10,15,'fit'),
    timed(1.35,10,15,'check',-250),timed(1.35,10,15,'check',250),timed(1.35,10,15,'check',120)));
  assert.equal(x.fitted.speed,1.35);
  assert.deepEqual(x.fitted.check,{n:3,maeMs:620/3,biasMs:-40,worstMs:250,worstLine:3});
  assert.equal(x.checkGainMs,0);
});

test('Preserve the entered cap on ties and evaluate both endpoints of the speed grid',()=>{
  const t=M.run({distance:3,accel:.1,speed:2.123},0).duration/1000;
  const tied=F.analyze(csv('3,0,'+t+',fit','3,0,'+t+',check'),{accel:.1,speed:2.123});
  assert.ok(tied.ties>1);
  assert.equal(tied.fitted.speed,2.123);
  for(const v of [.1,2.5,1.137]){
    const file=csv(timed(v,40,0,'fit'),timed(v,3,0,'check'));
    assert.equal(F.analyze(file,{speed:1.137}).fitted.speed,v);
  }
});

test('All rows must be valid and physically runnable, with private fields omitted from errors',()=>{
  const fit='12,30,12,fit',check='8,0,8,check';
  for(const line of ['', 'PrivateRef','PrivateRef,0,10,fit','-1,0,0,fit','2.999,0,12,check',
    '40.001,1,12,fit','3,2000000.001,4,fit','3,-1,4,check','3,1,0,fit','3,1,86400.001,fit',
    '3,1,1.2222,fit','3,1,NaN,check','3,1,=PrivateRef,fit','3,0,1,PrivateRef','3,0,1,__proto__',
    '3,0,1,fit,PrivateRef','3,1,1,fit\t','é,1,1,check','3,1,1e3,check']){
    assert.throws(()=>F.analyze(csv(fit,line,check)),e=>!!e.message&&!e.message.includes('PrivateRef'));
  }
  assert.throws(()=>F.analyze(csv(fit,check).replace('split','PrivateRef')),e=>!e.message.includes('PrivateRef'));
  assert.throws(()=>F.analyze(csv(fit,fit)),/check/);
  assert.throws(()=>F.analyze(csv(check,check)),/fit/);
  assert.throws(()=>F.analyze(csv(fit,'8,400,10,check')),/line 3.*completed trip/);
  assert.throws(()=>F.analyze(csv(fit,check),{force:1}),/line 2.*completed trip/);
  assert.throws(()=>F.analyze(csv(fit,check),{speed:0}),/speed/);
  assert.throws(()=>F.analyze(null),/CSV/);
  assert.throws(()=>F.analyze('0'.repeat(32769)),/characters/);
});

test('The input cap rejects extra lines and the browser computes the same aggregate result',()=>{
  const lines=Array.from({length:256},(_,j)=>[3+j/10,j/10,15,j===255?'check':'fit'].join(','));
  const raw=csv(...lines);
  assert.equal(F.analyze(raw).count,256);
  assert.throws(()=>F.analyze(raw+lines[0]),/256/);
  const browser={};
  for(const mod of ['cart-motion','cart-field']){
    runInNewContext(readFileSync(join(__dirname,'../kit',mod+'.js'),'utf8'),browser);
  }
  assert.equal(browser.ShiftCartField.example(),example);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.ShiftCartField.analyze(example))),F.analyze(example));
});
