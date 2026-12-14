'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const hub = require('../kit/hub-scene.js');

function surface(w=430,h=239) {
  let frame;
  const events = new Map();
  const canvas = {
    clientWidth:w, clientHeight:h,
    addEventListener:(k,f)=>events.set(k,f),
    removeEventListener:(k,f)=>{if(events.get(k)===f)events.delete(k);},
    getContext:key=>key==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:image=>{frame=image;}
    }:null
  };
  const scene=hub.create(canvas);
  return {
    scene,canvas,events,frame:()=>frame,
    signature:()=>createHash('sha256').update(frame.data).digest('hex'),
    send:(k,params)=>events.get(k)({preventDefault(){}, ...params})
  };
}

test('gate decisions transfer only loaded freight and rewind exactly',()=>{
  const {scene,signature}=surface();
  const waiting=scene.draw({stage:'gate',loaded:false}), first=signature();
  assert.deepEqual(scene.draw({stage:'arrival',loaded:false}),waiting);
  assert.notEqual(signature(),first); // The truck moved.
  const inside=scene.draw({stage:'gate',loaded:true});
  assert.ok(inside[0]>waiting[0]);
  assert.deepEqual(scene.draw({stage:'arrival',loaded:true,progress:0}),inside);
  assert.ok(scene.draw({stage:'arrival',loaded:true})[0]>inside[0]);
  scene.draw({stage:'gate',loaded:false});
  assert.equal(signature(),first);
  for(const [from,to] of [['inbound','sort'],['sort','gate']]){
    assert.deepEqual(scene.draw({stage:from,progress:1}),scene.draw({stage:to,progress:0}));
  }
  scene.destroy();
});

test('overview keeps the full facility and selected parcel visible at desktop and phone widths',()=>{
  for (const [w,h] of [[430,239],[284,266]]){
    const {frame,scene}=surface(w,h);
    for(const loaded of [false,true]){
      const {x,y,depth}=scene.project(scene.draw({stage:'gate',loaded}));
      assert.ok(x>0&&x<w&&y>0&&y<h&&depth>0);
      const {data}=frame();
      let left=w,right=0,top=h,bottom=0,parcel=false;
      for(let i=0;i<data.length;i+=4){
        if(!data[i+3])continue;
        const u=(i/4)%w,v=Math.floor(i/(4*w));
        left=Math.min(u,left);right=Math.max(u,right);top=Math.min(v,top);bottom=Math.max(v,bottom);
        if(Math.abs(u-x)<4&&Math.abs(v-y)<4&&data[i]>149&&data[i]>2*data[i+1])parcel=true;
      }
      assert.ok(parcel,'visible orange pixels at the projected consignment');
      assert.ok(left>0&&right<w-1&&top>0&&bottom<h-1);
      assert.ok(right-left>w*.78);
    }
    scene.destroy();
  }
});

test('a missing milestone clears the carton, locator and their shadows without moving the camera',()=>{
  const {frame,scene,signature}=surface();
  scene.view('gate');
  function orange({x,y}){
    const {width,data}=frame();
    for(let v=Math.floor(y)-3;v<=Math.floor(y)+3;v++){
      for(let u=Math.floor(x)-3;u<=Math.floor(x)+3;u++){
        const i=4*(u+width*v);
        if(data[i]>149&&data[i]>2*data[i+1])return true;
      }
    }
    return false;
  }
  for(const loaded of [false,true]){
    const args={stage:'gate',loaded};
    const point=scene.draw(args), visible=signature();
    const [x,y,z]=point, carton=scene.project(point), locator=scene.project([x,y,z+.836]);
    assert.ok(orange(carton)&&orange(locator));
    assert.equal(scene.draw({...args,present:false}),null);
    assert.deepEqual(scene.project(point),carton);
    assert.ok(!orange(carton)&&!orange(locator));
    const empty=signature();
    scene.draw({...args,present:false});
    assert.equal(signature(),empty);
    assert.deepEqual(scene.draw(args),point);
    assert.equal(signature(),visible);
  }
  scene.destroy();
});

test('perspective foreshortens distant edges and all viewpoints are independently accessible',()=>{
  const {scene,signature}=surface(265,160);
  const span=y=>scene.project([2,y,1]).x-scene.project([0,y,1]).x;
  assert.ok(span(-4)>span(4)*1.2);
  scene.draw({stage:'sort',progress:.33});
  const views=new Set();
  for(const key of ['overview','sort','gate','low','top']){
    scene.view(key); views.add(signature());
  }
  assert.equal(views.size,5);
  assert.throws(()=>scene.view('missing'),RangeError);
  scene.destroy();
});

test('drag, pinch, keyboard and wheel share the same camera and release listeners',()=>{
  const {scene,canvas,events,send,signature,frame}=surface(258,160);
  canvas.clientHeight=0;
  scene.draw();
  assert.equal(frame(),undefined);
  canvas.clientHeight=157;
  scene.draw();
  assert.equal(frame().height,157);
  let last=signature();
  const initial=last;
  function changed(){assert.notEqual(signature(),last);last=signature();}
  send('pointerdown',{pointerId:1,clientX:100,clientY:55});
  send('pointermove',{pointerId:1,clientX:82,clientY:81});
  changed();
  send('pointerdown',{pointerId:2,clientX:150,clientY:81});
  send('pointermove',{pointerId:2,clientX:171,clientY:81});
  changed();
  send('pointerup',{pointerId:1});
  send('pointercancel',{pointerId:2});
  send('pointermove',{pointerId:2,clientX:0,clientY:0});
  assert.equal(signature(),last);
  send('wheel',{deltaY:80});
  changed();
  send('keydown',{key:'ArrowRight'});
  changed();
  send('keydown',{key:'Home'});
  assert.equal(signature(),initial);
  scene.destroy();
  assert.equal(events.size,0);
  scene.destroy();
});
