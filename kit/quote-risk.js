// Compare commitments that survive every operating case. Every shift counts.
// A case-specific cost leader is a yardstick, never a license to switch plans.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./quote-trials.js'),
    require('./purchase.js'),require('./purchase-cost.js'));
  else root.ShiftQuoteRisk=make(root.ShiftQuoteTrials,root.ShiftPurchase,root.ShiftPurchaseCost);
})(globalThis,function(T,P,E){
  'use strict';
  const cases=['quoted','slow','stop','joint'];
  const buys=id=>['equipment','both','dueEquipment','dueBoth'].includes(id);
  const count=n=>Number.isSafeInteger(n)&&n>=0;
  function cents(x){
    const n=Number(x);
    if(!Number.isSafeInteger(n))throw RangeError('Cost exceeds the exact cent range.');
    return n;
  }
  const minBy=(ids,value)=>ids.reduce((a,b)=>a===null||value(b)<value(a)?b:a,null);
  const firstMax=(ids,value)=>minBy(ids,id=>-value(id));
  function settingsOf(settings,edits){
    const s=T.normalize(settings),c=s.purchase.cost;
    if(!edits||typeof edits!=='object'||Array.isArray(edits)||Object.keys(edits).some(k=>!['price','space','minBps'].includes(k)))
      throw TypeError('Edit price, space or the minimum on-time rate.');
    for(const k of ['price','space'])if(Object.hasOwn(edits,k))c[k]=edits[k];
    s.purchase.cost=E.normalize(c);
    const minBps=Object.hasOwn(edits,'minBps')?edits.minBps:c.requireAll?10000:0;
    if(!count(minBps)||minBps>10000||c.requireAll&&minBps!==10000)
      throw RangeError('Use 0–100% on time per shift and respect any all-deadlines requirement.');
    return {settings:s,minBps};
  }
  function measure(days,id,cost,fixed,minBps,counts){
    const v={onTime:0,late:0,unfinished:0,special:0,peak:0,peakShift:1,
      missedSpace:0,missedService:0,failures:0,firstFailure:null,lowest:null};
    for(let i=0;i<days.length;i++){
      const m=days[i].metrics?.[id];
      if(!m||!['onTime','late','unfinished','peakOutside','special','offered'].every(k=>count(m[k]))||
         !m.offered||m.offered>100000||m.offered!==counts[i]||m.special>m.unfinished||
         m.onTime+m.late+m.unfinished!==m.offered||m.peakOutside>m.offered)
        throw Error('Inconsistent shift totals.');
      for(const k of ['onTime','late','unfinished','special'])v[k]+=m[k];
      if(m.peakOutside>v.peak){v.peak=m.peakOutside;v.peakShift=i+1;}
      if(!v.lowest||m.onTime*v.lowest.offered<v.lowest.onTime*m.offered)
        v.lowest={shift:i+1,onTime:m.onTime,offered:m.offered};
      const space=m.peakOutside>cost.space,service=m.onTime*10000<m.offered*minBps;
      if(space)v.missedSpace++;
      if(service)v.missedService++;
      if(space||service){
        v.failures++;
        if(!v.firstFailure)v.firstFailure={shift:i+1,space,service};
      }
    }
    // Equal weight per shift, never per case or per item. Round once per plan
    // and case, after scaling variable expenses to the chosen horizon.
    const n=BigInt(days.length);
    const sum=n*BigInt(fixed.recurring)+BigInt(v.late)*BigInt(cost.lateCost)+
      BigInt(v.unfinished)*BigInt(cost.unfinishedCost);
    v.total=cents(BigInt(fixed.upfront)+(BigInt(cost.shifts)*sum+n/2n)/n);
    return v;
  }
  function score(trials,edits={}){
    const {settings,minBps}=settingsOf(trials.settings,edits);
    const {cost,queue}=settings.purchase,{source,shifts,offered,checks,seeds}=trials;
    const ids=queue?P.allIds:P.ids;
    if(!count(shifts)||!shifts||shifts>24||!count(offered)||offered>250000||
      !count(checks)||checks<shifts||checks>shifts*ids.length*4||
      (source==='synthetic'?(!Array.isArray(seeds)||seeds.length!==shifts||new Set(seeds).size!==shifts||
        seeds.some(n=>!count(n)||!n||n>1e9)):source!=='manifest'||seeds!==null)||
      !Array.isArray(trials.cases)||trials.cases.length!==4||
      cases.some((k,i)=>trials.cases[i]?.id!==k||trials.cases[i].days?.length!==shifts))
      throw Error('Expected four complete operating cases on identical shifts.');
    const counts=trials.cases[0].days.map(d=>d.metrics.keep.offered);
    if(counts.reduce((a,b)=>a+b,0)!==offered)throw Error('Arrival count changed.');
    const plans={};
    for(const id of ids){
      const fixed=E.charges(id,cost,queue),metrics={};
      for(const trial of trials.cases)metrics[trial.id]=measure(trial.days,id,cost,fixed,minBps,counts);
      const peakCase=firstMax(cases,k=>metrics[k].peak);
      const failures=cases.reduce((n,k)=>n+metrics[k].failures,0);
      const service=cases.every(k=>metrics[k].missedService===0);
      plans[id]={buy:buys(id),upfront:fixed.upfront,metrics,failures,eligible:failures===0,service,
        peakCase,peak:metrics[peakCase].peak,worstTotal:Math.max(...cases.map(k=>metrics[k].total)),
        worstGap:null,worstCase:null};
    }
    // In an exact tie keep the non-purchase, lower setup, then template order.
    const sort=(a,b)=>Number(plans[a].buy)-Number(plans[b].buy)||plans[a].upfront-plans[b].upfront||ids.indexOf(a)-ids.indexOf(b);
    const ordered=ids.slice().sort(sort),eligible=ordered.filter(id=>plans[id].eligible);
    const withGear=eligible.filter(buys),without=eligible.filter(id=>!buys(id));
    const comparable=withGear.length>0&&without.length>0;
    const results=cases.map(id=>{
      const total=k=>plans[k].metrics[id].total;
      const nominal=minBy(ordered.filter(k=>!plans[k].metrics[id].failures),total);
      const best=minBy(eligible,total),purchase=minBy(withGear,total),alternative=minBy(without,total);
      return {id,nominal,best,alternative,purchase,
        advantage:comparable?total(alternative)-total(purchase):null};
    });
    for(const id of eligible){
      const p=plans[id];
      for(const r of results){
        const m=p.metrics[r.id],gap=m.total-plans[r.best].metrics[r.id].total;
        m.gap=gap;
        if(p.worstGap===null||gap>p.worstGap){p.worstGap=gap;p.worstCase=r.id;}
      }
    }
    const best=minBy(eligible,id=>plans[id].worstGap);
    const status=!eligible.length?'no-fit':!comparable?'one-side':
      results.some(r=>r.advantage>0)&&results.some(r=>r.advantage<0)?'reversal':
      results.every(r=>!r.advantage)?'tie':'stable';
    // Maximum installation price for a SINGLE equipped commitment to tie or
    // beat the least-cost eligible non-purchase in every case. Do not splice
    // together different equipment plans to inflate the limit.
    let ceiling=null;
    if(comparable){
      for(const id of withGear){
        const limit=r=>cents(BigInt(cost.price)+BigInt(plans[r.alternative].metrics[r.id].total)-
          BigInt(plans[id].metrics[r.id].total));
        const binding=minBy(results,limit),price=limit(binding);
        if(!ceiling||price>ceiling.price)ceiling={id,price,binding:binding.id};
      }
    }
    const steps=[...new Set(ids.filter(id=>plans[id].service).map(id=>plans[id].peak))].sort((a,b)=>a-b);
    return {version:1,source,shifts,offered,checks,seeds:seeds?.slice()??null,settings,minBps,
      status,plans,eligible,cases:results,best,ceiling,steps};
  }
  // Score a second set only after fixing the first set's choice. Never
  // replace a failed commitment with a winner from the second batch.
  function evaluate(trials,edits={},repeat=null){
    const r=score(trials,edits);
    if(!repeat||!r.best)return r;
    const trial=score(repeat,edits);
    if(r.source!==trial.source||JSON.stringify(r.settings)!==JSON.stringify(trial.settings)||
       r.seeds?.some(seed=>trial.seeds.includes(seed)))
      throw Error('Use the same settings and separate shifts in the second sample.');
    const id=r.best,plan=trial.plans[id],failed=new Set();
    for(const c of repeat.cases)c.days.forEach((day,i)=>{
      const m=day.metrics[id];
      if(m.peakOutside>r.settings.purchase.cost.space||m.onTime*10000<m.offered*r.minBps)failed.add(i+1);
    });
    const {shifts,offered,checks,seeds}=trial;
    r.repeat={id,shifts,offered,checks,seeds,plan,failedShifts:[...failed].sort((a,b)=>a-b)};
    return r;
  }
  function batches(first,second){
    if(!Array.isArray(first)||!first.length||first.length>24||
      second!==undefined&&(!Array.isArray(second)||!second.length||second.length>24))
      throw RangeError('Use 1–24 shifts per manifest.');
    const names=new Set();
    return [first,second].filter(Boolean).map(list=>list.map(({shift,rows})=>{
      if(names.has(shift))throw Error('Use distinct shift codes across the two samples.');
      names.add(shift);
      return {rows};
    }));
  }
  const run=(settings,days,edits)=>score(T.run(settings,days),edits);
  const sampleDays=validation=>Array.from({length:validation?24:6},(_,i)=>({seed:(validation?998001:996001)+i}));
  const demo=()=>run(T.example(),sampleDays(false));
  return Object.freeze({score,evaluate,batches,run,sampleDays,demo});
});
