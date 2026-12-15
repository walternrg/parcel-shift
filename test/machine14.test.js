'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {machine:M,machineNetwork:N}=require('../main.js');
const {page}=require('./browser9.js');
const open=()=>page(false,{location:{hash:'#machine'}});
test('Clearance and zone limits are checked before induction, without faking an on-line load',()=>{
  for(const [c,code] of [[{mass:51},'overload'],[{width:.581},'width'],[{length:.599},'support']]){
    const r=M.simulate(c);
    assert.equal(r.summary.end,code);
    assert.equal(r.summary.duration,0);
    assert.equal(r.frames.length,1);
    assert.equal(r.sample(0).staged,true);
    assert.ok(r.sample(0).zones.every(z=>!z.load&&!z.eye&&!z.v));
  }
  assert.equal(M.simulate({mass:50,width:.58,length:.6}).summary.end,'complete');
  assert.equal(M.simulate({mu:.05}).summary.end,'stall');
  assert.equal(M.simulate({mass:50,resistance:.1}).summary.end,'stall');
  for(const c of [{mass:0},{delay:.1},{foo:2},{mu:NaN},{gear:19},{jam:1},{width:Infinity}])assert.throws(()=>M.simulate(c));
});
test('A heavy carton can finish sooner with lower gearing. Both runs preserve identity and controller state on reverse seeks',()=>{
  const high=M.simulate({mass:45,gear:30}),low=M.simulate({mass:45});
  assert.ok(high.summary.duration<low.summary.duration);
  assert.ok(high.summary.peakSpeed<low.summary.peakSpeed);
  for(const r of [high,low]){
    assert.equal(r.summary.end,'complete');
    for(const f of r.frames.slice().reverse()){
      assert.equal(r.sample(f.ms),f);
      assert.deepEqual(f.boxes.map(b=>b.id),[1,2]);
      f.zones.forEach((z,i)=>{
        const eye=-2.4+i*1.2+.8;
        assert.equal(z.eye,f.boxes.some(b=>eye>=b.x-b.l/2&&eye<=b.x+b.l/2));
      });
    }
  }
});
test('Low grip and response lag allow an actual overrun at nonzero speed. Failed tests cannot produce a network benefit',()=>{
  const opts={mu:.07,resistance:.025,speed:1,accel:2,delay:120};
  const r=M.simulate(opts);
  assert.equal(r.summary.end,'overrun');
  assert.ok(r.frames.at(-1).boxes[0].v>.3);
  assert.ok(r.summary.margin<=0&&r.summary.margin>-.002);
  assert.equal(M.simulate({...opts,speed:.48}).summary.end,'complete');
  for(const c of [opts,{jam:true},{mass:51},{mu:.01}])assert.equal(N.compare(c).available,false);
});
test('Madrid sensitivity compares identities within each schedule, including offsetting changes',()=>{
  const r=N.compare({});
  assert.equal(r.offered,4040);
  assert.equal(r.lateBefore,2660);
  assert.equal(r.lateAfter,10277);
  assert.deepEqual(r.rows.map(x=>x.after),[3701,3840,3998,3850]);
  assert.deepEqual(r.rows.map(x=>x.before),[3703,3840,4001,3847]);
  assert.equal(r.rows[1].lost.length,3);
  for(const p of r.rows){
    assert.equal(p.before+p.gained.length-p.lost.length,p.after);
    assert.equal(new Set([...p.gained,...p.lost]).size,p.gained.length+p.lost.length);
  }
});
test('Production replay, pause, log, blocked drive, export and camera controls stay on one clock',async()=>{
  const h=open(),text=k=>h.el(k).textContent;
  assert.ok(!h.el('machine').hidden&&h.el('parcelWorkspace').hidden);
  h.click('mcJam');h.click('mcSensor');h.change('mcRate','0.25');h.click('mcPlay');h.frame(0);h.frame(64);
  assert.equal(text('mcTime'),'0.016 s');h.click('mcPlay');h.frame(500);assert.equal(text('mcTime'),'0.016 s');
  h.click('mcLog');h.click('mcAt3');assert.equal(text('mcTime'),'2.480 s');
  assert.equal(text('mcV'),'0.00 m/s');
  assert.match(text('mcZb2'),/0.78 m\/s/);
  h.click('mcCompare');h.click('mcUse2');assert.equal(h.el('mcGear').value,'30');
  h.click('mcHeavy');h.click('mcCompare');h.click('mcUse2');
  assert.equal(text('mcTotal'),'7.470 s');
  h.click('mcNetwork');assert.match(text('body'),/4,040/);h.click('mcIds');
  assert.equal(JSON.parse(await h.downloads.at(-1).text()).config.gear,30);
  h.click('close');h.click('mcSave');
  const run=JSON.parse(await h.downloads.at(-1).text());
  assert.deepEqual(run.summary,M.simulate(run.config).summary);
  h.click('mcOver');assert.equal(h.el('mcPlay').disabled,true);
  h.click('mcReset');h.change('mcRate','2');h.click('mcPlay');h.frame(0);
  for(let i=0;i<50;i++)h.frame(80);
  assert.equal(text('mcPlay'),'Replay');
  assert.equal(text('mcTime'),text('mcTotal'));
  h.el('mcSeek').value=104;h.el('mcSeek').oninput();
  assert.equal(text('mcV'),'0.12 m/s');
  h.click('mcPlay');h.click('floorTab');h.frame(50);h.frame(50);h.click('machineTab');
  assert.equal(text('mcTime'),'0.104 s');
  h.click('mcEdit');h.el('mcL').value=500;h.click('mcApply');assert.equal(text('mcState'),'Base too short');
});
test('The cross-dock screen describes an infeasible motion without rewriting bookings',()=>{
  const h=page(false,{location:{hash:'#motion'}}),fact=h.el('rcFact').textContent;
  h.click('rcLimits');assert.match(h.el('body').textContent,/6.244 s/);
  for(const id of ['daSpeed','daAccel','daGrip'])h.el(id).value=id==='daGrip'?1:7;
  h.click('daCheck');assert.match(h.el('body').textContent,/All moves fit/);
  assert.equal(h.el('rcFact').textContent,fact);
  h.click('daMachine');assert.ok(!h.el('machine').hidden);
});
test('Changing the hub clock resimulates the same parcel and dispatches, checks the new profile and restores the source',()=>{
  const h=page(false,{location:{hash:'#motion'}}),t=k=>h.el(k).textContent;
  h.click('rcBefore');
  h.click('rcRewind');
  const parcel=t('rcParcel'),before=t('rcCounts'),source=t('rcContext');
  h.click('rcLimits');
  h.el('daSpeed').value=.7;h.click('daFit');assert.match(t('error'),/again/);
  h.el('daSpeed').value=1;h.click('daFit');
  assert.equal(t('error'),'');
  assert.equal(h.el('rcFitBand').hidden,false);
  assert.match(t('rcFitNote'),/4,001 → 3,998/);
  assert.match(t('rcContext'),/MAD at 0.614/);
  assert.equal(t('rcParcel'),parcel);
  h.click('rcLimits');assert.match(t('body'),/All moves fit/);h.click('close');
  h.click('rcM2');h.frame(0);for(let i=0;i<25;i++)h.frame(80);
  assert.match(t('rcFact'),/11.318 s/);
  h.click('rcUndoFit');assert.equal(t('rcCounts'),before);
  assert.equal(t('rcContext'),source);assert.equal(t('rcParcel'),parcel);
  assert.match(t('rcLimits'),/above limits/);
});
test('Cardboard resistance can reverse the ranking of the two stronger gearboxes',()=>{
  const time=(gear,resistance)=>M.simulate({mass:45,gear,resistance}).summary.duration;
  assert.ok(time(21,.06)<time(30,.06));
  assert.ok(time(21,.08)>time(30,.08));
  const run=M.simulate();
  assert.equal(run.summary.followerOnlyMs,1538);
  assert.ok(run.frames.some(f=>!f.boxes[0].direct&&f.boxes[0].v>.7));
});
