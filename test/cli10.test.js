'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {execute} = require('../kit/cli.js');
const {normalize} = require('../kit/config.js');

const cli = path.join(__dirname,'..','kit','cli.js');
const example = filename=>path.join(__dirname,'..','examples',filename);
const run = (...args)=>JSON.parse(execute(args));
const child = (argv,input)=>spawnSync(process.execPath,[cli,...argv],{input,encoding:'utf8',maxBuffer:8000000});
function pipe(argv,input) {
  const c = child(argv,input);
  assert.equal(c.status,0,c.stderr);
  assert.equal(c.stderr,'');
  return JSON.parse(c.stdout);
}

test('CLI version follows the installed package and help lists each workflow',()=>{
  const version = require('../package.json').version;
  assert.equal(execute(['--version']),version);
  assert.equal(execute(['-v']),version);
  const help = execute(['--help']);
  for (const term of [version,'trials','optimize','outcomes','field','network','--extra-workers','laneGap'])
    assert(help.includes(term),term);
});

test('trials pairs proposals on the reference seeds and exports consistent rows',()=>{
  const common = ['trials','@minimal','--set','volume=1000','--seed','99','--runs','2'];
  const args = [...common,'--change','work.servers=2'];
  const report = run(...args);
  assert.equal(report.rows.length,2);
  assert.deepEqual(report.rows.map(r=>r.seed),[99,100]);
  assert.equal(report.delta.people,1);
  assert.equal(report.wins+report.losses+report.ties,2);
  assert.equal(report.gained-report.lost,report.delta.handed*2);
  assert.equal('project' in report,false);
  const alt = run('configure','@minimal','--set','work.servers=2','--seed','966');
  assert.deepEqual(pipe([...common,'--compare','-'],JSON.stringify(alt)),report);
  const [header,...lines] = execute([...args,'--csv']).split('\n');
  assert.equal(lines.length,2);
  for (const [i,line] of lines.entries()) {
    const fields = line.split(',');
    const row = Object.fromEntries(header.split(',').map((k,j)=>[k,Number(fields[j])]));
    assert.equal(row.seed,report.rows[i].seed);
    assert.equal(row.delta_handed,row.proposal_handed-row.reference_handed);
    assert.equal(row.delta_handed,row.gained_ids-row.lost_ids);
    assert.equal(row.delta_p95_ms,report.rows[i].delta.p95Ms);
  }
});

test('search exports a reusable design that reproduces the untouched evaluation seeds',()=>{
  const base = ['optimize','@minimal','--set','volume=1000','--train','2','--runs','3','--limit','1'];
  const fixed = run(...base);
  assert.equal(fixed.proposal.people,1);
  assert.equal(fixed.delta.handed,0);
  const args = [...base,'--extra-workers','1'];
  const report = run(...args);
  assert.deepEqual(report.trainSeeds,[1,2]);
  assert.deepEqual(report.rows.map(r=>r.seed),[3,4,5]);
  assert.equal(report.ranking.length,2);
  assert.equal(report.label,report.ranking[0].label);
  assert.equal(report.proposal.people,2);
  assert.equal(report.wins,3);
  assert.equal(report.gained-report.lost,457);
  assert.equal('project' in report,false);
  const design = run(...args,'--project');
  assert.deepEqual(design,normalize(design));
  assert.equal(design.seed,1);
  const repeat = pipe(['trials','@minimal','--set','volume=1000','--seed','3','--runs','3',
    '--compare','-'],JSON.stringify(design));
  assert.deepEqual(repeat.rows,report.rows);
  assert.equal(execute([...args,'--csv']).split('\n').length,4);
});

test('planning on fixed arrivals needs an explicit project export to include the input rows',()=>{
  const feed = 'arrival_s,kind\n4.915,heavy\n240,flag\n';
  const args = ['optimize','@minimal','--feed','-','--train','1','--runs','2'];
  const report = pipe(args,feed);
  assert.equal(report.fixedFeed,true);
  assert.equal(report.byKind.heavy.offered,2);
  assert.equal(report.byKind.flag.offered,2);
  assert.equal('project' in report,false);
  assert(!JSON.stringify(report).includes('"feed"'));
  const design = pipe([...args,'--project'],feed);
  assert.deepEqual(design.feed,[{at:4915,kind:'heavy'},{at:240000,kind:'flag'}]);
});

