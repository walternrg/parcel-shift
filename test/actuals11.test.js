'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const A=require('../kit/actuals.js');
const F=require('../kit/fulfillment.js');
const {execute}=require('../kit/cli.js');
const cli=path.join(__dirname,'..','kit','cli.js');
const child=(input,...args)=>spawnSync(process.execPath,[cli,'fulfillment','@demo','--actuals','-',...args],
  {input,encoding:'utf8'});
const order=(id,due,end,at=0)=>({id,at,due,end});

test('exact ID joins retain unfinished and censored cases in coverage, with separate timing denominators',()=>{
  const run={end:200,orders:[
    order('A',100,90),order('B',100,90),order('C',100,120),order('D',100,140),
    order('E',100,null),order('F',100,120),order('G',200,null),order('H',201,null),
    order('I',201,200),order('J',201,null)
  ]};
  const text='\uFEFF"id","packed_ms"\r\nJ,200\r\nI,\r\nH,\r\nG,\r\nF,\r\nE,95\r\nD,130\r\nC,100\r\nB,110\r\n"A","95"\r\n';
  const report=A.compare(run,text);
  assert.deepEqual(report.summary,{orders:10,bothPacked:4,modelOnly:2,observedOnly:2,bothUnfinished:2,
    modelOnTime:3,observedOnTime:4,scored:7,unscored:3,truePositive:1,falsePositive:1,
    trueNegative:3,falseNegative:2,disagreements:3,completionDisagreements:4,
    early:2,late:2,exact:0,biasMs:1.25,maeMs:13.75,p50Ms:10,p95Ms:20});
  assert.deepEqual(report.rows.map(r=>r.id),run.orders.map(o=>o.id));
  assert.equal(report.rows[2].observedOnTime,true);
  assert.equal(report.rows[6].modelOnTime,false);
  assert.equal(report.rows[7].modelOnTime,null);
  const [header,...records]=A.csv(report).trimEnd().split('\n');
  assert.match(header,/on_time_disagree,completion_disagree$/);
  assert.deepEqual(records.filter(r=>r.split(',')[8]==='1').map(r=>r[0]),['B','C','E']);
  assert.equal(records[1],'B,0,100,90,110,-20,1,0,1,0');
  assert.equal(records[8],'I,0,201,200,,,1,,,1');
});

test('null errors indicate no comparable completions, zero timestamps are valid and blank rows are explicit',()=>{
  const run={end:1000,orders:[order('001',1000,null),order('1',1000,0)]};
  assert.equal(A.template(run),'id,packed_ms\n001,\n1,0\n');
  const {summary}=A.compare(run,'id,packed_ms\n1,\n001,0');
  assert.equal(summary.observedOnly,1);
  assert.equal(summary.modelOnly,1);
  assert.equal(summary.disagreements,2);
  for(const key of ['maeMs','biasMs','p50Ms','p95Ms'])assert.equal(summary[key],null);
});

test('reject incomplete, duplicated, unknown or malformed observations without echoing a row',()=>{
  const run={end:200,orders:[order('Aa',120,105,100),order('B',200,null)]};
  const good='id,packed_ms\nAa,100\nB,200';
  assert.equal(A.read(run,good).get('Aa'),100);
  assert.throws(()=>A.compare(run,'id,packed_ms\nAa,100'),/Missing/);
  assert.throws(()=>A.compare(run,good+'\nB,200'),/repeats/);
  assert.throws(()=>A.compare(run,good+'\nPrivateIdentifier,100'),e=>/unknown/.test(e.message)&&!e.message.includes('PrivateIdentifier'));
  for(const change of ['aa,100','Aa,99','Aa,201','Aa,1.1','Aa,1e2','Aa,  ','Aa,NaN',
    'Aa,+100','Aa,-1','Aa,2026-01-01','Aa,100,more','Aa','Aa,100\n','Aa,100\t'])
    assert.throws(()=>A.compare(run,good.replace('Aa,100',change)),undefined,change);
  assert.throws(()=>A.compare(run,good.replace('packed_ms','packed_seconds')),/header/);
  assert.throws(()=>A.compare(run,'x'.repeat(1000001)),/exceed/);
  assert.throws(()=>A.template({...run,orders:[...run.orders,run.orders[0]]}),/modeled/);
});

test('a 10,000-order shift joins in model order and uses nearest-rank absolute error percentiles',()=>{
  const orders=Array.from({length:10000},(_,i)=>order('A'+i,10000,10000));
  const csv='id,packed_ms\n'+orders.map((o,i)=>o.id+','+(9999-i)).reverse().join('\n');
  const {summary,rows}=A.compare({orders,end:10000},csv);
  assert.equal(summary.bothPacked,10000);
  assert.equal(summary.p50Ms,5000);
  assert.equal(summary.p95Ms,9500);
  assert.equal(summary.maeMs,5000.5);
  assert.equal(rows.at(-1).id,'A9999');
});

test('fulfillment integrates actuals without changing its input or logging individual rows by default',()=>{
  const run=F.run(F.demo());
  const original=JSON.stringify(run.orders),template=A.template(run);
  assert.equal(execute(['fulfillment','@demo','--actuals-template']),template.trimEnd());
  const check=A.compare(run,template);
  assert.equal(check.summary.exact,run.summary.handed);
  assert.equal(check.summary.truePositive,run.summary.onTime);
  assert.equal(check.summary.disagreements,0);
  assert.equal(JSON.stringify(run.orders),original);
  const summary=child(template);
  assert.equal(summary.status,0,summary.stderr);
  assert.deepEqual(JSON.parse(summary.stdout),check.summary);
  assert.doesNotMatch(summary.stdout,/O001|rows/);
  const out=child(template,'--csv');
  assert.equal(out.status,0,out.stderr);
  assert.equal(out.stdout,A.csv(check));
  const bad=child(template+'PrivateOnly,0\n');
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
  assert.doesNotMatch(bad.stderr,/PrivateOnly/);
  for(const extra of [['--stock'],['--actuals-template'],['--trace','O001'],['--orders','-']])
    assert.throws(()=>execute(['fulfillment','@demo','--actuals','-',...extra]));
});
