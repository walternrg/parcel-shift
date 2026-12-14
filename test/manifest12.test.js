'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const {join}=require('node:path');
const N=require('../kit/network.js'),M=require('../kit/manifest.js'),R=require('../kit/recovery.js');
const header='ref,service,arrival,kind';
const full=header+',weight_g,volume_cm3';
const input=rows=>[header,...rows].join('\n')+'\n';
const at='2026-02-16T18:00:00Z';
const valid=['Key_1,Priority,'+at+',regular','Key-2,Standard,'+at+',heavy'];

test('full generated template reproduces every carrier outcome and the paired original IDs',()=>{
  const raw=R.demo(),t=M.template(raw);
  const {network,refs}=M.read(raw,t);
  assert.equal(refs.length,1900);
  assert.equal(refs[763],'PS-000764');
  assert.deepEqual(N.run(network),N.run(raw));
  assert.equal(M.template(network),t);
  const report=R.run(network);
  const csv=M.writePairs(report,'hold',refs);
  const paired=csv.trimEnd().split('\n');
  assert.equal(paired[763+1].split(',')[0],'PS-000764');
  assert.equal(paired[763+1].split(',').at(-1),'1');
  assert.equal(paired.map(l=>l.slice(l.indexOf(',')+1)).join('\n')+'\n',R.csv(report,'hold'));
  assert(!JSON.stringify(report).includes('PS-000764'));
});

test('absolute clocks survive a repeated wall hour, a date crossing, and conflicting file order',()=>{
  const cfg=N.demo();
  cfg.start='2026-11-01T05:00:00Z';
  const rows=[
    '007,Standard,2026-10-31T23:00:00-06:00,regular',
    'A,Priority,2026-11-01T01:30-05:00,flag',
    'B,Priority,2026-11-01T01:30:00.005-04:00,heavy',
    'AA,Priority,2026-11-01T05:30:00.005Z,regular',
    'aa,Priority,2026-11-01T11:15:00.005+05:45,flag',
    'C,Priority,2026-11-01T19:00:00.1+14:00,heavy'
  ];
  const a=M.read(cfg,input(rows)),b=M.read(cfg,input([...rows].reverse()));
  assert.deepEqual(a,b);
  assert.deepEqual(a.refs,['C','AA','B','aa','A','007']);
  assert.deepEqual(a.network.services.map(s=>s.feed.map(r=>r.at)),[[100,1800005,1800005,1800005,5400000],[0]]);
  assert.equal(a.network.services[0].volume,5);
  const quote=s=>s.split(',').map(k=>'"'+k+'"').join(',');
  assert.deepEqual(M.read(cfg,'\uFEFF'+[header,...rows].map(quote).join('\r\n')),a);
});

test('an observation outside the opening window remains visible, while an out-of-horizon row fails',()=>{
  const cfg=N.demo();
  cfg.hubs[0].open=1;
  const rows=[...valid,'C,Standard,2026-03-18T18:00:00Z,regular'];
  const {network,refs}=M.read(cfg,input(rows));
  const result=N.run(network);
  assert.equal(result.hubs.find(h=>h.id==='MIA').early,1);
  assert.equal(result.parcels[refs.indexOf('C')].status,'closed');
  assert.equal(result.totals.offered,3);
  for(const d of ['2026-02-16T17:59:59.999Z','2026-03-18T18:00:00.001Z'])
    assert.throws(()=>M.read(cfg,input([...valid,'C,Standard,'+d+',regular'])),/30-day/);
});

test('incomplete and malformed rows fail atomically, without echoing references or arrival contents',()=>{
  const cfg=N.demo(),copy=structuredClone(cfg);
  const key='PrivateKey',row=key+',Priority,'+at+',regular';
  const bad=[
    input([row]),input([row,row,valid[1]]),input([...valid,'']),
    input([row.replace('Priority','Unknown'),valid[1]]),input([row.replace('regular','Special'),valid[1]]),
    input([row+',',valid[1]]),input(['='+row,valid[1]]),input([' '+row,valid[1]]),input(['A'.repeat(40)+row,valid[1]]),
    input([row.replace(key,'Málaga'),valid[1]]),input([row,valid[1]]).replace('kind','kind,unknown'),
    input([row,valid[1]]).replace('ref,service','service,ref'),
    input([row,valid[1]]).replace('arrival','approved'),
    ...['2026-02-29T18:00Z','2026-02-16T24:00:00Z','2026-02-16T18:00:00','2026-02-16T18:00:00-00:00',
      '2026-02-16T18:00:00+14:01','2026-02-16T18:00:00-01:60','2026-02-16T18:00:00.0001Z',
      '2026-02-16T18:00:60Z'].map(t=>input([row.replace(at,t),valid[1]]))
  ];
  for(const value of bad)assert.throws(()=>M.read(cfg,value),e=>!e.message.includes(key)&&!e.message.includes('Unknown'));
  assert.deepEqual(cfg,copy);
  assert.throws(()=>M.read(cfg,null),/CSV/);
  assert.throws(()=>M.read(cfg,'x'.repeat(16000001)),/characters/);
});

