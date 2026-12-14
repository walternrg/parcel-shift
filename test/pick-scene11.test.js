'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const F = require('../kit/fulfillment.js');
const S = require('../kit/pick-scene.js');
global.window = global;
global.devicePixelRatio = 1;
require('../floor/src/render.js');

// Both the production triangle rasterizer and the production event handlers
// run against this small in-memory canvas. No browser or test images needed.
function surface(w=460,h=314){
  const events=new Map();
  let width,height,hash,faces,camera;
  const canvas={clientWidth:w,clientHeight:h,style:{},
    getBoundingClientRect:()=>({left:10,top:20}),
    addEventListener:(name,fn)=>events.set(name,fn),
    removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);},
    getContext:type=>type==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:data=>{
        width=data.width;height=data.height;
        hash=createHash('sha256').update(data.data).digest('hex');
      }
    }:null
  };
  const make=global.createRenderer,renderer=make(canvas);
  global.createRenderer=()=>({...renderer,draw(f,c){faces=f;camera=c;renderer.draw(f,c);}});
  try{
    const scene=S.create(canvas);
    return {
      scene,events,canvas,hash:()=>hash,faces:()=>faces,size:()=>[width,height],
      project:p=>renderer.project(p,camera),
      send:(event,{x,y},fields={})=>events.get(event)({
        pointerId:2,button:0,pointerType:'mouse',clientX:x+10,clientY:y+20,...fields
      })
    };
  }finally{global.createRenderer=make;}
}
function single(changes={}){
  return F.run({
    width:7,depth:5,minutes:4,depot:{x:3,y:1},pickers:1,packers:1,speed:1,
    bins:[{sku:'A',x:3,y:4,stock:1,capacity:1}],
    orders:[{id:'A1',at:0,due:100000,lines:[{sku:'A',units:1}]}],
    ...changes
  });
}

test('seeking the clock in either direction restores the same worker poses and inventory',()=>{
  const h=surface(),s=h.scene;
  const r=single(),original=structuredClone(r);
  const [out,pick,back,pack]=r.tasks;
  assert.deepEqual([out.type,pick.type,back.type,pack.type],['walk','pick','walk','pack']);
  const frames=new Map();
  for(const ms of [out.start,out.start+500,pick.start,pick.start+4090,back.start,back.start+250,pack.start,pack.end]){
    const snapshot=F.snapshot(r,ms);
    assert.equal(s.draw(r,ms,{snapshot}),snapshot);
    assert.equal(snapshot.bins[0].stock,ms<back.start?1:0);
    assert.equal(snapshot.bins[0].reserved,ms<back.start?1:0);
    frames.set(ms,h.hash());
  }
  assert.equal(new Set(frames.values()).size,frames.size);
  for(const [ms,hash] of [...frames].reverse()){
    assert.equal(s.draw(r,ms).now,ms);
    assert.equal(h.hash(),hash);
  }
  assert.deepEqual(r,original);
  s.destroy();
});

test('picker follows the timed path and the scene renders routes, labels and retro mode independently',()=>{
  const h=surface(620,356),s=h.scene;
  const r=F.run(F.demo()),ms=1525500;
  const snap=s.draw(r,ms);
  const hashes=[h.hash()];
  for(const opts of [{routes:false},{labels:false},{sku:r.config.bins[0].sku}]){
    s.draw(r,ms,opts);hashes.push(h.hash());
  }
  assert.equal(new Set(hashes).size,4);
  const worker=snap.pickers.find(p=>p.task?.type==='walk');
  assert.ok(worker,'preview should show a picker walking');
  s.focus(worker.worker);
  for(const t of [ms,ms+750]){
    const p=s.draw(r,t).pickers[worker.worker-1],anchor=s.project(p.x,p.y,.875);
    assert.ok(Math.hypot(anchor.x-310,anchor.y-178)<1e-6);
    const badge=s.project(p.x,p.y,1.74);
    assert.deepEqual(s.pick(badge.x,badge.y-10),{worker:p.worker});
  }
  s.focusSku('S01');
  const rack=snap.bins.find(b=>b.sku==='S01'),point=s.project(rack.x,rack.y,.875);
  assert.ok(Math.abs(point.x-310)<1e-8);
  s.reset();s.draw(r,ms);
  s.retro(true);
  assert.equal(h.canvas.style.imageRendering,'pixelated');
  assert.ok(h.size()[0]<=480&&h.size()[1]<=272);
  s.retro(false);
  assert.deepEqual(h.size(),[620,356]);
  assert.equal(h.hash(),hashes[0]);
  s.destroy();
});

