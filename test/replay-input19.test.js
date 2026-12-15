'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const I=require('../kit/replay-input.js'),S=require('../kit/shift-input.js');
const csv=header=>(...rows)=>[header,...rows].join('\n')+'\n';
const manifest=csv(I.manifestHeader),obs=csv(I.observationHeader);
const quoted=s=>'\ufeff'+s.trimEnd().split('\n').map(line=>line.split(',').map(x=>'"'+x+'"').join(',')).join('\r\n');
const sample='PrivateShift,PrivateRef,1.001,60,1.001,601,380,321,0';
const handoff='PrivateShift,PrivateRef,1.001,60';
const privateError=e=>!!e.message&&!/Private/.test(e.message);

test('Join interleaved shifts and unsorted outcomes by shift and reference with stable arrival ties',()=>{
  const m=manifest('B,007,0,0,2,600,300,350,0','A,007,60,60,2,600,300,350,0',
    'B,7,0,60,2,600,300,350,0','b,007,.001,1,2,600,300,350,0','B,constructor,1.001,60,2,600,300,350,1');
  const o=obs('B,constructor,1.001,59.999','b,007,.001,OPEN','B,7,,UNKNOWN','A,007,60,60','B,007,0,0');
  const days=I.parse(m,o,1);
  assert.equal(I.manifestHeader,'shift,'+S.header);
  assert.equal(I.observationHeader,'shift,ref,intake_s,bay_s');
  assert.deepEqual(days.map(d=>d.shift),['B','A','b']);
  assert.deepEqual(days.map(d=>d.rows.map(r=>r.ref)),[['007','7','constructor'],['007'],['007']]);
  assert.deepEqual(days.map(d=>d.actual),[
    [{ref:'007',intake:0,bay:0},{ref:'7',intake:'UNKNOWN',bay:'UNKNOWN'},{ref:'constructor',intake:1001,bay:59999}],
    [{ref:'007',intake:60000,bay:60000}],[{ref:'007',intake:1,bay:null}]]);
  assert.deepEqual(I.parse(quoted(m),quoted(o),1),days);
  assert.deepEqual(I.parse(m.replaceAll('\n','\r'),o.replaceAll('\n','\r'),1),days);
  assert.deepEqual(I.manifest(m,1),days.map(({shift,rows})=>({shift,rows})));
  assert.equal(days[0].rows.at(-1).review,true);
});

test('Templates preserve anonymous intake data but never fill observations with modeled or earlier outcomes',()=>{
  const days=I.parse(manifest(sample),obs(handoff),1),before=structuredClone(days);
  const files=I.templates(days,1);
  assert.deepEqual(files,{manifest:manifest(sample),observations:obs('PrivateShift,PrivateRef,UNKNOWN,UNKNOWN')});
  assert.deepEqual(I.parse(files.manifest,files.observations,1)[0].actual,[{ref:'PrivateRef',intake:'UNKNOWN',bay:'UNKNOWN'}]);
  assert.deepEqual(days,before);
  const day=days[0];
  for(const bad of [null,[],new Array(1),[day,day],[{...day,shift:'=PrivateShift'}],
    [{...day,rows:null}],[{...day,rows:[]}],[{...day,rows:[...day.rows,...day.rows]}]])
    assert.throws(()=>I.templates(bad),privateError);
  const shift='A'.repeat(40),rows=[{...day.rows[0],ref:'B'.repeat(40),at:28800000,due:28800000}];
  const pair=I.templates([{shift,rows}]);
  assert.deepEqual(I.manifest(pair.manifest),[{shift,rows}]);
});

