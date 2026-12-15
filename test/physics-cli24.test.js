'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const P=require('../kit/physics.js'),V=require('../kit/physics-check.js');
const cli=require.resolve('../tools/physics.js');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-physics-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr);
    assert.doesNotMatch(r.stdout+r.stderr,/Private-|physics\.js:\d+/);
    if(code){
      assert.equal(r.stdout,'');
      assert.match(r.stderr,/No report produced/);
      return;
    }
    assert.equal(r.stderr,'');
    return JSON.parse(r.stdout);
  }
  return {invoke,write};
}

test('Physics CLI exports the engine settings and equation checks',t=>{
  const {invoke}=fixture(t);
  assert.deepEqual(invoke(0,'--example'),P.example());
  assert.deepEqual(invoke(0,'--reference'),V.reference());
  const {execute}=require(cli);
  for(const flag of ['--demo','--verify','--run','--reference','--example'])assert.ok(execute([]).includes(flag));
  assert.equal(execute(['--help']),execute(['-h']));
});

test('A local physics run preserves the settings and distinguishes no-fit from an invalid file',t=>{
  const {invoke,write}=fixture(t);
  const s=P.example();
  const custom={...s,line:{...s.line,lead:{...s.line.lead,mass:51}}};
  const report=invoke(0,'--run',write('overload.json','\uFEFF'+JSON.stringify(custom)));
  assert.equal(report.status,'no-fit');
  assert.equal(report.selected,null);
  assert.deepEqual(report.settings,P.normalize(custom));
  assert.equal(report.results[0].first.end,'overload');
  assert.deepEqual(report.chosen,[]);
});

test('The physics CLI rejects invalid flags, malformed settings and extra fields without leaking paths or data',t=>{
  const {invoke,write}=fixture(t),s=P.example();
  const invalid=write('config.json',JSON.stringify({...s,reserve:-1}));
  const hidden=write('extra.json',JSON.stringify({...s,line:{...s.line,lead:{...s.line.lead,ref:'Private-1'}}}));
  for(const args of [['--run'],['--other'],['--run','--demo'],['--run',invalid,'extra'],
    ['--verify','extra'],['--reference','extra'],['--example','extra'],['--demo','extra']])invoke(1,...args);
  for(const file of ['Private-absent',invalid,hidden,write('bad.json','Private-unparseable'),
    write('bad-encoding',Buffer.from([0xff])),write('too-large',' '.repeat(1000001))])invoke(1,'--run',file);
});
