'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const S=require('../kit/shift.js');
const C=require('../kit/cart.js');
const F=require('../kit/shift-check.js');
const {check}=require('../kit/cart-check.js');
const end=1800000;
const floorPlan={...S.defaults('orders'),staff:[1,1,1,1],seconds:[1,1,1,1],minutes:30,
  outage:{station:'dispatch',start:0,duration:0},buffers:[8,2,2,2]};
const plan={distance:4,tare:35,speed:2,accel:1,force:400,power:1000,brake:400,resistance:0,
  capacity:50,spaces:2,batch:2,wait:1,turn:3,load:1,unload:1,breakAt:0,pause:0};
const row=(ref,at=0,due=end)=>({ref,at,due,mass:3,length:.6,width:.42,height:.34,review:false});
const accept=x=>assert.deepEqual(check(x),{ok:true,errors:[]});
const copy=x=>JSON.parse(JSON.stringify(x));
function reject(x,edit,pattern){
  const y=copy(x);edit(y);
  const {ok,errors}=check(y);
  assert.equal(ok,false);
  assert.equal(errors.length,1);
  assert.match(errors[0],pattern);
}

// A 4 m triangular speed profile reaches 2 m/s in 2 s, then brakes in
// another 2 s. A and B leave together exactly at the end of A's 1 s
// wait. C is too long. The final two arrivals straddle the cutoff.
function reference(){
  const rows=[row('A',0,10000),row('B',1000,9999),{...row('C',2000),length:1.561},
    row('D',end-3000),row('E',end)];
  const floor=S.run(floorPlan,rows);
  const items=rows.map(({ref},i)=>({ref,reason:i===2?'size':'',trip:i<2?0:null,end:i<2?10000:null}));
  const trip={indices:[0,1],mass:6,start:4000,depart:5000,arrive:9000,delivered:10000,
    back:13000,home:17000,ready:20000};
  const summary={offered:5,upstream:1,special:1,staged:1,riding:0,delivered:2,onTime:1,late:1,
    unfinished:3,trips:1,paired:1,peakStaged:1,peakAt:3000,reasons:{size:1}};
  return {plan,floor,items,trips:[trip],summary,rest:null};
}

test('Cart check accepts independently clocked transfers offline, including exact deadlines',()=>{
  const x=reference(),old=copy(x);
  accept(x);
  assert.deepEqual(copy(x),old);
  const browser={};
  for(const file of ['shift-check','cart-motion','cart-check'])
    runInNewContext(readFileSync(require.resolve('../kit/'+file+'.js'),'utf8'),browser);
  assert.deepEqual(copy(browser.ShiftCartCheck.check(old)),check(x));
});

test('Cart check detects one millisecond, gram, slot or count of tampering',()=>{
  const x=reference();
  for(const k of ['start','depart','arrive','delivered','back','home','ready'])
    reject(x,y=>y.trips[0][k]++,/clock|start/);
  for(const k of Object.keys(x.summary))
    if(k!=='reasons')reject(x,y=>y.summary[k]++,/total/);
  reject(x,y=>y.summary.reasons.size++,/diversion/);
  reject(x,y=>y.floor.rows[0].mass+=.001,/payload/);
  reject(x,y=>y.trips[0].mass+=.001,/payload/);
  reject(x,y=>y.trips[0].indices.reverse(),/order/);
  reject(x,y=>y.trips[0].indices[1]=0,/order/);
  reject(x,y=>y.trips[0].indices.pop(),/pairing/);
  reject(x,y=>{y.plan.spaces=3;y.trips.pop();},/Missing trip/);
  reject(x,y=>y.items[0].trip=null,/custody/);
  reject(x,y=>y.items[1].end--,/clock/);
  reject(x,y=>y.items[2].reason='',/misrouted/);
  reject(x,y=>y.items[3].trip=0,/trip/);
  reject(x,y=>y.items[4].trip=0,/trip/);
  reject(x,y=>y.floor.items[0].visits[2].start++,/Upstream/);
  reject(x,y=>y.plan.capacity=5,/pairing/);
  reject(x,y=>y.plan.batch=1,/batch/);
  reject(x,y=>y.plan.wait=.999,/start/);
  reject(x,y=>y.plan.speed=1,/clock/);
  reject(x,y=>y.plan.load=1.0001,/settings/);
  reject(x,y=>delete y.plan.force,/settings/);
  reject(x,y=>delete y.plan.pause,/settings/);
  reject(x,y=>y.plan.pause=31,/settings/);
  reject(x,y=>y.plan.breakAt=.5,/settings/);
  reject(x,y=>y.rest={start:0,end:0},/break/);
});

