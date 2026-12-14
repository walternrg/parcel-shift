'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const F=require('../kit/fulfillment.js');
const S=require('../kit/pick-scene.js');

function shift(updates={}){
  const result=F.run({
    width:7,depth:5,minutes:4,depot:{x:3,y:1},pickers:1,packers:1,speed:1,
    pickSeconds:10,packSeconds:20,
    bins:[{sku:'A',x:3,y:4,stock:4,capacity:4}],
    orders:[{id:'A1',at:0,due:100000,lines:[{sku:'A',units:2}]}],
    ...updates
  });
  const view=S.motion(result);
  return {result,view,
    picker:(t,i=1)=>view.picker(F.snapshot(result,t).pickers[i-1],t),
    packer:t=>view.packer(F.snapshot(result,t).packers[0])};
}
const close=(a,b,limit=.00001)=>assert.ok(Math.abs(a-b)<limit,a+' and '+b+' differ');
function world(p,part){
  const {x,y}=p[part];
  return [p.center.x+x*p.uy+y*p.ux,p.center.y+y*p.uy-x*p.ux];
}
function connected(a,b){
  for(const part of ['person','cart','hands']){
    const [x,y]=world(a,part),[u,v]=world(b,part);
    assert.ok(Math.hypot(u-x,v-y)<.003,'discontinuous '+part);
  }
  close(a.hands.z,b.hands.z,.003);
  close(a.ux,b.ux,.003);close(a.uy,b.uy,.003);
}
test('Every task transition is continuous over a full demo and a congested multi-order shift',()=>{
  const demo=F.demo();
  for(const project of [demo,{...demo,packCapacity:1,batch:4}]){
    const {picker,result}=shift(project);
    let checks=0;
    for(const task of result.tasks){
      if(task.role!=='picker')continue;
      for(const time of [task.start,task.end]){
        if(time>0&&time<=result.end){
          connected(picker(time-1,task.worker),picker(time,task.worker));checks++;
        }
      }
    }
    assert.ok(checks>250);
  }
});

test('No phantom load on outbound walks, one attached case on pickup and a retained tote on return',()=>{
  const {picker,result}=shift();
  const [out,pick,back]=result.tasks;
  for(let t=out.start;t<out.end;t+=5){
    const pose=picker(t);
    assert.equal(pose.top,null);assert.equal(pose.carried,null);
    close(pose.hands.x,pose.cart.x);close(pose.hands.y,pose.cart.y-.262);
  }
  const at=f=>picker(pick.start+700+Math.round(f*9300));
  for(const unit of [0,1]){
    const early=at(unit+.15);
    assert.equal(early.carried,null);assert.equal(!!early.top,unit>0);
    for(const f of [.46,.53,.61,.66,.75,.82]){
      const p=at(unit+f);
      close(p.carried.x,p.hands.x);close(p.carried.y,p.hands.y);close(p.carried.z,p.hands.z);
    }
    const release=at(unit+.835-.0002),placed=at(unit+.835+.0002);
    assert.equal(placed.carried,null);
    close(release.carried.x,placed.top.x);
    close(release.carried.y,placed.top.y);
    close(release.carried.z,placed.top.z,.0001);
    assert.equal(release.carried.style,placed.top.style);
    close(placed.top.x,placed.cart.x);close(placed.top.y,placed.cart.y);
  }
  assert.equal(picker(back.start-1).load,0);
  assert.equal(picker(back.start).load,2);
  const a=picker(back.start+270);
  for(let t=back.start;t<back.end;t+=25){
    const p=picker(t);
    close(p.top.x,p.cart.x);close(p.top.y,p.cart.y);
    assert.equal(p.top.style,a.top.style);
  }
  assert.ok(picker(back.end-1).top.z<.56);
  assert.equal(picker(back.end).top,null);
  assert.deepEqual(picker(back.start+270),a);
});

test('Staff stay parked during breaks and a blocked picker retains the last item',()=>{
  const {picker,result,packer}=shift({
    breaks:[{role:'picker',worker:1,at:30000,duration:7000},
      {role:'packer',worker:1,at:45000,duration:5000}],
    pickers:2,packCapacity:1,packSeconds:36,
    orders:['A1','A2'].map(id=>({id,at:0,due:100000,lines:[{sku:'A',units:1}]}))
  });
  const hold=result.tasks.find(t=>t.type==='hold');
  assert.ok(picker(hold.start,2).top);assert.ok(picker(hold.start+100,2).top);
  assert.ok(picker(hold.end-1,2).top.z<.56);
  assert.ok(picker(31000).rest);
  connected(picker(29999),picker(30000));connected(picker(36999),picker(37000));
  const pause=result.tasks.find(t=>t.role==='packer'&&t.type==='break');
  assert.ok(packer(pause.start).rest);
  const t=result.tasks.find(t=>t.type==='pack');
  const start=packer(t.start),mid=packer(t.start+16000),end=packer(t.end-1);
  assert.ok(start.item.z+.293<.87&&end.item.z+.293<.87);
  close(mid.item.z,.924);
  close(mid.hands.x,-mid.item.x);close(mid.hands.y,.483-mid.item.y);
  assert.equal(packer(t.end).active,false);
});

test('When the shift ends at a pick boundary the top sample stays on the cart',()=>{
  const {result,picker}=shift({minutes:1,pickSeconds:29});
  assert.equal(result.tasks.at(-1).type,'pick');
  assert.equal(result.tasks.at(-1).end,result.end);
  const a=picker(result.end-1),b=picker(result.end);
  connected(a,b);
  close(b.top.z,.712);
  assert.equal(result.orders[0].packReady,null);
});
