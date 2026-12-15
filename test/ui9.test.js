'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page,report,upload}=require('./browser9.js');
const C=require('../kit/config.js');
const D=require('../kit/design.js');
const R=require('../kit/routes.js');
const {Model}=require('../kit/engine.js');

const full=cfg=>new Model(cfg).advance(cfg.minutes*60000).report();
const parcel=()=>C.preset('parcel');
const desk=cfg=>cfg.stations.find(s=>s.id==='deskA');
function stage(h,kind='insert'){
  h.click('add');
  h.change('edge','deskA:0');
  h.click(kind);
}
function field(h,k,v) {
  h.change(k,String(v));
  assert(!h.el('apply').disabled,h.el('validity').textContent);
}

test('compiled standalone floor paints real geometry and shows live ledger counts',async()=>{
  const h=page(true),{click,el}=h;
  assert.equal(el('title').textContent,parcel().name);
  const frame=h.pixels();
  assert(frame.data.some(x=>x));
  click('pixel');
  assert(h.pixels().width<frame.width);
  click('top');click('home');
  click('map');
  assert(!el('diagram').hidden);
  click('home');
  assert(el('diagram').hidden);
  assert.deepEqual(await report(h),new Model(parcel()).advance(331000).report());
});

test('pause and resume respect playback speed, then reset and finish at exact boundaries',async()=>{
  const h=page(),{click,frame,el}=h;
  const r=await report(h);
  click('play');
  frame(0);frame(5000);
  assert.deepEqual(await report(h),r);
  el('speed').value='30';click('play');frame(0);
  for(let i=0;i<10;i++)frame(100);
  assert.equal((await report(h)).summary.now,r.summary.now+30000);
  click('step');
  assert.equal((await report(h)).summary.now,r.summary.now+90000);
  click('jump');
  assert.equal((await report(h)).summary.now,r.summary.now+990000);
  click('finish');
  assert.deepEqual(await report(h),full(parcel()));
  click('reset');
  assert.deepEqual(await report(h),new Model(parcel()).report());
});

test('template switches start a new draft and preserve the current run until applied',async()=>{
  const h=page();
  h.click('step');
  const ref=await report(h);
  h.click('templates');h.click('load-forwarding');
  assert(!h.el('editor').hidden);
  h.click('cancel');
  assert.deepEqual(await report(h),ref);
  h.click('templates');h.click('load-minimal');h.click('apply');
  const cfg=C.preset('minimal');
  assert.equal(h.el('title').textContent,cfg.name);
  h.click('finish');
  assert.deepEqual(await report(h),full(cfg));
});

test('station edits carry over to both comparison and a new shift with the same original demand',async()=>{
  const h=page();
  const expected=parcel(),s=desk(expected);
  h.click('build');
  h.change('choose',s.id);
  field(h,'stationName',s.name='Priority desk');
  field(h,'seconds',s.seconds=6.5);
  field(h,'capacity',s.capacity=24);
  field(h,'servers',s.servers=3);
  field(h,'stationMachine','yes');s.machine=true;
  h.click('machineTab');assert(!h.el('machine').hidden);
  h.click('floorTab');assert(h.el('machine').hidden);
  assert.equal(h.el('stationMachine').value,'yes');
  h.click('undo');assert.equal(h.el('stationMachine').value,'no');
  h.click('redo');assert.equal(h.el('stationMachine').value,'yes');
  h.click('evaluate');
  assert(!h.el('compare').hidden);
  h.click('seeReference');h.click('seeVariant');h.click('back');
  assert.equal(h.el('stationName').value,s.name);
  h.click('evaluate');h.click('accept');h.click('finish');
  assert.deepEqual(await report(h),full(expected));
});

