'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {page}=require('./browser9.js'),A=require('../kit/appointment.js');

function worker(){
  const out=[],self={postMessage:message=>out.push(structuredClone(message))};
  vm.runInNewContext(page().el('continuityWorker').textContent,{self,structuredClone});
  return (settings,groups)=>{
    out.length=0;
    self.onmessage({data:structuredClone({kind:'appointment',settings,groups})});
    assert.doesNotMatch(JSON.stringify(out),/Private-|"rows"|"ref"|"items"/);
    return out.slice();
  };
}
function group(ref,at){
  return [{rows:[{ref:'Private-'+ref,at,due:at,mass:8,length:.62,width:.4,height:.32,review:false}]}];
}

test('The offline appointment worker reports each tested lead and checks the locked choice against local shifts',()=>{
  const run=worker(),s={...A.example(),maxAdvance:10,first:200,last:201};
  const a=group('First',s.from*1000),b=group('Other',s.from*1000+1);
  const messages=run(s,[a,b]),{result}=messages.pop();
  assert.equal(result.status,'passed');
  assert.equal(result.lead,10);
  assert.deepEqual(result,A.run(s,a,b));
  const phases=new Set(messages.map(({progress:p})=>p.phase+'/'+p.lead));
  assert.deepEqual([...phases],['screen/0','screen/5','screen/10','check/10']);
  assert.ok(messages.every(({progress:p})=>p.shift===1&&p.shifts===1&&p.checks>=1));
  const single=run(s,[a]).at(-1).result;
  assert.equal(single.status,'unchecked');
  assert.equal(single.check,null);
});

test('Invalid appointment samples produce one error and never expose private codes or a partial result',()=>{
  const run=worker(),s=A.example(),a=group('First',0),copy=group('Renamed',0),bad=group('Broken',1);
  bad[0].rows[0].mass=-1;
  for(const groups of [null,[],[a,group('Second',2),group('Third',3)],[a,copy],[a,bad],[a,[{seed:2}]]]){
    const messages=run(s,groups);
    assert.equal(messages.length,1);
    assert.deepEqual(Object.keys(messages[0]),['error']);
    assert.ok(messages[0].error);
  }
});
