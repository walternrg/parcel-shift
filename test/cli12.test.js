'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {execute}=require('../kit/cli.js');
const {version}=require('../package.json');
const cli=path.join(__dirname,'..','kit','cli.js');
const study=['recovery','@international'];
const run=(...args)=>JSON.parse(execute(args));
const child=(args,input)=>spawnSync(process.execPath,[cli,...args],{
  input:typeof input==='string'?input:JSON.stringify(input),encoding:'utf8',maxBuffer:16000000
});
function pipe(args,input){
  const r=child(args,input);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return r.stdout;
}

test('the international CLI counts protected misses and reconciles each service without exposing identifiers',()=>{
  const help=execute(['--help']);
  for(const term of [version,'recovery','@international','--protect-priority','--intake-template','--delays'])
    assert.ok(help.includes(term));
  const report=run(...study);
  assert.deepEqual([report.best,report.selected,report.delay],['extra','extra',75]);
  assert.doesNotMatch(JSON.stringify(report),/AsiaExpress|West|Early|MIA|MAD|Madrid|gainedIds|lostIds|worstId|"parcels"|"network"/);
  assert.deepEqual(report.plans.map(p=>p.id),['keep','hold','extra','both']);
  const [keep,hold,extra]=report.plans;
  assert.equal(keep.onTime,3703);
  assert.deepEqual([hold.gained,hold.lost,hold.protectedLost,hold.eligible],[330,193,193,false]);
  assert.deepEqual([extra.onTime,extra.gained,extra.lost,extra.value],[4001,298,0,1776]);
  for(const p of report.plans){
    assert.equal(p.offered,4040);
    assert.equal(p.late+p.onTime+p.undelivered,p.offered);
    assert.equal(p.closed+p.refused+p.unfinished+p.stranded,p.undelivered);
    assert.equal(p.before+p.gained-p.lost,p.onTime);
    for(const k of ['offered','before','onTime','gained','lost'])
      assert.equal(p.services.reduce((sum,s)=>sum+s[k],0),p[k]);
    assert.ok(p.services.every((s,i)=>s.number===i+1&&s.before+s.gained-s.lost===s.onTime));
  }
  const named=run(...study,'--service-ids');
  assert.equal(named.options.upstream,'West');
  assert.equal(named.options.connection,'Early');
  const protectedService=named.plans[1].services.find(s=>s.id==='AsiaExpress');
  assert.equal(protectedService.lost,193);
  assert.equal(protectedService.priority,0);
});

test('keep the chosen intervention fixed across stress cases, but allow a fresh decision at a different delay',()=>{
  const stress=run(...study,'--stress','--delays','85,65,75');
  assert.equal(stress.selected,'extra');
  assert.deepEqual(stress.rows.map(r=>[r.delay,r.value]),[[65,-396],[75,1776],[85,1764]]);
  assert.equal(stress.worstValue,-396);
  assert.equal(stress.robust,false);
  assert.equal(run(...study,'--delay','65').best,'keep');
  assert.equal(run(...study,'--delay','85').best,'hold');
  assert.equal(run(...study,'--budget','0').best,'keep');
  assert.equal(run(...study,'--miss-cost','0').best,'keep');
  const r=run(...study,'--hold','10','--extra-after','15','--extra-slots','300',
    '--hold-per-minute','7.50','--extra-cost','700','--miss-cost','3.75','--budget','1300',
    '--max-lost','5','--protect-priority','-1');
  assert.equal(r.options.protectPriority,-1);
  assert.equal(r.options.maxLost,5);
  assert.equal(r.best,'hold');
  assert.equal(r.plans[1].value,750);
  assert.equal(r.plans[3].cost,775);
  assert.equal(r.plans[3].value,462.50);
});

test('explicit alternatives reveal lost orders but the CLI cannot export a disallowed operating plan',()=>{
  const gained=run(...study,'--trace','764');
  const lost=run(...study,'--plan','hold','--trace','1978');
  assert.deepEqual([gained.before.status,gained.after.status],['late','onTime']);
  assert.deepEqual([lost.selected,lost.best,lost.before.status,lost.after.status],['hold','extra','onTime','late']);
  assert.equal(lost.before.due,lost.after.due);
  const [header,...rows]=execute([...study,'--plan','hold','--csv']).split('\n');
  assert.match(header,/^id,service,.*change_on_time$/);
  assert.equal(rows.length,4040);
  assert.equal(rows.filter(r=>r.endsWith(',-1')).length,193);
  assert.equal(rows.filter(r=>r.endsWith(',1')).length,330);
  const refused=child([...study,'--plan','hold','--project']);
  assert.equal(refused.status,1);
  assert.equal(refused.stdout,'');
  assert.match(refused.stderr,/Protected service/);
  assert.throws(()=>run(...study,'--plan','hold','--project','--max-lost','193'),/Protected service/);
  const allowed=run(...study,'--plan','hold','--project','--max-lost','193','--protect-priority','-1');
  assert.equal(allowed.legs.find(l=>l.id==='Early').depart,1350);
});

test('a one-minute hold difference can lose a protected parcel even as the overall count rises',()=>{
  const r=run(...study,'--holds','20');
  assert.equal(r.rows.length,21);
  assert.equal(r.best.hold,10);
  assert.deepEqual([r.best.gained,r.best.lost,r.best.value],[220,0,2460]);
  assert.equal(r.rows[11].protectedLost,1);
  assert.equal(r.rows[11].eligible,false);
  assert.ok(r.rows[11].onTime>r.best.onTime);
  const held=run(...study,'--hold',String(r.best.hold),'--stress','--delays','65,75,85');
  assert.equal(held.selected,'hold');
  assert.equal(held.rows[1].onTime,r.best.onTime);
  assert.equal(held.maxLost,70);
  assert.ok(!held.robust);
  assert.equal(run(...study,'--holds','2','--budget','0').best.hold,0);
});

