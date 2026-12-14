'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const I=require('../kit/international.js');
const N=require('../kit/network.js');
const fixture=require('../examples/international.json');
const {scenario,study}=require('../tools/recovery-benchmark.js');

test('the international example is portable, independent and includes coordinates for every modeled hub',()=>{
  const network=I.demo();
  assert.deepEqual(network,fixture);
  assert.deepEqual(I.settings(),{upstream:'West',connection:'Early'});
  const places=I.hubs();
  assert.deepEqual(places.map(h=>h.id),network.hubs.map(h=>h.id));
  assert.equal(new Set(places.map(h=>h.id)).size,11);
  for(const h of places){
    assert(Number.isFinite(h.lat)&&Math.abs(h.lat)<=90);
    assert(Number.isFinite(h.lon)&&Math.abs(h.lon)<=180);
    assert.equal(h.name,network.hubs.find(s=>s.id===h.id).name);
  }
  assert.deepEqual(new Set(network.services.map(s=>s.priority)),new Set([0,1,2]));
  network.legs[0].delay=0;
  network.hubs[0].project.stations[0].x=8;
  places[0].lat=0;
  assert.deepEqual(I.demo(),fixture);
  assert.notEqual(I.hubs()[0].lat,0);
  const ctx=vm.createContext({});
  vm.runInContext(readFileSync(require.resolve('../kit/international.js'),'utf8'),ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.ShiftInternational.demo())),fixture);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.ShiftInternational.hubs())),I.hubs());
});

test('one late inbound wave misses an overnight cutoff after sorting, without changing arrival demand',()=>{
  const current=I.demo(),normal=I.demo();
  normal.legs.find(t=>t.id==='West').delay=0;
  const x=N.compare(normal,current);
  assert.equal(x.reference.totals.onTime,4040);
  assert.deepEqual([x.gained,x.lost],[0,337]);
  assert(x.proposal.hubs.every(h=>h.arrivals>0&&h.handed===h.arrivals));
  assert.equal(x.proposal.hubs.find(h=>h.id==='MAD').arrivals,3760);
  const r=N.run(current,{traceId:764});
  const trip=r.legs.find(t=>t.id==='Early'),p=r.parcels[763];
  const midnight=Date.parse('2026-02-17T00:00:00Z')-Date.parse(current.start);
  assert(p.start<midnight&&p.end>midnight);
  const event=type=>p.trace.find(e=>e.event===type&&e.hub==='MAD');
  assert(event('intake').at<trip.closeMs);
  assert.equal(event('ready').at-trip.closeMs,2660);
  assert.equal(event('booked').leg,'Late');
  assert.equal(p.end-p.due,2122414);
});

test('a hold near the threshold changes the last leg of a four-hop service',()=>{
  const check=minutes=>{
    const r=N.run(scenario(minutes),{traceId:1978});
    const p=r.parcels[1977],close=r.legs.find(t=>t.id==='North').closeMs;
    return [p.trace.filter(e=>e.event==='booked').map(e=>e.leg),
      p.trace.find(e=>e.event==='ready'&&e.hub==='BCN').at-close,p.status];
  };
  assert.deepEqual(check(0),[['East','Gulf','Early','North'],-1653144,'onTime']);
  assert.deepEqual(check(15),[['East','Gulf','Early','NorthLater'],3544,'late']);
  assert.deepEqual(check(10)[2],'onTime');
  const lost=N.compare(scenario(10),scenario(11));
  assert.equal(lost.lost,1);
  assert.equal(lost.gained,22);
});

test('the independent plan and hold checks agree with frozen original, deadline and trace hashes',()=>{
  const report=study();
  assert.deepEqual(report,require('../results/recovery.json'));
  assert.equal(report.fixedChoice,'extra');
  assert.deepEqual(report.holds[9],[10,220,0,2460]);
  assert.deepEqual(report.holds[10],[11,242,1,2694]);
  assert.deepEqual(report.holds[14],[15,330,193,1374]);
});