test('individual measurements override service defaults, with all carrier limits checked',()=>{
  const cfg=N.cargo(),row='A,Express,2026-02-16T08:00:00Z,heavy';
  const {network}=M.read(cfg,[full,row+',12000,','B,Express,2026-02-16T08:02Z,regular,,25000'].join('\n'));
  const parcels=N.run(network).parcels;
  assert.deepEqual(parcels.map(p=>[p.weightGrams,p.volumeCm3]),[[12000,100000],[5000,25000]]);
  assert.deepEqual(N.run(M.read(cfg,M.template(cfg)).network),N.run(cfg));
  for(const [field,key] of [['weight_g','weightGrams'],['volume_cm3','volumeCm3']]){
    const text=header+','+field+'\n'+row;
    assert.equal(M.read(cfg,text+',321').network.services[0].feed[0][key],321);
    for(const n of ['0','1.5','+3','1e2','1000000001','-1',' '])
      assert.throws(()=>M.read(cfg,text+','+n),/whole units/);
    const current=structuredClone(cfg);
    for(const r of current.services[0].feed)r[key]??=current.services[0][key];
    delete current.services[0][key];
    assert.throws(()=>M.read(current,text+','),e=>e.message.includes(field)&&!e.message.includes('Express'));
  }
});

test('stale and copied reference maps fail closed even for same-length reports',()=>{
  const {network,refs}=M.read(N.demo(),input(valid));
  const report=R.run(network);
  assert(Object.isFrozen(refs));
  assert.throws(()=>M.writePairs(report,'hold',[...refs]),/reference map/);
  assert.throws(()=>M.writePairs(report,'hold',null),/reference map/);
  assert.throws(()=>M.writePairs(report,'invalid',refs),/Select/);
  const changed=structuredClone(network);
  changed.services[0].feed[0].at=1000;
  assert.throws(()=>M.writePairs(R.run(changed),'hold',refs),/reference map/);
  const revised=structuredClone(network);
  revised.legs[0].delay=30;
  assert.match(M.writePairs(R.run(revised),'hold',refs),/\nKey_1,1,Priority,/);
  report.plans[0].result.parcels[0].id=2;
  assert.throws(()=>M.writePairs(report,'hold',refs),/reference map/);
});

test('100,000 rows fit the model and a 100,001st row never silently truncates',()=>{
  const rows=[header,valid[1]];
  for(let i=99999;i>0;i--)rows.push('R'+i+',Priority,'+at+',regular');
  const text=rows.join('\n')+'\n';
  const {network,refs}=M.read(N.demo(),text);
  assert.equal(refs.length,100000);
  assert.equal(network.services[0].feed.length,99999);
  assert.equal(refs[0],'R1');
  assert.equal(refs.at(-1),'Key-2');
  assert.throws(()=>M.read(N.demo(),text+valid[0]+'\n'),/100,000/);
});

test('browser and Node use the same offset conversion and paired CSV reference join',()=>{
  const ctx={ShiftNetwork:N,ShiftRecovery:R};
  vm.runInNewContext(fs.readFileSync(join(__dirname,'../kit/manifest.js'),'utf8'),ctx);
  const csv=M.template(N.demo());
  const x=ctx.ShiftManifest.read(N.demo(),csv),y=M.read(N.demo(),csv);
  assert.equal(JSON.stringify(x),JSON.stringify(y));
  const report=R.run(x.network);
  assert.equal(ctx.ShiftManifest.writePairs(report,'both',x.refs),M.writePairs(report,'both',y.refs));
});

