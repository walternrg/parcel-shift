// Fixed-plan sensitivity checks. Never choose a new winner after seeing a shock.
// Each step returns aggregate results after checking both underlying visit logs.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./shift.js'),require('./shift-check.js'));
  else root.ShiftCellStress=make(root.ShiftCell,root.ShiftCellCheck);
})(globalThis,function(S,K){
  'use strict';
  const cases=[
    ['manual','Manual times +20%',p=>({...p,seconds:p.seconds.map((s,i)=>
      p.automated&&!p.benchHandling&&i===1?s:Math.min(3600,Math.round(s*1200)/1000))})],
    ['outage','Double stop',p=>({...p,outage:{...p.outage,
      duration:Math.min(2*p.outage.duration,p.minutes-p.outage.start)}})],
    ['buffers','Half the waiting space',p=>({...p,buffers:p.buffers.map(n=>Math.floor(n/2))})],
    ['review','Review every 10th transfer',p=>p]
  ];
  const fields=['ref','at','due','mass','length','width','height','review'];
  function checked(run){
    if(!K.check(run).ok)throw Error('The independent shift check failed.');
    return run;
  }
  function initial(result){
    const base=checked(result?.base),trial=checked(result?.trial);
    if(base.plan.minutes!==trial.plan.minutes||base.rows.length!==trial.rows.length||
      (base.rows!==trial.rows&&base.rows.some((r,i)=>fields.some(k=>r[k]!==trial.rows[i][k]))))
      throw Error('The two plans must use identical arrivals and deadlines.');
    // Copy inputs once. Edits to the open workspace between yields must not
    // change which plans, promises or review positions the next case uses.
    const plans=[S.normalize(base.plan),S.normalize(trial.plan)];
    const rows=base.rows.map(r=>({...r}));
    let eligible=0;
    const review=rows.map((r,i)=>base.items[i].route==='transfer'&&++eligible%10===0?
      {...r,review:true}:r);
    return {plans,rows,review};
  }
  function pair(id,label,change,plans,rows){
    const [base,trial]=plans.map(p=>checked(S.run(change(p),rows)));
    let gained=0,lost=0;
    for(let i=0;i<rows.length;i++){
      const a=base.items[i],b=trial.items[i],{ref,due}=rows[i];
      if(a.ref!==ref||b.ref!==ref)throw Error('The two runs must keep the original arrival order.');
      const before=a.end!==null&&a.end<=due,after=b.end!==null&&b.end<=due;
      if(!before&&after)gained++;
      if(before&&!after)lost++;
    }
    return {id,label,base:base.summary,trial:trial.summary,gained,lost};
  }
  function* stress(result){
    const {plans,rows,review}=initial(result);
    for(const [id,label,change] of cases)yield pair(id,label,change,plans,id==='review'?review:rows);
  }
  return Object.freeze({stress});
});
