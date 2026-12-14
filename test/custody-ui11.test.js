'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page,upload}=require('./browser9.js');
const C=require('../kit/custody.js');

const open=()=>page(false,{location:{hash:'#custody'}});
const text=h=>h.el('body').textContent;
function scan(h,key,value){
  h.change(key,String(value));
  let prevented=false;
  h.el(key).onkeydown({key:'Enter',preventDefault(){prevented=true;}});
  assert(prevented);
}
async function exportLog(h){
  h.click('custJSON');
  return JSON.parse(await h.downloads.at(-1).text());
}

test('custody deep link starts with a mistaken label, retains evidence after synthetic repair and can return',async()=>{
  const h=open();
  assert.equal(h.el('error').textContent,'');
  assert.match(text(h),/PK-102 · Unsafe · held/);
  assert.match(text(h),/Scanned label names a different parcel/);
  h.click('custRepair');
  assert.match(text(h),/PK-102 · Confirmed on time/);
  assert.match(text(h),/Scanned label names a different parcel/);
  assert.match(text(h),/Applied v2/);
  assert.deepEqual(await exportLog(h),C.correctionDemo());
  h.click('custCSV');
  assert.equal(await h.downloads.at(-1).text(),C.csv(C.run(C.correctionDemo())));
  h.click('custUndoDemo');
  assert.deepEqual(await exportLog(h),C.demo());
  h.click('custQueue');
  h.change('custFilter','held');
  assert(h.find('custRow2'));assert(!h.find('custRow3'));
  h.click('custRow1');
  assert.match(text(h),/PK-103 · Unsafe · held/);
  assert.match(text(h),/wrong outlet/);
  assert(!h.find('custRepair'));
});

test('receipt stepping exposes a delayed verification and a conflicting witness without truncating exports',async()=>{
  const h=open();
  scan(h,'custThrough',24);
  assert(h.el('custAdd').disabled);
  assert.match(text(h),/PK-105 · Unsafe · held/);
  h.click('custNext');
  assert.match(text(h),/PK-105 · Confirmed late/);
  assert.match(text(h),/1 ms late/);
  h.click('custCSV');
  assert.equal(await h.downloads.at(-1).text(),C.csv(C.run(C.demo(),25)));
  assert.deepEqual(await exportLog(h),C.demo());
  h.change('custThrough',30);h.click('custGo');
  assert.match(text(h),/PK-106 · Confirmed on time/);
  h.click('custNext');
  assert.match(text(h),/PK-106 · Unsafe · held/);
  assert.match(text(h),/conflicting payloads/);
  h.click('custPrev');
  assert.match(text(h),/PK-106 · Confirmed on time/);
  scan(h,'custThrough',0);assert(h.el('custPrev').disabled);
  h.click('custLatest');assert(h.el('custNext').disabled);assert(!h.el('custAdd').disabled);
  scan(h,'custThrough',42);assert.match(h.el('error').textContent,/boundary/);
});

test('a keyboard scanner can find a body and append an independent outlet observation',async()=>{
  const h=open();
  scan(h,'custLookup','NOMATCH');
  assert.match(h.el('custFeedback').textContent,/Unknown/);
  assert(h.el('custAdd').disabled);
  assert(h.el('custRepair').disabled);
  scan(h,'custLookup','BIN-24');
  assert.match(text(h),/PK-104 · Pending/);
  h.click('custAdd');
  assert.equal(h.el('custType').value,'outlet');
  h.click('custSubmit');assert.match(h.el('error').textContent,/number/);
  const observed={id:'Final04',body:'BIN-24',device:'Leave7',at:90000,label:'PK-104',revision:1,route:'Hill'};
  for(const [key,v] of Object.entries(observed))scan(h,'custScan'+key,v);
  h.click('custSubmit');
  assert.match(text(h),/PK-104 · Confirmed on time/);
  assert.match(text(h),/Receipt 42 · accepted/);
  h.click('close');h.click('custodyTab');
  const actual=await exportLog(h);
  assert.deepEqual(actual.events.at(-1),{...observed,parcel:'PK-104',type:'outlet'});
  assert.equal(C.run(actual).summary.confirmed,4);
  scan(h,'custLookup','PK-102');
  assert(!h.find('custRepair')); // No generated recovery on a manually edited log.
});

