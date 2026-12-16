#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const U=require('../kit/unload.js'),R=require('../kit/receiver.js');

const help=`Parcel Shift | test a downstream receiver

  node tools/receiver.js --example > SETTINGS.json
  node tools/receiver.js --screen > SCREEN.csv
  node tools/receiver.js --holdout > HOLDOUT.csv
  node tools/receiver.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
  node tools/receiver.js --incident > INCIDENT.json
  node tools/receiver.js --demo
  node tools/receiver.js --verify

SETTINGS.json contains physics, plan, unloader and receiver. Use whole
milliseconds for times in the settings. Receiver slots include reserved
and in-service pairs. The intake queue limit counts cartons. wearAfter is
the number of pairs using the initial grip before the change to muB.

Supply separate days and schedules for screening and testing. Use anonymous
codes, one row per pair in ready order. Times in the CSVs are elapsed
seconds with up to three decimal places. Order is AA, AB, BA or BB.
day,pair,ready_s,due_front_s,due_rear_s,order

Reports rerun the roller physics, station policy and transfer checks.
Check model.status first. A ready model allows a forecast. Read failed
and failedDays for each configuration to see whether it met the limits.
--incident compares the current and expanded layouts on synthetic day
D862 with arrivals 15 minutes late and slow roller timings. It includes
the before and after pair ledgers. --verify compares a full rerun to
the saved example. Keep local inputs and results private.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
const settings=()=>({physics:P.example(),plan:C.example(),unloader:U.example(),receiver:R.example()});
const screen=()=>I.sample(1,8),holdout=()=>I.sample(9,24);
function run(input,first,second,incident=false){
  const keys=['physics','plan','unloader','receiver'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
     !keys.every(k=>Object.hasOwn(input,k)))throw Error('Expected physics, plan, unloader and receiver settings.');
  // A stored speed, break trigger or capacity verdict cannot replace a rerun.
  const physics=P.normalize(input.physics),plan=C.normalize(input.plan),unloader=U.normalize(input.unloader);
  const receiver=R.normalize(input.receiver,plan,unloader);
  const report=P.run(physics),cell=C.study(report,plan,first,second);
  const model=R.setup(report,cell,unloader,receiver);
  if(model.status!=='ready')return {model};
  if(incident)return {model,...R.replay(model,I.sample(862,1)[0],plan.drift,'slow','expanded')};
  return {model,screen:R.batch(model,first),test:R.batch(model,second)};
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
    case '--incident':return run(settings(),screen(),holdout(),true);
    case '--demo':return run(settings(),screen(),holdout());
    case '--verify':{
      const expected=require('../examples/receiver.json');
      const result=JSON.parse(JSON.stringify(run(settings(),screen(),holdout())));
      if(result.model.status!=='ready'||!isDeepStrictEqual(result,expected))throw Error('Receiver verification failed.');
      return 'Downstream receiver example matches a complete rerun.\n';
    }
    default:throw Error('Invalid arguments.');
  }
}
if(require.main===module){
  try{
    const result=execute(process.argv.slice(2));
    process.stdout.write(typeof result==='string'?result:JSON.stringify(result,null,2)+'\n');
  }catch{
    // Local paths, parser excerpts and pair IDs may identify the site.
    process.stderr.write('Parcel Shift | Receiver command failed. No report produced. Check inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
