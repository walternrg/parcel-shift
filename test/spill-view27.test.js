'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {simulate}=require('../kit/spill.js');
const {frame,plot}=require('../kit/spill-view.js');
const cfg={cutoff:90000,goal:95,queueLimit:2,load:1000,reset:1000,trigger:60000,latest:70000,
  breakMs:5000,times:{AA:2000,AB:2000,BA:2000,BB:2000},fresh:2000,worn:3000,wearAfter:1,
  slots:1,service:5000,jamAt:8000,jamMs:12000};
const day={pairs:[0,6000,7000,8000].map((at,i)=>({id:'P'+i,at,order:'AB',front:90000,rear:90000}))};
const run=simulate(day,cfg),other=simulate(day,{...cfg,slots:3});
const sample=t=>frame(day,cfg,run,t);

test('Replay shows blocked rollers, paused processing and atomic release into a full receiver',()=>{
  assert.equal(sample(0).station,'Loading · P0');
  assert.equal(sample(1000).station,'Rolling · P0');
  assert.equal(sample(3000).station,'Transferring · P0');
  assert.equal(sample(5000).station,'Reset');
  assert.equal(sample(6000).waiting,0);
  assert.equal(sample(7999).receiver,'Processing · P0');
  assert.equal(sample(8000).down,true);
  assert.deepEqual(sample(9000),{waiting:4,occupied:1,blocked:true,down:true,exited:0,
    station:'Blocked · P1',receiver:'Paused · P0'});
  assert.equal(sample(20000).down,false);
  assert.equal(sample(20000).blocked,true);
  assert.deepEqual(sample(22000),{waiting:4,occupied:1,blocked:false,down:false,exited:2,
    station:'Transferring · P1',receiver:'Idle'});
  assert.equal(sample(60000).station,'Break');
  assert.equal(sample(65000).station,'Idle');
  assert.equal(sample(cfg.cutoff).exited,8);
  for(const t of [-1,NaN,Infinity,cfg.cutoff+1])assert.throws(()=>sample(t),RangeError);
  const stopped={...cfg,jamAt:0};
  assert.equal(frame(day,stopped,simulate(day,stopped),5000).receiver,'Stopped · P0 queued');
});

test('Ledger states agree with direct half-open interval counts at every transition',()=>{
  for(const r of [run,other]){
    const events=new Set([cfg.jamAt,cfg.jamAt+cfg.jamMs,...day.pairs.map(p=>p.at),
      ...r.rows.flatMap(row=>Object.values(row).filter(Number.isInteger))]);
    for(const t of events)for(const at of [t,t-1]){
      if(at<0)continue;
      const f=frame(day,cfg,r,at);
      assert.equal(f.waiting,2*day.pairs.filter((p,i)=>p.at<=at&&at<r.rows[i].start).length);
      assert.equal(f.exited,2*r.rows.filter(p=>p.exit<=at).length);
      assert.equal(f.occupied,r.rows.filter(p=>p.reserve<=at&&at<p.exit).length);
      assert.equal(f.blocked,r.rows.some(p=>p.stationary<=at&&at<p.reserve));
    }
  }
});

test('The two SVG steps preserve tied admissions, distinct release times and exact cursor values',()=>{
  const svg=plot(day,cfg,run,other,15000);
  assert.match(svg,/role="img" aria-label="Waiting cartons at 0:00:15. Original 4, revised 2, limit 2/);
  const curves=[...svg.matchAll(/<path d="([^"]+)" stroke="(#b84b19|#007369)"/g)].map(x=>x[1]);
  assert.equal(curves.length,2);
  // No false step for the simultaneous admission at second 6. The first
  // two increases are identical. The third pair starts at second 26 vs 13.
  for(const d of curves)assert.match(d,/^M68 157H107\.744V98H113\.422V39H/);
  assert.match(curves[0],/H215\.622V98/);
  assert.match(curves[1],/H141\.811V98/);
  assert.doesNotMatch(svg,/NaN|Infinity|undefined|<script|onclick=/);
  const root={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/spill-view.js'),'utf8'),root);
  assert.equal(root.ShiftSpillView.plot(day,cfg,run,other,15000),svg);
  const clear={...cfg,queueLimit:0,jamMs:0},r=simulate(day,clear);
  assert.match(plot(day,clear,r,r,90000),/No receiver stop/);
});

test('Incident focus includes the recovery, restores full-shift context and rewinds exactly',()=>{
  const m=60000,c={...cfg,jamAt:200*m,jamMs:4*m,cutoff:480*m};
  const late={pairs:day.pairs.map(p=>({...p,at:p.at+200*m}))};
  const r=simulate(late,c),draw=t=>plot(late,c,r,r,t);
  const center=draw(201*m);
  assert.match(center,/Showing 3:15:00 to 4:00:00/);
  assert.match(draw(236*m),/Showing 3:15:00 to 4:00:00/);
  assert.match(draw(c.cutoff),/Showing 0:00:00 to 8:00:00/);
  assert.equal(draw(201*m),center);
});
