'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Z=require('../kit/solve.js'),S=require('../kit/spill.js');
const clock={AA:1,AB:1,BA:2,BB:3};
const model={status:'ready',trigger:16,plan:{cutoff:300,goal:66,queueLimit:24,breakMs:100,
    earliest:13,latest:50,step:6,drift:1,load:4,reset:0},
  fresh:{total:1},worn:{total:1},times:{nominal:clock,slow:clock},
  receiver:{slots:1,expanded:1,wearAfter:0,service:1,jamAt:0,jamMs:0,restoreMs:0}};
const policy={...Z.protectedPolicy(),loaderMs:15,loaderTarget:7,floorPairs:0,movePairs:0,
  padMs:0,reserve:0,loaderCost:5};
const day=(id,l)=>({id,pairs:l.map(([at,front,rear=front],i)=>({id:'P'+i,at,order:'AA',front,rear}))});
const training=day('D',[[0,20],[20,30],[116,129]]);
const easy=day('H',[[0,160],[25,160],[121,170]]);

// Use the published fault calendars and audited event simulator only.
// Enumerate concrete designs and compare each individual deadline without
// the optimizer's grouping, pruning, bit mask, configuration or comparator.
function choices(m,p){
  const a=m.plan,b=m.receiver,all=[];
  const triggers=new Set([m.trigger]);
  if(p.retime)for(const t of [a.earliest,a.latest,m.trigger-a.step,m.trigger+a.step])
    if(t>=a.earliest&&t<=a.latest)triggers.add(t);
  for(const trigger of triggers)for(let mask=0;mask<16;mask++){
    const fast=!!(mask&1),protect=!!(mask&2),maintain=!!(mask&4),gate=!!(mask&8);
    if(gate&&(!p.retime||trigger!==m.trigger))continue;
    if(fast&&b.jamMs<=b.restoreMs||protect&&p.loaderMs<=p.loaderTarget||
        maintain&&(m.worn.total<=m.fresh.total||b.wearAfter>=5000))continue;
    for(let slots=b.slots;slots<=b.expanded;slots++)
      for(let moved=0;moved<=Math.min(slots-b.slots,p.movePairs);moved++)
        for(let intake=0;intake<=p.floorPairs;intake++){
          const bought=slots-b.slots-moved,space=intake+bought,limit=a.queueLimit+2*(intake-moved);
          if(space>p.floorPairs||2*moved>a.queueLimit||limit>10000)continue;
          const prices=[fast&&p.receiverCost,protect&&p.loaderCost,maintain&&p.gripCost,gate&&p.referenceCost,
            moved*p.moveCost,bought*p.slotCost,intake*p.intakeCost];
          if(prices.some(x=>x<0))continue;
          const cost=prices.reduce((n,x)=>n+Number(x),0);
          all.push({trigger,fast,protect,maintain,...(gate?{gate}:{}),slots,moved,bought,intake,space,limit,cost});
        }
  }
  return all;
}
function engine(m,p,{day,info},d,reference){
  const a=m.plan,b=m.receiver;
  const outages=(starts,ms)=>ms?starts.map(at=>({at,ms})):[];
  return S.simulate(day,{...a,slots:d.slots,queueLimit:d.limit,service:b.service,times:m.times[info.key],
    trigger:d.gate?Math.min(a.latest,reference.summary.stop):d.trigger,
    wearAfter:d.maintain?5000:b.wearAfter,fresh:m.fresh.total,worn:m.worn.total,
    stops:outages(info.recv,d.fast?b.restoreMs+info.receiverPad:b.jamMs),
    stationStops:outages(info.feed,d.protect?p.loaderTarget+info.loaderPad:p.loaderMs)});
}
function evaluate(m,p,cases,d){
  let failed=0,late=0,peak=0,blockedMs=0,lost=0,gained=0,harmedCases=0,witness=null;
  for(const trial of cases){
    const {day,info,reference}=trial,y=engine(m,p,trial,d,reference);
    const s=y.summary;
    let hit=0,miss=0,recovered=0;
    for(const [i,pair] of day.pairs.entries())for(const due of [pair.front,pair.rear]){
      const limit=Math.min(m.plan.cutoff,due);
      const a=reference.rows[i].exit<=limit,b=y.rows[i].exit<=limit;
      if(a&&!b)miss++;
      if(!a&&b)recovered++;
      if(b)hit++;
    }
    if(miss)harmedCases++;
    if(miss>(witness?.lost??0))witness={info,gained:recovered,lost:miss};
    if(miss||s.peak+p.reserve>d.limit||s.stop>m.plan.latest||s.stop<d.trigger||
       s.drainedAt>m.plan.cutoff||100*hit<2*day.pairs.length*m.plan.goal)failed++;
    gained+=recovered;lost+=miss;late+=s.late;peak=Math.max(peak,s.peak);blockedMs+=s.blockedMs;
  }
  const recovery=d.fast||d.protect;
  const kind=d.slots>m.receiver.slots?(recovery?'combined':'buffer'):recovery?'recovery':d.maintain?'grip':'operations';
  return {failed,lost,gained,harmedCases,witness,entry:{plan:d,late,peak,blockedMs,kind}};
}
function rank({entry:{plan:d,late,peak,blockedMs}}){
  return [d.cost,late,peak,blockedMs,d.space,d.moved,d.slots,d.trigger,+d.fast,+d.protect,+d.maintain,+!!d.gate];
}
function exhaustive(m,p,train=training,testDay=easy){
  const all=choices(m,p);
  const base=all.find(x=>x.trigger===m.trigger&&!x.space&&!x.moved&&!x.gate&&!x.fast&&!x.protect&&!x.maintain);
  const scenarios=(d,check)=>Z.scenarios(m,p,[d],check).map(t=>({...t,reference:engine(m,p,t,base)}));
  const screen=scenarios(train,false),scores=all.map(d=>evaluate(m,p,screen,d));
  const passing=scores.filter(s=>!s.failed).sort((a,b)=>{
    const x=rank(a),y=rank(b);
    return x.map((n,i)=>n-y[i]).find(n=>n!==0)||0;
  });
  const start=scores.find(s=>s.entry.plan===base);
  const best=start.failed?passing.find(s=>s.entry.plan.cost<=p.budget):start;
  const chosen=best?.entry.plan??null;
  const confirmation=chosen?evaluate(m,p,scenarios(testDay,true),chosen):null;
  const status=!chosen?(passing.length?'over-budget':'no-fit'):confirmation.failed?'rejected':best===start?'unchanged':'passed';
  const r=Z.run(m,p,[train],[testDay]);
  assert.equal(r.status,status);
  assert.deepEqual(r.choice,chosen);
  assert.equal(r.ledger.plans,all.length);
  assert.equal(r.ledger.overBudget,all.filter(x=>x.cost>p.budget).length);
  assert.equal(r.screen.before.failed,start.failed);
  assert.equal(r.screen.lost,0);
  assert.deepEqual(r.shortlist,passing.map(s=>s.entry).filter((s,i,l)=>i===l.findIndex(z=>z.kind===s.kind)));
  if(chosen){
    assert.equal(r.screen.gained,best.gained);
    assert.equal(r.test.after.failed,confirmation.failed);
    assert.equal(r.test.after.promise,confirmation.harmedCases);
    for(const key of ['lost','gained','harmedCases','witness'])assert.deepEqual(r.test[key],confirmation[key]);
  }else assert.equal(r.test.after,null);
  return r;
}

