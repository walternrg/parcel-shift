'use strict';
// Join a frozen scenario to independent outcomes by original ID. The model
// never receives observed outcomes. Only aggregate scores leave this command.
const fs = require('node:fs');
const N = require('../kit/network.js');
const header = 'id,service,kind,start_ms,promise_ms,status,hub,event_ms';
const states = ['onTime','late','noConnection','refused','unfinished','closed'];
const complete = status => status==='onTime'||status==='late';
function score(serviceIndex) {
  return {serviceIndex, count:0, predictedOnTime:0, observedOnTime:0, falseOnTime:0,
    missedOnTime:0, wrongStatus:0, wrongTerminalHub:0, timing:[],
    transitions:states.map(()=>states.map(()=>0))};
}
function add(s,p,status,hub,at) {
  s.count++;
  if(p.status==='onTime')s.predictedOnTime++;
  if(status==='onTime')s.observedOnTime++;
  if(p.status==='onTime'&&status!=='onTime')s.falseOnTime++;
  if(p.status!=='onTime'&&status==='onTime')s.missedOnTime++;
  if(p.status!==status)s.wrongStatus++;
  if(p.hub!==hub)s.wrongTerminalHub++;
  if(complete(p.status)&&complete(status))s.timing.push(Math.abs(p.end-at));
  s.transitions[states.indexOf(status)][states.indexOf(p.status)]++;
}
function summarize(s) {
  const {timing,...counts}=s;
  timing.sort((a,b)=>a-b);
  return {...counts,matchedFinalHandoffs:timing.length,
    meanAbsoluteErrorMs:timing.length?timing.reduce((a,b)=>a+b,0)/timing.length:null,
    p95AbsoluteErrorMs:timing.length?timing[Math.ceil(.95*timing.length)-1]:null};
}
function evaluate(input,text) {
  const cfg=N.normalize(input);
  if(!cfg.services.every(s=>s.feed))throw Error('Supply recorded arrivals for every service. Use a fixed feed.');
  const lookup=new Map(cfg.services.map((s,i)=>[s.id,{path:s.route,stats:score(i+1)}]));
  const {parcels}=N.run(cfg),totals=score(null),seen=new Set();
  if(typeof text!=='string'||text.length>16000000)throw Error('Use a CSV up to 16 million characters.');
  const rows=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/,100003);
  if(rows.at(-1)==='')rows.pop();
  if(rows[0]!==header)throw Error('Expected the exact eight columns '+header+'.');
  if(rows.length!==parcels.length+1)throw Error('Supply one observation for every original parcel.');
  const whole=str=>/^(0|[1-9][0-9]*)$/.test(str)&&Number.isSafeInteger(Number(str));
  for(let i=1;i<rows.length;i++){
    const cols=rows[i].split(',',9);
    const [id,service,kind,start,promise,status,hub,stamp]=cols;
    const fail=reason=>{throw Error('Line '+(i+1)+' '+reason+'.');};
    if(cols.length!==8||![id,start,promise,stamp].every(whole))fail('needs eight plain fields and integer IDs and times');
    const p=parcels[Number(id)-1],at=Number(stamp);
    if(!p||seen.has(p.id))fail('has an unknown or repeated ID');
    seen.add(p.id);
    if(p.service!==service||p.kind!==kind||p.start!==Number(start)||p.due!==Number(promise))fail('does not match the fixed manifest');
    const {path,stats}=lookup.get(service);
    if(!states.includes(status)||!path.includes(hub)||at<p.start)fail('has an invalid outcome, hub or time');
    if(complete(status)&&(hub!==path.at(-1)||(at<=p.due)!==(status==='onTime')))fail('conflicts with the final hub or deadline');
    if(status==='noConnection'&&hub===path.at(-1))fail('records a missed connection at the final hub');
    add(totals,p,status,hub,at);add(stats,p,status,hub,at);
  }
  return {statusOrder:states,transitionRows:'observed',transitionColumns:'predicted',
    totals:summarize(totals),services:Array.from(lookup.values(),s=>summarize(s.stats))};
}
function read(path,limit){
  if(fs.statSync(path).size>limit)throw Error('Input file exceeds its size limit.');
  return fs.readFileSync(path,'utf8').replace(/^\uFEFF/,'');
}
if(require.main===module){
  try{
    if(process.argv.length!==4)throw Error('Usage: node tools/validate-network.js scenario.json observed.csv');
    const data=JSON.parse(read(process.argv[2],64000000));
    const observations=read(process.argv[3],16000000);
    console.log(JSON.stringify(evaluate(data,observations),null,2));
  }catch(e){
    console.error(e instanceof SyntaxError?'Use valid scenario JSON.':e.code?'Unable to read an input file.':e.message);
    process.exitCode=1;
  }
}
module.exports={evaluate};
