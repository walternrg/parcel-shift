'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const Q=require('../kit/quote-trials.js'),P=require('../kit/purchase.js'),C=require('../kit/cart.js'),
  K=require('../kit/cart-check.js'),I=require('../kit/shift-input.js'),E=require('../kit/shift-examples.js'),
  S=require('../kit/shift.js');
const item=(ref,due)=>({ref:'Private-'+ref,at:0,due,mass:1,length:.6,width:.38,height:.26,review:false});
const manual=()=>Q.normalize({
  purchase:{plan:{...S.defaults('orders'),minutes:60,staff:[1,1,1,1],seconds:[1,1,1,1],
    outage:{station:'intake',start:0,duration:0}},cart:{pause:0,distance:4,speed:1,accel:1,resistance:0,batch:1},
    offer:{kind:'handling',target:1.25,distance:3}},
  slower:2.25,stop:1
});
function finish(g){
  for(;;){const step=g.next();if(step.done)return step.value;}
}

test('An extra second at both ends of one transfer and a one-minute intake stop compound independently',()=>{
  // The item spends 3 s upstream and travels 3 m in 4 s, including
  // 1 s each accelerating and braking. At 1.25 s per end it reaches
  // the bay exactly at 9.5 s. The longer stop pushes this to 69.5 s.
  const days=[{rows:[item(1,9500)]},{rows:[item(1,69500)]}],r=Q.run(manual(),days);
  assert.deepEqual([r.source,r.seeds,r.checks,r.shifts,r.offered],['manifest',null,24,2,2]);
  assert.deepEqual(r.cases.map(c=>c.id),['quoted','slow','stop','joint']);
  assert.deepEqual(r.cases.map(c=>c.days.map(d=>d.metrics.both.onTime)),[[1,1],[0,1],[0,1],[0,0]]);
  for(const c of r.cases)for(const d of c.days){
    assert.deepEqual(Object.keys(d.metrics),P.ids);
    for(const m of Object.values(d.metrics))assert.equal(m.onTime+m.late,1);
  }
});

test('All eight plans agree with separate purchase runs on identical generated and imported arrivals',()=>{
  const settings=Q.example(),{purchase:p}=settings;
  assert.deepEqual([p.offer.kind,p.offer.target,p.cart.distance,p.offer.distance,p.cost.space,p.queue.extra,
    settings.slower,settings.stop],['handling',1.25,12,5,170,3,2.25,35]);
  p.plan={...S.defaults('orders'),minutes:60,volume:45,outage:{station:'transfer',start:18,duration:18}};
  p.cart.breakAt=30;p.cart.pause=5;
  const seeds=[7,1000000000],days=seeds.map(seed=>({seed}));
  const original=structuredClone(settings),r=Q.run(settings,days);
  assert.deepEqual(settings,original);
  assert.deepEqual([r.source,r.seeds,r.checks,r.shifts,r.offered],['synthetic',seeds,48,2,90]);
  const rows=seeds.map(seed=>E.generate('orders',{...p.plan,seed}));
  assert.notDeepEqual(rows[0],rows[1]);
  for(const [i,{days}] of r.cases.entries()){
    const options=structuredClone(p);
    if(i>=2)options.plan.outage.duration=35;
    if(i===1||i===3)options.offer.target=2.25;
    days.forEach((d,j)=>{
      const reference=P.run({...options,plan:{...options.plan,seed:seeds[j]}});
      assert.deepEqual(Object.keys(d.metrics),P.allIds);
      for(const key of P.allIds){
        const {offered,onTime,late,unfinished,peakOutside,special}=reference.metrics[key];
        assert.deepEqual(d.metrics[key],{offered,onTime,late,unfinished,peakOutside,special});
      }
    });
  }
  assert.deepEqual(Q.run(settings,rows.map(rows=>({rows}))).cases,r.cases);
});

