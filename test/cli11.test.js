'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {execute} = require('../kit/cli.js');

const cli = path.join(__dirname,'..','kit','cli.js');
const example = name=>path.join(__dirname,'..','examples',name+'.json');
const run = (...args)=>JSON.parse(execute(args));
const child = (argv,data)=>spawnSync(process.execPath,[cli,...argv],{
  input:typeof data==='string' ? data : JSON.stringify(data), encoding:'utf8', maxBuffer:16000000
});
function pipe(argv,data) {
  const r = child(argv,data);
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.stderr,'');
  return JSON.parse(r.stdout);
}

test('help includes all new workflows and their example commands',()=>{
  const help = execute(['--help']);
  for (const term of ['fulfillment @demo','rescue @demo','dispatch @demo','slotting @demo','custody @demo',
    'network @cargo','--through','--inventory','--order-lines','--opening-stock','--manifest','--at-ms'])
    assert(help.includes(term),term);
});

test('editable fulfillment exports match the example, reproduce results and isolate changes',()=>{
  const args = ['fulfillment','@demo'];
  const project = run(...args,'--project');
  assert.deepEqual(run('fulfillment',example('fulfillment'),'--project'),project);
  assert.notDeepEqual(run(...args,'--seed','0','--project').orders,project.orders);
  const options = ['--set','batch=4','--set','speed=1.5','--set','packCapacity=10'];
  const alternate = run(...args,...options,'--project');
  assert.deepEqual(alternate,{...project,batch:4,speed:1.5,packCapacity:10});
  const report = run(...args,...options);
  assert.deepEqual(pipe(['fulfillment','-'],alternate),report);
  assert.equal(report.orders,project.orders.length);
  assert.equal(report.onTime+report.late+report.unfinished,report.orders);
  assert.doesNotMatch(JSON.stringify(report),/O001|S01|"tasks"|"bins"/);
});

test('stock, routes, snapshots and individual handoffs reconcile with the warehouse summary',()=>{
  const args = ['fulfillment','@demo'];
  const report = run(...args);
  const bins = run(...args,'--stock');
  for (const b of bins) {
    assert.equal(b.initial+b.received,b.stock+b.picked);
    assert.equal(b.stock,b.available+b.reserved);
    assert.equal(b.picked,b.shipped+b.inProcess);
  }
  assert.equal(bins.reduce((n,b)=>n+b.shipped,0),report.unitsShipped);
  const tasks = run(...args,'--routes');
  const walks = tasks.filter(t=>t.type==='walk');
  assert(walks.length);
  assert.equal(walks.reduce((n,t)=>n+t.path.length-1,0),report.metres);
  const initial = run(...args,'--at-ms','0');
  assert.equal(initial.now,0);
  assert.equal(initial.summary.orders,0);
  assert(!('config' in initial));
  const end = run(...args,'--at-ms',String(initial.end));
  assert.deepEqual(end.bins,bins);
  assert.deepEqual(end.summary,report);
  const trace = run(...args,'--trace','O001');
  assert.equal(trace.order.id,'O001');
  assert(trace.events.some(e=>e.type==='walk'));
  const [header,...rows] = execute([...args,'--csv']).split('\n');
  assert.match(header,/^id,at_ms,due_ms,units,status,.*handoff_ms$/);
  assert.equal(rows.length,report.orders);
  assert.equal(rows.filter(r=>r.split(',')[4]==='onTime').length,report.onTime);
  assert.equal(Number(rows.find(r=>r.startsWith('O001,')).split(',').at(-1)),trace.order.end);
});

test('order and opening stock CSV inputs can be edited independently and round-trip',()=>{
  const args = ['fulfillment','@demo'];
  const project = run(...args,'--project');
  const orders = execute([...args,'--order-lines']);
  const stock = execute([...args,'--opening-stock']);
  assert.match(orders,/^id,at_ms,due_ms,sku,units\r?\n/);
  assert.match(stock,/^sku,stock\r?\n/);
  assert.deepEqual(pipe([...args,'--orders','-','--project'],orders),project);
  assert.deepEqual(pipe([...args,'--inventory','-','--project'],stock),project);
  const sample = 'id,at_ms,due_ms,sku,units\nTest1,0,60000,S01,3\nTest1,0,60000,S02,2\n';
  const edited = pipe([...args,'--orders','-','--project'],sample);
  assert.deepEqual(edited.orders,[{id:'Test1',at:0,due:60000,lines:[{sku:'S01',units:3},{sku:'S02',units:2}]}]);
  const changed = pipe([...args,'--inventory','-','--project'],'sku,stock\nS01,4\n');
  assert.equal(changed.bins[0].stock,4);
  assert.deepEqual(changed.bins.slice(1),project.bins.slice(1));
});

