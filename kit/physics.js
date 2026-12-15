// Search bounded, explicit mixed-carton cases. No distribution, no probability
// of failure, and no conversion of an isolated stop into hourly throughput.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./machine.js'),require('./physics-check.js'));
  else root.ShiftPhysics=make(root.ShiftMachine,root.ShiftPhysicsCheck);
})(globalThis,function(M,V){
  'use strict';
  const unique=xs=>[...new Set(xs)];
  const example=()=>({
    line:M.pairSetup({speed:.78,gear:18,delay:120,accel:1.2,
      lead:{mass:45,length:.68,width:.46,height:.42,mu:.35,resistance:.06},
      follow:{mass:5,length:.60,width:.32,height:.27,mu:.07,resistance:.025}}),
    reserve:40,delayMax:160,gripPct:80,torquePct:80
  });
  const int=(n,a,b)=>Number.isSafeInteger(n)&&n>=a&&n<=b;
  function normalize(s){
    if(!s||typeof s!=='object'||Array.isArray(s)||Object.keys(s).length!==5||!Object.keys(example()).every(k=>Object.hasOwn(s,k))||
        !s.line?.lead||!s.line?.follow)throw Error('Supply both loads, controller settings and screening limits.');
    const {reserve,delayMax,gripPct,torquePct}=s,line=M.pairSetup(s.line);
    if(!int(reserve,0,400)||!int(delayMax,line.delay,500))throw Error('Use 0–400 mm reserve and an upper delay from the requested delay to 500 ms.');
    if(!int(gripPct,10,100)||!int(torquePct,50,100)||line.torqueFactor!==1||
       Math.min(line.lead.mu,line.follow.mu)*gripPct/100<.01)
      throw Error('Use 50–100% rated torque and 10–100% grip. Reduced grip must stay at or above 0.01. Start at rated torque.');
    return {line,reserve,delayMax,gripPct,torquePct};
  }
  // Vary each position independently, even for two of the same kind.
  function cases(s){
    const values=unique([100,s.gripPct]),list=[];
    for(const order of ['AB','BA','AA','BB'])for(const delay of unique([s.delayMax,s.line.delay]))
      for(const torque of unique([s.torquePct,100]))for(const front of values)for(const rear of values)
        list.push({order,delay,torque,front,rear});
    return list;
  }
  const nominal=(s,order='AB')=>({order,delay:s.line.delay,torque:100,front:100,rear:100});
  function settings(s,c,speed){
    if(!['AA','AB','BA','BB'].includes(c.order)||![c.front,c.rear,c.torque].every(v=>int(v,1,100)))
      throw Error('Invalid load combination.');
    function material(id,pct){
      const x=id==='A'?s.line.lead:s.line.follow;
      return {...x,mu:pct===100?x.mu:x.mu*pct/100};
    }
    return M.pairSetup({...s.line,speed,delay:c.delay,torqueFactor:c.torque/100,
      lead:material(c.order[0],c.front),follow:material(c.order[1],c.rear)});
  }
  function inspect(s,c,speed,step){
    const r=M.simulatePair(settings(s,c,speed),step),x=r.summary;
    const {input,residual,contactGain}=x.energy;
    const margin=x.followMargin===null?null:Math.min(x.margin,x.followMargin);
    const reasons=[];
    if(x.end!=='complete')reasons.push(x.end);
    else if(margin*1000+1e-7<s.reserve)reasons.push('reserve');
    if(x.solverLimitSteps)reasons.push('convergence');
    if(![input,residual,contactGain,x.duration,x.margin].every(Number.isFinite)||
      Math.max(Math.abs(residual),contactGain)>1e-6*Math.max(1,input))reasons.push('energy');
    const f=r.frames.at(-1);
    return {conditions:c,speed,step,end:x.end,duration:x.duration,lead:x.followMargin===null?null:x.margin,follow:x.followMargin,
      margin,peakNormal:x.peakNormal,minSupport:x.minSupport,residual,contactGain,solverLimitSteps:x.solverLimitSteps,
      finalSpeeds:f.boxes.map(o=>o.v),parked:x.end==='complete'?f.boxes.map(o=>o.x):null,reasons};
  }
  // Always test the exact setting, followed by lower 0.05 m/s increments.
  // A rejected speed needs one counterexample. A selection must pass the
  // whole grid at three integration steps, including the coarsest one.
  // Additional fixed combinations across the interior of the range. They
  // never influence the search and may reject its provisional result.
  function interior(s){
    const list=[];
    function fraction(i,base){
      let f=1,x=0;
      while(i){f/=base;x+=f*(i%base);i=Math.floor(i/base);}
      return x;
    }
    const mix=(a,b,f)=>Math.round(a+(b-a)*f);
    const known=new Set(cases(s).map(x=>JSON.stringify(x)));
    for(let i=1;i<=24;i++)for(const order of ['AA','AB','BA','BB']){
      const c={order,delay:mix(s.line.delay,s.delayMax,fraction(i,2)),torque:mix(s.torquePct,100,fraction(i,3)),
        front:mix(s.gripPct,100,fraction(i,5)),rear:mix(s.gripPct,100,fraction(i,7))};
      const key=JSON.stringify(c);
      if(!known.has(key)){known.add(key);list.push(c);}
    }
    return list;
  }
  function* study(input){
    const s=normalize(input),grid=cases(s),checks=[2,1,4].map(step=>({step,...V.reference(step)}));
    const speeds=[s.line.speed];
    for(let k=19;k>=2;k--)if(k/20<s.line.speed)speeds.push(k/20);
    const results=[],chosen=[],steps=[2,1,4];
    const original=inspect(s,nominal(s),s.line.speed,2);
    const control=inspect(s,nominal(s,'AA'),s.line.speed,2);
    const out={version:1,settings:s,checks,original,control,steps,conditions:grid.length,results,chosen,
      tested:0,selected:null,status:'no-fit'};
    if(!checks.every(x=>x.ok))return {...out,status:'check-failed'};
    for(const speed of speeds){
      let first=null,worst=null,tested=0,longest=0,maxSpread=0,maxTimeSpread=0,maxResidual=0;
      for(const c of grid){
        const samples=[];
        for(const step of steps){
          const m=inspect(s,c,speed,step);
          tested++;out.tested++;
          yield {speed,tested,total:grid.length*steps.length,count:out.tested};
          if(m.reasons.length){first=m;break;}
          if(!worst||m.margin<worst.margin)worst=m;
          longest=Math.max(longest,m.duration);
          maxResidual=Math.max(maxResidual,Math.abs(m.residual));
          samples.push(m);
        }
        if(first)break;
        const spread=k=>Math.max(...samples.map(m=>m[k]))-Math.min(...samples.map(m=>m[k]));
        const distance=Math.max(spread('lead'),spread('follow')),time=spread('duration');
        maxSpread=Math.max(maxSpread,distance);maxTimeSpread=Math.max(maxTimeSpread,time);
        // Numerical consistency gates, not physical measurement tolerances.
        if(distance>.010||time>60){first={...samples[0],reasons:['sensitivity'],distance,time};break;}
        chosen.push({conditions:c,steps:samples.map(({conditions,...m})=>m)});
      }
      results.push({speed,tested,first,...(!first?{worst,longest,maxSpread,maxTimeSpread,maxResidual}:{})});
      if(!first){out.selected=speed;out.status='passed';break;}
      chosen.length=0;
      if(s.line.jam||['overload','support','width','stall'].includes(first.end))break;
    }
    if(out.selected!==null){
      const cases=interior(s),challenge={settingsKey:JSON.stringify(s),timings:[],parked:[],tested:0,originalMisses:0,misses:0,recovered:0,regressed:0,first:null,worst:null};
      for(const conditions of cases){
        const before=inspect(s,conditions,s.line.speed,2),after=inspect(s,conditions,out.selected,2);
        const failed=!!before.reasons.length,miss=!!after.reasons.length;
        // Keep successful timing witnesses for the two-carton shift model.
        // Minimum clearance may occur at the waiting boundary. Transfer
        // geometry needs actual final centers, not that earlier minimum.
        if(!miss)challenge.parked.push(after.parked);
        if(!miss)challenge.timings.push({conditions,speed:after.speed,step:after.step,duration:after.duration,margin:after.margin});
        challenge.tested++;
        if(failed)challenge.originalMisses++;
        if(miss){challenge.first??={before,after};challenge.misses++;}
        if(failed&&!miss)challenge.recovered++;
        if(!failed&&miss)challenge.regressed++;
        if(!challenge.worst||after.margin<challenge.worst.margin)challenge.worst=after;
        yield {speed:out.selected,challenge:true,tested:challenge.tested,total:cases.length,count:out.tested+2*challenge.tested};
      }
      out.challenge=challenge;
      if(challenge.misses)out.status='sensitive';
    }
    return out;
  }
  function run(s=example()){
    const g=study(s);
    for(;;){const x=g.next();if(x.done)return x.value;}
  }
  return Object.freeze({example,normalize,cases,interior,settings,nominal,inspect,study,run});
});
