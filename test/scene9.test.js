'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const C=require('../kit/config.js');
const R=require('../kit/routes.js');
const {Model}=require('../kit/engine.js');
const Scene = require('../kit/scene.js');
global.window = global;
global.devicePixelRatio = 1;
require('../floor/src/render.js');

function harness(w=432, h=320) {
  let hash,faces,width,height,camera;
  const canvas={clientWidth:w,clientHeight:h,style:{},
    getContext:type=>type==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:image=>{
        width=image.width;height=image.height;
        hash=createHash('sha256').update(image.data).digest('hex');
      }
    }:null
  };
  const make=global.createRenderer;
  const renderer=make(canvas);
  global.createRenderer=()=>({...renderer,draw(f,c){camera=c;faces=f;renderer.draw(f,c);}});
  try {
    const scene=Scene.create(canvas);
    return {scene,canvas,coords:p=>renderer.project(p,camera),hash:()=>hash,faces:()=>faces,dimensions:()=>[width,height]};
  } finally {
    global.createRenderer=make;
  }
}
function snapshot(config) {
  return {config,plan:R.plan(config),stations:[],parcels:[],now:0};
}
const mapPosition=(p,r)=>Math.hypot(p.x-r.x,p.y-r.y);
function inside({canvas,scene},p){
  assert.ok(p.x>=0&&p.x<=canvas.clientWidth&&p.y>=0&&p.y<=canvas.clientHeight,'point outside viewport');
  const q=scene.unproject(p.x,p.y);
  assert.ok(Number.isFinite(q.x)&&Number.isFinite(q.y));
}

