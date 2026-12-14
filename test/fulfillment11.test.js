'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../kit/fulfillment.js');
const order=(id,at=0,units=1,due=60000)=>({id,at,due,lines:[{sku:'A',units}]});
const basic=(overrides={})=>({
  name:'Short aisle',width:4,depth:4,minutes:1,pickers:1,packers:1,speed:1,
  pickSeconds:1,packSeconds:1,batch:1,cartUnits:4,packCapacity:2,
  depot:{x:0,y:1},bins:[{sku:'A',x:2,y:1,stock:10,capacity:10}],
  orders:[order('One',0,1,4000)],...overrides
});
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' differs from '+b);
function balance(snapshot){
  const s=snapshot.summary;
  assert.equal(s.orders,s.handed+s.unfinished);
  assert.equal(s.handed,s.onTime+s.late);
  assert.equal(s.unfinished,s.waiting+s.short+s.picking+s.packQueue+s.packing);
  assert(s.picking>=s.held);
  assert.equal(s.unitsShipped,snapshot.bins.reduce((v,b)=>v+b.shipped,0));
  for(const b of snapshot.bins){
    assert.equal(b.initial+b.received,b.shipped+b.inProcess+b.reserved+b.available);
    assert.equal(b.stock,b.available+b.reserved);
    assert(b.stock<=b.capacity&&b.available>=0&&b.reserved>=0&&b.inProcess>=0);
  }
}

test('workers walk to reachable adjacent cells, pick, return and hand off on the exact deadline',()=>{
  const r=F.run(basic());
  const o=r.orders[0];
  assert.deepEqual([o.pickStart,o.returnedAt,o.packReady,o.packStart,o.end,o.status],[0,3000,3000,3000,4000,'onTime']);
  assert.deepEqual(r.tasks.map(t=>[t.type,t.start,t.end]),[
    ['walk',0,1000],['pick',1000,2000],['walk',2000,3000],['pack',3000,4000]
  ]);
  const trace=F.trace(r,'One');
  assert.equal(trace.order.id,'One');
  assert.deepEqual(trace.events.map(e=>e.type),
    ['release','reserve','dispatch','walk','pick','walk','return','queue','pack','handoff']);
  assert.equal(F.snapshot(r,500).pickers[0].x,.5);
  assert.equal(F.snapshot(r,500).summary.metres,.5);
  for(const [at,stock,reserved,inProcess,shipped] of [
    [0,10,1,0,0],[1999,10,1,0,0],[2000,9,0,1,0],[3999,9,0,1,0],[4000,9,0,0,1]
  ]){
    const frame=F.snapshot(r,at),b=frame.bins[0];
    balance(frame);
    assert.deepEqual([b.stock,b.reserved,b.inProcess,b.shipped],[stock,reserved,inProcess,shipped]);
  }
  assert.equal(r.summary.p95Ms,4000);
  assert.equal(r.summary.meanFlowMs,4000);
  assert.equal(r.summary.metres,2);
  assert.equal(F.run(basic({orders:[order('Late',0,1,3999)]})).summary.late,1);
  assert.deepEqual(F.csv(r).trim().split('\n')[1].split(','),
    ['One','0','4000','1','onTime','1','1','0','0','3000','1','3000','4000']);
});

test('an aisle obstruction forces a measured detour and a sealed rack fails validation',()=>{
  const p=basic({obstacles:[{x:1,y:1}]});
  assert.deepEqual(F.distances(p),[{sku:'A',metres:3}]);
  const r=F.run(p);
  assert.equal(r.summary.metres,6);
  assert.equal(r.orders[0].end,8000);
  assert.equal(r.summary.late,1);
  for(const walk of r.tasks.filter(t=>t.type==='walk')){
    assert.equal(walk.path.length,4);
    for(const [i,cell] of walk.path.entries()){
      assert(cell.y!==1||(cell.x!==1&&cell.x!==2));
      if(i)assert.equal(Math.abs(cell.x-walk.path[i-1].x)+Math.abs(cell.y-walk.path[i-1].y),1);
    }
  }
  assert.throws(()=>F.normalize(basic({obstacles:[{x:1,y:0,h:4}]})),/reachable/);
  assert.throws(()=>F.normalize(basic({obstacles:[{x:2,y:1}]})),/overlap/);
  assert.throws(()=>F.normalize(basic({depot:{x:2,y:1}})),/depot/);
});

