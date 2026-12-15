// One finite shift, with persistent outside demand, blocking after service,
// original references and stopping times. Time in the event loop is integer ms.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./shift-input.js'),require('./shift-examples.js'),require('./machine.js'));
  else root.ShiftCell=make(root.ShiftInput,root.ShiftExamples,root.ShiftMachine);
})(globalThis,function(I,E,M){
  'use strict';
  const ids=['intake','transfer','exceptions','dispatch'],minute=60000;
  const assert=(ok,msg)=>{if(!ok)throw RangeError(msg);};
  const integer=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
  const ms=s=>Math.round(s*1000);
  function defaults(id='parcel'){
    const p=E.presets.find(p=>p.id===id);
    assert(p,'Choose a shift template.');
    const {automated,minutes,volume,seed,staff,seconds,buffers,outage,reviewPct,bulkyPct}=p;
    return {id,automated,minutes,volume,seed,staff:staff.slice(),seconds:seconds.slice(),buffers:buffers.slice(),
      outage:{...outage},reviewPct,bulkyPct,gear:18,speed:.78,mu:.35,resistance:.06,accel:1.2,delay:40,
      priority:false,protect:true,benchHandling:false};
  }
  function normalize(p){
    assert(p&&typeof p==='object'&&!Array.isArray(p),'Expected shift settings.');
    const sample=defaults(p.id);
    if(!Object.hasOwn(p,'benchHandling'))p={...p,benchHandling:false};
    assert(typeof p.benchHandling==='boolean'&&(!p.benchHandling||p.automated),'Bench handling requires an automatic line.');
    assert(Object.keys(p).every(k=>Object.hasOwn(sample,k))&&Object.keys(sample).every(k=>Object.hasOwn(p,k)),'Check shift fields.');
    assert(integer(p.minutes,30,1440)&&integer(p.volume,1,100000)&&integer(p.seed,1,1e9),'Use 30–1440 minutes, 1–100000 units and a whole seed from 1 through 1000000000.');
    assert(['automated','priority','protect'].every(k=>typeof p[k]==='boolean'),'Check line and priority settings.');
    assert(integer(p.reviewPct,0,100)&&integer(p.bulkyPct,0,100)&&p.reviewPct+p.bulkyPct<=100,'Review and bulky shares must be whole percentages totaling at most 100%.');
    for(const k of ['staff','seconds','buffers'])assert(Array.isArray(p[k])&&p[k].length===4,'Use four station entries.');
    for(let i=0;i<4;i++){
      assert(i===1&&p.automated?p.staff[i]===0:integer(p.staff[i],1,4),'Use 1–4 people at each staffed station and zero for the automatic line.');
      assert(integer(p.buffers[i],0,200),'Use 0–200 waiting spaces per station.');
      const v=p.seconds[i];
      assert(Number.isFinite(v)&&v>=(i===1&&p.automated?0:.1)&&v<=3600&&ms(v)/1000===v,'Use service times in seconds up to 3600, with up to three decimal places. Manual tasks take at least 0.1 s.');
    }
    const o=p.outage;
    assert(o&&Object.keys(o).length===3&&ids.includes(o.station)&&integer(o.start,0,p.minutes)&&integer(o.duration,0,p.minutes-o.start),'The stop must fit inside the shift. Use whole minutes.');
    M.setup(drive(p));
    return {...p,staff:p.staff.slice(),seconds:p.seconds.slice(),buffers:p.buffers.slice(),outage:{...o}};
  }
  const drive=p=>({gear:p.gear,speed:p.speed,mu:p.mu,resistance:p.resistance,accel:p.accel,delay:p.delay});
  function screen(r,p){
    if(r.review)return 'review';
    if(!p.automated)return '';
    if(r.mass>50)return 'overweight';
    if(r.width>.58)return 'wide';
    if(r.length<.6)return 'short';
    if(r.length>.72)return 'long';
    if(3*ms(r.height)>2*ms(r.length))return 'tall';
    if(r.mass<1||r.width<.15||r.height<.1)return 'outside-model';
    return '';
  }
  // Keep exact simulation affordable on CSVs with thousands of distinct SKUs.
  // Screen the original dimensions first. Group ONLY the cycle-time estimate.
  // A search reuses identical roller calculations across hundreds of ledgers.
  // Scope the cache to its caller. Keep only cycle summaries, never manifests
  // or frame arrays, and give each ledger its own mutable copy.
  const scopes=new WeakMap();
  function cycle(args,scope){
    if(!scope)return M.simulateOne(args);
    let cache=scopes.get(scope);
    if(!cache){cache=new Map();scopes.set(scope,cache);}
    const key=JSON.stringify(args);
    if(!cache.has(key)){
      const {config,summary}=M.simulateOne(args);
      if(cache.size>=24)cache.delete(cache.keys().next().value);
      cache.set(key,{config,summary});
    }
    return {...structuredClone(cache.get(key)),replay:()=>M.simulateOne(args)};
  }
  function prepare(p,input,scope){
    const rows=I.validate(input===undefined?E.generate(p.id,p):input,p.minutes);
    const reasons=rows.map(r=>screen(r,p)),profiles=new Map(),keys=[];
    function key(r){return [r.mass,r.length,r.width,r.height].join('/');}
    let grouped=false;
    if(p.automated){
      const unique=new Set();
      for(let i=0;i<rows.length;i++)if(!reasons[i]){
        unique.add(key(rows[i]));
        if(unique.size>12){grouped=true;break;}
      }
      rows.forEach((r,i)=>{
        if(reasons[i])return;
        const {mass,length,width,height}=r;
        const physical=grouped?{mass:Math.ceil(mass/5)*5,length:.6,width:.38,height:.32}:{mass,length,width,height};
        const k=key(physical);keys[i]=k;
        if(!profiles.has(k)){
          const clip=cycle({...physical,...drive(p)},scope);
          profiles.set(k,clip);
        }
        const clip=profiles.get(k);
        if(clip.summary.end!=='complete')reasons[i]='line-'+clip.summary.end;
      });
    }
    return {rows,grouped,profiles,keys,reasons};
  }
  // Binary heap for large arrival bursts. Ties preserve manifest order.
  function queue(earlier){
    const a=[];
    return {get length(){return a.length;},
      add(j){
        let i=a.length;
        while(i>0){
          const p=(i-1)>>1;
          if(!earlier(j,a[p]))break;
          a[i]=a[p];i=p;
        }
        a[i]=j;
      },
      take(){
        const first=a[0],last=a.pop();
        if(a.length){
          let k=0;
          while(2*k+1<a.length){
            let c=2*k+1;
            if(c+1<a.length&&earlier(a[c+1],a[c]))c++;
            if(!earlier(a[c],last))break;
            a[k]=a[c];k=c;
          }
          a[k]=last;
        }
        return first;
      }
    };
  }
  const stopWindow=p=>({id:p.outage.station,a:p.outage.start*minute,b:(p.outage.start+p.outage.duration)*minute});
  const overlap=(a,b,w)=>Math.max(0,Math.min(b,w.b)-Math.max(a,w.a));
  function simulate(plan,prepared,gate){
    const {rows,profiles,keys,reasons,grouped}=prepared;
    const end=plan.minutes*minute,w=stopWindow(plan);
    const items=rows.map((r,j)=>({ref:r.ref,route:reasons[j]?'exceptions':'transfer',reason:reasons[j],end:null,visits:[]}));
    const visit=j=>items[j].visits.at(-1);
    const priority=(a,b)=>plan.priority?rows[a].due-rows[b].due:0;
    const outside=queue((a,b)=>(priority(a,b)||a-b)<0);
    const states=ids.map((id,i)=>{
      const servers=plan.staff[i]||1;
      return {id,i,slots:Array(servers).fill(null),queue:queue((a,b)=>(priority(a,b)||visit(a).entered-visit(b).entered||a-b)<0),
        stats:{id,servers,peakWaiting:0,entered:0,started:0,finished:0,released:0,working:0,waiting:0,blocked:0,
          busyMs:0,blockedMs:0,waitMs:0,downMs:id===w.id?w.b-w.a:0}};
    });
    const down=s=>s.id===w.id&&now>=w.a&&now<w.b;
    let next=0,now=0,peakOutside=0,peakAt=0,peakOpen=0,peakOpenAt=0,completed=0,onTime=0;
    const room=s=>s.queue.length<plan.buffers[s.i]||(!down(s)&&s.slots.includes(null));
    function start(s){
      if(down(s))return;
      for(let k=0;k<s.slots.length&&s.queue.length;k++)if(!s.slots[k]){
        const j=s.queue.take(),v=visit(j);v.start=now;v.slot=k;
        let finishAt=now+v.work;
        if(s.id===w.id&&now<w.a&&finishAt>w.a)finishAt+=w.b-w.a;
        s.slots[k]={j,v,finishAt};s.stats.started++;
      }
    }
    function enter(s,j){
      let work=ms(plan.seconds[s.i]);
      if(plan.automated&&!reasons[j]){
        // Alternate model: pre-stage and clear at staffed benches. These
        // operations can overlap another unit's motor travel in the buffers.
        // Never charge those same milliseconds to the line as well.
        const allowance=plan.benchHandling?ms(plan.seconds[1]):0;
        if(s.i===0)work+=Math.floor(allowance/2);
        if(s.i===1)work+=profiles.get(keys[j]).summary.duration-allowance;
        if(s.i===3)work+=Math.ceil(allowance/2);
      }
      const v={station:s.id,entered:now,start:null,finish:null,left:null,slot:null,work};
      items[j].visits.push(v);s.stats.entered++;
      s.queue.add(j);start(s);
    }
    function release(s,k){
      const {j,v}=s.slots[k];
      s.slots[k]=null;v.left=now;s.stats.released++;
      if(s.i===3){
        items[j].end=now;completed++;if(now<=rows[j].due)onTime++;
      }else enter(states[s.i===0?(items[j].reason?2:1):3],j);
    }
    // Downstream first at a common timestamp. A full queue retains completed
    // work in its existing server seat until the downstream handoff succeeds.
    function move(sources){
      while(true){
        let chosen=null,index,origin;
        for(const s of sources){
          for(let k=0;k<s.slots.length;k++){
            const q=s.slots[k];
            if(!q||q.v.finish===null)continue;
            if(!room(states[s.i===0?(items[q.j].reason?2:1):3]))continue;
            if(!chosen||(priority(q.j,chosen.j)||q.v.finish-chosen.v.finish||q.j-chosen.j)<0){
              chosen=q;origin=s;index=k;
            }
          }
        }
        if(!chosen)break;
        release(origin,index);
      }
    }
    for(;;){
      while(next<rows.length&&rows[next].at===now)outside.add(next++);
      for(const s of states){
        for(let k=0;k<s.slots.length;k++){
          const q=s.slots[k];
          if(q&&q.finishAt===now){
            q.v.finish=now;s.stats.finished++;
            if(s.i===3&&!gate)release(s,k);
          }
        }
      }
      // A connected downstream operation may keep a finished job in
      // the actual dispatch position. Its next release is a shift event.
      let wake=Infinity;
      if(gate){
        const output=states[3],pending=[];
        output.slots.forEach((q,k)=>{
          if(q&&q.v.finish!==null)pending.push({j:q.j,finish:q.v.finish,take:()=>release(output,k)});
        });
        pending.sort((a,b)=>a.finish-b.finish||a.j-b.j);
        wake=gate(now,pending);
        assert(wake===Infinity||Number.isSafeInteger(wake)&&wake>now,'Invalid downstream wake time.');
      }
      start(states[3]);
      move([states[1],states[2]]);
      start(states[1]);start(states[2]);move([states[0]]);start(states[0]);
      while(outside.length&&room(states[0]))enter(states[0],outside.take());
      if(outside.length>peakOutside){peakOutside=outside.length;peakAt=now;}
      if(next-completed>peakOpen){peakOpen=next-completed;peakOpenAt=now;}
      for(const s of states)s.stats.peakWaiting=Math.max(s.stats.peakWaiting,s.queue.length);
      if(now===end)break;
      let t=Math.min(wake,rows[next]?.at??end);
      if(w.b>now)t=Math.min(t,w.b);
      for(const s of states)for(const slot of s.slots)if(slot&&slot.finishAt>now)t=Math.min(t,slot.finishAt);
      now=Math.min(end,t);
    }
    const breakdown={},flow=[];
    for(let j=0;j<items.length;j++){
      const item=items[j];
      if(item.reason)breakdown[item.reason]=(breakdown[item.reason]||0)+1;
      if(item.end!==null)flow.push(item.end-rows[j].at);
      for(const v of item.visits){
        const s=states[ids.indexOf(v.station)].stats;
        s.waitMs+=(v.start??end)-v.entered;
        if(v.start===null){s.waiting++;continue;}
        if(v.finish===null)s.working++;
        s.busyMs+=(v.finish??end)-v.start-(s.id===w.id?overlap(v.start,v.finish??end,w):0);
        if(v.finish!==null){
          s.blockedMs+=(v.left??end)-v.finish;
          if(v.left===null)s.blocked++;
        }
      }
    }
    flow.sort((a,b)=>a-b);
    const stations=states.map(s=>s.stats);
    const summary={offered:rows.length,completed,onTime,late:completed-onTime,unfinished:rows.length-completed,
      outside:outside.length,peakOutside,peakAt,peakOpen,peakOpenAt,exceptions:Object.values(breakdown).reduce((a,b)=>a+b,0),
      p95:flow.length?flow[Math.ceil(flow.length*.95)-1]:null,breakdown};
    assert(stations.reduce((n,s)=>n+s.waiting+s.working+s.blocked,summary.outside)===summary.unfinished,'Inconsistent shift inventory.');
    const result={plan,rows,items,summary,stations,grouped,profiles:[...profiles.values()].map(x=>({config:x.config,summary:x.summary}))};
    Object.defineProperty(result,'clip',{value:j=>{
      const clip=profiles.get(keys[j]);
      return clip?.replay?clip.replay():clip;
    }});
    return result;
  }
  function run(plan=defaults(),rows){
    const p=normalize(plan);return simulate(p,prepare(p,rows));
  }
  function connect(plan,rows,makeGate,scope){
    const p=normalize(plan),d=prepare(p,rows,scope);
    return simulate(p,d,makeGate(d.rows,p.minutes*minute));
  }
  const timely=(r,j)=>r.items[j].end!==null&&r.items[j].end<=r.rows[j].due;
  function diff(a,b){
    const gained=[],lost=[];
    for(let j=0;j<a.items.length;j++){
      const first=timely(a,j),second=timely(b,j);
      if(first!==second)(first?lost:gained).push(a.items[j].ref);
    }
    return {gained,lost};
  }
  function* study(plan=defaults(),input,requested){
    const p=normalize(plan),d=prepare(p,input),base=simulate(p,d);
    const labels=E.presets.find(x=>x.id===p.id).labels;
    const cases=[{id:'base',label:'Current plan',plan:p}];
    // No new staff or equipment. Test one full-shift reassignment at a time.
    for(let i=0;i<4;i++)for(let j=0;j<4;j++){
      if(i===j||p.staff[i]<2||!p.staff[j]||p.staff[j]>=4)continue;
      const staff=p.staff.slice();staff[i]--;staff[j]++;
      cases.push({id:'move'+i+j,label:labels[i]+' → '+labels[j],from:i,to:j,plan:{...p,staff}});
    }
    cases.push({id:'order',label:p.priority?'Arrival order':'Earliest deadline first',plan:{...p,priority:!p.priority}});
    if(p.outage.duration)cases.push({id:'uptime',label:'No stop · reference',plan:{...p,outage:{...p.outage,duration:0}}});
    const options=[];
    let choice;
    for(const cfg of cases){
      const current=cfg.id==='base'?base:simulate(cfg.plan,d);
      const {gained,lost}=diff(base,current);
      const row={...cfg,summary:current.summary,gained:gained.length,lost:lost.length,
        eligible:cfg.id!=='uptime'&&(!p.protect||!lost.length)};
      options.push(row);
      if(row.eligible&&(!choice||row.summary.onTime>choice.summary.onTime||
         (row.summary.onTime===choice.summary.onTime&&row.summary.completed>choice.summary.completed)))choice=row;
      yield {done:options.length,total:cases.length};
    }
    if(requested!==undefined){
      choice=options.find(x=>x.id===requested);assert(choice,'Unknown comparison.');
    }
    const trial=choice.id==='base'?base:simulate(choice.plan,d);
    return {base,trial,choice,options,...diff(base,trial)};
  }
  function compare(plan,rows,which){
    const g=study(plan,rows,which);
    for(;;){const step=g.next();if(step.done)return step.value;}
  }
  function changes({base,trial}){
    const lines=['ref,arrival_s,due_s,route,reason,current_end_s,trial_end_s,current_status,trial_status,change'];
    const outcome=(r,j)=>timely(r,j)?'on_time':r.items[j].end===null?'unfinished':'late';
    const end=v=>v===null?'':v/1000;
    base.rows.forEach((r,j)=>{
      const x=base.items[j],y=trial.items[j];
      lines.push([r.ref,r.at/1000,r.due/1000,x.route,x.reason,end(x.end),end(y.end),outcome(base,j),outcome(trial,j),
        timely(base,j)===timely(trial,j)?'same':timely(base,j)?'lost':'gained'].join(','));
    });
    return lines.join('\n')+'\n';
  }
  return Object.freeze({defaults,normalize,run,connect,study,compare,changes,screen});
});
