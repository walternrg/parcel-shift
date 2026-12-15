'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const B=require('../kit/backtest.js'),C=require('../kit/cart.js'),I=require('../kit/replay-input.js');
const cli=require.resolve('../tools/backtest.js');
const digest=s=>createHash('sha256').update(s).digest('hex');

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'Private-backtest-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  function write(name,data){
    const p=path.join(dir,'Private-'+name);
    fs.writeFileSync(p,data);
    return p;
  }
  const settings=B.example(),config='\uFEFF'+JSON.stringify(settings);
  const shifts=['Private-A','Private-B','Private-C'];
  const manifest=[I.manifestHeader,...shifts.map(s=>s+',Private-X,0,600,7,620,400,320,0')].join('\r\n')+'\r\n';
  const [day]=I.manifest(manifest,settings.plan.minutes);
  const trip=C.run(settings.plan,day.rows,settings.cart);
  assert.ok(trip.items[0].end>0&&trip.items[0].end<600000);
  const observed=value=>[I.observationHeader,...shifts.map(s=>s+',Private-X,0,'+value).reverse()].join('\n')+'\n';
  const exact=observed(trip.items[0].end/1000);
  const files=[write('settings.json',config),write('manifest.csv',manifest)],receipt=path.join(dir,'Private-receipt.json');
  const invoke=(code,...args)=>{
    const r=spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.equal(r.status,code,r.stderr);
    assert.doesNotMatch(r.stdout+r.stderr,/Private-|backtest\.js:\d+/);
    if(code===1){
      assert.equal(r.stdout,'');
      assert.match(r.stderr,/No report produced/);
      return;
    }
    assert.equal(r.stderr,'');
    return JSON.parse(r.stdout);
  };
  const freeze=()=>{
    const bound=invoke(0,'--freeze',...files);
    write('receipt.json',JSON.stringify(bound));
    return bound;
  };
  const check=(value=exact,code=0)=>invoke(code,'--check',receipt,...files,write('observations.csv',value));
  return {config,manifest,exact,observed,files,write,freeze,check,invoke};
}

test('CLI binds exact input bytes before scoring and distinguishes failed predictions from missing evidence',t=>{
  const {config,manifest,exact,observed,freeze,check}=fixture(t);
  const receipt=freeze();
  assert.deepEqual(Object.keys(receipt).sort(),['format','manifestSha256','modelSha256','settingsSha256','version']);
  assert.equal(receipt.format,'parcel-shift/backtest-v1');
  assert.equal(receipt.version,require('../package.json').version);
  assert.match(receipt.modelSha256,/^[a-f0-9]{64}$/);
  assert.equal(receipt.settingsSha256,digest(config));
  assert.equal(receipt.manifestSha256,digest(manifest));
  assert.deepEqual(freeze(),receipt);
  const result=check();
  assert.equal(result.status,'within');
  assert.deepEqual(result.receipt,receipt);
  assert.equal(result.observationsSha256,digest(exact));
  const miss=check(observed(601),2);
  assert.equal(miss.status,'mismatch');
  assert.notEqual(miss.observationsSha256,result.observationsSha256);
  assert.equal(check(observed('UNKNOWN'),3).status,'incomplete');
  check(exact.trim().split('\n').slice(0,-1).join('\n'),1);
});

test('Version, model hash, extra receipt fields and even harmless settings or manifest edits invalidate the freeze',t=>{
  const {config,manifest,exact,write,freeze,check}=fixture(t);
  const receipt=freeze();
  for(const changes of [{version:'0.0.0'},{modelSha256:'f'.repeat(64)},{note:'Private-unknown'}]){
    write('receipt.json',JSON.stringify({...receipt,...changes}));
    check(exact,1);
  }
  write('receipt.json',JSON.stringify(receipt));
  write('settings.json',config+'\n');check(exact,1);
  write('settings.json',config);
  write('manifest.csv',manifest.replaceAll('\r\n','\n'));check(exact,1);
});

test('Freeze rejects invalid files without emitting partial results or exposing names',t=>{
  const {files,invoke,write}=fixture(t);
  invoke(1,'--unknown','Private-arg');
  invoke(1,'--freeze',files[0]);
  invoke(1,'--freeze',files[0],'Private-missing.csv');
  invoke(1,'--freeze',files[0],write('bad.csv','Private-invalid'));
  invoke(1,'--freeze',files[0],write('binary.csv',Buffer.from([0xff,0xfe])));
  invoke(1,'--freeze',write('bad.json','{}'),files[1]);
  invoke(1,'--freeze',write('bad.json','Private-invalid'),files[1]);
});
