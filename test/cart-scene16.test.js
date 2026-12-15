'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const vm=require('node:vm'),fs=require('node:fs');
const cart=require('../kit/cart.js'),replay=require('../kit/cart-replay.js');
const scene=require('../kit/cart-scene.js'),hub=require('../kit/hub-scene.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} vs ${b}`);

function surface(w,h){
  const events=new Map();
  let image;
  const canvas={clientWidth:w,clientHeight:h,
    addEventListener:(k,f)=>events.set(f,k),
    removeEventListener:(k,f)=>{if(events.get(f)===k)events.delete(f);},
    getContext:key=>key==='2d'?{
      createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData:frame=>{image=frame;}
    }:null
  };
  return {canvas,events,hash:()=>createHash('sha256').update(image.data).digest('hex')};
}

test('Phone cart playback rewinds, switches camera and releases all listeners on rebuild',()=>{
  const {canvas,hash,events}=surface(490,300),s=scene.create(canvas);
  const report=cart.run({...cart.example(),volume:3}),r=replay.create(report),t=report.trips[0];
  s.view('follow');
  const pose=Object.freeze(r.sample(r.midpoint(0)));
  s.draw(pose);
  const first=hash(),count=events.size;
  assert.ok(count>0);
  assert.equal(canvas.width,490);
  assert.equal(canvas.height,300);
  const frames=new Set([first]);
  for(const time of [t.start+1250,t.arrive,t.delivered+1500,t.back+1600,t.home+2000,t.ready]){
    s.draw(r.sample(time));
    frames.add(hash());
  }
  assert.equal(frames.size,7);
  s.draw(pose);
  assert.equal(hash(),first);
  const angles=new Set([first]);
  for(const key of ['overview','origin','dock']){
    s.view(key);angles.add(hash());
  }
  assert.equal(angles.size,4);
  assert.throws(()=>s.view('missing'),RangeError);
  s.view('follow');s.zoom(.9);s.turn(.15,.05);
  assert.notEqual(hash(),first);
  for(const distance of [3,40]){
    s.draw({...pose,distance,x:distance/2});
    assert.equal(events.size,count);
  }
  s.draw(pose);
  assert.equal(hash(),first);
  s.destroy();
  assert.equal(events.size,0);
});

// Observe model coordinates at the shared renderer boundary. This exercises
// the real local transforms before they are scaled to fit the light atlas.
function instrument(){
  const {canvas}=surface(0,0);
  const lengths=new Map([[.106,.428],[.081,.438],[.076,.314],[.059,.282]]);
  let frame;
  function createCustom(canvas,spec){
    return hub.createCustom(canvas,{...spec,moving(g,p){
      frame={parcels:[],hands:[],limbs:[],knees:[]};
      const {box,tube,pt}=g;
      g.box=(x,y,z,l,w,h,c)=>{
        if(c===0xef8c39||c===0xd8a56d)frame.parcels.push([...pt(x,y,z),l,w,h]);
        if(l===.083&&w===.091)frame.hands.push(pt(x,y,z));
        box(x,y,z,l,w,h,c);
      };
      g.tube=(a,b,r,...args)=>{
        const length=lengths.get(r);
        if(length&&a[2]>.25)frame.limbs.push([Math.hypot(...a.map((v,i)=>v-b[i])),length]);
        if(r===.081)frame.knees.push(pt(...a));
        tube(a,b,r,...args);
      };
      spec.moving(g,p);
      assert.ok(g.a.every(Number.isFinite));
    }});
  }
  const source=fs.readFileSync(require.resolve('../kit/cart-scene.js'),'utf8');
  const api=vm.runInNewContext(source+';ShiftCartScene',{ShiftHubScene:{createCustom}});
  const s=api.create(canvas);
  return {draw(p){s.draw(p);return frame;},destroy:s.destroy};
}

test('Tandem cartons maintain dimensions, height and spacing through both side transfers',()=>{
  const s=instrument();
  const pair=[{length:.78,width:.72,height:.8},{length:.69,width:.45,height:.33}];
  for(const pieces of [pair,[{...pair[0],length:1.56}]]){
    for(const [phase,x,progress,y] of [['loading',0,0,2],['loading',0,.5,1],['loading',0,1,0],
      ['outbound',4,.33,0],['unloading',12,0,0],['unloading',12,.5,1],['unloading',12,1,2]]){
      const {parcels}=s.draw({distance:12,x,phase,progress,pieces});
      assert.equal(parcels.length,pieces.length);
      parcels.forEach(([u,v,z,l,w,h],i)=>{
        near(u,x+(pieces.length===1?0:i?.4:-.4));near(v,y);near(z-h/2,.705);
        near(l,pieces[i].length);near(w,pieces[i].width);near(h,pieces[i].height);
      });
    }
  }
  s.destroy();
});

test('Operator uses opposite handrails and keeps rigid limbs clear of the deck during turns',()=>{
  const s=instrument();
  for(const [phase,x,sign] of [['turnDock',12,-1],['turnOrigin',0,1]]){
    for(let i=0;i<=16;i++){
      const {limbs,hands,knees}=s.draw({x,phase,distance:12,progress:i/16,pieces:[]});
      assert.equal(limbs.length,8);
      for(const [actual,expected] of limbs)near(actual,expected);
      assert.equal(knees.length,2);
      for(const [u,v] of knees)assert.ok(Math.abs(u-x)>.9||Math.abs(v)>.46);
      if(i===0||i===16){
        assert.equal(hands.length,2);
        for(const [u,v,z] of hands){
          near(u,x+sign*(i===0?.836:-.836));near(Math.abs(v),.196);near(z,1.033);
        }
      }
    }
  }
  s.destroy();
});
