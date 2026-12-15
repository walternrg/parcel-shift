#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),D=require('../kit/plan-search.js');
const R=require('../kit/quote-risk.js'),I=require('../kit/replay-input.js');
const help=`Parcel Shift | find a workable plan

  node tools/plan-search.js --demo
  node tools/plan-search.js --verify
  node tools/plan-search.js --example > SETTINGS.json
  node tools/plan-search.js --run SETTINGS.json FIRST.csv [SECOND.csv] > REPORT.json

All money is in cents. Request times and stop timing are elapsed minutes.
The service minimum is in basis points. Enter 9500 for 95 percent.
Use react only when an immediate stop signal and flexible breaks are feasible.

Each manifest needs a header and distinct anonymous shift codes
${I.manifestHeader}
Use up to 24 shifts per file and 250,000 arrivals, at most 100,000 per shift.
The second file checks one frozen candidate. Without it, a selection is unchecked.
Read status in the output even when the command exits successfully.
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
    const expected=require('../examples/plan-search.json');
    if(JSON.stringify(expected)!==JSON.stringify(D.demo()))throw Error('Example differs from simulation.');
    return 'Search example matches a complete rerun.\n';
  }
  if(args[0]!=='--run'||![3,4].includes(args.length))throw Error('Invalid arguments.');
  const s=D.normalize(JSON.parse(read(args[1],1000000)));
  const samples=args.slice(2).map(file=>I.manifest(read(file,48000003),s.trial.purchase.plan.minutes));
  return json(D.run(s,...R.batches(...samples)));
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch{
    process.stderr.write('Parcel Shift | Search failed. No report produced. Check the inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
