/* Train a picking plan on one order history. Evaluate the locked choice on
 * a second history with the same orders in the two simulated alternatives. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./fulfillment.js'));
  else root.ShiftSlotting=make(root.ShiftFulfillment);
})(globalThis,function(F){
  'use strict';
  const defaults={limit:18,maxBatch:8,maxSwaps:3,missCost:0,swapCost:0,hourly:0};
  function settings(options){
    if(!options||typeof options!=='object'||Array.isArray(options)||
       Object.keys(options).some(k=>!Object.hasOwn(defaults,k)))
      throw TypeError('Expected slotting options '+Object.keys(defaults).join(', ')+'.');
    const opts={...defaults,...options};
    for(const [k,lo,hi] of [['limit',1,64],['maxBatch',1,16],['maxSwaps',0,16]]){
      if(!Number.isInteger(opts[k])||opts[k]<lo||opts[k]>hi)
        throw RangeError(k+' must be a whole number from '+lo+' to '+hi+'.');
    }
    for(const k of ['missCost','swapCost','hourly']){
      if(!Number.isFinite(opts[k])||opts[k]<0||opts[k]>1000000)
        throw RangeError(k+' must be a nonnegative amount no greater than 1,000,000.');
    }
    return opts;
  }
  // A renamed, relabelled or re-sorted copy is still the same order stream.
  function demand(p){
    return p.orders.map(o=>JSON.stringify([o.at,o.lines.map(l=>[l.sku,l.units]).sort()])).sort().join('\n');
  }
  function compatible(a,b,seen=new Set([demand(a)])){
    // Two days may have different starting stocks, receipts and demand.
    // Require the decision context, including cart and labor limits, to match.
    const floor=p=>JSON.stringify({
      width:p.width,depth:p.depth,depot:p.depot,minutes:p.minutes,
      pickers:p.pickers,packers:p.packers,speed:p.speed,pickSeconds:p.pickSeconds,
      packSeconds:p.packSeconds,batch:p.batch,cartUnits:p.cartUnits,packCapacity:p.packCapacity,
      obstacles:p.obstacles.map(o=>[o.x,o.y,o.w,o.h]).sort(),
      bins:p.bins.map(b=>[b.sku,b.x,b.y,b.capacity]).sort(),
      breaks:(p.breaks||[]).map(r=>[r.role,r.worker,r.at,r.duration]).sort()
    });
    if(floor(a)!==floor(b))throw RangeError('Use the same floor, SKU locations, capacities and work rules on both shifts.');
    const stream=demand(b);
    if(seen.has(stream))throw RangeError('Use a different holdout shift with separate order arrivals or baskets.');
    seen.add(stream);
  }

  // A fast SKU in a distant rack might benefit from trading places with a
  // less common SKU by the depot. This estimate only orders the trials. The
  // actual walking, batch visits and queues come from running each floor.
  function swaps(p,limit){
    if(!limit)return [];
    const count=new Map(p.bins.map(b=>[b.sku,0]));
    for(const o of p.orders){
      for(const sku of new Set(o.lines.map(l=>l.sku)))count.set(sku,count.get(sku)+1);
    }
    const dist=new Map(F.distances(p).map(b=>[b.sku,b.metres]));
    const pairs=[];
    for(const [i,a] of p.bins.entries())for(const [j,b] of p.bins.entries()){
      if(a.capacity!==b.capacity||count.get(a.sku)<=count.get(b.sku))continue;
      const extra=dist.get(a.sku)-dist.get(b.sku);
      if(extra>0)pairs.push({i,j,score:extra*(count.get(a.sku)-count.get(b.sku))});
    }
    pairs.sort((a,b)=>b.score-a.score||a.i-b.i||a.j-b.j);
    const used=new Set(),out=[];
    for(const {i,j} of pairs){
      if(used.has(i)||used.has(j))continue;
      const a=p.bins[i],b=p.bins[j];
      out.push({a:a.sku,b:b.sku,from:[a.x,a.y],to:[b.x,b.y]});
      used.add(i);used.add(j);
      if(out.length===limit)break;
    }
    return out;
  }
  function candidates(p,opts){
    const changes=swaps(p,opts.maxSwaps),n=changes.length;
    const max=Math.min(opts.maxBatch,p.cartUnits);
    const batches=[...new Set([max,2,4,1,8,...Array.from({length:max},(_,i)=>i+1)])]
      .filter(v=>v<=max&&v!==p.batch);
    const list=[],seen=new Set();
    function add(batch,num){
      const id=batch+'/'+num;
      if(seen.has(id)||list.length>opts.limit)return;
      seen.add(id);
      const parts=[];
      if(batch!==p.batch)parts.push('Batch '+p.batch+' → '+batch);
      if(num)parts.push('Swap '+num+' SKU pair'+(num===1?'':'s'));
      list.push({batch,swaps:changes.slice(0,num),label:parts.join(' · ')||'Current design'});
    }
    add(p.batch,0);
    // Check a no-move policy, relocation alone and combined interventions
    // before exploring smaller prefixes of the ranked, disjoint swaps.
    if(batches.length)add(batches[0],0);
    if(p.batch<=opts.maxBatch)add(p.batch,n);
    if(batches.length)add(batches[0],n);
    for(let k=0;k<Math.max(n,batches.length);k++){
      if(k+1<n&&p.batch<=opts.maxBatch)add(p.batch,k+1);
      if(k<batches.length){add(batches[k],0);add(batches[k],n);}
    }
    for(let size=1;size<n;size++)for(const batch of batches)add(batch,size);
    return list;
  }
  function apply(p,action){
    const bins=p.bins.map(b=>({...b})),bySKU=new Map(bins.map(b=>[b.sku,b]));
    for(const change of action.swaps){
      const a=bySKU.get(change.a),b=bySKU.get(change.b);
      if(a.capacity!==b.capacity)throw Error('Rack capacities differ.');
      [a.x,b.x]=[b.x,a.x];[a.y,b.y]=[b.y,a.y];
    }
    return F.normalize({...p,bins,batch:action.batch});
  }

  function metrics(result,action,opts){
    const {config,summary:s}=result;
    const {orders,handed,onTime,late,unfinished,short,unitsShipped,metres,batches,p95Ms}=s;
    if(orders!==result.orders.length||orders!==onTime+late+unfinished||handed!==onTime+late)
      throw Error('Incomplete order accounting.');
    let maxLateMs=null;
    for(const o of result.orders)if(o.end!==null)
      maxLateMs=Math.max(maxLateMs||0,o.end-o.due);
    const walkMinutes=metres*Math.ceil(1000/config.speed)/60000;
    const people=config.pickers+config.packers;
    const {overdue,unitsRejected,pickerHoldMs,peakPackQueue}=s;
    const misses=late+overdue;
    const moveCost=opts.swapCost*action.swaps.length,missCost=opts.missCost*misses;
    return {orders,onTime,late,unfinished,short,handed,unitsShipped,people,batches,metres,walkMinutes,
      p95Ms,maxLateMs,overdue,misses,unitsRejected,pickerHoldMs,peakPackQueue,
      walkValue:walkMinutes*opts.hourly/60,moveCost,missCost,estimatedCost:moveCost+missCost};
  }
  // The incumbent is row zero. On a complete tie it always stays first.
  const rank=(a,b)=>b.onTime-a.onTime||a.unfinished-b.unfinished||
    b.unitsShipped-a.unitsShipped||a.metres-b.metres||a.moves-b.moves||
    (a.p95Ms??Infinity)-(b.p95Ms??Infinity)||a.index-b.index;
  function match(before,after){
    const proposed=new Map(after.orders.map(o=>[o.id,o]));
    const gained=[],lost=[],rows=[];
    let worst=null;
    for(const a of before.orders){
      const b=proposed.get(a.id);
      if(!b||a.at!==b.at||a.due!==b.due||a.units!==b.units||JSON.stringify(a.lines)!==JSON.stringify(b.lines))
        throw Error('The evaluation orders do not match.');
      proposed.delete(a.id);
      const gain=Number(b.status==='onTime')-Number(a.status==='onTime');
      if(gain>0)gained.push(a.id);
      if(gain<0)lost.push(a.id);
      if(a.end!==null&&b.end!==null&&b.end-a.end>(worst?.delayMs??0))
        worst={id:a.id,delayMs:b.end-a.end};
      rows.push({id:a.id,at:a.at,due:a.due,referenceStatus:a.status,proposalStatus:b.status,
        referenceEnd:a.end,proposalEnd:b.end,gain});
    }
    if(proposed.size)throw Error('An unmatched order remains in the proposal.');
    return {gained,lost,rows,worst};
  }
  function* steps(train,check,options={}){
    const opts=settings(options),training=F.normalize(train),holdout=F.normalize(check);
    compatible(training,holdout);
    const list=candidates(training,opts),ranking=[],total=list.length+2;
    let done=0;
    const progress=(phase,label)=>({phase,label,done:++done,total});
    for(const [index,action] of list.entries()){
      const m=metrics(F.run(apply(training,action)),action,opts);
      ranking.push({index,label:action.label,moves:action.swaps.length,batch:action.batch,...m});
      yield progress('train',action.label);
    }
    // Never substitute another candidate after seeing the evaluation results.
    ranking.sort(rank);
    const top=ranking[0],action=list[top.index],changed=top.index!==0;
    const project=apply(holdout,action);
    const a=F.run(holdout);
    yield progress('holdout',list[0].label);
    const b=F.run(project);
    const comparison=compare(a,b,action,opts,changed);
    yield progress('holdout',top.label);
    return {label:top.label,changed,action,options:opts,ranking,...comparison,project,training,holdout};
  }
  function compare(a,b,action,opts,changed){
    const reference=metrics(a,{swaps:[]},opts),proposal=metrics(b,action,opts);
    const delta={};
    for(const [key,v] of Object.entries(proposal))delta[key]=v===null||reference[key]===null?null:v-reference[key];
    const paired=match(a,b);
    if(paired.gained.length-paired.lost.length!==delta.onTime)
      throw Error('On-time changes do not reconcile.');
    const flags=[];
    if(changed){
      if(paired.lost.length)flags.push('Previously on-time orders missed');
      if(delta.misses>0)flags.push('More missed deadlines');
      if(delta.handed<0)flags.push('Fewer handoffs');
      if(delta.unitsShipped<0)flags.push('Fewer units shipped');
      if(delta.unitsRejected>0)flags.push('More receipt units rejected');
      if(delta.metres>0)flags.push('More walking');
      if(delta.p95Ms>0)flags.push('Longer P95 flow time');
      if(delta.estimatedCost>0)flags.push('Higher estimated cost');
      if(delta.onTime<=0&&delta.handed<=0&&delta.unitsShipped<=0&&delta.metres>=0&&!(delta.p95Ms<0))
        flags.push('No repeatable gain on this shift');
    }
    const decision=!changed?'keep':flags.length?'tradeoff':'review';
    return {decision,flags,reference,proposal,delta,...paired};
  }

  // Train once, then test one locked plan on several different order streams.
  // Sum additive measures only. A percentile of daily percentiles would not
  // be a percentile of all orders. Keep each shift's tails in its own row.
  function* seriesSteps(training,holdouts,options={}){
    if(!Array.isArray(holdouts)||holdouts.length<1||holdouts.length>32)
      throw RangeError('Supply 1–32 different evaluation shifts.');
    const first=yield* steps(training,holdouts[0],options);
    const {label,action,ranking,changed,options:opts}=first;
    const seen=new Set([demand(first.training),demand(first.holdout)]);
    const afterMove={...opts,swapCost:0};
    const shifts=[],flags=new Set();
    let gained=0,lost=0,wins=0,ties=0,losses=0,worstDay=null;
    for(let i=0;i<holdouts.length;i++){
      let pair=first;
      if(i>0){
        const base=F.normalize(holdouts[i]);
        compatible(first.training,base,seen);
        pair=compare(F.run(base),F.run(apply(base,action)),action,afterMove,changed);
      }
      const day=i+1;
      yield {phase:'series',label:'Evaluation shift '+day,done:day,total:holdouts.length};
      const {decision,reference,proposal,delta,worst}=pair;
      for(const flag of pair.flags)flags.add(flag);
      gained+=pair.gained.length;lost+=pair.lost.length;
      if(delta.onTime>0)wins++;
      else if(delta.onTime<0)losses++;
      else ties++;
      if(!worstDay||delta.onTime<worstDay.deltaOnTime)worstDay={day,deltaOnTime:delta.onTime};
      shifts.push({day,decision,flags:pair.flags,gained:pair.gained.length,lost:pair.lost.length,
        worst,reference,proposal,delta});
    }
    const reference={},proposal={},delta={};
    for(const key of ['orders','onTime','late','unfinished','short','handed','unitsShipped','batches',
      'metres','walkMinutes','overdue','misses','unitsRejected','pickerHoldMs','walkValue','moveCost',
      'missCost','estimatedCost']){
      reference[key]=shifts.reduce((s,row)=>s+row.reference[key],0);
      proposal[key]=shifts.reduce((s,row)=>s+row.proposal[key],0);
      delta[key]=proposal[key]-reference[key];
    }
    const decision=!changed?'keep':flags.size?'tradeoff':'review';
    return {label,action,changed,decision,flags:[...flags],options:opts,ranking,shifts,
      reference,proposal,delta,gained,lost,wins,ties,losses,worstDay};
  }
  function series(...args){return finish(seriesSteps(...args));}
  function finish(job){
    let state;
    do{state=job.next();}while(!state.done);
    return state.value;
  }
  function run(training,holdout,options){return finish(steps(training,holdout,options));}
  function days(){return {training:F.demo(1702),holdout:F.demo(1703)};}
  function demoSteps(options){const {training,holdout}=days();return steps(training,holdout,options);}
  function demo(options){return finish(demoSteps(options));}
  function csv(study){
    const lines=['id,arrival_ms,due_ms,reference_status,proposal_status,reference_end_ms,proposal_end_ms,change_on_time'];
    for(const r of study.rows)lines.push([r.id,r.at,r.due,r.referenceStatus,r.proposalStatus,
      r.referenceEnd,r.proposalEnd,r.gain].join(','));
    return lines.join('\n')+'\n';
  }
  return Object.freeze({steps,run,series,seriesSteps,days,demoSteps,demo,csv});
});
