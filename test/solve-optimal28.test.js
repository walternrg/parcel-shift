'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const Z=require('../kit/solve.js'),S=require('../kit/spill.js');
const template=require('../examples/receiver.json').model;
const model={
  ...template,trigger:290000,
  plan:{...template.plan,cutoff:600000,queueLimit:4,load:5000,reset:1000,goal:90,earliest:240000,
    latest:360000,step:20000,baseline:260000,breakMs:40000,drift:5000},
  receiver:{...template.receiver,slots:1,expanded:4,service:14000,jamAt:60000,jamMs:45000,restoreMs:5000,wearAfter:3},
  fresh:{total:3000},worn:{total:5000},
  times:{slow:{AA:10000,AB:9000,BA:8000,BB:7000},nominal:{AA:8000,AB:7000,BA:6000,BB:5000}}
};
const policy={padMs:0,budget:100,reserve:0,floorPairs:2,movePairs:1,slotCost:8,moveCost:4,intakeCost:5,
  receiverCost:11,loaderCost:6,gripCost:3,loaderMs:25000,loaderTarget:5000,retime:true};
function day(id,gap=24000,n=10,due=180000,base=13000){
  return {id,pairs:Array.from({length:n},(_,i)=>{
    const at=base+gap*i;
    return {id:'P'+i,at,order:['AA','AB','BA','BB'][i%4],front:at+due,rear:at+due+5000};
  })};
}

// Use the solver's stress calendar and the independently audited event
// engine. Everything in between is rebuilt from the individual quotes.
// No design grouping, pruning, early exits or reused simulation results.
function plans(m,p){
  const a=m.plan,b=m.receiver;
  const times=[m.trigger];
  if(p.retime)times.push(a.earliest,a.latest,m.trigger-a.step,m.trigger+a.step);
  const designs=[];
  for(let intake=0;intake<=p.floorPairs;intake++)
    for(let bought=0;bought<=p.floorPairs-intake;bought++)
      for(let moved=0;moved<=p.movePairs;moved++){
        const slots=b.slots+bought+moved,limit=a.queueLimit+2*intake-2*moved;
        if(slots>b.expanded||moved*2>a.queueLimit||limit>10000)continue;
        for(let bits=0;bits<8;bits++){
          const fast=!!(bits&1),protect=!!(bits&2),maintain=!!(bits&4);
          if(fast&&b.restoreMs>=b.jamMs||protect&&p.loaderTarget>=p.loaderMs||
             maintain&&(m.fresh.total>=m.worn.total||b.wearAfter>=5000))continue;
          const lines=[[intake,p.intakeCost],[bought,p.slotCost],[moved,p.moveCost],
            [+fast,p.receiverCost],[+protect,p.loaderCost],[+maintain,p.gripCost]];
          if(lines.some(([qty,price])=>qty>0&&price<0))continue;
          const cost=lines.reduce((total,[qty,price])=>total+qty*price,0);
          for(const trigger of new Set(times))if(trigger>=a.earliest&&trigger<=a.latest)
            designs.push({trigger,fast,protect,maintain,intake,bought,moved,slots,limit,cost,space:intake+bought});
        }
      }
  return designs;
}

