#!/usr/bin/env node
// Record a fixed baseline before opening the observations. The receipt
// identifies the inputs and code, but cannot prove when they were chosen.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const help=`Parcel Shift | baseline replay

  node tools/backtest.js --demo
  node tools/backtest.js --freeze SETTINGS.json MANIFEST.csv > RECEIPT.json
  node tools/backtest.js --check RECEIPT.json SETTINGS.json MANIFEST.csv OBSERVED.csv

Freeze the baseline and tolerances before reviewing later shifts. Keep the
original receipt separately. SHA-256 checks exact file bytes (including line
endings), the package version and the loaded model source. The receipt is
neither a signature nor proof of when the files were created. Anyone with
access to the inputs can recreate it. Keep hashes and aggregate results private.

Settings must contain plan, cart and limits. Use one manifest and one observed
file for the same set of shifts. The observations use shift,ref,intake_s,bay_s.
OPEN means still pending at cutoff. UNKNOWN denotes missing evidence.

Check exits with 0 for within limits, 2 for mismatch, 3 for incomplete.
Invalid data or a changed receipt, model or input exits with 1 and no report.
No arguments runs the synthetic demo. A completed demo exits with 0.
`;
const sha=data=>createHash('sha256').update(data).digest('hex');
function read(name,max){
  if(!name||name.startsWith('-'))throw Error('Expected file.');
  const stat=fs.statSync(name);
  if(!stat.isFile()||stat.size>max)throw Error('Invalid file.');
  const data=fs.readFileSync(name);
  if(data.length>max)throw Error('Invalid file.');
  return data;
}
const text=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
const json=bytes=>JSON.parse(text(bytes));

// Hash transitive CommonJS dependencies together with their repository-relative
// names, in stable order. This also catches local edits with no version bump.
function modelHash(version){
  const root=path.resolve(__dirname,'..'),files=new Map();
  function visit(mod){
    if(files.has(mod.filename))return;
    files.set(mod.filename,sha(fs.readFileSync(mod.filename)));
    mod.children.forEach(visit);
  }
  for(const key of ['../kit/backtest.js','../kit/replay-input.js'])visit(require.cache[require.resolve(key)]);
  const sources=Array.from(files,([name,digest])=>[path.relative(root,name).split(path.sep).join('/'),digest]);
  return sha(JSON.stringify([version,sources.sort()]));
}
function execute(args){
  if(args.length===1&&['--help','-h'].includes(args[0]))return {output:help,code:0};
  const B=require('../kit/backtest.js'),I=require('../kit/replay-input.js');
  const send=(value,code=0)=>({output:JSON.stringify(value,null,2)+'\n',code});
  if(!args.length||args.length===1&&args[0]==='--demo')return send(B.demo());
  const freeze=args[0]==='--freeze'&&args.length===3;
  if(!freeze&&!(args[0]==='--check'&&args.length===5))throw Error('Invalid arguments.');
  const [settingsFile,manifestFile,observedFile]=args.slice(freeze?1:2);
  const settings=read(settingsFile,1000000),manifest=read(manifestFile,48000003);
  const {version}=require('../package.json');
  const receipt={format:'parcel-shift/backtest-v1',version,modelSha256:modelHash(version),
    settingsSha256:sha(settings),manifestSha256:sha(manifest)};
  // Check the sealed inputs before reading any outcomes. Use the same bytes
  // that were hashed even if a file is replaced during a long run.
  if(!freeze&&!isDeepStrictEqual(receipt,json(read(args[1],4096))))throw Error('Receipt mismatch.');
  const config=B.normalize(json(settings)),arrivals=text(manifest);
  if(freeze){
    I.manifest(arrivals,config.plan.minutes);
    return send(receipt);
  }
  const observed=read(observedFile,48000003);
  const report=B.run(config,arrivals,text(observed));
  const codes={within:0,mismatch:2,incomplete:3};
  if(!Object.hasOwn(codes,report.status))throw Error('Unknown check status.');
  return send({...report,receipt,observationsSha256:sha(observed)},codes[report.status]);
}
if(require.main===module){
  try{
    const {output,code}=execute(process.argv.slice(2));
    process.stdout.write(output);
    process.exitCode=code;
  }catch{
    process.stderr.write('Parcel Shift | No report produced. Check files, model version and receipt or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
