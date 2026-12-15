'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const M=require('../kit/cart-motion.js');
const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,a+' differs from '+b+' by more than '+tol);
const stop={v:0,a:0,force:0};

test('Cart settings are isolated from warehouse fields, mutable inputs and invalid magnitudes',()=>{
  const source={...M.defaults,distance:3,staff:[1,2]},copy=M.normalize(source);
  assert.deepEqual(copy,{...M.defaults,distance:3});
  assert(Object.isFrozen(copy)&&Object.isFrozen(M.defaults));
  const leg=M.run(source);
  source.distance=25;
  assert.deepEqual(leg.sample(leg.duration),{x:3,...stop});
  for(const [key,[lo,hi]] of Object.entries(M.ranges)){
    for(const n of [lo,hi])assert.equal(M.normalize({[key]:n})[key],n);
    for(const n of [lo-1,hi+1,'2',null,NaN,Infinity])assert.throws(()=>M.run({[key]:n}),RangeError);
  }
  for(const p of [null,'',[],true])assert.throws(()=>M.normalize(p),TypeError);
  for(const m of [-.001,Infinity,NaN,'10',2000001])assert.throws(()=>M.run({},m),RangeError);
  assert.throws(()=>leg.sample(NaN),RangeError);
});

test('Long and short legs match exact constant-acceleration profiles and stop at the endpoint',()=>{
  const p={tare:40,resistance:0,speed:1.5,accel:.75};
  const r=M.run(p);
  assert.equal(r.duration,10000);
  assert.deepEqual(r.sample(-1),{x:0,...stop});
  assert.deepEqual(r.sample(1000),{x:.375,v:.75,a:.75,force:30});
  assert.deepEqual(r.sample(5000),{x:6,v:1.5,a:0,force:0});
  assert.deepEqual(r.sample(9000),{x:11.625,v:.75,a:-.75,force:-30});
  assert.deepEqual(r.sample(10000),{x:12,...stop});
  const short=M.run({...p,speed:2.5,distance:3,accel:1});
  close(short.peakSpeed,Math.sqrt(3));
  assert.equal(short.duration,Math.ceil(2000*Math.sqrt(3)));
  assert(short.sample(short.duration-1).x<3);
  assert.deepEqual(short.sample(short.duration),{x:3,...stop});
});

test('The push force, stopping force and added mass independently change transit time',()=>{
  const p={tare:100,resistance:0,speed:1.2,force:40,brake:20};
  const cart=M.run(p);
  assert.equal(cart.duration,14500);
  close(cart.sample(100).a,.4);
  close(cart.sample(14000).a,-.2);
  assert.equal(cart.sample(14000).force,-20);
  assert(M.run({...p,brake:40}).duration<cart.duration);
  assert(M.run({...p,force:30}).duration>cart.duration);
  assert(M.run(p,50).duration>cart.duration);
  const empty=M.run(),heavy=M.run({},54);
  assert.deepEqual([empty.duration,heavy.duration,heavy.mass],[10577,10581,89]);
  assert(heavy.workJ>empty.workJ&&heavy.peakForce>empty.peakForce);
});

test('At zero drag, constant power adds kinetic energy linearly before cruise or braking',()=>{
  const p={tare:60,resistance:0,speed:2.5,accel:1,force:60,power:60,distance:20};
  const r=M.run(p);
  assert.equal(r.duration,10725);
  for(const t of [1.1,1.75,2,3.5]){
    const v=Math.sqrt(1+2*(t-1)),q=r.sample(1000*t);
    close(q.v,v);close(q.x,.5+(v**3-1)/3);close(q.force*q.v,60);
    close(.5*r.mass*(q.v**2-1),p.power*(t-1));
  }
  const short=M.run({...p,distance:3}),v=short.peakSpeed;
  assert(v<p.speed);
  close(.5+(v**3-1)/3+v*v/2,3);
  assert.equal(short.duration,Math.ceil(1000*(1+(v*v-1)/2+v)));
  close(M.run({...p,resistance:1e-14}).sample(2000).x,r.sample(2000).x);
});

test('A loaded run reconciles distance, signed work and power at sub-ms resolution',()=>{
  const p={distance:12,tare:35,resistance:.025,speed:2.25,force:90,brake:45,power:50,accel:1.5};
  const r=M.run(p,65);
  let distance=0,pushed=0,braked=0,previous=0;
  for(let i=0;i<r.duration*2;i++){
    const {x,v,a,force}=r.sample((i+.5)/2);
    assert(x>=previous&&x<=p.distance);
    assert(v>=0&&v<=p.speed&&Math.abs(a)<=p.accel+1e-10);
    assert(force<=p.force+1e-10&&force>=-p.brake-1e-10&&force*v<=p.power+1e-10);
    if(v>0)close(r.mass*a,force-r.rolling);
    distance+=v/2000;
    pushed+=Math.max(0,force*v)/2000;
    braked+=Math.max(0,-force*v)/2000;
    previous=x;
  }
  close(distance,p.distance,1e-6);
  close(pushed,r.workJ,.05);
  close(braked,r.brakeJ,.05);
  close(r.workJ-r.brakeJ,r.rolling*p.distance);
  close(r.peakPower,p.power);
  assert(r.peakSpeed<p.speed);
  assert.deepEqual(r.sample(r.duration+1),{x:p.distance,...stop});
});

test('Rolling drag can limit top speed or require positive effort during a gentle stop',()=>{
  const p={tare:100,resistance:.1,speed:2.45,power:1,force:200,brake:1,accel:2};
  const crawl=M.run(p);
  assert(crawl.ok&&crawl.duration>1000000);
  close(crawl.peakSpeed,p.power/crawl.rolling);
  close(crawl.sample(100000).v,crawl.peakSpeed);
  assert.deepEqual(crawl.sample(crawl.duration),{x:12,...stop});
  const gentle=M.run({...p,brake:110,power:350,speed:1.35,accel:.2});
  const q=gentle.sample(gentle.duration-1000);
  assert(q.force>0&&q.a<0);
  assert.equal(gentle.brakeJ,0);
  close(gentle.workJ,gentle.rolling*12);
});

test('Stalls and timeouts cannot silently become zero-duration deliveries',()=>{
  const p={tare:100,resistance:.05,force:40};
  for(const [r,why] of [[M.run(p),'stall'],[M.run({...p,force:100*9.80665*.05+1e-9}),'timeout']]){
    assert.equal(r.ok,false);assert.equal(r.reason,why);assert.equal(r.duration,null);
    assert.equal(r.workJ,0);assert.deepEqual(r.sample(86400000),{x:0,...stop});
    assert.throws(()=>r.sample(Infinity),RangeError);
  }
});

test('The browser motion module reproduces Node leg summaries and out-of-order samples',()=>{
  const context=vm.createContext({});
  vm.runInContext(readFileSync(require.resolve('../kit/cart-motion.js'),'utf8'),context);
  for(const mass of [0,54,108,500]){
    const node=M.run({},mass),browser=context.ShiftCartMotion.run({},mass);
    assert.equal(JSON.stringify(browser),JSON.stringify(node));
    for(const t of [20000,1000,3000,0,3000])assert.equal(JSON.stringify(browser.sample(t)),JSON.stringify(node.sample(t)));
  }
});