test('a short kit leaves all its stock available, rejects overflow and gets first claim on replenishment',()=>{
  const a=order('Kit');
  a.lines.push({sku:'B',units:1});
  const r=F.run(basic({
    bins:[{x:1,y:1,sku:'A',capacity:2,stock:1},{x:0,y:0,sku:'B',capacity:1,stock:0}],
    receipts:[{at:4000,sku:'B',units:1},{at:500,sku:'A',units:3}],
    orders:[a,order('Solo'),order('Later',4000)]
  }));
  assert.deepEqual(r.orders.map(o=>o.reservedAt),[4000,0,null]);
  assert.deepEqual(r.orders[0].shortages,[{sku:'B',missing:1}]);
  assert.deepEqual(r.receipts.map(t=>[t.at,t.accepted,t.rejected]),[[500,1,2],[4000,1,0]]);
  assert.equal(F.snapshot(r,0).bins[0].reserved,1);
  assert.equal(F.snapshot(r,3999).bins[0].available,1);
  assert.equal(F.snapshot(r,4000).bins[0].reserved,1);
  assert.equal(r.summary.shortAtRelease,2);
  assert.equal(r.summary.short,1);
  assert.equal(r.summary.unitsShipped,3);
  assert.equal(r.summary.overdue,1);
  assert.equal(r.summary.metres,0);
  assert.deepEqual(F.trace(r,'Later').events.map(x=>x.type),['release','short','cutoff']);
  balance(r);
});

test('a pick completed at a receipt timestamp frees physical space before the receipt arrives',()=>{
  const r=F.run(basic({receipts:[{at:2000,sku:'A',units:2}]}));
  assert.deepEqual([r.receipts[0].accepted,r.receipts[0].rejected],[1,1]);
  assert.equal(F.snapshot(r,2000).bins[0].stock,10);
  assert.equal(r.summary.unitsRejected,1);
  balance(r);
});

test('batches take a FIFO prefix that fits the unit ceiling and combine common SKU stops',()=>{
  const r=F.run(basic({
    batch:3,cartUnits:3,orders:[order('First',0,2),order('Second',0,2),order('Third'),order('Fourth')]
  }));
  assert.deepEqual(r.orders.map(o=>o.batch),[1,2,2,3]);
  assert.deepEqual(r.tasks.filter(t=>t.type==='pick').map(t=>t.units),[2,3,1]);
  const event=F.trace(r,'Third').events.find(e=>e.type==='pick');
  assert.deepEqual([event.batchUnits,event.orderUnits],[3,1]);
  assert.equal(r.summary.metres,6);
  balance(r);
});

test('packing capacity holds the remaining portion of a cart, including a blocked cart at cutoff',()=>{
  const r=F.run(basic({
    bins:[{sku:'A',x:1,y:1,stock:4}],orders:['A','B','C','D'].map(id=>order(id)),
    batch:3,cartUnits:3,packCapacity:1,packSeconds:30
  }));
  assert.deepEqual(r.orders.map(o=>o.packReady),[3000,33000,null,null]);
  assert.deepEqual(r.orders.map(o=>o.status),['onTime','packing','picking','waiting']);
  const holds=r.tasks.filter(t=>t.type==='hold');
  assert.deepEqual(holds.map(t=>[t.start,t.end,t.ids,t.units]),[[3000,33000,['B','C'],2],[33000,60000,['C'],1]]);
  assert.equal(holds[1].open,true);
  assert.equal(r.summary.pickerHoldMs,57000);
  assert.equal(r.summary.held,1);
  assert.equal(r.summary.packQueue,0);
  assert.equal(r.summary.peakPackQueue,0);
  assert.equal(F.snapshot(r,32999).summary.held,2);
  assert.equal(F.snapshot(r,33000).summary.held,1);
  assert.equal(F.snapshot(r).pickers[0].task.type,'hold');
  assert.equal(F.trace(r,'A').events.some(e=>e.type==='hold'),false);
  assert.equal(F.trace(r,'C').events.at(-2).complete,false);
  assert.equal(F.trace(r,'C').events.at(-1).type,'cutoff');
  assert.deepEqual(F.snapshot(r).bins,r.bins);
  balance(r);
});