test('A missing row invalidates a day, whereas missing scans and verified open items stay distinct',()=>{
  const m=manifest(sample);
  for(const [a,b,intake,bay] of [
    ['UNKNOWN','2','UNKNOWN',2000],['OPEN','OPEN',null,null],['OPEN','',null,'UNKNOWN'],
    ['1.001','OPEN',1001,null],['','OPEN','UNKNOWN',null],['1.001','UNKNOWN',1001,'UNKNOWN'],
    ['','','UNKNOWN','UNKNOWN'],['60','60',60000,60000]
  ]){
    const o=obs('PrivateShift,PrivateRef,'+a+','+b);
    assert.deepEqual(I.parse(m,o,1)[0].actual,[{ref:'PrivateRef',intake,bay}]);
  }
  assert.throws(()=>I.parse(m,obs()),/Missing/);
  assert.throws(()=>I.parse(m,obs(handoff,handoff)),/repeats/);
  const two=manifest(sample,sample.replace('Shift','Shift2'));
  assert.throws(()=>I.parse(two,obs(handoff)),/Missing/);
  for(const bad of [handoff.toLowerCase(),handoff.replace('Ref','ref'),handoff.replace('Shift','Shift2'),
    'PrivateShift,PrivateRef,2',handoff+',PrivateField','PrivateShift,PrivateRef,OPEN,2',
    'PrivateShift,PrivateRef,2,1.999','PrivateShift,PrivateRef,1,60','PrivateShift,PrivateRef,UNKNOWN,1',
    'PrivateShift,PrivateRef,60.001,OPEN','PrivateShift,PrivateRef,2,60.001']){
    assert.throws(()=>I.parse(m,obs(bad),1),privateError);
  }
});

test('Reject lossy timestamps, malformed keys, out-of-order arrivals and surplus cells without echoing values',()=>{
  const m=manifest(sample),o=obs(handoff);
  for(const v of ['open','unknown','-4','+4',' 4','4.','4.0000','4e0','Infinity','NaN','2"','"2','4é','=PrivateCell']){
    for(const pair of [[v,'OPEN'],['UNKNOWN',v]])assert.throws(()=>I.parse(m,obs('PrivateShift,PrivateRef,'+pair.join(','))),privateError);
  }
  for(const shift of ['','-Private','+Private','=Private',' Private','Private ','Private.1','A'.repeat(41),'é']){
    assert.throws(()=>I.manifest(m.replace('PrivateShift',shift)),privateError);
  }
  for(const bad of [null,'',manifest(),m.replace('due_s','PrivateField'),m.replace('kg','kg,PrivateField'),
    m.replace('1.001,60','1.001,0'),m.replace('601','-1'),manifest(sample,sample),manifest(sample,'PrivateShift,'),
    manifest(sample,sample.replace('PrivateRef,1.001','other,0')),manifest(sample+',PrivateField'),m+'\n'])
    assert.throws(()=>I.parse(bad,o),privateError);
  assert.throws(()=>I.manifest(manifest(sample,sample.replace('Shift','Shift2'),sample)),/Manifest line 4.*repeats/);
  for(const bad of [null,'',o+'\n',o.replace('ref','id'),o.replace('bay_s','PrivateHeader'),o.replace('60','60\t')])
    assert.throws(()=>I.parse(m,bad),privateError);
  for(const minutes of [0,1.5,1441,'480',NaN])assert.throws(()=>I.parse(m,o,minutes),/minutes/);
});

test('Enforce shift, per-shift and grouped row caps even when the extra row has no final newline',()=>{
  const shifts=Array.from({length:100},(_,i)=>sample.replace('PrivateShift','D'+i));
  assert.equal(I.manifest(manifest(...shifts)).length,100);
  assert.throws(()=>I.manifest(manifest(...shifts,sample)),/100 shifts/);
  const row='S,R,0,1,1,1,1,1,0\n';
  assert.throws(()=>I.manifest(I.manifestHeader+'\n'+row.repeat(100001).trimEnd()),/100,000/);
  assert.throws(()=>I.manifest(I.manifestHeader+'\n'+row.repeat(250001).trimEnd()),/250,000/);
  assert.throws(()=>I.parse(manifest(sample),I.observationHeader+'\n'+'S,R,,\n'.repeat(250001).trimEnd()),/250,000/);
});

test('Browser script uses the same grouped import and blank template as Node',()=>{
  const ctx={};
  for(const file of ['shift-input','replay-input'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../kit/'+file+'.js'),'utf8'),ctx);
  const m=manifest(sample),o=obs(handoff);
  const expected=I.parse(m,o);
  assert.deepEqual(structuredClone(ctx.ShiftReplayInput.parse(m,o)),expected);
  assert.deepEqual(structuredClone(ctx.ShiftReplayInput.templates(expected)),I.templates(expected));
});