test('A dispatch hold must correspond to occupied staging, even if the floor balances',()=>{
  const x=reference();
  const out=x.floor.items[0];
  out.visits[2].left++;
  out.end++;
  x.floor.stations[3].blockedMs++;
  // Use the last isolated arrival instead to avoid overlapping dispatch work.
  const y=reference();
  const last=y.floor.items[3];
  last.visits[2].left=last.end=null;
  const s=y.floor.stations[3];
  s.released--;s.blocked++;
  y.floor.summary.completed--;y.floor.summary.onTime--;y.floor.summary.unfinished++;
  assert.equal(F.check(x.floor,true).ok,false);
  assert.equal(F.check(y.floor,true).ok,true);
  assert.match(check(y).errors[0],/hold/);
});

test('Cart failures never echo customer data or runtime exceptions',()=>{
  const x=reference();
  x.items[0].ref='PrivateCell';
  for(const input of [null,[],x,{get plan(){throw Error('PrivateCell');}}]){
    const result=check(input);
    assert.equal(result.ok,false);assert.doesNotMatch(result.errors[0],/PrivateCell/);
  }
});

test('A full stage blocks dispatch while incompatible loads can leave for separate handling',()=>{
  const rows=[row('A'),row('B'),row('C'),row('D'),{...row('E'),mass:50.001},
    {...row('F'),height:.801},row('G')];
  const run=p=>C.run(floorPlan,rows,{...plan,...p});
  const x=run({batch:1});
  accept(x);
  assert.deepEqual(x.summary.reasons,{weight:1,size:1});
  assert.equal(x.summary.peakStaged,2);
  assert.equal(x.summary.peakAt,5000);
  assert.equal(x.floor.items[3].visits[2].finish,6000);
  assert.equal(x.floor.items[3].end,19000);
  assert.equal(x.floor.items[4].end,20000);
  assert.equal(x.floor.items[6].end,35000);
  assert.equal(x.floor.stations[3].blockedMs,26000);
  assert.equal(F.check(x.floor).ok,false);
  reject(x,y=>y.plan.spaces=3,/hold/);
  const pair=run({});accept(pair);
  assert.deepEqual(pair.trips[0].indices,[0,1]);
  const weak=run({force:4,resistance:.01});accept(weak);
  assert.equal(weak.summary.paired,0);
  assert.equal(weak.summary.delivered,5);
  const stalled=run({force:1,resistance:.01});accept(stalled);
  assert.deepEqual(stalled.summary.reasons,{return:5,weight:1,size:1});
});

test('One millisecond at the bay decides the deadline and the final inventory',()=>{
  const run=at=>C.run(floorPlan,[row('A',at)],{...plan,batch:1});
  const done=run(end-9000),riding=run(end-8999),loading=run(end-3000);
  for(const x of [done,riding,loading])accept(copy(x));
  assert.equal(done.items[0].end,end);
  assert.equal(done.summary.onTime,1);
  assert.equal(riding.trips[0].delivered,end+1);
  assert.equal(riding.items[0].end,null);
  assert.equal(riding.summary.riding,1);
  assert.equal(loading.trips[0].start,end);
  assert.equal(loading.summary.riding,1);
  assert.equal(loading.summary.staged,0);
  assert.equal(loading.summary.peakStaged,0);
  reject(loading,y=>y.items[0].end=y.trips[0].delivered,/delivery/);
  reject(loading,y=>y.trips[0].ready++,/clock/);
});

test('Cart check agrees with both published distances and each synthetic operation',()=>{
  const {base,trial}=C.compare();
  accept(copy(base));accept(copy(trial));
  assert.deepEqual([base.summary.onTime,trial.summary.onTime],[1110,1995]);
  for(const id of ['returns','orders','wholesale'])accept(copy(C.run(S.defaults(id))));
});

test('A break covers its first instant and a waiting pair can form before it ends',()=>{
  const p={...plan,breakAt:1,pause:1,wait:0};
  const x=C.run(floorPlan,[row('A',57000),row('B',58000)],p);
  accept(x);
  assert.deepEqual(x.rest,{start:60000,end:120000});
  assert.equal(x.trips[0].start,120000);
  assert.deepEqual(x.trips[0].indices,[0,1]);
  reject(x,y=>y.rest.start++,/break/);
  reject(x,y=>y.plan.pause=2,/start/);
  const idle=C.run(floorPlan,[row('C',end)],p);
  accept(idle);assert.deepEqual(idle.rest,x.rest);
});

test('A trip in progress pushes the full break past the empty return and final turn',()=>{
  const p={...plan,breakAt:1,pause:1,wait:0};
  const x=C.run(floorPlan,[row('A',56000),row('B',57000),row('C',58000)],p);
  accept(x);
  assert.equal(x.trips[0].ready,75000);
  assert.deepEqual(x.rest,{start:75000,end:135000});
  assert.equal(x.trips[1].start,135000);
  assert.deepEqual(x.trips[1].indices,[1,2]);
  const last=C.run(floorPlan,[row('D',end-64000),row('E',end-63000)],{...p,breakAt:29});
  accept(last);
  assert.deepEqual(last.rest,{start:end-45000,end:end+15000});
  assert.equal(last.summary.staged,1);
  reject(last,y=>y.rest.end=end,/break/);
});
