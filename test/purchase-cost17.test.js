'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const P=require('../kit/purchase-cost.js');
const plan=(late=0,unfinished=0,peakOutside=0)=>({onTime:100-late-unfinished,late,unfinished,peakOutside});
const sample=()=>({keep:plan(20,10,1),route:plan(9,2,4),equipment:plan(15,3,3),both:plan(2,1,2)});
const cost={price:1000,routeCost:500,perShift:20,lateCost:10,unfinishedCost:50,shifts:10,space:4};

test('Purchase costs count missed groups separately, charge each investment once and compare to the cheaper existing setup',()=>{
  const metrics=sample(),r=P.evaluate(metrics,cost);
  assert.deepEqual(r,{
    plans:{
      keep:{upfront:0,recurring:700,total:7000,savings:0,fits:true},
      route:{upfront:500,recurring:190,total:2400,savings:4600,fits:true},
      equipment:{upfront:1000,recurring:320,total:4200,savings:2800,fits:true},
      both:{upfront:1500,recurring:90,total:2400,savings:4600,fits:true}
    },
    best:'route',alternative:'route',purchase:'both',maxPrice:1000,advantage:0,payback:10
  });
  assert.deepEqual(metrics,sample());
  for(const [price,best,advantage,payback] of [[999,'both',1,10],[1001,'route',-1,11],[0,'both',1000,0]]){
    const q=P.evaluate(metrics,{...cost,price});
    assert.deepEqual([q.best,q.advantage,q.maxPrice,q.payback],[best,advantage,1000,payback]);
  }
});

test('Purchase ranking excludes overflowing plans and leaves the comparison blank when one side cannot fit',()=>{
  const metrics=sample();
  const run=space=>P.evaluate(metrics,{...cost,space});
  const ample=run(3);
  assert.equal(ample.plans.route.fits,false);
  assert.deepEqual([ample.best,ample.alternative,ample.advantage,ample.payback],['both','keep',4600,3]);
  const check=(space,expected)=>{
    const r=run(space);
    assert.deepEqual([r.best,r.alternative,r.purchase],expected);
    assert.deepEqual([r.maxPrice,r.advantage,r.payback],[null,null,null]);
    assert.equal(r.plans.keep.total,7000);
  };
  check(1,['keep','keep',null]);
  check(0,[null,null,null]);
  metrics.equipment.peakOutside=1;
  check(0,[null,null,null]);
  metrics.keep.peakOutside=2;
  check(1,['equipment',null,'equipment']);
});

test('Tied cost totals prefer keeping equipment, then lower upfront cost, then the original route',()=>{
  const m={keep:plan(20),route:plan(),equipment:plan(10),both:plan()};
  const c={...cost,price:0,routeCost:100,perShift:0,lateCost:1};
  const r=P.evaluate(m,c);
  assert.deepEqual([r.best,r.purchase,r.payback,r.maxPrice],['route','equipment',null,0]);
  const q=P.evaluate(m,{...c,lateCost:0,routeCost:0});
  assert.deepEqual([q.best,q.alternative,q.purchase,q.payback,q.maxPrice],['keep','keep','equipment',0,0]);
  const lower=P.evaluate({...m,keep:plan(10)},c);
  assert.equal(lower.alternative,'keep');
});

test('A negative price ceiling signals an operating loss even at zero price',()=>{
  const m={keep:plan(),route:plan(),equipment:plan(),both:plan()};
  const r=P.evaluate(m,cost);
  assert.deepEqual([r.best,r.maxPrice,r.advantage,r.plans.equipment.savings,r.payback],['keep',-200,-1200,-1200,null]);
  const flat=P.evaluate(m,{...cost,perShift:0});
  assert.deepEqual([flat.maxPrice,flat.advantage,flat.payback],[0,-1000,null]);
  const cheap=P.evaluate({...m,keep:plan(80),route:plan(1),equipment:plan(1)},{
    ...cost,price:10,routeCost:50,perShift:0,shifts:1});
  assert.deepEqual([cheap.best,cheap.alternative,cheap.payback],['equipment','route',0]);
});

test('Purchase inputs reject malformed totals, unsafe arithmetic and fractions without rounding away a cent',()=>{
  const n=Number.MAX_SAFE_INTEGER;
  assert.deepEqual(P.normalize(),{price:2500000,routeCost:200000,perShift:1500,
    lateCost:200,unfinishedCost:500,shifts:250,space:150});
  const c=P.normalize({price:0});
  assert.deepEqual(c,{...P.defaults,price:0});
  for(const bad of [null,[],false,'',new Date(),{unexpected:1},{price:'2'},{price:null},
    {routeCost:-1},{perShift:NaN},{lateCost:1.1},{unfinishedCost:Infinity},{space:-1},
    {shifts:0},{shifts:undefined},{price:n+1}])assert.throws(()=>P.normalize(bad));
  for(const bad of [null,[],{},sample().keep,{...sample(),extra:plan()}])assert.throws(()=>P.evaluate(bad));
  for(const bad of [undefined,{},plan(1.5),plan(-1),plan(0,0,101),plan(0,0,-1),{...plan(),onTime:99},
    {...plan(),onTime:n+1},{...plan(1),onTime:n}])assert.throws(()=>P.evaluate({...sample(),keep:bad},cost));
  for(const key of ['price','routeCost','perShift','lateCost','unfinishedCost','shifts'])
    assert.throws(()=>P.evaluate(sample(),{...cost,[key]:n}),/cent range/);
  const edge=P.evaluate({keep:plan(3),route:plan(3),equipment:plan(),both:plan()},
    {...cost,price:n,routeCost:0,lateCost:1,perShift:0,shifts:1});
  assert.deepEqual([edge.maxPrice,edge.advantage,edge.payback],[3,3-n,3002399751580331]);
  assert.equal(edge.plans.both.total,n);
});

test('Purchase cost calculations in the browser and Node return the same JSON',()=>{
  const context={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/purchase-cost.js'),'utf8'),context);
  assert.deepEqual(JSON.parse(JSON.stringify(context.ShiftPurchaseCost.evaluate(sample()))),P.evaluate(sample()));
});
