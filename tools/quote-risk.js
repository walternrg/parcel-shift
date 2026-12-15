#!/usr/bin/env node
// Score a single set of arrivals against the same commitments in every case.
'use strict';
const fs=require('node:fs');
const T=require('../kit/quote-trials.js'),R=require('../kit/quote-risk.js'),I=require('../kit/replay-input.js');
const help=`Parcel Shift | equipment quote stress test

  node tools/quote-risk.js --demo
  node tools/quote-risk.js --example > SETTINGS.json
  node tools/quote-risk.js --check [--min-bps N] SETTINGS.json MANIFEST.csv [SECOND.csv] > REPORT.json

Use purchase settings with money in cents. Set slower to the total task
time in seconds if equipment underperforms. Set stop to the total outage
duration in minutes. Both values replace their original settings.

Use the arrival manifest from the baseline replay with this header
${I.manifestHeader}
Include 1–24 shifts, up to 100,000 arrivals each and 250,000 overall.
Use --min-bps 9500 to require at least 95% on time on every shift.
An optional second manifest tests the fixed choice on different shifts.
Use anonymous shift and item codes. Keep settings and results private.

No arguments runs the synthetic example. Every completed study exits with 0,
including a finding that no plan fits. Read status in the JSON report.
Invalid inputs exit with 1 and produce no report.
`;

function read(file,limit){
  if(!file||file.startsWith('-'))throw Error('Expected file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>limit)throw Error('Invalid file.');
  const data=fs.readFileSync(file);
  if(data.length>limit)throw Error('Invalid file.');
  return new TextDecoder('utf-8',{fatal:true}).decode(data);
}
function execute(args){
  const json=value=>JSON.stringify(value,null,2)+'\n';
  if(args.length===1&&['--help','-h'].includes(args[0]))return help;
  if(args.length===1&&args[0]==='--example')return json(T.example());
  if(!args.length||args.length===1&&args[0]==='--demo')return json(R.demo());
  const edits={};
  if(args[0]==='--check'&&args[1]==='--min-bps'){
    if(!/^[0-9]{1,5}$/.test(args[2]))throw Error('Invalid service target.');
    edits.minBps=Number(args[2]);
    if(edits.minBps>10000)throw Error('Invalid service target.');
    args=[args[0],...args.slice(3)];
  }
  if(![3,4].includes(args.length)||args[0]!=='--check')throw Error('Invalid arguments.');
  const settings=T.normalize(JSON.parse(read(args[1],1000000)));
  const [days,second]=R.batches(...args.slice(2).map(file=>I.manifest(read(file,48000003),settings.purchase.plan.minutes)));
  const trials=T.run(settings,days);
  return json(R.evaluate(trials,edits,second?T.run(settings,second):null));
}
if(require.main===module){
  try{
    process.stdout.write(execute(process.argv.slice(2)));
  }catch{
    process.stderr.write('Parcel Shift | No report produced. Check the settings and arrival manifest or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
