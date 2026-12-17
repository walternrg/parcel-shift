#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const {createHash}=require('node:crypto');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const U=require('../kit/unload.js'),R=require('../kit/receiver.js'),Z=require('../kit/solve.js');

const help=`Parcel Shift | find failures and compare fixes for a paired line

  node tools/solve.js --example > SETTINGS.json
  node tools/solve.js --screen > SCREEN.csv
  node tools/solve.js --holdout > HOLDOUT.csv
  node tools/solve.js --run SETTINGS.json SCREEN.csv HOLDOUT.csv > REPORT.json
  node tools/solve.js --verify-report SETTINGS.json SCREEN.csv HOLDOUT.csv REPORT.json
  node tools/solve.js --demo
  node tools/solve.js --verify

SETTINGS.json contains physics, plan, unloader, receiver and policy.
Replace the synthetic assumptions and example costs with site inputs.
Use whole milliseconds for plan, receiver and loader times. Receiver and
floor positions hold pairs. The intake limit and reserve count cartons.
Budget and costs are whole US dollars. Use -1 to exclude a quoted action.

Supply separate screening and holdout shifts. Keep days together in
ready order, with anonymous day and pair IDs. CSV times are seconds from
opening with up to three decimals. Use AA, AB, BA or BB for pair order.

day,pair,ready_s,due_front_s,due_rear_s,order

--run recalculates the physical checks and searches the supplied options.
Check the report status and the separate test before using a candidate.
A blocked model provides no recommendation. Keep local files private.
The report includes a SHA-256 hash of each canonical CSV in manifests.
Equivalent formatting shares a hash. Changing a promise changes the hash.

--verify checks the published synthetic example. --verify-report repeats
the study from your settings and both CSVs and compares the full result
with the saved report. A match verifies reproducibility only. It does
not establish feasibility or measured performance.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
const settings=()=>({physics:P.example(),plan:C.example(),unloader:U.example(),receiver:R.example(),policy:Z.example()});

function run(input,screen,holdout){
  const keys=['physics','plan','unloader','receiver','policy'];
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
     !keys.every(k=>Object.hasOwn(input,k)))throw Error('Expected all five settings sections.');
  // Rebuild the model and its timings from settings on every path.
  const physics=P.normalize(input.physics),plan=C.normalize(input.plan),unloader=U.normalize(input.unloader);
  const receiver=R.normalize(input.receiver,plan,unloader),policy=Z.normalize(input.policy);
  const report=P.run(physics),cell=C.study(report,plan,screen,holdout);
  const model=R.setup(report,cell,unloader,receiver);
  if(model.status!=='ready')return {model,status:model.status};
  return Z.run(model,policy,screen,holdout);
}

const digest=days=>createHash('sha256').update(I.csv(days),'utf8').digest('hex');

function verify(result,expected){
  // Compare the JSON representation that a caller actually receives.
  if(!isDeepStrictEqual(JSON.parse(JSON.stringify(result)),expected))
    throw Error('Report differs from the recomputed study.');
  return 'Saved report matches a complete rerun. Check the reported decision separately.\n';
}
function execute(args){
  const [action,config,first,second,saved]=args;
  if(!args.length||args.length===1&&['--help','-h'].includes(action))return help;
  if(action==='--run'||action==='--verify-report'){
    const check=action==='--verify-report';
    if(args.length!==(check?5:4))throw Error('Invalid arguments.');
    const expected=check?JSON.parse(read(saved,64000000)):null;
    const screen=I.parse(read(first,16000003)),holdout=I.parse(read(second,16000003));
    // Bind the complete workload, including orders that do not affect a peak
    // or deadline. Hash canonical rows before any scenario transformations.
    const manifests={screen:digest(screen),holdout:digest(holdout)};
    const result={...run(JSON.parse(read(config,1000000)),screen,holdout),manifests};
    return check?verify(result,expected):result;
  }
  if(args.length!==1)throw Error('Invalid arguments.');
  switch(action){
    case '--example':return settings();
    case '--screen':return I.csv(Z.screen());
    case '--holdout':return I.csv(Z.holdout());
    case '--demo':return run(settings(),Z.screen(),Z.holdout());
    case '--verify':{
      const result=run(settings(),Z.screen(),Z.holdout());
      if(result.model.status!=='ready')throw Error('Example model blocked.');
      return verify(result,require('../examples/solve.json'));
    }
    default:throw Error('Invalid arguments.');
  }
}
if(require.main===module){
  try{
    const result=execute(process.argv.slice(2));
    process.stdout.write(typeof result==='string'?result:JSON.stringify(result,null,2)+'\n');
  }catch{
    // Never print local paths, manifest IDs, parser excerpts or report data.
    process.stderr.write('Parcel Shift | Study failed or report did not match. No report produced. Check inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute,run});
