// One straight, level cart leg, from rest to rest. SI except clock values (ms).
// See docs/CART-MOTION16.md for the force balance and the exact power integral.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftCartMotion=make();
})(globalThis,function(){
  'use strict';
  const G=9.80665,limit=86400;
  const defaults=Object.freeze({distance:12,tare:35,speed:1.35,accel:.8,force:95,power:100,brake:110,resistance:.025});
  const ranges={distance:[3,40],tare:[5,300],speed:[.1,2.5],accel:[.1,3],
    force:[1,500],power:[1,1000],brake:[1,500],resistance:[0,.15]};
  for(const r of Object.values(ranges))Object.freeze(r);
  Object.freeze(ranges);
  const keys=Object.keys(defaults);
  function normalize(p={}){
    if(!p||typeof p!=='object'||Array.isArray(p))throw TypeError('Expected cart settings.');
    const c={};
    for(const k of keys){
      const n=Object.hasOwn(p,k)?p[k]:defaults[k],[lo,hi]=ranges[k];
      if(!Number.isFinite(n)||n<lo||n>hi)throw RangeError(k+' outside '+lo+' to '+hi+'.');
      c[k]=n;
    }
    return Object.freeze(c);
  }

  // Series near zero for integral moments of 1-exp(-q). Direct subtraction
  // loses precision at low drag, including the frictionless reference case.
  const first=[],second=[];
  for(let i=0,fact=2;i<=11;i++){
    first.push(1/fact);
    fact*=i+3;
    second.push((2**(i+2)-2)/fact);
  }
  function series(coeff,q){
    let v=coeff.at(-1);
    for(let i=coeff.length-2;i>=0;i--)v=coeff[i]-q*v;
    return v;
  }

  // On the power-limited part of the leg dt/du = v/k. The speed then
  // follows a linear ODE in u. Its first two moments give time and distance.
  function ramp(u,k,a,r){
    const q=r*u/k,d=-Math.expm1(-q),w=a*u;
    const i1=q<.1?series(first,q):(q-d)/(q*q);
    const i2=q<.1?series(second,q):(q-d-d*d/2)/(q*q*q);
    return {v:k+w*(q===0?1:d/q),t:u*(1+w*i1/k),x:u*(k+w*(2*i1+w*i2/k))};
  }

  function run(settings,payloadKg=0){
    const p=normalize(settings);
    if(!Number.isFinite(payloadKg)||payloadKg<0||payloadKg>2000000)throw RangeError('Invalid cart payload.');
    const mass=p.tare+payloadKg,rolling=mass*G*p.resistance;
    const D=p.distance,F=Math.min(p.force,rolling+p.accel*mass);
    const a=(F-rolling)/mass,b=Math.min(p.accel,(p.brake+rolling)/mass);
    const halt=x=>({x,v:0,a:0,force:0});
    function failed(reason){
      return {ok:false,reason,duration:null,mass,rolling,peakSpeed:0,peakForce:0,peakPower:0,workJ:0,brakeJ:0,
        sample(ms){if(!Number.isFinite(ms))throw RangeError('Expected a finite clock.');return halt(0);}};
    }
    if(a<=0)return failed('stall');
    if(a*limit*limit/2<D)return failed('timeout');

    // First try a triangular or trapezoidal velocity profile. Stop the
    // constant-force part as soon as the drive reaches its power ceiling.
    const ideal=Math.min(p.speed,Math.sqrt(2*D/(1/a+1/b)));
    const k=Math.min(ideal,p.power/F),t1=k/a,x1=k*t1/2,r=rolling/mass;
    let V=k,xTop=x1,tTop=t1,uTop=0;
    if(k<ideal){
      // Because v>=k, each unit of u covers at least k metres. A speed
      // ceiling below the drag equilibrium can provide a tighter bound.
      let lo=0,hi=(D-x1)/k;
      const gap=(p.speed-k)*r/(a*k);
      if(gap<1)hi=Math.min(hi,(p.speed-k)/a*(gap===0?1:-Math.log1p(-gap)/gap));
      const room=z=>x1+z.x+z.v*z.v/(2*b)<=D;
      let top=ramp(hi,k,a,r);
      if(!room(top)){
        for(let j=0;j<56;j++){
          const mid=(lo+hi)/2;
          if(room(ramp(mid,k,a,r)))lo=mid;else hi=mid;
        }
        hi=lo;top=ramp(hi,k,a,r);
      }
      uTop=hi;V=Math.min(p.speed,top.v);xTop+=top.x;tTop+=top.t;
    }
    const braking=V*V/(2*b),brakeForce=rolling-mass*b;
    const tBrake=tTop+Math.max(0,D-xTop-braking)/V,T=tBrake+V/b;
    if(!Number.isFinite(T)||T>limit)return failed('timeout');
    // Preserve the continuous trajectory and spend the fractional remainder
    // of the last millisecond stationary at the destination.
    const duration=Math.ceil(T*1000);
    const brakeJ=Math.max(0,-brakeForce)*braking;
    function sample(ms){
      if(!Number.isFinite(ms))throw RangeError('Expected a finite clock.');
      if(ms<0)return halt(0);
      const t=ms/1000;
      if(ms>=duration||t>=T)return halt(D);
      if(t<t1)return {x:a*t*t/2,v:a*t,a,force:F};
      if(t<tTop){
        let lo=0,hi=uTop;
        for(let j=0;j<52;j++){
          const mid=(lo+hi)/2;
          if(ramp(mid,k,a,r).t<t-t1)lo=mid;else hi=mid;
        }
        const z=ramp((lo+hi)/2,k,a,r),force=Math.min(F,p.power/z.v);
        return {x:x1+z.x,v:z.v,a:(force-rolling)/mass,force};
      }
      if(t<tBrake)return {x:xTop+(t-tTop)*V,v:V,a:0,force:rolling};
      const left=T-t;
      return {x:D-b*left*left/2,v:b*left,a:-b,force:brakeForce};
    }
    return {ok:true,reason:'',duration,mass,rolling,peakSpeed:V,peakForce:Math.max(F,Math.abs(brakeForce)),
      peakPower:Math.min(p.power,F*V),workJ:rolling*D+brakeJ,brakeJ,sample};
  }
  return Object.freeze({defaults,ranges,normalize,run});
});
