'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../kit/fulfillment.js');
const R=require('../kit/rescue.js');

const demand=(id,due,at=0,sku='A')=>({id,due,at,lines:[{sku,units:1}]});
// The picker stands beside the bin. A single pick takes 1 s and packing takes 1 s.
function tiny(){
  return {minutes:4,pickers:1,packers:1,speed:1,pickSeconds:1,packSeconds:1,
    bins:[{sku:'A',x:1,y:0,capacity:2,stock:0}],
    orders:[demand('T',32000)],receipts:[{at:90000,units:1,sku:'A'}]};
}

test('replenishment checks every earlier minute relative to the receipt and clamps once at opening',()=>{
  const base=tiny(),g=R.steps(base);
  for(let i=1;i<=3;i++)assert.deepEqual(g.next(),{done:false,value:{done:i,total:3,label:'A'}});
  const r=g.next().value;
  assert.deepEqual(r.trials.map(t=>[t.at,t.targetEnd,t.targetStatus]),
    [[90000,92000,'late'],[30000,32000,'onTime'],[0,2000,'onTime']]);
  assert.equal(r.best.at,30000); // Latest equal-quality solution, due time inclusive.
  assert.deepEqual(r.gained,['T']);
  assert.equal(r.worst,null);
  assert.deepEqual(r,R.run(base,'T',120));
  assert.deepEqual(base,tiny());
  base.orders[0].due--;
  assert.equal(R.run(base).best.at,0);
  assert.equal(R.run(base,'T',1).best.at,90000);
  const csv=R.csv(r).trimEnd().split('\n');
  assert.equal(csv.length,4);
  assert.deepEqual(csv.slice(1).map(x=>Number(x.split(',')[0])),[90000,30000,0]);
});

test('a net on-time gain cannot replace a previously on-time order with two wins',()=>{
  const c=tiny();c.packSeconds=10;
  c.bins.push({sku:'B',x:0,y:1,stock:1,capacity:2});
  c.orders=[demand('T',60000),demand('V',60000),demand('Safe',45000,31000,'B')];
  c.receipts[0].units=2;
  const r=R.run(c,'T',1);
  assert.deepEqual(r.trials.map(t=>[t.at,t.onTime,t.gained,t.lost]),[[90000,1,0,0],[30000,2,2,1]]);
  assert.equal(r.best.at,90000);
  assert.deepEqual(r.project,F.normalize(c));
  const safe=R.run(c,'T',2);
  assert.equal(safe.best.at,0);
  assert.deepEqual(safe.gained,['T','V']);
  assert.deepEqual(safe.lost,[]);
});

test('a timing that rejects physical inventory is ineligible even if all orders finish on time',()=>{
  const c=tiny();
  Object.assign(c.bins[0],{capacity:3,stock:1});
  c.orders=[demand('Early',24000,22000),demand('Target',29000,25000)];
  c.receipts[0].units=3;
  const r=R.run(c);
  assert.deepEqual(r.trials.map(t=>[t.at,t.onTime,t.unitsRejected]),[[90000,1,0],[30000,1,0],[0,2,1]]);
  assert.equal(r.best.at,90000);
});

test('receipt choice and comparison protect the original release stream',()=>{
  const c=tiny();
  c.orders.unshift(demand('Future',250000));
  c.receipts[0].at=240000;
  const scarce=R.run(c);
  assert.equal(scarce.best.at,180000);
  assert.deepEqual(scarce.gained,['Future']); // Overall wins need not include the selected order.
  assert.equal(scarce.best.targetEnd,null);
  c.receipts[0].units=2;
  const a=F.run(c);
  assert.equal(R.first(a).id,'T'); // at horizon, unfinished and due
  const r=R.run(c);
  assert.equal(r.trials[0].targetEnd,null);
  assert.equal(r.trials[0].overdue,1);
  assert.equal(r.best.at,0);
  assert.deepEqual(r.gained,['Future','T']);
  assert.equal(R.first(F.run(r.project)),null);
  for(const n of [0,-1,121,1.5])assert.throws(()=>R.run(c,'T',n),RangeError);
  for(const [index,at] of [[-1,0],[1,0],[0,-1],[0,240001],[0,0.5]])assert.throws(()=>R.move(a.config,index,at),RangeError);
  assert.throws(()=>R.run({...c,receipts:[]}),/receipt/);
  assert.throws(()=>R.run(c,'unknown'),/receipt/);
  assert.throws(()=>R.paired(a,F.run({...c,minutes:5})),/shift/);
  for(const field of ['id','at','due','lines']){
    const b=structuredClone(a);
    if(field==='lines')b.orders[0].lines[0].units++;
    else b.orders[0][field]+='1';
    assert.throws(()=>R.paired(a,b),/changed/);
  }
});

test('four aisles reproduce the 12-minute intervention and its downstream cost',()=>{
  const c=F.demo(),before=F.run(c),r=R.run(c),after=F.run(r.project);
  assert.equal(r.id,'O085');
  assert.deepEqual(r.receipt,{at:48*60000,sku:'S05',units:200});
  assert.equal(r.trials.length,31);
  assert.equal(r.best.at,36*60000);
  assert.equal(r.best.targetEnd,2226680);
  assert.deepEqual(r.project,F.normalize({...c,receipts:[{...c.receipts[0],at:36*60000},c.receipts[1]]}));
  assert.deepEqual(before.summary,r.reference);assert.deepEqual(after.summary,r.proposal);
  assert.deepEqual([r.reference,r.proposal].map(s=>[s.onTime,s.p95Ms,s.peakPackQueue,s.unitsShipped]),
    [[257,839965,12,763],[270,489093,14,763]]);
  assert.deepEqual(r.worst,{id:'O120',delayMs:242448});
  assert.deepEqual(r.gained,before.orders.filter(order=>order.status==='late').map(order=>order.id));
  assert.deepEqual(r.lost,[]);
  // Independently run the immediately later candidate by editing only one time.
  const later=structuredClone(c);later.receipts[0].at=37*60000;
  assert.equal(F.run(later).summary.onTime,268);
});
