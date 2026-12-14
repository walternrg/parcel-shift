#!/usr/bin/env node
/* Parcel Shift command line. Standard output is always the requested data.
 * No network, side effects on input files, installation or dependencies. */
'use strict';
const fs = require('node:fs');
const {isDeepStrictEqual} = require('node:util');
const Config = require('./config.js');
const Routes = require('./routes.js');
const Engine = require('./engine.js');
const Arrivals = require('./arrivals.js');
const Design = require('./design.js');
const {version} = require('../package.json');

const help = [
  'Parcel Shift ' + version + ' | open facility simulator',
  '',
  'Usage    node kit/cli.js COMMAND [arguments]',
  '',
  '  list                     List the available starter projects as JSON',
  '  template ID              Export one starter as editable JSON',
  '  validate PLAN            Check the workflow, room and paths',
  '  configure PLAN           Export a validated project with overrides',
  '  run PLAN [--report]      Print a summary or a full shift report as JSON',
  '  trace PLAN ID            Follow one original parcel by its 1-based ID',
  '  arrivals PLAN            Export the demand as arrival_s,kind CSV',
  '  outcomes PLAN            Export simulated outcomes in the field CSV format',
  '  batch PLAN               Run consecutive seeds and emit CSV',
  '  trials PLAN              Compare two designs on matched shifts',
  '  optimize PLAN            Search staffing and routes, then test on new seeds',
  '  field PLAN               Compare predictions with observed shift outcomes',
  '  network SCENARIO         Simulate linked hubs and departures',
  '  recovery SCENARIO        Compare holding a connection and adding a relief trip',
  '  fulfillment SHIFT        Reserve stock, walk pick routes, pack and ship',
  '  rescue SHIFT             Test earlier replenishment for a short order',
  '  dispatch SHIFT           Test departures against simulated handoffs',
  '  slotting TRAIN           Choose a design on one shift, test on another',
  '  custody RECORD           Reconcile independent scans and physical handoffs',
  '  verify REPORT            Reproduce an exported full report and compare',
  '',
  'PLAN accepts a JSON file, @template or - for standard input.',
  'Use --feed PATH.csv to replace arrivals except in field, which uses --observed.',
  'Use --seed N for one seed or the first of a series.',
  'Use --set FIELD=VALUE for a project setting or ID.FIELD=VALUE for',
  'a station setting. For a branch weight use ID.to.DEST.CLASS=WEIGHT.',
  'Repeat to change multiple settings. Use --set laneGap=1.5 for shared aisles.',
  'Use --stop ID,FROM_S,TO_S to stop a process over an interval in seconds.',
  'Repeat for additional stops. Applies to run, trace, outcomes and batch.',
  '',
  'Batch and trials options (trials requires a comparison)',
  '  --change KEY=VALUE       Compare with a modified copy. Repeat as needed.',
  '  --compare OTHER          Compare a separate plan with matching demand',
  '  --runs N                 Batch accepts 1 to 1,000 shifts, default 10',
  '',
  'Trials and optimize options',
  '  --runs N                 2 to 128 paired evaluation shifts, default 12',
  '  --csv                    Write evaluation rows instead of summary JSON',
  '  --train N                Optimize over 1 to 16 training seeds, default 3',
  '  --extra-workers N        Allow 0 to 8 extra workers in optimize, default 0',
  '  --limit N                Cap alternatives in optimize at 1 to 64, default 12',
  '  --project                Export the selected plan from optimize, including feed',
  '',
  'Field options',
  '  --observed PATH.csv      Required arrival_s,kind,status,end_s observations',
  '  --interval N             Handoff bins in minutes, 1 to 1,440, default 15',
  '  --calibrate TRAIN.csv    Fit on a separate day. Requires --station ID.',
  '  --project                Export plan with observed arrivals and any fitted time',
  '',
  'Network options (choose at most one)',
  '  SCENARIO                 Network JSON, @demo, @cargo, @international or - for stdin',
  '  --project                Export the scenario as JSON',
  '  --csv                    Write one outcome per original',
  '  --trace ID               Show the journey of one original by its 1-based ID',
  '  --compare OTHER          Compare two scenarios on matched demand',
  '  --sweep LEG              Test later scheduled departures for one leg',
  '  --stress LEG,NEXT        Compare one connection across multiple feeder delays',
  '  --hub ID                 Export one floor project with its modeled arrivals',
  '  --manifest LEG           Export a departure manifest in CSV format',
  '',
  'Recovery inputs (network JSON, @international, delayed @demo or - for stdin)',
  '  --upstream LEG           Delayed feeder ID, default West',
  '  --connection LEG         Onward departure ID, default Early',
  '  --delay N                Set the feeder delay in minutes',
  '  --hold N                 Hold the onward trip by this many minutes',
  '  --extra-after N          Minutes to relief from the original onward departure',
  '  --extra-slots N          Number of parcel places on the relief trip',
  '  --hold-per-minute N      Cost per minute of holding the onward trip',
  '  --extra-cost N           Flat cost of the relief trip',
  '  --miss-cost N            Value of one additional on-time delivery',
  '  --budget N               Maximum cost allowed in the same currency',
  '  --max-lost N             Maximum count of newly missed commitments',
  '  --protect-priority N     Protect priority 0 through N, or -1 to disable',
  '  --intake FILE.csv        Replace demand with anonymous manifest rows',
  '  --plan ID                Inspect keep, hold, extra or both. Default is best eligible.',
  '',
  'Recovery outputs (choose one, default is an anonymous comparison)',
  '  --service-ids            Include service and departure IDs in the summary',
  '  --holds N                Test each whole-minute hold from 0 to N (1–45)',
  '  --target PCT             Find the cheapest eligible plan meeting 0–100% on time',
  '                           Test 0–20 minutes with and without the relief trip.',
  '  --stress                 Recheck the same plan across multiple delays',
  '  --delays M,N,...         Set the feeder delays for --stress in minutes',
  '  --trace ID               Compare both journeys for one 1-based original',
  '  --ref REF                Find a case-sensitive reference from --intake',
  '  --csv                    Write paired outcomes including any imported references',
  '  --project                Export the selected eligible network for network runs',
  '  --intake-template        Export a manifest populated from the input network',
  '  --observed-template      Export simulated terminal outcomes for a format check',
  '  --observed FILE.csv      Check the original schedule against observed outcomes.',
  '                           Add --csv for matched rows or --service-ids for labels.',
  '',
  'Fulfillment, rescue, dispatch, slotting and custody accept @demo, JSON or - for stdin.',
  '  --project                Export the current input or selected holdout plan',
  '  --csv                    Export individual outcomes as CSV',
  '  --trace ID               Trace a fulfillment order, dispatch or custody original',
  '',
  'Fulfillment options',
  '  --seed N                 Generate demo orders for one day',
  '  --set FIELD=VALUE        Change staffing, timing or cart limits. Repeatable.',
  '  --orders FILE.csv        Replace orders with a CSV of order lines',
  '  --inventory FILE.csv     Set opening stock for the listed SKUs',
  '  --order-lines            Export the input order lines in CSV format',
  '  --opening-stock          Export the input stock by SKU in CSV format',
  '  --stock                  Export final SKU balances',
  '  --routes                 Export timed work assignments and paths',
  '  --at-ms N                Inspect state at elapsed milliseconds N',
  '  --actuals-template       Export synthetic id,packed_ms rows for a format check',
  '  --actuals FILE.csv       Compare observed handoffs. Add --csv for paired rows.',
  '',
  'Rescue and dispatch accept the same fulfillment input, --seed, --set, --orders and --inventory.',
  'Rescue options',
  '  --minutes N              Test moving a receipt up to 1–120 minutes earlier, default 30',
  '  --trace ID               Choose the target order, default first missed deadline',
  '  --csv                    Write a row for each receipt time tested',
  '  --project                Export the chosen shift for reuse with fulfillment',
  '',
  'Dispatch options',
  '  --plan PLAN.json         Supply a departure plan or use the built-in schedule',
  '  --project                Export the departure plan for reuse with --plan',
  '  --compare OTHER.json     Test another plan with identical handoffs',
  '  --departures             Test departures up to 15 minutes earlier and later',
  '',
  'Slotting options',
  '  --evaluate HOLDOUT       Required with custom training data',
  '  --training | --holdout   Export either synthetic input from @demo',
  '  --limit N                Cap candidate designs at 1 to 64',
  '  --max-batch N            Set the order limit per cart, from 1 to 16',
  '  --max-swaps N            Allow 0 to 16 bin swaps',
  '  --hourly N               Hourly labor cost in your currency',
  '  --miss-cost N            Cost per missed deadline',
  '  --swap-cost N            Cost per swap',
  '',
  'Custody options',
  '  @corrected               Audit a synthetic record with a second attempt',
  '  --through N              Consider only the first N observations received',
  '  --strict                 Fail unless every parcel is confirmed on time',
  '',
  'Examples',
  '  node kit/cli.js list',
  '  node kit/cli.js template parcel > hub.json',
  '  node kit/cli.js run hub.json --seed 42',
  '  node kit/cli.js batch @parcel --runs 20 --change speed=1.8 > runs.csv',
  '  node kit/cli.js trials @ecommerce --change pick.to.packA.any=1',
  '  node kit/cli.js optimize @ecommerce --extra-workers 1 --runs 16',
  '  node kit/cli.js field @parcel --observed examples/observed-demo.csv',
  '  node kit/cli.js network @demo --trace 1',
  '  node kit/cli.js network @cargo --manifest Van',
  '  node kit/cli.js recovery @international',
  '  node kit/cli.js recovery @international --holds 20',
  '  node kit/cli.js recovery @international --target 99',
  '  node kit/cli.js recovery @international --stress --delays 0,45,75,105',
  '  node kit/cli.js fulfillment @demo --set batch=4 --trace O001',
  '  node kit/cli.js rescue @demo --trace O085 --minutes 15',
  '  node kit/cli.js dispatch @demo --project',
  '  node kit/cli.js slotting @demo --max-batch 4',
  '  node kit/cli.js custody @demo --trace PK-102',
  '',
  'See docs/CLI12.md for recovery and docs/CLI11.md for warehouse workflows.'
].join('\n');

