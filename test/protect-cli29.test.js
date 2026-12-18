'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const I=require('../kit/cell-input.js'),Z=require('../kit/solve.js');
const cli=require.resolve('../tools/solve.js'),{execute}=require(cli);

test('Protected CLI keeps traditional settings and days distinct from the new holdout',()=>{
  const original=execute(['--example']),settings=execute(['--protected-example']);
  assert.deepEqual(original.policy,Z.example());
  assert.deepEqual(settings,{...original,policy:{...original.policy,protectDeadlines:true,referenceCost:0}});
  const days=I.parse(execute(['--protected-holdout']));
  assert.deepEqual(days.map(d=>d.id),Array.from({length:48},(_,i)=>'D'+(15177+i)));
  const prior=new Set([...Z.screen(),...Z.holdout()].map(d=>d.id));
  assert.ok(days.every(d=>!prior.has(d.id)));
  for(const flag of ['--protected-example','--protected-holdout','--protected-demo','--verify-protected','--changes']){
    assert.ok(execute([]).includes(flag));
    assert.throws(()=>execute([flag,'extra']));
  }
});

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-deadline-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  function write(name,x){
    const file=path.join(dir,name);
    fs.writeFileSync(file,typeof x==='string'?x:JSON.stringify(x));
    return file;
  }
  const settings=execute(['--protected-example']);
  settings.physics.torquePct=settings.physics.gripPct=100;
  settings.physics.delayMax=settings.physics.line.delay;
  Object.assign(settings.policy,{floorPairs:0,movePairs:0,gripCost:-1,retime:false,receiverCost:-1});
  Object.assign(settings.receiver,{jamMs:0,restoreMs:0});
  settings.plan.drift=1000;
  const rows='day,pair,ready_s,due_front_s,due_rear_s,order\nD1,P01,0,100,5000,AB\nD1,P02,1,5000,5000,AA\n';
  const args=[write('settings.json',settings),write('screen.csv',rows),
    write('holdout.csv',rows.replaceAll('D1','D2').replace('100,5000','101,5000'))];
  return {write,args,settings};
}

test('Verified incident export contains only changed carton promises with per-stage timing and role',t=>{
  const {write,args}=fixture(t);
  const report=execute(['--run',...args]);
  assert.equal(report.status,'passed');
  assert.equal(report.choice.protect,true);
  const saved=write('report.json',report);
  const csv=execute(['--changes',...args,saved]);
  const [header,...rows]=csv.trim().split('\n'),cols=header.split(',');
  assert.equal(rows.length,2);
  for(const [i,row] of rows.entries()){
    const values=row.split(',');
    assert.equal(values.length,cols.length);
    const r=Object.fromEntries(cols.map((key,j)=>[key,values[j]]));
    assert.equal(r.stage,i?'test':'screen');
    assert.equal(r.day,i?'D2':'D1');
    assert.equal(r.pair,'P01');assert.equal(r.side,'front');
    assert.equal(r.kind,'gained');assert.equal(r.study_status,'passed');
    assert.equal(r.control_ms,'');assert.equal(r.control_kind,'');
    assert.equal(+r.limit_ms,i?101000:100000);
    assert.ok(+r.before_ms>+r.limit_ms&&+r.after_ms<=+r.limit_ms);
    assert.equal(+r.delta_ms,+r.after_ms-r.before_ms);
    assert.equal(+r.late_by_ms,0);
  }
  report.screen.after.worst.info.id='Private-fabrication';
  const stale=write('stale.json',report);
  const rejected=spawnSync(process.execPath,[cli,'--changes',...args,stale],{encoding:'utf8'});
  assert.equal(rejected.status,1);assert.equal(rejected.stdout,'');
  assert.match(rejected.stderr,/No report produced/);
  assert.doesNotMatch(rejected.stderr,/Private-|D1|P01/);
});

test('Export identifies a protected carton that a hardware-only comparison would miss',t=>{
  const {write,settings}=fixture(t);
  // During a 60 s loader stop P03 arrives before the original queue
  // clears. Faster hardware alone starts its break in that gap instead.
  Object.assign(settings.plan,{earliest:90000,baseline:90000,latest:200000,step:220000,breakMs:60000,goal:80});
  Object.assign(settings.policy,{retime:true,loaderMs:60000,loaderTarget:0,padMs:0});
  const first='day,pair,ready_s,due_front_s,due_rear_s,order\n'+
    'D1,P01,0,65,65,AB\nD1,P02,1,5000,5000,AA\nD1,P03,95,155,5000,AB\nD1,P04,199,260,5000,AA\n';
  const args=[write('settings.json',settings),write('screen.csv',first),
    write('holdout.csv',first.replaceAll('D1','D2').replace('65,65','66,66'))];
  const report=execute(['--run',...args]);
  assert.equal(report.status,'passed');assert.equal(report.choice.gate,true);
  const [header,...rows]=execute(['--changes',...args,write('study.json',report)]).trim().split('\n');
  const cols=header.split(',');
  assert.equal(rows.length,6);
  let protectedCartons=0;
  for(const row of rows){
    const values=row.split(',');
    const r=Object.fromEntries(cols.map((key,j)=>[key,values[j]]));
    if(r.pair==='P03'){
      assert.equal(r.side,'front');assert.equal(r.kind,'kept');assert.equal(r.control_kind,'lost');
      assert.ok(+r.control_ms>+r.limit_ms&&+r.before_ms<=+r.limit_ms&&+r.after_ms<=+r.limit_ms);
      protectedCartons++;
    }else{
      assert.equal(r.pair,'P01');assert.equal(r.kind,'gained');assert.equal(r.control_kind,'gained');
    }
  }
  assert.equal(protectedCartons,2);
});
