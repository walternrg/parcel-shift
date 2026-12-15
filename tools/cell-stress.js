#!/usr/bin/env node
// Reproduce the extended synthetic challenge without importing actual shifts.
// The plan and trigger stay fixed even when a new day fails.
'use strict';
const {isDeepStrictEqual}=require('node:util');
const C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
function challenge(r,start,count,unload){
  const p={...r.plan,unload},trigger=r.stress.trigger;
  let runs=0,passed=0,late=0,unfinished=0,peak=0,worst=null;
  const failures=[];
  for(let n=start;n<start+count;n++){
    const day=I.sample(n,1)[0],misses=[];
    for(const offset of [-p.drift,0,p.drift]){
      const d=C.shift(day,offset);
      for(const key of ['slow','nominal']){
        const times=r.timing[key],stop=C.idleStop(d,p,times,trigger);
        const {summary:x}=C.trace(d,p,times,stop);
        runs++;late+=x.late;unfinished+=x.unfinished;
        const point={n,id:d.id,offset,key,stop,...x};
        if(!worst||x.peak>peak||x.peak===peak&&x.late>worst.late){peak=x.peak;worst=point;}
        if(!x.pass)misses.push(point);else passed++;
      }
    }
    if(misses.length)failures.push({n,misses});
  }
  return {start,count,unload,trigger,runs,passed,late,unfinished,peak,worst,failures};
}
function run(){
  const r=C.study(require('../examples/physics.json'));
  if(!isDeepStrictEqual(r,require('../examples/cell.json')))throw Error('Rebuild the station example first.');
  const first=challenge(r,33,1000,r.plan.unload);
  // Probe quarter-second changes on failed days only, then replay the
  // whole cohort and a second untouched block at the locked setting.
  const probes=[];
  let unload=r.plan.unload;
  for(;unload>250&&first.failures.length;){
    unload-=250;
    const failed=first.failures.map(({n})=>challenge(r,n,1,unload)).filter(x=>x.failures.length);
    probes.push({unload,failed:failed.map(x=>x.start)});
    if(!failed.length)break;
  }
  const replay=challenge(r,33,1000,unload),second=challenge(r,1033,1000,unload);
  return {version:1,first,probes,replay,second};
}
if(require.main===module){
  const result=run();
  if(process.argv[2]==='--verify'){
    if(!isDeepStrictEqual(result,require('../examples/cell-stress.json')))throw Error('Extended challenge changed.');
    console.log('Extended transfer challenge matches all saved outcomes.');
  }else console.log(JSON.stringify(result));
}
module.exports={run,challenge};