const shiftInputs = ['set','seed','orders','inventory'];
const options = {
  list:[], template:[], verify:[], validate:['feed','seed','set'], configure:['feed','seed','set'],
  arrivals:['feed','seed','set'], run:['feed','seed','set','stop','report'],
  outcomes:['feed','seed','set','stop'],
  trace:['feed','seed','set','stop'], batch:['feed','seed','set','stop','runs','change','compare'],
  trials:['feed','seed','set','runs','change','compare','csv'],
  optimize:['feed','seed','set','runs','csv','train','extra-workers','limit','project'],
  field:['seed','set','observed','interval','station','calibrate','project'],
  network:['project','csv','trace','compare','sweep','stress','hub','manifest'],
  recovery:['upstream','connection','delay','hold','extra-after','extra-slots','hold-per-minute',
    'extra-cost','miss-cost','budget','max-lost','protect-priority','intake','plan','service-ids',
    'stress','delays','holds','target','trace','ref','csv','project','intake-template','observed','observed-template'],
  fulfillment:[...shiftInputs,'order-lines','opening-stock','project','csv','trace','stock','routes','at-ms',
    'actuals-template','actuals'],
  rescue:[...shiftInputs,'minutes','trace','csv','project'],
  dispatch:[...shiftInputs,'plan','compare','project','csv','trace','departures'],
  slotting:['evaluate','project','training','holdout','csv','limit','max-batch','max-swaps','hourly','miss-cost','swap-cost'],
  custody:['project','csv','trace','through','strict']
};
const switches = new Set(['report','project','csv','training','holdout','stock','routes','strict',
  'order-lines','opening-stock','departures','actuals-template','service-ids','intake-template','observed-template']);
