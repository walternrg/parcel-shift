'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const cli=require.resolve('../tools/cell.js'),{execute}=require(cli);

function files(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-cell-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const result=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',maxBuffer:4000000});
    assert.equal(result.status,code,result.stderr);
    assert.doesNotMatch(result.stdout+result.stderr,/Private-|cell\.js:\d+/);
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

test('Transfer CLI exports both settings and separate, reproducible synthetic day files',t=>{
  const {invoke}=files(t);
  assert.deepEqual(JSON.parse(invoke(0,'--example')),{physics:P.example(),plan:C.example()});
  for(const [flag,start,count] of [['--screen',1,8],['--holdout',9,24]]){
    const csv=invoke(0,flag);
    assert.equal(csv,I.csv(I.sample(start,count)));
    assert.equal(I.parse(csv).length,count);
  }
  for(const flag of ['--demo','--verify','--run','--example','--screen','--holdout'])
    assert.ok(execute([]).includes(flag));
  assert.equal(execute(['--help']),execute(['-h']));
});

test('Transfer CLI recomputes physics locally and withholds the shift forecast for a jam',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  const jam={...s,physics:{...s.physics,line:{...s.physics.line,jam:true}}};
  const config=write('jam.json','\uFEFF'+JSON.stringify(jam));
  const report=JSON.parse(invoke(0,'--run',config,first,second));
  assert.equal(report.status,'physics-blocked');
  assert.equal(report.stop,null);
  assert.equal(report.physicsStatus,'no-fit');
  assert.ok(!Object.hasOwn(report,'timing')&&!Object.hasOwn(report,'selection')&&!Object.hasOwn(report,'test'));
});

test('Transfer CLI rejects bad commands, cached results and invalid files without echoing local values',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  const good=write('settings.json',JSON.stringify(s));
  for(const args of [['--run'],['--bad'],['--run',good,first],['--run',good,first,second,'extra'],
      ['--screen','extra'],['--verify','extra'],['--demo','extra']])assert.throws(()=>execute(args));
  for(const input of ['Private-absent',write('bad.json','Private-unparseable'),write('encoding',Buffer.from([255])),
      write('large',' '.repeat(1000001)),write('report.json',JSON.stringify({...s,status:'passed'})),
      write('missing.json',JSON.stringify({plan:s.plan})),write('extra.json',JSON.stringify({...s,plan:{...s.plan,times:{AB:1}}}))])
    invoke(1,'--run',input,first,second);
  const bad=write('bad.csv','Private-invalid\nPrivate-row');
  invoke(1,'--run',good,bad,second);
  invoke(1,'--run',good,first,bad);
});
