#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const P=require('../kit/physics.js'),C=require('../kit/cell.js');
const I=require('../kit/cell-input.js'),U=require('../kit/unload.js');

const help=`Parcel Shift | test a powered unloader

  node tools/unload.js --example > SETTINGS.json
  node tools/unload.js --screen > SCREEN.csv
  node tools/unload.js --holdout > HOLDOUT.csv
  node tools/unload.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
  node tools/unload.js --demo
  node tools/unload.js --verify

SETTINGS.json contains physics, plan and unloader. Use whole milliseconds
for plan times, a parcel count for queueLimit and a whole percentage for goal.
The example and both CSVs are synthetic. Keep local inputs and results private.

Use distinct days and schedules for screening and testing. Give each pair
anonymous IDs and both deadlines in elapsed seconds with up to three decimals.
Keep each day together in ready order. The front carton comes first in AA,
AB, BA or BB.

day,pair,ready_s,due_front_s,due_rear_s,order

Each study reruns the roller solver. Check status even if the command succeeds.
A blocked study cannot establish capacity. A pass applies only to the modeled
conditions. --verify compares the recomputed study with the published example.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
const settings=()=>({physics:P.example(),plan:C.example(),unloader:U.example()});
const screen=()=>I.sample(1,8),holdout=()=>I.sample(9,24);
function run(input,first,second){
  const keys=['physics','plan','unloader'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
     !keys.every(k=>Object.hasOwn(input,k)))throw Error('Expected physics, plan and unloader settings.');
  // Validate every section before running the solver. A saved pass cannot
  // replace a new simulation of the supplied carton and controller settings.
  const physics=P.normalize(input.physics),plan=C.normalize(input.plan),unloader=U.normalize(input.unloader);
  return U.study(P.run(physics),plan,unloader,first,second);
}
function execute(args){
  if(!args.length||args.length===1&&['--help','-h'].includes(args[0]))return help;
  if(args.length===4&&args[0]==='--run'){
    const input=JSON.parse(read(args[1],1000000));
    return run(input,I.parse(read(args[2],16000003)),I.parse(read(args[3],16000003)));
  }
  if(args.length!==1)throw Error('Invalid arguments.');
  switch(args[0]){
    case '--example':return settings();
    case '--screen':return I.csv(screen());
    case '--holdout':return I.csv(holdout());
    case '--demo':return run(settings(),screen(),holdout());
    case '--verify':{
      const expected=require('../examples/unload.json');
      const result=JSON.parse(JSON.stringify(run(settings(),screen(),holdout())));
      if(!isDeepStrictEqual(result,expected))throw Error('Unloader verification failed.');
      return 'Powered unloader example matches a complete rerun.\n';
    }
    default:throw Error('Invalid arguments.');
  }
}
if(require.main===module){
  try{
    const result=execute(process.argv.slice(2));
    process.stdout.write(typeof result==='string'?result:JSON.stringify(result,null,2)+'\n');
  }catch{
    // Paths, excerpts from settings and CSV diagnostics may identify a site.
    process.stderr.write('Parcel Shift | Unloader command failed. No report produced. Check inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
