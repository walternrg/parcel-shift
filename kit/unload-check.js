// Independent motion audit. A quintic with prescribed position and zero
// velocity and acceleration at both ends has six Bézier control points.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftUnloadCheck=make();
})(globalThis,function(){
  'use strict';
  const steps=1024;
  const failed=name=>({ok:false,checks:[{name,actual:0,expected:1,unit:'',ok:false}]});
  function check(input){
    try{return audit(input);}catch{return failed('Readable motion samples');}
  }
  function audit({distance,seconds,speed,accel,jerk,move}){
    if(![distance,seconds,speed,accel,jerk].every(n=>Number.isFinite(n)&&n>0)||typeof move!=='function')
      return failed('Finite positive motion parameters');
    const controls=[[0,0,0,distance,distance,distance]],work=new Float64Array(6);
    for(let k=1;k<=3;k++){
      const prev=controls[k-1],degree=prev.length-1;
      controls.push(prev.slice(1).map((v,i)=>(v-prev[i])*degree/seconds));
    }
    // de Casteljau evaluation avoids the production power-series coefficients.
    function reference(k,u){
      const c=controls[k];
      work.set(c);
      for(let n=c.length-1;n>0;n--)for(let j=0;j<n;j++)work[j]=(1-u)*work[j]+u*work[j+1];
      return work[0];
    }

    const errors=[0,0,0,0],ends=[],sums=[[0,0,0],[0,0,0]],dt=seconds/steps;
    let vmax=0,amax=0,jmax=0,previous=0,left=0,right=0,peak=-1;
    function integrate(half,weight,v,a){
      const s=sums[half],w=weight*dt/3;
      s[0]+=w*v;s[1]+=w*a;s[2]+=w*v*a;
    }
    for(let i=0;i<=steps;i++){
      const u=i/steps,{x,v,a,j}=move(u);
      if(!Number.isFinite(x)||!Number.isFinite(v)||!Number.isFinite(a)||!Number.isFinite(j))
        return failed('Finite motion samples');
      errors[0]=Math.max(errors[0],Math.abs(x-reference(0,u)));
      errors[1]=Math.max(errors[1],Math.abs(v-reference(1,u)));
      errors[2]=Math.max(errors[2],Math.abs(a-reference(2,u)));
      errors[3]=Math.max(errors[3],Math.abs(j-reference(3,u)));
      vmax=Math.max(vmax,Math.abs(v));jmax=Math.max(jmax,Math.abs(j));
      const magnitude=Math.abs(a);
      if(magnitude>amax){peak=i;left=previous;amax=magnitude;}
      else if(i===peak+1)right=magnitude;
      previous=magnitude;
      // Simpson integration on both halves shares the midpoint endpoint.
      const end=i===0||i===steps/2||i===steps,weight=end?1:i%2?4:2;
      if(end)ends.push({x,v,a});
      if(i<=steps/2)integrate(0,weight,v,a);
      if(i>=steps/2)integrate(1,weight,v,a);
    }
    // The acceleration maximum usually falls between ticks. Use a local
    // three-point parabola, independent of the analytic extremum.
    const curvature=2*amax-left-right;
    if(peak>0&&peak<steps&&curvature>0)amax+=(right-left)**2/(8*curvature);

    const checks=[],names=['Position','Velocity','Acceleration','Jerk'],units=['m','m/s','m/s²','m/s³'];
    function compare(name,actual,expected,unit,scale){
      const ok=Number.isFinite(actual)&&Number.isFinite(expected)&&Number.isFinite(scale)&&scale>0&&
        Math.abs(actual-expected)<=1e-8*scale;
      checks.push({name,actual,expected,unit,ok});
    }
    const scales=controls.map(c=>Math.max(...c.map(Math.abs)));
    errors.forEach((e,i)=>compare(names[i]+' · max profile error',e,0,units[i],scales[i]));
    const [start,mid,end]=ends;
    compare('Endpoint position error',Math.max(Math.abs(start.x),Math.abs(end.x-distance)),0,units[0],scales[0]);
    compare('Endpoint speed',Math.max(Math.abs(start.v),Math.abs(end.v)),0,units[1],scales[1]);
    compare('Endpoint acceleration',Math.max(Math.abs(start.a),Math.abs(end.a)),0,units[2],scales[2]);
    compare('Peak speed',vmax,speed,units[1],scales[1]);
    compare('Peak acceleration',amax,accel,units[2],scales[2]);
    compare('Peak jerk',jmax,jerk,units[3],scales[3]);
    for(const [i,label] of ['Accelerating','Braking'].entries()){
      const from=ends[i],to=ends[i+1],[dx,dv,workPerKg]=sums[i];
      compare(label+' · travel',dx,to.x-from.x,units[0],distance);
      compare(label+' · speed change',dv,to.v-from.v,units[1],scales[1]);
      compare(label+' · work per mass',workPerKg,(to.v**2-from.v**2)/2,'J/kg',mid.v**2/2);
    }
    if(checks.some(c=>!Number.isFinite(c.actual)||!Number.isFinite(c.expected)))return failed('Finite motion calculations');
    return {ok:checks.every(c=>c.ok),checks};
  }
  return Object.freeze({check});
});
