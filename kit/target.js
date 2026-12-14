// Pick the least expensive tested timetable that meets an aggregate
// on-time target. Changing the target needs no new simulation.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftTarget=make();
})(globalThis,function(){
  'use strict';
  const cents=n=>Math.round(n*100);
  function solve(report,holds,percent){
    if(!Number.isFinite(percent)||percent<0||percent>100||Math.round(percent*100)/100!==percent)
      throw RangeError('Enter a target from 0 to 100 percent with at most two decimal places.');
    const {plans,options}=report;
    const {offered,onTime:before}=plans[0];
    // Count all original parcels, including any that never received a
    // final scan. Convert to basis points before rounding up to a parcel.
    const required=Math.ceil(offered*Math.round(percent*100)/10000);
    const rows=[];
    function add(p,id,hold){
      const {onTime,gained,lost,cost,value,eligible,flags}=p;
      const label=id==='hold'||id==='both'?'Hold '+hold+' min'+(id==='both'?' + extra trip':''):p.label;
      rows.push({id,hold,label,onTime,gained,lost,cost,value,eligible,flags:flags.slice(),
        qualifies:eligible&&onTime>=required});
    }
    for(const p of plans)
      add(p,p.id,p.id==='hold'||p.id==='both'?options.hold:0);
    function sweep(trials,extra){
      const seen=new Set([0,options.hold]);
      for(const p of trials){
        // Refuse a sweep with a different baseline, pricing or limits.
        // As with recovery traces, callers must retain the matching report.
        const {hold,onTime,gained,lost,cost,value,protectedLost}=p;
        if(p.before!==before||onTime!==before+gained-lost||onTime>offered||
           cents(cost)!==hold*cents(options.holdPerMinute)+(extra?cents(options.extraCost):0)||
           cents(value)!==(gained-lost)*cents(options.missCost)-cents(cost)||
           p.eligible!==(cost<=options.budget&&lost<=options.maxLost&&!protectedLost))
          throw RangeError('Recompute hold times with the current recovery report.');
        if(seen.has(hold))continue;
        seen.add(hold);
        add(p,extra?'both':'hold',hold);
      }
    }
    if(holds){
      sweep(holds.rows,false);
      if(holds.combined)sweep(holds.combined,true);
    }
    // Stable ties retain the original report order. At any given cost,
    // only the greatest count can improve on the cheaper alternatives.
    const allowed=rows.filter(r=>r.eligible).sort((a,b)=>
      a.cost-b.cost||b.onTime-a.onTime||a.lost-b.lost);
    const frontier=[];
    for(const r of allowed)
      if(!frontier.length||r.onTime>frontier.at(-1).onTime)frontier.push(r);
    const best=frontier.find(r=>r.qualifies)??null;
    return {required,offered,percent,rows,best,closest:frontier.at(-1)??null,frontier};
  }
  return Object.freeze({solve});
});
