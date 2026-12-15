'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const input=require('../kit/shift-input.js');
const raw=readFileSync(join(__dirname,'../examples/shift-manifest.csv'),'utf8');
const header='ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review';
const csv=(...rows)=>[header,...rows].join('\n')+'\n';
const sample='PrivateRef,0,60,1.001,605,280,113,1';
const one={ref:'PrivateRef',at:0,due:60000,mass:1.001,length:.605,width:.28,height:.113,review:true};
const privateError=e=>Boolean(e.message&&!/PrivateRef|PrivateField|PrivateValue/.test(e.message));

test('Mixed freight survives conversion, including manual review, a mailer and a pallet',()=>{
  const rows=input.parse(raw,5);
  assert.equal(rows.length,12);
  assert.equal(rows[0].review,false);
  assert.deepEqual(rows[1],{...rows[0],ref:'DEMO-02',due:90000,review:true});
  assert.deepEqual(rows[2],{ref:'DEMO-03',at:125,due:120000,mass:.05,
    length:.245,width:.16,height:.014,review:false});
  assert.equal(rows[4].length,1.2);
  assert.equal(rows[4].mass,340);
  assert.equal(input.stringify(rows,5),raw);
  assert.throws(()=>input.parse(raw,4),/deadline/);
});

test('Preserve input order at ties, leading zeroes, millisecond precision and inclusive endpoints',()=>{
  const file=csv('Z,0,0,.001,1,1,1,0','z,0,.001,0.051,333,123,54,1',
    '007,0,86399.999,0.1,300,240,100,0','A,1.001,2.125,1.001,1001,2002,3003,0',
    'ABC_9-x,86400,86400,1000000,1000000,1000000,1000000,1');
  const quoted='\ufeff'+file.trimEnd().split('\n').map(line=>line.split(',').map(c=>'"'+c+'"').join(',')).join('\r\n');
  const rows=input.parse(file,1440);
  assert.deepEqual(input.parse(quoted,1440),rows);
  assert.deepEqual(input.parse(file.replaceAll('\n','\r'),1440),rows);
  assert.deepEqual(rows.map(r=>r.ref),['Z','z','007','A','ABC_9-x']);
  assert.deepEqual(rows.map(r=>r.at),[0,0,0,1001,86400000]);
  assert.deepEqual(rows.map(r=>r.due),[0,1,86399999,2125,86400000]);
  assert.deepEqual(input.parse(input.stringify(rows,1440),1440),rows);
  assert.deepEqual(input.parse(csv(sample),1),[one]);
  assert.equal(input.parse(csv('A,28800,28800,1,1,1,1,0'))[0].at,28800000);
  assert.throws(()=>input.parse(csv('A,28800.001,28800.001,1,1,1,1,0')),/arrival/);
});

test('Reject malformed, out-of-order and formula-like CSV cells without replaying private values',()=>{
  const broken=[
    '',header,csv(sample,sample),csv(sample,'','B,0,60,1,1,1,1,0'),
    csv('Other,0.001,1,1,1,1,1,0',sample),csv(sample+',PrivateValue'),
    csv(sample.slice(0,-2)),csv(sample).replace('review','PrivateField'),
    csv(sample).replace('kg,length_mm','length_mm,kg'),
    csv(sample).replace('kg','kg,PrivateField'),csv(sample).replace('kg','kg\t')
  ];
  for(const [col,bad] of [
    [0,['','-PrivateRef','+PrivateRef','=PrivateRef','@PrivateRef',' PrivateRef','PrivateRef ','PrivateRef.1','"PrivateRef','P'.repeat(41),'é']],
    [1,['','-0','+1','60.001','1.0000','8e0','0.','PrivateValue']],
    [2,['','-1','60.001','3.1234',' 3','1e0','PrivateValue']],
    [3,['','0','0.0001','1.0010','-1','+1','1e2','NaN','Infinity','1000000.001','PrivateValue']],
    [4,['','0','-1','1.0','1000001','PrivateValue']],[5,['1e2','-0']],[6,['+2','0.1',' ']],
    [7,['','01','true','false','2','1.0','PrivateValue']]
  ]){
    for(const value of bad){
      const cells=sample.split(',');
      cells[col]=value;
      broken.push(csv(cells.join(',')));
    }
  }
  for(const file of broken)assert.throws(()=>input.parse(file,1),privateError);
  assert.throws(()=>input.parse(csv('PrivateRef,1.001,1,1,1,1,1,0')),/deadline/);
  assert.throws(()=>input.parse(csv(sample,sample)),/line 3.*repeats/);
  assert.throws(()=>input.parse(null),/CSV/);
  assert.throws(()=>input.parse('x'.repeat(16000001)),/characters/);
});

test('Programmatic validation clones rows and never coerces, rounds or exports extra fields',()=>{
  const src=Object.freeze([Object.freeze({...one})]);
  const out=input.validate(src);
  assert.notEqual(out,src);
  assert.notEqual(out[0],src[0]);
  out[0].ref='Other';
  assert.deepEqual(src,[one]);
  assert.equal(input.stringify(src),csv(sample));
  const wrong=[null,{},[],new Array(1),[null],[one,one],[{...one,at:1},{...one,ref:'Other'}],
    [Object.create(one)],[{...one,PrivateField:'PrivateValue'}]];
  for(const change of [{ref:1},{ref:'=PrivateRef'},{mass:.0005},{mass:NaN},{mass:Infinity},
    {mass:'PrivateValue'},{length:.3001},{width:0},{height:1000.001},{review:1},{review:'0'},
    {at:.1},{at:-1},{at:60001},{due:1.1},{due:60001},{at:5,due:4}]){
    wrong.push([{...one,...change}]);
  }
  for(const rows of wrong){
    assert.throws(()=>input.validate(rows,1),privateError);
    assert.throws(()=>input.stringify(rows,1),privateError);
  }
  for(const minutes of [0,1.5,-1,1441,Infinity,NaN,'480',null]){
    assert.throws(()=>input.validate(src,minutes),/minutes/);
    assert.throws(()=>input.stringify(src,minutes),/minutes/);
    assert.throws(()=>input.parse(csv(sample),minutes),/minutes/);
  }
});

test('100,000 arrivals round-trip without reordering and surplus rows cannot be truncated',()=>{
  const refs=Array.from({length:100000},(_,i)=>'R'+String(100000-i).padStart(6,'0'));
  const file=header+'\n'+refs.map((ref,i)=>[ref,i/1000,120,(i+1)/1000,i+1,280,113,i%2].join(',')).join('\n')+'\n';
  const rows=input.parse(file,2);
  assert.equal(rows.length,100000);
  assert.deepEqual(rows.map(r=>r.ref),refs);
  assert.equal(input.stringify(rows,2),file);
  assert.throws(()=>input.parse(file+sample+'\n'),/100,000/);
  assert.throws(()=>input.parse(file+'\n'+sample+'\n'),/100,000/);
  assert.throws(()=>input.validate([...rows,one]),/100,000/);
});

test('Standalone browser module has the same behavior as CommonJS',()=>{
  const browser={};
  runInNewContext(readFileSync(require.resolve('../kit/shift-input.js'),'utf8'),browser);
  const rows=browser.ShiftInput.parse(raw);
  assert.equal(JSON.stringify(rows),JSON.stringify(input.parse(raw)));
  assert.equal(browser.ShiftInput.stringify(input.validate(rows)),raw);
  assert.throws(()=>browser.ShiftInput.parse(csv(sample,sample)),privateError);
});
