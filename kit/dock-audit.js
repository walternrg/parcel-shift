// Read-only screening of the illustrated conveyor runs in a ShiftDock clip.
// The network clock, vehicle loading animation and playback rate stay separate.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftDockAudit=make();
})(globalThis,function(){
  'use strict';
  const gravity=9.80665;
  // Each end of dock.js glide() uses 16% of a run to change speed.
  // The tests differentiate sampled poses to check this independently.
  const ramp=.16;
  const within=(n,limit)=>n<=limit||n-limit<=8*Number.EPSILON*Math.max(n,limit);

  function measure(run,{speed,accel,mu,effectiveAccel}){
    const meters=Math.abs(run.to-run.from),seconds=(run.b-run.a)/1000;
    const peakSpeed=meters/((1-ramp)*seconds);
    const peakAccel=peakSpeed/(ramp*seconds),requiredMu=peakAccel/gravity;

    // Fastest possible rest-to-rest run under these limits. A short run
    // reverses acceleration before the speed cap. A long one cruises.
    const turnSpeed=Math.sqrt(meters)*Math.sqrt(effectiveAccel);
    const minSeconds=turnSpeed<=speed?2*Math.sqrt(meters)/Math.sqrt(effectiveAccel):
      meters/speed+speed/effectiveAccel;
    if(![meters,seconds,peakSpeed,peakAccel,requiredMu,minSeconds].every(Number.isFinite))
      throw RangeError('Dock audit calculation exceeds numeric range.');
    const speedOK=within(peakSpeed,speed),accelOK=within(peakAccel,accel);
    const gripOK=within(requiredMu,mu),windowOK=within(minSeconds,seconds);
    return {label:run.label,meters,seconds,peakSpeed,peakAccel,requiredMu,minSeconds,
      speedOK,accelOK,gripOK,profileOK:speedOK&&accelOK&&gripOK,windowOK,
      extraSeconds:windowOK?0:minSeconds-seconds};
  }

  function audit(clip,options){
    const {speed,accel,mu}=options||{};
    for(const [name,value] of Object.entries({speed,accel,mu})){
      if(!(Number.isFinite(value)&&value>0))throw RangeError(name+' must be a positive finite number.');
    }
    const limits={speed,accel,mu,effectiveAccel:Math.min(accel,mu*gravity)};
    const unknown=status=>({status,limits,runs:[],profileOK:null,windowOK:null,extraSeconds:null});
    if(!clip)return unknown('absent');
    const {start,end,ready,runs:source}=clip;
    const time=Number.isSafeInteger;
    if(!time(start)||!time(end)||end<start||typeof clip.sample!=='function'||!Array.isArray(source))
      return unknown('invalid');
    if(source.some(r=>!r))return unknown('invalid');
    if(!clip.sample(start)?.present)return unknown('absent');
    // The number of displayed stops and their geometry can change when
    // the trace is truncated. Avoid reporting the surviving prefix as a pass.
    if(ready==null||ready>end)return unknown('incomplete');
    if(!time(ready)||ready<start)return unknown('invalid');
    if(!source.length)return unknown('empty');
    let last=start,x;
    for(const r of source){
      if(!time(r.a)||!time(r.b)||r.a<last||r.a>=r.b||r.b>ready||
        !Number.isFinite(r.from)||!Number.isFinite(r.to)||(x!=null&&r.from!==x)||
        typeof r.label!=='string'||!r.label.length)return unknown('invalid');
      last=r.b;x=r.to;
    }
    // A sink issues its handoff at the instant the last run arrives.
    if(last!==ready)return unknown('incomplete');
    const runs=source.map(r=>measure(r,limits));
    const extraSeconds=runs.reduce((n,r)=>n+r.extraSeconds,0);
    if(!Number.isFinite(extraSeconds))throw RangeError('Dock audit total exceeds numeric range.');
    return {status:'complete',limits,runs,profileOK:runs.every(r=>r.profileOK),
      windowOK:runs.every(r=>r.windowOK),extraSeconds};
  }
  return Object.freeze({audit});
});
