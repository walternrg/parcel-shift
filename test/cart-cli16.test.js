'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {execute}=require('../tools/cart.js');
const C=require('../kit/cart.js'),K=require('../kit/cart-check.js'),F=require('../kit/cart-field.js');
const cli=require.resolve('../tools/cart.js');
const sample=require.resolve('../examples/shift-manifest.csv');
const observed=require.resolve('../examples/cart-observations.csv');
const csv='ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review\n'+
  'Private-A,0,70,12,600,380,320,0\nPrivate-B,0.125,90,7,600,380,320,0\n'+
  'Private-C,3,600,180,700,500,310,1\n';
function invoke(args,input='',ok=true){
  const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',input});
  assert.equal(result.status,ok?0:1,result.stderr);
  if(ok){assert.equal(result.stderr,'');return result.stdout;}
  assert.equal(result.stdout,'');
  assert.match(result.stderr,/^Parcel Shift /);
  assert.doesNotMatch(result.stderr,/Private-|\.js:\d+|\n\s+at /);
}

test('The default cart comparison counts a dedicated operator and the full bay handoff',()=>{
  const s=JSON.parse(execute([]));
  assert.equal(s.checked,true);
  assert.equal(s.demand,'synthetic');
  assert.deepEqual([s.floorStaff,s.cartOperators,s.minutes],[4,1,480]);
  assert.deepEqual([s.baseCart.distance,s.trialCart.distance],[12,5]);
  assert.deepEqual([s.base.onTime,s.trial.onTime,s.gained,s.lost],[1110,1995,885,0]);
  for(const r of [s.base,s.trial]){
    assert.equal(r.offered,2000);
    assert.equal(r.onTime+r.late,r.delivered);
    assert.equal(r.delivered+r.staged+r.special+r.riding+r.upstream,r.offered);
  }
});

test('Summary and settings stay anonymous, opt-in exports share checked histories and row order',()=>{
  const output=format=>invoke(['--manifest','-','--export',format],csv);
  const text=output('summary'),cart=output('cart');
  assert.doesNotMatch(text+cart,/Private-|arrival_s|"ref"|"rows"|"items"/);
  const s=JSON.parse(text),r=JSON.parse(output('report'));
  assert.equal(s.demand,'manifest');
  assert.equal(s.base.offered,3);
  assert.equal(s.base.special,1);
  assert.deepEqual(JSON.parse(cart),C.defaults);
  for(const key of ['base','trial']){
    assert.ok(K.check(r[key]).ok);
    assert.deepEqual(r[key].summary,s[key]);
    assert.deepEqual(r[key].items.map(row=>row.ref),['Private-A','Private-B','Private-C']);
  }
  const changes=output('changes');
  assert.equal(changes,C.changes(r));
  assert.equal(Number(changes.split('\n')[1].split(',')[4]),r.base.items[0].trip+1);
});

test('Grouped roller estimates keep the original cart weights and hide item references',()=>{
  const varied=csv.split('\n')[0]+'\n'+Array.from({length:13},(_,i)=>
    'Private-'+i+',0,300,'+(10+i/100)+',600,380,320,0\n').join('');
  const summary=invoke(['--manifest','-'],varied);
  assert.equal(JSON.parse(summary).grouped,true);
  assert.doesNotMatch(summary,/Private-|"ref"/);
  const {base}=JSON.parse(invoke(['--manifest','-','--export','report'],varied));
  for(const trip of base.trips){
    const kg=trip.indices.reduce((sum,i)=>sum+base.floor.rows[i].mass,0);
    assert.ok(Math.abs(kg-trip.mass)<1e-9);
  }
});

test('Custom settings merge once, a supplied trial replaces the five-metre override',()=>{
  const pick=(flag,value)=>JSON.parse(invoke(['--manifest',sample,flag,'-'],JSON.stringify(value)));
  const s=pick('--cart',{batch:1,distance:21,load:3.25});
  assert.deepEqual(s.baseCart,{...C.defaults,batch:1,distance:21,load:3.25});
  assert.deepEqual(s.trialCart,{...s.baseCart,distance:5});
  const alternative=pick('--trial',{capacity:10});
  assert.deepEqual(alternative.trialCart,{...C.defaults,capacity:10});
  assert.ok(alternative.trial.special>alternative.base.special);
  const rest=pick('--cart',{breakAt:0,pause:15});
  assert.equal(rest.trialCart.pause,15);
  assert.equal(rest.base.onTime,0);
  const p=pick('--plan',require('../kit/shift.js').defaults('returns'));
  assert.equal(p.minutes,360);
  assert.equal(p.base.offered,12);
});

test('Timed observations score the current cart without replacing the comparison speed',()=>{
  const s=JSON.parse(invoke(['--manifest',sample,'--observations',observed,'--cart','-'],'{"speed":1.45}'));
  assert.deepEqual(s.calibration,F.analyze(F.example(),s.baseCart));
  assert.equal(s.calibration.entered.speed,1.45);
  assert.notEqual(s.calibration.fitted.speed,1.45);
  assert.equal(s.baseCart.speed,s.trialCart.speed);
  const r=JSON.parse(execute(['--manifest',sample,'--observations',observed,'--export','report']));
  assert.deepEqual(r.calibration,F.analyze(F.example(),r.base.plan));
  assert.equal(r.calibration.fitted.check.n,5);
});

test('Parser failures emit no partial result, path, invalid option or private cell',()=>{
  assert.match(execute(['--help']),/--observations/);
  for(const args of [['--Private-unknown'],['--export','Private-format'],['--trial'],
    ['--cart','Private-missing.json'],['--plan','-','--manifest','-'],
    ['--trial','-','--observations','-'],['--cart','-','--cart','Private-file'],
    ['--export','changes','--observations',observed]])invoke(args,'',false);
  for(const [key,input] of [['--plan','{"Private-A":1}'],['--cart','{"Private-A":}'],
    ['--trial','["Private-B"]'],['--trial','{"Private-B":3}'],
    ['--observations','Private-C'],['--manifest',csv.replace('Private-B','Private-A')]])
    invoke([key,'-'],input,false);
});

test('Neither a failed nor throwing checker can release any output format',()=>{
  const id=require.resolve('../kit/cart-check.js');
  try{
    for(const format of ['summary','changes','cart','report']){
      let calls=0;
      require.cache[id].exports={check(){
        calls++;
        if(format==='cart')throw Error('Private-check');
        return {ok:calls!==2,errors:['Private-check']};
      }};
      assert.throws(()=>execute(['--manifest',sample,'--export',format]),
        e=>/Independent cart check failed/.test(e.message)&&!e.message.includes('Private-'));
      assert.equal(calls,format==='cart'?1:2);
    }
  }finally{require.cache[id].exports=K;}
});