const selectors = {
  network:options.network,
  recovery:['service-ids','stress','holds','target','trace','ref','csv','project','intake-template','observed-template'],
  fulfillment:['project','csv','trace','stock','routes','at-ms','order-lines','opening-stock','actuals-template'],
  dispatch:['project','csv','trace','compare','departures'],
  slotting:['project','training','holdout','csv'],
  custody:['project','csv','trace','strict']
};
const maxSeed = 0xffffffff;
const seconds = /^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/;
function integer(value, name, lo, hi) {
  const n = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n < lo || n > hi)
    throw new Error(name + ' must be a whole number from ' + lo + ' to ' + hi + '.');
  return n;
}
function args(argv) {
  const command = argv[0];
  if (!Object.hasOwn(options,command)) throw new Error('Unknown command. Use --help for the list.');
  const positional = [];
  const flags = {stop:[],set:[],change:[]};
  for (let i = 1; i < argv.length; i++) {
    const input = argv[i];
    if (!input.startsWith('-') || input === '-') { positional.push(input); continue; }
    const key = input.slice(2);
    if (!input.startsWith('--') || !options[command].includes(key))
      throw new Error('Unsupported option for ' + command + '. See --help.');
    const v = switches.has(key) || (command==='recovery' && key==='stress') ? true : argv[++i];
    if (v !== true && (!v || v.startsWith('--'))) throw new Error('--' + key + ' needs a value.');
    if (Array.isArray(flags[key])) flags[key].push(v);
    else if (Object.hasOwn(flags,key)) throw new Error('Use --' + key + ' only once.');
    else flags[key] = v;
  }
  const n = command === 'list' ? 0 : command === 'trace' ? 2 : 1;
  if (positional.length !== n) throw new Error('Wrong number of arguments for ' + command + '. See --help.');
  if (flags.change.length && flags.compare) throw new Error('Choose either --change or --compare.');
  if (command==='trials' && !flags.change.length && !flags.compare)
    throw new Error('Use --change or --compare to specify the alternative design.');
  if (flags.project && flags.csv) throw new Error('Choose either --project or --csv.');
  const outputs = selectors[command];
  if (outputs && outputs.filter(key=>flags[key]).length>1)
    throw new Error('Choose one ' + command + ' output from --' + outputs.join(', --') + '.');
  if (flags.actuals && outputs.some(key=>key!=='csv' && flags[key]))
    throw new Error('Use --actuals with a summary or --csv for paired handoffs.');
  if (command==='recovery') {
    if (flags.observed && outputs.some(k=>!['service-ids','csv'].includes(k) && flags[k]))
      throw new Error('Use --observed with a summary, --service-ids or --csv.');
    if ((flags.observed || flags['observed-template']) &&
        ['plan','hold','extra-after','extra-slots','hold-per-minute','extra-cost','miss-cost','budget',
         'max-lost','protect-priority'].some(k=>flags[k]))
      throw new Error('Observed comparisons use only the original network. Omit recovery plan and price settings.');
    if (flags.holds && ['plan','hold','extra-after','extra-cost','extra-slots'].some(k=>flags[k]))
      throw new Error('Use --holds N without a fixed --plan, --hold or relief trip settings.');
    if (flags.target!==undefined) {
      if (flags.plan) throw new Error('Use --target without a fixed --plan.');
      if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(flags.target) || Number(flags.target)>100)
        throw new Error('--target needs a percentage from 0 to 100 with at most two decimal places.');
    }
    if (flags.delays && !flags.stress) throw new Error('Use --delays only with --stress.');
    if (flags.ref && !flags.intake) throw new Error('Use --ref with --intake FILE.csv.');
    if (flags.plan && !['keep','hold','extra','both'].includes(flags.plan))
      throw new Error('Choose --plan keep, hold, extra or both.');
    if (flags['intake-template'] && options.recovery.some(k=>k!=='intake-template' && flags[k]))
      throw new Error('Use --intake-template by itself to export an example manifest.');
  }
  if (['fulfillment','rescue','dispatch'].includes(command) && flags.seed!==undefined) {
    if (positional[0]!=='@demo') throw new Error('Use --seed only with @demo. A supplied shift already specifies the orders.');
    if (flags.orders) throw new Error('Choose --seed to generate orders or --orders to supply them.');
  }
  if (command==='custody' && flags.through && flags.project)
    throw new Error('Use --through with a custody summary, --trace or --csv. A project contains the full record.');
  if (command==='slotting') {
    const demo = positional[0]==='@demo';
    if (demo && flags.evaluate) throw new Error('The slotting demo includes two shifts. Use a training file with --evaluate.');
    if (!demo && !flags.evaluate) throw new Error('Supply a separate evaluation file with --evaluate HOLDOUT.json.');
    if ((flags.training || flags.holdout) && (!demo || options.slotting.some(key=>key!=='training' && key!=='holdout' && flags[key])))
      throw new Error('Export a demo shift with slotting @demo --training or --holdout and no search options.');
  }
  if (command==='field') {
    if (!flags.observed) throw new Error('Use --observed with an anonymous outcome CSV.');
    if (!!flags.calibrate !== !!flags.station)
      throw new Error('Use --calibrate TRAIN.csv and --station ID together.');
    if (flags.set.some(s=>/^(volume|pattern|flagPct|heavyPct)=/.test(s)))
      throw new Error('Observed rows fix the volume, pattern and parcel classes.');
  }
  const inputs = [positional[0],flags.compare,flags.feed,flags.observed,flags.calibrate,flags.evaluate,
    flags.orders,flags.inventory,flags.plan,flags.actuals,flags.intake];
  if (inputs.filter(v=>v==='-').length>1)
    throw new Error('Only one input can use standard input.');
  return {command, positional, flags};
}