test('simultaneous cart returns queue by worker and cannot jump another blocked return',()=>{
  const r=F.run(basic({orders:['1','2','3','4','5'].map(id=>order(id)),
    pickers:3,packCapacity:2,packSeconds:8}));
  assert.deepEqual(r.orders.map(o=>o.packReady),[3000,3000,11000,19000,27000]);
  assert.deepEqual(r.orders.map(o=>o.end),[11000,19000,27000,35000,43000]);
  assert.equal(r.summary.peakPackQueue,1);
  balance(r);
});

test('breaks wait for the active cart or pack job and take precedence at dispatch',()=>{
  const r=F.run(basic({
    orders:[order('First'),order('Second')],
    breaks:[{role:'picker',worker:1,at:500,duration:5000},{role:'packer',worker:1,at:3000,duration:1000},
      {role:'packer',worker:1,at:4500,duration:4000}]
  }));
  assert.deepEqual(r.tasks.filter(t=>t.type==='break').map(t=>[t.requestedAt,t.start,t.end]),
    [[500,3000,8000],[3000,3000,4000],[4500,5000,9000]]);
  assert.deepEqual(r.orders.map(o=>[o.pickStart,o.packStart,o.end]),[[0,4000,5000],[8000,11000,12000]]);
  assert.equal(r.summary.pickerBreakMs,5000);
  assert.equal(r.summary.packerBreakMs,5000);
  close(r.summary.pickerUtilization,.1);
  close(r.summary.packerUtilization,1/30);
});

test('cutoff clips walking, preserves mid-pick stock, accepts exact completions and starts no new task',()=>{
  for(const [at,status,metres,stock,x] of [
    [60000,'waiting',0,10,0],[59500,'picking',.5,10,.5],[59000,'picking',1,10,1],
    [58500,'picking',1,10,1],[58000,'picking',1,9,1],[57500,'picking',1.5,9,.5],
    [57000,'packQueue',2,9,0],[56500,'packing',2,9,0],[56000,'onTime',2,9,0]
  ]){
    const r=F.run(basic({orders:[order('Last',at)]})),snap=F.snapshot(r);
    assert.deepEqual([r.orders[0].status,r.summary.metres,r.bins[0].stock,snap.pickers[0].x],
      [status,metres,stock,x]);
    assert(r.tasks.every(t=>t.start<r.end&&t.end>t.start));
    assert.equal(F.statusAt(r.orders[0],at-1),'future');
    assert.equal(r.summary.p95Ms,status==='onTime'?4000:null);
    assert.deepEqual(snap.bins,r.bins);
    balance(r);
  }
});

test('validation rejects ambiguous units, unsupported fields, unsafe IDs and out-of-range timestamps',()=>{
  const invalid=[
    {batch:0},{batch:17},{pickers:33},{cartUnits:1,orders:[order('X',0,2)]},
    {speed:Infinity},{speed:0},{packCapacity:0},{width:65},{minutes:1.5},{peak:true},
    {orders:[order('=A1')]},{orders:[order('Q'),order('Q')]},{orders:[order('Q',1,1,0)]},
    {orders:[order('Q',60001)]},{orders:[order('Q',0,1.5)]},
    {orders:[{...order('Q'),lines:[{sku:'A',units:1},{sku:'A',units:2}]}]},
    {orders:Array(10001).fill(order('Q'))},
    {receipts:[{at:0,sku:'Missing',units:1}]},{receipts:[{at:0,sku:'A',units:-1}]},
    {bins:[{sku:'A',x:2,y:1},{sku:'A',x:3,y:1}]},{bins:[{sku:'A',x:2,y:1,capacity:2,stock:3}]},
    {breaks:[{role:'packer',worker:2,at:0,duration:2}]}
  ];
  for(const raw of invalid)assert.throws(()=>F.run(basic(raw)),RangeError);
  assert.throws(()=>F.snapshot(F.run(basic()),60001),RangeError);
  assert.throws(()=>F.trace(F.run(basic()),'Missing'),RangeError);
  assert.throws(()=>F.demo(-1),RangeError);
});