test('clicks resolve a visible SKU while pointer drag, pinch and wheel move the view without picking',()=>{
  const h=surface(),s=h.scene,clicks=[];
  assert.equal(s.pick(4,4),null);
  const r=F.run(F.demo());
  s.draw(r,0,{labels:false,onPick:hit=>clicks.push(hit)});
  s.top();
  for(const b of r.config.bins){
    const p=s.project(b.x,b.y);
    assert.deepEqual(s.pick(p.x,p.y),{sku:b.sku});
  }
  const p=s.project(2,3);
  h.send('pointermove',p);
  assert.match(h.canvas.title,/S01.*on hand/);
  h.send('pointerdown',p);h.send('pointerup',p);
  assert.deepEqual(clicks,[{sku:'S01'}]);
  h.send('pointerdown',p);
  const q={x:p.x+20,y:p.y+3};
  h.send('pointermove',q);h.send('pointerup',q);
  assert.deepEqual(s.pick(q.x,q.y),{sku:'S01'});
  let prevented=false;
  h.send('wheel',q,{deltaY:-100,preventDefault(){prevented=true;}});
  assert.ok(prevented);
  assert.deepEqual(s.pick(q.x,q.y),{sku:'S01'});
  h.send('pointerdown',p);
  h.send('pointerdown',q,{pointerId:3});
  h.send('pointermove',{...q,x:q.x+4},{pointerId:3});
  h.send('pointerup',q,{pointerId:3});
  h.send('pointerup',p);
  assert.equal(clicks.length,1);
  s.reset();
  const before=h.hash();
  h.send('pointerdown',p);h.send('pointermove',q);h.send('pointerup',q);
  assert.notEqual(h.hash(),before);
  assert.equal(clicks.length,1);
  s.destroy();
  assert.equal(h.events.size,0);
  assert.equal(s.pick(q.x,q.y),null);
});

test('the fitted floor stays in the view and depth range for extreme aspect ratios',()=>{
  const h=surface(360,262),s=h.scene;
  for(const [width,depth] of [[4,4],[64,4],[4,64],[64,64],[16,11]]){
    const r=single({width,depth,depot:{x:0,y:0},obstacles:[{x:0,y:2,w:1,h:1}],
      bins:[{x:width-1,y:depth-1,capacity:1,stock:1,sku:'A'}]});
    s.draw(r,0);
    for(const rotate of [s.reset,()=>s.turn(1.74,-.17),()=>s.turn(1.81,.29),s.top]){
      rotate();
      for(const tri of h.faces()){
        assert.match(tri[3],/^#[0-9a-f]{6}!?$/i);
        for(const p of tri.slice(0,3)){
          const [x,y,z]=h.project(p);
          assert.ok(x>=0&&x<=360&&y>=0&&y<=262&&Math.abs(z)<64,
            width+'×'+depth+' exceeded the viewport at '+[x,y,z]);
        }
      }
    }
  }
  s.destroy();
});

test('a break removes a picker while a held cart remains visible at the depot',()=>{
  const h=surface(),s=h.scene;
  const r=single({
    pickers:2,packCapacity:1,
    breaks:[{role:'picker',worker:1,at:20000,duration:10000}],
    bins:[{sku:'A',x:3,y:4,stock:2,capacity:2}],
    orders:['A1','A2'].map(id=>({id,at:0,due:100000,lines:[{sku:'A',units:1}]}))
  });
  s.draw(r,19999);
  const count=h.faces().length;
  const frame=s.draw(r,20000);
  assert.deepEqual(frame.pickers.map(p=>p.task?.type),['break','hold']);
  assert.ok(h.faces().length<count);
  assert.ok(h.faces().some(face=>face[3]===S.color(2)+'!'));
  assert.ok(!h.faces().some(face=>face[3]===S.color(1)+'!'));
  s.draw(r,30000);
  assert.equal(h.faces().length,count);
  s.destroy();
});
