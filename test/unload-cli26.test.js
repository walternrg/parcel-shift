'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const P=require('../kit/physics.js'),C=require('../kit/cell.js');
const I=require('../kit/cell-input.js'),U=require('../kit/unload.js');
const cli=require.resolve('../tools/unload.js'),{execute}=require(cli);

function files(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-unload-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const result=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',maxBuffer:4000000});
    assert.equal(result.status,code,result.stderr);
    assert.doesNotMatch(result.stdout+result.stderr,/Private-|unload\.js:\d+/);
    if(code){
      assert.equal(result.stdout,'');
      assert.match(result.stderr,/No report produced/);
    }else assert.equal(result.stderr,'');
    return result.stdout;
  }
  const header='day,pair,ready_s,due_front_s,due_rear_s,order\n';
  const first=write('screen.csv',header+'D1,P1,0,300,400,AB\n');
  const second=write('holdout.csv','\uFEFF'+header+'D2,P1,1.125,400,500,BA\n');
  return {invoke,write,first,second};
}

test('Unloader CLI exports the full configuration and the two synthetic station cohorts',t=>{
  const {invoke}=files(t);
  assert.deepEqual(JSON.parse(invoke(0,'--example')),{physics:P.example(),plan:C.example(),unloader:U.example()});
  for(const [flag,start,count] of [['--screen',1,8],['--holdout',9,24]]){
    const csv=invoke(0,flag);
    assert.equal(csv,I.csv(I.sample(start,count)));
    assert.equal(I.parse(csv).length,count);
  }
  for(const flag of ['--demo','--verify','--run','--example','--screen','--holdout'])
    assert.ok(execute([]).includes(flag));
  assert.equal(execute(['--help']),execute(['-h']));
});

test('Unloader CLI reruns roller physics before forecasting a shift',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  s.physics.line={...s.physics.line,jam:true};
  const config=write('jam.json','\uFEFF'+JSON.stringify(s));
  const report=JSON.parse(invoke(0,'--run',config,first,second));
  assert.equal(report.status,'physics-blocked');
});

test('Unloader CLI rejects cached evidence, invalid input sections and malformed private files',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  const good=write('settings.json',JSON.stringify(s));
  for(const args of [['--run'],['--bad'],['--run',good,first],['--run',good,first,second,'extra'],
      ['--screen','extra'],['--verify','extra'],['--demo','extra']])assert.throws(()=>execute(args));
  for(const input of ['Private-absent',write('bad.json','Private-unparseable'),write('encoding',Buffer.from([255])),
      write('large',' '.repeat(1000001)),write('report.json',JSON.stringify({...s,status:'passed'})),
      write('missing.json',JSON.stringify({physics:s.physics,plan:s.plan})),
      ...Object.keys(s).map(k=>write(k+'.json',JSON.stringify({...s,[k]:{...s[k],unknown:'Private-extra'}})))])
    invoke(1,'--run',input,first,second);
  const bad=write('bad.csv','Private-invalid\nPrivate-row');
  invoke(1,'--run',good,bad,second);
  invoke(1,'--run',good,first,bad);
});
