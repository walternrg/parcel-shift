'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const P=require('../kit/physics.js'),C=require('../kit/cell.js'),I=require('../kit/cell-input.js');
const U=require('../kit/unload.js'),R=require('../kit/receiver.js');
const cli=require.resolve('../tools/receiver.js'),{execute}=require(cli);

function files(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-receiver-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,data){
    const file=path.join(dir,'Private-'+name);
    fs.writeFileSync(file,data);
    return file;
  }
  function invoke(code,...args){
    const result=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',maxBuffer:4000000});
    assert.equal(result.status,code,result.stderr);
    assert.doesNotMatch(result.stdout+result.stderr,/Private-|receiver\.js:\d+/);
    if(code){
      assert.equal(result.stdout,'');
      assert.match(result.stderr,/No report produced/);
    }else assert.equal(result.stderr,'');
    return result.stdout;
  }
  const header='day,pair,ready_s,due_front_s,due_rear_s,order\n';
  const first=write('screen.csv',header+'D1,P1,0,300,400,AB\n');
  const second=write('holdout.csv','\uFEFF'+header+'D2,P1,1.125,400,500,BA\n');
  return {invoke,write,first,second,dir};
}

test('Receiver CLI exports settings, separate cohorts and command help',t=>{
  const {invoke}=files(t);
  assert.deepEqual(JSON.parse(invoke(0,'--example')),
    {physics:P.example(),plan:C.example(),unloader:U.example(),receiver:R.example()});
  for(const [flag,start,count] of [['--screen',1,8],['--holdout',9,24]])
    assert.equal(invoke(0,flag),I.csv(I.sample(start,count)));
  for(const flag of ['--demo','--verify','--run','--example','--screen','--holdout','--incident'])
    assert.ok(execute([]).includes(flag));
  assert.equal(execute(['--help']),execute(['-h']));
});

test('Receiver CLI reruns changed settings and preserves late arrivals against their original deadlines',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  // Collapse the physics grid to a single combination per load order.
  s.physics.gripPct=s.physics.torquePct=100;
  s.physics.delayMax=s.physics.line.delay;
  s.receiver.service=15000;
  const config=write('settings.json','\uFEFF'+JSON.stringify(s));
  const {model,screen,test}=JSON.parse(invoke(0,'--run',config,first,second));
  assert.equal(model.status,'ready');
  assert.equal(model.fresh.checked,12);
  assert.equal(model.receiver.service,15000);
  for(const [cohort,id] of [[screen,'D1'],[test,'D2']]){
    const x=cohort.configs.current;
    assert.equal(cohort.days,1);
    assert.equal(x.runs,6);
    assert.equal(x.failed,2);
    assert.equal(x.first.id,id);
    assert.equal(x.first.offset,s.plan.drift);
    assert.equal(x.late,4);
    assert.equal(x.onTime,8);
  }
});

test('Blocked physics or an infeasible lift withholds both receiver forecasts',t=>{
  const {invoke,write,first,second}=files(t),s=execute(['--example']);
  s.physics.gripPct=s.physics.torquePct=100;
  s.physics.delayMax=s.physics.line.delay;
  s.unloader.liftN=10;
  for(const [jam,status] of [[true,'physics-blocked'],[false,'geometry-blocked']]){
    s.physics.line={...s.physics.line,jam};
    const config=write('blocked.json',JSON.stringify(s));
    const report=JSON.parse(invoke(0,'--run',config,first,second));
    assert.deepEqual(Object.keys(report),['model']);
    assert.equal(report.model.status,status);
  }
});

test('Incident command regenerates both audited ledgers of the synthetic D862 failure',t=>{
  const {invoke}=files(t),r=JSON.parse(invoke(0,'--incident'));
  assert.deepEqual(r.model,require('../examples/receiver.json').model);
  assert.deepEqual([r.day.id,r.offset,r.key,r.which],['D862',900000,'slow','expanded']);
  assert.deepEqual([r.before.summary.peak,r.after.summary.peak,r.gained,r.lost],[192,170,24,3]);
  const ids=r.day.pairs.map(p=>p.id);
  assert.equal(ids.length,1000);
  for(const run of [r.before,r.after])assert.deepEqual(run.rows.map(x=>x.id),ids);
});

test('Receiver CLI rejects extra arguments, cached reports and invalid local files without leaking details',t=>{
  const {invoke,write,first,second,dir}=files(t),s=execute(['--example']);
  const good=write('settings.json',JSON.stringify(s));
  for(const args of [['--run'],['--bad'],['--run',good,first],['--run',good,first,second,'extra'],
      ['--screen','extra'],['--verify','extra'],['--demo','extra'],['--incident','extra']])
    assert.throws(()=>execute(args));
  for(const input of [dir,'Private-absent',write('bad.json','Private-invalid'),write('encoding',Buffer.from([255])),
      write('large',' '.repeat(1000001)),write('report.json',JSON.stringify({...s,status:'ready'})),
      write('missing.json',JSON.stringify({physics:s.physics,plan:s.plan,unloader:s.unloader})),
      write('grip.json',JSON.stringify({...s,receiver:{...s.receiver,muB:.1}})),
      ...Object.keys(s).map(k=>write(k+'.json',JSON.stringify({...s,[k]:{...s[k],unknown:'Private-extra'}})))])
    invoke(1,'--run',input,first,second);
  const bad=write('bad.csv','Private-invalid\nPrivate-row');
  invoke(1,'--run',good,bad,second);
  invoke(1,'--run',good,first,bad);
  const jammed=write('jammed.json',JSON.stringify({...s,physics:{...s.physics,line:{...s.physics.line,jam:true}}}));
  invoke(1,'--run',jammed,first,first);
});
