'use strict';
const {test}=require('node:test');
test('The displayed shafts, carton supports, photoeyes and physical obstruction match the contact model',()=>{
  const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
  const {simulate}=require('../kit/machine.js');
  const context={module:{exports:{}},console};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/hub-scene.js'),'utf8').replace('Object.freeze({create,createCustom})','Object.freeze({create,createCustom,geometry})'),context);
  let api;
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/machine-scene.js'),'utf8')+';ShiftMachineScene',{ShiftHubScene:{createCustom:(canvas,scene)=>api=scene}}).create({});
  const {geometry}=context.module.exports;
  const base=geometry(),tubes=[];
  const tube=base.tube;base.tube=(...args)=>{tubes.push(args);return tube(...args)};
  api.base(base);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,[a,b]);
  assert.ok(base.a.every(Number.isFinite));
  assert.ok(base.a.length>0);
  let heads=tubes.filter(v=>v[2]===.0215);assert.equal(heads.length,40);
  for(let i=0;i<40;i++)near(heads[i][0][0],(i-19.5)*.12);
  const motors=tubes.filter(v=>v[2]===.025&&v[0][1]===-.285);assert.equal(motors.length,4);
  for(let i=0;i<4;i++)near(motors[i][0][0],-2.4+i*1.2+.54);
  const eyes=tubes.filter(v=>v[2]===.008&&v[0][2]===.85);assert.equal(eyes.length,8);
  for(let i=0;i<8;i++)near(eyes[i][0][0],-2.4+Math.floor(i/2)*1.2+.8);
  const trials=[{}, {jam:true},{mass:51},{length:.24},{width:.8},{width:.8,height:.7,length:.72},{mass:50,width:.58,length:.72},{mu:.01}];
  for(const options of trials){
   const run=simulate(options);
   for(const t of [0,run.summary.duration/2,run.summary.duration]){
    const pose=run.sample(t),g=geometry(),boxes=[],stripes=[];
    const box=g.box;g.box=(x,y,z,l,w,h,c)=>{
      if(l===run.config.length&&w===run.config.width&&h===run.config.height)boxes.push([g.pt(x,y,z),l,w,h]);
      if(l===.034)stripes.push([g.pt(x,y,z),l,w,h]);return box(x,y,z,l,w,h,c)
    }
    api.moving(g,pose);assert.ok(g.a.every(Number.isFinite));
    assert.equal(boxes.length,2);
    for(const [i,[[x,y,z],l,w,h]] of boxes.entries()){
     near(x,pose.boxes[i].x);
     if(['width','support','overload'].includes(run.summary.end)){
      near(z-h/2,.001);assert.ok(y-w/2>=-1.365&&y+w/2<=-.455);
     }else{
      near(z-h/2,.8);near(y,0);assert.ok(w<=.58);
      if(run.config.jam)assert.ok(x+l/2<=1.15+1e-8);
     }
    }
    for(const [[x,y,z],l,w,h] of stripes){
      if(pose.jam)near(x-l/2,1.15);else assert.ok(y-l/2>=.3);
      assert.ok(z-h/2>.8);
    }
   }

  }
});