test('network input and exported recovery schedule round-trip, including custom leg identifiers',()=>{
  const input=run('network','@international','--project');
  const keep=run(...study,'--plan','keep','--project');
  assert.deepEqual(input,keep);
  input.legs.find(l=>l.id==='West').id='InboundA';
  input.legs.find(l=>l.id==='Early').id='ConnectionB';
  const project=pipe(['recovery','-','--upstream','InboundA','--connection','ConnectionB','--project'],input);
  const chosen=JSON.parse(project);
  assert.equal(chosen.legs.length,input.legs.length+1);
  assert.deepEqual(chosen.services,input.services);
  assert.equal(JSON.parse(pipe(['network','-'],project)).totals.onTime,4001);
  assert.equal(run('recovery','@demo').best,'hold');
});

test('intake matches references after row reordering, reveals them only in CSV, and omits them from plans',()=>{
  const [header,...rows]=execute([...study,'--intake-template']).split('\n');
  assert.equal(rows.length,4040);
  const csv=[header,...rows.reverse()].join('\n').replace('PS-000764,','PrivateRef,');
  const args=[...study,'--intake','-'];
  const report=pipe(args,csv);
  assert.doesNotMatch(report,/PrivateRef|PS-|AsiaExpress/);
  assert.deepEqual(JSON.parse(report),run(...study));
  const traced=pipe([...args,'--ref','PrivateRef'],csv);
  assert.doesNotMatch(traced,/PrivateRef/);
  assert.deepEqual(JSON.parse(traced),run(...study,'--trace','764'));
  const paired=pipe([...args,'--csv'],csv).trimEnd().split('\n');
  assert.match(paired[0],/^ref,id,service,/);
  assert.match(paired[764],/^PrivateRef,764,Priority,.*late,.*onTime,.*1$/);
  const exported=pipe([...args,'--project'],csv);
  assert.doesNotMatch(exported,/PrivateRef|PS-/);
  assert.equal(JSON.parse(pipe(['network','-'],exported)).totals.onTime,4001);
  assert.equal(run('network','@international','--trace','764').status,'late');
});

test('invalid inputs, malformed money and incompatible output modes fail without leaking records',()=>{
  const bad=['--project --csv','--trace 1 --stress','--service-ids --csv','--stress --delays 1,1',
    '--observed - --project','--observed - --plan keep','--observed - --hold 1','--observed - --observed-template',
    '--observed-template --stress','--observed - --intake -','--observed - --trace 1',
    '--holds 0','--holds 46','--holds 10 --plan extra','--holds 10 --hold 15','--holds 10 --extra-cost 0',
    '--delays 1,2','--stress --delays 1,','--hold 0','--extra-after 1441','--extra-slots 0',
    '--max-lost 100001','--protect-priority -2','--delay 43201','--budget 1e6','--hold-per-minute -1',
    '--extra-cost 1.001','--miss-cost NaN','--plan bad','--ref PrivateRef','--plan extra --intake-template',
    '--intake-template --intake -','--trace 0','--upstream missing','--connection West','--delay 1 --delay 2'];
  for(const command of bad)
    assert.throws(()=>execute([...study,...command.split(' ')]),undefined,command);
  assert.throws(()=>execute(['recovery','-','--intake','-']),/standard input/);
  const wrong=run('network','@international','--project');
  wrong.services[0].id='PrivateService';
  wrong.services[0].route=['BadOrigin','BCN'];
  const rows=execute([...study,'--intake-template']);
  for(const [argv,input] of [
    [['recovery','-'],wrong],
    [[...study,'--intake','-','--ref','PrivateRef'],rows],
    [[...study,'--intake','-'],rows.replace('PS-000002,','PS-000001,')]
  ]){
    const r=child(argv,input);
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.doesNotMatch(r.stderr,/Private|PS-|BadOrigin|Priority/);
  }
});

test('compare the unchanged schedule to reference-level observations even when two wrong calls cancel',()=>{
  const rows=execute([...study,'--observed-template']).split('\n');
  assert.equal(rows[0],'ref,status,terminal');
  // Same service and promise. Swap outcomes so the total stays unchanged.
  const [a,b]=[rows[1],rows[764]];
  rows[1]=b.replace('PS-000764','PS-000001');
  rows[764]=a.replace('PS-000001','PS-000764');
  const file=rows.join('\n'),args=[...study,'--observed','-'];
  const out=pipe(args,file),{summary}=JSON.parse(out);
  assert.doesNotMatch(out,/PS-|Priority|AsiaExpress|rows/);
  assert.equal(summary.onTime,3703);
  assert.equal(summary.observedOnTime,3703);
  assert.deepEqual([summary.statusMismatches,summary.falseMiss,summary.falseOnTime],[2,1,1]);
  assert.ok(summary.maeMs>0);
  const identified=JSON.parse(pipe([...args,'--service-ids'],file));
  assert.equal(identified.services.find(s=>s.id==='Priority').statusMismatches,2);
  const csv=pipe([...args,'--csv'],file).trimEnd().split('\n');
  assert.match(csv[1],/^PS-000001,1,Priority,onTime,late,/);
  assert.match(csv[764],/^PS-000764,764,Priority,late,onTime,/);
  const incoming=execute([...study,'--intake-template']).replace('PS-000001','LocalPrivateRef');
  const template=pipe([...study,'--intake','-','--observed-template'],incoming);
  assert.match(template,/LocalPrivateRef,onTime/);
  const failed=child(args,template);
  assert.equal(failed.status,1);
  assert.equal(failed.stdout,'');
  assert.doesNotMatch(failed.stderr,/LocalPrivateRef/);
});
