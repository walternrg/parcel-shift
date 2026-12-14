'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const vm = require('node:vm');
const Arrivals = require('../kit/arrivals.js');
const {execute} = require('../kit/cli.js');
const Config = require('../kit/config.js');
const Engine = require('../kit/engine.js');

const cli = path.join(__dirname,'..','kit','cli.js');
const run = (...args)=>JSON.parse(execute(args));
const child = (argv,input)=>spawnSync(process.execPath,[cli,...argv],{input,encoding:'utf8'});
function pipe(argv,input) {
  const c = child(argv,input);
  assert.equal(c.status,0,c.stderr);
  assert.equal(c.stderr,'');
  return JSON.parse(c.stdout);
}

test('CSV round-trips timestamps, ties, exact cutoff, quoted cells, BOM and CRLF',()=>{
  const raw = '\uFEFF"arrival_s","kind"\r\n0,heavy\r\n.001,"regular"\r\n"0.001", flag\r\n60,regular\r\n';
  const expected = [{at:0,kind:'heavy'},{at:1,kind:'regular'},{at:1,kind:'flag'},{at:60000,kind:'regular'}];
  assert.deepEqual(Arrivals.parse(raw,1),expected);
  const canonical = 'arrival_s,kind\n0,heavy\n0.001,regular\n0.001,flag\n60,regular\n';
  assert.equal(Arrivals.stringify(expected,1),canonical);
  const ctx = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','kit','arrivals.js'),'utf8'),ctx);
  assert.equal(ctx.ShiftArrivals.stringify(ctx.ShiftArrivals.parse(raw,1)),canonical);
});

test('arrival parser and emitter reject unsupported rows without echoing data',()=>{
  const bad = ['', 'arrival_s,kind\n', 'arrival_s,kind,address\n1,flag,private',
    ...['2,private','1,flag,private','0,flag\n\n2,flag','0,flag\n\n','1,heavy\n0,regular',
      '1.0001,flag','-1,regular','+5,regular','3e1,regular','60.001,regular','1,=2+2','"0,regular'].map(s=>'arrival_s,kind\n'+s)];
  for (const text of bad) assert.throws(()=>Arrivals.parse(text,1),e=>!e.message.includes('private'));
  for (const rows of [[],Array(2),[{kind:'regular',at:1.1}],[{kind:'=1',at:5}],
    [{kind:'flag',at:60001}],[{kind:'regular',at:2},{kind:'heavy',at:1}]])
    assert.throws(()=>Arrivals.stringify(rows,1));
  assert.throws(()=>Arrivals.parse('1',1441),/Shift length/);
});

test('100,000-row feed is accepted without truncating an extra row',()=>{
  const raw = 'arrival_s,kind\n'+'0.1,regular\n'.repeat(99999)+'86400,flag\n';
  const rows = Arrivals.parse(raw);
  assert.equal(rows.length,100000);
  assert.equal(Arrivals.stringify(rows),raw);
  assert.throws(()=>Arrivals.parse(raw+'86400,flag\n'),/100,000/);
});

test('each public starter lists, exports a fresh project and validates its geometry',()=>{
  const templates = run('list');
  assert.ok(templates.length>=6);
  for (const {id} of templates) {
    const p = run('template',id);
    assert.deepEqual(p,Config.preset(id));
    const validation = run('validate','@'+id);
    assert.equal(validation.ok,true);
    assert.equal(validation.volume,p.volume);
    assert.equal(validation.stations.length,p.stations.length);
    assert.ok(validation.paths.every(e=>Number.isInteger(e.distance)&&e.distance>0));
  }
  assert.match(execute(['--help']),/--compare/);
});

test('JSON plans on stdin reject blocked paths without writing any stdout',()=>{
  const project = Config.preset('minimal');
  assert.equal(pipe(['validate','-'],JSON.stringify(project)).ok,true);
  project.obstacles = [{x:3,y:0,w:1,h:project.depth}];
  const result = child(['run','-'],JSON.stringify(project));
  assert.equal(result.status,1);
  assert.equal(result.stdout,'');
  assert.match(result.stderr,/path|aisle/i);
  const invalid = child(['validate','-'],'bad-json');
  assert.equal(invalid.status,1);
  assert.equal(invalid.stdout,'');
  assert.match(invalid.stderr,/JSON/);
});

