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
  '  SCENARIO                 Network JSON file, @demo or - for standard input',
  '  --project                Export the scenario as JSON',
  '  --csv                    Write one outcome per original',
  '  --trace ID               Show the journey of one original by its 1-based ID',
  '  --compare OTHER          Compare two scenarios on matched demand',
  '  --sweep LEG              Test later scheduled departures for one leg',
  '  --stress LEG,NEXT        Compare one connection across multiple feeder delays',
  '  --hub ID                 Export one floor project with its modeled arrivals',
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
  '',
  'See docs/CLI10.md for examples, units and reproducibility limits.'
].join('\n');

const options = {
  list:[], template:[], verify:[], validate:['feed','seed','set'], configure:['feed','seed','set'],
  arrivals:['feed','seed','set'], run:['feed','seed','set','stop','report'],
  outcomes:['feed','seed','set','stop'],
  trace:['feed','seed','set','stop'], batch:['feed','seed','set','stop','runs','change','compare'],
  trials:['feed','seed','set','runs','change','compare','csv'],
  optimize:['feed','seed','set','runs','csv','train','extra-workers','limit','project'],
  field:['seed','set','observed','interval','station','calibrate','project'],
  network:['project','csv','trace','compare','sweep','stress','hub']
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
    const v = ['report','project','csv'].includes(key) ? true : argv[++i];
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
  if (command==='network' && options.network.filter(key=>flags[key]).length>1)
    throw new Error('Choose one network output from --project, --csv, --trace, --compare, --sweep, --stress or --hub.');
  if (command==='field') {
    if (!flags.observed) throw new Error('Use --observed with an anonymous outcome CSV.');
    if (!!flags.calibrate !== !!flags.station)
      throw new Error('Use --calibrate TRAIN.csv and --station ID together.');
    if (flags.set.some(s=>/^(volume|pattern|flagPct|heavyPct)=/.test(s)))
      throw new Error('Observed rows fix the volume, pattern and parcel classes.');
  }
  if ([positional[0],flags.compare,flags.feed,flags.observed,flags.calibrate].filter(v=>v === '-').length > 1)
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
function json(path) {
  const text = read(path,64000000);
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
  const scenario = file=>file==='@demo' ? model.demo() : json(file);
  const summary = ({parcels,...report})=>report;
  const input = scenario(path);
  if (opts.project) return pretty(model.normalize(input));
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

function execute(argv) {
  if (!argv.length || ['-h','--help','help'].includes(argv[0])) return help;
  if (argv.length===1 && ['--version','-v'].includes(argv[0])) return version;
  const {command,positional:[path,id],flags} = args(argv);
  if (command==='list') return pretty(Config.presets());
  if (command==='template') return pretty(checked(Config.preset(path)).config);
  if (command==='network') return network(path,flags);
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

