// Keep the two commitments fixed, even on days when one overflows.
// Each manifest is processed once and discarded. Only aggregates survive.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./purchase.js'),require('./purchase-cost.js'),require('./outside-queue.js'));
  else root.ShiftSpaceStudy=make(root.ShiftPurchase,root.ShiftPurchaseCost,root.ShiftOutsideQueue);
})(globalThis,function(P,E,O){
  'use strict';
  const alternatives=Object.freeze(['keep','route','dueKeep','dueRoute']);
  const purchases=Object.freeze(['equipment','both','dueEquipment','dueBoth']);
  function choices(queue){
    const n=queue?4:2;
    return {alternatives:alternatives.slice(0,n),purchases:purchases.slice(0,n)};
  }
  function seeds(exclude){
    const a=[];
    for(let n=993001;a.length<24;n++)if(n!==exclude)a.push(n);
    return a;
  }
  function observe(r,space){
    const {offered,onTime,late,unfinished,special}=r.summary;
    return {...O.measure(r,space),offered,onTime,late,unfinished,special};
  }
  function summarize(days,key){
    const s={peak:0,worst:0,overMs:0,excess:0,overDays:0,onTime:0,late:0,unfinished:0,special:0};
    days.forEach((day,i)=>{
      const r=day[key];
      if(r.peak>s.peak){s.worst=i;s.peak=r.peak;s.excess=r.excess;}
      if(r.excess)s.overDays++;
      for(const k of ['overMs','onTime','late','unfinished','special'])s[k]+=r[k];
    });
    return s;
  }
  function create(settings,alternative,purchase){
    if(settings?.rows!==undefined)throw Error('Pass each manifest to add() separately.');
    const config=P.normalize(settings),{cost,plan}=config;
    const options=choices(config.queue);
    if(!options.alternatives.includes(alternative)||!options.purchases.includes(purchase))
      throw RangeError('Select one plan without the purchase and one with it.');
    const days=[],seen=new Set();
    function record(rows,seed){
      if(days.length>=24)throw RangeError('Compare up to 24 shifts at a time.');
      if(days.length&&!!days[0].seed!==!!seed)throw Error('Keep generated and local shifts in separate reports.');
      const {base,trial,gained,lost}=P.pair({...config,plan:seed?{...plan,seed}:plan,rows},alternative,purchase);
      const a=observe(base,cost.space),b=observe(trial,cost.space);
      if(a.offered!==b.offered||a.onTime+gained.length-lost.length!==b.onTime)
        throw Error('Paired deadlines did not balance.');
      days.push({seed,base:a,trial:b,gained:gained.length,lost:lost.length});
    }
    function sample(seed){
      if(!Number.isInteger(seed)||seed<1||seed>1000000000||seed===plan.seed||seen.has(seed))
        throw RangeError('Use a new seed for each additional shift.');
      record(undefined,seed);seen.add(seed);
    }
    function add(rows){
      if(!Array.isArray(rows))throw TypeError('Choose a shift manifest.');
      record(rows,null);
    }
    function report(){
      if(!days.length)throw RangeError('Supply at least one shift.');
      const base=summarize(days,'base'),trial=summarize(days,'trial');
      const total=fn=>days.reduce((n,x)=>n+fn(x),0);
      const needed=Math.max(base.peak,trial.peak);
      const serviceBlocked=!!cost.requireAll&&base.late+base.unfinished+trial.late+trial.unfinished>0;
      const bothFit=needed<=cost.space&&!serviceBlocked;
      const jointDays=total(x=>Number(!x.base.excess&&!x.trial.excess));
      // No annualization or exclusion of bad days. Apply the specified
      // horizon to an equally weighted mix, rounding each plan once to cents.
      const n=BigInt(days.length);
      function projection(id,r){
        const {upfront,recurring}=E.charges(id,cost,config.queue);
        const shiftSum=n*BigInt(recurring)+BigInt(cost.lateCost)*BigInt(r.late)+BigInt(cost.unfinishedCost)*BigInt(r.unfinished);
        const value=Number(BigInt(upfront)+(shiftSum*BigInt(cost.shifts)+n/2n)/n);
        if(!Number.isSafeInteger(value))throw RangeError('Cost exceeds the exact cent range.');
        return value;
      }
      let projectionCents=null;
      if(bothFit){
        const a=projection(alternative,base),b=projection(purchase,trial);
        projectionCents={base:a,trial:b,advantage:a-b};
      }
      return structuredClone({version:1,config,alternative,purchase,source:days[0].seed?'synthetic':'manifest',
        days,checks:2*days.length,offered:total(x=>x.base.offered),gained:total(x=>x.gained),lost:total(x=>x.lost),
        base,trial,needed,jointDays,serviceBlocked,projectionCents});
    }
    return Object.freeze({add,sample,report});
  }
  return Object.freeze({create,choices,seeds});
});
