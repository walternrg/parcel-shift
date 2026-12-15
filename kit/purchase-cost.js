// Compare the same demand across layout, equipment and optional queue changes.
// Money is in integer cents. No clock time is credited as a wage cut.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftPurchaseCost=make();
})(globalThis,function(){
  'use strict';
  const defaults=Object.freeze({price:2500000,routeCost:200000,perShift:1500,
    lateCost:200,unfinishedCost:500,shifts:250,space:150});
  // Exact ties keep the first option, preferring the current policy, then route.
  const choices=[
    {id:'keep',buy:false,move:false},{id:'route',buy:false,move:true},
    {id:'equipment',buy:true,move:false},{id:'both',buy:true,move:true}
  ];
  const queueChoices=[...choices,...choices.map(({id,buy,move})=>({
    id:'due'+id[0].toUpperCase()+id.slice(1),buy,move,due:true
  }))];
  const fields=['onTime','late','unfinished','peakOutside'];
  const record=x=>Object.prototype.toString.call(x)==='[object Object]';
  const count=x=>Number.isSafeInteger(x)&&x>=0;

  function normalize(cost={}){
    if(!record(cost)||Reflect.ownKeys(cost).some(k=>k!=='requireAll'&&!Object.hasOwn(defaults,k)))
      throw TypeError('Use only the supported cost, shift and space settings.');
    const result={};
    if(Object.hasOwn(cost,'requireAll')){
      if(typeof cost.requireAll!=='boolean')throw TypeError('Choose whether every deadline is required.');
      result.requireAll=cost.requireAll;
    }
    for(const key of Object.keys(defaults)){
      const value=Object.hasOwn(cost,key)?cost[key]:defaults[key];
      if(!count(value)||key==='shifts'&&value===0)
        throw RangeError(key==='shifts'?'Use a positive whole number of shifts.':
          key==='space'?'Enter a nonnegative whole number of outside spaces.':
          'Enter '+key+' as nonnegative whole cents.');
      result[key]=value;
    }
    return result;
  }
  function normalizeQueue(queue){
    if(!record(queue)||!Object.hasOwn(queue,'extra')||
       Reflect.ownKeys(queue).some(k=>!['extra','setup','perShift'].includes(k)))
      throw TypeError('Supply extra pickup time and optional setup and per-shift costs.');
    const {extra}=queue;
    if(!Number.isFinite(extra)||extra<0||extra>3600||Math.round(extra*1000)/1000!==extra)
      throw RangeError('Use 0–3,600 extra seconds per pickup, up to three decimals.');
    const setup=Object.hasOwn(queue,'setup')?queue.setup:0;
    const perShift=Object.hasOwn(queue,'perShift')?queue.perShift:0;
    if(!count(setup)||!count(perShift))throw RangeError('Enter queue costs as nonnegative whole cents.');
    return {extra,setup,perShift};
  }

  // BigInt keeps products and division exact, then each output is checked
  // before returning a plain JSON number.
  function cents(value){
    const n=Number(value);
    if(!Number.isSafeInteger(n))throw RangeError('Cost exceeds the exact cent range. Check prices and number of shifts.');
    return n;
  }
  function breakEven(a,b){
    const premium=b.upfront-a.upfront,benefit=a.recurring-b.recurring;
    // A lower initial price with a higher cost per shift cannot stay ahead.
    if(benefit<0)return null;
    if(premium<=0)return 0;
    if(!benefit)return null;
    return Number((BigInt(premium)+BigInt(benefit)-1n)/BigInt(benefit));
  }
  function fixedCharges({buy,move,due},c,queue){
    const upfront=cents(BigInt(buy?c.price:0)+BigInt(move?c.routeCost:0)+BigInt(due?queue.setup:0));
    const recurring=cents(BigInt(buy?c.perShift:0)+BigInt(due?queue.perShift:0));
    return {upfront,recurring};
  }
  // A fixed pair study need not price any other layout.
  function charges(id,cost,queue){
    const q=queue===undefined?undefined:normalizeQueue(queue);
    const option=(q?queueChoices:choices).find(o=>o.id===id);
    if(!option)throw RangeError('Unknown purchase option.');
    return fixedCharges(option,normalize(cost),q);
  }
  function rank(metrics,cost,options,queue){
    const c=normalize(cost),plans={};
    if(!record(metrics)||Reflect.ownKeys(metrics).length!==options.length||!options.every(({id})=>Object.hasOwn(metrics,id)))
      throw TypeError('Supply exactly these plans: '+options.map(x=>x.id).join(', ')+'.');
    let offered,alternative=null,purchase=null;
    for(const {id,buy,move,due} of options){
      const m=metrics[id];
      if(!record(m)||!fields.every(k=>Object.hasOwn(m,k)&&count(m[k])))
        throw RangeError('Use whole nonnegative counts for '+id+'.');
      const units=m.onTime+m.late+m.unfinished;
      if(!count(units)||m.peakOutside>units||offered!==undefined&&offered!==units)
        throw RangeError('Check outside queues and equal arrival totals across all plans.');
      offered=units;
      const fixed=fixedCharges({buy,move,due},c,queue),upfront=fixed.upfront;
      const recurring=cents(BigInt(fixed.recurring)+BigInt(m.late)*BigInt(c.lateCost)+
        BigInt(m.unfinished)*BigInt(c.unfinishedCost));
      const total=cents(BigInt(upfront)+BigInt(recurring)*BigInt(c.shifts));
      plans[id]={upfront,recurring,total,savings:id==='keep'?0:plans.keep.total-total,fits:m.peakOutside<=c.space&&(!c.requireAll||m.onTime===units)};
      if(!plans[id].fits)continue;
      const leader=plans[buy?purchase:alternative];
      if(!leader||total<leader.total||total===leader.total&&upfront<leader.upfront){
        if(buy)purchase=id;else alternative=id;
      }
    }
    // A tie between the two eligible leaders favors no purchase.
    const result={plans,best:alternative??purchase,alternative,purchase,maxPrice:null,advantage:null,payback:null};
    if(alternative&&purchase){
      const a=plans[alternative],b=plans[purchase];
      result.advantage=a.total-b.total;
      result.maxPrice=cents(BigInt(c.price)+BigInt(result.advantage));
      result.payback=breakEven(a,b);
      if(result.advantage>0)result.best=purchase;
    }
    return result;
  }
  function evaluate(metrics,cost={}){
    return rank(metrics,cost,choices);
  }
  function evaluateQueue(metrics,cost,queue){
    return rank(metrics,cost,queueChoices,normalizeQueue(queue));
  }
  return Object.freeze({defaults,normalize,normalizeQueue,charges,evaluate,evaluateQueue});
});
