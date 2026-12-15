'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {study,execute}=require('../tools/purchase-study.js');
const cli=require.resolve('../tools/purchase-study.js');

test('Two new demand patterns reverse one timing result without changing quotes or arrivals',()=>{
  for(const bad of [0,25,1.2,'2'])assert.throws(()=>study(bad));
  const {firstSeed,lastSeed,exampleSeed,scenarios}=study(2);
  assert.deepEqual([firstSeed,lastSeed,exampleSeed],[992001,992002,5721]);
  assert.deepEqual(scenarios.map(s=>[s.offer.kind,s.offer.target]),
    [['dispatch',10],['handling',1.25],['handling',1.5]]);
  for(const {example,holdout:h} of scenarios){
    assert.equal(example.checks,4);
    assert.deepEqual(example.cost,scenarios[0].example.cost);
    assert.equal(h.shifts,2);
    assert.deepEqual(h.plans.keep,scenarios[0].holdout.plans.keep);
    assert.deepEqual(h.plans.route,scenarios[0].holdout.plans.route);
    assert.equal(h.plans.route.onTime,3744);
    for(const r of Object.values(h.plans)){
      assert.equal(r.onTime+r.late+r.unfinished,4000);
      assert.equal(r.onTime,h.plans.keep.onTime+r.gained-r.lost);
    }
    assert.equal(h.plans.both.onTime,h.plans.route.onTime+h.purchase.gained-h.purchase.lost);
  }
  assert.deepEqual(scenarios.map(({holdout:h})=>[h.best.route,h.best.both,h.purchase.oppositeToExample]),
    [[2,0,0],[0,2,0],[1,1,1]]);
  assert.deepEqual(scenarios[2].holdout.purchase.advantage,{min:-25000,max:125000});
});

test('A private settings object runs once and emits only aggregate results',()=>{
  const settings={cart:{distance:11},offer:{kind:'handling',target:1.5},
    cost:{price:123456,shifts:10},rows:[
      {ref:'Private-A',at:0,due:300000,mass:12,length:.6,width:.38,height:.32,review:false},
      {ref:'Private-B',at:125,due:300000,mass:150,length:.7,width:.38,height:.32,review:true}
    ]};
  const r=spawnSync(process.execPath,[cli,'--input','-'],{encoding:'utf8',input:'\uFEFF'+JSON.stringify(settings)});
  assert.equal(r.status,0,r.stderr);
  assert.doesNotMatch(r.stdout,/Private-|"rows"|"ref"|"items"/);
  const x=JSON.parse(r.stdout);
  assert.equal(x.checks,4);
  assert.deepEqual([x.cart.distance,x.cart.pause,x.cost.price,x.cost.shifts],[11,30,123456,10]);
  assert.equal(x.offer.target,1.5);
  assert.equal(x.metrics.keep.offered,2);
  assert.equal(x.metrics.keep.unfinished,1);
  assert.equal(x.metrics.keep.special,1);
});

test('CLI errors do not expose private filenames, inputs or a partial report',()=>{
  assert.match(execute(['--help']),/--input/);
  for(const [args,input] of [[['--input','Private-missing.json'],''],[['--Private-unknown'],''],
    [['--input','-'],'{"Private-value":'],[['--input','-'],'{"rows":[{"ref":"Private-A"}]}'],
    [['--input','-'],'{"cost":{"price":0.5}}'],[['--input','-'],'[]']]){
    const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',input});
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.match(r.stderr,/No report produced/);
    assert.doesNotMatch(r.stderr,/Private-|\.js:\d+/);
  }
});
