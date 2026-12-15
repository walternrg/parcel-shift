// Offline worker. No network or storage access is needed.
'use strict';
self.onmessage=({data})=>{
  try{
    if(!Array.isArray(data.groups)||data.groups.length<1||data.groups.length>2)throw Error('Supply one or two shift samples.');
    const engine=data.kind==='appointment'?ShiftAppointment:ShiftContinuity;
    const it=engine.study(data.settings,...data.groups);
    let last='';
    for(;;){
      const part=it.next();
      if(part.done){self.postMessage({result:part.value});return;}
      const p=part.value,key=[p.phase,p.lead,p.shift].join('/');
      if(key!==last||p.checks%20===0){self.postMessage({progress:p});last=key;}
    }
  }catch(e){self.postMessage({error:e.message});}
};
