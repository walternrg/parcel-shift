'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const U=require('../kit/unload.js'),R=require('../kit/receiver.js'),Z=require('../kit/solve.js');
const cli=require.resolve('../tools/solve.js'),{execute}=require(cli);

const header='day,pair,ready_s,due_front_s,due_rear_s,order\n';
function files(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-solver-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',maxBuffer:8000000});
    assert.equal(r.status,code,r.stderr);
    assert.doesNotMatch(r.stdout+r.stderr,/Private-|solve\.js:\d+/);
    if(code){
      assert.equal(r.stdout,'');
      assert.match(r.stderr,/No report produced/);
    }else assert.equal(r.stderr,'');
    return r.stdout;
  }
  const input=execute(['--example']);
  // Keep all four pair types but shrink the roller qualification grid.
  input.physics.gripPct=input.physics.torquePct=100;
  input.physics.delayMax=input.physics.line.delay;
  input.policy.budget=0;
  const config=write('settings.json',JSON.stringify(input));
  const first=write('screen.csv',header+'D1,P1,0,5000,6000,AB\n');
  const second=write('holdout.csv','\uFEFF'+header+'D2,P2,1.125,5000,6000,BA\n');
  return {invoke,write,first,second,input,config,dir};
}

test('Solver CLI exports independent cohorts, all five settings sections and command help',t=>{
  const {invoke}=files(t);
  assert.deepEqual(JSON.parse(invoke(0,'--example')),
    {physics:P.example(),plan:C.example(),unloader:U.example(),receiver:R.example(),policy:Z.example()});
  const a=I.parse(invoke(0,'--screen')),b=I.parse(invoke(0,'--holdout'));
  assert.deepEqual(a,Z.screen());assert.deepEqual(b,Z.holdout());
  const ids=new Set(a.map(d=>d.id));
  assert.ok(b.every(d=>!ids.has(d.id)));
  for(const flag of ['--demo','--verify','--verify-report','--run','--example','--screen','--holdout'])
    assert.ok(execute([]).includes(flag));
  assert.equal(execute(['--help']),execute(['-h']));
});

test('Solver CLI recomputes physics and verifies output with canonical manifests',t=>{
  const {invoke,write,config,first,second,input}=files(t);
  const raw=invoke(0,'--run',config,first,second),r=JSON.parse(raw);
  assert.equal(r.model.status,'ready');
  assert.equal(r.model.fresh.checked,12);
  assert.equal(r.policy.budget,0);
  assert.ok(r.screen.before&&r.test.before);
  const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
  assert.deepEqual(r.manifests,{screen:hash(header+'D1,P1,0,5000,6000,AB\n'),
    holdout:hash(header+'D2,P2,1.125,5000,6000,BA\n')});
  const saved=write('study.json',raw);
  const equivalent=write('equivalent.csv',header.trim()+'\r\nD1,P1,0.000,5000.0,6000.000,AB');
  assert.match(invoke(0,'--verify-report',config,equivalent,second,saved),/matches a complete rerun/);
  // Even if all the same promises are met, the report must remain tied to
  // the original due time, settings and chosen decision.
  const stale=write('changed.csv',header+'D2,P2,1.125,5000,6001,BA\n');
  invoke(1,'--verify-report',config,first,stale,saved);
  const altered=write('altered.json',JSON.stringify({...r,status:'Private-fabrication'}));
  invoke(1,'--verify-report',config,first,second,altered);
  input.policy.budget=1;
  const newConfig=write('changed.json',JSON.stringify(input));
  invoke(1,'--verify-report',newConfig,first,second,saved);
});

test('Impossible roller or lift inputs withhold all decisions in the solver CLI',t=>{
  const {invoke,write,input,first,second}=files(t);
  input.unloader.liftN=10;
  for(const [jam,status] of [[true,'physics-blocked'],[false,'geometry-blocked']]){
    input.physics.line={...input.physics.line,jam};
    const config=write('blocked.json',JSON.stringify(input));
    const result=JSON.parse(invoke(0,'--run',config,first,second));
    assert.equal(result.status,status);
    assert.equal(result.model.status,status);
    assert.deepEqual(Object.keys(result).sort(),['manifests','model','status']);
  }
});

test('Solver CLI rejects private malformed data, extra arguments, reused shifts and report imports',t=>{
  const {invoke,write,dir,first,second,input,config}=files(t);
  for(const args of [['--run'],['--verify-report',config,first,second],['--unsupported'],['--run',config,first,second,'other'],
    ['--verify-report',config,first,second,config,'other'],['--screen','extra'],['--demo','extra'],['--verify','extra']])
    assert.throws(()=>execute(args));
  const malformed=write('malformed.json','Private-content');
  for(const bad of [dir,'Private-absent',malformed,write('encoding.json',Buffer.from([255])),
    write('large.json',' '.repeat(1000001)),write('report.json',JSON.stringify({...input,status:'passed'})),
    write('missing.json',JSON.stringify({...input,policy:undefined})),
    ...Object.keys(input).map(k=>write(k+'.json',JSON.stringify({...input,[k]:{...input[k],unknown:'Private-extra'}})))])
    invoke(1,'--run',bad,first,second);
  invoke(1,'--verify-report',config,first,second,malformed);
  invoke(1,'--run',config,first,write('bad.csv',header+'Private-pair\n'));
  invoke(1,'--run',config,first,first);
  invoke(1,'--run',config,first,write('copy.csv',header+'D2,P2,0,5000,6000,AB\n'));
});