test('same-demand trials expose both walking gains and a slower tail when the pack queue grows',()=>{
  const p=F.demo();
  assert.deepEqual(p,require('../examples/fulfillment.json'));
  assert.deepEqual(p,F.normalize(p));
  assert.notDeepEqual(p.orders,F.demo(1703).orders);
  assert.deepEqual(p.bins,F.demo(1703).bins);
  const moved=F.demo();
  for(const [i,j] of [[4,5],[19,10]]){
    const a=moved.bins[i],b=moved.bins[j];
    [a.x,b.x]=[b.x,a.x];[a.y,b.y]=[b.y,a.y];
  }
  const designs=[p,{...p,batch:4},moved,{...moved,batch:4}];
  const scores=designs.map(plan=>{
    const r=F.run(plan),s=r.summary;
    assert.deepEqual(r.config.orders,p.orders);
    return [s.onTime,s.late,s.batches,s.metres,s.peakPackQueue,s.p95Ms];
  });
  assert.deepEqual(scores,[[257,13,270,7362,12,839965],[261,9,111,3626,14,846236],
    [261,9,270,4978,17,801336],[261,9,121,3078,17,837896]]);
  assert.deepEqual(p,F.demo());
});

test('seeded shifts reconcile at intermediate timestamps and expose no overlapping worker commitments',()=>{
  for(const seed of [0,1702,1703,4294967295]){
    const p={...F.demo(seed),batch:4,packCapacity:2,packers:1,packSeconds:45};
    const r=F.run(p),last=new Map();
    for(const t of r.tasks){
      const worker=t.role+t.worker;
      assert((last.get(worker)||0)<=t.start&&t.end>t.start);
      last.set(worker,t.end);
    }
    for(let elapsed=0;elapsed<=r.end;elapsed+=300000){
      const snap=F.snapshot(r,elapsed);
      balance(snap);
      const issued=r.orders.filter(o=>o.end!==null&&o.end<=elapsed).reduce((sum,o)=>sum+o.units,0);
      assert.equal(issued,snap.summary.unitsShipped);
    }
    assert.deepEqual(F.snapshot(r).bins,r.bins);
    assert.deepEqual(F.run(p).summary,r.summary);
    assert.equal(r.orders.length,270);
    assert.equal(F.csv(r).trim().split('\n').length,271);
  }
});

test('indexed retries agree with a full FIFO scan for simultaneous receipts, ties and multiple shortages',()=>{
  let state=73219;
  const random=n=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0;
    return Math.floor(n*state/4294967296);
  };
  for(let trial=0;trial<40;trial++){
    const bins=['A','B','C','D'].map((sku,x)=>({sku,x,y:2,capacity:1000,stock:random(4)}));
    const receipts=Array.from({length:50},()=>({
      sku:bins[random(4)].sku,at:1000*(random(10)+1),units:1+random(4)
    }));
    const orders=Array.from({length:80},(_,i)=>{
      const start=random(4);
      const lines=Array.from({length:1+random(3)},(_,j)=>({sku:bins[(start+j)%4].sku,units:1+random(4)}));
      return {id:'O'+i,at:1000*random(6),lines};
    }).sort((a,b)=>a.at-b.at);
    const r=F.run(basic({bins,orders,receipts,cartUnits:12,
      breaks:[{role:'picker',worker:1,at:0,duration:60000}]}));
    const free=new Map(bins.map(b=>[b.sku,b.stock])),reserved=new Map();
    for(let at=0;at<=10000;at+=1000){
      for(const q of receipts)if(q.at===at)free.set(q.sku,free.get(q.sku)+q.units);
      for(const o of orders){
        if(o.at>at||reserved.has(o.id)||o.lines.some(l=>l.units>free.get(l.sku)))continue;
        for(const l of o.lines)free.set(l.sku,free.get(l.sku)-l.units);
        reserved.set(o.id,at);
      }
    }
    assert.deepEqual(r.orders.map(o=>o.reservedAt),orders.map(o=>reserved.get(o.id)??null));
    assert.deepEqual(r.bins.map(b=>b.available),bins.map(b=>free.get(b.sku)));
    balance(r);
  }
});
