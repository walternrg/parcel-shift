/* Directed courier networks. Every hub runs the same discrete-event model
 * as the editor. Transport is a scheduled, capacity-limited resource.
 * Public timetable units are minutes from one UTC epoch, events are ms. */
(function(root,make) {
  if(typeof module==='object'&&module.exports)
    module.exports=make(require('./config.js'),require('./engine.js'),require('./routes.js'));
  else root.ShiftNetwork=make(root.ShiftConfig,root.ShiftEngine,root.ShiftRoutes);
})(globalThis,function(C,E,R) {
  'use strict';
  const min=60000, maxTime=43200;
  const assert=(ok,s)=>{if(!ok)throw RangeError(s);};
  function record(x,fields,name) {
    assert(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>fields.includes(k)),
      'Check the fields on '+name+'.');
  }
  function integer(n,label,lo=0,hi=maxTime) {
    assert(Number.isSafeInteger(n)&&n>=lo&&n<=hi,label+' must be an integer from '+lo+' to '+hi+'.');
    return n;
  }
  // Integer grams and cubic centimetres keep exact-fit decisions stable.
  // Even 100,000 maximum-size parcels fit in a safe integer.
  const measures=['weightGrams','volumeCm3'],limits=['maxWeightGrams','maxVolumeCm3'];
  function dimensions(row,fields,name) {
    const out={};
    for(const k of fields)if(Object.hasOwn(row,k))
      out[k]=integer(row[k],name+' '+k,1,fields===limits?1e14:1e9);
    return out;
  }
  function label(name) {
    assert(typeof name==='string'&&name.trim()&&name.length<=80&&!/[\x00-\x1f\x7f]/.test(name),'Use a name of 1–80 characters.');
    return name.trim();
  }
  function group(rows,n,what,fn) {
    assert(Array.isArray(rows)&&rows.length>=1&&rows.length<=n,'Supply 1–'+n+' '+what+'.');
    const taken=new Set();
    return Array.from(rows,(row,i)=>{
      const id=row?.id;
      assert(typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(id)&&!taken.has(id),
        'Choose unique letter-led IDs of 1–24 characters for '+what+'. Check row '+(i+1)+'.');
      taken.add(id);
      return fn(row,id);
    });
  }
  function order(hubs,legs) {
    const degree=new Map(hubs.map(h=>[h.id,0])),links=new Map(hubs.map(h=>[h.id,new Set()]));
    for(const t of legs)if(!links.get(t.from).has(t.to)){
      links.get(t.from).add(t.to);
      degree.set(t.to,degree.get(t.to)+1);
    }
    const out=hubs.map(h=>h.id).filter(id=>!degree.get(id));
    for(let i=0;i<out.length;i++)for(const dest of links.get(out[i])){
      degree.set(dest,degree.get(dest)-1);
      if(!degree.get(dest))out.push(dest);
    }
    assert(out.length===hubs.length,'Use separate hub IDs for successive visits. A network cannot contain a cycle.');
    return out;
  }
  function normalize(raw) {
    record(raw,['version','name','start','hubs','services','legs'],'the network');
    const {version=1,name='Courier network',start}=raw;
    assert(version===1,'Expected network version 1.');
    assert(typeof start==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:00Z$/.test(start)&&
      Number.isFinite(Date.parse(start))&&new Date(start).toISOString().replace('.000','')===start,
      'Use a UTC network start such as 2026-02-16T18:00:00Z.');
    const hubs=group(raw.hubs,64,'hubs',(h,id)=>{
      record(h,['id','name','zone','open','project'],'hub '+id);
      const zone=h.zone??'UTC';
      assert(typeof zone==='string'&&zone.length<=80,'Use a time zone name for '+id+'.');
      try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{throw Error('Unknown time zone at '+id+'.');}
      const p=typeof h.project==='string'?C.preset(h.project):C.normalize(h.project);
      assert(!p.feed,'Remove arrivals from the floor at '+id+'. Incoming services supply them.');
      const path=R.plan(p);
      assert(path.ok,'Check the floor at '+id+'. '+(path.errors[0]||''));
      return {id,name:label(h.name??id),zone,open:integer(h.open??0,'Open'),project:p};
    });
    const ids=new Set(hubs.map(x=>x.id));
    const legs=group(raw.legs,512,'departures',(t,id)=>{
      record(t,['id','from','to','depart','minutes','capacity','cutoff','delay','cancelled','unload',...limits],'departure '+id);
      const {from,to,depart,minutes,capacity,cutoff=0,delay=0,cancelled=false,unload=0}=t;
      assert(ids.has(from)&&ids.has(to)&&from!==to,'Check departure endpoints for '+id+'.');
      integer(depart,'Departure');integer(minutes,'Transit',1);integer(capacity,'Capacity',1,100000);
      integer(cutoff,'Cutoff lead',0,depart);integer(delay,'Delay');integer(unload,'Unloading time',0,1440);
      assert(typeof cancelled==='boolean','Use true or false for cancelled.');
      return {id,from,to,depart,minutes,capacity,cutoff,delay,cancelled,unload,...dimensions(t,limits,id)};
    });
    order(hubs,legs);
    let total=0;
    const services=group(raw.services,256,'services',(s,id)=>{
      record(s,['id','route','priority','due','volume','first','last','seed','flagPct','heavyPct','feed',...measures],'service '+id);
      const {route,priority=1,due,volume=s.feed?.length,first=0,last=first,seed=1,flagPct=0,heavyPct=0}=s;
      assert(Array.isArray(route)&&route.length>=2&&route.length<=hubs.length,'Provide a route of at least two hubs for '+id+'.');
      const required=new Set();
      for(let i=1;i<route.length;i++){
        const links=legs.filter(l=>l.from===route[i-1]&&l.to===route[i]);
        assert(links.length,'Missing scheduled link on '+id+'.');
        for(const l of links)limits.forEach((key,j)=>{if(l[key]!==undefined)required.add(measures[j]);});
      }
      integer(priority,'Priority',0,99);integer(due,'Promise',1);integer(volume,'Volume',1,100000);
      total+=volume;
      assert(total<=100000,'Limit one simulation to 100,000 original parcels.');
      integer(first,'First arrival');integer(last,'Last arrival',first);
      integer(seed,'Seed',0,4294967295);integer(flagPct,'Flagged percentage',0,100);integer(heavyPct,'Heavy percentage',0,100-flagPct);
      const service={id,route:route.slice(),priority,due,volume,first,last,seed,flagPct,heavyPct,...dimensions(s,measures,id)};
      if(s.feed!==undefined){
        assert(Array.isArray(s.feed)&&s.feed.length===volume,'Supply one row per original on '+id+'.');
        let previous=0;
        service.feed=Array.from(s.feed,(row,i)=>{
          record(row,['at','kind',...measures],'service feed');
          previous=integer(row.at,'Arrival in ms',previous,maxTime*min);
          assert(['heavy','regular','flag'].includes(row.kind),'Check the parcel class on '+id+'.');
          return {at:previous,kind:row.kind,...dimensions(row,measures,id+' row '+(i+1))};
        });
      }
      for(const k of required)if(service[k]===undefined){
        const missing=service.feed?.findIndex(row=>row[k]===undefined);
        assert(missing===-1,'Supply '+k+' on service '+id+(missing===undefined?'':' or feed row '+(missing+1))+' before setting this limit.');
      }
      return service;
    });
    return {version,name:label(name),start,hubs,services,legs};
  }

  // The order here is stable across alternative dispatch plans.
  function demand(s) {
    let state=s.seed;
    function next(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;}
    return s.feed||Array.from({length:s.volume},(_,i)=>{
      const at=s.first*min+Math.floor((i+next())/s.volume*(s.last-s.first)*min),x=next()*100;
      return {at,kind:x<s.flagPct?'flag':x<s.flagPct+s.heavyPct?'heavy':'regular'};
    });
  }
  const ledger=()=>({offered:0,onTime:0,late:0,noConnection:0,refused:0,unfinished:0,closed:0});
  function settle(dst,status){dst.offered++;dst[status]++;}
  function run(data,{traceId,keepHub,manifestLeg,traceFloor=false}={}) {
    const cfg=normalize(data);
    const cargoMode=cfg.legs.some(l=>limits.some(k=>l[k]!==undefined))||
      cfg.services.some(s=>measures.some(k=>s[k]!==undefined||s.feed?.some(row=>row[k]!==undefined)));
    const manifest=[];
    if(manifestLeg!==undefined)assert(cfg.legs.some(l=>l.id===manifestLeg&&!l.cancelled),'Select a departure in service.');
    const nodes=new Map(cfg.hubs.map(h=>[h.id,{...h,arrivals:[],send:new Map()}]));
    const totals=ledger(),parcels=[],hubs=[],services=cfg.services.map(s=>({id:s.id,...ledger()}));
    const legs=cfg.legs.map(t=>({...t,loaded:0,denied:0,
      ...(cargoMode?{loadedGrams:0,loadedCm3:0,deniedBy:{slots:0,weight:0,volume:0,both:0}}:{}),
      closeMs:(t.depart-t.cutoff)*min,
      departMs:(t.depart+t.delay)*min,arrivalMs:(t.depart+t.delay+t.minutes)*min}));
    let hubProject=null;
    if(keepHub!==undefined)assert(nodes.has(keepHub),'Select a hub in this network.');
    cfg.services.forEach((s,i)=>{
      for(const input of demand(s)){
        const id=parcels.length+1;
        const p={id,service:s.id,kind:input.kind,start:input.at,due:s.due*min,status:null,end:null,hub:null};
        if(cargoMode)for(const k of measures)if((input[k]??s[k])!==undefined)p[k]=input[k]??s[k];
        if(traceId===id){p.trace=[];if(traceFloor)p.floor=[];}
        parcels.push(p);
        nodes.get(s.route[0]).arrivals.push({p,s,i,step:0,at:input.at});
      }
    });
    if(traceId!==undefined)integer(traceId,'Trace ID',1,parcels.length);
    function finish(a,status,at,hub) {
      const {p,i}=a;
      assert(!p.status,'Parcel already accounted for.');
      p.hub=hub;p.status=status;p.end=at;
      settle(totals,status);settle(services[i],status);
      p.trace?.push({event:status,at,hub});
    }
    // Floor capacity and deadlines are enforced before booking transport.
    for(const id of order(cfg.hubs,legs)){
      const h=nodes.get(id),open=h.open*min,end=open+h.project.minutes*min;
      const stats={id,arrivals:h.arrivals.length,early:0,closed:0,refused:0,unfinished:0,handed:0,loaded:0,noConnection:0,final:0};
      hubs.push(stats);
      h.arrivals.sort((a,b)=>a.at-b.at||a.p.id-b.p.id);
      const active=[];
      for(const a of h.arrivals){
        a.p.trace?.push({event:'inbound',at:a.at,hub:id});
        if(a.at>end){stats.closed++;finish(a,'closed',a.at,id);continue;}
        if(a.at<open)stats.early++;
        active.push(a);
      }
      if(active.length){
        const project={...h.project,volume:active.length,feed:active.map(a=>({at:Math.max(0,a.at-open),kind:a.p.kind,key:a.p.id}))};
        if(keepHub===id)hubProject=project;
        const m=new E.Model(project,{onEvent:e=>{
          // Local IDs restart at each hub. Capture this original parcel only,
          // in the same run as the booking decision, on the network clock.
          if(traceFloor&&e.id&&active[e.id-1].p.floor){
            const a=active[e.id-1];
            const stamp={...e,hub:id,at:open+e.at,localId:e.id,id:a.p.id};
            if(e.launchAt!=null)stamp.launchAt=open+e.launchAt;
            a.p.floor.push(stamp);
          }
          if(e.type!=='refuse'&&e.type!=='handoff'&&e.type!=='offer')return;
          const a=active[e.id-1],at=open+e.at;
          if(e.type==='offer'){a.p.trace?.push({event:'intake',at,hub:id,localId:e.id});return;}
          a.done=true;
          if(e.type==='refuse'){stats.refused++;finish(a,'refused',at,id);return;}
          stats.handed++;
          const destination=a.s.route[a.step+1];
          if(!destination){stats.final++;finish(a,at<=a.p.due?'onTime':'late',at,id);return;}
          a.p.trace?.push({event:'ready',at,hub:id});
          a.ready=at;
          if(!h.send.has(destination))h.send.set(destination,[]);
          h.send.get(destination).push(a);
        }});
        m.advance(m.end);
        for(const a of active)if(!a.done){stats.unfinished++;finish(a,'unfinished',end,id);}
      }
      for(const [dest,queue] of h.send){
        const trips=legs.filter(t=>t.from===id&&t.to===dest&&!t.cancelled)
          .sort((a,b)=>a.closeMs-b.closeMs||a.departMs-b.departMs||a.id.localeCompare(b.id,'en'));
        // Earlier booked trips retain their freight in a delay. An advertised
        // timetable change moves the loading cutoff. A transport delay does not.
        queue.sort((a,b)=>a.s.priority-b.s.priority||a.p.due-b.p.due||a.ready-b.ready||a.p.id-b.p.id);
        let remaining=queue;
        for(const t of trips){
          if(!remaining.length)break;
          const next=[],load=[];
          // Scan once in priority order. An oversized parcel waits for the
          // next trip without blocking a smaller parcel further down the queue.
          for(const a of remaining){
            const p=a.p;
            let decision='loaded';
            if(a.ready>t.closeMs)decision='missedCutoff';
            else if(load.length===t.capacity)decision='slots';
            else if(cargoMode){
              const heavy=t.maxWeightGrams!==undefined&&t.loadedGrams+p.weightGrams>t.maxWeightGrams;
              const bulky=t.maxVolumeCm3!==undefined&&t.loadedCm3+p.volumeCm3>t.maxVolumeCm3;
              if(heavy||bulky)decision=heavy&&bulky?'both':heavy?'weight':'volume';
            }
            if(decision==='loaded'){
              load.push(a);
              if(cargoMode){
                t.loadedGrams=t.loadedGrams===null||p.weightGrams===undefined?null:t.loadedGrams+p.weightGrams;
                t.loadedCm3=t.loadedCm3===null||p.volumeCm3===undefined?null:t.loadedCm3+p.volumeCm3;
              }
            }else{
              if(decision!=='missedCutoff'){
                t.denied++;
                if(cargoMode)t.deniedBy[decision]++;
                p.trace?.push({event:'full',hub:id,leg:t.id,at:t.closeMs,...(cargoMode?{reason:decision}:{})});
              }
              next.push(a);
            }
            if(t.id===manifestLeg)manifest.push({id:p.id,service:p.service,kind:p.kind,ready:a.ready,
              weightGrams:p.weightGrams,volumeCm3:p.volumeCm3,decision,slotsLeft:t.capacity-load.length,
              gramsLeft:t.maxWeightGrams===undefined?null:t.maxWeightGrams-t.loadedGrams,
              cm3Left:t.maxVolumeCm3===undefined?null:t.maxVolumeCm3-t.loadedCm3});
          }
          t.loaded=load.length;stats.loaded+=load.length;
          if(cargoMode)assert(t.loaded<=t.capacity&&
            (t.maxWeightGrams===undefined||t.loadedGrams!==null&&t.loadedGrams<=t.maxWeightGrams)&&
            (t.maxVolumeCm3===undefined||t.loadedCm3!==null&&t.loadedCm3<=t.maxVolumeCm3)&&
            Object.values(t.deniedBy).reduce((a,b)=>a+b,0)===t.denied,'Departure ledger mismatch.');
          for(let i=0;i<load.length;i++){
            const a=load[i],at=t.arrivalMs+Math.ceil(t.unload*min*(i+1)/load.length);
            a.p.trace?.push({event:'booked',hub:id,leg:t.id,at:t.closeMs},
              {event:'depart',hub:id,leg:t.id,at:t.departMs},{event:'land',hub:dest,leg:t.id,at:t.arrivalMs});
            nodes.get(dest).arrivals.push({...a,at,step:a.step+1,done:false});
          }
          remaining=next;
        }
        stats.noConnection+=remaining.length;
        for(const a of remaining)finish(a,'noConnection',Math.max(a.ready,trips.at(-1)?.closeMs??0),id);
      }
      assert(stats.arrivals===stats.closed+stats.refused+stats.unfinished+stats.handed&&
        stats.handed===stats.final+stats.loaded+stats.noConnection,'Hub ledger mismatch.');
      h.arrivals=[];h.send.clear();
    }
    assert(totals.offered===parcels.length&&parcels.every(p=>p.status),'Network ledger mismatch.');
    return {name:cfg.name,version:cfg.version,start:cfg.start,totals,services,hubs,legs,parcels,
      ...(keepHub===undefined?{}:{hubProject}),...(manifestLeg===undefined?{}:{manifest})};
  }

  function compare(a,b) {
    const x=normalize(a),y=normalize(b);
    assert(x.start===y.start&&x.services.length===y.services.length&&x.services.every((s,i)=>{
      const t=y.services[i];
      return s.id===t.id&&s.route[0]===t.route[0]&&s.route.at(-1)===t.route.at(-1)&&s.due===t.due;
    }),'Use identical start, service IDs, origins, final hubs and promises.');
    const reference=run(x),proposal=run(y);
    assert(reference.parcels.length===proposal.parcels.length,'Match parcel demand.');
    let gained=0,lost=0;
    for(const [i,p] of reference.parcels.entries()){
      const q=proposal.parcels[i];
      assert(p.service===q.service&&p.start===q.start&&p.kind===q.kind&&
        p.weightGrams===q.weightGrams&&p.volumeCm3===q.volumeCm3,'Match parcel demand.');
      if(p.status==='onTime'&&q.status!=='onTime')lost++;
      if(p.status!=='onTime'&&q.status==='onTime')gained++;
    }
    return {reference,proposal,gained,lost};
  }
  function* steps(data,legId) {
    const cfg=normalize(data),trip=cfg.legs.find(t=>t.id===legId);
    assert(trip&&!trip.cancelled,'Select a departure in service.');
    const depart=trip.depart;
    const base=run(cfg);
    for(let change=0;change<=45&&depart+change<=maxTime;change+=5){
      trip.depart=depart+change;
      const test=change?run(cfg):base;
      let gained=0,lost=0;
      for(let i=0;i<base.parcels.length;i++){
        const a=base.parcels[i].status==='onTime',b=test.parcels[i].status==='onTime';
        if(a&&!b)lost++;
        if(b&&!a)gained++;
      }
      yield {change,onTime:test.totals.onTime,gained,lost};
    }
  }
  const sweep=(cfg,id)=>Array.from(steps(cfg,id));
  function csv(result) {
    return 'id,service,kind,start_ms,promise_ms,status,hub,event_ms\n'+result.parcels.map(p=>
      [p.id,p.service,p.kind,p.start,p.due,p.status,p.hub,p.end].join(',')).join('\n')+'\n';
  }
  function manifest(data,legId) {
    assert(typeof legId==='string','Select a departure in service.');
    const result=run(data,{manifestLeg:legId});
    const rows=['leg,id,service,kind,ready_ms,weight_g,volume_cm3,decision,slots_left,grams_left,cm3_left,final_status'];
    for(const row of result.manifest)rows.push([legId,row.id,row.service,row.kind,row.ready,row.weightGrams,
      row.volumeCm3,row.decision,row.slotsLeft,row.gramsLeft,row.cm3Left,result.parcels[row.id-1].status].join(','));
    return rows.join('\n')+'\n';
  }
  function cargo(){
    const feed=[[40000,300000],[30000,300000],[40000,20000],[5000,500000],[45000,600000],
      [20000,200000],[],[]].map(([weightGrams,volumeCm3],i)=>({at:i*30000,kind:'regular',
        ...(weightGrams===undefined?{}:{weightGrams,volumeCm3})}));
    return {version:1,name:'Van payload study',start:'2026-02-16T08:00:00Z',
      hubs:[{id:'Hub',name:'Sort centre',project:'minimal'},{id:'Depot',name:'Local depot',project:'minimal'}],
      services:[{id:'Express',route:['Hub','Depot'],due:60,weightGrams:5000,volumeCm3:100000,feed}],
      legs:[
        {id:'Van',from:'Hub',to:'Depot',depart:20,minutes:25,capacity:12,maxWeightGrams:100000,maxVolumeCm3:1000000},
        {id:'Relief',from:'Hub',to:'Depot',depart:50,minutes:25,capacity:12,maxWeightGrams:100000,maxVolumeCm3:1300000}
      ]};
  }
  function demo(){
    const hub=(id,name,zone,open,seconds,servers,seed)=>({
      id,name,zone,open,project:{name:name+' sort',width:12,depth:8,minutes:420,speed:1.5,laneGap:0.75,seed,
        stations:[
          {id:'in',type:'source',name:'Receiving',x:1,y:4,routes:[{to:'scan'}]},
          {id:'scan',name:'Scan and weigh',x:4,y:4,servers,seconds,capacity:180,variation:25,routes:[{to:'sort'}]},
          {id:'sort',name:'Sort to dispatch',x:7,y:4,machine:true,servers:2,seconds:2.4,capacity:50,routes:[{to:'out'}]},
          {id:'out',type:'sink',name:'Handoff',x:10,y:4}
        ],obstacles:[{x:1,y:1,w:3},{x:7,y:6,w:2}]}});
    return {version:1,name:'Atlantic connections',start:'2026-02-16T18:00:00Z',
      hubs:[hub('MIA','Miami','America/New_York',0,10,3,755),hub('BOG','Bogotá','America/Bogota',0,10,3,983),
        hub('MAD','Madrid','Europe/Madrid',710,9,4,405),hub('BCN','Barcelona','Europe/Madrid',895,9,4,709)],
      services:[
        {id:'Priority',route:['MIA','MAD','BCN'],first:0,last:155,priority:0,due:990,volume:1100,seed:709,flagPct:8,heavyPct:5},
        {id:'Standard',route:['BOG','MAD','BCN'],first:5,last:140,priority:1,due:1095,volume:800,seed:443,flagPct:7,heavyPct:2}],
      legs:[
        {id:'West',from:'MIA',to:'MAD',depart:210,cutoff:25,minutes:520,capacity:1150,unload:50},
        {id:'South',from:'BOG',to:'MAD',depart:185,cutoff:20,minutes:575,capacity:850,unload:45},
        {id:'Early',from:'MAD',to:'BCN',depart:855,cutoff:15,minutes:70,capacity:1300,unload:60},
        {id:'Late',from:'MAD',to:'BCN',depart:955,cutoff:15,minutes:70,capacity:900,unload:50}
      ]};
  }
  return Object.freeze({demo,cargo,normalize,run,compare,csv,manifest,steps,sweep});
});
