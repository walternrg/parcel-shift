'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const D=require('../kit/continuity.js'),I=require('../kit/replay-input.js');
const cli=require.resolve('../tools/continuity.js');
const csv=(shift,arrival,due)=>I.manifestHeader+'\r\nPrivate-'+shift+',Private-X,'+arrival+','+due+',8,620,400,320,0\r\n';

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-continuity-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr);
    assert.doesNotMatch(r.stdout+r.stderr,/Private-|continuity\.js:\d+/);
    if(code){
      assert.equal(r.stdout,'');
      assert.match(r.stderr,/No report produced/);
      return;
    }
    assert.equal(r.stderr,'');
    assert.doesNotMatch(r.stdout,/"(?:ref|rows|filename)"/);
    return JSON.parse(r.stdout);
  }
  const settings={...D.example(),routes:[{distance:5,setup:0}],fromExceptions:0,fromStage:0,lag:0,
    earliest:240,latest:240,rule:'fixed'};
  const config=write('input.json','\uFEFF'+JSON.stringify(settings));
  return {config,settings,write,invoke};
}

test('Continuity CLI matches the engine and distinguishes screening from an independent check',t=>{
  const {config,settings,write,invoke}=fixture(t);
  assert.deepEqual(invoke(0,'--example'),D.example());
  const a=csv('A',0,600),b=csv('B',1,600);
  const first=write('first.csv',a),second=write('second.csv',b);
  assert.equal(invoke(0,'--run',config,first).status,'unchecked');
  const report=invoke(0,'--run',config,first,second);
  assert.equal(report.status,'passed');
  const group=text=>I.manifest(text,settings.plan.minutes).map(({rows})=>({rows}));
  assert.deepEqual(report,JSON.parse(JSON.stringify(D.run(settings,group(a),group(b)))));
  const missed=write('missed.csv',csv('C',0,0));
  assert.equal(invoke(0,'--run',config,first,missed).status,'failed');
  assert.equal(invoke(0,'--run',config,missed).status,'no-fit');
});

test('Continuity CLI rejects malformed files and repeated shifts without exposing input details',t=>{
  const {config,write,invoke}=fixture(t);
  const first=write('first.csv',csv('A',0,600));
  invoke(1,'--run',config,first,first);
  invoke(1,'--run',config,first,write('copy.csv',csv('B',0,600)));
  invoke(1,'--run',config,write('bad.csv',Buffer.from([0xff,0xfe])));
  invoke(1,'--run',write('bad.json','Private-invalid'),first);
  invoke(1,'--run',config,'Private-missing.csv');
  invoke(1,'--demo','Private-extra');
});
