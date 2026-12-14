'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {preset} = require('../kit/config.js');
const {Model} = require('../kit/engine.js');
const Scene = require('../kit/scene.js');
global.window = global;
global.devicePixelRatio = 1;
require('../floor/src/render.js');

function harness(){
  let hash;
  const canvas={clientWidth:640,clientHeight:440,
    getContext:type=>type==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:frame=>{hash=createHash('sha256').update(frame.data).digest('hex');}
    }:null};
  let faces;
  const make=global.createRenderer, renderer=make(canvas);
  global.createRenderer=()=>({...renderer,draw(f,c){faces=f;renderer.draw(f,c);}});
  try {
    const scene=Scene.create(canvas);
    return {scene,hash:()=>hash,faces:()=>faces};
  } finally {
    global.createRenderer=make;
  }
}
const empty={peak:0,x:null,y:null};
const heat={traffic:true};
const two=()=>({...preset('minimal'),volume:2,laneGap:5,feed:[
  {at:0,kind:'regular'},{at:0,kind:'heavy'}
]});

test('completed trips accumulate across routes without counting equipment tiles or display samples',()=>{
  const m=new Model(preset('parcel')).advance(331000);
  const v=m.view(),snapshot=structuredClone(v);
  const h=harness(),s=h.scene;
  s.draw(v);
  const original=h.hash();
  assert.deepEqual(s.traffic(),empty);
  s.draw(v,heat);
  assert.notEqual(h.hash(),original);
  assert.deepEqual(s.traffic(),{peak:38,x:2,y:5});
  assert.equal(s.trafficAt(3,5),38);
  assert.equal(s.trafficAt(4,4),22);
  assert.equal(s.trafficAt(12,5),31);
  assert.equal(s.trafficAt(2.1,5),0);
  assert.equal(s.trafficAt(258,4),0);
  for(const site of v.config.stations)assert.equal(s.trafficAt(site.x,site.y),0);
  for(const o of v.config.obstacles)assert.equal(s.trafficAt(o.x,o.y),0);
  const expected=v.transfers.reduce((n,t,i)=>n+(t.departed-t.incoming)*(v.plan.paths[i].distance-1),0);
  let sum=0;
  for(let y=0;y<v.config.depth;y++)for(let x=0;x<v.config.width;x++)sum+=s.trafficAt(x,y);
  assert.equal(sum,expected);
  const palette=new Set(h.faces().map(f=>f[3]));
  for(const tint of ['#91ded5!','#32a9ae!','#fbac39!','#eb4a31!'])assert.ok(palette.has(tint));
  s.draw({...v,parcels:[],transfers:v.transfers.slice().reverse()},{traffic:true,paths:false});
  assert.deepEqual(s.traffic(),{peak:38,x:2,y:5});
  s.draw(v);
  assert.deepEqual(s.traffic(),empty);
  assert.equal(s.trafficAt(2,5),0);
  assert.equal(h.hash(),original);
  assert.deepEqual(snapshot,v);
  assert.deepEqual(m.view(),snapshot);
});

test('lane bookings show a hold marker but accrue no traffic until the trip finishes',()=>{
  const h=harness(),s=h.scene,m=new Model(two());
  s.top();
  s.draw(m.view(),heat);
  assert.deepEqual(s.traffic(),empty);
  const marker=h.hash(),v=m.view();
  assert.ok(v.parcels[1].laneWaiting);
  v.transfers[0].laneWaiting=0;
  s.draw(v,heat);
  assert.notEqual(h.hash(),marker);
  for(const [time,peak] of [[2999,0],[3000,1],[4999,1],[5000,1],[7999,1],[8000,2]]){
    s.draw(m.advance(time).view(),heat);
    assert.equal(s.trafficAt(2,3),peak);
    assert.equal(s.trafficAt(3,3),peak);
    assert.equal(s.trafficAt(5,3),0);
    assert.equal(s.traffic().peak,peak);
  }
  assert.equal(m.summary().counts.waiting,1);
  s.draw({config:m.config,plan:m.plan,stations:[],parcels:[]},{edit:true,traffic:true});
  assert.deepEqual(s.traffic(),empty);
});

test('an occupied bench renders the live class and a waiting cart only on a free adjacent tile',()=>{
  const m=new Model(two()).advance(8000),v=m.view();
  const h=harness(),s=h.scene;
  assert.deepEqual(v.active,[{station:'work',id:1,kind:'regular'}]);
  s.draw(v);
  const frame=h.hash();
  s.draw({...v,active:[{...v.active[0],kind:'heavy'}]});
  assert.notEqual(h.hash(),frame);
  s.draw({...v,active:[{...v.active[0],kind:'flag'}]});
  assert.notEqual(h.hash(),frame);
  s.draw(v);
  const withCart=h.faces().length;
  s.draw({...v,stations:v.stations.map(t=>({...t,waiting:0}))});
  assert.ok(withCart-h.faces().length>100);
  // North of the workbench is the only neighboring tile that is neither
  // a route nor the operator position. Blocking it suppresses the cart.
  const noSpace=new Model({...two(),obstacles:[{x:4,y:4,w:1,h:1}]}).advance(8000).view();
  s.draw(noSpace);
  const compact=h.faces().length;
  s.draw({...noSpace,stations:noSpace.stations.map(t=>({...t,waiting:0}))});
  assert.ok(compact-h.faces().length<100);
  assert.deepEqual(m.view(),v);
});

test('peak focus remains centered after rotation and scaling on a 200 metre site',()=>{
  const cfg=two();
  cfg.width=cfg.depth=200;
  cfg.stations[1].x=180;
  cfg.stations[2].x=199;
  const v=new Model(cfg).advance(210000).view();
  const h=harness(),s=h.scene;
  s.draw(v,heat);
  assert.equal(s.trafficAt(179,3),2);
  const original=h.hash();
  s.draw(v,heat);
  assert.equal(h.hash(),original);
  for(const camera of [()=>s.turn(.21,.23),()=>s.top()]){
    camera();
    s.focusTile(179,3);
    const point=s.project(179,3);
    assert.ok(Math.hypot(point.x-320,point.y-220)<1e-7);
    s.focusTile(-1,3);
    assert.deepEqual(s.project(179,3),point);
    const station=s.project(180,3,.88);
    assert.equal(s.pick(station.x,station.y),'work');
  }
});
