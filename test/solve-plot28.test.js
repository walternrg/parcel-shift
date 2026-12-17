'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {plot}=require('../kit/solve-plot.js');
const day={pairs:[0,0,1000,1000,2000,3000,4000,4500].map(at=>({at}))};
const a={cutoff:4000,queueLimit:4,stationStops:[{at:2000,ms:500},{at:1700,ms:500},{at:3000,ms:1200}],
  stops:[{at:0,ms:500},{at:3000,ms:2}],breakMs:200};
const b={...a,queueLimit:6,stationStops:[],stops:[{at:1000,ms:100}]};
const before={rows:[0,1000,2000,3000,4000,5000,6000,7000].map(start=>({start})),summary:{peak:4,stop:1500}};
const after={rows:[0,500,1000,1500,2000,3500,4000,5000].map(start=>({start})),summary:{peak:2,stop:2500}};
const draw=t=>plot(day,a,b,before,after,t);
test('Exact queue traces account for simultaneous releases and intake events through cutoff',()=>{
  const svg=draw(2000);
  assert.match(svg,/Current 4 of 4/);
  assert.match(svg,/Plan 0 of 6/);
  assert.match(svg,/Limit 4</);assert.match(svg,/Limit 6</);
  // After second one, all remaining arrivals on the baseline arrive
  // exactly when an older pair starts, so there must be no extra steps.
  assert.match(svg,/d="M108 118.333333H236.5V78.666667H622" fill="none" stroke="#b74a20"/);
  assert.match(svg,/d="M108 118.333333H172.25V158H236.5V118.333333H300.75V158H493.5V118.333333H557.75V158H622" fill="none" stroke="#006f65"/);
  assert.match(svg,/M365 33V163M365 216V296/);
  for(const t of [0,499,500,999,1000,1500,2000,3000,3500,3999,4000]){
    for(const [k,x] of [['Current',before],['Plan',after]]){
      const n=2*day.pairs.filter((p,i)=>p.at<=t&&t<x.rows[i].start).length;
      assert.ok(draw(t).includes(k+' '+n+' of'));
    }
  }
});
test('Downtime tracks merge overlapping incidents, clip late restarts and preserve short stops',()=>{
  const initial=structuredClone([day,a,b,before,after]),svg=draw(2000);
  assert.match(svg,/Loader 2 \(active\), Receiver 2, Break 1/);
  assert.match(svg,/x="326.45" y="218.5" width="102.8"/);
  assert.match(svg,/x="493.5" y="218.5" width="128.5"/);
  assert.match(svg,/x="493.5" y="246.5" width="0.257"/);
  assert.match(svg,/M493.5 246v8/);
  assert.match(svg,/x="236.5" y="256.5" width="12.85"/);
  assert.match(draw(1700),/Loader 2 \(active\)/);
  assert.match(draw(2500),/Loader 2, Receiver 2/);
  assert.match(draw(4000),/Loader 2, Receiver 2/);
  assert.deepEqual([day,a,b,before,after],initial);
});
test('Single-ledger replay and original jam windows have no fictional second outcome',()=>{
  const c={...a,stops:undefined,jamAt:1000,jamMs:500};
  const one=plot(day,c,c,before,before,1000);
  assert.match(one,/Receiver 1 \(active\)/);
  assert.doesNotMatch(one,/#006f65|Plan |plan below/);
  const zero=plot(day,{...c,stops:[]},a,before,after,1000);
  assert.match(zero,/Receiver 0/);
  assert.equal(zero.match(/Limit 4</g).length,1);
  for(const t of [-1,NaN,Infinity,4001])assert.throws(()=>draw(t),RangeError);
  assert.throws(()=>plot(day,a,{...b,cutoff:1},before,after,0),RangeError);
  assert.throws(()=>plot(day,{...a,queueLimit:'<script>'},b,before,after,0),RangeError);
});
test('Offline browser and Node draw the same complete shift while seeking in both directions',()=>{
  const root={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/solve-plot.js'),'utf8'),root);
  for(const t of [2000,4000,1999,0,2000]){
    const svg=root.ShiftSolvePlot.plot(day,a,b,before,after,t);
    assert.equal(svg,draw(t));
    assert.doesNotMatch(svg,/NaN|Infinity|undefined|<script|onclick=/);
  }
  const hours={...a,cutoff:28800000};
  const svg=plot(day,hours,hours,before,after,28800000);
  assert.match(svg,/>8:00</);
  assert.match(svg,/>0:00</);
});
