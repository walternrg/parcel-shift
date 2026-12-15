#!/usr/bin/env node
// Stress the same handling quote with two retrieval allowances. Each run
// compares eight plans. A failed queue trial leaves the original four eligible.
'use strict';
const C=require('../kit/cart.js'),P=require('../kit/purchase.js');
const {isDeepStrictEqual:same}=require('node:util');
const first=992001,count=24;

function verdict(runs,key){
  const best={},advantages=[];
  for(const run of runs){
    const {best:id,advantage}=run[key];
    const winner=id??'none';
    best[winner]=(best[winner]||0)+1;
    if(advantage!==null)advantages.push(advantage);
  }
  return {best,unavailable:runs.length-advantages.length,advantageCents:advantages.length?
    {min:Math.min(...advantages),max:Math.max(...advantages)}:null};
}
function summarize(runs){
  const plans={};
  for(const id of P.allIds){
    const rows=runs.map(r=>r.metrics[id]);
    const sum=k=>rows.reduce((n,x)=>n+x[k],0);
    plans[id]={onTime:sum('onTime'),late:sum('late'),unfinished:sum('unfinished'),
      peakOutside:Math.max(...rows.map(x=>x.peakOutside)),
      overLimit:runs.filter(r=>!r.decision.plans[id].fits).length};
  }
  // Compare purchasing verdicts, not just plan IDs. A queue change can win
  // within either group while the decision to buy stays unchanged.
  const changed=runs.filter(({original:a,decision:b})=>a.advantage!==null&&b.advantage!==null&&
    (a.advantage>0)!==(b.advantage>0));
  return {shifts:runs.length,checks:runs.reduce((n,r)=>n+r.checks,0),plans,
    original:verdict(runs,'original'),expanded:verdict(runs,'decision'),
    changedPurchaseVerdicts:changed.length,
    noDeadlineOrderFits:runs.filter(r=>P.dueIds.every(id=>!r.decision.plans[id].fits)).length};
}
function study(n=count){
  if(!Number.isInteger(n)||n<1||n>count)throw RangeError('Use a prefix of 1 to 24 shifts.');
  const plan=C.example(),offer={kind:'handling',target:1.25};
  const seeds=[plan.seed,...Array.from({length:n},(_,i)=>first+i)];
  const queues=[3,4].map(extra=>({extra,setup:0,perShift:0}));
  const results=queues.map(queue=>seeds.map(seed=>P.run({plan:{...plan,seed},offer,queue})));
  for(const [i,a] of results[0].entries()){
    const b=results[1][i];
    if(a.checks!==8||b.checks!==8||!same(a.original,b.original)||
       P.ids.some(id=>!same(a.metrics[id],b.metrics[id])))
      throw Error('Changing retrieval time altered a fixed comparison for seed '+seeds[i]+'.');
  }
  const example=results[0][0];
  const [busy,...additional]=seeds.map(seed=>P.run({plan:{...plan,volume:2050,seed},offer,queue:queues[0]}));
  return {exampleSeed:plan.seed,firstSeed:first,lastSeed:first+n-1,
    plan,cart:example.cart,offer:example.offer,cost:example.cost,
    busy:{volume:2050,queue:queues[0],example:summarize([busy]),holdout:summarize(additional)},
    scenarios:results.map(([demo,...runs],i)=>({
      queue:queues[i],example:summarize([demo]),holdout:summarize(runs)
    }))};
}
if(require.main===module){
  if(process.argv.length>2){
    process.stderr.write('Run node tools/queue-purchase-study.js without arguments.\n');
    process.exitCode=1;
  }else process.stdout.write(JSON.stringify(study(),null,2)+'\n');
}
module.exports=Object.freeze({study});
