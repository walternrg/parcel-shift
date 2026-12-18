#!/usr/bin/env node
// Once the screening decision is locked, test exactly that choice. No
// search, pricing changes or re-ranking in the additional 3,000 shifts.
'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const {availableParallelism}=require('node:os');
const {isDeepStrictEqual}=require('node:util');
const I=require('../kit/cell-input.js'),Z=require('../kit/solve.js');
const first=15225,size=100,count=30;
const starts=Array.from({length:count},(_,i)=>first+i*size);

function locked(saved){
  if(saved?.status!=='passed'||saved.policy?.protectDeadlines!==true||!saved.choice||
     saved.model?.status!=='ready'||saved.trainingDays!==9||saved.testDays!==48||
     ![saved.screen,saved.test].every(x=>x?.after?.failed===0&&x.lost===0))
    throw Error('First reproduce the passing protected example.');
  const {model,policy,choice}=saved;
  return {model,policy,choice};
}

function block({model,policy,choice},start){
  const days=I.sample(start,size);
  if(days.length!==size||!days.every((d,i)=>d.id==='D'+(start+i)&&d.pairs.length===1000))
    throw Error('Unexpected synthetic day range.');
  return {start,...Z.check(model,policy,choice,days)};
}

const valid=n=>Number.isSafeInteger(n)&&n>=0;
const sum=(rows,key)=>rows.reduce((n,x)=>n+x[key],0);
const metrics=['gained','lost','regressions','harmedCases'];
function comparison(rows){
  const result=Object.fromEntries(metrics.map(k=>[k,sum(rows,k)]));
  return {...result,maxLost:Math.max(...rows.map(x=>x.maxLost))};
}
function totals(rows){
  const keys=['runs','failed','failedDays','space','reserve','service','cutoff','break','promise','blockedMs','overMs','late','onTime','unfinished'];
  const out=Object.fromEntries(keys.map(k=>[k,sum(rows,k)]));
  if(!Object.values(out).every(valid))throw Error('Invalid shift totals.');
  out.peak=Math.max(...rows.map(x=>x.peak));
  out.worstBps=Math.min(...rows.map(x=>x.worstBps));
  out.witness=rows.slice().sort((a,b)=>b.failed-a.failed||b.peak-a.peak)[0].worst;
  return out;
}

function aggregate(frozen,results){
  const rows=results.slice().sort((a,b)=>a.start-b.start);
  if(rows.length!==count||rows.some((x,i)=>x.start!==starts[i]))
    throw Error('Expected one result per 100-day block.');
  const hasControl=rows[0].control!==null;
  for(const x of rows){
    const {before:a,after:b}=x;
    if((x.control!==null)!==hasControl||!valid(a.runs)||a.runs<size||a.runs!==b.runs||
       a.promise!==0||b.promise!==x.harmedCases||b.promise>b.failed||a.onTime+x.gained-x.lost!==b.onTime||[a,b].some(s=>s.failedDays>size||s.failed>s.runs||
       s.failedDays>s.failed||s.onTime+s.late+s.unfinished!==2000*s.runs))
      throw Error('Extended comparison failed.');
    for(const d of hasControl?[x,x.control]:[x]){
      if(!metrics.concat('maxLost').every(k=>valid(d[k]))||d.regressions>d.harmedCases||
         d.harmedCases>a.runs||d.harmedCases>d.lost||d.maxLost>2000||d.maxLost>d.lost||
         d.lost>d.harmedCases*d.maxLost||d.lost>a.onTime||d.gained>a.late+a.unfinished)
        throw Error('Invalid promise counts.');
    }
  }
  const overview={before:totals(rows.map(x=>x.before)),after:totals(rows.map(x=>x.after)),
    ...comparison(rows),control:hasControl?comparison(rows.map(x=>x.control)):null};
  for(const [total,cases] of [[overview,rows],[overview.control,rows.map(x=>x.control)]]){
    if(total)total.witness=cases.find(x=>x.maxLost===total.maxLost).witness??null;
  }
  return {version:1,...frozen,start:first,days:size*count,overview,
    blocks:rows.map(({start,before:a,after:b,gained,lost,regressions,harmedCases,maxLost,control})=>({
      start,before:a.failed,after:b.failed,missedBefore:a.late,missedAfter:b.late,
      peakBefore:a.peak,peakAfter:b.peak,gained,lost,regressions,harmedCases,maxLost,
      control:control&&comparison([control])}))};
}

async function run(){
  const frozen=locked(require('../examples/protect.json'));
  const n=Math.min(4,availableParallelism()),pool=[];
  try{
    const jobs=Array.from({length:n},(_,i)=>new Promise((resolve,reject)=>{
      const slice=starts.filter((_,j)=>j%n===i);
      const job=new Worker(__filename,{workerData:{frozen,slice}});
      pool.push(job);
      let payload;
      job.once('message',message=>{payload=message;});
      job.once('error',reject);
      job.once('exit',code=>{
        if(code||!payload)reject(Error('Incomplete protected shift challenge.'));
        else resolve(payload);
      });
    }));
    return aggregate(frozen,(await Promise.all(jobs)).flat());
  }finally{
    await Promise.all(pool.map(job=>job.terminate()));
  }
}
if(require.main===module){
  if(!isMainThread){
    const {frozen,slice}=workerData;
    parentPort.postMessage(slice.map(start=>block(frozen,start)));
  }else{
    const args=process.argv.slice(2);
    if(args.length&&!(args.length===1&&args[0]==='--verify'))throw Error('Use --verify or no arguments.');
    run().then(result=>{
      if(args.length){
        if(!isDeepStrictEqual(result,require('../examples/protect-stress.json')))
          throw Error('Extended protected results changed.');
        console.log('All 3,000 additional protected shifts match.');
      }else console.log(JSON.stringify(result));
    }).catch(e=>{console.error(e.message);process.exitCode=1;});
  }
}
module.exports=Object.freeze({run,aggregate,locked});