function score(m,p,plan,cases){
  const a=m.plan,b=m.receiver;
  const stops=(at,ms)=>ms?at.map(t=>({at:t,ms})):[];
  let failures=0,late=0,peak=0,blockedMs=0;
  for(const {day,info} of cases){
    const cfg={...a,trigger:plan.trigger,slots:plan.slots,queueLimit:plan.limit,
      fresh:m.fresh.total,worn:m.worn.total,wearAfter:plan.maintain?5000:b.wearAfter,
      times:m.times[info.key],service:b.service,
      stops:stops(info.recv,plan.fast?b.restoreMs+info.receiverPad:b.jamMs),
      stationStops:stops(info.feed,plan.protect?p.loaderTarget+info.loaderPad:p.loaderMs)};
    const x=S.simulate(day,cfg).summary;
    // Veto individual violations even if an average would be acceptable.
    if(x.peak+p.reserve>plan.limit||x.stop>cfg.latest||x.stop<plan.trigger||x.unfinished||
       x.onTime<Math.ceil(2*day.pairs.length*cfg.goal/100))failures++;
    late+=x.late;peak=Math.max(peak,x.peak);blockedMs+=x.blockedMs;
  }
  const fixes=plan.fast||plan.protect;
  const kind=plan.slots>b.slots?(fixes?'combined':'buffer'):fixes?'recovery':plan.maintain?'grip':'operations';
  return {plan,late,peak,blockedMs,failures,kind};
}
function objective({plan:d,late,peak,blockedMs}){
  return [d.cost,late,peak,blockedMs,d.space,d.moved,d.slots,d.trigger,+d.fast,+d.protect,+d.maintain];
}
function exhaustive(m,p,train,hold){
  const cases=Z.scenarios(m,p,train),all=plans(m,p).map(d=>score(m,p,d,cases));
  const start=all.find(({plan:d})=>d.trigger===m.trigger&&!d.space&&!d.moved&&!d.fast&&!d.protect&&!d.maintain);
  const feasible=all.filter(x=>!x.failures).sort((x,y)=>{
    const a=objective(x),b=objective(y),k=a.findIndex((n,i)=>n!==b[i]);
    return k<0?0:a[k]-b[k];
  });
  const best=start.failures?feasible.find(x=>x.plan.cost<=p.budget):start;
  const candidate=best?.plan??null;
  const validation=best?score(m,p,candidate,Z.scenarios(m,p,hold,true)):null;
  const expected=!candidate?(feasible.length?'over-budget':'no-fit'):
    validation.failures?'rejected':best===start?'unchanged':'passed';
  const result=Z.run(m,p,train,hold);
  assert.equal(result.ledger.plans,all.length);
  assert.equal(result.ledger.overBudget,all.filter(x=>x.plan.cost>p.budget).length);
  assert.deepEqual(result.choice,candidate);
  assert.equal(result.status,expected);
  assert.equal(result.screen.before.failed,start.failures);
  if(candidate)assert.equal(result.test.after.failed,validation.failures);
  const winners=feasible.filter((x,i)=>feasible.findIndex(y=>y.kind===x.kind)===i);
  assert.deepEqual(result.shortlist.map(x=>[x.kind,x.plan,...objective(x)]),
    winners.map(x=>[x.kind,x.plan,...objective(x)]));
  return result;
}
const hold=[day('H',28000,9)];
const fixed={...policy,retime:false};

test('Exhaustive search matches all five category winners when one more intake pair unlocks a cheaper fix',()=>{
  const train=[day('D',23000)];
  const run=exhaustive(model,policy,train,hold);
  assert.equal(run.shortlist.length,5);
  assert.equal(run.choice.cost,5);assert.equal(run.choice.intake,1);
  assert.equal(run.choice.maintain,false);assert.ok(run.ledger.pruned>0);
  const reserve=exhaustive(model,{...policy,reserve:1},train,hold);
  assert.equal(reserve.choice.cost,10);assert.equal(reserve.choice.intake,2);
  assert.ok(reserve.screen.before.reserve>0);
});

test('Budget boundary and missing quotes change eligibility without hiding the least-cost feasible alternative',()=>{
  const train=[day('D',21000)];
  const intakeOnly={...fixed,slotCost:-1,moveCost:-1,gripCost:-1,receiverCost:-1,loaderCost:-1};
  const marginal=exhaustive(model,{...intakeOnly,budget:9},train,hold);
  assert.equal(marginal.status,'over-budget');assert.equal(marginal.shortlist[0].plan.cost,10);
  assert.equal(exhaustive(model,{...intakeOnly,budget:10},train,hold).choice.intake,2);
  assert.equal(exhaustive(model,{...intakeOnly,intakeCost:-1},train,hold).status,'no-fit');
  const transfer=exhaustive(model,{...fixed,slotCost:-1,gripCost:-1},[day('D',25000)],hold);
  assert.equal(transfer.choice.moved,1);assert.equal(transfer.choice.limit,2);
  assert.equal(transfer.choice.bought,0);assert.equal(transfer.choice.trigger,model.trigger);
});

