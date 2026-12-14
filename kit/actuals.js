/* Join a complete observed shift to the modeled orders by exact anonymous ID.
 * Empty timestamps explicitly mean unfinished at the agreed closing time.
 * Missing rows have no such meaning and invalidate the comparison. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftActuals=make();
})(globalThis,function(){
  'use strict';
  const header='id,packed_ms', maxChars=1000000;
  const code=/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/;
  const integer=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
  function index(run){
    if(!integer(run?.end,1,86400000)||!Array.isArray(run.orders)||!integer(run.orders.length,1,10000))
      throw Error('Supply a completed fulfillment simulation.');
    const orders=new Map();
    for(const o of run.orders){
      if(typeof o?.id!=='string'||!code.test(o.id)||orders.has(o.id)||
        !integer(o.at,0,run.end)||!integer(o.due,o.at,2592000000)||
        (o.end!==null&&!integer(o.end,o.at,run.end)))
        throw Error('Check the modeled order IDs, releases, deadlines and handoffs.');
      orders.set(o.id,o);
    }
    return orders;
  }

  // The template is simulated output. It exercises the join without requiring
  // source observations. Never substitute its timestamps for site evidence.
  function template(run){
    const rows=[header];
    for(const o of index(run).values())rows.push(o.id+','+(o.end??''));
    return rows.join('\n')+'\n';
  }
  function read(run,text){
    const orders=index(run);
    if(typeof text!=='string')throw TypeError('Supply observed handoffs as CSV text.');
    const data=text.replace(/^\uFEFF/,'');
    if(data.length>maxChars)throw RangeError('Observed handoffs exceed 1,000,000 characters.');
    if(/[^\x20-\x7e\r\n]/.test(data))throw Error('Use plain ASCII in the handoff CSV.');
    const lines=data.split(/\r\n|\r|\n/,10003);
    if(lines.at(-1)==='')lines.pop();
    const cell=s=>s.length>=2&&s.startsWith('"')&&s.endsWith('"')?s.slice(1,-1):s;
    if((lines[0]||'').split(',').map(cell).join(',')!==header)
      throw Error('Use the handoff CSV header id,packed_ms.');
    if(lines.length>10001)throw RangeError('Supply at most 10,000 handoff rows.');
    const values=new Map();
    for(let i=1;i<lines.length;i++){
      const pair=lines[i].split(',',3),where='Handoff line '+(i+1);
      if(pair.length!==2)throw Error(where+' needs exactly two cells. Keep the comma for unfinished orders.');
      const id=cell(pair[0]),s=cell(pair[1]),order=orders.get(id);
      if(!order)throw Error(where+' has an unknown order ID. Check the shift and capitalization.');
      if(values.has(id))throw Error(where+' repeats an order ID.');
      const packed=s===''?null:Number(s);
      if(packed!==null&&(!/^\d+$/.test(s)||!integer(packed,order.at,run.end)))
        throw Error(where+' needs whole milliseconds from release through closing, or a blank for unfinished.');
      values.set(id,packed);
    }
    if(values.size!==orders.size)
      throw Error('Missing '+(orders.size-values.size)+' handoff rows. Supply one row per order, including unfinished orders.');
    return values;
  }

  // An open order with a future deadline is censored. Do not score a miss
  // or an agreement when either side still has time after the observation.
  const byDue=(end,due,close)=>end===null?(due<=close?false:null):end<=due;
  function compare(run,text){
    const values=read(run,text);
    const summary={orders:run.orders.length,bothPacked:0,modelOnly:0,observedOnly:0,bothUnfinished:0,
      modelOnTime:0,observedOnTime:0,scored:0,unscored:0,truePositive:0,falsePositive:0,
      trueNegative:0,falseNegative:0,disagreements:0,completionDisagreements:0,
      early:0,late:0,exact:0,biasMs:null,maeMs:null,p50Ms:null,p95Ms:null};
    const errors=[],rows=[];
    let signed=0,absolute=0;
    for(const o of run.orders){
      const modeled=o.end,observed=values.get(o.id);
      const modelOnTime=byDue(modeled,o.due,run.end);
      const observedOnTime=byDue(observed,o.due,run.end);
      const completionDisagree=(modeled===null)!==(observed===null);
      if(completionDisagree)summary.completionDisagreements++;
      if(modelOnTime)summary.modelOnTime++;
      if(observedOnTime)summary.observedOnTime++;
      let disagree=null,errorMs=null;
      if(modelOnTime===null||observedOnTime===null)summary.unscored++;
      else{
        summary.scored++;
        disagree=modelOnTime!==observedOnTime;
        if(disagree)summary.disagreements++;
        if(modelOnTime)summary[observedOnTime?'truePositive':'falsePositive']++;
        else summary[observedOnTime?'falseNegative':'trueNegative']++;
      }
      if(modeled===null)summary[observed===null?'bothUnfinished':'observedOnly']++;
      else if(observed===null)summary.modelOnly++;
      else{
        summary.bothPacked++;
        errorMs=modeled-observed;
        summary[errorMs<0?'early':errorMs>0?'late':'exact']++;
        signed+=errorMs;absolute+=Math.abs(errorMs);
        errors.push(Math.abs(errorMs));
      }
      rows.push({id:o.id,at:o.at,due:o.due,modeled,observed,modelOnTime,observedOnTime,
        errorMs,disagree,completionDisagree});
    }
    if(errors.length){
      errors.sort((a,b)=>a-b);
      summary.biasMs=signed/errors.length;
      summary.maeMs=absolute/errors.length;
      summary.p50Ms=errors[Math.ceil(errors.length*.50)-1];
      summary.p95Ms=errors[Math.ceil(errors.length*.95)-1];
    }
    return {summary,rows};
  }
  function csv(report){
    const flag=x=>x===null?'':Number(x);
    const lines=['id,at_ms,due_ms,modeled_ms,observed_ms,error_ms,model_on_time,observed_on_time,on_time_disagree,completion_disagree'];
    for(const r of report.rows){
      lines.push([r.id,r.at,r.due,r.modeled,r.observed,r.errorMs,flag(r.modelOnTime),
        flag(r.observedOnTime),flag(r.disagree),flag(r.completionDisagree)].join(','));
    }
    return lines.join('\n')+'\n';
  }
  return Object.freeze({read,template,compare,csv});
});
