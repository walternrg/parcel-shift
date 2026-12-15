'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {execute}=require('../tools/shift.js');
const I=require('../kit/shift-input.js'),S=require('../kit/shift.js'),K=require('../kit/shift-check.js');
const cli=require.resolve('../tools/shift.js');
const sample=require.resolve('../examples/shift-manifest.csv');
const csv='ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review\n'+
  'Private-A,0,360,12,600,380,320,0\nPrivate-B,0.125,70,9,600,350,300,1\n'+
  'Private-C,1,400,76,800,350,400,0\n';
function invoke(args,input='',ok=true){
  const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',input});
  assert.equal(result.status,ok?0:1,result.stderr);
  if(ok){
    assert.equal(result.stderr,'');
    return result.stdout;
  }
  assert.equal(result.stdout,'');
  assert.match(result.stderr,/^Parcel Shift /);
  assert.doesNotMatch(result.stderr,/Private-|\.js:\d+|\n\s+at /);
  return result.stderr;
}

test('Summary emits paired counts without anonymous references and can run with no flags',()=>{
  const summary=JSON.parse(execute([]));
  assert.equal(summary.checked,true);
  assert.equal(summary.demand,'synthetic');
  assert.equal(summary.base.offered,2000);
  assert.equal(summary.trial.offered,2000);
  assert.equal(summary.trial.onTime-summary.base.onTime,summary.gained-summary.lost);
  const privateSummary=invoke(['--manifest','-'],csv);
  assert.doesNotMatch(privateSummary,/Private-|arrival_s|"rows"|"items"/);
  const out=JSON.parse(privateSummary);
  assert.equal(out.demand,'manifest');
  assert.equal(out.base.offered,3);
  assert.equal(out.trial.offered,3);
  assert.equal(out.trial.onTime-out.base.onTime,out.gained-out.lost);
});

test('A grouped cycle-time estimate is visible in the summary while profile references stay private',()=>{
  const rows=Array.from({length:13},(_,i)=>({ref:'Private-'+i,at:0,due:300000,mass:10+i/100,
    length:.6,width:.38,height:.32,review:false}));
  const output=invoke(['--manifest','-','--export','summary'],I.stringify(rows));
  assert.doesNotMatch(output,/Private-|"ref"/);
  assert.equal(JSON.parse(output).grouped,true);
});

test('All presets allow editable plans and a supplied plan supersedes the positional preset',()=>{
  for(const id of ['parcel','orders','returns','wholesale']){
    const plan=JSON.parse(execute([id,'--manifest',sample,'--export','plan']));
    assert.equal(plan.minutes,S.defaults(id).minutes);
  }
  const settings=execute(['orders','--export','plan']);
  const result=JSON.parse(invoke(['returns','--plan','-','--manifest',sample,'--export','report'],settings));
  assert.deepEqual(result.base.plan,JSON.parse(settings));
  assert.equal(result.base.rows.length,12);
  assert.ok(K.check(result.base).ok&&K.check(result.trial).ok);
});

test('Opt-in exports reproduce manifest order, change rows and both independently checkable runs',()=>{
  const pick=format=>invoke(['orders','--manifest','-','--export',format],csv);
  const report=JSON.parse(pick('report'));
  assert.deepEqual(report.base.rows,I.parse(csv,report.base.plan.minutes));
  assert.deepEqual(report.trial.rows,report.base.rows);
  assert.ok(K.check(report.base).ok&&K.check(report.trial).ok);
  assert.equal(pick('changes'),S.changes(report));
  assert.equal(pick('manifest'),csv);
});

test('The CLI rejects invalid requests with no echo of the invalid cell, path, JSON or flag',()=>{
  assert.match(execute(['--help']),/--manifest/);
  for(const args of [['Private-invalid'],['--manifest'],['--export','Private-unknown'],
    ['--plan','-','--manifest','-'],['orders','--plan','Private-missing.json'],
    ['--manifest','Private-missing.csv'],['--export','plan','--export','summary']])
    invoke(args,'',false);
  invoke(['--plan','-'],'{"Private-raw":}',false);
  invoke(['--plan','-'],'{"minutes":"Private-field"}',false);
  invoke(['--manifest','-'],csv.replace('Private-C','Private-A'),false);
});

test('No format is released when the independent checker rejects either run',()=>{
  const id=require.resolve('../kit/shift-check.js');
  try{
    for(const reject of [1,2]){
      let calls=0;
      require.cache[id].exports={check(){return {ok:++calls!==reject,errors:['Private-check']};}};
      assert.throws(()=>execute(['orders','--manifest',sample,'--export','report']),
        e=>/Independent shift check failed/.test(e.message)&&!e.message.includes('Private-'));
      assert.equal(calls,reject);
    }
  }finally{require.cache[id].exports=K;}
});