function read(filename, maxBytes) {
  let data;
  try {
    if (filename !== '-' && fs.statSync(filename).size > maxBytes) throw new RangeError();
    data = fs.readFileSync(filename === '-' ? 0 : filename);
  } catch (err) {
    if (err instanceof RangeError) throw new Error('Input file exceeds ' + maxBytes + ' bytes.');
    throw new Error('Cannot read ' + JSON.stringify(filename) + '. Check the input path.');
  }
  if (data.length > maxBytes) throw new Error('Input file exceeds ' + maxBytes + ' bytes.');
  return data.toString('utf8').replace(/^\uFEFF/,'');
}
function json(path, maxBytes=64000000) {
  const text = read(path,maxBytes);
  try { return JSON.parse(text); }
  catch { throw new Error('Expected a valid UTF-8 JSON document.'); }
}
function plan(path) {
  return Config.normalize(path.startsWith('@') ? Config.preset(path.slice(1)) : json(path));
}
function checked(project) {
  const config = Config.normalize(project);
  const geometry = Routes.plan(config);
  if (!geometry.ok) throw new Error(geometry.errors.join(' '));
  return {config, geometry};
}

// Only explicit scalar keys can be changed. Arbitrary JSON paths, formulas,
// scripts and implicit conversions of strings or booleans are not supported.
const globalFields = ['width','depth','minutes','volume','speed','laneGap','flagPct','heavyPct','pattern'];
const stationFields = ['x','y','servers','capacity','seconds','variation','machine'];
function override(project, changes) {
  for (const arg of changes) {
    const edge = /^([A-Za-z][A-Za-z0-9_-]{0,23})\.to\.([A-Za-z][A-Za-z0-9_-]{0,23})\.(any|regular|heavy|flag)=(\d+)$/.exec(arg);
    if (edge) {
      const [,source,dest,kind,weight] = edge;
      const station = project.stations.find(s=>s.id===source);
      const choices = station?.routes.filter(r=>r.to===dest && r.when===kind);
      if (choices?.length!==1) throw new Error('A weight override needs exactly one matching route. Check origin, destination and class.');
      choices[0].weight = integer(weight,'Weight',1,1000);
      continue;
    }
    const match = /^(?:([A-Za-z][A-Za-z0-9_-]{0,23})\.)?([A-Za-z]+)=([A-Za-z]+|\d+(?:\.\d+)?|\.\d+)$/.exec(arg);
    if (!match) throw new Error('Use FIELD=VALUE, STATION.FIELD=VALUE or ID.to.DEST.CLASS=WEIGHT.');
    const [,id,key,value] = match;
    const allowed = id ? stationFields : globalFields;
    if (!allowed.includes(key)) throw new Error('Choose a field from ' + allowed.join(', ') + '.');
    const target = id ? project.stations.find(s=>s.id === id) : project;
    if (!target) throw new Error('Unknown station ID in override. Check the template or validate the plan.');
    if (id && target.type !== 'process' && key !== 'x' && key !== 'y')
      throw new Error('Only process stations have service settings.');
    if (!id && project.feed && ['flagPct','heavyPct','volume','pattern'].includes(key))
      throw new Error('The supplied arrival rows fix the timing, volume and parcel classes.');
    if (key==='machine') {
      if (value!=='true' && value!=='false') throw new Error('Use true or false for machine.');
      target[key] = value==='true';
    } else if (key==='pattern') target[key] = value;
    else target[key] = Number(value);
  }
  return project;
}
function prepare(project, opts, feed) {
  if (feed) {
    project.feed = feed;
    project.volume = feed.length;
  }
  if (opts.seed !== undefined) project.seed = integer(opts.seed,'Seed',0,maxSeed);
  return checked(override(project,opts.set));
}
function schedule(config, stops) {
  const commands = [];
  const end = config.minutes * 60000;
  for (const text of stops) {
    const parts = text.split(',');
    const [id,from,to] = parts;
    if (parts.length !== 3 || !seconds.test(from) || !seconds.test(to))
      throw new Error('Use --stop ID,FROM_S,TO_S with times in seconds.');
    if (!config.stations.some(s=>s.id === id && s.type === 'process'))
      throw new Error('Use a process station ID with --stop.');
    const start = Math.round(Number(from)*1000), finish = Math.round(Number(to)*1000);
    if (!(start < finish && finish <= end))
      throw new Error('Stop intervals must have positive duration and fit inside the shift.');
    commands.push({type:'stop',id,at:start});
    if (finish < end) commands.push({type:'resume',id,at:finish});
  }
  commands.sort((a,b)=>a.at-b.at || Number(a.type==='stop')-Number(b.type==='stop'));
  const down = new Set();
  for (const item of commands) {
    if (item.type === 'stop') {
      if (down.has(item.id)) throw new Error('Stop intervals overlap at ' + item.id + '.');
      down.add(item.id);
    } else down.delete(item.id);
  }
  return commands;
}
function finish(config, commands, onEvent) {
  const m = new Engine.Model(config,{onEvent});
  for (const cmd of commands) {
    m.advance(cmd.at);
    m.command({type:cmd.type,id:cmd.id});
  }
  m.advance(m.end);
  return m;
}

