#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const D=require('../kit/continuity.js'),R=require('../kit/quote-risk.js'),I=require('../kit/replay-input.js');
const help=`Parcel Shift | test operating continuity

  node tools/continuity.js --example > SETTINGS.json
  node tools/continuity.js --run SETTINGS.json FIRST.csv [SECOND.csv] > REPORT.json
  node tools/continuity.js --demo
  node tools/continuity.js --verify

Use cents for costs and 9500 for a 95% on-time target.
Supply anonymous shift and parcel codes with this CSV header
${I.manifestHeader}

The second file checks one fixed plan on separate shifts. Without it,
a selected plan is unchecked. Read status even when the command succeeds.
A sensitive result passed the minute sweep but failed the earlier stop.
The first listed route is the reference for the matched parcel comparison.
Reports contain operating settings and costs. Keep them private.
`;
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
  if(args.length===1&&args[0]==='--example')return json(D.example());
  if(args.length===1&&args[0]==='--demo')return json(D.demo());
  if(args.length===1&&args[0]==='--verify'){
    const expected=require('../examples/continuity.json');
    if(!isDeepStrictEqual(JSON.parse(json(D.demo())),expected))throw Error('Example differs from simulation.');
    return 'Continuity example matches a complete rerun.\n';
  }
  if(args[0]!=='--run'||![3,4].includes(args.length))throw Error('Invalid arguments.');
  const settings=D.normalize(JSON.parse(read(args[1],1000000)));
  const manifests=args.slice(2).map(file=>I.manifest(read(file,48000003),settings.plan.minutes));
  return json(D.run(settings,...R.batches(...manifests)));
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch{
    // File paths, parser messages and stack traces may contain private data.
    process.stderr.write('Parcel Shift | Continuity check failed. No report produced. Check the inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
