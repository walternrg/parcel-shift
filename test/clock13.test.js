'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page,report}=require('./browser9.js');
const F=require('../kit/fulfillment.js');

// Use the compiled page. Frame callbacks use the same synthetic wall clock
// as the app but no rendering or simulation logic is substituted.
function rig(hash){
  const events=new Map();
  const h=page(false,{location:{hash},matchMedia:()=>({matches:true}),addEventListener(k,fn){
    if(!events.has(k))events.set(k,[]);
    events.get(k).push(fn);
  }});
  return {...h,emit(k){for(const fn of events.get(k)||[])fn();}};
}
const whNow=h=>Number(h.el('whTime').value);
const whStart=1525500;

test('both workspaces sample short frames and retain half-speed fractional milliseconds',async()=>{
  const h=rig('#warehouse');
  assert.equal(h.el('whSpeed').value,'1');
  h.click('whPlay');h.frame(0);h.frame(17);
  assert.equal(whNow(h),whStart+17);
  h.change('whSpeed','0.5');
  h.frame(0);
  for(let i=0;i<60;i++)h.frame(17);
  assert.equal(whNow(h),whStart+17+510);
  assert.equal(h.el('whClock').title,'00:25:26.027');
  assert.equal(h.el('whTime').getAttribute('aria-valuetext'),'00:25:26.027');
  h.click('floorTab');
  h.change('speed','0.5');h.click('play');h.frame(0);
  for(let i=0;i<60;i++)h.frame(17);
  assert.equal(h.el('clock').title,'00:05:31.510');
  assert.equal((await report(h)).summary.now,331510);
  assert.equal(whNow(h),whStart+17+510);
  h.click('warehouseTab');h.frame(17000);h.frame(20);
  assert.equal(whNow(h),whStart+17+510+10);
});

test('a background window or dialog suppresses both clocks without a catch-up frame',async()=>{
  const h=rig('#floor');
  h.click('play');h.frame(0);h.frame(32);
  h.emit('blur');h.frame(35);h.frame(45);
  h.emit('focus');h.frame(35);h.frame(17);
  assert.equal((await report(h)).summary.now,331049);
  h.click('warehouseTab');h.click('whPlay');h.frame(0);h.frame(20);
  h.emit('pagehide');h.frame(39);h.emit('pageshow');h.frame(70);h.frame(30);
  assert.equal(whNow(h),whStart+50);
  h.click('whGuide');h.frame(33);h.frame(74);h.click('close');
  h.frame(65);h.frame(17);
  assert.equal(whNow(h),whStart+67);
  h.click('whGuide');h.click('close');h.frame(36);
  assert.equal(whNow(h),whStart+67);
});

test('speed changes, long gaps, pause and restart do not advance the wrong interval',()=>{
  const h=rig('#warehouse');
  h.click('whPlay');h.frame(0);h.frame(16);
  h.frame(5000);
  assert.equal(whNow(h),whStart+16);
  h.frame(225);
  assert.equal(whNow(h),whStart+16+80);
  h.change('whSpeed','600');h.frame(16);
  assert.equal(whNow(h),whStart+16+80);
  h.frame(16);
  assert.equal(whNow(h),whStart+16+80+9600);
  h.click('whPlay');h.frame(100);
  assert.equal(whNow(h),whStart+16+80+9600);
  h.click('whFinish');h.click('whPlay');
  assert.equal(whNow(h),0);
  h.frame(0);h.frame(17);
  assert.equal(whNow(h),10200);
});

test('seek and the last frame use the same instant for orders, staff and controls',()=>{
  const h=rig('#warehouse'),r=F.run(F.demo());
  const inspect=t=>{
    const x=F.snapshot(r,t),s=x.summary;
    assert.equal(whNow(h),t);
    assert.equal(h.count('whReleased'),s.orders);
    assert.equal(h.count('whPicking'),s.picking);
    assert.equal(h.count('whPacking'),s.packQueue+s.packing);
    assert.equal(h.count('whPacked'),s.handed);
    for(const p of x.pickers){
      const text=h.el('whDoing'+p.worker).textContent;
      if(!p.task)assert.equal(text,'Idle');
      else assert.ok(text.startsWith(({walk:'Walking',pick:'Pick ',break:'On break',hold:'Waiting'})[p.task.type]));
    }
  };
  const pick=r.tasks.find(t=>t.type==='pick');
  for(const at of [pick.start-1,pick.start,pick.end,pick.start+1,r.end-1]){
    h.change('whTime',at);inspect(at);h.frame(33);inspect(at);
  }
  h.click('whPlay');h.frame(0);h.frame(16);inspect(r.end);
  assert.equal(h.el('whPlay').textContent,'Restart');
  assert.equal(h.el('whBadge').textContent,'Complete');
  assert.equal(h.el('whFinish').disabled,true);
  h.frame(30);inspect(r.end);
});

test('inactive floors release frame callbacks and resume only the visible workspace',()=>{
  let serial=0;
  const tasks=new Map();
  const h=page(false,{location:{hash:'#warehouse'},matchMedia:()=>({matches:true}),
    requestAnimationFrame(fn){tasks.set(++serial,fn);return serial;},
    cancelAnimationFrame(id){tasks.delete(id);}
  });
  assert.equal(tasks.size,0);
  h.click('whPlay');assert.equal(tasks.size,1);
  h.click('whGuide');assert.equal(tasks.size,0);
  h.click('close');assert.equal(tasks.size,1);
  h.click('floorTab');assert.equal(tasks.size,0);
  h.click('play');assert.equal(tasks.size,1);
  h.click('warehouseTab');assert.equal(tasks.size,1);
  h.click('whFinish');assert.equal(tasks.size,0);
  h.click('floorTab');assert.equal(tasks.size,1);
  h.click('step');assert.equal(tasks.size,0);
  h.click('play');assert.equal(tasks.size,1);
  h.click('buildTab');assert.equal(tasks.size,0);
  h.click('cancel');assert.equal(tasks.size,1);
  h.click('finish');assert.equal(tasks.size,0);
});
