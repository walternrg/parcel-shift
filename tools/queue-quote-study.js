#!/usr/bin/env node
// Select plans on the example only. Stress the same commitments on later
// demand, including shifts on which a fixed plan needs too much space.
'use strict';
const P=require('../kit/purchase.js'),C=require('../kit/cart.js');
const {measure}=require('../kit/outside-queue.js');
const first=993001,count=24,extras=[3,3.25,4];

function select({alternative,purchase,best,advantage}){
  if(!alternative||!purchase)throw Error('The example needs a fitting pair.');
  return {alternative,purchase,best,advantage};
}

// A positive advantage means equipment costs less over the configured
// horizon. Never substitute a different layout or policy on a difficult day.
function fixed({alternative,purchase},runs){
  const result={alternative,purchase,positive:0,negative:0,tied:0,unavailable:0,advantage:null};
  const values=[];
  for(const {decision:{plans}} of runs){
    const a=plans[alternative],b=plans[purchase];
    if(!a.fits||!b.fits){result.unavailable++;continue;}
    const value=a.total-b.total;
    result[value>0?'positive':value<0?'negative':'tied']++;
    values.push(value);
  }
  if(values.length)result.advantage={min:Math.min(...values),max:Math.max(...values)};
  return result;
}

function summarize(runs){
  const plans={};
  for(const id of Object.keys(runs[0].metrics)){
    const rows=runs.map(r=>r.metrics[id]);
    const sum=k=>rows.reduce((n,m)=>n+m[k],0);
    const peakOutside=Math.max(...rows.map(m=>m.peakOutside));
    plans[id]={onTime:sum('onTime'),late:sum('late'),unfinished:sum('unfinished'),peakOutside,
      peakSeed:runs[rows.findIndex(m=>m.peakOutside===peakOutside)].plan.seed,
      fits:runs.filter(r=>r.decision.plans[id].fits).length};
  }
  return plans;
}

// Replay the sample with the largest peak across the two commitments.
// Elapsed time above the limit can span several separate intervals.
function replay({alternative,purchase},plans,runs){
  const a=plans[alternative],b=plans[purchase];
  const seed=(a.peakOutside>=b.peakOutside?a:b).peakSeed;
  const {plan,offer,queue,cart,cost,metrics}=runs.find(r=>r.plan.seed===seed);
  const {base,trial,gained,lost}=P.pair({plan,offer,queue,cart,cost},alternative,purchase);
  function trace(id,ledger){
    const {peak,peakAt,firstOver,lastOver,overMs,excess}=measure(ledger,cost.space);
    if(peak!==metrics[id].peakOutside||ledger.summary.onTime!==metrics[id].onTime)
      throw Error('Replay does not match the fixed plan for seed '+seed+'.');
    return {id,peak,peakAt,firstOver,lastOver,overMs,excess};
  }
  return {seed,alternative:trace(alternative,base),purchase:trace(purchase,trial),
    gained:gained.length,lost:lost.length};
}

function study(n=count){
  if(!Number.isInteger(n)||n<1||n>count)throw RangeError('Use a prefix of 1 to 24 shifts.');
  const plan=C.example(),offer={kind:'handling',target:1.25,distance:5};
  const run=(extra,seed)=>P.run({plan:{...plan,seed},offer,queue:{extra,setup:0,perShift:0}});
  const examples=extras.map(extra=>run(extra,plan.seed));
  const choices=examples.map(r=>select(r.decision));
  const {original,cost}=examples[0];
  const fifo={example:select(original)};
  let checks=examples.reduce((s,r)=>s+r.checks,0);
  const scenarios=extras.map((extra,i)=>{
    const runs=Array.from({length:n},(_,j)=>run(extra,first+j));
    checks+=runs.reduce((s,r)=>s+r.checks,0);
    if(!i)fifo.holdout=fixed(fifo.example,runs);
    const holdout={plans:summarize(runs),selected:fixed(choices[i],runs)};
    // What if a site commits assuming 3 s and retrieval actually takes longer?
    if(i)holdout.committedAt3s=fixed(choices[0],runs);
    holdout.peakReplay=replay(choices[0],holdout.plans,runs);
    return {extra,example:choices[i],holdout};
  });
  return {exampleSeed:plan.seed,firstSeed:first,lastSeed:first+n-1,holdoutShifts:n,
    checks,replayChecks:2*scenarios.length,offer,cost,fifo,scenarios};
}

if(require.main===module){
  if(process.argv.length>2){
    process.stderr.write('Run node tools/queue-quote-study.js without arguments.\n');
    process.exitCode=1;
  }else process.stdout.write(JSON.stringify(study(),null,2)+'\n');
}
module.exports=Object.freeze({study});
