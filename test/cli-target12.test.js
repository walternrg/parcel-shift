'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {execute}=require('../kit/cli.js');
const study=['recovery','@international'];
function fromStdin(args,input){
  const proc=spawnSync(process.execPath,[require.resolve('../kit/cli.js'),'recovery',...args],
    {encoding:'utf8',input});
  assert.equal(proc.status,0,proc.stderr);
  assert.equal(proc.stderr,'');
  return JSON.parse(proc.stdout);
}

test('target mode searches both families and reproduces its selected project',()=>{
  const output=execute([...study,'--target','100']);
  assert.doesNotMatch(output,/West|Early|MIA|AsiaExpress|"parcels"|"network"/);
  const {percent,required,offered,best,holdLimit,rows,shortfall}=JSON.parse(output);
  assert.deepEqual([percent,required,offered,holdLimit,rows.length,shortfall],[100,4040,4040,20,42,0]);
  assert.deepEqual([best.id,best.hold,best.cost,best.onTime,best.lost],['both',2,1836,4040,0]);
  const project=execute([...study,'--plan',best.id,'--hold',String(best.hold),'--project']);
  const proof=require('../kit/network.js').run(JSON.parse(project));
  assert.equal(proof.totals.onTime,best.onTime);
});

test('target mode respects the supplied budget, manifest and hold settings, including an unmet target',()=>{
  const intake=execute([...study,'--intake-template']).replace('PS-000001,','CarrierReference,');
  const result=fromStdin(['@international','--intake','-','--budget','1800','--hold','25',
    '--target','99.05','--extra-cost','1800','--extra-after','20','--extra-slots','400'],intake);
  assert.doesNotMatch(JSON.stringify(result),/CarrierReference|PS-|AsiaExpress/);
  assert.equal(result.rows.length,44);
  assert.deepEqual(result.rows.filter(r=>r.hold===25).map(r=>r.id),['hold','both']);
  assert.equal(result.best,null);
  assert.equal(result.closest.id,'extra');
  assert.deepEqual([result.required,result.closest.onTime,result.shortfall],[4002,4001,1]);
  assert.match(result.status,/No eligible tested plan/);
});

test('target sweep stops at the end of the timetable and accepts a zero target',()=>{
  const network=JSON.parse(execute(['network','@demo','--project']));
  for(const service of network.services) service.volume=1;
  network.legs.find(l=>l.id==='Early').depart=43197;
  const r=fromStdin(['-','--hold','1','--extra-after','3','--target','0'],JSON.stringify(network));
  assert.deepEqual([r.holdLimit,r.rows.length,r.required,r.shortfall,r.best.id],[3,8,0,0,'keep']);
  assert.equal(Math.max(...r.rows.map(p=>p.hold)),3);
});

test('target mode validates percentage precision and mutually exclusive selections before running',()=>{
  assert.match(execute(['--help']),/--target PCT/);
  for(const x of ['-0.1','100.01','NaN','0x62','9e1','96.789','99%'])
    assert.throws(()=>execute([...study,'--target',x]),/percentage/,x);
  for(const conflict of ['--plan both','--stress','--holds 2','--trace 1','--observed -',
    '--service-ids','--project','--csv','--target 100','--intake-template','--observed-template'])
    assert.throws(()=>execute([...study,'--target','0',...conflict.split(' ')]),undefined,conflict);
});
