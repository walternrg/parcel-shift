// The offline page creates a dedicated local worker. Accept source inputs
// only. A saved report cannot supply an operating speed or skip a check.
'use strict';
self.onmessage=async({data})=>{
  try{
    const {physics,plan,unloader,receiver,policy}=data.settings;
    const a=ShiftCellInput.validate(data.first),b=ShiftCellInput.validate(data.second);
    const p=ShiftTransfer.normalize(plan),u=ShiftUnload.normalize(unloader);
    ShiftReceiver.normalize(receiver,p,u);ShiftSolve.normalize(policy);
    self.postMessage({progress:{phase:'physics'}});
    const source=ShiftPhysics.run(ShiftPhysics.normalize(physics));
    const cell=ShiftTransfer.study(source,p,a,b);
    const model=ShiftReceiver.setup(source,cell,u,receiver);
    if(model.status!=='ready'){
      self.postMessage({error:'The mechanical checks failed. Review the loads, roller and lift before screening plans.'});return;
    }
    const it=ShiftSolve.study(model,policy,a,b);
    for(;;){
      const part=it.next();
      if(!part.done){self.postMessage({progress:part.value});continue;}
      let result=part.value;
      if(self.crypto?.subtle){
        const digest=async days=>{
          const bytes=new TextEncoder().encode(ShiftCellInput.csv(days));
          const hash=new Uint8Array(await self.crypto.subtle.digest('SHA-256',bytes));
          return Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
        };
        result={...result,manifests:{screen:await digest(a),holdout:await digest(b)}};
      }
      self.postMessage({result});return;
    }
  }catch(e){self.postMessage({error:e.message||'The search could not run. Check your shift inputs.'});}
};