test('invalid JSON and unsupported rows preserve the log, pasted aliases and uploads remain inspectable',async()=>{
  const h=open();
  h.click('custImport');
  h.change('custPaste','{SECRET DATA');h.click('custParse');
  assert.match(h.el('error').textContent,/valid custody JSON/);
  assert.doesNotMatch(h.el('error').textContent,/SECRET/);
  const bad=C.demo();bad.events[1].body='<SECRET>';
  await upload(h,'custFile',new Blob([JSON.stringify(bad)]));
  assert.match(h.el('error').textContent,/anonymous code/);
  assert.doesNotMatch(h.el('error').textContent,/SECRET/);
  h.click('custBack');assert.deepEqual(await exportLog(h),C.demo());
  h.click('custImport');
  h.change('custPaste',JSON.stringify(C.demo()));h.click('custParse');
  assert.match(text(h),/Imported log/);
  assert(!h.find('custRepair'));
  h.click('custAdd');assert.equal(h.el('custType').value,'reset');
  h.change('custType','print');assert(!h.find('custScanafter'));assert(h.find('custScanrevision'));
  h.click('custBack');
  h.click('custImport');await upload(h,'custFile',new Blob([JSON.stringify(C.correctionDemo())]));
  assert.deepEqual(await exportLog(h),C.correctionDemo());
  scan(h,'custLookup','PK-102');
  assert.match(text(h),/PK-102 · Confirmed on time/);
  assert(!h.find('custUndoDemo'));
});

test('ambiguous aliases require an explicit manifest selection and both tables paginate',async()=>{
  const h=open();
  const parcels=Array.from({length:21},(_,i)=>({id:'P'+i,body:i===20?'P0':'B'+i,route:'R',due:1000}));
  const events=Array.from({length:21},(_,i)=>({id:'E'+i,body:'P0',parcel:'P20',type:'print',device:'Printer',revision:1,at:i}));
  h.click('custImport');await upload(h,'custFile',new Blob([JSON.stringify({version:1,parcels,events})]));
  scan(h,'custLookup','P0');assert.match(h.el('custFeedback').textContent,/Ambiguous/);
  assert(h.el('custAdd').disabled);
  h.click('custQueue');assert(h.el('custEarlier').disabled);
  h.click('custLater');assert(h.el('custLater').disabled);
  h.click('custRow0');assert.match(text(h),/P20 · Pending/);
  assert(h.el('custNewer').disabled);assert.match(text(h),/21–21 of 21/);
  h.click('custOlder');assert(h.el('custOlder').disabled);assert.match(text(h),/1–20 of 21/);
});

test('manual recovery from an imported mismatch requires six actual observations',async()=>{
  const h=open(),initial=C.demo(),changed=C.correctionDemo();
  h.click('custImport');await upload(h,'custFile',new Blob([JSON.stringify(initial)]));
  for(const e of changed.events.slice(initial.events.length)){
    h.click('custAdd');
    assert.equal(h.el('custType').value,e.type);
    for(const key of ['id','body','device','at',...C.fields[e.type]]){
      assert.equal(h.el('custScan'+key).value,'');
      scan(h,'custScan'+key,e[key]);
    }
    h.click('custSubmit');
    assert.equal(h.el('error').textContent,'');
    if(e.type!=='outlet')assert.match(text(h),/PK-102 · Pending/);
  }
  assert.match(text(h),/PK-102 · Confirmed on time/);
  assert.deepEqual(await exportLog(h),changed);
});
