'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const C=require('../kit/cart.js'),R=require('../kit/cart-replay.js'),S=require('../kit/shift.js');
const floorReplay=require('../kit/shift-replay.js');
const end=30*60000;
const floor={...S.defaults('orders'),minutes:30,staff:[1,1,1,1],seconds:[1,1,1,1],
  buffers:[0,0,0,0],outage:{station:'dispatch',start:0,duration:0}};
const cart={distance:3,tare:20,speed:1,accel:1,force:200,power:400,brake:200,resistance:0,
  wait:1,load:1,unload:1,turn:2,spaces:2,batch:2,capacity:60};
const row=(ref,at=0,p={})=>({ref,at,due:end,mass:5,length:.6,width:.4,height:.3,review:false,...p});
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' should be '+y);

// Scan visits and trips separately, with no reliance on the replay index.
// The floor stops owning an item exactly when the gate accepts its release.
function inspect(report){
  const {floor,items,trips,plan,summary}=report;
  const r=R.create(report),f=floorReplay.create(floor);
  const marks=new Set([0,r.focus,end]);
  for(const {at,due} of floor.rows){marks.add(at);marks.add(due);}
  for(const item of floor.items)for(const v of item.visits)
    for(const name of ['entered','start','finish','left'])if(v[name]!==null)marks.add(v[name]);
  trips.forEach((trip,j)=>{
    marks.add(r.midpoint(j));
    for(const k of ['start','depart','arrive','delivered','back','home','ready'])marks.add(trip[k]);
    if(j)assert(trip.start>=trips[j-1].ready);
  });
  const times=new Set();
  for(const m of marks)for(const t of [m-1,m,m+1])if(t>=0&&t<=end)times.add(t);
  let peak=0,peakAt=0;
  for(const t of [...times].sort((x,y)=>y-x)){
    const a=r.sample(t),b=f.sample(t),riding=[];
    const want={arrived:0,upstream:0,special:0,waiting:0,riding:0,completed:0,onTime:0,held:0};
    const active=trips.findIndex(q=>q.start<=t&&t<q.ready);
    for(const [i,x] of items.entries()){
      const load=floor.rows[i],dispatch=floor.items[i].visits[2];
      if(load.at>t)continue;
      want.arrived++;
      if(!dispatch||dispatch.left===null||dispatch.left>t){
        want.upstream++;
        if(dispatch&&dispatch.finish!==null&&dispatch.finish<=t)want.held++;
      }else if(x.reason)want.special++;
      else if(x.trip===null||trips[x.trip].start>t)want.waiting++;
      else if(t<trips[x.trip].delivered){want.riding++;riding.push(load.ref);}
      else{
        assert.equal(x.end,trips[x.trip].delivered);want.completed++;
        if(x.end<=load.due)want.onTime++;
      }
    }
    assert.deepEqual(r.totals(t),want,'totals at '+t);
    for(const k of Object.keys(want))assert.equal(a[k],want[k],k+' at '+t);
    assert.equal(a.trip,active===-1?null:active);
    assert.equal(b.open,a.upstream);
    assert.equal(b.stations[3].held,a.held);
    assert.equal(a.completed+a.special+a.riding+a.waiting,b.completed);
    assert.deepEqual(a.pieces.map(p=>p.ref).sort(),riding.sort());
    close(a.payload,a.pieces.reduce((n,p)=>n+p.mass,0));
    assert(a.waiting>=0&&a.waiting<=plan.spaces);
    if(a.waiting>=peak){peak=a.waiting;peakAt=t;}
    assert(a.progress>=0&&a.progress<1);
    assert(a.x>=0&&a.x<=plan.distance);
    close(a.travel,a.emptyDistance+a.loadedDistance);
    const completed=trips.filter(q=>q.ready<=t).length;
    close(a.loadedDistance,plan.distance*completed+(active<0?0:t<trips[active].arrive?a.x:plan.distance));
    close(a.emptyDistance,plan.distance*completed+(active<0||t<trips[active].back?0:plan.distance-a.x));
  }
  assert.deepEqual([peak,peakAt],[summary.peakStaged,summary.peakAt]);
  const last=r.sample(end);
  assert.deepEqual([last.arrived,last.upstream,last.special,last.waiting,last.riding,last.completed,last.onTime],
    [summary.offered,summary.upstream,summary.special,summary.staged,summary.riding,summary.delivered,summary.onTime]);
  return r;
}