test('rescue moves one receipt and discloses a target only when explicitly requested',()=>{
  const args = ['rescue','@demo','--minutes','15'];
  const report = run(...args);
  assert.doesNotMatch(JSON.stringify(report),/O\d{3}|S\d\d|"id"|targetEnd/);
  assert.equal(report.trials.length,16);
  assert.equal(report.gained-report.lost,report.proposal.onTime-report.reference.onTime);
  assert.equal(report.lost,0);
  assert(report.worstDelayMs>0);
  const trace = run(...args,'--trace','O085');
  assert.equal(trace.id,'O085');
  assert.equal(trace.receipt.sku,'S05');
  assert.equal(trace.best.at,report.best.at);
  assert.equal(trace.best.targetStatus,'onTime');
  const project = run(...args,'--trace','O085','--project');
  assert.equal(project.receipts[report.index].at,report.best.at);
  assert.deepEqual(pipe(['fulfillment','-'],project),report.proposal);
  const [header,...rows] = execute([...args,'--csv']).split('\n');
  assert.match(header,/^at,onTime,.*targetStatus,targetEnd$/);
  assert.equal(rows.length,report.trials.length);
});

test('earlier replenishment clears stranded orders but leaves 82 late arrivals on the same vehicle plan',()=>{
  const original = run('dispatch','@demo');
  const exported = child(['rescue','@demo','--project']);
  assert.equal(exported.status,0,exported.stderr);
  const packed = pipe(['fulfillment','-'],exported.stdout);
  const dispatched = pipe(['dispatch','-'],exported.stdout);
  assert.deepEqual(dispatched.plan,original.plan);
  assert.equal(packed.onTime,270);
  assert.equal(original.totals.stranded,17);
  assert.equal(original.totals.onTime,154);
  assert.equal(dispatched.totals.stranded,0);
  assert.equal(dispatched.totals.onTime,188);
  assert.equal(dispatched.totals.late,82);
  assert.equal(packed.handed,dispatched.totals.onTime+dispatched.totals.late);
});

test('dispatch uses packing completions directly and separates the winners and losers of a departure move',()=>{
  const args = ['dispatch','@demo'];
  const report = run(...args);
  assert(!('orders' in report));
  assert.deepEqual(run(...args,'--project'),report.plan);
  assert.deepEqual(pipe([...args,'--plan','-'],report.plan),report);
  const order = run(...args,'--trace','O001');
  assert.equal(order.id,'O001');
  assert.equal(order.ready,run('fulfillment','@demo','--trace',order.id).order.end);
  const compare = pipe([...args,'--compare','-'],{depart:65});
  assert.doesNotMatch(JSON.stringify(compare),/O\d{3}|gainedIds|lostIds/);
  assert.deepEqual(compare.reference,report);
  assert.equal(compare.gained-compare.lost,compare.proposal.totals.onTime-report.totals.onTime);
  assert(compare.gained>0 && compare.lost>0);
  const sweep = run(...args,'--departures');
  const later = sweep.find(x=>x.depart===65);
  assert.equal(later.onTime,compare.proposal.totals.onTime);
  assert.equal(later.lost,compare.lost);
  const [header,...rows] = execute([...args,'--csv']).split('\n');
  assert.match(header,/^id,warehouse_status,ready_ms,.*arrival_ms,status$/);
  assert.equal(rows.length,report.totals.orders);
  const bad = child([...args,'--compare','-'],{promiseMinutes:report.plan.promiseMinutes+1});
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
});

test('slotting fixes the design on training data, evaluates fresh demand and exports paired outcomes',()=>{
  const args = ['slotting','@demo'];
  const training = run(...args,'--training');
  const holdout = run(...args,'--holdout');
  assert.deepEqual(training,run('fulfillment',example('fulfillment'),'--project'));
  assert.notDeepEqual(training.orders,holdout.orders);
  const opts = ['--limit','3','--max-batch','4','--max-swaps','2','--hourly','15.50','--miss-cost','3','--swap-cost','.75'];
  const report = run(...args,...opts);
  assert.deepEqual(report.options,{limit:3,maxBatch:4,maxSwaps:2,hourly:15.5,missCost:3,swapCost:.75});
  assert.equal(report.gained-report.lost,report.delta.onTime);
  assert.equal(report.proposal.onTime-report.reference.onTime,report.delta.onTime);
  assert.doesNotMatch(JSON.stringify(report),/O\d{3}|S\d\d|"rows"|"project"|"training"|"holdout"|"id"/);
  const custom = ['slotting',example('fulfillment'),'--evaluate','-',...opts];
  assert.deepEqual(pipe(custom,holdout),report);
  const duplicate = child(custom,training);
  assert.equal(duplicate.status,1);
  assert.equal(duplicate.stdout,'');
  assert.match(duplicate.stderr,/different holdout/i);
  const project = run(...args,...opts,'--project');
  assert.deepEqual(project.orders,holdout.orders);
  const replay = pipe(['fulfillment','-'],project);
  assert.equal(replay.onTime,report.proposal.onTime);
  assert.equal(replay.metres,report.proposal.metres);
  const [header,...rows] = execute([...args,...opts,'--csv']).split('\n');
  assert.match(header,/^id,arrival_ms,.*change_on_time$/);
  assert.equal(rows.length,report.reference.orders);
  assert.equal(rows.reduce((n,row)=>n+Number(row.split(',').at(-1)),0),report.delta.onTime);
});

