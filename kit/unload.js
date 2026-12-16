// Two simultaneous, independently powered cross transfers. One common
// motion must work for every parked pair. Times in ms, lengths in SI
// except millimetre input fields. No transfer during roller braking.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cell.js'),require('./cell-input.js'),require('./unload-check.js'));
  else root.ShiftUnload=make(root.ShiftTransfer,root.ShiftCellInput,root.ShiftUnloadCheck);
})(globalThis,function(C,I,V){
  'use strict';
  const g=9.80665,K=10*Math.sqrt(3)/3,blades=[.48,.60,.72,.84,.96];
  const example=()=>({target:4250,distance:1050,compact:680,gap:20,offset:20,
    lift:300,lower:300,confirm:200,response:160,wait:250,stroke:12,liftKg:15,liftN:800,
    speed:.8,accel:1.2,jerk:5,muA:.30,muB:.07,gripPct:80,usePct:85,
    tare:10,drag:10,force:65,watts:40});
  const ranges={
    target:[500,60000],distance:[625,1500],compact:[625,1500],gap:[5,80],offset:[0,150],
    lift:[50,5000],lower:[50,5000],confirm:[0,5000],response:[0,5000],wait:[0,60000],
    stroke:[2,50],liftKg:[1,100,.1],liftN:[10,5000],speed:[.1,1,.01],accel:[.05,5,.01],
    jerk:[.1,50,.1],muA:[.01,1,.001],muB:[.01,1,.001],gripPct:[10,100],usePct:[10,100],
    tare:[0,100,.1],drag:[0,250,.1],force:[1,1000,.1],watts:[1,2000,.1]};
  function normalize(input){
    const keys=Object.keys(ranges),out={};
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||
       !keys.every(k=>Object.hasOwn(input,k)))throw Error('Supply the complete unloader settings.');
    for(const k of keys){
      const v=input[k],[min,max,step=1]=ranges[k];
      if(!Number.isFinite(v)||v<min||v>max||Math.abs(v/step-Math.round(v/step))>1e-7)
        throw Error('Check '+k+' in the unloader. Use '+min+' to '+max+' in steps of '+step+'.');
      out[k]=v;
    }
    if(out.compact>out.distance||out.compact<620+out.gap)
      throw Error('Keep the shorter route between 620 mm plus the seam and the proposed travel.');
    return out;
  }

  // Positions come from the actual end of each roller trajectory.
  function support(physics,s){
    const {line}=physics.settings,loads={A:line.lead,B:line.follow},issues=new Set();
    const poses=physics.chosen.flatMap(row=>row.steps.map(m=>({c:row.conditions,step:m.step,x:m.parked})));
    const q=physics.challenge;
    if(q.parked?.length!==q.timings.length)throw Error('Recompute the end positions of the roller study.');
    q.timings.forEach((m,i)=>poses.push({c:m.conditions,step:m.step,x:q.parked[i]}));
    let least=null,example=null;
    const minMargin=.010;
    for(const {c,step,x} of poses){
      if(!Array.isArray(x)||x.length!==2||!Number.isFinite(x[0])||!Number.isFinite(x[1]))throw Error('Missing final carton position.');
      const boxes=x.map((center,i)=>{
        const key=c.order[i],{length,width,mass,offset}=loads[key],u=center-(1-i)*1.2;
        if(u-length/2<0||u+length/2>1.2+1e-9)issues.add('Carton extends outside its transfer zone.');
        const rails=blades.filter(v=>Math.abs(u-v)<=length/2-.005);
        const margin=rails.length<2?null:Math.min(u+offset-rails[0],rails.at(-1)-u-offset);
        if(margin===null||margin<minMargin-1e-9)issues.add('Longitudinal mass center lacks 10 mm of belt support.');
        return {key,x:center,length,width,mass,offset,margin,belts:rails.length};
      });
      const pose={conditions:c,step,boxes};
      if(!least||Math.min(...boxes.map(b=>b.margin??-1))<least.margin)
        least={...pose,margin:Math.min(...boxes.map(b=>b.margin??-1))};
      if(c.order==='AB'&&step===2&&c.front===100&&c.rear===100&&c.torque===100&&c.delay===line.delay)example=pose;
    }
    if(!example)throw Error('Missing nominal A + B end positions.');
    const moveMass=Math.max(loads.A.mass,loads.B.mass);
    const up=K*(s.stroke/1000)/(s.lift/1000)**2,down=K*(s.stroke/1000)/(s.lower/1000)**2;
    const need=Math.max((s.liftKg+moveMass)*(g+up),s.liftKg*(g+down));
    if(need>s.liftN)issues.add('Required vertical force exceeds the lift rating.');
    if(up>=g)issues.add('Lift deceleration would unload the carton support.');
    if(s.drag>=s.force)issues.add('Belt drag consumes all available force.');
    const limits={};
    for(const [key,b] of Object.entries(loads)){
      // Shrink the lateral support interval by the entire seam on either
      // side. This conservative inner interval holds through the handoff.
      const side=b.width/2-(s.offset+s.gap)/1000-minMargin;
      if(side<=1e-9)issues.add('Insufficient lateral support across the seam for '+key+'.');
      limits[key]={side,tip:g*side/b.cg,grip:s['mu'+key]*g*s.gripPct*s.usePct/10000,
        mass:b.mass,drive:(s.force-s.drag)/(b.mass+s.tare)};
    }
    return {tests:poses.length,example,least,up,down,need,limits,issues:[...issues],moveMass};
  }
  // A fifth-order position law. One-sided jerk is finite during travel.
  function move(distance,seconds,u){
    if(!(u>=0&&u<=1&&Number.isFinite(u)&&Number.isFinite(distance)&&distance>0&&Number.isFinite(seconds)&&seconds>0))
      throw Error('Invalid motion sample.');
    const w=1-u;
    return {x:distance*u**3*(10+u*(6*u-15)),v:30*distance*u*u*w*w/seconds,
      a:60*distance*u*w*(1-2*u)/seconds**2,j:60*distance*(1-6*u*w)/seconds**3};
  }
  function peaks(d,t,mass,s){
    const speed=1.875*d/t,accel=K*d/t**2,jerk=60*d/t**3;
    // Conservative per-lane cap, also covering an equal braking rating.
    // Maximum speed and maximum acceleration need not coincide.
    const force=(mass+s.tare)*accel+s.drag;
    return {speed,accel,jerk,force,powerBound:force*speed};
  }
  const fixed=s=>s.response+s.lift+s.confirm+s.lower;
  function requirements(mm,s,gx){
    const d=mm/1000,{limits,moveMass}=gx;
    const req={speed:1.875*d/s.speed,acceleration:Math.sqrt(K*d/s.accel),jerk:Math.cbrt(60*d/s.jerk)};
    for(const [k,load] of Object.entries(limits)){
      req[k+' grip']=Math.sqrt(K*d/load.grip);
      req[k+' stability']=Math.sqrt(K*d/load.tip);
      req[k+' force']=Math.sqrt(K*d/load.drive);
    }
    // The bound falls monotonically with travel time.
    let lo=0,hi=1;
    while(peaks(d,hi,moveMass,s).powerBound>s.watts)hi*=2;
    for(let i=0;i<56;i++){
      const mid=(lo+hi)/2;
      if(peaks(d,mid,moveMass,s).powerBound>s.watts)lo=mid;else hi=mid;
    }
    req.power=hi;
    const [limit,seconds]=Object.entries(req).sort((a,b)=>b[1]-a[1])[0];
    const travel=Math.ceil(seconds*1000),duration=travel+fixed(s);
    return {mm,limit,travel,duration,slack:s.target-duration};
  }
  // Counterfactual only. Follow the requested belt where static traction
  // permits. Otherwise integrate sliding toward belt velocity with capped
  // friction impulse, including the residual coast on a stopped receiver.
  function contact(distance,ms,step,mu){
    const stat=mu*g,kin=.8*stat;
    let v=0,y=0,worst=0,slip=0,sliding=false,prev=0;
    for(let t=0;t<ms;t+=step){
      const next=Math.min(ms,t+step),dt=(next-t)/1000,belt=move(distance,ms/1000,next/ms);
      const dv=belt.v-v,cap=(sliding?kin:stat)*dt;
      const speed=Math.abs(dv)<=cap?belt.v:v+Math.sign(dv)*kin*dt;
      y+=(speed+v)*dt/2;
      slip+=(Math.abs(v-prev)+Math.abs(speed-belt.v))*dt/2;
      worst=Math.max(worst,Math.abs(y-belt.x));
      sliding=speed!==belt.v;v=speed;prev=belt.v;
    }
    const coast=v*Math.abs(v)/(2*kin);
    return {step,slip:slip+Math.abs(coast),error:y+coast-distance,
      maxError:Math.max(worst,Math.abs(y+coast-distance)),residual:v,settleMs:1000*Math.abs(v)/kin};
  }
  function forced(distance,budget,x,s,gx){
    if(!x)return {status:'no-time'};
    if(x.speed>s.speed||x.accel>s.accel||x.jerk>s.jerk||x.force>s.force||x.powerBound>s.watts)
      return {status:'drive'};
    if(Object.values(gx.limits).some(z=>x.accel>z.tip))return {status:'support'};
    const rows=[];
    for(const key of ['A','B']){
      const mu=s['mu'+key]*s.gripPct/100;
      if(x.accel<=mu*g)continue;
      const runs=[2,1,.5].map(step=>contact(distance,budget,step,mu));
      const spread=k=>Math.max(...runs.map(y=>y[k]))-Math.min(...runs.map(y=>y[k]));
      const stable=spread('slip')<=.001&&spread('maxError')<=.001&&spread('residual')<=.001&&runs.every(z=>z.slip>0);
      rows.push({key,mu,runs,stable});
    }
    return {status:rows.length?'slip':Object.values(gx.limits).some(z=>x.accel>z.grip)?'reserve':'tracks',rows};
  }
  function model(mm,s,gx){
    const m=requirements(mm,s,gx),distance=mm/1000,seconds=m.travel/1000;
    const peak=peaks(distance,seconds,gx.moveMass,s);
    const audit=V.check({distance,seconds,...peak,move:u=>move(distance,seconds,u)});
    if(!audit.ok)throw Error('Independent motion checks failed. Schedule withheld.');
    const budget=s.target-fixed(s),requested=budget>0?peaks(distance,budget/1000,gx.moveMass,s):null;
    // Invert the acceleration limit with the extra wait charged. This is
    // a necessary grip on each surface. Independent caps still apply.
    const allowed=(budget-s.wait)/1000;
    const minGrip=allowed>0?K*distance/allowed**2/(g*s.gripPct*s.usePct/10000):null;
    return {...m,peak,requested,audit,minGrip,forced:forced(distance,budget,requested,s,gx)};
  }
  function frame(r,name,ms){
    const s=r.unloader,m=r[name];
    if(!['proposed','compact'].includes(name)||!m||!Number.isFinite(ms)||ms<0||ms>m.duration)
      throw Error('Outside the modeled transfer.');
    const begin=s.response+s.lift,end=begin+m.travel;
    const u=Math.max(0,Math.min(1,(ms-begin)/m.travel));
    const {x:y,v,a}=move(m.mm/1000,m.travel/1000,u);
    const phase=ms<s.response?'Response':ms<begin?'Raise belts':ms<end?'Move across':
      ms<end+s.confirm?'Confirm clear':ms<m.duration?'Lower belts':'Ready';
    const lift=ms<s.response?0:ms<begin?move(1,1,(ms-s.response)/s.lift).x:
      ms<=end+s.confirm?1:1-move(1,1,(ms-end-s.confirm)/s.lower).x;
    return {phase,y,v,a,lift:Math.max(0,Math.min(1,lift))};
  }
  function scene(r,name,least=false){
    const pose=least?r.support.least:r.support.example;
    return {distance:r[name].mm/1000,gap:r.unloader.gap/1000,blades:blades.slice(),boxes:pose.boxes};
  }
  // Keep the original stop rule. Re-solve its start from the queue every
  // day. A later arrival keeps its original front and rear due times.
  function batch(cell,days,unload){
    const p={...cell.plan,unload},trigger=cell.stress.trigger;
    let runs=0,passed=0,peak=0,late=0,unfinished=0,overMs=0,parcels=0,worst=null,failedDays=0;
    for(const raw of days){
      let failed=false;
      for(const offset of [-p.drift,0,p.drift]){
        const d=C.shift(raw,offset);
        for(const key of ['slow','nominal']){
          const times=cell.timing[key],stop=C.idleStop(d,p,times,trigger);
          const x=C.trace(d,p,times,stop).summary;
          if(!worst||x.peak>peak||x.peak===peak&&x.late>worst.late)
            worst={id:d.id,offset,key,stop,...x};
          runs++;late+=x.late;unfinished+=x.unfinished;overMs+=x.overMs;parcels+=2*x.pairs;
          peak=Math.max(peak,x.peak);
          if(x.pass)passed++;else failed=true;
        }
      }
      if(failed)failedDays++;
    }
    return {unload,days:days.length,failedDays,runs,passed,parcels,late,unfinished,peak,overMs,spare:p.queueLimit-peak,worst};
  }
  function build(report,cell,fixture,screen,holdout){
    const unloader=normalize(fixture),s=unloader;
    const input={version:1,physics:report.settings,physicsStatus:report.status,plan:cell.plan,unloader};
    if(report.status!=='passed')return {...input,status:'physics-blocked'};
    const gx=support(report,s);
    if(gx.issues.length)return {...input,status:'geometry-blocked',support:gx};
    const proposed=model(s.distance,s,gx),compact=model(s.compact,s,gx);
    // Find the longest admissible layout in millimetres, including a
    // downstream hold after every pair, if the input window permits one.
    let maxDistance=null;
    for(let a=s.compact,b=s.distance;a<=b;){
      const mm=Math.floor((a+b)/2);
      if(requirements(mm,s,gx).slack>=s.wait){maxDistance=mm;a=mm+1;}else b=mm-1;
    }
    const layouts={proposed,compact};
    for(const m of Object.values(layouts)){
      const outcomes=unload=>({screen:batch(cell,screen,unload),test:batch(cell,holdout,unload)});
      m.standard=outcomes(m.duration);
      m.delayed=outcomes(m.duration+s.wait);
      // A variable stop can break an otherwise monotonic queue comparison.
      m.pass=m.slack>=s.wait&&[m.standard,m.delayed].every(x=>!x.screen.failedDays&&!x.test.failedDays);
    }
    return {...input,status:proposed.pass?'passed':'miss',speed:cell.timing.speed,
      trigger:cell.stress.trigger,support:gx,maxDistance,...layouts};
  }
  function study(report,plan=C.example(),fixture=example(),screen=I.sample(),holdout=I.sample(9,24)){
    const cell=C.study(report,plan,screen,holdout);
    return build(report,cell,fixture,screen,holdout);
  }
  // Qualify a compact transfer without presuming receiver availability.
  function compactCycle(report,fixture){
    const s=normalize(fixture);
    if(report.status!=='passed')return {status:'physics-blocked'};
    const gx=support(report,s);
    if(gx.issues.length)return {status:'geometry-blocked',issues:gx.issues};
    const m=model(s.compact,s,gx);
    return {status:'qualified',transfer:m.duration,wait:s.wait,total:m.duration+s.wait,
      limit:m.limit,withinTarget:m.slack>=s.wait,checked:gx.tests};
  }
  return Object.freeze({example,normalize,ranges,move,scene,frame,batch,build,study,compactCycle});
});
