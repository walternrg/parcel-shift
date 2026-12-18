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
  node tools/solve.js --protected-example > SETTINGS.json
  node tools/solve.js --protected-holdout > HOLDOUT.csv
  node tools/solve.js --protected-demo
  node tools/solve.js --verify-protected
  node tools/solve.js --changes SETTINGS.json SCREEN.csv HOLDOUT.csv REPORT.json > CHANGES.csv

For a deadline-protected search use --protected-example and
--protected-holdout with the same --screen, --run and --verify-report
commands. A single newly missed carton vetoes a protected candidate.
Set referenceCost to the price of the extra break rule or -1 to exclude
it. --verify-protected checks the published protected example.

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

--changes first verifies the entire saved --run report. With a selected
plan it exports just one incident per stage, preferring a case with the
most new misses under the choice, then the same hardware without the
extra break rule, then the choice's worst case. Only cartons whose
on-time outcome differs from the original in either comparison appear.
An empty selection produces a header only. Times use milliseconds.
Control columns are empty for plans without the extra break rule.
Import day and pair IDs as text. Check study_status before acting.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
const settings=(policy=Z.example())=>({physics:P.example(),plan:C.example(),unloader:U.example(),receiver:R.example(),policy});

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
function changes(report,screen,holdout){
  const {model,policy,choice,status}=report;
  if(!choice)throw Error('A comparison requires a selected plan.');
  const audit=require('../kit/promise-audit.js'),control=choice.gate?Z.controlPlan(choice,policy):null;
  const output=['stage,study_status,day,case,offset_ms,rollers,receiver_stops_ms,loader_stops_ms,receiver_pad_ms,loader_pad_ms,'+
    'pair,side,due_ms,limit_ms,before_ms,control_ms,after_ms,control_kind,kind,late_by_ms,delta_ms'];
  for(const [key,days] of [['screen',screen],['test',holdout]]){
    const stage=report[key];
    const info=stage.witness?.info??stage.control?.witness?.info??stage.after.worst.info;
    const raw=days.find(day=>day.id===info.id);
    const chosen=Z.replay(model,policy,raw,info,choice);
    const other=control?Z.replay(model,policy,raw,info,control):null;
    const changed=new Set();
    for(const row of other?[chosen,other]:[chosen]){
      const checked=audit.inspect(row.day,row.before,row.after,row.a.cutoff);
      if(checked.gained!==row.gained||checked.lost!==row.lost)throw Error('Promise counts differ.');
      for(const x of checked.changes)changed.add(x.pair+'/'+x.side);
    }
    // Identifiers have already passed manifest validation. Case fields
    // come from the fresh simulation, never the caller's report text.
    const incident=[key,status,info.id,info.name,info.offset,info.key,info.recv.join('|'),info.feed.join('|'),
      info.receiverPad,info.loaderPad];
    for(const [i,pair] of chosen.day.pairs.entries())for(const side of ['front','rear']){
      if(!changed.has(pair.id+'/'+side))continue;
      const due=pair[side],limit=Math.min(due,chosen.a.cutoff);
      const before=chosen.before.rows[i].exit,after=chosen.after.rows[i].exit;
      const ref=other?.after.rows[i].exit;
      const outcome=t=>before<=limit?(t<=limit?'kept':'lost'):(t<=limit?'gained':'missed');
      output.push([...incident,pair.id,side,due,limit,before,ref??'',after,other?outcome(ref):'',outcome(after),
        Math.max(0,after-limit),after-before].join(','));
    }
  }
  return output.join('\n')+'\n';
}
function execute(args){
  const [action,config,first,second,saved]=args;
  if(!args.length||args.length===1&&['--help','-h'].includes(action))return help;
  if(action==='--run'||action==='--verify-report'||action==='--changes'){
    const check=action!=='--run';
    if(args.length!==(check?5:4))throw Error('Invalid arguments.');
    const expected=check?JSON.parse(read(saved,64000000)):null;
    const screen=I.parse(read(first,16000003)),holdout=I.parse(read(second,16000003));
    // Bind the complete workload, including orders that do not affect a peak
    // or deadline. Hash canonical rows before any scenario transformations.
    const manifests={screen:digest(screen),holdout:digest(holdout)};
    const result={...run(JSON.parse(read(config,1000000)),screen,holdout),manifests};
    if(!check)return result;
    const message=verify(result,expected);
    return action==='--changes'?changes(result,screen,holdout):message;
  }
  if(args.length!==1)throw Error('Invalid arguments.');
  switch(action){
    case '--example':return settings();
    case '--protected-example':return settings(Z.protectedPolicy());
    case '--screen':return I.csv(Z.screen());
    case '--holdout':return I.csv(Z.holdout());
    case '--protected-holdout':return I.csv(Z.protectedHoldout());
    case '--demo':return run(settings(),Z.screen(),Z.holdout());
    case '--protected-demo':return run(settings(Z.protectedPolicy()),Z.screen(),Z.protectedHoldout());
    case '--verify-protected':{
      const result=execute(['--protected-demo']);
      if(result.model.status!=='ready')throw Error('Example model blocked.');
      return verify(result,require('../examples/protect.json'));
    }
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