function outcomes(config, commands) {
  const rows = [];
  finish(config,commands,e=>{
    if (e.type==='offer')
      rows.push({id:e.id,at:e.at,kind:e.kind,status:'unfinished',end:null});
    if (e.type==='handoff' || e.type==='refuse') {
      const row = rows[e.id-1];
      row.status = e.type;
      row.end = e.at;
    }
  });
  return require('./field.js').stringify(rows,config.minutes).trimEnd();
}

function sample(config, commands, seed, pair) {
  const ids = pair ? new Uint8Array(config.volume+1) : null;
  const collect = ids ? e=>{ if (e.type==='handoff') ids[e.id]=1; } : undefined;
  const summary = finish({...config,seed},commands,collect).summary();
  const c = summary.counts;
  const pending = c.working+c.waiting+c.blocked+c.traveling;
  if (c.offered !== config.volume || c.offered !== c.handed+c.refused+pending)
    throw new Error('Parcel accounting failed at seed ' + seed + '.');
  return {
    ids,
    values:[c.offered,c.handed,c.refused,pending,
      c.handed ? (summary.meanFlowMs/1000).toFixed(3) : '',summary.totalMetres.toFixed(3)]
  };
}

function alternative(config, opts, feed) {
  let other;
  if (opts.compare) other = prepare(plan(opts.compare),opts,feed).config;
  if (opts.change.length) other = checked(override(structuredClone(config),opts.change)).config;
  if (other) other.seed = config.seed;
  if (other && !Design.sameInput(config,other))
    throw new Error('Use matching shift lengths, volumes, arrival settings and draw keys or supply one shared --feed CSV.');
  return other;
}

function batch(config, commands, opts, feed) {
  const runs = integer(opts.runs ?? '10','Runs',1,1000);
  if (config.seed + runs - 1 > maxSeed)
    throw new RangeError('Batch would exceed the last seed. Use a smaller --seed or --runs.');
  const other = alternative(config,opts,feed);
  const alternate = other ? schedule(other,opts.stop) : null;
  const metrics = ['offered','handed','refused','pending','mean_flow_s','transport_m'];
  const header = ['seed',...metrics];
  if (other) header.push(...metrics.map(m=>'alt_'+m),'gained_ids','lost_ids','net_handed');
  const lines = [header.join(',')];
  for (let i=0; i<runs; i++) {
    const seed = config.seed+i;
    const a = sample(config,commands,seed,!!other);
    const values = [seed,...a.values];
    if (other) {
      const b = sample(other,alternate,seed,true);
      let gained = 0, lost = 0;
      for (let j=1; j<=config.volume; j++) {
        if (a.ids[j] < b.ids[j]) gained++;
        if (a.ids[j] > b.ids[j]) lost++;
      }
      values.push(...b.values,gained,lost,gained-lost);
    }
    lines.push(values.join(','));
  }
  return lines.join('\n');
}

const pretty = value=>JSON.stringify(value,null,2);

// These modes use the same paired trials and field measurements as the web
// app. Leave raw arrival rows out of the results unless --project is explicit.
function evaluate(command, config, opts, feed) {
  const trials = require('./trials.js');
  const settings = {runs:integer(opts.runs ?? '12','Runs',2,128)};
  let steps;
  if (command==='optimize') {
    settings.train = integer(opts.train ?? '3','Training seeds',1,16);
    settings.extra = integer(opts['extra-workers'] ?? '0','Extra workers',0,8);
    settings.limit = integer(opts.limit ?? '12','Candidate limit',1,64);
    steps = trials.search(config,settings);
  } else {
    steps = trials.compare(config,alternative(config,opts,feed),settings);
  }
  const result = trials.finish(steps);
  if (opts.csv) return trials.csv(result).trimEnd();
  const {project,...report} = result;
  if (opts.project) return pretty(checked(project).config);
  return pretty({settings:{seed:config.seed,...settings},...report});
}

function observe(config, opts) {
  const field = require('./field.js');
  const settings = {intervalMinutes:integer(opts.interval ?? '15','Interval in minutes',1,1440)};
  const observed = read(opts.observed,8000000);
  if (opts.calibrate) {
    const training = read(opts.calibrate,8000000);
    const {project,...report} = field.calibrate(config,training,observed,opts.station,settings);
    if (opts.project) return pretty(field.project(project,observed));
    return pretty({seed:config.seed,...report});
  }
  if (opts.project) return pretty(field.project(config,observed));
  return pretty({seed:config.seed,...field.validate(config,observed,settings)});
}

