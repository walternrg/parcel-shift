// Offline worker. No network or storage access is needed.
'use strict';
self.onmessage=({data})=>{
  try{
    const it=ShiftContinuity.study(data.settings,...data.groups);
    let last='';
    for(;;){
      const part=it.next();
      if(part.done){self.postMessage({result:part.value});return;}
      const p=part.value,key=p.phase+'/'+p.shift;
      if(key!==last||p.checks%20===0){self.postMessage({progress:p});last=key;}
    }
  }catch(e){self.postMessage({error:e.message});}
};
