// Test one scheduled replenishment against the exact same order stream.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./fulfillment.js'));
  else root.ShiftRescue=make(root.ShiftFulfillment);
})(globalThis,function(F){
  'use strict';
  const missed=(r,o)=>o.status==='late'||(o.end===null&&o.due<=r.end);
  const first=r=>r.orders.filter(o=>missed(r,o)).sort((a,b)=>a.due-b.due||a.at-b.at)[0]||null;
  function paired(a,b){
    if(a.orders.length!==b.orders.length||a.end!==b.end)throw Error('Use the same orders and shift length.');
    const gained=[],lost=[];
    let worst=null;
    for(let i=0;i<a.orders.length;i++){
      const x=a.orders[i],y=b.orders[i];
      if(x.id!==y.id||x.at!==y.at||x.due!==y.due||JSON.stringify(x.lines)!==JSON.stringify(y.lines))
        throw Error('Order details have changed. Compare the same demand.');
      if(x.status==='onTime'&&y.status!=='onTime')lost.push(x.id);
      if(y.status==='onTime'&&x.status!=='onTime')gained.push(x.id);
      if(x.end!==null&&y.end!==null&&y.end-x.end>(worst?.delayMs??0))worst={id:x.id,delayMs:y.end-x.end};
    }
    return {gained,lost,worst};
  }
  function receipt(r,o){
    if(!o)return -1;
    return r.config.receipts.findIndex(x=>x.at>o.at&&x.at<=(o.reservedAt??r.end)&&o.shortages.some(l=>l.sku===x.sku));
  }
  function move(config,index,at){
    if(!Number.isInteger(index)||!config.receipts[index]||index<0||!Number.isInteger(at)||at<0||at>config.receipts[index].at)
      throw RangeError('Select an existing receipt and a valid earlier time.');
    return F.normalize({...config,receipts:config.receipts.map((x,i)=>i===index?{...x,at}:x)});
  }
  // Walk back over a bounded grid. Capacity and downstream queues can make
  // the response non-monotone, so do not rely on binary search.
  function* steps(raw,id,minutes=30){
    if(!Number.isInteger(minutes)||minutes<1||minutes>120)throw RangeError('Try 1–120 minutes of flexibility.');
    const reference=F.run(raw),c=reference.config;
    const target=id===undefined?first(reference):reference.orders.find(o=>o.id===id);
    const index=receipt(reference,target);
    if(index<0)throw Error('No later scheduled receipt for this release shortage.');
    const x=c.receipts[index],trials=[],total=Math.min(minutes,Math.ceil(x.at/60000))+1;
    for(let i=0;i<total;i++){
      const at=Math.max(0,x.at-i*60000),r=i?F.run(move(c,index,at)):reference;
      const t=r.orders.find(o=>o.id===target.id),p=paired(reference,r);
      const {onTime,late,unfinished,overdue,p95Ms,unitsRejected,unitsShipped,metres}=r.summary;
      trials.push({at,onTime,late,unfinished,overdue,p95Ms,unitsRejected,unitsShipped,metres,
        gained:p.gained.length,lost:p.lost.length,targetStatus:t.status,targetEnd:t.end});
      yield {done:i+1,total,label:x.sku};
    }
    const eligible=trials.filter(t=>t.lost===0&&t.unitsRejected<=trials[0].unitsRejected&&
      t.unitsShipped>=trials[0].unitsShipped&&t.unfinished<=trials[0].unfinished);
    eligible.sort((a,b)=>b.onTime-a.onTime||b.at-a.at);
    const best=eligible[0];
    const project=move(c,index,best.at),proposal=F.run(project);
    return {id:target.id,index,receipt:x,trials,best,project,reference:reference.summary,proposal:proposal.summary,...paired(reference,proposal)};
  }
  function run(...args){
    const g=steps(...args);
    let x;
    do{x=g.next();}while(!x.done);
    return x.value;
  }
  function csv(s){
    const fields=['at','onTime','late','unfinished','overdue','p95Ms','unitsRejected','unitsShipped','metres','gained','lost','targetStatus','targetEnd'];
    return [fields.join(','),...s.trials.map(t=>fields.map(k=>t[k]).join(','))].join('\n')+'\n';
  }
  return Object.freeze({first,paired,receipt,move,steps,run,csv});
});