test('all templates fit, with exact overhead station and obstacle selection',()=>{
  const h=harness(451,296);
  const {scene}=h;
  assert.equal(scene.pick(3,3),null);
  for(const {id} of C.presets()){
    const v=snapshot(C.preset(id)),original=structuredClone(v);
    scene.draw(v,{edit:true});
    scene.reset();
    const points=v.config.stations;
    for(const p of points){
      const q=scene.project(p.x,p.y);
      inside(h,q);
      assert.ok(mapPosition(scene.unproject(q.x,q.y),p)<1e-9);
      assert.match(Scene.color(p),/^#[0-9a-f]{6}$/i);
    }
    scene.top();
    for(const p of points){
      const q=scene.project(p.x,p.y);
      assert.equal(scene.pick(q.x,q.y),p.id);
    }
    v.config.obstacles.forEach((o,i)=>{
      for(const delta of [[0,0],[o.w-1,o.h-1]]){
        const q=scene.project(o.x+delta[0],o.y+delta[1]);
        assert.equal(scene.pick(q.x,q.y),'@'+i);
      }
    });
    assert.deepEqual(v,original);
  }
});

test('4 to 200 metre rooms stay inside the raster and WebGL depth intervals',()=>{
  const h=harness(361,263);
  for(const [width,depth] of [[4,4],[200,200],[200,4],[4,200],[4,11]]){
    const c=C.preset('minimal');
    c.width=width;c.depth=depth;
    const a=c.stations;
    a[0].x=0;a[0].y=0;
    a[1].x=width>>1;a[1].y=depth>>1;
    a[2].x=width-1;a[2].y=depth-1;
    const v=snapshot(c);
    assert.ok(v.plan.ok);
    h.scene.draw(v);
    h.scene.reset();
    for(const rotate of [()=>{},()=>h.scene.turn(2.11,-.17),()=>h.scene.turn(-.5,.4),()=>h.scene.top()]){
      rotate();
      const vertices=new Set();
      for(const face of h.faces()){
        vertices.add(face[0]);vertices.add(face[1]);vertices.add(face[2]);
        assert.match(face[3],/^#[0-9a-f]{6}!?$/i);
      }
      for(const p of vertices){
        const [x,y,d]=h.coords(p);
        assert.ok(x>=0&&x<=361&&y>=0&&y<=263&&Math.abs(d)<64,
          width+'×'+depth+' invalid geometry at '+[x,y,d]);
      }
    }
  }
});

test('pan, cursor zoom and focus stay invertible even on a large floor',()=>{
  const h=harness(518,272),scene=h.scene;
  const c=C.preset('sorter');
  scene.draw(snapshot(c));
  const first=scene.unproject(274,199);
  scene.zoom(3.1,274,199);
  assert.ok(mapPosition(scene.unproject(274,199),first)<1e-8);
  scene.pan(-91,62);
  assert.ok(mapPosition(scene.unproject(183,261),first)<1e-8);
  for(const p of c.stations.slice(2,4)){
    scene.focus(p.id);
    const q=scene.project(p.x,p.y,1);
    assert.ok(Math.hypot(q.x-259,q.y-136)<1e-8);
    scene.turn(.23,.19);
    for(const z of [0,.895,2.1]){
      const a=scene.project(p.x,p.y,z);
      assert.ok(mapPosition(scene.unproject(a.x,a.y,z),p)<1e-8);
    }
    assert.equal(scene.pick(...Object.values(scene.project(p.x,p.y,.84))),p.id);
  }
  scene.top();scene.focus('@0');
  assert.equal(scene.pick(259,136),'@0');
});

test('actual transfers, gestures and state overlays are deterministic, leaving the model unchanged',()=>{
  const m=new Model(C.preset('parcel')).advance(331000);
  const r=m.report(),v=m.view(),copy=structuredClone(v);
  const h=harness(656,421),scene=h.scene;
  scene.draw(v);
  const hash=h.hash();
  assert.ok(v.parcels.length>0);
  for(const p of v.parcels){
    const deck=h.faces().some(f=>Math.abs(f[0][2]-.9)<1e-6&&f[0][2]===f[2][2]&&
        Math.abs((f[0][0]+f[2][0])/2-p.x+(v.config.width-1)/2)<1e-7&&
        Math.abs((f[0][1]+f[2][1])/2-p.y+(v.config.depth-1)/2)<1e-7);
    assert.ok(deck,'missing parcel carrier at model position');
  }
  for(const options of [{edit:true},{labels:false},{paths:false},{selected:'deskA',invalid:true}]){
    scene.draw(v,options);assert.notEqual(h.hash(),hash);
  }
  scene.retro(true);assert.ok(h.dimensions()[0]<656);
  scene.retro(false);scene.draw(v);
  assert.equal(h.hash(),hash);
  assert.deepEqual(v,copy);
  assert.deepEqual(m.report(),r);
  m.command({id:'deskA',type:'stop'});
  scene.draw(m.view());
  assert.notEqual(h.hash(),hash);
  scene.draw(v);assert.equal(h.hash(),hash);
});

test('zero-sized canvas recovery and overlapping draft work without a live run',()=>{
  const h=harness(0,0),c=C.preset('parcel');
  c.stations[1].x=c.stations[0].x;c.stations[1].y=c.stations[0].y;
  const v=snapshot(c);
  assert.equal(v.plan.ok,false);
  const options={selected:'scale',edit:true,dragging:true,invalid:true};
  h.scene.draw(v,options);
  assert.equal(h.scene.project(0,0),null);
  h.canvas.clientWidth=440;h.canvas.clientHeight=315;
  h.scene.draw(v,options);
  assert.ok(h.hash());
  assert.ok(h.faces().some(f=>f[3]==='#ff402b!'));
});


test('editing in the overhead view keeps all vacant tiles usable',()=>{
  const {scene}=harness(330,220);
  scene.top();
  for(const {id} of C.presets()){
    const c=C.preset(id);
    scene.draw(snapshot(c),{edit:true});
    for(let y=0;y<c.depth;y++)for(let x=0;x<c.width;x++){
      const s=c.stations.find(p=>p.x===x&&p.y===y);
      const i=c.obstacles.findIndex(o=>x>=o.x&&y>=o.y&&x<o.x+o.w&&y<o.y+o.h);
      const expected=s?s.id:i>=0?'@'+i:null;
      const p=scene.project(x,y);
      assert.equal(scene.pick(p.x,p.y),expected);
    }
  }
});
