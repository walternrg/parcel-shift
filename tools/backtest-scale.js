#!/usr/bin/env node
// Synthetic correctness check at the CSV batch limit. The model generates
// its own observations. This cannot measure accuracy at a warehouse.
'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const B=require('../kit/backtest.js'),C=require('../kit/cart.js'),I=require('../kit/replay-input.js');
const count=100,volume=2500,firstSeed=995001;
const seconds=t=>t==null?'OPEN':String(t/1000);
const elapsed=(start,end)=>Math.round(end-start);

function check(report,expected,inject){
  const verdict=n=>n?'mismatch':'within';
  const failures=n=>n?['wrong']:[];
  assert.equal(report.status,verdict(inject));
  assert.deepEqual(report.failures,failures(inject));
  assert.deepEqual(report.gaps,[]);
  assert.deepEqual([report.checks,report.days.length,report.queueDays,report.missedOverMs,report.falseOverMs],
    [count,count,count,0,0]);
  function outcomes(s,m,{onTime,late,unfinished},n){
    const items=onTime+late+unfinished;
    assert.deepEqual([s.items,s.scored,s.modelOnTime,s.observedOnTime,s.paired],
      [items,items,onTime,onTime-n,onTime+late-n]);
    assert.deepEqual([s.wrong,s.falseOnTime,s.falseComplete,s.falseOpen,s.falseMiss,s.unknownBay,s.unknownIntake],
      [n,n,n,0,0,0,0]);
    assert.deepEqual(m,[[onTime-n,0,n],[0,late,0],[0,0,unfinished]]);
  }
  const sums={onTime:0,late:0,unfinished:0};
  report.days.forEach((day,i)=>{
    const n=i===count-1?inject:0,q=day.queue;
    assert.equal(day.status,verdict(n));
    assert.deepEqual(day.failures,failures(n));
    outcomes(day.summary,day.matrix,expected[i],n);
    assert.deepEqual([day.times.p95Ms,day.times.maeMs,day.times.biasMs],[0,0,0]);
    assert.deepEqual(q.model,q.observed);
    assert.deepEqual([q.maxUnder,q.maxOver,q.missedOverflow,q.falseOverflow],[0,0,false,false]);
    for(const k of Object.keys(sums))sums[k]+=expected[i][k];
  });
  outcomes(report.total,report.matrix,sums,inject);
  assert.equal(report.total.scored,count*volume);
}

function study(){
  const start=performance.now(),cfg=B.example();
  cfg.plan.volume=volume;
  Object.assign(cfg.limits,{minShifts:count,maxWrongBps:0,maxP95s:0,maxQueueError:0});
  const arrivals=[],observations=[],expected=[];
  let exact,changed;
  for(let i=0;i<count;i++){
    const shift='S'+(i+1),r=C.run({...cfg.plan,seed:firstSeed+i},undefined,cfg.cart);
    const {rows,items}=r.floor;
    assert.equal(rows.length,volume);
    expected.push(r.summary);
    const csv=I.templates([{shift,rows}],cfg.plan.minutes).manifest;
    arrivals.push(i===0?csv:csv.slice(csv.indexOf('\n')+1));
    // References recur across shifts. Reverse observation order within each
    // shift so identity depends on the (shift, ref) join, never line number.
    observations.push(rows.map(({ref,due},j)=>{
      const intake=items[j].visits[0]?.entered,bay=r.items[j].end;
      const prefix=[shift,ref,seconds(intake)].join(',')+',',line=prefix+seconds(bay)+'\n';
      if(i===count-1&&!exact&&intake!=null&&bay!==null&&bay<=due){
        exact=line;changed=prefix+'OPEN\n';
      }
      return line;
    }).reverse().join(''));
  }
  const manifest=arrivals.join(''),observed=I.observationHeader+'\n'+observations.join('');
  assert.ok(exact&&observed.indexOf(exact)>=0&&observed.indexOf(exact)===observed.lastIndexOf(exact));
  const injected=observed.replace(exact,changed),generated=performance.now();
  const baseline=B.run(cfg,manifest,observed),first=performance.now();
  check(baseline,expected,0);
  const restart=performance.now(),trial=B.run(cfg,manifest,injected),second=performance.now();
  check(trial,expected,1);
  assert.deepEqual(baseline.days.slice(0,-1),trial.days.slice(0,-1));
  assert.deepEqual(baseline.settings,trial.settings);
  return {synthetic:true,shifts:count,itemsPerShift:volume,itemsPerPass:count*volume,firstSeed,lastSeed:firstSeed+count-1,
    manifestSha256:createHash('sha256').update(manifest).digest('hex'),
    baseline:{status:baseline.status,counts:baseline.total},
    injected:{status:trial.status,counts:trial.total,shift:count,failures:trial.failures},
    wallMs:{generate:elapsed(start,generated),baseline:elapsed(generated,first),injected:elapsed(restart,second),
      total:elapsed(start,performance.now())},maxRSSKiB:process.resourceUsage().maxRSS,node:process.version};
}
if(require.main===module)process.stdout.write(JSON.stringify(study(),null,2)+'\n');
module.exports=Object.freeze({study});