function network(path, opts) {
  const model = require('./network.js');
  const scenario = file=>file==='@demo' ? model.demo() : file==='@cargo' ? model.cargo() :
    file==='@international' ? require('./international.js').demo() : json(file);
  const summary = ({parcels,...report})=>report;
  const input = scenario(path);
  if (opts.project) return pretty(model.normalize(input));
  if (opts.manifest) return model.manifest(input,opts.manifest).trimEnd();
  if (opts.sweep) return pretty(model.sweep(input,opts.sweep));
  if (opts.stress) {
    const ids = opts.stress.split(',').map(id=>id.trim());
    if (ids.length!==2 || !ids.every(Boolean)) throw new Error('Use --stress FEEDER,CONNECTION.');
    return pretty(require('./stress.js').run(input,ids[0],ids[1]));
  }
  if (opts.compare) {
    const {reference,proposal,...impact} = model.compare(input,scenario(opts.compare));
    return pretty({reference:summary(reference),proposal:summary(proposal),...impact});
  }
  const traceId = opts.trace ? integer(opts.trace,'Parcel ID',1,100000) : undefined;
  const result = model.run(input,{traceId,keepHub:opts.hub});
  if (opts.hub) {
    if (!result.hubProject) throw new Error('No in-shift arrivals at this hub. Select a hub with active demand.');
    return pretty(checked(result.hubProject).config);
  }
  if (opts.csv) return model.csv(result).trimEnd();
  if (traceId) {
    const parcel = result.parcels.find(p=>p.id===traceId);
    if (!parcel) throw new Error('No such parcel in this network.');
    return pretty(parcel);
  }
  return pretty(summary(result));
}

// Recovery runs may include real service IDs, floor names and manifest references.
// Keep model identifiers out of the default comparison and stress report.
function recovery(path, opts) {
  const model = require('./recovery.js');
  const network = require('./network.js');
  const international = path==='@international' ? require('./international.js') : null;
  const manifest = opts.intake || opts['intake-template'] || opts.observed || opts['observed-template']
    ? require('./manifest.js') : null;
  const raw = international ? international.demo() : path==='@demo' ? model.demo() : json(path);
  let input;
  // Some network errors include hub or service names. A batch job should
  // never echo them to stderr on a malformed private project.
  try { input = network.normalize(raw); }
  catch { throw new Error('Invalid recovery network. Check the hubs, routes, services and departure schedule.'); }
  if (opts['intake-template']) return manifest.template(input).trimEnd();
  const settings = {...model.defaults(),...international?.settings()};
  if (opts.upstream) settings.upstream = opts.upstream;
  if (opts.connection) settings.connection = opts.connection;
  const feeder = input.legs.find(t=>t.id===settings.upstream);
  if (!feeder) throw new Error('Select an existing feeder with --upstream LEG.');
  if (opts.delay!==undefined) feeder.delay = integer(opts.delay,'Feeder delay',0,43200);
  for (const [key,field,lo,hi] of [['hold','hold',1,1440],['extra-after','extraAfter',1,1440],
    ['extra-slots','extraSlots',1,100000],['max-lost','maxLost',0,100000],['protect-priority','protectPriority',0,99]]) {
    if (opts[key]===undefined) continue;
    settings[field] = key==='protect-priority' && opts[key]==='-1' ? -1 : integer(opts[key],'--'+key,lo,hi);
  }
  for (const [key,field] of [['hold-per-minute','holdPerMinute'],['extra-cost','extraCost'],
    ['miss-cost','missCost'],['budget','budget']]) {
    if (opts[key]===undefined) continue;
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(opts[key]))
      throw new Error('--'+key+' needs a nonnegative amount with at most two decimal places.');
    settings[field] = Number(opts[key]);
  }
  let delays;
  if (opts.delays) {
    delays = opts.delays.split(',').map(s=>integer(s.trim(),'Stress delay',0,43200));
    if (delays.length<2 || delays.length>12 || new Set(delays).size!==delays.length)
      throw new Error('Use 2–12 distinct delay values with --delays.');
  }
  let refs;
  if (opts.intake) {
    const imported = manifest.read(input,read(opts.intake,16000003));
    input = imported.network;
    refs = imported.refs;
  }
  if (opts.holds) {
    const limit = integer(opts.holds,'Hold limit',1,45);
    const {holdPerMinute,missCost,budget,maxLost,protectPriority} = settings;
    const options = {holdPerMinute,missCost,budget,maxLost,protectPriority};
    const sweep = model.holds({network:input,options:{...settings,hold:limit,extraAfter:limit}},limit);
    return pretty({delay:feeder.delay,options,...sweep});
  }
  let traceId;
  if (opts.ref) {
    traceId = refs.indexOf(opts.ref)+1;
    if (!traceId) throw new Error('Unknown reference. Use an exact value from the intake manifest.');
  }
  if (opts.trace) traceId = integer(opts.trace,'Original ID',1,100000);
  const report = model.run(input,settings);
  if (opts.target!==undefined) {
    const {upstream,connection,...options} = report.options;
    const departure = report.network.legs.find(t=>t.id===connection).depart;
    const holdLimit = Math.min(20,43200-departure);
    const trials = model.targetTrials(report,holdLimit);
    const result = require('./target.js').solve(report,trials,Number(opts.target));
    const shortfall = result.best ? 0 : result.required-result.closest.onTime;
    const status = result.best ? 'Target met by an eligible tested plan.'
      : 'No eligible tested plan meets this target. Other schedules were not evaluated.';
    return pretty({delay:feeder.delay,options,holdLimit,status,shortfall,...result});
  }
  if (opts['observed-template']) return manifest.observedTemplate(report,refs).trimEnd();
  if (opts.observed) {
    const checked = manifest.observed(report,refs,read(opts.observed,16000003));
    if (opts.csv) return manifest.observedCsv(checked).trimEnd();
    return pretty({summary:checked.summary,services:checked.services.map(({id,...s},i)=>
      ({number:i+1,...(opts['service-ids'] ? {id} : {}),...s}))});
  }
  const plan = opts.plan ? report.plans.find(p=>p.id===opts.plan) : report.best;
  if (opts.project) {
    if (!plan.eligible) throw new Error('Cannot export this plan. '+plan.flags.join('. ')+'.');
    return pretty(plan.network);
  }
  if (opts.csv) return (refs ? manifest.writePairs(report,plan.id,refs) : model.csv(report,plan.id)).trimEnd();
  const choice = {best:report.best.id,selected:plan.id,delay:feeder.delay};
  if (traceId) {
    const pair = model.trace(report,plan.id,traceId);
    return pretty({...choice,...pair});
  }
  const {upstream,connection,...numeric} = report.options;
  const options = opts['service-ids'] ? report.options : numeric;
  if (opts.stress) return pretty({...choice,options,...model.stress(report,plan.id,delays)});
  const plans = report.plans.map(p=>({
    id:p.id,label:p.label,eligible:p.eligible,flags:p.flags,cost:p.cost,value:p.value,
    offered:p.offered,before:p.before,onTime:p.onTime,late:p.late,missed:p.missed,
    undelivered:p.undelivered,stranded:p.stranded,unfinished:p.unfinished,closed:p.closed,refused:p.refused,
    net:p.net,gained:p.gained,lost:p.lost,protectedLost:p.protectedLost,
    accelerated:p.accelerated,delayed:p.delayed,worstDelayMs:p.worstDelayMs,
    completedGains:p.completedGains,completedLosses:p.completedLosses,
    services:p.services.map(({id,...row},i)=>({number:i+1,...(opts['service-ids'] ? {id} : {}),...row}))
  }));
  return pretty({...choice,options,plans});
}

