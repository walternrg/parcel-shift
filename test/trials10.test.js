'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const C=require('../kit/config.js');
const D=require('../kit/design.js');
const Compare=require('../kit/compare.js');
const T=require('../kit/trials.js');
const compare=(a,b,opts)=>T.finish(T.compare(a,b,opts));
const search=(a,opts)=>T.finish(T.search(a,opts));
function parallel(){
  const a=C.preset('minimal');
  Object.assign(a,{seed:1,minutes:3,volume:17,pattern:'waves'});
  D.locate(a,'work').capacity=2;
  return D.add(a,'in','parallel',0).config;
}
function fixed(times){
  return {...C.preset('minimal'),minutes:1,volume:times.length,feed:times.map(at=>({at,kind:'regular'}))};
}

test('search uses disjoint seed ranges and locks the trained staffing change',()=>{
  const a=C.preset('ecommerce'),before=structuredClone(a);
  const r=search(a);
  assert.deepEqual(a,before);
  assert.deepEqual(r.trainSeeds,[1702,1703,1704]);
  assert.deepEqual(r.rows.map(x=>x.seed),Array.from({length:12},(_,i)=>1705+i));
  assert.equal(r.label,r.ranking[0].label);
  assert.equal(D.locate(r.project,'pick').servers,5);
  assert.equal(D.locate(r.project,'packA').servers,2);
  assert.equal(r.reference.people,10);
  assert.equal(r.proposal.people,10);
  assert.equal(r.delta.handed,1236.75);
  assert.deepEqual(r.interval,[1187,1283]);
  assert.equal(r.wins,12);
  assert.equal(r.proposal.worst,4500);
  assert.equal(r.gained,14841);
  assert.equal(r.lost,0);
  assert.equal(r.ranking[0].worst,4500);
  assert(r.ranking.some(x=>x.label.includes('packA/packB')));
  assert.equal(r.ranking.length,10);
  assert(r.ranking.every(x=>x.people===10&&x.machines===1));
  assert.equal(r.fixedFeed,false);
  // Re-run the winner on the same seeds, without any selection.
  const check=compare({...a,seed:1705},{...r.project,seed:1705});
  assert.deepEqual(check.rows,r.rows);
  assert.deepEqual(check.byKind,r.byKind);
  assert.deepEqual(check.ranking,[]);
  assert.deepEqual(check.trainSeeds,[]);
  assert.deepEqual(r.byKind.heavy,{offered:3906,reference:2882,proposal:3906,gained:1024,lost:0});
});

test('a false positive stays visible even when every holdout shift loses',()=>{
  const a=parallel(),r=search(a,{train:1,runs:3});
  const baseline=r.ranking.find(x=>x.index===0);
  assert.equal(r.ranking[0].handed,baseline.handed);
  assert(r.ranking[0].p95Ms<baseline.p95Ms);
  assert.deepEqual(r.rows.map(x=>x.delta.handed),[-3,-4,-1]);
  assert.deepEqual([r.wins,r.ties,r.losses],[0,0,3]);
  assert.deepEqual([r.gained,r.lost],[5,13]);
  assert(Math.abs(r.sd-Math.sqrt(7/3))<1e-10);
  assert.equal(r.byKind.regular.gained,5);
  assert.equal(r.byKind.regular.lost,13);
  for(const row of r.rows){
    const x=Compare.pair({...a,seed:row.seed},{...r.project,seed:row.seed});
    assert.equal(x.gained,row.gained);
    assert.equal(x.lost,row.lost);
    assert.equal(x.gained-x.lost,row.delta.handed);
    assert.equal(row.delta.handed+row.delta.refused+row.delta.unfinished,0);
  }
  const more=search(a,{train:1,runs:8});
  assert.deepEqual(more.project,r.project);
  assert.deepEqual(more.ranking,r.ranking);
  assert.deepEqual(more.rows.slice(0,3),r.rows);
});

