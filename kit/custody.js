/* Reconcile one manifest against an append-only observation stream.
 * Receipt order is retained. The decision for each body follows event time. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftCustody=make();
})(globalThis,function(){
  'use strict';
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  const common=['id','parcel','body','device','at','type'];
  const fields={
    capture:['grams','photo'],authorize:['route'],apply:['route','revision'],
    verify:['label','revision','route'],outlet:['label','revision','route'],
    print:['revision'],reset:['after'],revoke:[]
  };
  Object.values(fields).forEach(Object.freeze);
  Object.freeze(fields);
  const record=(obj,keys,where)=>{
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||
       Object.keys(obj).length!==keys.length||keys.some(k=>!own(obj,k)))
      throw Error(where+' requires exactly '+keys.join(', ')+'.');
  };
  function alias(x,where) {
    if(typeof x!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(x))
      throw Error(where+' needs an anonymous code of 1–32 letters, digits, underscores or hyphens. Start with a letter or digit.');
    return x;
  }
  function integer(x,lo,hi,where){
    if(!Number.isSafeInteger(x)||x<lo||x>hi)throw RangeError(where+' needs an integer from '+lo+' to '+hi+'.');
    return x;
  }
  const elapsed=(x,w)=>integer(x,0,2592000000,w);
  function normalize(raw){
    record(raw,['version','parcels','events'],'Manifest');
    if(raw.version!==1)throw Error('Use manifest version 1.');
    if(!Array.isArray(raw.parcels)||!raw.parcels.length||raw.parcels.length>100000)
      throw RangeError('Supply 1–100,000 expected parcels.');
    if(!Array.isArray(raw.events)||raw.events.length>600000)
      throw RangeError('Supply an array of up to 600,000 observations.');
    const ids=new Set(),bodies=new Set();
    const parcels=Array.from(raw.parcels,(p,i)=>{
      const w='Parcel row '+(i+1);
      record(p,['id','body','route','due'],w);
      const id=alias(p.id,w+' ID'),body=alias(p.body,w+' body');
      if(ids.has(id)||bodies.has(body))throw Error(w+' reuses a parcel ID or body.');
      ids.add(id);bodies.add(body);
      return {id,body,route:alias(p.route,w+' route'),due:elapsed(p.due,w+' deadline')};
    });
    const events=Array.from(raw.events,(e,i)=>{
      const w='Event row '+(i+1);
      if(typeof e?.type!=='string'||!own(fields,e.type))throw Error(w+' needs a supported observation type.');
      const keys=common.concat(fields[e.type]);
      record(e,keys,w);
      const copy={};
      for(const k of keys){
        const v=e[k];
        if(k==='at')copy[k]=elapsed(v,w+' time');
        else if(k==='revision'||k==='grams')copy[k]=integer(v,1,k==='grams'?10000000:1000000,w+' '+k);
        else copy[k]=alias(v,w+' '+k);
      }
      if(!ids.has(e.parcel))throw Error(w+' names a parcel outside the manifest.');
      return copy;
    });
    return {version:1,parcels,events};
  }

  const nextText={
    capture:'Awaiting weight and photo',authorize:'Awaiting route authorization',apply:'Awaiting label application',
    verify:'Awaiting an independent read',outlet:'Awaiting an outlet observation'
  };
  // Neither a repeated print nor a later successful scan clears a failed check.
  // Reset starts a new attempt after a recorded physical inspection.
  function decide(p,records,lock){
    let stage='capture',reasonCode='pending',reason=nextText.capture,status='pending',completedAt=null;
    let revision=0,high=0,applicator=null,reader=null,failure=null,failureDevice=null,reworks=0;
    let previous=-1,photos;
    // Keep an original's prior captures even after an inspection reset.
    const mark=(row,action,detail)=>{row.action=action;row.detail=detail;};
    const hold=(row,code,detail)=>{
      status='held';stage='review';completedAt=null;reasonCode=code;reason=detail;
      failure=row.id;failureDevice=row.device;
      mark(row,'held',detail);
    };
    function advance(row,next,detail) {
      stage=next;reason=nextText[next];reasonCode='pending';status='pending';
      mark(row,'accepted',detail);
    }
    for(const row of records){
      if(row.duplicate){mark(row,'duplicate','Exact repeat of row '+row.duplicate+'. Counted once.');continue;}
      if(row.conflict){mark(row,'conflict','Same event ID with different facts.');continue;}
      if(row.type==='print'){
        mark(row,'notice','Print acknowledgement only. No custody change.');continue;
      }
      const tied=row.at===previous;
      previous=row.at;
      const maxPrior=high;
      if(row.type==='apply')high=Math.max(high,row.revision);
      const repeatedPhoto=row.type==='capture'&&photos?.has(row.photo);
      if(row.type==='capture')(photos??=new Set()).add(row.photo);
      if(row.body!==p.body){hold(row,'body','Physical body differs from the manifest.');continue;}
      if(tied){hold(row,'ambiguous','Two decisions have the same timestamp.');continue;}
      if(row.type==='reset'){
        if(!failure||row.after!==failure||row.device===failureDevice){
          const detail='Inspection must cite the last failure from a different device.';
          // Invalid inspections cannot replace the offending device or event.
          if(!failure)hold(row,'reset',detail);
          else {reasonCode='reset';reason=detail;mark(row,'held',detail);}
          continue;
        }
        reworks++;failure=failureDevice=applicator=reader=null;revision=0;
        advance(row,'capture','Inspection logged. Begin a fresh capture and use a new label revision.');
        continue;
      }
      if(row.type==='revoke'){hold(row,'revoked','Authorization withdrawn. Reconcile before another attempt.');continue;}
      if(failure){
        mark(row,'blocked','Prior issue unresolved. This scan cannot clear the hold.');continue;
      }
      if(row.type!==stage){
        hold(row,'sequence',stage==='complete'?'Additional evidence after a final witness requires review.':
          'Unexpected '+row.type+' before '+stage+'.');continue;
      }
      if(row.route!==undefined&&row.route!==p.route){
        hold(row,'route',row.type==='outlet'?'Observed at the wrong outlet.':'Route differs from the manifest.');continue;
      }
      if(row.type==='capture'){
        if(repeatedPhoto){hold(row,'photo','A fresh capture needs a new photo reference.');continue;}
        advance(row,'authorize','Weight and photo reference recorded.');
      }
      if(row.type==='authorize')advance(row,'apply','Authorized for this body and route.');
      if(row.type==='apply'){
        if(row.revision<=maxPrior){hold(row,'revision','A new label must exceed all prior applied revisions.');continue;}
        revision=row.revision;applicator=row.device;
        advance(row,'verify','Applied revision '+revision+'. Await independent verification.');
      }
      if(row.type==='verify'||row.type==='outlet'){
        if(row.label!==p.id){hold(row,'identity','Scanned label names a different parcel.');continue;}
        if(row.revision!==revision){hold(row,'revision','Read does not match the applied revision.');continue;}
        if(row.device===applicator||row.device===reader){
          hold(row,'independence','Application, read and outlet require distinct devices.');continue;
        }
        if(row.type==='verify'){
          reader=row.device;
          advance(row,'outlet','Identity, route and revision match. Final outlet still unknown.');
        }else{
          completedAt=row.at;stage='complete';
          status=row.at<=p.due?'onTime':'late';reasonCode=status;
          reason=status==='late'?'Correct outlet after the deadline.':'Correct outlet by the deadline.';
          mark(row,'accepted',reason);
        }
      }
    }
    if(lock){
      status='held';stage='review';reasonCode=lock.code;reason=lock.detail;completedAt=null;
    }
    return {...p,status,stage,reasonCode,reason,revision,highestApplied:high,completedAt,
      reworks,failure,locked:!!lock,observations:records.length};
  }

  const details=new WeakMap();
  function run(raw,limit){
    const cfg=normalize(raw);
    const n=limit===undefined?cfg.events.length:integer(limit,0,cfg.events.length,'Receipt boundary');
    const bodies=new Map(cfg.parcels.map(p=>[p.body,p.id]));
    const groups=new Map(cfg.parcels.map(p=>[p.id,{rows:[],newest:-1}]));
    const events=new Map(),photos=new Map(),disputes=new Map();
    const summary={parcels:cfg.parcels.length,events:n,confirmed:0,onTime:0,late:0,held:0,
      pending:0,duplicates:0,conflicts:0,outOfOrder:0,reworked:0};
    function lock(ids,code,detail){
      for(const id of ids)if(groups.has(id)&&!disputes.has(id))disputes.set(id,{code,detail});
    }
    for(let i=0;i<n;i++){
      // Normalize owns each value, so this can also be the trace row.
      const e=cfg.events[i],g=groups.get(e.parcel);
      e.row=i+1;g.rows.push(e);
      // Cross-body collisions cannot be cleared by one parcel's local reset.
      if(bodies.get(e.body)!==e.parcel)lock([e.parcel,bodies.get(e.body)],'body','Body mismatch at row '+e.row+' for '+e.parcel+'. Check the source evidence.');
      if(e.label&&e.label!==e.parcel&&groups.has(e.label))
        lock([e.parcel,e.label],'collision','Row '+e.row+' links '+e.parcel+' to the label for '+e.label+'. Reconcile both records.');
      if(e.photo){
        const other=photos.get(e.photo);
        if(other&&other!==e.parcel)lock([other,e.parcel],'photo','Two originals claim the same photo reference at row '+e.row+' ('+other+', '+e.parcel+').');
        else photos.set(e.photo,e.parcel);
      }
      const existing=events.get(e.id);
      if(existing){
        if(common.every(k=>existing[k]===e[k])&&fields[e.type].every(k=>existing[k]===e[k])){
          e.duplicate=existing.row;summary.duplicates++;
        }else{
          existing.conflict=true;e.conflict=true;summary.conflicts++;
          lock([existing.parcel,e.parcel],'conflict','Event ID '+e.id+' has conflicting payloads. Reconcile the source log.');
        }
      }else events.set(e.id,e);
      if(!e.duplicate&&e.at<g.newest){e.delayed=true;summary.outOfOrder++;}
      g.newest=Math.max(g.newest,e.at);
    }
    const parcels=cfg.parcels.map(p=>{
      const group=groups.get(p.id),rows=group.rows;
      rows.sort((a,b)=>a.at-b.at||a.row-b.row);
      const result=decide(p,rows,disputes.get(p.id));
      group.parcel=result;
      summary[result.status]++;
      if(result.reworks)summary.reworked++;
      return result;
    });
    summary.confirmed=summary.onTime+summary.late;
    if(summary.confirmed+summary.held+summary.pending!==parcels.length)throw Error('Parcel balance failed.');
    const result={summary,parcels};
    details.set(result,groups);
    return result;
  }
  function trace(result,id){
    const g=details.get(result)?.get(id);
    if(!g)throw Error('Choose a parcel ID from this audit run.');
    return {parcel:{...g.parcel},events:g.rows.map(r=>({...r}))};
  }
  function csv(result){
    const lines=['parcel,body,route,due_ms,status,stage,reason_code,revision,completed_ms,observations,reworks'];
    for(const p of result.parcels)lines.push([p.id,p.body,p.route,p.due,p.status,p.stage,p.reasonCode,p.revision||'',p.completedAt??'',p.observations,p.reworks].join(','));
    return lines.join('\n')+'\n';
  }

  function demo(){
    const parcels=[],events=[];
    const add=(p,type,at,device,more={})=>events.push({id:'E'+(events.length+1),parcel:p.id,body:p.body,device,at,type,...more});
    for(let i=1;i<=8;i++){
      const p={id:'PK-'+(100+i),body:'BIN-'+(20+i),route:i%2?'Coast':'Hill',due:i===5?47999:90000};
      parcels.push(p);
      if(i===8)continue;
      const t=i*8000,route=p.route;
      add(p,'capture',t,'Scale2',{grams:700+i*95,photo:'Img'+i});
      add(p,'authorize',t+1200,'Desk',{route});
      add(p,'apply',t+3300,'Pack4',{route,revision:1});
      add(p,'verify',t+5100,'Read5',{label:i===2||i===7?'PK-999':p.id,revision:1,route});
      if(i===2){add(p,'print',t+5400,'Pack4',{revision:1});continue;}
      if(i===4)continue;
      if(i===7){
        events.push(...repair(p,events.at(-1).id,t+6000,2));
        continue;
      }
      add(p,'outlet',t+8000,'Gate3',{label:p.id,revision:1,route:i===3?'Hill':route});
      if(i===1)events.push({...events.at(-1)});
      if(i===5)events.push(events.splice(-2,1)[0]);
      if(i===6)events.push({...events.at(-1),at:t+8100});
    }
    return {version:1,parcels,events};
  }
  // Synthetic training branch only. The UI never mints replacement events
  // for imported observations.
  function repair(p,after,at,revision){
    const make=(type,offset,device,extra={})=>({id:'Fix-'+p.id+'-'+type,parcel:p.id,body:p.body,
      device,at:at+offset,type,...extra});
    const route=p.route;
    return [
      make('reset',0,'Review7',{after}),
      make('capture',2300,'Scale2',{grams:1100,photo:'Retake-'+p.id}),
      make('authorize',3900,'Desk',{route}),
      make('apply',5700,'Pack4',{route,revision}),
      make('verify',7800,'Read5',{route,label:p.id,revision}),
      make('outlet',11800,'Gate3',{route,label:p.id,revision})
    ];
  }
  function correctionDemo(){
    const m=demo(),p=m.parcels[1],failed=m.events.find(e=>e.parcel===p.id&&e.type==='verify');
    m.events.push(...repair(p,failed.id,74000,2));
    return m;
  }

  return Object.freeze({normalize,run,trace,csv,demo,correctionDemo,fields});
});