test('Only a reference break protects the middle pair across both clear and interrupted shifts',()=>{
  const r=exhaustive(model,policy);
  assert.equal(r.status,'passed');
  assert.equal(r.choice.gate,true);
  assert.equal(r.choice.cost,5);
  assert.equal(r.screen.control.lost,12);
  assert.equal(r.screen.control.gained,24);
  assert.equal(r.screen.control.regressions,0);
  // Net gains can hide harm on every affected run. Neither missing
  // quotes nor a locked break trigger should weaken the per-carton rule.
  for(const patch of [{referenceCost:-1},{retime:false}]){
    const q=exhaustive(model,{...policy,...patch});
    assert.equal(q.status,'no-fit');
    assert.ok(q.rejections.promise.loss);
  }
});

test('Reference quote is charged once. One dollar below the threshold withholds the recommendation',()=>{
  const exact=exhaustive(model,{...policy,referenceCost:3,budget:8});
  assert.equal(exact.choice.cost,8);
  assert.equal(exact.choice.gate,true);
  const short=exhaustive(model,{...policy,referenceCost:3,budget:7});
  assert.equal(short.status,'over-budget');
  assert.equal(short.shortlist[0].plan.cost,8);
  assert.equal(short.choice,null);
});

test('A rear carton lost only on confirmation vetoes an otherwise passing decision without reranking',()=>{
  const simple=day('T',[[0,20]]);
  const trick=day('C',[[0,20],[20,150,30],[116,129]]);
  const r=exhaustive(model,policy,simple,trick),control=exhaustive(model,policy,simple,easy);
  assert.equal(control.status,'passed');assert.equal(r.status,'rejected');
  assert.deepEqual(r.choice,control.choice);
  assert.deepEqual(r.shortlist,control.shortlist);
  assert.deepEqual(r.ledger,control.ledger);
  assert.equal(r.test.regressions,0);assert.equal(r.test.gained,24);
  assert.equal(r.test.lost,6);assert.equal(r.test.after.failed,6);
  assert.deepEqual(r.test.after.worst.issues,['promise']);
  assert.equal(r.test.witness.lost,1);
  assert.equal(r.test.witness.gained,4);
  assert.equal(r.test.witness.info.id,'C');
});

