'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {page}=require('./browser9.js');
const N=require('../kit/network.js');
const S=require('../kit/stress.js');

function scenario(){
  const timers=[];
  const h=page(false,{setTimeout(fn,ms){if(ms<1000)timers.push(fn);return 1;}});
  function flush(){
    let limit=200;
    while(timers.length&&--limit>0)timers.shift()();
    assert(limit>0,'The delay study did not finish.');
  }
  h.click('networkStudy');
  flush();
  h.click('netStress');
  return {...h,flush,step:()=>timers.shift()()};
}

test('stress matrix reconciles the worst case, individual losses, local times and selected schedule',async()=>{
  const h=scenario();
  assert(h.el('modal').classList.contains('roomy'));
  assert.equal(h.el('stressInbound').value,'West');
  assert(h.el('stressRun').disabled);
  h.step();
  assert.match(h.el('stressDone').textContent,/1 of 70 scenarios/);
  h.flush();
  assert.equal(h.el('error').textContent,'');
  assert.match(h.el('stressResults').textContent,/902 → 1,453 worst case/);
  assert.match(h.el('stressResults').textContent,/costs 209/);
  assert.match(h.el('stressResults').textContent,/Minimum 1,233/);
  assert.equal(h.el('stressCell4_5').getAttribute('aria-pressed'),'true');
  assert.match(h.el('stressPreview').textContent,/1,660 on time/);
  assert.match(h.el('stressPreview').textContent,/09:25 and leaves .*09:40/);
  h.click('stressPreserve');
  assert.equal(h.el('stressCell4_3').getAttribute('aria-pressed'),'true');
  assert.match(h.el('stressPreview').textContent,/1,876 on time/);
  h.click('stressBest');
  h.click('stressDelta');
  assert.match(h.el('stressMatrix').textContent,/-209/);
  assert.equal(h.el('stressCell4_5').getAttribute('aria-pressed'),'true');
  h.click('stressCell3_5');
  assert.match(h.el('stressPreview').textContent,/-209 net/);
  h.click('stressCount');
  assert.equal(h.el('stressCell3_5').getAttribute('aria-pressed'),'true');
  h.click('stressCell0_0');
  assert(h.el('stressApply').disabled);
  const ref=N.demo();
  ref.legs[0].delay=75;
  h.click('stressCSV');
  assert.equal(await h.downloads.at(-1).text(),S.csv(S.run(ref,'West','Early')));
  // Pick a hypothetical 105 min inbound delay. Apply the departure change only.
  h.click('stressCell6_2');
  assert.match(h.el('stressPreview').textContent,/105 min late/);
  h.click('stressApply');
  h.click('netSave');
  ref.legs[2].depart+=10;
  assert.deepEqual(JSON.parse(await h.downloads.at(-1).text()),N.normalize(ref));
});

test('switch inbound, reject malformed delays, export custom rows and leave the original plan intact',async()=>{
  const h=scenario();
  h.click('stressCancel');
  h.flush();
  assert.equal(h.find('stressMatrix'),null);
  assert.equal(h.el('stressRun').disabled,false);
  h.change('stressInbound','South');
  for(const entry of ['10','0,','1.5,2','5,5','10,43201']){
    h.change('stressDelays',entry);
    h.click('stressRun');
    h.flush();
    assert.match(h.el('error').textContent,/delays/);
    assert.equal(h.find('stressApply'),null);
  }
  h.change('stressDelays','90, 0');
  h.click('stressRun');
  h.flush();
  assert.equal(h.el('error').textContent,'');
  assert.equal(h.find('stressCell2_0'),null);
  assert.match(h.el('stressCell0_0').getAttribute('title'),/^0 min inbound/);
  h.click('stressCSV');
  const ref=N.demo();
  ref.legs[0].delay=75;
  assert.equal(await h.downloads.at(-1).text(),S.csv(S.run(ref,'South','Early',[0,90])));
  h.change('stressDelays','45,60');
  assert.equal(h.find('stressApply'),null);
  h.click('stressRun');
  h.step();
  h.click('stressBack');
  h.flush();
  h.click('netSave');
  assert.deepEqual(JSON.parse(await h.downloads.at(-1).text()),N.normalize(ref));
});

test('closing a sweep before completion cannot change a subsequent modal',()=>{
  const h=scenario();
  h.step();
  h.click('close');
  h.click('files');
  h.flush();
  assert(h.find('saveProject'));
  assert.equal(h.find('stressMatrix'),null);
});
