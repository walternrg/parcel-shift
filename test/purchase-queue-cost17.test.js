'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const P=require('../kit/purchase-cost.js');
const cost={price:1000,routeCost:500,perShift:20,lateCost:10,unfinishedCost:50,shifts:10,space:4};
const queue={extra:3.125,setup:100,perShift:10};
const plan=(late=0,unfinished=0,peakOutside=0)=>({onTime:100-late-unfinished,late,unfinished,peakOutside});
const current=()=>({keep:plan(20,10),route:plan(9,2),equipment:plan(15,3),both:plan(2,1)});
const sample=()=>({...current(),dueKeep:plan(10,1),dueRoute:plan(6),dueEquipment:plan(),dueBoth:plan()});
const ids=Object.keys(sample());

test('Each queue change pays once for setup and each shift for operation, on top of the selected physical changes',()=>{
  const metrics=sample(),d=P.evaluateQueue(metrics,cost,queue);
  assert.deepEqual(d,{
    plans:{
      ...P.evaluate(current(),cost).plans,
      dueKeep:{upfront:100,recurring:160,total:1700,savings:5300,fits:true},
      dueRoute:{upfront:600,recurring:70,total:1300,savings:5700,fits:true},
      dueEquipment:{upfront:1100,recurring:30,total:1400,savings:5600,fits:true},
      dueBoth:{upfront:1600,recurring:30,total:1900,savings:5100,fits:true}
    },
    best:'dueRoute',alternative:'dueRoute',purchase:'dueEquipment',maxPrice:900,advantage:-100,payback:13
  });
  assert.deepEqual(metrics,sample());
  for(const [price,best] of [[900,'dueRoute'],[899,'dueEquipment']]){
    const r=P.evaluateQueue(metrics,{...cost,price},queue);
    assert.deepEqual([r.best,r.advantage,r.maxPrice,r.payback],[best,900-price,900,10]);
  }
  // Extra retrieval time has already changed the simulated counts. It is not a wage charge.
  assert.deepEqual(P.evaluateQueue(metrics,cost,{...queue,extra:0}),d);
});

test('The cheapest policy may differ on each side, and a costly policy can lose on both sides',()=>{
  const m=sample();
  const r=P.evaluateQueue({...m,dueKeep:plan(30),dueRoute:plan(30)},cost,queue);
  assert.deepEqual([r.alternative,r.purchase,r.best,r.advantage,r.maxPrice,r.payback],
    ['route','dueEquipment','dueEquipment',1000,2000,4]);
  const {plans,...leaders}=P.evaluateQueue(m,cost,{...queue,setup:10000});
  assert.equal(plans.dueEquipment.savings,-4300);
  assert.deepEqual({...leaders,plans:P.evaluate(current(),cost).plans},P.evaluate(current(),cost));
});

test('Ties favor lower up-front cost, then unchanged policy, then unchanged route within each group',()=>{
  // Reverse the supplied order to ensure a settings file cannot change the tie break.
  const m=Object.fromEntries([...ids].reverse().map(k=>[k,plan()]));
  const c={...cost,price:0,routeCost:0,perShift:0};
  const choose=(m,c,q)=>{
    const d=P.evaluateQueue(m,c,q);
    return [d.alternative,d.purchase,d.best];
  };
  assert.deepEqual(choose(m,c,{extra:0}),['keep','equipment','keep']);
  m.keep=m.equipment=plan(2);
  assert.deepEqual(choose(m,c,{extra:0}),['route','both','route']);
  // A one-item reduction at ten cents for ten shifts exactly funds a 100-cent route.
  m.dueKeep=m.dueEquipment=plan(1);
  assert.deepEqual(choose(m,{...c,routeCost:100},{extra:0}),['dueKeep','dueEquipment','dueKeep']);
  m.route=m.both=plan(2);
  m.dueRoute=m.dueBoth=plan(1);
  assert.deepEqual(choose(m,c,{extra:0}),['dueKeep','dueEquipment','dueKeep']);
});

test('Only fitting plans compete, with no price verdict if either group has no viable option',()=>{
  const m=Object.fromEntries(ids.map(k=>[k,plan(0,0,5)]));
  for(const id of [null,...ids]){
    const metrics=id?{...m,[id]:plan(0,0,4)}:m;
    const d=P.evaluateQueue(metrics,cost,queue);
    const buy=['equipment','both','dueEquipment','dueBoth'].includes(id);
    assert.deepEqual([d.best,d.alternative,d.purchase],[id,buy?null:id,buy?id:null]);
    assert.deepEqual([d.advantage,d.maxPrice,d.payback],[null,null,null]);
  }
});

test('Validate counts across all eight plans, require explicit retrieval time and keep arithmetic within exact cents',()=>{
  const n=Number.MAX_SAFE_INTEGER;
  for(const extra of [0,1.001,3600])assert.deepEqual(P.normalizeQueue({extra}),{extra,setup:0,perShift:0});
  for(const q of [undefined,null,[],true,'',{},new Date(),{setup:3},{...queue,fee:0},
    {extra:'1'},{extra:null},{extra:NaN},{extra:Infinity},{extra:0.1234},{extra:-1},{extra:3600.001},
    {...queue,setup:undefined},{...queue,perShift:null},{...queue,setup:0.1},{...queue,perShift:-1},
    {...queue,perShift:n+1},{...queue,setup:'2'}])assert.throws(()=>P.evaluateQueue(sample(),cost,q));
  for(const bad of [null,{},current(),{...sample(),ninth:plan()},{...sample(),dueKeep:plan(1.5)},
    {...sample(),dueEquipment:plan(0,0,101)},{...sample(),dueBoth:{...plan(),onTime:99}},
    {...sample(),dueRoute:{...plan(1),onTime:n}}])assert.throws(()=>P.evaluateQueue(bad,cost,queue));
  assert.throws(()=>P.evaluate(sample(),cost));
  for(const q of [{extra:0,setup:n},{extra:0,perShift:n},{extra:0,perShift:Math.floor(n/10)}])
    assert.throws(()=>P.evaluateQueue(sample(),cost,q),/cent range/);
  const empty=Object.fromEntries(ids.map(k=>[k,plan()]));
  const r=P.evaluateQueue(empty,{...cost,shifts:1},{extra:0,setup:n-1520});
  assert.equal(r.plans.dueBoth.total,n);
});

test('Browser and Node return identical decisions for the queue comparison',()=>{
  const context={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/purchase-cost.js'),'utf8'),context);
  const browser=context.ShiftPurchaseCost.evaluateQueue(sample(),cost,queue);
  assert.deepEqual(JSON.parse(JSON.stringify(browser)),P.evaluateQueue(sample(),cost,queue));
});
