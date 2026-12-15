// Equation checks against the production roller simulation. No field observations.
// The first three targets are printed in Interroll, DC Platform USA, p. 75.
// https://www.interroll.com/fileadmin/Downloads/Catalogs/RollerDrive_and_Controls/DC_Platform_USA.pdf#page=75
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./machine.js'));
  else root.ShiftPhysicsCheck=make(root.ShiftMachine);
})(globalThis,function(M){
  'use strict';
  function reference(step=2){
    const checks=[];
    function compare(name,actual,expected,tolerance,unit,printed=false){
      const ok=Number.isFinite(actual)&&Math.abs(actual-expected)<=tolerance&&
        (!printed||Math.round(actual*10)===Math.round(expected*10));
      checks.push({name,actual,expected,tolerance,unit,ok});
    }

    // Published steady-state example uses 9.81 m/s² and reports one
    // decimal place. Read the actual drive effort once the load is at
    // cruise in a single zone. Resistance and traction are distinct.
    const g=9.80665,radius=.025;
    const load={mass:30,resistance:.04,mu:.35,gear:18,speed:.5,accel:1.2};
    const line=M.simulate(load,step),zone=line.sample(1000).zones[1];
    compare('Interroll · rolling force',zone.force,11.8,.05,'N',true);
    compare('Interroll · roller torque',zone.force*radius,.3,.05,'N·m',true);
    compare('Interroll · mechanical power',zone.force*zone.v,5.9,.05,'W',true);
    compare('Cruise speed',zone.v,load.speed,1e-7,'m/s');
    compare('Rolling force at standard gravity',line.drive.rolling,load.mass*g*load.resistance,1e-7,'N');

    // At 96 ms all three loads are still entirely on their initial
    // zone. This instant is saved at every supported integration step.
    const t=.096,light={...load,mass:12,speed:.78,resistance:.06,jam:true};
    const slick={...light,jam:false,mu:.07,resistance:.025,speed:1,accel:2};
    const ramp=M.simulate(light,step),slip=M.simulate(slick,step);
    // The 18:1 drive is torque limited at startup. The roller inertia
    // contributes 10 kg of equivalent mass, with no slip in this case.
    const force=1.27*.82/radius;
    const torqueAccel=(force-load.mass*g*load.resistance)/(10+load.mass);
    const gripAccel=g*(slick.mu-slick.resistance);
    for(const [name,run,a] of [['Torque limit',line,torqueAccel],['Ramp limit',ramp,light.accel],['Grip limit',slip,gripAccel]]){
      const box=run.sample(96).boxes[0];
      compare(name+' · speed',box.v,a*t,1e-7,'m/s');
      compare(name+' · travel',box.x-run.sample(0).boxes[0].x,a*t*t/2,1e-7,'m');
    }
    compare('Slip speed',slip.sample(96).boxes[0].slip,(slick.accel-gripAccel)*t,1e-7,'m/s');

    // The final brake ramp can end within a time step. The trapezoid
    // extending to the next tick adds at most a*dt²/8 in distance.
    compare('Brake travel',line.summary.braking,load.speed**2/(2*load.accel),
      load.accel*(step/1000)**2/8+1e-7,'m');
    compare('Rigid stop · impulse',ramp.summary.impulse,light.mass*light.speed,1e-7,'N·s');
    compare('Rigid stop · incident energy',ramp.summary.impact,light.mass*light.speed**2/2,1e-7,'J');

    // Isolated statics fixture, separate from the minimum-length
    // induction check. Two axes 120 mm apart straddle a zone seam.
    // Vertical balance gives N1+N2=mg. Moment balance shifts ma(h/2)/L
    // onto the trailing roller during acceleration.
    const body={x:0,l:.24,h:.4,a:1.2,mass:25};
    const {loads}=M.support(body),weight=body.mass*g;
    compare('Vertical reactions',loads.reduce((sum,n)=>sum+n,0),weight,1e-7,'N');
    compare('Trailing roller reaction',loads[1],weight/2+body.mass*body.a*(body.h/2)/.12,1e-7,'N');
    return {ok:checks.every(c=>c.ok),checks};
  }
  return Object.freeze({reference});
});