test('fixed feed p95 is nearest rank among handoffs with honest missing values',()=>{
  // With 1 m/s movement and a 1 s workbench, 20 simultaneous arrivals
  // leave at seconds 6 through 25. Their 19th completion takes 24 s.
  const a=fixed(new Array(20).fill(0));
  Object.assign(D.locate(a,'work'),{capacity:20,seconds:1,variation:0});
  const b=D.clone(a);
  D.locate(b,'work').seconds=120;
  const r=compare(a,b,{runs:2});
  assert.equal(r.fixedFeed,true);
  assert.equal(r.reference.p95Ms,24000);
  assert.equal(r.proposal.handed,0);
  assert.equal(r.proposal.unfinished,20);
  assert.equal(r.proposal.p95Ms,null);
  assert.equal(r.delta.p95Ms,null);
  assert.equal(r.losses,2);
  assert.equal(r.sd,0);
  const lines=T.csv(r).trim().split('\n').map(x=>x.split(','));
  assert.equal(lines.length,3);
  for(const row of lines.slice(1)){
    assert.equal(row.length,lines[0].length);
    assert.equal(row[lines[0].indexOf('reference_p95_ms')],'24000');
    assert.equal(row[lines[0].indexOf('proposal_p95_ms')],'');
    assert.equal(row[lines[0].indexOf('delta_p95_ms')],'');
    assert.equal(row[lines[0].indexOf('lost_ids')],'20');
  }
  assert(!T.csv(r).includes('regular'));
});

test('a capped staffing search never invents slots, shrinks the team or changes a machine',()=>{
  const a=fixed(new Array(10).fill(0)),work=D.locate(a,'work');
  Object.assign(work,{capacity:3,seconds:10,variation:0});
  const options={train:1,runs:2,extra:8};
  const r=search(a,options);
  assert.equal(r.ranking.length,3);
  assert.equal(Math.max(...r.ranking.map(x=>x.people)),3);
  assert.equal(D.locate(r.project,'work').capacity,3);
  assert.deepEqual(r.project.feed,a.feed);
  assert.equal(search(a,{...options,extra:1}).ranking.length,2);
  assert.equal(search(a,{...options,extra:0}).ranking.length,1);
  work.machine=true;
  assert.equal(search(a,options).ranking.length,1);
  work.machine=false;
  work.capacity=work.servers;
  assert.equal(search(a,options).ranking.length,1);
});

test('only parallel processes with identical downstream rules receive split suggestions',()=>{
  const a=parallel();
  const short={runs:2,train:1};
  assert.equal(search(a,short).ranking.length,3);
  const b=D.clone(a);
  D.locate(b,'work1').machine=true;
  assert.equal(search(b,short).ranking.length,1);
  const c=D.add(a,'work','exit',0).config;
  assert.equal(search(c,short).ranking.length,1);
  const d=D.add(a,'in','exit',0).config;
  assert.equal(search(d,short).ranking.length,1);
  const e=D.clone(a);
  D.locate(e,'in').routes.push({to:'work',when:'any',weight:2});
  assert.equal(search(e,short).ranking.length,1);
});

test('one simulation per progress step, cancellable and reproducible with a bounded search',()=>{
  const a=parallel(),before=structuredClone(a),settings={train:2,runs:3,limit:1,extra:2};
  const job=T.search(a,settings);
  assert.equal(job.next().value.done,1);
  assert(job.return().done);
  assert.deepEqual(a,before);
  const steps=[...T.search(a,settings)];
  assert.equal(steps.length,10);
  for(const [i,step] of steps.entries()){
    assert.equal(step.done,i+1);
    assert.equal(step.total,steps.length);
    assert.equal(step.phase,i<4?'train':'holdout');
  }
  assert.deepEqual(search(a,settings),search(a,settings));
  const other=[...T.compare(a,a,{runs:2})];
  assert(other.every(x=>x.phase==='compare'&&x.total===4));
  const identical=compare(a,a,{runs:2});
  assert.equal(identical.ties,2);
  assert.deepEqual(identical.interval,[0,0]);
  assert.equal(identical.gained+identical.lost,0);
});

test('paired trials reject mismatched arrival streams and malformed budgets',()=>{
  const a=C.preset('minimal');
  for(const override of [{seed:2},{minutes:3},{volume:1},{flagPct:1},{pattern:'waves'}])
    assert.throws(()=>compare(a,{...a,...override}),/Match/);
  assert.throws(()=>compare(fixed([1]),fixed([2])),/Match/);
  const b=fixed([1]);b.feed[0].kind='heavy';
  assert.throws(()=>compare(b,fixed([1])),/Match/);
  for(const opts of [{runs:1},{runs:129},{train:0},{train:17},{extra:-1},{extra:9},
    {limit:0},{limit:65},{runs:4.5},{extra:'2'},{typo:3},null])
    assert.throws(()=>search(a,opts));
  assert.throws(()=>compare(a,a,{train:2}));
  assert.throws(()=>search({...a,seed:0xffffffff-2},{train:2,runs:2}),/seed/);
  assert.equal(search({...a,seed:0xffffffff-3},{train:2,runs:2}).rows.at(-1).seed,0xffffffff);
});
