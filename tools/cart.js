#!/usr/bin/env node
// All reads stay local. Only changes and report may contain shipment references.
'use strict';
const fs=require('node:fs');

class CartError extends Error{}
const help=`Parcel Shift | dispatch to shipping bay

  node tools/cart.js [--plan FILE.json] [--manifest FILE.csv]
    [--cart FILE.json] [--trial FILE.json] [--observations FILE.csv]
    [--export summary|changes|report|cart]

The default comparison uses a staffed synthetic shift and one dedicated cart
operator. The trial moves the bay from 12 m to 5 m. Supply --cart to change
current settings and --trial to replace the default trial with your changes
to those settings. Use - for one input file to read standard input.

  summary   Checked aggregate counts and cart settings as JSON (default)
  changes   CSV of individual times and deadline changes
  report    JSON of both full, independently checkable runs
  cart      Current cart settings as reusable JSON

--observations adds a speed calibration to summary or report. It never
changes either simulation. Keep changes and report private.

  node tools/cart.js --manifest examples/shift-manifest.csv
  node tools/cart.js --observations examples/cart-observations.csv
`;

function options(argv){
  const out={};
  let stdin=false;
  for(let i=0;i<argv.length;i+=2){
    const key=argv[i],value=argv[i+1];
    if(!['--plan','--manifest','--cart','--trial','--observations','--export'].includes(key))
      throw new CartError('Unknown option. Run node tools/cart.js --help.');
    const name=key.slice(2);
    if(Object.hasOwn(out,name))throw new CartError('Use each option only once.');
    if(!value||value.startsWith('--'))throw new CartError('Supply a value after each option.');
    if(value==='-'){
      if(stdin)throw new CartError('Use standard input for one file only.');
      stdin=true;
    }
    out[name]=value;
  }
  out.export??='summary';
  if(!['summary','changes','report','cart'].includes(out.export))
    throw new CartError('Unknown export. Run node tools/cart.js --help.');
  if(out.observations&&!['summary','report'].includes(out.export))
    throw new CartError('Use summary or report with observations.');
  return out;
}

// Keep filesystem paths, cell values and parser diagnostics out of errors.
function attempt(message,fn){
  try{return fn();}catch{throw new CartError(message);}
}
function read(path,kind){
  return attempt('Cannot read the '+kind+' file.',()=>fs.readFileSync(path==='-'?0:path,'utf8'));
}
function object(path,kind){
  const text=read(path,kind),msg='Supply a valid JSON object for '+kind+'.';
  const obj=attempt(msg,()=>JSON.parse(text.replace(/^\uFEFF/,'')));
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw new CartError(msg);
  return obj;
}
const json=(value,spaces=2)=>JSON.stringify(value,null,spaces)+'\n';

function execute(argv){
  if(argv.length===1&&['--help','-h'].includes(argv[0]))return help;
  const args=options(argv);
  const C=require('../kit/cart.js'),K=require('../kit/cart-check.js'),I=require('../kit/shift-input.js');
  const plan=args.plan?object(args.plan,'shift plan'):C.example();
  const cart=args.cart?object(args.cart,'cart'):undefined;
  const alternative=args.trial?object(args.trial,'trial'):undefined;
  let rows;
  if(args.manifest){
    const csv=read(args.manifest,'manifest');
    rows=attempt('Invalid manifest. Check the shift CSV format and cutoff.',()=>I.parse(csv,plan.minutes));
  }
  const result=attempt('Cannot compare routes. Check the shift plan and cart settings.',
    ()=>C.compare(plan,rows,cart,alternative));
  const {base,trial,gained,lost}=result;
  const invalid='Independent cart check failed. No data exported.';
  for(const run of [base,trial]){
    if(attempt(invalid,()=>K.check(run).ok)!==true)throw new CartError(invalid);
  }
  let calibration;
  if(args.observations){
    const csv=read(args.observations,'observations');
    calibration=attempt('Check the observation CSV, fit and check groups, and cart motion limits.',
      ()=>require('../kit/cart-field.js').analyze(csv,base.plan));
  }
  return attempt('Unable to prepare the requested export.',()=>{
    switch(args.export){
      case 'cart':return json(base.plan);
      case 'changes':return C.changes(result);
      case 'report':return json({...result,calibration},0);
      case 'summary':return json({checked:true,demand:rows?'manifest':'synthetic',grouped:base.floor.grouped,
        minutes:plan.minutes,floorStaff:plan.staff.reduce((n,s)=>n+s,0),cartOperators:1,
        baseCart:base.plan,trialCart:trial.plan,base:base.summary,trial:trial.summary,
        gained:gained.length,lost:lost.length,calibration});
    }
  });
}
if(require.main===module){
  try{process.stdout.write(execute(process.argv.slice(2)));}
  catch(error){
    process.stderr.write('Parcel Shift | '+(error instanceof CartError?error.message:'Unexpected cart error. No output produced.')+'\n');
    process.exitCode=1;
  }
}
module.exports={execute};