test('independent outcome rows identify offsetting misses hidden by identical on-time totals',()=>{
  const {network,refs}=M.read(R.demo(),M.template(R.demo()).replaceAll('PS-','External-'));
  const report=R.run(network),baseline=report.plans.find(p=>p.id==='keep').result;
  assert.notEqual(report.best.id,'keep');
  const template=M.observedTemplate(report,refs);
  const [head,...rows]=template.trimEnd().split('\n');
  const yes=baseline.parcels.find(p=>p.status==='onTime'),no=baseline.parcels.find(p=>p.status==='late');
  const absolute=t=>new Date(Date.parse(baseline.start)+t).toISOString();
  rows[yes.id-1]=[refs[yes.id-1],'late',absolute(yes.due+1)].join(',');
  rows[no.id-1]=[refs[no.id-1],'onTime',absolute(no.due)].join(',');
  const check=M.observed(report,refs,[head,...rows.reverse()].join('\n')),s=check.summary;
  assert.equal(s.onTime,baseline.totals.onTime);
  assert.equal(s.onTime,s.observedOnTime);
  assert.equal(s.statusMismatches,2);
  assert.equal(s.falseOnTime,1);assert.equal(s.falseMiss,1);
  assert.equal(s.precision,(s.onTime-1)/s.onTime);assert.equal(s.recall,s.precision);
  assert.equal(s.timed,baseline.totals.offered);
  assert.equal(s.maeMs,((yes.due+1-yes.end)+(no.end-no.due))/s.timed);
  assert.equal(s.p95Ms,0);
  assert.equal(check.rows[yes.id-1].errorMs,yes.end-yes.due-1);
  assert.equal(check.rows[no.id-1].errorMs,no.end-no.due);
  assert.equal(check.services.reduce((n,x)=>n+x.statusMismatches,0),2);
  assert.equal(check.services.reduce((n,x)=>n+x.offered,0),s.offered);
  const exported=M.observedCsv(check).trimEnd().split('\n');
  assert.equal(exported.length,1+refs.length);
  assert.equal(exported[yes.id].split(',')[0],refs[yes.id-1]);
  assert.throws(()=>M.observed(report,[...refs],template),/reference map/);
  assert.throws(()=>M.observed(report,undefined,template),/unknown reference/);
});
test('handoff errors exclude non-deliveries and reject incomplete or contradictory evidence',()=>{
  const {network,refs}=M.read(N.demo(),input(valid));
  const report=R.run(network);
  const cases=['ref,status,terminal','Key_1,refused,2026-02-16T13:00:00-05:00','Key-2,unfinished,2026-02-17T00:00Z'];
  const text=cases.join('\n');
  const out=M.observed(report,refs,text);
  assert.equal(out.summary.timed,0);assert.equal(out.summary.maeMs,null);assert.equal(out.summary.p95Ms,null);
  assert.equal(out.summary.falseOnTime,2);assert.equal(out.summary.recall,null);
  assert.equal(out.rows[0].observedEnd,0);
  assert.equal(M.observedCsv(out).split('\n')[1].split(',').at(-1),'');
  const bad=[
    text.replace('ref,status','ref,state'),text.replace('Key_1','Key-2'),text.replace('Key_1','Unknown'),
    cases.slice(0,2).join('\n'),text+'\n'+cases[2],text.replace('refused','late'),
    text.replace('refused','Late'),text.replace('refused','closed,1'),text.replace('13:00:00','12:59:59'),
    text.replace('2026-02-17T00:00Z',''),text.replace('2026-02-17T00:00Z','2026-02-17T00:00')
  ];
  for(const csv of bad)assert.throws(()=>M.observed(report,refs,csv),e=>!/Key-2|Key_1|Unknown/.test(e.message));
});
test('measurement times retain exact millisecond errors across UTC midnight in browser and Node',()=>{
  const {network}=M.read(N.demo(),input(valid)),report=R.run(network);
  const ctx={ShiftNetwork:N,ShiftRecovery:R};
  vm.runInNewContext(fs.readFileSync(join(__dirname,'../kit/manifest.js'),'utf8'),ctx);
  const generated=M.observedTemplate(report,null);
  assert.equal(generated,ctx.ShiftManifest.observedTemplate(report,null));
  assert.equal(M.observed(report,null,generated).summary.maeMs,0);
  const [head,...data]=generated.trimEnd().split('\n');
  const csv=[head,...data.map((r,i)=>{
    const [ref,status,terminal]=r.split(',');
    return [ref,status,new Date(Date.parse(terminal)+(i?2000:-8)).toISOString()].join(',');
  })].join('\r\n');
  const res=M.observed(report,null,csv);
  assert.equal(res.summary.maeMs,1004);assert.equal(res.summary.p95Ms,2000);
  assert.equal(res.rows[0].errorMs,8);
  assert.equal(res.rows[1].errorMs,-2000);
  assert.equal(M.observedCsv(res),ctx.ShiftManifest.observedCsv(ctx.ShiftManifest.observed(report,null,csv)));
});
