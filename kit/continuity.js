// Search only on the first batch. A second batch checks the locked layout
// at every whole minute in the declared interval, with the same demand.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./plan-search.js'),
    require('./shift.js'),require('./cart.js'),require('./shift-examples.js'),require('./outside-queue.js'));
  else root.ShiftContinuity=make(root.ShiftPlanSearch,root.ShiftCell,root.ShiftCart,root.ShiftExamples,root.ShiftOutsideQueue);
})(globalThis,function(D,S,C,X,Q){
  'use strict';
  const integer=(x,lo,hi)=>Number.isSafeInteger(x)&&x>=lo&&x<=hi;
  const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  const range=(a,b)=>Array.from({length:Math.max(0,b-a+1)},(_,i)=>i+a);
  const unique=a=>[...new Set(a)];
  const sum=a=>a.reduce((n,x)=>n+x,0);
  function example(){
    const {trial:{purchase:{plan,cart}},earliest,latest,budget,minBps}=D.example();
    return {plan,cart,routes:[{distance:5,setup:200000},{distance:12,setup:0},{distance:3,setup:300000}],
      earliest,latest,lag:2,rule:'active',stop:35,fromExceptions:12,fromStage:8,step:4,moveCost:2500,minBps,space:170,budget};
  }
  function normalize(s){
    if(!exact(s,Object.keys(example())))throw Error('Supply complete continuity settings.');
    const plan=S.normalize(s.plan),cart=C.normalize(s.cart);
    if(!exact(s.cart,Object.keys(cart)))throw Error('Supply complete cart settings.');
    const {earliest,latest,lag,rule,stop,fromExceptions,fromStage,step,moveCost,minBps,space,budget}=s;
    if(!cart.pause||!integer(earliest,0,plan.minutes-cart.pause)||!integer(latest,earliest,plan.minutes-cart.pause)||
        latest-earliest>120||cart.breakAt+cart.pause>plan.minutes)
      throw Error('Keep the full break in this shift and use a request window of up to 120 minutes.');
    if(!['active','fixed','start'].includes(rule)||!integer(lag,0,5))
      throw Error('Use an allowed break rule and 0–5 whole minutes of response time.');
    if(!integer(stop,Math.max(1,plan.outage.duration),plan.minutes-Math.max(latest,plan.outage.start)))
      throw Error('The longer stop must cover the original duration and fit even at the last request.');
    if(!integer(step,1,200)||!integer(fromExceptions,0,plan.buffers[2])||!integer(fromStage,0,cart.spaces-2)||
       plan.buffers[0]+fromExceptions+fromStage>200||Math.ceil(fromExceptions/step)>4||Math.ceil(fromStage/step)>4)
      throw Error('Keep at least two staging places, at most 200 intake places and at most four increments per source.');
    if(!integer(minBps,1,10000)||!integer(space,0,100000)||![budget,moveCost].every(n=>integer(n,0,Number.MAX_SAFE_INTEGER)))
      throw Error('Check the service minimum, outside places and whole-cent costs.');
    if(!Array.isArray(s.routes)||!integer(s.routes.length,1,3))throw Error('Use one to three approved routes.');
    const routes=Array.from(s.routes,r=>{
      if(!exact(r,['distance','setup'])||!integer(r.setup,0,Number.MAX_SAFE_INTEGER)||
          !Number.isSafeInteger(r.setup+(fromExceptions+fromStage)*moveCost))throw Error('Check the route and setup cost.');
      C.normalize({...cart,distance:r.distance});
      return {distance:r.distance,setup:r.setup};
    });
    if(unique(routes.map(r=>r.distance)).length!==routes.length)throw Error('Use distinct route lengths.');
    return {plan,cart,routes,earliest,latest,lag,rule,stop,fromExceptions,fromStage,step,moveCost,minBps,space,budget};
  }
  // At the instant of a possible request, only the observed start and
  // whether the station is still stopped matter. A restart wins a tie.
  function request(s,start,duration,lag,rule=s.rule){
    if(rule==='fixed'||!duration||start>s.latest||rule==='start'&&start<s.earliest)return s.latest;
    const observed=Math.max(s.earliest,start)+lag;
    return observed<=s.latest&&observed<start+duration?observed:s.latest;
  }
  function layouts(s){
    const levels=n=>unique([...range(0,Math.floor(n/s.step)).map(k=>k*s.step),n]);
    const list=[];
    for(const r of s.routes)for(const e of levels(s.fromExceptions))for(const b of levels(s.fromStage)){
      const setup=r.setup+(e+b)*s.moveCost;
      list.push({index:list.length,distance:r.distance,exceptions:e,staging:b,setup});
    }
    return list;
  }
  function scenario(s,d,c,rule=s.rule){
    const buffers=s.plan.buffers.slice(),spaces=s.cart.spaces-d.staging;
    buffers[0]+=d.exceptions+d.staging;
    buffers[2]-=d.exceptions;
    if(sum(buffers)+spaces!==sum(s.plan.buffers)+s.cart.spaces)throw Error('Waiting-place count changed.');
    const plan={...s.plan,buffers,outage:{station:s.plan.outage.station,start:c.start,duration:c.duration}};
    const cart={...s.cart,spaces,distance:d.distance,breakAt:request(s,c.start,c.duration,c.lag,rule)};
    return {plan,cart};
  }
  function schedule(s,full){
    const {earliest:a,latest:b,stop,plan:{minutes,outage}}=s;
    const first=Math.max(0,a-1),last=Math.min(minutes-stop,b+1),at=outage.start;
    const points=full?range(first,last):
      unique([first,a,Math.min(a+5,b),Math.round((a+b)/2),b,last,at]).filter(t=>t>=first&&t<=last);
    // Check the planned stop as well if it is outside the window.
    if(!points.includes(at))points.push(at);
    const lags=s.rule==='fixed'?[0]:full?range(0,s.lag):unique([s.lag,0]);
    const durations=full?unique([stop,outage.duration]).filter(Boolean):[stop];
    const cases=[];
    for(const start of points)for(const duration of durations)for(const lag of lags)cases.push({start,duration,lag});
    cases.push({start:at,duration:0,lag:0});
    return {first,last,points,durations,lags,cases};
  }
  function reasons(s,m){
    const out=[];
    if(m.peak>s.space)out.push('space');
    if(m.onTime*10000<m.offered*s.minBps)out.push('service');
    if(m.endMs>s.plan.minutes*60000)out.push('break');
    return out;
  }
  const lower=(x,y)=>x.onTime*y.offered<y.onTime*x.offered;
  function stats(){
    return {tested:0,low:null,high:null,latest:null,exceptionLow:null,maxOpen:0,first:null,failedShifts:[]};
  }
  function record(x,m,s){
    x.tested++;
    if(!x.low||lower(m,x.low))x.low=m;
    if(!x.high||m.peak>x.high.peak)x.high=m;
    if(!x.latest||m.actualMs>x.latest.actualMs)x.latest=m;
    if(m.exceptionCount&&(!x.exceptionLow||m.exceptionOnTime*x.exceptionLow.exceptionCount<x.exceptionLow.exceptionOnTime*m.exceptionCount))
      x.exceptionLow=m;
    x.maxOpen=Math.max(x.maxOpen,m.unfinished);
    const why=reasons(s,m);
    if(why.length){
      x.first??={...m,reasons:why};
      if(x.failedShifts.at(-1)!==m.shift)x.failedShifts.push(m.shift);
    }
  }
  function measure(s,d,c,rows,scope,observer,rule){
    const {plan,cart}=scenario(s,d,c,rule);
    let exceptionCount=0,exceptionOnTime=0;
    const result=D.checked(plan,rows,cart,scope,r=>{
      for(let i=0;i<rows.length;i++)if(r.floor.items[i].reason){
        exceptionCount++;
        if(r.items[i].end!==null&&r.items[i].end<=rows[i].due)exceptionOnTime++;
      }
      if(observer)observer(r);
    });
    return {...result,exceptionCount,exceptionOnTime};
  }
  function arrivals(s,x){
    return x.rows??X.generate(s.plan.id,{...s.plan,seed:x.seed});
  }
  function ranking(a,b){
    return a.high.peak-b.high.peak||b.low.onTime*a.low.offered-a.low.onTime*b.low.offered||
      a.setup-b.setup||a.exceptions+a.staging-b.exceptions-b.staging||a.index-b.index;
  }
  const info=b=>({offered:b.offered,shifts:b.shifts,seeds:b.seeds});
  function* screen(s,batch,scope){
    const grid=schedule(s,false),list=layouts(s).map(d=>({...d,...stats()}));
    for(const d of list)if(d.setup>s.budget)d.first={reasons:['budget']};
    let checks=0;
    for(let i=0;i<batch.shifts;i++){
      if(list.every(d=>d.first))break;
      const rows=arrivals(s,batch.input[i]);
      for(const d of list){
        if(d.first)continue;
        const cache=new Map();
        for(const c of grid.cases){
          const id=[c.start,c.duration,request(s,c.start,c.duration,c.lag)].join('/');
          if(!cache.has(id)){
            cache.set(id,measure(s,d,c,rows,scope));checks++;
            yield {phase:'screen',shift:i+1,shifts:batch.shifts,checks};
          }
          record(d,{...cache.get(id),...c,shift:i+1},s);
          if(d.first)break;
        }
      }
    }
    const ranked=list.filter(d=>!d.first).sort(ranking).map(x=>x.index);
    for(const d of list)if(d.first)for(const k of ['high','low','latest','exceptionLow','maxOpen'])delete d[k];
    return {...info(batch),checks,points:grid.points,lags:grid.lags,cases:grid.cases.length,list,ranked};
  }
  // Replay the winning layout without changing it. Identical physical
  // requests share one checked ledger per shift, never across manifests.
  function* verify(s,d,batch,scope){
    const grid=schedule(s,true),report=stats(),items=new Map();
    let checks=0;
    for(let i=0;i<batch.shifts;i++){
      const rows=arrivals(s,batch.input[i]),cache=new Map();
      for(const c of grid.cases){
        const key=c.duration?c.start:null;
        if(!items.has(key))items.set(key,stats());
        const id=[c.start,c.duration,request(s,c.start,c.duration,c.lag)].join('/');
        if(!cache.has(id)){
          cache.set(id,measure(s,d,c,rows,scope));checks++;
          yield {phase:'check',shift:i+1,shifts:batch.shifts,checks};
        }
        const m={...cache.get(id),...c,shift:i+1};
        record(items.get(key),m,s);record(report,m,s);
      }
    }
    const minutes=[...items].map(([start,x])=>({start,low:x.low.onTime,offered:x.low.offered,
      lowShift:x.low.shift,peak:x.high.peak,peakShift:x.high.shift,failed:x.failedShifts.length,maxOpen:x.maxOpen}));
    const {first,last,durations,lags}=grid;
    return {...info(batch),index:d.index,checks,cases:grid.cases.length,range:[first,last],durations,lags,minutes,...report};
  }
  // The paired diagnostic uses a prespecified stop, not a worst day picked
  // after looking at outcomes. Only counts leave the simulation.
  function* compare(s,d,batch,scope){
    const c={start:Math.max(0,s.earliest-1),duration:s.stop,lag:s.lag};
    const base=layouts(s)[0],route={...d,exceptions:0,staging:0};
    const options=[base,base,route,d];
    const rules=[s.rule==='active'?'start':s.rule,s.rule,s.rule,s.rule];
    const stages=options.map((o,k)=>({...stats(),rule:rules[k],distance:o.distance,
      exceptions:o.exceptions,staging:o.staging,onTime:0,late:0,unfinished:0,gained:0,lost:0}));
    let checks=0;
    for(let i=0;i<batch.shifts;i++){
      const rows=arrivals(s,batch.input[i]),before=new Uint8Array(rows.length);
      for(let j=0;j<stages.length;j++){
        const z=stages[j];
        const m=measure(s,options[j],c,rows,scope,r=>{
          for(let k=0;k<rows.length;k++){
            const end=r.items[k].end,ok=end!==null&&end<=rows[k].due;
            if(!j)before[k]=Number(ok);
            else if(ok&&!before[k])z.gained++;
            else if(!ok&&before[k])z.lost++;
          }
        },rules[j]);
        record(z,{...m,...c,shift:i+1},s);
        for(const key of ['onTime','late','unfinished'])z[key]+=m[key];
        if(z.onTime!==stages[0].onTime+z.gained-z.lost)throw Error('Paired deadlines do not reconcile.');
        yield {phase:'compare',shift:i+1,shifts:batch.shifts,checks:++checks};
      }
    }
    return {...c,checks,stages};
  }
  // A deliberately earlier stop probes a limit outside the dense sweep.
  // This result is never fed back into selection.
  function* probe(s,d,batch,scope){
    const start=s.earliest-10;
    if(start<0||start===s.plan.outage.start)return null;
    const c={start,duration:s.stop,lag:s.lag},x=stats();
    for(let i=0;i<batch.shifts;i++){
      const rows=arrivals(s,batch.input[i]);
      record(x,{...measure(s,d,c,rows,scope),...c,shift:i+1},s);
      yield {phase:'probe',shift:i+1,shifts:batch.shifts,checks:i+1};
    }
    return {...c,...x};
  }
  function* study(input,first,second){
    const settings=normalize(input),scope={};
    const [a,b]=D.batches(settings.plan,first,second);
    const selection=yield* screen(settings,a,scope);
    const best=selection.ranked[0]??null;
    let check=null,paired=null,earlier=null;
    if(best!==null&&b){
      const chosen=selection.list[best];
      check=yield* verify(settings,chosen,b,scope);
      paired=yield* compare(settings,chosen,b,scope);
      earlier=yield* probe(settings,chosen,b,scope);
    }
    const status=best===null?'no-fit':!check?'unchecked':check.first?'failed':earlier?.first?'sensitive':'passed';
    const checks=selection.checks+(check?.checks||0)+(paired?.checks||0)+(earlier?.tested||0);
    return {version:1,source:a.seeds?'synthetic':'manifest',settings,selection,best,check,paired,earlier,status,checks};
  }
  function run(...args){
    const g=study(...args);
    for(;;){const x=g.next();if(x.done)return x.value;}
  }
  // Recompute a checked ledger, then reconstruct exact outdoor inventory
  // from arrival and admission events around its first maximum.
  function trace(report,point,day){
    const s=normalize(report.settings),d=layouts(s)[report.best];
    if(!d)throw Error('Select a layout before tracing its queue.');
    const rows=arrivals(s,day),{plan,cart}=scenario(s,d,point);
    let result;
    const m=D.checked(plan,rows,cart,undefined,r=>{
      const {peak,peakAt,overMs,firstOver,lastOver}=Q.measure(r,s.space);
      const lo=Math.max(0,peakAt-60000),hi=Math.min(plan.minutes*60000,peakAt+60000);
      const events=new Map([[lo,[0,0]],[hi,[0,0]]]);
      function mark(t,i){
        if(t===undefined||t>hi)return;
        const stamp=Math.max(lo,t);
        if(!events.has(stamp))events.set(stamp,[0,0]);
        events.get(stamp)[i]++;
      }
      for(let j=0;j<rows.length;j++){
        mark(rows[j].at,0);mark(r.floor.items[j].visits[0]?.entered,1);
      }
      let arrived=0,admitted=0;
      const timeline=[...events].sort((a,b)=>a[0]-b[0]).map(([at,[a,b]])=>{
        arrived+=a;admitted+=b;
        return {at,arrived,admitted,waiting:arrived-admitted};
      });
      if(timeline.find(x=>x.waiting===peak)?.at!==peakAt)throw Error('Peak timing mismatch.');
      result={peak,peakAt,overMs,firstOver,lastOver,timeline};
    });
    if(point.peak!==m.peak||point.onTime!==m.onTime)throw Error('The replay does not match the original observation.');
    return {...result,onTime:m.onTime,offered:m.offered};
  }
  const samples=()=>[range(790001,790008).concat(999123),range(810022001,810022024)].map(group=>group.map(seed=>({seed})));
  const demo=()=>run(example(),...samples());
  return Object.freeze({example,normalize,request,scenario,schedule,layouts,study,run,samples,demo,trace});
});
