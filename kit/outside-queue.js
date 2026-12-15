// Reconstruct the queue before intake. Only counts and elapsed times leave here.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftOutsideQueue=make();
})(globalThis,function(){
  'use strict';
  const bins=96;
  function measure(cartRun,space){
    if(!Number.isSafeInteger(space)||space<0)
      throw RangeError('Use a nonnegative whole number of outside waiting spaces.');
    const {plan,rows,items,summary}=cartRun?.floor||{};
    if(!Number.isInteger(plan?.minutes)||plan.minutes<1||plan.minutes>1440||
      !Array.isArray(rows)||!Array.isArray(items)||!rows.length||rows.length!==items.length||!summary)
      throw TypeError('Expected a cart run with a complete floor ledger.');
    const end=plan.minutes*60000,width=end/bins;
    const events=new Map();
    const change=(t,n)=>events.set(t,(events.get(t)||0)+n);
    for(let j=0;j<rows.length;j++){
      const row=rows[j],item=items[j],at=row?.at,v=item?.visits?.[0];
      if(!Number.isInteger(at)||at<0||at>end||!Array.isArray(item?.visits)||item.ref!==row.ref||
        item.visits.length&&(!v||v.station!=='intake'||!Number.isInteger(v.entered)||v.entered<at||v.entered>end))
        throw Error('Invalid arrival or admission in the intake ledger.');
      // Admission includes entry to an internal buffer, even if work starts later.
      // An item without a visit remains outside through the end of the shift.
      if(v?.entered===at)continue;
      change(at,1);
      if(v)change(v.entered,-1);
    }

    // The engine measures after all arrivals and admissions at this instant.
    // Between events the queue is constant, including across bin boundaries.
    const times=[...events.keys()].sort((a,b)=>a-b),series=Array(bins).fill(0);
    let waiting=0,peak=0,peakAt=0,overMs=0,firstOver=null,lastOver=null;
    for(let i=0;i<times.length;i++){
      const t=times[i],until=times[i+1]??end;
      waiting+=events.get(t);
      if(waiting>peak){peak=waiting;peakAt=t;}
      if(waiting>space){
        firstOver??=t;
        lastOver=until;
        overMs+=until-t;
      }
      // Half-open bins, except that the last includes the cutoff snapshot.
      // An arrival at the cutoff can set a new peak but adds no elapsed time.
      const first=Math.min(bins-1,Math.floor(t/width));
      const last=Math.max(first,Math.floor((until-1)/width));
      for(let b=first;b<=last;b++)series[b]=Math.max(series[b],waiting);
    }
    if(peak!==summary.peakOutside||peakAt!==summary.peakAt||waiting!==summary.outside)
      throw Error('Outside queue disagrees with the shift summary.');
    return {peak,peakAt,overMs,firstOver,lastOver,excess:Math.max(0,peak-space),series};
  }
  return Object.freeze({measure});
});
