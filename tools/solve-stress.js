#!/usr/bin/env node
// Freeze the exact screening winner. This command can reject it. No
// subsequent test result ever changes its controls, capacity or ranking.
'use strict';
const Z=require('../kit/solve.js'),I=require('../kit/cell-input.js'),cli=require('./solve.js');
const {isDeepStrictEqual}=require('node:util');
function run(){
  const saved=cli.execute(['--demo']);
  if(!isDeepStrictEqual(saved,require('../examples/solve.json'))||saved.status!=='passed')
    throw Error('Check the reference study before extending it.');
  const {model,policy,choice}=saved,blocks=[];
  for(let start=12177;start<15177;start+=100){
    const x=Z.check(model,policy,choice,I.sample(start,100));
    blocks.push({start,...x});
  }
  function total(key){
    const rows=blocks.map(x=>x[key]);
    const out={};
    for(const k of ['runs','failed','failedDays','space','reserve','service','cutoff','break','blockedMs','overMs','late','onTime','unfinished'])
      out[k]=rows.reduce((n,x)=>n+x[k],0);
    out.peak=Math.max(...rows.map(x=>x.peak));
    out.worstBps=Math.min(...rows.map(x=>x.worstBps));
    out.witness=rows.slice().sort((a,b)=>b.failed-a.failed||b.peak-a.peak)[0].worst;
    return out;
  }
  const before=total('before'),after=total('after');
  const sum=k=>blocks.reduce((a,b)=>a+b[k],0);
  const overview={before,after,gained:sum('gained'),lost:sum('lost'),regressions:sum('regressions'),maxLost:Math.max(...blocks.map(x=>x.maxLost))};
  if(before.onTime+overview.gained-overview.lost!==after.onTime||after.runs!==before.runs)
    throw Error('Extended comparison failed.');
  return {version:1,model,policy,choice,start:12177,days:3000,overview,
    blocks:blocks.map(({start,before:a,after:b,gained,lost,regressions})=>({start,before:a.failed,after:b.failed,
      missedBefore:a.late,missedAfter:b.late,peakBefore:a.peak,peakAfter:b.peak,gained,lost,regressions}))};
}
if(require.main===module){
  const out=run();
  if(process.argv[2]==='--verify'){
    if(!isDeepStrictEqual(out,require('../examples/solve-stress.json')))throw Error('Extended results changed.');
    console.log('All 3,000 additional shifts match.');
  }else console.log(JSON.stringify(out));
}
module.exports={run};
