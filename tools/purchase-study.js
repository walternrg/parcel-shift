#!/usr/bin/env node
// Two offers and one timing stress test, or one private JSON input.
'use strict';
const fs=require('node:fs');
const P=require('../kit/purchase.js'),C=require('../kit/cart.js');
const first=992001,count=24;
const offers=[{kind:'dispatch',target:10},{kind:'handling',target:1.25},{kind:'handling',target:1.5}];
const help=`Parcel Shift | equipment purchase comparison

  node tools/purchase-study.js
  node tools/purchase-study.js --input FILE.json

Without arguments, check two offers and one slower transfer on the example
and 24 more synthetic shifts. With --input, use a single settings object.
Use - for stdin.
Optional keys are plan (complete shift), rows (anonymous arrivals), cart,
offer, cost and queue. Supply queue.extra in seconds to compare both orders.
Money is in integer cents. Output contains aggregate results.
See docs/PURCHASE-STUDY17.md for examples.
`;

function range(values){
  return values.length?{min:Math.min(...values),max:Math.max(...values)}:null;
}
function summarize(runs,reference){
  const plans={},best={keep:0,route:0,equipment:0,both:0,none:0};
  for(const id of P.ids){
    const rows=runs.map(r=>r.metrics[id]);
    const sum=k=>rows.reduce((n,x)=>n+x[k],0);
    plans[id]={onTime:sum('onTime'),late:sum('late'),unfinished:sum('unfinished'),
      gained:sum('gained'),lost:sum('lost'),peakOutside:Math.max(...rows.map(x=>x.peakOutside)),
      fits:runs.filter(r=>r.decision.plans[id].fits).length};
  }
  const purchase={positive:0,negative:0,tied:0,unavailable:0,oppositeToExample:0,gained:0,lost:0};
  const advantages=[],thresholds=[];
  for(const {decision:d,comparison,metrics} of runs){
    best[d.best??'none']++;
    if(d.advantage===null){purchase.unavailable++;continue;}
    if(metrics[d.alternative].onTime+comparison.gained-comparison.lost!==metrics[d.purchase].onTime)
      throw Error('Unbalanced purchase comparison.');
    purchase.gained+=comparison.gained;
    purchase.lost+=comparison.lost;
    purchase[d.advantage>0?'positive':d.advantage<0?'negative':'tied']++;
    if(reference!==null&&Math.sign(d.advantage)*Math.sign(reference)===-1)purchase.oppositeToExample++;
    advantages.push(d.advantage);
    thresholds.push(d.maxPrice);
  }
  purchase.advantage=range(advantages);
  purchase.maxPrice=range(thresholds);
  return {shifts:runs.length,plans,best,purchase};
}
function study(n=count){
  if(!Number.isInteger(n)||n<1||n>count)throw RangeError('Use a prefix of 1 to 24 shifts.');
  const plan=C.example();
  const scenarios=offers.map(offer=>{
    const example=P.run({plan,offer});
    const runs=Array.from({length:n},(_,i)=>P.run({plan:{...plan,seed:first+i},offer}));
    return {offer:example.offer,example,holdout:summarize(runs,example.decision.advantage)};
  });
  return {firstSeed:first,lastSeed:first+n-1,exampleSeed:plan.seed,scenarios};
}

function execute(args){
  if(args.length===1&&['--help','-h'].includes(args[0]))return help;
  if(!args.length)return JSON.stringify(study(),null,2)+'\n';
  if(args.length!==2||args[0]!=='--input'||!args[1]||args[1].startsWith('--'))
    throw Error('Use --input with one settings file.');
  const text=fs.readFileSync(args[1]==='-'?0:args[1],'utf8');
  const data=JSON.parse(text.replace(/^\uFEFF/,''));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Supply a JSON settings object.');
  return JSON.stringify(P.run(data),null,2)+'\n';
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch{
    // Keep file paths and malformed private records out of terminal logs.
    process.stderr.write('Parcel Shift | No report produced. Check the inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({study,execute});