test('Every millisecond of a two-piece trip follows closed-form motion and a signed empty return',()=>{
  const x=C.run(floor,[row('A',0,{due:10000}),row('B',1000,{due:9999})],cart);
  assert.deepEqual(x.trips,[{indices:[0,1],mass:10,start:4000,depart:5000,arrive:9000,
    delivered:10000,back:12000,home:16000,ready:18000}]);
  const r=inspect(x);
  assert.equal(r.focus,7000);
  const phases=[[0,'waiting'],[4000,'loading'],[5000,'outbound'],[9000,'unloading'],
    [10000,'turnDock'],[12000,'return'],[16000,'turnOrigin'],[18000,'waiting']];
  for(let t=0;t<=18001;t++){
    const q=r.sample(t),[from,phase]=phases.findLast(([start])=>start<=t);
    assert.equal(q.phase,phase);
    const moving=phase==='outbound'||phase==='return';
    const onDockSide=t>=9000&&t<16000;
    const dt=(t-from)/1000,dir=onDockSide?-1:1;
    const v=moving?Math.min(dt,1,4-dt):0;
    const a=!moving?0:dt<1?1:dt<3?0:-1;
    const d=!moving?0:dt<1?dt*dt/2:dt<3?dt-.5:3-(4-dt)**2/2;
    close(q.x,onDockSide?3-d:d);close(q.v,dir*v);close(q.a,dir*a);
    close(q.force,dir*a*(20+q.payload));
    assert.equal(q.riding,t>=4000&&t<10000?2:0);
    assert.equal(q.onTime,t>=10000?1:0);
    assert.equal(q.completed,t>=10000?2:0);
    close(q.travel,t<9000?q.x:6-q.x);
  }
});

test('Wait expiry, simultaneous loading, held dispatch and a stop preserve all positions',()=>{
  for(const skew of [-1,0,1]){
    const x=C.run({...floor,staff:[2,2,1,2]},[row('A'),row('B',1000+skew)],cart);
    inspect(x);
    assert.equal(x.trips[0].indices.length,skew>0?1:2);
    assert.equal(x.trips[0].start,4000+Math.min(0,skew));
  }
  const burst=Array.from({length:40},(_,i)=>row('Q'+i,i<24?0:50000,{
    mass:i%8===0?70:12.001,length:i%11===0?1.56:.78,review:i%3===0,due:end-i*1000
  }));
  for(const priority of [false,true]){
    const x=C.run({...floor,priority,staff:[4,3,1,3],outage:{station:'dispatch',start:1,duration:1}},
      burst,{...cart,load:1.001,unload:1.003,turn:2.555,wait:0});
    assert(x.floor.stations[3].blockedMs>0&&x.summary.special>0&&x.summary.paired>0);
    const r=inspect(x),t=x.trips[0].ready;
    assert.equal(x.trips[1].start,t);
    assert.equal(r.sample(t-1).phase,'turnOrigin');
    assert.equal(r.sample(t).phase,'loading');
    assert.equal(r.sample(t).trip,1);
  }
});

test('Cutoff can fall on either side of every event, including an in-flight return',()=>{
  for(const boundary of [0,3000,4000,8000,9000,11000,15000,17000]){
    for(const offset of [-1,0,1]){
      const age=boundary+offset;if(age<0)continue;
      const x=C.run(floor,[row('Limit',end-age)],{...cart,batch:1});
      const r=inspect(x),last=r.sample(end);
      assert.equal(last.upstream,age<3000?1:0);
      assert.equal(last.riding,age>=3000&&age<9000?1:0);
      assert.equal(last.completed,age>=9000?1:0);
      assert.equal(x.items[0].end,age>=9000?end-age+9000:null);
      assert(r.focus>=0&&r.focus<=end);
    }
  }
  const staged=C.run(floor,[row('Waiting',end-3000)],cart);
  assert.equal(inspect(staged).sample(end).waiting,1);
});

test('No phantom trip on oversize, stall, hold, or absent work and no invalid seeks',()=>{
  for(const report of [
    C.run(floor,[row('Wide',0,{width:.721})],cart),
    C.run(floor,[row('Heavy',0,{mass:60.001})],cart),
    C.run(floor,[row('Stalled')],{...cart,force:21,resistance:.1}),
    C.run(floor,[row('Return')],{...cart,force:10,resistance:.1}),
    C.run(floor,[row('Last',end)],cart),
    C.run({...floor,outage:{station:'dispatch',start:0,duration:30}},[row('Hold')],cart)
  ]){
    const r=inspect(report),q=r.sample(r.focus);
    assert.equal(report.trips.length,0);
    assert.deepEqual([q.phase,q.trip,q.travel,q.pieces],['waiting',null,0,[]]);
    for(const t of [NaN,Infinity,-1,1.2,'0',end+1])assert.throws(()=>r.sample(t),RangeError);
  }
});

test('Linked powered runs, reverse seeking and JSON replay in a browser use the same history',()=>{
  const rows=Array.from({length:15},(_,j)=>row('B'+j,500*j,{mass:[7,19,36,54][j%4],due:125000}));
  const p={...C.example(),minutes:30,outage:{station:'transfer',start:1,duration:1}};
  const c=C.compare(p,rows,{spaces:2,wait:4,load:1.675},{distance:4});
  const context=vm.createContext({});
  for(const file of ['cart-motion','cart-replay'])
    vm.runInContext(readFileSync(require.resolve('../kit/'+file+'.js'),'utf8'),context);
  for(const report of [c.base,c.trial]){
    const before=JSON.stringify(report),r=inspect(report);
    const copy=context.ShiftCartReplay.create(JSON.parse(before));
    for(const t of [end,r.focus,0,...report.trips.map((_,i)=>r.midpoint(i)).reverse(),r.focus])
      assert.equal(JSON.stringify(copy.sample(t)),JSON.stringify(r.sample(t)));
    assert.equal(JSON.stringify(report),before);
  }
});