test('Zero-price ties across all five categories and a passing baseline agree with full enumeration',()=>{
  const m={...model,plan:{...model.plan,goal:40,queueLimit:6},worn:{total:2},
    receiver:{...model.receiver,expanded:3,wearAfter:1,service:6,jamAt:6,jamMs:8,restoreMs:3}};
  const p={...policy,floorPairs:1,movePairs:1,padMs:2,slotCost:0,moveCost:0,intakeCost:0,
    loaderCost:0,receiverCost:0,gripCost:0,budget:0};
  const d=day('F',[[0,22],[1,25],[11,29],[30,170],[110,172]]);
  const r=exhaustive(m,p,d);
  assert.equal(r.shortlist.length,5);assert.equal(r.ledger.plans,240);
  assert.equal(r.choice.moved,1);assert.equal(r.choice.cost,0);
  const ample=exhaustive({...m,plan:{...m.plan,queueLimit:8}},p,d);
  assert.equal(ample.status,'unchanged');
  assert.equal(ample.choice.slots,1);
  assert.equal(ample.choice.fast,false);
});

test('Pruned designs and mixed-price ties preserve the exact ranking across small grids',()=>{
  const train=day('F',[[0,22],[1,25],[11,29],[30,170],[110,172]]);
  let seed=399,pruned=0;
  function draw(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;}
  for(let i=0;i<10;i++){
    const m={...model,plan:{...model.plan,goal:40,queueLimit:4+draw(4)},worn:{total:2},
      receiver:{...model.receiver,expanded:3,wearAfter:1,service:6,jamAt:6,jamMs:8,restoreMs:3}};
    const p={...policy,floorPairs:1,movePairs:1,padMs:draw(3),budget:draw(7),retime:!!draw(4)};
    for(const k of Object.keys(p))if(k.endsWith('Cost'))p[k]=draw(5)-1;
    pruned+=exhaustive(m,p,train).ledger.pruned;
  }
  assert.ok(pruned>0);
});
