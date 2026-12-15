#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),{isDeepStrictEqual}=require('node:util');
const P=require('../kit/physics.js'),V=require('../kit/physics-check.js');

const help=`Parcel Shift | check a powered roller line

  node tools/physics.js --example > SETTINGS.json
  node tools/physics.js --run SETTINGS.json > REPORT.json
  node tools/physics.js --reference
  node tools/physics.js --demo
  node tools/physics.js --verify

Use kg for mass, metres for dimensions and center of mass, m/s for speed,
m/s² for acceleration, ms for delays and mm for reserve. gripPct and
torquePct are percentages of the nominal values. Use a torqueFactor of 1
on the nominal line.

--reference checks the simulator against published values and equations.
--verify repeats the example and checks the saved report.
A passed study covers only the tested conditions. A no-fit result means
that no tested speed qualified. A sensitive result means a provisional
speed failed a separate challenge. Check status before using a result.
Reference failures and invalid inputs exit nonzero. Keep local settings
and reports private.
`;

function read(file){
  if(!file||file.startsWith('-'))throw Error('Expected a settings file.');
  const stat=fs.statSync(file);
  if(!stat.isFile()||stat.size>1000000)throw Error('Invalid settings file.');
  const bytes=fs.readFileSync(file);
  if(bytes.length>1000000)throw Error('Invalid settings file.');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}

function execute(args){
  if(!args.length||args.length===1&&['--help','-h'].includes(args[0]))return help;
  if(args.length===2&&args[0]==='--run')return P.run(read(args[1]));
  if(args.length!==1)throw Error('Invalid arguments.');
  switch(args[0]){
    case '--example':return P.example();
    case '--reference':return V.reference();
    case '--demo':return P.run();
    case '--verify':{
      const expected=require('../examples/physics.json');
      const result=JSON.parse(JSON.stringify(P.run()));
      if(result.status==='check-failed'||!isDeepStrictEqual(result,expected))
        throw Error('Physics verification failed.');
      return 'Physics example matches a complete rerun.\n';
    }
    default:throw Error('Invalid arguments.');
  }
}
if(require.main===module){
  try{
    const result=execute(process.argv.slice(2));
    process.stdout.write(typeof result==='string'?result:JSON.stringify(result,null,2)+'\n');
    if(result.ok===false||result.status==='check-failed')process.exitCode=1;
  }catch{
    // Avoid logging paths, file contents and parser excerpts.
    process.stderr.write('Parcel Shift | Physics command failed. No report produced. Check inputs or run with --help.\n');
    process.exitCode=1;
  }
}
module.exports=Object.freeze({execute});
