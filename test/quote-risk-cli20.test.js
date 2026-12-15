'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const I=require('../kit/replay-input.js'),T=require('../kit/quote-trials.js'),R=require('../kit/quote-risk.js');
const cli=require.resolve('../tools/quote-risk.js');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-quote-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  function write(name,contents){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,contents);
    return file;
  }
  function invoke(code,...args){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr);
    assert.doesNotMatch(r.stdout+r.stderr,/Private-|quote-risk\.js:\d+/);
    if(code===1){
      assert.equal(r.stdout,'');
      assert.match(r.stderr,/No report produced/);
      return;
    }
    assert.equal(r.stderr,'');
    assert.doesNotMatch(r.stdout,/"(?:ref|rows|filename)"/);
    return JSON.parse(r.stdout);
  }
  const check=(settings,manifest,code=0)=>invoke(code,'--check',
    write('input.json','\uFEFF'+JSON.stringify(settings)),write('manifest.csv',manifest));
  return {invoke,write,check};
}
const manifest=rows=>[I.manifestHeader,...rows].join('\r\n')+'\r\n';
const row=(day,arrival,due)=>'Private-'+day+',Private-X,'+arrival+','+due+',8,620,400,320,0';

test('The quote CLI uses the chosen shift duration and matches the local API without disclosing arrival codes',t=>{
  const {invoke,check}=fixture(t);
  const example=invoke(0,'--example');
  assert.deepEqual(example,T.example());
  const settings=T.normalize(example);
  settings.purchase.plan.minutes=500;
  const csv=manifest([row('A',0,600),row('B',29000,30000)]);
  const days=I.manifest(csv,500).map(({rows})=>({rows}));
  const report=check(settings,csv);
  assert.equal(report.source,'manifest');
  assert.equal(report.shifts,2);
  assert.ok(report.checks>0);
  assert.deepEqual(report,JSON.parse(JSON.stringify(R.run(settings,days))));
});

test('A valid study with no feasible plan still emits a complete report and exits successfully',t=>{
  const {check}=fixture(t);
  const settings=T.normalize(T.example());
  settings.purchase.cost.requireAll=true;
  const report=check(settings,manifest([row('A',0,0)]));
  assert.equal(report.status,'no-fit');
  assert.equal(report.shifts,1);
});

test('Invalid quote files, too many shifts and duplicate arrivals fail without partial output or input details',t=>{
  const {invoke,write,check}=fixture(t);
  const settings=T.example(),one=row('A',0,600),csv=manifest([one]);
  invoke(1,'--demo','Private-unexpected');
  invoke(1,'--check','Private-missing');
  invoke(1,'--check','Private-missing.json','Private-missing.csv');
  invoke(1,'--check',write('bad.json','Private-invalid'),write('good.csv',csv));
  check(settings,Buffer.from([0xff,0xfe]),1);
  check(settings,manifest([one,one]),1);
  check(settings,manifest(Array.from({length:25},(_,i)=>row(i,0,600))),1);
  check({...settings,slower:'Private-invalid'},csv,1);
});

test('An optional second file checks the chosen plan without selecting a replacement',t=>{
  const {invoke,write}=fixture(t),config=write('config.json',JSON.stringify(T.example()));
  const a=write('selection.csv',manifest([row('A',0,600)]));
  const b=write('repeat.csv',manifest([row('B',0,0)]));
  const r=invoke(0,'--check','--min-bps','9500',config,a,b);
  assert.equal(r.minBps,9500);
  assert.equal(r.best,r.repeat.id);
  assert.equal(r.repeat.plan.eligible,false);
  assert.deepEqual(r.repeat.failedShifts,[1]);
  invoke(1,'--check',config,a,a);
  for(const v of ['1.5','-1','10001','', '1e2'])invoke(1,'--check','--min-bps',v,config,a);
});
