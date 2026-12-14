'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const G=require('../kit/globe.js'),I=require('../kit/international.js');

function surface(width=700,height=420){
  const listeners=new Map(),calls=[];
  let hash;
  const canvas={clientWidth:width,clientHeight:height,style:{},
    addEventListener:(k,v)=>listeners.set(k,v),removeEventListener:k=>listeners.delete(k),
    getBoundingClientRect:()=>({left:15,top:8}),
    getContext:t=>t==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:image=>{hash=createHash('sha256').update(image.data).digest('hex');}
    }:null};
  const s=G.create(canvas),data={hubs:I.hubs(),legs:I.demo().legs,selected:'MAD',disrupted:'West',onPick:k=>calls.push(k)};
  s.draw(data);
  const send=(event,{x=0,y=0,id=1,...rest}={})=>listeners.get(event)({
    pointerId:id,button:0,clientX:x+15,clientY:y+8,preventDefault(){},...rest});
  return {s,data,canvas,send,calls,listeners,hash:()=>hash};
}
test('geodesic lifts have exact endpoints, rise above the surface and stay finite across the date line',()=>{
  for(const [from,to] of [[[179,2],[-179,2]],[[0,0],[180,0]],[[25,90],[0,-90]],[[1,0],[1,0]]]){
    const a=G.vector(...from),b=G.vector(...to),path=G.arc(a,b);
    assert.deepEqual(path[0],a);assert.deepEqual(path.at(-1),b);
    if(path.length>2)assert(Math.hypot(...path[50])>1);
    for(const p of path)assert(Math.hypot(...p)>.99999&&Math.hypot(...p)<1.24);
  }
  const route=G.arc(G.vector(179,0),G.vector(-179,0));
  assert(route[50][2]<-1);
});
test('front hemisphere pins are individually selectable at desktop and mobile widths',()=>{
  for(const [w,h] of [[310,320],[700,420]]){
    const {s,data,send,calls}=surface(w,h);
    for(const hub of data.hubs){
      const p=s.project(hub.id);
      if(hub.id==='HKG'){assert.equal(p.visible,false);continue;}
      assert(p.visible,hub.id);assert.equal(s.pick(p.x,p.y),hub.id);
      send('pointerdown',p);send('pointerup',p);
      assert.equal(calls.at(-1),hub.id);
    }
    if(w===700){
      const labels=new Set();
      for(const x of [84,616])for(let y=0;y<h;y++)labels.add(s.pick(x,y));
      for(const hub of data.hubs)assert.equal(labels.has(hub.id),hub.id!=='HKG');
    }
    assert.equal(s.focus('unknown'),false);
    assert.equal(s.focus('HKG'),true);assert.equal(s.project('HKG').visible,true);
    assert.equal(s.pick(w/2,h/2),'HKG');
    send('keydown',{key:'Enter'});assert.equal(calls.at(-1),'HKG');
    s.destroy();
  }
});
test('camera movement and touch never commit a click, reset preserves the dataset and restores the same pixels',()=>{
  const {s,hash,data,send,calls,listeners}=surface();
  const first=hash(),saved=JSON.stringify(data);
  send('pointerdown',{x:70,y:150});send('pointermove',{x:190,y:180});send('pointerup',s.project('MIA'));
  assert.equal(calls.length,0);assert.notEqual(hash(),first);
  s.reset();assert.equal(hash(),first);
  send('wheel',{deltaY:100});assert.notEqual(hash(),first);
  send('keydown',{key:'Home'});assert.equal(hash(),first);
  send('pointerdown',{x:10,y:120});send('pointerdown',{x:80,y:110,id:2});
  send('pointermove',{x:120,y:110,id:2});send('pointerup',{id:2});send('pointerup',s.project('MAD'));
  assert.equal(calls.length,0);assert.notEqual(hash(),first);
  s.reset();s.draw(data);assert.equal(hash(),first);
  s.draw({...data,disrupted:'South'});assert.notEqual(hash(),first);
  assert.equal(JSON.stringify(data),saved);
  s.destroy();assert.equal(listeners.size,0);
});
test('hidden view can start empty, recover on resize and ignore missing coordinates',()=>{
  const {s,canvas,data,hash}=surface(0,0);
  assert.equal(hash(),undefined);
  canvas.clientWidth=350;canvas.clientHeight=290;
  s.draw({hubs:[],legs:[]});assert(hash());
  s.draw({...data,hubs:[...data.hubs,{id:'Missing'}]});
  assert.equal(s.project('Missing'),null);assert.equal(s.project('MAD').visible,true);
  s.destroy();
});
