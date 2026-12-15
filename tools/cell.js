#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');

const help=`Parcel Shift | plan a two-carton transfer station

  node tools/cell.js --example > SETTINGS.json
  node tools/cell.js --screen > SCREEN.csv
  node tools/cell.js --holdout > HOLDOUT.csv
  node tools/cell.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
  node tools/cell.js --demo
  node tools/cell.js --verify

SETTINGS.json contains physics and plan. Use the roller settings from
tools/physics.js, whole milliseconds for plan times, parcels for queueLimit
and an integer percentage for goal. Each run recomputes the roller study.

Use anonymous codes, one row per pair in ready order within each day.
Use elapsed seconds with up to three decimal places in both CSVs.
day,pair,ready_s,due_front_s,due_rear_s,order

Order is AA, AB, BA or BB. The first letter identifies the front carton.
Screen days choose the stop time. Holdout days test that same choice.
Use separate days with distinct IDs and schedules. The sample CSVs are
synthetic. Keep your inputs and reports private.

Read status even on a successful command. A physics-blocked result means
no speed qualified for shift planning. A passed result applies only to
the modeled conditions. --verify compares a full rerun to the saved example.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
const settings=()=>({physics:P.example(),plan:C.example()});
const screen=()=>I.sample(1,8),holdout=()=>I.sample(9,24);
function run(input,first,second){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||
     !Object.hasOwn(input,'physics')||!Object.hasOwn(input,'plan'))
    throw Error('Expected physics and plan settings.');
  const plan=C.normalize(input.plan);
  // Never accept a cached pass or a supplied cycle time from a settings file.
  return C.study(P.run(P.normalize(input.physics)),plan,first,second);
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
      const expected=require('../examples/cell.json');
      const result=JSON.parse(JSON.stringify(run(settings(),screen(),holdout())));
      if(result.status==='physics-blocked'||!isDeepStrictEqual(result,expected))
        throw Error('Cell verification failed.');
      return 'Transfer station example matches a complete rerun.\n';
    }
    default:throw Error('Invalid arguments.');
  }
}
if(require.main===module){
  try{
    const result=execute(process.argv.slice(2));
    process.stdout.write(typeof result==='string'?result:JSON.stringify(result,null,2)+'\n');
  }catch{
    // Parser diagnostics and paths can contain details from local manifests.
    process.stderr.write('Parcel Shift | Transfer station command failed. No report produced. Check inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
