'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {evaluate}=require('../tools/validate-network.js');
const N=require('../kit/network.js');
const data=require('../examples/pilot.json');
const observed=readFileSync(join(__dirname,'../examples/pilot-observations.csv'),'utf8');
test('equal counts conceal two wrong decisions with a fixed manifest',()=>{
  const r=evaluate(data,observed),s=r.totals;
  assert.deepEqual([s.count,s.predictedOnTime,s.observedOnTime,s.falseOnTime,s.missedOnTime,s.wrongStatus],[4,2,2,1,1,2]);
  assert.equal(s.matchedFinalHandoffs,4);
  assert.deepEqual(s.transitions.slice(0,2).map(row=>row.slice(0,2)),[[1,1],[1,1]]);
  assert.equal(s.p95AbsoluteErrorMs,863757);
  assert.equal(r.services[0].serviceIndex,1);
  assert(!JSON.stringify(r).includes('Next'));
});
test('network scoring joins by original ID, rejects extra columns and contradictions',()=>{
  const [header,...rows]=observed.trim().split('\n');
  assert.deepEqual(evaluate(data,'\uFEFF'+[header,...rows.reverse()].join('\r\n')),evaluate(data,observed));
  for(const patch of ['1,Next','9,Next','2,Other'])assert.throws(()=>evaluate(data,observed.replace('2,Next',patch)));
  for(const patch of ['late,Origin,300','onTime,Depot,4525000','late,Depot,4525000,x','missing,Depot,5000','onTime,Origin,5000'])
    assert.throws(()=>evaluate(data,observed.replace('late,Depot,4525000',patch)));
  assert.throws(()=>evaluate(data,observed.replace('status','address')));
  assert.throws(()=>evaluate(data,observed.trim().split('\n').slice(0,-1).join('\n')));
  assert.throws(()=>evaluate(N.demo(),observed),/fixed feed/);
});
test('unmatched final times remain null when no observation completes',()=>{
  const actual=N.csv(N.run(data));
  const same=evaluate(data,actual);
  assert.equal(same.totals.wrongStatus,0);assert.equal(same.totals.meanAbsoluteErrorMs,0);
  const none=evaluate(data,actual.replaceAll(/(onTime|late),Depot/g,'noConnection,Origin')).totals;
  assert.equal(none.matchedFinalHandoffs,0);
  assert.equal(none.meanAbsoluteErrorMs,null);assert.equal(none.p95AbsoluteErrorMs,null);
  assert.equal(none.wrongTerminalHub,4);
});