test('Free interventions obey the secondary objectives and cannot replace a passing baseline',()=>{
  const free={...fixed,budget:0,slotCost:0,moveCost:0,intakeCost:0,gripCost:0,receiverCost:0,loaderCost:0};
  const a=exhaustive(model,free,[day('D',20000,10,100000)],hold);
  assert.equal(a.choice.cost,0);assert.equal(a.choice.moved,1);
  assert.equal(a.choice.fast,true);assert.equal(a.choice.protect,true);
  const b=exhaustive(model,free,[day('D',27000)],hold);
  assert.equal(b.status,'unchanged');assert.equal(b.choice.slots,1);
  assert.equal(b.choice.protect,false);assert.equal(b.choice.fast,false);
});

test('A late break vetoes a layout without space or deadline failures, and a late wave can be unfixable',()=>{
  const ample={...model,plan:{...model.plan,queueLimit:16}};
  const x=exhaustive(ample,fixed,[day('D',12000,10,260000,175000)],hold);
  assert.equal(x.screen.before.failed,56);assert.equal(x.screen.before.break,56);
  assert.equal(x.screen.before.late,0);assert.equal(x.screen.before.space,0);
  assert.equal(x.choice.moved,1);
  const y=exhaustive(model,fixed,[day('D',21000,10,180000,399000)],hold);
  assert.equal(y.status,'no-fit');assert.ok(y.screen.before.cutoff>0);
});

test('A new failure rejects the frozen winner without changing candidate rank or the chosen settings',()=>{
  const train=[day('D',20000),day('E',25000,7)];
  const a=exhaustive(model,fixed,train,hold);
  const b=exhaustive(model,fixed,train,[day('Hard',15000,10,70000)]);
  assert.equal(a.status,'passed');assert.equal(b.status,'rejected');
  assert.deepEqual(a.choice,b.choice);assert.deepEqual(a.shortlist,b.shortlist);
  assert.deepEqual(a.ledger,b.ledger);
});

test('Distinct small search grids match exhaustive rankings under random price ties and disabled interventions',()=>{
  let seed=271828;
  function draw(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;}
  for(let i=0;i<20;i++){
    const m={...model,plan:{...model.plan,queueLimit:draw(9),goal:80+draw(21)},
      receiver:{...model.receiver,expanded:1+draw(4),wearAfter:draw(10)}};
    const p={...policy,retime:draw(3)===0,reserve:draw(3),floorPairs:draw(3),movePairs:draw(3),budget:draw(12)};
    for(const key in p)if(key.endsWith('Cost'))p[key]=draw(7)-1;
    exhaustive(m,p,[day('D',13000+draw(18000),8,60000+draw(120000),draw(280000))],hold);
  }
});
test('Recovery slippage rejects a quote-only winner even when a different fix costs exactly the same',()=>{
  const train=[day('D',20000,10,100000)];
  const quoted=exhaustive(model,{...fixed,receiverCost:16},train,hold);
  const robust=exhaustive(model,{...fixed,receiverCost:16,padMs:20000},train,hold);
  assert.deepEqual(robust.quoteOnly.plan,quoted.choice);
  assert.equal(robust.quoteOnly.exposed.failed,57);
  assert.equal(quoted.choice.fast,true);
  assert.equal(robust.choice.fast,false);
  assert.equal(robust.choice.cost,quoted.choice.cost);
  assert.equal(robust.choice.bought,1);assert.equal(robust.choice.maintain,true);
  assert.equal(robust.test.after.failed,0);
});

test('Nearby stops overturn the original coarse-grid fixtures and exhaustive rankings agree',()=>{
  const train=[day('D',20000)];
  const x=exhaustive(model,policy,train,hold);
  assert.equal(x.shortlist.length,4);assert.equal(x.choice.cost,11);
  assert.equal(x.choice.fast,true);
  const buffer=exhaustive(model,{...fixed,slotCost:-1,moveCost:-1,gripCost:-1,receiverCost:-1,loaderCost:-1},train,hold);
  assert.equal(buffer.status,'no-fit');
  const ample={...model,plan:{...model.plan,queueLimit:16}};
  const breaks=exhaustive(ample,fixed,[day('D',12000,10,260000,185000)],hold);
  assert.equal(breaks.status,'no-fit');assert.equal(breaks.screen.before.break,57);
});
