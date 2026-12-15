#!/usr/bin/env node
// Compare a shift locally. Only the selected export goes to standard output.
// Manifest, changes and report exports can contain every imported reference.
// Keep them private. The default comparison emits aggregate results only.
'use strict';

const fs=require('node:fs');
class ShiftError extends Error{}
const presets=['parcel','orders','returns','wholesale'];
const formats=['summary','plan','manifest','changes','report'];
const help=`Parcel Shift | single-shift comparison

  node tools/shift.js [parcel|orders|returns|wholesale]
    [--plan FILE.json] [--manifest FILE.csv]
    [--export summary|plan|manifest|changes|report]

Defaults are parcel and summary. A supplied plan replaces the preset.
Supply - in place of one input file to read standard input.
Without --manifest, the plan generates synthetic demand.

  summary   JSON comparison with gained and lost counts. Times are in ms.
  plan      Validated baseline settings as editable JSON
  manifest  CSV arrivals in shift order
  changes   CSV from the paired comparison
  report    Full comparison as JSON

Both runs must pass the independent check before any export.
If grouped is true, transfer times use grouped carton profiles.
Manifest, changes and report may include private references.

  node tools/shift.js orders --export plan > plan.json
  node tools/shift.js --plan plan.json --manifest arrivals.csv
`;

function argumentsFor(argv){
  const args={};
  for(let i=0;i<argv.length;i++){
    const flag=argv[i];
    if(i===0&&presets.includes(flag)){args.preset=flag;continue;}
    if(!['--plan','--manifest','--export'].includes(flag))
      throw new ShiftError('Unknown preset or option. Run node tools/shift.js --help.');
    const key=flag.slice(2);
    if(Object.hasOwn(args,key))throw new ShiftError('Use each option only once.');
    const value=argv[++i];
    if(!value||value.startsWith('--'))throw new ShiftError('Supply a value after each option.');
    args[key]=value;
  }
  if(args.plan==='-'&&args.manifest==='-')throw new ShiftError('Use standard input for one file only.');
  if(args.export&&!formats.includes(args.export))throw new ShiftError('Unknown export. Run node tools/shift.js --help.');
  return args;
}

// File system and JSON parser errors may contain paths or input text.
// Give a fixed diagnostic for each stage without propagating those details.
function attempt(message,fn){
  try{return fn();}catch{throw new ShiftError(message);}
}
function read(path,kind){
  return attempt('Cannot read the '+kind+' input.',()=>fs.readFileSync(path==='-'?0:path,'utf8'));
}
function json(value,spaces=2){return JSON.stringify(value,null,spaces)+'\n';}
function execute(argv){
  if(argv.length===1&&['--help','-h'].includes(argv[0]))return help;
  const {preset='parcel',plan:path,manifest,export:format='summary'}=argumentsFor(argv);
  const S=require('../kit/shift.js'),I=require('../kit/shift-input.js'),K=require('../kit/shift-check.js');
  let plan,rows;
  if(path){
    const source=read(path,'plan');
    plan=attempt('The plan must contain valid JSON.',()=>JSON.parse(source.replace(/^\uFEFF/,'')));
    if(!plan||typeof plan!=='object'||Array.isArray(plan))throw new ShiftError('The plan must be a JSON object.');
  }else plan=S.defaults(preset);
  if(manifest){
    const source=read(manifest,'manifest');
    rows=attempt('Invalid shift CSV. Check the header, rows and shift length.',()=>I.parse(source,plan.minutes));
  }
  const result=attempt('Cannot compare shifts. Check the plan and arrival limits.',()=>S.compare(plan,rows));
  const {base,trial,choice,options,gained,lost}=result;
  for(const run of [base,trial]){
    const invalid='Independent shift check failed. No data exported.';
    if(attempt(invalid,()=>K.check(run).ok)!==true)throw new ShiftError(invalid);
  }
  return attempt('Unable to prepare the requested export.',()=>{
    switch(format){
      case 'plan':return json(base.plan);
      case 'manifest':return I.stringify(base.rows,base.plan.minutes);
      case 'changes':return S.changes(result);
      case 'report':return json(result,0);
      case 'summary':return json({checked:true,demand:manifest?'manifest':'synthetic',grouped:base.grouped,
        base:base.summary,trial:trial.summary,
        choice:choice.label,gained:gained.length,lost:lost.length,
        options:options.map(o=>({label:o.label,eligible:o.eligible,onTime:o.summary.onTime,
          completed:o.summary.completed,gained:o.gained,lost:o.lost}))});
    }
  });
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch(error){
    const message=error instanceof ShiftError?error.message:'Unexpected shift error. No output produced.';
    process.stderr.write('Parcel Shift | '+message+'\n');
    process.exitCode=1;
  }
}
module.exports={execute};
