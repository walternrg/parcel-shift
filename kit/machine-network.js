// A timing sensitivity study on a fresh synthetic network. Never assume
// that a stopped or unstable machine can supply a steady conveyor speed.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./machine.js'),require('./international.js'),require('./recovery.js'),require('./incident.js'));
  else root.ShiftMachineNetwork=make(root.ShiftMachine,root.ShiftInternational,root.ShiftRecovery,root.ShiftIncident);
})(globalThis,function(M,I,R,A){
  'use strict';
  function compare(settings){
    const {config,summary,frames,sample}=M.simulate(settings);
    if(summary.end!=='complete'||!summary.arrived)return {available:false,reason:summary.message};
    const distance=sample(summary.arrived).boxes[0].x-frames[0].boxes[0].x;
    const speed=distance*1000/summary.arrived;
    if(speed<.2||speed>5)return {available:false,reason:'Transfer speed is outside the network model’s range.'};
    const net=I.demo(),baseline=R.run(net,I.settings());
    const trial=I.demo(),project=trial.hubs.find(h=>h.id==='MAD').project;
    const prior=project.speed;project.speed=speed;
    const run=R.run(trial,I.settings());
    const late=r=>-A.explain(r,'extra',764).before.margin;
    const rows=run.plans.map(plan=>{
      const original=baseline.plans.find(p=>p.id===plan.id);
      const onTime=new Set(original.result.parcels.filter(p=>p.status==='onTime').map(p=>p.id));
      const gained=[],lost=[];
      for(const p of plan.result.parcels){
        if(p.status==='onTime'&&!onTime.has(p.id))gained.push(p.id);
        if(p.status!=='onTime'&&onTime.has(p.id))lost.push(p.id);
      }
      return {id:plan.id,label:plan.label,before:original.onTime,after:plan.onTime,gained,lost};
    });
    return {available:true,config,distance,elapsed:summary.arrived,prior,speed,offered:run.best.offered,
      lateBefore:late(baseline),lateAfter:late(run),rows};
  }
  return Object.freeze({compare});
});