test('drag on top view commits exactly one history operation and updates route geometry',async()=>{
  const h=page(true),{click,el}=h;
  click('buildTab');click('top');
  const canvas=el('world'),c=parcel(),s=desk(c);
  const w=canvas.clientWidth,d=canvas.clientHeight;
  const scale=Math.min((w-36)/(c.width+.58),(d-36)/(c.depth+.58));
  const event=x=>({button:0,pointerId:1,pointerType:'mouse',preventDefault(){},
    clientX:w/2+scale*(x-(c.width-1)/2),clientY:d/2-scale*(s.y-(c.depth-1)/2)});
  canvas.onpointerdown(event(s.x));
  canvas.onpointermove(event(s.x+1));
  canvas.onpointermove(event(s.x+2));
  canvas.onpointerup(event(s.x+2));
  assert(!el('undo').disabled);
  click('undo');
  assert(el('undo').disabled);
  click('redo');click('apply');
  const r=await report(h);
  assert.deepEqual(r.config,D.move(c,s.id,s.x+2,s.y));
  assert.notDeepEqual(r.plan,R.plan(c));
});

test('insert a work station, retain the routing rule and remove the new step without losing its destination',async()=>{
  const h=page();
  h.click('buildTab');
  stage(h);
  const insert=D.add(parcel(),'deskA','insert',0);
  assert.equal(h.el('choose').value,insert.id);
  h.click('trash');
  h.click('apply');
  assert.deepEqual((await report(h)).config,parcel());
  h.click('buildTab');stage(h);
  h.click('apply');
  assert.deepEqual((await report(h)).config,insert.config);
});

test('parallel service, extra exits and pallet blockers can all be built and simulated',async()=>{
  for(const mode of ['parallel','exit','obstacle']){
    const h=page();
    h.click('buildTab');
    stage(h,mode);
    h.click('apply');
    const target=D.add(parcel(),'deskA',mode,0);
    assert.deepEqual((await report(h)).config,target.config);
  }
});

test('project download and reopen retain custom settings and arrange changes positions only',async()=>{
  const h=page();
  h.click('buildTab');
  h.change('choose','deskA');
  field(h,'stationName','West station');
  h.click('arrange');
  h.click('apply');
  const cfg=R.arrange(parcel());
  desk(cfg).name='West station';
  h.click('files');h.click('saveProject');
  const saved=h.downloads.at(-1);
  assert.deepEqual(JSON.parse(await saved.text()),cfg);
  if(h.el('modal').open)h.click('close');
  h.click('templates');h.click('load-minimal');h.click('apply');
  h.click('files');await upload(h,'openFile',saved);
  assert(!h.el('editor').hidden);
  h.click('apply');
  assert.deepEqual((await report(h)).config,cfg);
});

test('stopping and resuming selected work changes the ledger, which survives a file round trip',async()=>{
  const h=page();
  h.click('stop');h.click('jump');h.click('stop');h.click('step');
  const prior=await report(h),blob=h.downloads.at(-1);
  assert.deepEqual(prior.summary.commands.map(c=>c.type),['stop','resume']);
  assert.equal(prior.summary.stations.find(s=>s.id===prior.summary.commands[0].id).pausedMs,900000);
  assert.notDeepEqual(prior.summary.counts,new Model(prior.config).advance(prior.summary.now).summary().counts);
  h.click('reset');
  const bad=structuredClone(prior);
  bad.summary.counts.handed++;
  h.click('files');await upload(h,'openFile',new Blob([JSON.stringify(bad)]));
  assert(h.el('modal').open&&h.el('error').textContent);
  await upload(h,'openFile',blob);
  assert.deepEqual(await report(h),prior);
});

test('a blocked draft cannot run or compare, and cancel keeps the interrupted shift intact',async()=>{
  const h=page();
  h.click('stop');h.click('step');
  const original=await report(h);
  h.click('buildTab');h.change('choose','deskA');
  h.change('x','8'); // Fixed pallet at (8,8).
  assert.match(h.el('validity').textContent,/overlap/);
  for(const id of ['apply','evaluate','compareTab'])assert(h.el(id).disabled);
  h.click('undo');
  for(const id of ['apply','evaluate','compareTab'])assert(!h.el(id).disabled);
  h.click('redo');h.click('cancel');
  assert(!h.el('compareTab').disabled);
  assert.deepEqual(await report(h),original);
});
