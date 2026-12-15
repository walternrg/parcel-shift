#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const A=require('../kit/appointment.js'),R=require('../kit/quote-risk.js'),I=require('../kit/replay-input.js');
const help=`Parcel Shift | test earlier arrival appointments

  node tools/appointment.js --example > SETTINGS.json
  node tools/appointment.js --run [--confirmed] SETTINGS.json FIRST.csv [SECOND.csv] > REPORT.json
  node tools/appointment.js --demo
  node tools/appointment.js --verify
  node tools/appointment.js --extended
  node tools/appointment.js --verify-extended

Use elapsed seconds for the arrival window [from, to). Include arrivals at
from and exclude arrivals at to. Use minutes for maxAdvance, step and slip.
If maxAdvance is positive, use --confirmed only after the site confirms
that every arrival in the window can move earlier by up to maxAdvance
minutes in both samples. Set maxAdvance and slip to 0 to keep arrivals fixed.

Use cents for costs and 9500 for a 95% on-time target.
Supply anonymous shift and parcel codes with this CSV header
${I.manifestHeader}

The first file selects an appointment. The second checks that same choice
on separate shifts. Without a second file a selected choice is unchecked.
Read status even when the command succeeds. Keep reports private.
`;
const confirmationRequired=new Error('Site confirmation required. Use --confirmed only after checking the arrival window.');
function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected a file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
function execute(args){
  const json=x=>JSON.stringify(x,null,2)+'\n';
  if(!args.length||args.length===1&&['--help','-h'].includes(args[0]))return help;
  if(args.length===1&&args[0]==='--example')return json(A.example());
  if(args.length===1&&args[0]==='--demo')return json(A.demo());
  if(args.length===1&&args[0]==='--extended')return json(A.extended());
  if(args.length===1&&['--verify','--verify-extended'].includes(args[0])){
    const extra=args[0]==='--verify-extended';
    const expected=extra?require('../examples/appointment-extended.json'):require('../examples/appointment.json');
    if(!isDeepStrictEqual(JSON.parse(json(extra?A.extended():A.demo())),expected))throw Error('Example differs from simulation.');
    return 'Appointment example matches a complete rerun.\n';
  }
  if(args[0]!=='--run')throw Error('Invalid arguments.');
  const files=args.slice(1).filter(x=>x!=='--confirmed');
  const confirmations=args.length-1-files.length;
  if(confirmations>1||![2,3].includes(files.length))throw Error('Invalid arguments.');
  const settings=A.normalize(JSON.parse(read(files[0],1000000)));
  if(settings.maxAdvance>0&&!confirmations)throw confirmationRequired;
  const manifests=files.slice(1).map(file=>I.manifest(read(file,48000003),settings.base.plan.minutes));
  return json(A.run(settings,...R.batches(...manifests)));
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch(error){
    // File paths, parser messages and stack traces may contain private data.
    const hint=error===confirmationRequired?confirmationRequired.message:'Check the inputs or run with --help.';
    process.stderr.write('Parcel Shift | Appointment check failed. No report produced. '+hint+'\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