test('Progress counts unique checked ledgers and identical physical options retain independent results',()=>{
  const config=manual();
  config.purchase.offer.distance=4;
  config.purchase.offer.target=config.slower=2.5;
  config.stop=0;
  const days=Array.from({length:24},(_,i)=>({rows:[item(i,9000)]}));
  const g=Q.study(config,days);
  for(let i=1;i<=24;i++)assert.deepEqual(g.next(),{done:false,value:{done:i,total:24}});
  const {value:r,done}=g.next();
  assert.ok(done);assert.equal(r.checks,24);
  assert.deepEqual(r.cases[0].days,r.cases[3].days);
  r.cases[0].days[0].metrics.keep.late=33;
  assert.equal(r.cases[0].days[0].metrics.both.late,1);
  assert.equal(r.cases[3].days[0].metrics.keep.late,1);
  assert.equal(g.next().done,true);
});

test('A paused study isolates its plans and unequal private manifests before the first progress update',()=>{
  const config=manual(),days=[{rows:[item(1,9500)]},{rows:[item(1,100000),{...item(2,100000),mass:100}]}];
  const expected=Q.run(config,days),g=Q.study(config,days);
  assert.deepEqual(g.next().value,{done:1,total:24});
  config.purchase.plan.seconds[0]=90;config.stop=0;
  days[0].rows[0].due=0;days[1].rows.pop();days.pop();
  const r=finish(g);
  assert.deepEqual(r,expected);
  assert.doesNotMatch(JSON.stringify(r),/Private-|"(ref|rows|trips|visits|items|mass|filename)"/);
  assert.equal(r.offered,3);
  for(const c of r.cases)for(const m of Object.values(c.days[1].metrics))
    assert.deepEqual([m.offered,m.unfinished,m.special],[2,1,1]);
});

test('Browser agrees with Node and rejects a corrupt ledger before yielding a count for it',()=>{
  const config=manual(),days=[{rows:[item(1,9500)]}];
  let calls=0;
  const browser={ShiftPurchase:P,ShiftCart:C,ShiftInput:I,ShiftExamples:E,
    ShiftCartCheck:{check:r=>{calls++;return K.check(r);}}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/quote-trials.js'),'utf8'),browser);
  assert.deepEqual(JSON.parse(JSON.stringify(browser.ShiftQuoteTrials.run(config,days))),Q.run(config,days));
  assert.equal(calls,12);
  browser.ShiftCartCheck.check=()=>({ok:false,errors:['Private-1']});
  assert.throws(()=>browser.ShiftQuoteTrials.study(config,days).next(),e=>/checks/.test(e.message)&&!/Private-/.test(e.message));
});

test('Reject mixed, oversized, incomplete or duplicate workloads before the first ledger',()=>{
  const config=manual(),local={rows:[item(1,1000)]},sample={seed:10};
  for(const input of [null,[],Array(25).fill(local),[{}],[null],new Array(1),[local,sample],[sample,local],
    [sample,sample],[{seed:0}],[{seed:2.5}],[{seed:1000000001}],[{...local,...sample}],[{...local,filename:'Private-day'}],
    [{rows:[]}],[{rows:null}],[local,{rows:[item(1,1),item(1,1)]}],[local,{rows:[item(1,3600001)]}]]){
    assert.throws(()=>Q.study(config,input).next(),e=>!e.message.includes('Private-'));
  }
  config.purchase.plan.volume=100000;
  assert.throws(()=>Q.study(config,[{seed:1},{seed:2},{seed:3}]).next(),/250,000/);
  assert.throws(()=>Q.study(config,Array(3).fill({rows:new Array(100000)})).next(),/250,000/);
});

test('Stress inputs obey the quote, the original outage and the total pickup allowance',()=>{
  const c=Q.example();
  for(const bad of [null,{}, {...c,extra:true},{...c,purchase:null},{...c,purchase:{...c.purchase,rows:[]}},
    ...[17,18.1,281,NaN,'20'].map(stop=>({...c,stop})),
    ...[1,2.5001,121,Infinity,'2.25'].map(slower=>({...c,slower}))])
    assert.throws(()=>Q.normalize(bad));
  assert.equal(Q.normalize({...c,stop:280}).stop,280);
  c.purchase.offer.kind='intake';
  assert.equal(Q.normalize({...c,slower:3597}).slower,3597);
  assert.throws(()=>Q.normalize({...c,slower:3597.001}),/pick time/);
});