test('outcomes CSV preserves original order, cutoffs and scheduled interruptions',()=>{
  const settings = ['@minimal','--seed','984','--set','minutes=1','--set','volume=4',
    '--set','work.capacity=1','--set','work.variation=0'];
  const raw = execute(['outcomes',...settings]);
  assert.equal(raw,[
    'arrival_s,kind,status,end_s',
    '6.435,regular,handoff,28.435',
    '22.251,regular,refuse,22.251',
    '42.698,regular,unfinished,',
    '59.068,regular,refuse,59.068'
  ].join('\n'));
  const stopped = execute(['outcomes',...settings,'--stop','work,5,60']);
  assert.equal(stopped.split('\n')[1],'6.435,regular,unfinished,');
  assert.equal(stopped.split('\n')[3],'42.698,regular,refuse,42.698');
  const report = pipe(['field','@minimal','--seed','984','--set','minutes=1','--set',
    'work.capacity=1','--set','work.variation=0','--observed','-'],raw);
  assert.deepEqual(report.observed,report.predicted);
  assert.equal(report.matched.maeMs,0);
  assert.equal(report.matched.sameStatus,4);
});

test('field discards stale arrivals and never embeds observed statuses in a project',()=>{
  const old = run('template','parcel');
  old.volume = 1;
  old.feed = [{at:old.minutes*60000,kind:'heavy',key:92}];
  const json = JSON.stringify(old);
  const args = ['field','-','--observed',example('observed-demo.csv'),'--interval','30'];
  const report = pipe(args,json);
  assert.equal(report.volume,2000);
  assert.equal(report.intervals.length,16);
  assert.equal(report.observed.handed,1998);
  assert.equal(report.predicted.handed,2000);
  assert.equal('feed' in report,false);
  const design = pipe([...args,'--project'],json);
  assert.equal(design.volume,2000);
  assert(design.feed.every(r=>Object.keys(r).sort().join(',')==='at,kind'));
  assert.deepEqual(design,normalize(design));
});

test('fit uses a separate day and reports both timing and status changes on the holdout',()=>{
  const held = example('observed-demo.csv');
  const args = ['field','@parcel','--observed',held,'--station','sort','--calibrate',
    example('observed-training.csv')];
  const report = run(...args);
  assert.equal(report.beforeSeconds,8);
  assert.equal(report.afterSeconds,10.5);
  assert(report.holdout.matched.maeMs<report.baseline.matched.maeMs);
  assert(report.holdout.matched.sameStatus<report.baseline.matched.sameStatus);
  assert.equal('project' in report,false);
  const design = run(...args,'--project');
  assert.equal(design.stations.find(s=>s.id==='sort').seconds,10.5);
  assert.deepEqual(design.feed,run('field','@parcel','--observed',held,'--project').feed);
  assert.throws(()=>run(...args.slice(0,-1),held),/separate|identical/);
});

test('shared aisle overrides persist, can be cleared, and affect a matched comparison',()=>{
  const base = run('template','minimal');
  const active = run('configure','@minimal','--set','laneGap=1.125');
  assert.equal(active.laneGap,1.125);
  assert.deepEqual(pipe(['configure','-','--set','laneGap=0'],JSON.stringify(active)),base);
  const result = run('trials','@minimal','--set','volume=1000','--change','laneGap=30','--runs','2');
  assert.equal(result.losses,2);
  assert(result.delta.handed<0);
  assert(result.delta.refused>0);
});

test('invalid formats and incompatible modes fail with no partial report or echoed row',()=>{
  for (const args of [
    ['trials','@minimal'],
    ['trials','@minimal','--change','volume=5'],
    ['trials','@minimal','--runs','1','--compare','@minimal'],
    ['trials','@minimal','--runs','129','--compare','@minimal'],
    ['trials','@minimal','--seed','4294967295','--compare','@minimal'],
    ['optimize','@minimal','--train','0'],
    ['optimize','@minimal','--limit','65'],
    ['optimize','@minimal','--extra-workers','1.5'],
    ['optimize','@minimal','--extra-workers','9'],
    ['optimize','@minimal','--csv','--project'],
    ['optimize','@minimal','--project','--project'],
    ['field','@minimal'],
    ['field','@minimal','--observed','-','--station','work'],
    ['field','@minimal','--observed','-','--calibrate','-','--station','work'],
    ['field','@minimal','--observed','-','--interval','0'],
    ['field','@minimal','--observed','-','--set','volume=4'],
    ['field','@minimal','--observed','-','--feed','a.csv'],
    ['network','@demo','--trace','1','--project'],
    ['network','@demo','--csv','--compare','@demo'],
    ['network','-','--compare','-'],
    ['configure','@minimal','--set','laneGap=61'],
    ['configure','@minimal','--set','laneGap=.0001']
  ]) assert.throws(()=>execute(args),Error,args.join(' '));
  const failure = child(['field','@minimal','--observed','-'],
    'arrival_s,kind,status,end_s\n0,private-value,unfinished,\n');
  assert.equal(failure.status,1);
  assert.equal(failure.stdout,'');
  assert(!failure.stderr.includes('private-value'));
});

