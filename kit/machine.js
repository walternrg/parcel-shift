// Level roller line. All dynamics are in SI, and event timestamps in ms.
// Each group of mechanically linked rollers is one rotary degree of freedom.
// See docs/MACHINE14.md for assumptions, equations and failure semantics.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftMachine=make();
})(globalThis,function(){
  'use strict';
  const G=9.80665,R=.025,P=.12,M=10,ETA=.82,STOP=1.15,STEP=2;
  const gears=Object.freeze({
    18:Object.freeze({speed:1,torque:1.27}),
    21:Object.freeze({speed:.86,torque:1.48}),
    30:Object.freeze({speed:.60,torque:2.13})
  });
  const defaults=Object.freeze({mass:12,speed:.78,gear:18,mu:.35,resistance:.06,accel:1.2,delay:40,
    length:.60,width:.38,height:.32,jam:false});
  const range={mass:[1,100],speed:[.1,1],mu:[.01,.9],resistance:[.005,.12],accel:[.2,3],delay:[0,500],
    length:[.24,.72],width:[.15,.8],height:[.10,.70]};
  const start=i=>-2.4+1.2*i,eye=i=>start(i)+.8;
  const centers=Array.from({length:40},(_,i)=>(i-19.5)*P);
  const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
  function setup(opts={}){
    if(typeof opts!=='object'||!opts||Array.isArray(opts))throw TypeError('Expected machine settings.');
    const c={...defaults,...opts};
    for(const key of Object.keys(c))if(!Object.hasOwn(defaults,key))throw RangeError('Unknown machine setting.');
    for(const [k,[lo,hi]] of Object.entries(range)){
      if(!Number.isFinite(c[k])||c[k]<lo||c[k]>hi)throw RangeError(k+' outside '+lo+' to '+hi+'.');
    }
    if(!Number.isInteger(c.delay)||!Number.isInteger(c.gear)||!Object.hasOwn(gears,c.gear)||typeof c.jam!=='boolean')
      throw RangeError('Check gear, response time or obstruction.');
    return Object.freeze(c);
  }
  function drive(c){
    const d=gears[c.gear];
    return {speed:Math.min(d.speed,c.speed),torque:d.torque,cap:d.speed,force:d.torque*ETA/R,
      watts:50*ETA,rolling:c.mass*G*c.resistance,grip:c.mass*G*c.mu};
  }
  // Solve vertical force and moment equilibrium at the discrete support points.
  // Equal spring stiffness gives a linear pressure gradient. Remove unloaded
  // supports and solve again. Acceleration is lagged by one integration step.
  function support(b){
    const lo=b.x-b.l/2,hi=b.x+b.l/2;
    let first=Math.max(0,Math.ceil(lo/P+19.5-1e-10)),last=Math.min(39,Math.floor(hi/P+19.5+1e-10));
    const count=last-first+1,p=b.x+(b.offset??0)-b.a*(b.cg??b.h/2)/G,loads=[0,0,0,0];
    const margin=count<2?-1:Math.min(p-centers[first],centers[last]-p);
    if(margin<0)return {count,loads,margin,active:0,direct:false,peak:0,stable:false};
    let peak=0,direct=false,active=0;
    for(;last>=first;){
      const n=last-first+1,mid=(centers[first]+centers[last])/2;
      const slope=n===1?0:(p-mid)*12/(P*P*n*(n*n-1));
      if(1/n+slope*(centers[first]-mid)<0){first++;continue;}
      if(1/n+slope*(centers[last]-mid)<0){last--;continue;}
      for(let k=first;k<=last;k++){
        const normal=b.mass*G*(1/n+slope*(centers[k]-mid));
        if(normal>1e-8){active++;if(k%10===4)direct=true;}
        loads[Math.floor(k/10)]+=normal;
        peak=Math.max(peak,normal);
      }
      break;
    }
    return {count,loads,peak,stable:true,margin,direct,active};
  }
  // Both loads see one controller. Material properties and mass distribution
  // belong to the individual carton. Positive offset points downstream.
  function pairSetup(input={}){
    const check=(x,keys)=>{
      if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!keys.includes(k)))
        throw Error('Check the line settings and the two carton profiles.');
    };
    const common=['gear','speed','accel','delay','jam'];
    check(input,[...common,'torqueFactor','lead','follow']);
    const line=Object.fromEntries(common.map(k=>[k,Object.hasOwn(input,k)?input[k]:defaults[k]]));
    setup(line);
    const {torqueFactor=1}=input;
    if(!Number.isFinite(torqueFactor)||torqueFactor<.5||torqueFactor>1)throw RangeError('Use a torque factor from 0.5 to 1.');
    function carton(source={}){
      const keys=['mass','length','width','height','mu','resistance'];
      check(source,[...keys,'cg','offset']);
      const load=Object.fromEntries(keys.map(k=>[k,Object.hasOwn(source,k)?source[k]:defaults[k]]));
      setup(load);
      const {cg=load.height/2,offset=0}=source;
      if(!Number.isFinite(cg)||!Number.isFinite(offset)||cg<=0||cg>=load.height||Math.abs(offset)>=load.length/2)
        throw RangeError('Place each center of mass strictly inside the carton.');
      return Object.freeze({...load,cg,offset});
    }
    return Object.freeze({...line,torqueFactor,lead:carton(input.lead),follow:carton(input.follow)});
  }
  function simulatePair(input={},step=STEP){
    const pair=pairSetup(input),{lead,follow,torqueFactor,...line}=pair;
    const {cg,offset,...material}=lead;
    return runLine({...line,...material},step,false,pair);
  }
  function simulate(settings={},step=STEP){
    return runLine(settings,step,false);
  }
  // One isolated transfer from rest. The same contacts, drive limits and
  // obstruction apply, but no following load is introduced or commanded.
  function simulateOne(settings={},step=STEP){
    return runLine(settings,step,true);
  }
  function runLine(settings,step,single,pair=null){
    if(step!==1&&step!==2&&step!==4)throw RangeError('Use a 1, 2 or 4 ms step.');
    const c=setup(settings),d=drive(c),dt=step/1000;
    if(pair)d.force*=pair.torqueFactor;
    const profiles=pair?[pair.lead,pair.follow]:single?[c]:[c,c];
    const resistance=profiles.map(x=>x.mass*G*x.resistance);
    const energy={input:0,brake:0,rolling:0,sliding:0,contactGain:0,impact:0,kinetic:0,residual:0};
    let followMargin=Infinity,minSupport=Infinity,leastRollers=Infinity,solverLimitSteps=0;
    const zones=Array.from({length:4},()=>({travel:0,v:0,eye:false,mode:'idle',load:0,force:0}));
    const boxes=profiles.map((q,i)=>({id:i+1,x:-.83-1.2*i,l:q.length,w:q.width,h:q.height,
      mass:q.mass,...(pair?{cg:q.cg,offset:q.offset}:{}),a:0,v:0,rollers:0,peak:0,slip:0}));
    const [a,b]=boxes,events=[],frames=[];
    const front=o=>o.x+o.l/2,tail=o=>o.x-o.l/2;
    let followerOnlyMs=0,ms=0,peakLoad=0,peakNormal=0,peakPower=0,peakForce=0,peakSpeed=0,slip=0,impact=0,
      impulse=0,closest=single?null:Infinity,brakeAt=null,entry=null,blocked=false,dispatched=false,
      at2=null,at3=null,at4=null,released=false,arrived=null,end='',message='',limit='ramp';
    const note=(code,text,stamp=ms)=>events.push({ms:stamp,code,text});
    function stop(code,reason){end=code;message=reason;note(code,reason);}
    function contacts(){
      const s=boxes.map(support);
      for(const [i,z] of zones.entries()){
        z.load=(s[0].loads[i]+(b?s[1].loads[i]:0))/G;
        z.eye=boxes.some(o=>tail(o)<=eye(i)&&front(o)>=eye(i));
        peakLoad=Math.max(peakLoad,z.load);
      }
      boxes.forEach((o,i)=>{
        o.rollers=s[i].active;o.peak=s[i].peak;o.direct=s[i].direct;
        if(pair){
          o.supportMargin=s[i].margin;
          minSupport=Math.min(minSupport,s[i].margin);
          leastRollers=Math.min(leastRollers,s[i].active);
        }
        peakNormal=Math.max(peakNormal,o.peak);
      });
      if(b){
        closest=Math.min(closest,tail(a)-front(b));
        followMargin=Math.min(followMargin,(released?1.2:0)-front(b));
      }
      return s;
    }
    function save(stamp=ms){
      frames.push({ms:stamp,staged:ms===0&&!!end&&end!=='stall',jam:c.jam,boxes:boxes.map(o=>({...o})),zones:zones.map(o=>({...o})),
        limit,slip,impact,impulse,clearance:2.4-front(a),...(pair?{followLimit:released?1.2:0}:{})});
    }
    let supportNow=contacts();
    if(profiles.some(q=>q.mass>50))stop('overload','Start inhibited. A carton exceeds the 50 kg zone limit.');
    else if(profiles.some(q=>q.width>.58))stop('width','Start inhibited. Less than 20 mm total side clearance.');
    else if(profiles.some(q=>q.length<.6))stop('support','Start inhibited. The five-pitch screen requires a 600 mm base.');
    else if(supportNow.some(s=>!s.stable))stop('unstable','Start inhibited. Center of mass is outside the roller supports.');
    else if(peakNormal>350+1e-6||peakLoad>50+1e-6)stop('load','Start inhibited. A static support reaction exceeds the reference limit.');
    else if(profiles.some((q,i)=>q.mu<=q.resistance||d.force<=resistance[i]))stop('stall','Start inhibited. Available traction cannot overcome rolling resistance.');
    if(!end){
      if(c.speed>d.cap)note('cap','Speed request limited to '+d.cap.toFixed(2)+' m/s by gearing.');
      note('start','Lead carton released from zone 2.');
    }else{
      limit='inhibited';zones.forEach(z=>z.mode='fault');
      if(end!=='stall'){
        zones.forEach(z=>{z.load=0;z.eye=false;});
        boxes.forEach(o=>{o.rollers=0;o.peak=0;o.direct=false;});
        peakNormal=peakLoad=0;message+=' Staged beside the line.';
        events.at(-1).text=message;
      }
    }
    save();
    const quiet=o=>o.v<1e-5;
    for(ms=step;!end&&ms<=60000;ms+=step){
      // Controller reads the previous completed sample. Downstream drives
      // start before contact. The follower may advance one zone at a time.
      const now=ms-step;
      const signal=(code,text)=>{
        note(code,text,now);
        if(frames.at(-1).ms!==now)save(now);
        else if(pair)frames.at(-1).followLimit=released?1.2:0;
      };
      if(b&&!dispatched&&tail(a)>=.04){dispatched=true;signal('follow','Zone 2 clear. Second carton released.');}
      if(b&&!released&&tail(a)>1.24){released=true;signal('clear','Zone 3 clear. Second carton can advance.');}
      if(entry===null&&front(a)>=eye(2)){entry=now;signal('eye3','Lead carton breaks beam 3.');}
      if(at4===null&&front(a)>=eye(3)){at4=now;signal('eye4','Beam 4 requests a stop.');}
      if(dispatched&&at2===null&&front(b)>=eye(1)){at2=now;if(!released)signal('wait','Second carton waits for zone 3.');}
      if(b&&at3===null&&front(b)>=eye(2)){at3=now;signal('brake3','Beam 3 requests the final stop.');}
      if(!blocked&&entry!==null&&tail(a)<=eye(2)&&now-entry>=1000*(a.l/d.speed+.9)){
        blocked=true;signal('beamTimeout','Beam 3 remains covered. Stop all drives.');
      }
      const brakeA=at4!==null&&now-at4>=c.delay;
      if(brakeA&&brakeAt===null){brakeAt=front(a);signal('brake','Zone 4 begins braking.');}
      const brakeB=(!released&&at2!==null&&now-at2>=c.delay)||(at3!==null&&now-at3>=c.delay);
      // In isolation the first zone stays idle. Release zones 2 and 3
      // once the tail has cleared each seam by the same 40 mm buffer.
      const command=single?[false,tail(a)<.04,tail(a)<=1.24,entry!==null&&!brakeA]:
        [dispatched&&tail(b)<-1.16&&!brakeB,!dispatched||(!brakeB&&tail(b)<.04),
          !released||!brakeB,entry!==null&&!brakeA];
      const old=boxes.map(o=>o.v),joints=[],motors=[];
      for(const [i,z] of zones.entries()){
        const run=!blocked&&command[i];
        const goal=run?d.speed:0;
        const target=z.v+clamp(goal-z.v,-c.accel*dt,c.accel*dt);
        const cap=Math.min(d.force,d.watts/Math.max(z.v,target,1e-6));
        motors.push({z,run,target,cap,J:0,old:z.v});
        for(let k=0;k<boxes.length;k++){
          const N=supportNow[k].loads[i];
          if(N>0)joints.push({z,o:boxes[k],relative:z.v-boxes[k].v,bound:profiles[k].mu*N*dt,J:0});
        }
      }
      // Projected impulse solver. The torque servo, Coulomb contact and
      // resistance act simultaneously. Clamping total impulse per step
      // prevents repeated iterations from inventing extra traction.
      const drag=single?[0]:[0,0];
      for(let iteration=0;iteration<128;iteration++){
        let delta=0;
        for(const m of motors){
          const J=clamp(m.J+(m.target-m.z.v)*M,-m.cap*dt,m.cap*dt);
          const change=J-m.J;m.J=J;m.z.v+=change/M;
          delta=Math.max(delta,Math.abs(change));
        }
        for(const joint of joints){
          const {z,o,bound}=joint;
          const J=clamp(joint.J+(z.v-o.v)/(1/M+1/o.mass),-bound,bound);
          const change=J-joint.J;joint.J=J;
          z.v-=change/M;o.v+=change/o.mass;
          delta=Math.max(delta,Math.abs(change));
        }
        for(let k=0;k<boxes.length;k++){
          const o=boxes[k],J=clamp(drag[k]+o.v*o.mass,0,resistance[k]*dt);
          const change=J-drag[k];o.v-=change/o.mass;drag[k]=J;
          delta=Math.max(delta,Math.abs(change));
          if(c.jam&&front(o)>=STOP-1e-10)o.v=0;
        }
        if(delta<1e-10)break;
        if(iteration===127)solverLimitSteps++;
      }
      for(const m of motors){
        const z=m.z;z.v=Math.max(0,z.v);
        if(pair){
          const work=m.J*(m.old+z.v)/2;
          if(work>=0)energy.input+=work;else energy.brake-=work;
        }
        z.force=m.J/dt;z.travel+=(m.old+z.v)*dt/2;
        z.mode=blocked?'fault':m.run?'run':z.v>.0001?'brake':z.load>.01?'hold':'idle';
        peakForce=Math.max(peakForce,Math.abs(z.force));
        peakPower=Math.max(peakPower,Math.max(0,z.force)*(z.v+m.old)/2);
      }
      const diff=boxes.map(o=>Math.max(0,...joints.filter(j=>j.o===o).map(j=>Math.abs(j.z.v-o.v))));
      for(let k=0;k<boxes.length;k++){
        const o=boxes[k];o.v=Math.max(0,o.v);
        if(pair)energy.rolling+=drag[k]*(old[k]+o.v)/2;
        o.slip=diff[k]<.0001?0:diff[k];slip+=o.slip*dt;
        o.a=(o.v-old[k])/dt;o.x+=(old[k]+o.v)*dt/2;
        peakSpeed=Math.max(peakSpeed,o.v);
      }
      if(pair){
        for(const j of joints){
          const loss=j.J*(j.relative+j.z.v-j.o.v)/2;
          if(loss>=0)energy.sliding+=loss;else energy.contactGain-=loss;
        }
      }
      if(c.jam&&front(a)>=STOP){
        if(!impact){impact=.5*a.mass*a.v*a.v;energy.impact+=impact;impulse=a.mass*a.v;note('impact','Carton hits the obstruction in zone 3.');}
        a.x=STOP-a.l/2;a.v=0;a.a=0;
      }
      if(b&&front(b)>=tail(a)){
        const overlap=front(b)-tail(a),prior=(a.mass*a.v*a.v+b.mass*b.v*b.v)/2;
        if(c.jam&&front(a)>=STOP-1e-9){b.x-=overlap;b.v=0;}
        else{
          a.x+=overlap*b.mass/(a.mass+b.mass);b.x-=overlap*a.mass/(a.mass+b.mass);
          a.v=b.v=(a.mass*a.v+b.mass*b.v)/(a.mass+b.mass);
        }
        energy.impact+=prior-(a.mass*a.v*a.v+b.mass*b.v*b.v)/2;
        a.a=b.a=0;stop('collision','Cartons made contact. Accumulation failed.');
      }
      supportNow=contacts();
      if(!a.direct&&!quiet(a))followerOnlyMs+=step;
      limit=blocked?'interlock':impact?'obstruction':diff.some(x=>x>.001)?'slip':
        motors.some(m=>Math.abs(m.J)>=m.cap*dt*.999)?'torque':
        zones.some(z=>z.mode==='brake')?'braking':zones.some(z=>z.mode==='run'&&z.v<d.speed-.001)?'ramp':'speed';
      if(!end){
        if(front(a)>=2.4||(b&&(front(b)>=1.2||(!released&&front(b)>=0))))
          stop('overrun','A carton crossed its reserved boundary before stopping.');
        else if(peakLoad>50+1e-6||peakNormal>350+1e-6)stop('load','A support load exceeded the reference limit.');
        else if(supportNow.some(s=>!s.stable))stop('unstable','The support polygon no longer contains the load resultant.');
        else if(blocked&&zones.every(quiet)&&boxes.every(quiet))stop('blocked','Beam 3 timeout. Line stopped for inspection.');
        else if(brakeA&&quiet(a)&&arrived===null){arrived=ms;note('park','Lead carton stopped in zone 4.');}
        else if(b&&arrived!==null&&at3!==null&&quiet(b)&&zones.every(quiet)){
          limit='hold';stop('complete','Both cartons stopped inside their assigned zones.');
        }
        if(single&&!end&&arrived!==null&&quiet(a)&&zones.every(quiet)){
          limit='hold';stop('complete','Carton stopped in zone 4.');
        }
      }
      if(!end&&ms>=60000)stop('timeout','Cycle incomplete at the 60 s observation limit.');
      if(ms%8===0||end||events.at(-1)?.ms===ms)save();
    }
    const duration=frames.at(-1).ms;
    const summary={end,message,duration,arrived,followerOnlyMs,peakSpeed,peakLoad,peakNormal,peakPower,peakForce,impact,impulse,
      slip,closest,margin:2.4-front(a),stopping:at4===null?null:front(a)-eye(3),braking:brakeAt===null?null:front(a)-brakeAt};
    if(pair){
      energy.kinetic=(zones.reduce((n,z)=>n+M*z.v*z.v,0)+boxes.reduce((n,o)=>n+o.mass*o.v*o.v,0))/2;
      energy.residual=energy.input-energy.brake-energy.rolling-energy.sliding-energy.impact-energy.kinetic;
      const staged=frames[0].staged;
      Object.assign(summary,{energy,solverLimitSteps,followMargin:staged?null:followMargin,
        minSupport:staged?null:minSupport,leastRollers:staged?0:leastRollers});
    }
    function sample(t){
      if(!Number.isFinite(t))throw RangeError('Expected a finite sample time.');
      let lo=0,hi=frames.length;
      while(lo+1<hi){const i=(lo+hi)>>1;if(frames[i].ms<=t)lo=i;else hi=i;}
      return frames[lo];
    }
    return {config:c,...(pair?{pair,stepMs:step}:{}),drive:d,summary,events,frames,sample};
  }
  return Object.freeze({simulate,simulateOne,simulatePair,pairSetup,setup,drive,defaults,gears,support});
});
