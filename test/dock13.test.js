'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {incident,recovery,international,dock}=require('../main.js');
const {page}=require('./browser9.js');
const report=recovery.run(international.demo());
const pair=incident.explain(report,'extra');
const before=dock.create(pair.before),after=dock.create(pair.after);

test('The hub camera follows one original ID through local floor IDs and the connection cutoff',()=>{
  assert.equal(pair.id,764);
  const events=pair.before.p.floor.filter(e=>e.hub==='MAD');
  assert.ok(events.every((e,i)=>e.id===764&&e.localId===events[0].localId&&e.at>=(events[i-1]?.at||0)));
  assert.equal(events.at(-1).type,'handoff');
  assert.equal(events.at(-1).at,before.ready);
  assert.equal(before.ready-before.cutoff,2660);
  assert.deepEqual(before.runs,after.runs);
  assert.match(before.sample(before.cutoff).action,/Processing · sort.*Cutoff passed/);
  assert.equal(before.sample(before.cutoff).x,before.runs[1].to);
  assert.equal(before.sample(before.ready).x,before.runs[2].to);
  const scan=events.find(e=>e.type==='start'&&e.station==='scan');
  assert.equal(before.sample(scan.at+900).scan,.5);
  assert.equal(before.sample(scan.at+1800).scan,null);
  assert.equal(before.sample(scan.at+scan.duration).x,before.sample(scan.at).x);
  assert.equal(before.sample(scan.at+scan.duration+500).action,'Moving to sort');
  assert.ok(!report.best.result.parcels.some(p=>p.floor));
});

test('There is support throughout transfer and the parcel only moves with a departing truck when loaded',()=>{
  const gate=after.sample(after.ready).x;
  for(const clip of [before,after]){
    const g=clip.guide;
    let prev=clip.sample(clip.start);
    for(let u=1;u<=g.length;u++){
      const t=g.toTime(u),p=clip.sample(t);
      assert.ok(p.present&&t>=prev.at);
      assert.ok(Math.abs(p.x-prev.x)<.00191);
      assert.ok(Math.abs(p.truck-prev.truck)<=.0012);
      assert.ok(Math.abs(p.bridge-prev.bridge)<=.003);
      if(p.at<clip.departure)assert.equal(p.truck,0);
      if(p.at<=clip.cutoff||clip===before)assert.equal(p.transfer,0);
      if(p.transfer>0&&p.transfer<1)assert.equal(p.bridge,1);
      if(p.truck>0){
        assert.equal(p.bridge,0);
        assert.ok(Math.abs((clip===before?gate:5.735+p.truck)-p.x)<1e-10);
      }
      if(t>prev.at+1)assert.deepEqual([p.x,p.scan,p.bridge,p.truck],[prev.x,prev.scan,prev.bridge,prev.truck]);
      prev=p;
    }
    assert.equal(prev.truck,1.44);
    assert.equal(prev.at,clip.end);
  }
  assert.equal(after.sample(after.cutoff).x,gate);
  assert.equal(after.sample(after.cutoff+2400).transfer,.5);
  assert.equal(after.sample(after.departure).transfer,1);
});

test('Pausing and reverse seeks reproduce the same poses, including inside long waits',()=>{
  for(const clip of [before,after]){
    const g=clip.guide;
    const frames=[...clip.marks,clip.ready-1,clip.cutoff+1360,clip.departure-1001,clip.departure+550].map(t=>clip.sample(t));
    for(const f of frames.reverse()){
      assert.deepEqual(clip.sample(g.toTime(g.toPosition(f.at))),f);
      assert.deepEqual(clip.sample(f.at),f);
    }
  }
});

test('Absent bookings, refusals and insufficient loading time never teleport a box on board',()=>{
  for(const ms of [0,200,4799]){
    const c=dock.create({...pair.after,departAt:after.cutoff+ms});
    assert.equal(c.unresolved,true);
    assert.equal(c.sample(c.end).x,c.sample(c.ready).x);
    assert.equal(c.sample(c.end).truck,0);
  }
  for(const floor of [[],[{type:'offer',hub:'MAD',at:1},{type:'refuse',hub:'MAD',at:1}]]){
    const c=dock.create({p:{end:1,hub:'MAD',floor},hub:'MAD',at:[1,undefined,undefined,1],loaded:false});
    assert.equal(c.sample(1).present,false);
    assert.equal(c.guide.toTime(0),1);
  }
});

function motionPage(){
  return page(false,{location:{hash:'#motion'},setTimeout(fn,ms){if(ms<1000)fn();return 1;}});
}
test('Production controls keep the hub clock, seek, pause, half speed and final stop in sync',()=>{
  const h=motionPage(),t=id=>h.el(id).textContent;
  assert.equal(h.el('rcTrack').getAttribute('aria-pressed'),'true');
  assert.equal(h.el('rcAfter').getAttribute('aria-pressed'),'true');
  assert.equal(t('rcMoment'),'08:59:43.637');
  h.change('rcRate','0.5');
  h.click('rcPlay');h.frame(0);h.frame(60);
  assert.equal(t('rcMoment'),'08:59:43.667');
  h.click('rcPlay');h.frame(3600000);
  assert.equal(t('rcMoment'),'08:59:43.667');
  h.change('rcRate','1');h.click('rcPlay');h.frame(8000);h.frame(30);
  assert.equal(t('rcMoment'),'08:59:43.697');
  const seek=t=>{h.el('rcScrub').value=after.guide.toPosition(t);h.el('rcScrub').oninput();};
  h.change('rcRate','guide');seek(after.cutoff+2400);
  assert.equal(t('rcMoment'),'09:20:02.400');
  assert.match(t('rcNote'),/Loading/);
  h.click('rcPlay');h.frame(0);
  for(let k=0;k<90;k++)h.frame(80);
  assert.equal(t('rcPlay'),'Replay');
  assert.match(t('rcFact'),/44\.6 min before deadline/);
  assert.equal(t('rcMoment'),'09:35:02.400');
  h.frame(4000000);
  assert.equal(t('rcMoment'),'09:35:02.400');
  h.click('rcRewind');h.click('rcBefore');h.click('rcM2');h.frame(0);
  for(let k=0;k<25;k++)h.frame(80);
  assert.equal(t('rcMoment'),'09:00:00.000');
  assert.match(t('rcFact'),/2\.660 s/);
  assert.match(t('rcNote'),/Processing · sort/);
  assert.equal(t('error'),'');
});