test('custody summaries omit IDs while explicit traces show the receipt boundary and correction',()=>{
  const args = ['custody','@demo'];
  const report = run(...args);
  assert.deepEqual(report,run('custody',example('custody')));
  assert.equal(report.confirmed+report.held+report.pending,report.parcels);
  assert.doesNotMatch(JSON.stringify(report),/PK-102|BIN-22|Scale2/);
  const project = run(...args,'--project');
  assert.deepEqual(pipe(['custody','-'],project),report);
  const start = run(...args,'--through','0');
  assert.equal(start.events,0);
  assert.equal(start.pending,report.parcels);
  const failed = run(...args,'--trace','PK-102');
  assert.equal(failed.parcel.reasonCode,'identity');
  const before = run('custody','@corrected','--through',String(report.events),'--trace','PK-102');
  assert.deepEqual(before,failed);
  const fixed = run('custody','@corrected','--trace','PK-102');
  assert.equal(fixed.parcel.status,'onTime');
  assert(fixed.events.length>failed.events.length);
  const [header,...rows] = execute([...args,'--csv']).split('\n');
  assert.match(header,/^parcel,body,route,due_ms,status,/);
  assert.equal(rows.length,report.parcels);
  assert(rows.some(row=>row.startsWith('PK-102,') && row.includes(',held,')));
});

test('custody strict mode fails cleanly on exceptions and passes a fully confirmed manifest',()=>{
  const failed = child(['custody','@demo','--strict']);
  assert.equal(failed.status,1);
  assert.equal(failed.stdout,'');
  assert.match(failed.stderr,/Custody check failed/);
  assert.doesNotMatch(failed.stderr,/PK-102|BIN-22/);
  const raw = run('custody','@demo','--project');
  const [p] = raw.parcels;
  const clean = {version:1,parcels:[p],events:raw.events.filter(e=>e.parcel===p.id)};
  assert.equal(pipe(['custody','-','--strict'],clean).onTime,1);
});

test('network cargo manifest retains the decision for each original across later relief service',()=>{
  const args = ['network','@cargo'];
  const report = run(...args);
  assert.deepEqual(report,run('network',example('cargo')));
  assert(!('parcels' in report || 'manifest' in report));
  const van = report.legs.find(l=>l.id==='Van');
  assert.deepEqual(van.deniedBy,{slots:0,weight:1,volume:1,both:1});
  const [header,...rows] = execute([...args,'--manifest','Van']).split('\n');
  assert.match(header,/^leg,id,.*decision,.*final_status$/);
  assert.equal(rows.length,van.loaded+van.denied);
  assert.equal(rows.filter(r=>r.endsWith(',late')).length,report.totals.late);
  const config = run(...args,'--project');
  Object.assign(config.legs.find(l=>l.id==='Van'),{maxWeightGrams:190000,maxVolumeCm3:2120000});
  assert.equal(pipe(['network','-'],config).totals.onTime,report.totals.offered);
  assert.throws(()=>execute([...args,'--manifest','Missing']));
});

test('aborts on conflicting outputs, bad scalars, ambiguous inputs and malformed data',()=>{
  const invalid = [
    'fulfillment @demo --set orders=1','fulfillment @demo --set batch=2 --set batch=4',
    'fulfillment @demo --set cartUnits=0','fulfillment @demo --set speed=Infinity',
    'fulfillment @demo --at-ms 999999999','fulfillment @demo --stock --routes',
    'fulfillment @demo --trace missing','fulfillment - --seed 2','fulfillment @demo --orders - --inventory -',
    'fulfillment @demo --seed 2 --orders -','fulfillment @demo --order-lines --csv',
    'rescue @demo --minutes 121','rescue @demo --trace unknown','rescue @demo --csv --project',
    'dispatch @demo --plan - --compare -','dispatch @demo --trace missing','dispatch @demo --departures --csv',
    'custody @demo --through 600001','custody @demo --through 1 --project',
    'custody @demo --csv --trace PK-102','custody @demo --strict --csv',
    'slotting @demo --training --holdout','slotting @demo --training --limit 1',
    'slotting @demo --evaluate -','slotting -','slotting - --evaluate -',
    'slotting @demo --max-batch 17','slotting @demo --max-swaps -1','slotting @demo --limit 0',
    'slotting @demo --hourly NaN','slotting @demo --miss-cost 1000001','slotting @demo --swap-cost -1',
    'network @cargo --manifest Van --csv'
  ];
  for (const command of invalid) assert.throws(()=>execute(command.split(' ')),undefined,command);
  const bad = child(['custody','-'],'{"privateRow": "private parcel"');
  assert.equal(bad.status,1);
  assert.equal(bad.stdout,'');
  assert.doesNotMatch(bad.stderr,/private/);
});