test('seeded CSV export includes refusals, and importing it reproduces the full summary',()=>{
  const opts = ['--seed','773','--set','volume=500','--set','work.capacity=2','--set','work.seconds=80'];
  const data = execute(['arrivals','@minimal',...opts]);
  const original = run('run','@minimal',...opts);
  assert.equal(Arrivals.parse(data).length,500);
  assert.ok(original.counts.refused>0);
  assert.deepEqual(pipe(['run','@minimal','--feed','-','--seed','773',
    '--set','work.capacity=2','--set','work.seconds=80'],data),original);
});

test('stop and resume order matches the API, including a stop through cutoff',()=>{
  const opts = ['--stop','work,100,14400','--stop','work,22.501,60','--stop','work,60,80'];
  const m = new Engine.Model(Config.preset('minimal'));
  for (const [type,at] of [['stop',22501],['resume',60000],['stop',60000],['resume',80000],['stop',100000]])
    m.advance(at).command({type,id:'work'});
  m.advance(m.end);
  assert.deepEqual(run('run','@minimal',...opts),m.summary());
  const trace = run('trace','@minimal','1',...opts);
  assert.deepEqual(trace,m.trace(1));
  assert.ok(trace.some(e=>e.type==='stop'));
  assert.ok(trace.some(e=>e.type==='resume'));
  assert.throws(()=>run('trace','@minimal','0'),/Parcel ID/);
  assert.throws(()=>run('run','@minimal','--stop','work,2,4','--stop','work,3,5'),/overlap/);
  assert.throws(()=>run('run','@minimal','--stop','in,2,5'),/process/);
});

test('full reports can be verified, while altered reports fail and emit no data',()=>{
  const full = run('run','@minimal','--report','--stop','work,20,300');
  assert.deepEqual(Engine.reproduce(full).report(),full);
  const verified = pipe(['verify','-'],JSON.stringify(full));
  assert.equal(verified.reproduced,true);
  const partial = new Engine.Model(Config.preset('minimal')).advance(159123).report();
  assert.equal(pipe(['verify','-'],JSON.stringify(partial)).ok,true);
  full.summary.counts.handed++;
  const invalid = child(['verify','-'],JSON.stringify(full));
  assert.equal(invalid.status,1);
  assert.equal(invalid.stdout,'');
});

test('paired CSV uses identical demand and reports gained and lost IDs separately',()=>{
  const args = ['batch','@minimal','--runs','4','--seed','72','--set','volume=950','--change','work.servers=2'];
  const csv = execute(args);
  assert.equal(csv,execute(args));
  const [header,...lines] = csv.split('\n');
  const columns = header.split(',');
  assert.equal(lines.length,4);
  for (const [i,line] of lines.entries()) {
    const row = Object.fromEntries(line.split(',').map((v,j)=>[columns[j],Number(v)]));
    assert.equal(row.seed,72+i);
    for (const prefix of ['','alt_']) {
      assert.equal(row[prefix+'offered'],950);
      assert.equal(row[prefix+'handed']+row[prefix+'pending']+row[prefix+'refused'],950);
    }
    const sets = [1,2].map(servers=>{
      const config = Config.preset('minimal');
      config.seed = row.seed;
      config.volume = 950;
      config.stations.find(s=>s.id==='work').servers = servers;
      const done = new Set();
      const m = new Engine.Model(config,{onEvent:e=>{ if (e.type==='handoff') done.add(e.id); }});
      m.advance(m.end);
      return done;
    });
    const [base,alt] = sets;
    assert.equal(row.gained_ids,[...alt].filter(id=>!base.has(id)).length);
    assert.equal(row.lost_ids,[...base].filter(id=>!alt.has(id)).length);
    assert.equal(row.net_handed,row.alt_handed-row.handed);
    assert.equal(row.net_handed,row.gained_ids-row.lost_ids);
  }
  const other = Config.preset('minimal');
  other.seed=937;
  other.stations.find(s=>s.id==='work').servers=2;
  const alt = child([...args.slice(0,-2),'--compare','-'],JSON.stringify(other));
  assert.equal(alt.status,0,alt.stderr);
  assert.equal(alt.stdout,csv+'\n');
});