function shift(path, opts) {
  const model = require('./fulfillment.js');
  const seed = opts.seed===undefined ? undefined : integer(opts.seed,'Seed',0,maxSeed);
  let input = path==='@demo' ? model.demo(seed) : json(path);
  if (!input || typeof input!=='object' || Array.isArray(input))
    throw new Error('Expected a fulfillment project object.');
  const fields = ['minutes','pickers','packers','speed','pickSeconds','packSeconds','batch','cartUnits','packCapacity'];
  const changed = new Set();
  for (const setting of opts.set) {
    const pair = /^([A-Za-z]+)=(\d+(?:\.\d+)?|\.\d+)$/.exec(setting);
    if (!pair || !fields.includes(pair[1]))
      throw new Error('Use --set FIELD=NUMBER for ' + fields.join(', ') + '.');
    const field = pair[1];
    if (changed.has(field)) throw new Error('Set ' + field + ' only once.');
    input[field] = Number(pair[2]);
    changed.add(field);
  }
  if (opts.orders || opts.inventory) {
    const orders = opts.orders ? read(opts.orders,6000003) : undefined;
    const stock = opts.inventory ? read(opts.inventory,64003) : undefined;
    return require('./waves.js').read(input,orders,stock);
  }
  return input;
}

function fulfillment(path, opts) {
  const model = require('./fulfillment.js');
  const input = shift(path,opts);
  if (opts['order-lines']) return require('./waves.js').orders(input).trimEnd();
  if (opts['opening-stock']) return require('./waves.js').stock(input).trimEnd();
  if (opts.project) return pretty(model.normalize(input));
  const result = model.run(input);
  if (opts['actuals-template']) return require('./actuals.js').template(result).trimEnd();
  if (opts.actuals) {
    const actuals = require('./actuals.js');
    const audit = actuals.compare(result,read(opts.actuals,1000003));
    return opts.csv ? actuals.csv(audit).trimEnd() : pretty(audit.summary);
  }
  if (opts.csv) return model.csv(result).trimEnd();
  if (opts.trace) return pretty(model.trace(result,opts.trace));
  if (opts.stock) return pretty(result.bins);
  if (opts.routes) return JSON.stringify(result.tasks);
  if (opts['at-ms']!==undefined) {
    const at = integer(opts['at-ms'],'Elapsed milliseconds',0,result.end);
    const {config,...snapshot} = model.snapshot(result,at);
    return pretty(snapshot);
  }
  return pretty(result.summary);
}

function rescue(path, opts) {
  const model = require('./rescue.js');
  const minutes = integer(opts.minutes ?? '30','Receipt flexibility in minutes',1,120);
  const result = model.run(shift(path,opts),opts.trace,minutes);
  if (opts.project) return pretty(result.project);
  if (opts.csv) return model.csv(result).trimEnd();
  const {id,index,receipt,trials,best,reference,proposal,gained,lost,worst} = result;
  const target = opts.trace ? {id,receipt} : {receipt:{at:receipt.at,units:receipt.units}};
  // Target timing belongs to an individual. Only expose it for explicit traces.
  const metric = trial=>{
    if (opts.trace) return trial;
    const {targetStatus,targetEnd,...summary} = trial;
    return summary;
  };
  return pretty({...target,index,minutes,best:metric(best),reference,proposal,gained:gained.length,
    lost:lost.length,worstDelayMs:worst?.delayMs ?? null,trials:trials.map(metric)});
}

function dispatch(path, opts) {
  const model = require('./dispatch.js');
  const result = require('./fulfillment.js').run(shift(path,opts));
  const plan = opts.plan ? json(opts.plan) : {};
  const summary = ({plan,totals,legs})=>({plan,totals,legs});
  if (opts.departures) return pretty(model.sweep(result,plan));
  if (opts.compare) {
    const {reference,proposal,gained,lost} = model.compare(result,plan,json(opts.compare));
    return pretty({reference:summary(reference),proposal:summary(proposal),gained,lost});
  }
  const report = model.run(result,plan);
  if (opts.project) return pretty(report.plan);
  if (opts.csv) return model.csv(report).trimEnd();
  if (opts.trace) {
    const order = report.orders.find(row=>row.id===opts.trace);
    if (!order) throw new Error('Choose an existing order ID.');
    return pretty(order);
  }
  return pretty(summary(report));
}