test('network summaries omit individual parcels while trace and CSV preserve the original ID',()=>{
  const args = ['network','@demo'];
  const summary = run(...args);
  assert.equal('parcels' in summary,false);
  const scenario = run(...args,'--project');
  assert.deepEqual(scenario,run('network',example('network-demo.json'),'--project'));
  assert.deepEqual(pipe(['network','-'],JSON.stringify(scenario)),summary);
  const p = run(...args,'--trace','1');
  assert.equal(p.id,1);
  assert.deepEqual(p.trace.filter(e=>e.event==='intake').map(e=>e.hub),['MIA','MAD','BCN']);
  assert.equal(p.trace.at(-1).event,p.status);
  const [header,...rows] = execute([...args,'--csv']).split('\n');
  assert.equal(header,'id,service,kind,start_ms,promise_ms,status,hub,event_ms');
  assert.equal(rows.length,summary.totals.offered);
  assert.equal(rows[0],[p.id,p.service,p.kind,p.start,p.due,p.status,p.hub,p.end].join(','));
  assert.throws(()=>run(...args,'--trace','0'));
  assert.throws(()=>run(...args,'--trace',String(rows.length+1)));
});

test('network comparison accounts for each on-time change and rejects mismatched demand',()=>{
  const alternative = run('network','@demo','--project');
  alternative.legs.find(t=>t.id==='West').delay=75;
  const args = ['network','@demo','--compare','-'];
  const result = pipe(args,JSON.stringify(alternative));
  assert.equal(result.proposal.totals.onTime-result.reference.totals.onTime,result.gained-result.lost);
  assert(result.lost>0);
  for (const row of [result.reference,result.proposal]) assert.equal('parcels' in row,false);
  alternative.services[0].volume++;
  const invalid = child(args,JSON.stringify(alternative));
  assert.equal(invalid.status,1);
  assert.equal(invalid.stdout,'');
  assert.match(invalid.stderr,/demand|match/i);
});

test('network hub export keeps stable draw keys and replays as a stand-alone facility',()=>{
  const result = run('network','@demo');
  const stats = result.hubs.find(h=>h.id==='MAD');
  const design = run('network','@demo','--hub','MAD');
  assert.equal(design.volume,stats.arrivals-stats.closed);
  assert.equal(new Set(design.feed.map(p=>p.key)).size,design.volume);
  assert(design.feed.some((p,i)=>p.key!==i+1));
  const {counts} = pipe(['run','-'],JSON.stringify(design));
  assert.equal(counts.handed,stats.handed);
  assert.equal(counts.refused,stats.refused);
  assert.throws(()=>run('network','@demo','--hub','Missing'));
  assert.throws(()=>run('network','@demo','--hub','MAD','--trace','1'));
  const scenario = run('network','@demo','--project');
  for (const t of scenario.legs) t.cancelled=true;
  const none = child(['network','-','--hub','MAD'],JSON.stringify(scenario));
  assert.equal(none.status,1);
  assert.equal(none.stdout,'');
  assert.match(none.stderr,/arrivals/);
});

test('sweep exposes both sides of the scheduled departure tradeoff with a delayed feeder',()=>{
  const input = run('network','@demo','--project');
  input.legs.find(t=>t.id==='West').delay=75;
  const options = pipe(['network','-','--sweep','Early'],JSON.stringify(input));
  assert.deepEqual(options.map(r=>r.change),[0,5,10,15,20,25,30,35,40,45]);
  assert.equal(options[0].onTime,1563);
  const best = options.reduce((a,b)=>a.onTime>b.onTime?a:b);
  assert.deepEqual(best,{change:15,onTime:1876,gained:313,lost:0});
  assert.equal(options.at(-1).onTime,1227);
  for (const r of options) assert.equal(r.onTime-options[0].onTime,r.gained-r.lost);
  assert.throws(()=>run('network','@demo','--sweep','Missing'));
  assert.throws(()=>run('network','@demo','--sweep','Early','--csv'));
});

test('stress holds one connection choice across delays and exposes adverse cases',()=>{
  const args = ['network','@demo','--stress'];
  const r = run(...args,'West,Early');
  assert.deepEqual(r.delays,[0,30,45,60,75,90,105]);
  assert.equal(r.best.change,25);
  assert.equal(r.best.worst,1453);
  assert.equal(r.baseline.worst,902);
  assert.equal(r.rows[0].lost,191);
  assert(r.rows.every(row=>row.change===r.best.change));
  assert.throws(()=>run(...args,'West'));
  assert.throws(()=>run(...args,'West,Early,Late'));
  assert.throws(()=>run(...args,'Early,West'));
  assert.throws(()=>run(...args,'West,Early','--csv'));
});