test('invalid overrides, mismatched input pairs and overflowing seeds are rejected',()=>{
  for (const args of [
    ['batch','@minimal','--change','volume=100'],
    ['batch','@minimal','--compare','@parcel'],
    ['batch','@minimal','--runs','2','--seed','4294967295'],
    ['batch','@minimal','--runs','1','--change','work.x=2','--compare','@minimal'],
    ['run','@minimal','--set','work.speed=1.2'],
    ['run','@minimal','--set','work.servers=64'],
    ['run','@minimal','--set','work.seconds=0'],
    ['run','@minimal','--set','unknown.x=2'],
    ['run','@minimal','--set','__proto__.x=2'],
    ['run','@minimal','--set','width=500'],
    ['run','@minimal','--runs','2'],
    ['run','@minimal','--seed','1','--seed','2'],
    ['run','-','--feed','-'],
    ['run','@minimal','--seed'],
    ['trace','@minimal']
  ]) assert.throws(()=>execute(args),Error,args.join(' '));
});


test('configure produces a portable canonical plan with settings or a measured feed',()=>{
  const p = run('configure','@minimal','--seed','0','--set','pattern=waves','--set','work.machine=true',
    '--set','work.servers=2','--set','work.seconds=6.5','--set','work.variation=0');
  assert.deepEqual(p,Config.normalize(p));
  assert.equal(p.seed,0);
  assert.equal(p.pattern,'waves');
  const work = p.stations.find(s=>s.id==='work');
  assert.equal(work.machine,true);
  assert.equal(work.servers,2);
  assert.equal(work.seconds,6.5);
  assert.equal(work.variation,0);
  assert.throws(()=>run('configure','@minimal','--set','pattern=fake'),/pattern/);
  assert.throws(()=>run('configure','@minimal','--set','work.machine=0'),/true or false/);
  const fixed = pipe(['configure','@minimal','--feed','-'],'arrival_s,kind\n0,regular\n0.2,heavy\n');
  assert.equal(fixed.volume,2);
  assert.deepEqual(fixed.feed,[{kind:'regular',at:0},{kind:'heavy',at:200}]);
  assert.equal(pipe(['run','-'],JSON.stringify(fixed)).counts.offered,2);
});

test('changing one class-specific branch weight preserves all staffing, inputs and other rules',()=>{
  const before = Config.preset('ecommerce');
  const alt = run('configure','@ecommerce','--set','pick.to.packA.any=1');
  const edge = before.stations.find(s=>s.id==='pick').routes.find(e=>e.to==='packA' && e.when==='any');
  assert.equal(edge.weight,3);
  edge.weight = 1;
  assert.deepEqual(alt,before);
  const results = execute(['batch','@ecommerce','--runs','1','--seed','1702',
    '--change','pick.to.packA.any=1']).split('\n')[1].split(',');
  assert.equal(+results[2],3293);
  assert.equal(+results[8],4500);
  assert.equal(+results[13],1207);
  assert.equal(+results[14],0);
  assert.throws(()=>run('configure','@ecommerce','--set','pick.to.packA.any=0'),/Weight/);
  assert.throws(()=>run('configure','@ecommerce','--set','pick.to.packA.heavy=1'),/matching route/);
  const duplicate = Config.preset('ecommerce');
  duplicate.stations.find(s=>s.id==='pick').routes.push({to:'packA',when:'any',weight:1});
  const fail = child(['configure','-','--set','pick.to.packA.any=1'],JSON.stringify(duplicate));
  assert.equal(fail.status,1);
  assert.match(fail.stderr,/matching route/);
});
