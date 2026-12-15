// Every plan sees one shared manifest per shift. The two stressors change
// equipment service time and the duration of the existing stop independently.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./purchase.js'),require('./cart.js'),
    require('./cart-check.js'),require('./shift-input.js'),require('./shift-examples.js'));
  else root.ShiftQuoteTrials=make(root.ShiftPurchase,root.ShiftCart,root.ShiftCartCheck,root.ShiftInput,root.ShiftExamples);
})(globalThis,function(P,C,K,I,E){
  'use strict';
  const record=x=>x&&typeof x==='object'&&!Array.isArray(x);
  function normalize(settings){
    if(!record(settings)||Object.keys(settings).length!==3||
      !['purchase','slower','stop'].every(k=>Object.hasOwn(settings,k))||!record(settings.purchase))
      throw TypeError('Supply purchase settings, slower equipment time and stop duration.');
    if(Object.hasOwn(settings.purchase,'rows'))throw Error('Supply shift manifests separately from purchase settings.');
    const purchase=P.normalize(settings.purchase),{plan,offer}=purchase;
    const {slower,stop}=settings;
    if(!Number.isFinite(slower)||slower<offer.target)
      throw RangeError('The slower task must take at least the quoted time.');
    if(!Number.isInteger(stop)||stop<plan.outage.duration||stop>plan.minutes-plan.outage.start)
      throw RangeError('Use a whole stop duration at least as long as the current stop and within the shift.');
    // Also enforce task-specific bounds and the combined intake/pick allowance.
    P.normalize({...purchase,offer:{...offer,target:slower}});
    return {purchase,slower,stop};
  }
  function example(){
    return normalize({purchase:{offer:{kind:'handling',target:1.25,distance:5},queue:{extra:3},cost:{space:170}},
      slower:2.25,stop:35});
  }
  function demand(days,plan){
    if(!Array.isArray(days)||!days.length||days.length>24)throw RangeError('Use 1–24 shifts.');
    const seeds=new Set(),inputs=[];
    let offered=0;
    // Snapshot every local manifest before the first yield. File order,
    // arrival ties, physical properties and due times must stay paired.
    for(const day of days){
      if(!record(day)||Object.keys(day).length!==1||!['seed','rows'].some(k=>Object.hasOwn(day,k)))
        throw TypeError('Supply either a seed or a manifest for each shift.');
      if(Object.hasOwn(day,'seed')){
        const {seed}=day;
        if(!Number.isInteger(seed)||seed<1||seed>1e9||seeds.has(seed))
          throw RangeError('Use distinct whole seeds from 1 to 1,000,000,000.');
        seeds.add(seed);
        offered+=plan.volume;
        inputs.push({seed});
      }else{
        if(!Array.isArray(day.rows))throw TypeError('Supply an array of shift rows.');
        offered+=day.rows.length;
        inputs.push({rows:day.rows});
      }
      if(seeds.size&&seeds.size!==inputs.length)throw Error('Keep synthetic and local shifts separate.');
      if(offered>250000)throw RangeError('Use up to 250,000 arrivals across all shifts.');
    }
    if(!seeds.size)for(const input of inputs)input.rows=I.validate(input.rows,plan.minutes);
    return {inputs,seeds:seeds.size?[...seeds]:null,offered};
  }
  function schedule({purchase,slower,stop}){
    const variants=['quoted','slow','stop','joint'],jobs=new Map();
    const {plan,offer,queue}=purchase;
    const choices=queue?P.allIds:P.ids;
    for(const id of variants){
      const config={...purchase};
      if(id==='slow'||id==='joint')config.offer={...offer,target:slower};
      if(id==='stop'||id==='joint')config.plan={...plan,outage:{...plan.outage,duration:stop}};
      for(const option of choices){
        const scenario=P.scenario(config,option);
        // Key the physical plan and cart together. A single run can serve
        // several options even when their prices or labels are different.
        const key=JSON.stringify(scenario);
        if(!jobs.has(key))jobs.set(key,{...scenario,uses:[]});
        jobs.get(key).uses.push({id,option});
      }
    }
    return {variants,jobs,choices};
  }
  function measure({plan,cart},rows){
    const run=C.run(plan,rows,cart);
    if(!K.check(run).ok)throw Error('A simulated shift failed its floor or cart checks.');
    const {offered,onTime,late,unfinished,special}=run.summary,{peakOutside}=run.floor.summary;
    if(offered!==rows.length||rows.some((row,i)=>{
      const r=run.floor.rows[i];
      return r.ref!==row.ref||r.at!==row.at||r.due!==row.due||r.mass!==row.mass||
        r.length!==row.length||r.width!==row.width||r.height!==row.height||r.review!==row.review;
    }))throw Error('The shift manifest changed during a trial.');
    return {offered,onTime,late,unfinished,peakOutside,special};
  }
  function* study(options,days){
    const settings=normalize(options),{plan}=settings.purchase;
    const {inputs,seeds,offered}=demand(days,plan),{variants,jobs,choices}=schedule(settings);
    const shifts=inputs.length,total=shifts*jobs.size;
    const cases=variants.map(id=>({id,days:[]}));
    let checks=0;
    for(const input of inputs){
      const rows=input.rows??E.generate(plan.id,{...plan,seed:input.seed});
      const daily=Object.fromEntries(variants.map(id=>[id,{}]));
      for(const job of jobs.values()){
        const metrics=measure(job,rows);
        for(const {id,option} of job.uses)daily[id][option]={...metrics};
        yield {done:++checks,total};
      }
      // Preserve plan order even for results reused from an earlier case.
      for(const {id,days} of cases)days.push({metrics:Object.fromEntries(choices.map(k=>[k,daily[id][k]]))});
    }
    return {settings,source:seeds?'synthetic':'manifest',shifts,offered,checks,seeds,cases};
  }
  function run(settings,days){
    const g=study(settings,days);
    for(;;){const step=g.next();if(step.done)return step.value;}
  }
  return Object.freeze({normalize,study,run,example});
});
