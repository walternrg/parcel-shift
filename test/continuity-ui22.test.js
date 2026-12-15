'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {page}=require('./browser9.js'),D=require('../kit/continuity.js'),I=require('../kit/replay-input.js');
const demo=require('../examples/continuity.json');

test('Offline recovery chart keeps both the main result and its failed earlier probe visible',async()=>{
  const h=page(false,{location:{hash:'#continuity'}}),{el,click}=h;
  assert.equal(el('error').textContent,'');
  const text=el('cnView').textContent;
  assert.match(text,/24 of 24 shifts passed from 02:59 to 04:01/);
  assert.match(text,/Earlier stop failed/);assert.match(text,/18 of 24 shifts missed/);
  assert.match(text,/3 m route · Move 16 waiting places/);
  assert.match(text,/4,794/);assert.match(text,/9,096/);
  assert.match(el('cnPoint').textContent,/03:04 · Peak 154/);
  click('cnBar179');assert.ok(el('cnPrev').disabled);
  assert.match(el('cnPoint').textContent,/02:59 · Peak 151/);
  click('cnNext');assert.equal(el('cnMinute').value,'180');
  el('cnMinute').value=241;el('cnMinute').oninput();assert.ok(el('cnNext').disabled);
  click('cnCase0');assert.match(el('cnCaseInfo').textContent,/First failure/);
  click('cnCase32');assert.match(el('cnCaseInfo').textContent,/Peak in screening/);
  click('cnRare');assert.match(el('cnReadout').textContent,/173 waiting/);
  assert.match(el('cnTrace').textContent,/47\.740 s over capacity/);
  const t=el('cnEvent').value;click('cnBack');assert.equal(Number(el('cnEvent').value),Number(t)-1);
  click('cnHide');assert.ok(el('cnTrace').hidden);
  click('cnPeak');assert.match(el('cnReadout').textContent,/154 waiting/);
  click('cnSave');assert.deepEqual(JSON.parse(await h.downloads[0].text()),{...demo,replication:require('../examples/continuity-audit.json')});
  click('cnEdit');el('cnFromS').value=12;click('cnNow');
  assert.ok(el('cnSave').hidden);assert.match(el('error').textContent,/staging/);
  click('cnExample');const pending=click('cnRerun');click('cnCancel');await pending;
  assert.ok(h.find('cnEdit')&&h.find('cnFirst')&&el('cnSave').hidden);
  click('close');click('pcContinuity');assert.equal(el('cnRule').value,'fixed');
  assert.equal(el('cnFromE').value,'0');
});

test('Local files in the browser agree with the exported settings and omit private codes',async()=>{
  const h=page(false,{location:{hash:'#search'}}),{el,click}=h;
  click('psContinuity');click('cnEdit');
  for(const [id,v] of Object.entries({FromE:0,FromS:0,Route1:'',Route2:'',Rule:'fixed',Earliest:240}))el('cn'+id).value=v;
  click('cnSettings');const s=JSON.parse(await h.downloads.at(-1).text());
  const file=(id,t)=>I.manifestHeader+'\nPrivate-'+id+',Private-X,'+t+',600,8,620,400,320,0\n';
  const a=file('A',0),b=file('B',1);
  const select=t=>{
    el('cnFirst').files=[new Blob([a])];el('cnSecond').files=[new Blob([t])];
    return click('cnFiles');
  };
  await select(file('B',0));assert.match(el('error').textContent,/identical demand/);
  await select(b);assert.equal(el('error').textContent,'');
  click('cnSave');
  const body=await h.downloads.at(-1).text();
  click('cnPeak');assert.match(el('cnReadout').textContent,/0 waiting/);assert.equal(h.find('cnRare'),null);
  assert.doesNotMatch(body,/Private-|"rows"|"ref"/);
  const group=x=>I.manifest(x,s.plan.minutes).map(({rows})=>({rows}));
  assert.deepEqual(JSON.parse(body),D.run(s,group(a),group(b)));
});

test('The embedded background worker matches a command-line study and fails cleanly on repeated seeds',()=>{
  const h=page(),script=h.el('continuityWorker').textContent;
  const out=[],ctx={self:{postMessage:r=>out.push(JSON.parse(JSON.stringify(r)))},structuredClone};
  vm.runInNewContext(script,ctx);
  const s=D.example();
  Object.assign(s,{routes:s.routes.slice(0,1),fromExceptions:0,fromStage:0,earliest:240,rule:'fixed',lag:0});
  s.plan.volume=4;
  const groups=[[{seed:41}],[{seed:42}]];
  ctx.self.onmessage({data:{settings:s,groups}});
  assert.deepEqual(out.at(-1).result,D.run(s,...groups));
  assert.ok(out.some(x=>x.progress?.phase==='check'));
  ctx.self.onmessage({data:{settings:s,groups:[groups[0],groups[0]]}});
  assert.match(out.at(-1).error,/distinct seed/);
});