function custody(path, opts) {
  const model = require('./custody.js');
  const input = path==='@demo' ? model.demo() : path==='@corrected' ? model.correctionDemo() : json(path,256000000);
  if (opts.project) return JSON.stringify(model.normalize(input));
  const through = opts.through===undefined ? undefined : integer(opts.through,'Observation count',0,600000);
  const result = model.run(input,through);
  if (opts.csv) return model.csv(result).trimEnd();
  if (opts.trace) return pretty(model.trace(result,opts.trace));
  const {onTime,parcels,conflicts} = result.summary;
  if (opts.strict && (onTime!==parcels || conflicts))
    throw new Error('Custody check failed. Confirmed on time ' + onTime + ' of ' + parcels + '. Conflicts ' + conflicts + '.');
  return pretty(result.summary);
}

function slotting(path, opts) {
  const model = require('./slotting.js');
  if (opts.training || opts.holdout) {
    const days = model.days();
    return pretty(require('./fulfillment.js').normalize(opts.training ? days.training : days.holdout));
  }
  const settings = {};
  if (opts.limit) settings.limit = integer(opts.limit,'Candidate limit',1,64);
  if (opts['max-batch']) settings.maxBatch = integer(opts['max-batch'],'Maximum batch size',1,16);
  if (opts['max-swaps']) settings.maxSwaps = integer(opts['max-swaps'],'Maximum swaps',0,16);
  for (const [key,field] of [['hourly','hourly'],['miss-cost','missCost'],['swap-cost','swapCost']]) {
    if (opts[key]===undefined) continue;
    const value = Number(opts[key]);
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(opts[key]) || value>1000000)
      throw new Error('--' + key + ' must be a number from 0 to 1000000.');
    settings[field] = value;
  }
  const result = path==='@demo' ? model.demo(settings) : model.run(json(path),json(opts.evaluate),settings);
  if (opts.csv) return model.csv(result).trimEnd();
  if (opts.project) return pretty(result.project);
  // Keep order IDs, SKU codes and input streams out of summary logs.
  const {label,changed,decision,flags,action,options,ranking,reference,proposal,delta,gained,lost,worst} = result;
  return pretty({label,changed,decision,flags,
    action:{batch:action.batch,swaps:action.swaps.map(({from,to})=>({from,to}))},
    options,ranking,reference,proposal,delta,
    gained:gained.length,lost:lost.length,worstDelayMs:worst?.delayMs ?? null});
}

function execute(argv) {
  if (!argv.length || ['-h','--help','help'].includes(argv[0])) return help;
  if (argv.length===1 && ['--version','-v'].includes(argv[0])) return version;
  const {command,positional:[path,id],flags} = args(argv);
  if (command==='list') return pretty(Config.presets());
  if (command==='template') return pretty(checked(Config.preset(path)).config);
  if (command==='network') return network(path,flags);
  if (command==='recovery') return recovery(path,flags);
  if (command==='fulfillment') return fulfillment(path,flags);
  if (command==='rescue') return rescue(path,flags);
  if (command==='dispatch') return dispatch(path,flags);
  if (command==='custody') return custody(path,flags);
  if (command==='slotting') return slotting(path,flags);
  if (command==='verify') {
    const saved = json(path);
    const audit = require('./check.js').check(saved);
    const replay = Engine.reproduce(saved).report();
    if (!isDeepStrictEqual(replay,saved)) throw new Error('Recomputed shift differs from the report.');
    return pretty({...audit,reproduced:true});
  }
  const project = plan(path);
  // Replacing an embedded feed must also allow a different shift length.
  if (command==='field') delete project.feed;
  const feed = flags.feed ? Arrivals.parse(read(flags.feed,8000000)) : undefined;
  const {config,geometry} = prepare(project,flags,feed);
  if (command==='trials' || command==='optimize') return evaluate(command,config,flags,feed);
  if (command==='field') return observe(config,flags);
  if (command==='configure') return pretty(config);
  if (command==='validate') return pretty({
    ok:true,name:config.name,width:config.width,depth:config.depth,volume:config.volume,
    minutes:config.minutes,seed:config.seed,pattern:config.feed ? 'fixed' : config.pattern,
    ...(config.laneGap ? {laneGap:config.laneGap} : {}),
    stations:config.stations.map(({id,type,name})=>({id,type,name})),
    paths:geometry.paths.map(({from,to,distance})=>({from,to,distance}))
  });
  if (command==='arrivals') {
    const rows = [];
    finish(config,[],e=>{ if (e.type==='offer') rows.push({at:e.at,kind:e.kind}); });
    return Arrivals.stringify(rows,config.minutes).trimEnd();
  }
  const commands = schedule(config,flags.stop);
  if (command==='batch') return batch(config,commands,flags,feed);
  if (command==='outcomes') return outcomes(config,commands);
  if (command==='trace') {
    const parcel = integer(id,'Parcel ID',1,config.volume);
    return pretty(finish(config,commands).trace(parcel));
  }
  const m = finish(config,commands);
  if (!flags.report) return pretty(m.summary());
  const report = m.report();
  require('./check.js').check(report);
  return JSON.stringify(report);
}

module.exports = {execute};
if (require.main===module) {
  process.stdout.on('error',err=>{ if (err.code !== 'EPIPE') throw err; });
  try { process.stdout.write(execute(process.argv.slice(2))+'\n'); }
  catch (err) {
    process.stderr.write('Parcel Shift: '+err.message.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,600)+'\n');
    process.exitCode = 1;
  }
}

