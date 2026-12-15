// Compare outside queues at the union of exact event times. Equal daily
// peaks or equal chart bars can conceal an overflow at a different instant.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftReplayQueue=make();
})(globalThis,function(){
  'use strict';
  const bins=96,ascending=(a,b)=>a-b;
  const profile=()=>({peak:0,peakAt:0,overMs:0,series:Array(bins).fill(0)});

  function compare(run,actual,space){
    const {plan,rows,items,summary}=run?.floor||{};
    if(!Number.isSafeInteger(space)||space<0)
      throw RangeError('Use a nonnegative whole number of outside waiting spaces.');
    if(!Number.isInteger(plan?.minutes)||plan.minutes<1||plan.minutes>1440||!summary||
       !Array.isArray(rows)||!rows.length||!Array.isArray(items)||items.length!==rows.length||
       !Array.isArray(actual)||actual.length!==rows.length)
      throw TypeError('Supply a complete floor ledger and one observation per arrival.');

    const end=plan.minutes*60000,width=end/bins,predicted=[],recorded=[];
    let unknown=false;
    for(let j=0;j<rows.length;j++){
      const row=rows[j],item=items[j],observation=actual[j],at=row?.at;
      if(!Number.isInteger(at)||at<0||at>end||(j&&at<rows[j-1].at)||
         !Array.isArray(item?.visits)||item.ref!==row.ref||observation?.ref!==row.ref)
        throw Error('Check arrival order and matching intake references.');
      const v=item.visits[0];
      if(item.visits.length){
        if(v?.station!=='intake'||!Number.isInteger(v.entered)||v.entered<at||v.entered>end)
          throw Error('Invalid admission in the intake ledger.');
        predicted.push(v.entered);
      }
      const t=observation.intake;
      if(t==='UNKNOWN')unknown=true;
      else if(t!==null){
        if(!Number.isInteger(t)||t<at||t>end)throw Error('Invalid observed intake time.');
        recorded.push(t);
      }
    }
    // A known open item waits through cutoff. An unknown admission time
    // prevents reconstructing the actual queue, even if delivery was seen.
    if(unknown)return null;

    predicted.sort(ascending);recorded.sort(ascending);
    const model=profile(),observed=profile();
    const result={model,observed,maxUnder:0,maxUnderAt:null,maxOver:0,maxOverAt:null,
      missedOverMs:0,missedOverflow:false,missedOverflowAt:null,
      falseOverMs:0,falseOverflow:false,falseOverflowAt:null};
    function interval(side,waiting,t,until){
      if(waiting>side.peak){side.peak=waiting;side.peakAt=t;}
      if(waiting>space)side.overMs+=until-t;
      if(!waiting)return;
      // [t,until) plus a final snapshot at the exact cutoff.
      const first=Math.min(bins-1,Math.floor(t/width));
      const last=Math.max(first,Math.floor((until-1)/width));
      for(let i=first;i<=last;i++)if(side.series[i]<waiting)side.series[i]=waiting;
    }

    let arrived=0,p=0,r=0,t=0;
    for(;;){
      // Count all arrivals and admissions at t before measuring either side.
      while(rows[arrived]?.at===t)arrived++;
      while(predicted[p]===t)p++;
      while(recorded[r]===t)r++;
      const until=Math.min(rows[arrived]?.at??end,predicted[p]??end,recorded[r]??end);
      const expected=arrived-p,seen=arrived-r;
      interval(model,expected,t,until);
      interval(observed,seen,t,until);
      if(seen-expected>result.maxUnder){result.maxUnder=seen-expected;result.maxUnderAt=t;}
      if(expected-seen>result.maxOver){result.maxOver=expected-seen;result.maxOverAt=t;}
      if(seen>space&&expected<=space){
        result.missedOverflow=true;
        result.missedOverflowAt??=t;
        result.missedOverMs+=until-t;
      }else if(expected>space&&seen<=space){
        result.falseOverflow=true;
        result.falseOverflowAt??=t;
        result.falseOverMs+=until-t;
      }
      if(t===end)break;
      t=until;
    }
    if(model.peak!==summary.peakOutside||model.peakAt!==summary.peakAt||arrived-p!==summary.outside)
      throw Error('Reconstructed intake queue disagrees with the shift summary.');
    return result;
  }
  return Object.freeze({compare});
});
