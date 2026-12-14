/* Paired simulation trials. Each step runs at most one shift, allowing
 * browser callers to yield to the event loop or cancel between shifts. */
(function(root,make){
  if(typeof module==='object'&&module.exports)
    module.exports=make(require('./config.js'),require('./design.js'),require('./compare.js'));
  else root.ShiftTrials=make(root.ShiftConfig,root.ShiftDesign,root.ShiftCompare);
})(globalThis,function(C,D,Compare){
  'use strict';
  const keys=['handed','refused','unfinished','p95Ms','people','machines'];
  const kinds=['regular','flag','heavy'];
  function integer(value,name,lo,hi){
    if(!Number.isInteger(value)||value<lo||value>hi)
      throw RangeError(name+' must be a whole number from '+lo+' to '+hi+'.');
    return value;
  }
  function settings(options,search){
    const defaults=search?{runs:12,train:3,extra:0,limit:12}:{runs:12};
    if(!options||typeof options!=='object'||Array.isArray(options)||
      Object.keys(options).some(k=>!Object.hasOwn(defaults,k)))
      throw TypeError('Use trial options '+Object.keys(defaults).join(', ')+'.');
    const opts={...defaults,...options};
    integer(opts.runs,'Evaluation runs',2,128);
    if(search){
      integer(opts.train,'Training runs',1,16);
      integer(opts.extra,'Additional worker allowance',0,8);
      integer(opts.limit,'Candidate limit',1,64);
    }
    return opts;
  }
  function seeds(first,count){
    if(first+count-1>0xffffffff)throw RangeError('Choose a smaller starting seed or fewer trials.');
    return Array.from({length:count},(_,i)=>first+i);
  }
  function measure(run){
    const c=run.summary.counts, unfinished=c.working+c.waiting+c.blocked+c.traveling;
    if(c.offered!==run.outcomes.length || c.handed+c.refused+unfinished!==c.offered)
      throw Error('Trial parcel accounting failed.');
    // Include completed originals only. One-day shift durations fit uint32.
    const times=new Uint32Array(c.handed);
    let n=0;
    for(const p of run.outcomes)if(p.status==='handoff')times[n++]=p.end-p.at;
    if(n!==c.handed)throw Error('Trial handoff count differs from the event log.');
    const p95Ms=n?times.sort()[Math.ceil(n*.95)-1]:null;
    return {handed:c.handed,refused:c.refused,unfinished,p95Ms,
      people:run.resources.people,machines:run.resources.machines};
  }
  function means(rows){
    const out={};
    for(const key of keys){
      // Do not silently exclude failed shifts from a time comparison.
      out[key]=rows.some(r=>r[key]===null)?null:rows.reduce((sum,row)=>sum+row[key],0)/rows.length;
    }
    return out;
  }
  function differences(a,b){
    const out={};
    for(const key of keys)out[key]=a[key]===null||b[key]===null?null:b[key]-a[key];
    return out;
  }

  // Expected work at each process supplies an ordering heuristic when the
  // candidate budget is tight. No held-out shifts inform these estimates.
  function workload(config){
    const work=new Map(config.stations.map(s=>[s.id,{n:[0,0,0],parents:0}]));
    const intake=config.stations.find(s=>s.type==='source'),source=work.get(intake.id);
    if(config.feed){
      for(const row of config.feed)source.n[kinds.indexOf(row.kind)]++;
    }else{
      const f=config.volume*config.flagPct/100,h=config.volume*config.heavyPct/100;
      source.n=[config.volume-f-h,f,h];
    }
    for(const s of config.stations)for(const r of s.routes)work.get(r.to).parents++;
    const todo=[intake];
    for(const s of todo){
      const here=work.get(s.id);
      here.seconds=here.n.reduce((a,b)=>a+b)*s.seconds;
      for(const [i,kind] of kinds.entries()){
        const when=s.routes.some(r=>r.when===kind)?kind:'any';
        const group=s.routes.filter(r=>r.when===when);
        const sum=group.reduce((a,b)=>a+b.weight,0);
        for(const r of group)work.get(r.to).n[i]+=here.n[i]*r.weight/sum;
      }
      for(const r of s.routes)if(--work.get(r.to).parents===0)todo.push(D.locate(config,r.to));
    }
    return work;
  }

  // Limit automatic splits to parallel process pools with matching downstream
  // rules. Never reclassify parcels, bypass a step, or tune a direct exit.
  function* splits(config){
    const signature=s=>JSON.stringify(s.routes);
    const gcd=(a,b)=>b?gcd(b,a%b):a;
    for(const s of config.stations){
      for(const when of new Set(s.routes.map(r=>r.when))){
        const group=s.routes.filter(r=>r.when===when);
        if(group.length<2||new Set(group.map(r=>r.to)).size!==group.length)continue;
        if(when==='any'&&kinds.every(k=>s.routes.some(r=>r.when===k)))continue;
        const pools=group.map(r=>D.locate(config,r.to));
        if(pools.some(p=>p.type!=='process'||p.machine!==pools[0].machine||
          signature(p)!==signature(pools[0])))continue;
        const original=group.map(r=>r.weight);
        const ratio=weights=>weights.map(w=>w/weights.reduce(gcd));
        const seen=new Set([ratio(original).join('/')]);
        const rate=pools.map(p=>p.servers/p.seconds),peak=Math.max(...rate);
        const plans=[rate.map(v=>Math.max(1,Math.round(1000*v/peak))),pools.map(()=>1)];
        // A modest bias either way can account for asymmetric paths.
        if(pools.length===2)plans.push([2,1],[1,2]);
        for(const weights of plans){
          const next=ratio(weights),key=next.join('/');
          if(seen.has(key))continue;
          seen.add(key);
          const label=s.id+' · '+when+' to '+group.map(r=>r.to).join('/')+' · '+original.join('/')+' → '+key;
          yield {label,apply(project){
            D.locate(project,s.id).routes.filter(r=>r.when===when).forEach((r,i)=>{r.weight=next[i];});
          }};
        }
      }
    }
  }
  function* staffing(staff,work,extra){
    const load=(s,delta=0)=>work.get(s.id).seconds/(s.servers+delta);
    const targets=staff.filter(s=>s.servers<Math.min(64,s.capacity)&&load(s)>0)
      .sort((a,b)=>load(b)-load(a));
    if(extra){
      for(let count=1;count<=extra;count++)for(const to of targets){
        if(to.servers+count>Math.min(64,to.capacity))continue;
        yield {label:'Add '+count+' worker'+(count===1?'':'s')+' at '+to.id,apply(project){
          D.locate(project,to.id).servers+=count;
        }};
      }
    }else{
      const donors=staff.filter(s=>s.servers>1).sort((a,b)=>load(a,-1)-load(b,-1));
      for(const to of targets)for(const from of donors)if(from!==to){
        yield {label:'Move 1 worker · '+from.id+' → '+to.id,apply(project){
          D.locate(project,from.id).servers--;
          D.locate(project,to.id).servers++;
        }};
      }
    }
  }
  function candidates(config,{limit,extra}){
    const work=workload(config);
    const staff=config.stations.filter(s=>s.type==='process'&&!s.machine);
    const streams=[splits(config),staffing(staff,work,0)];
    if(extra)streams.push(staffing(staff,work,extra));
    const list=[{label:'Keep current design',apply(){}}];
    // Interleave families so dozens of potential worker moves cannot
    // exhaust the budget before one feasible route split or hire is tried.
    while(list.length<=limit&&streams.length){
      const stream=streams.shift(),item=stream.next();
      if(!item.done){list.push(item.value);streams.push(stream);}
    }
    return list;
  }
  function rank(a,b){
    return b.worst-a.worst||b.handed-a.handed||a.refused-b.refused||
      a.people-b.people||(a.p95Ms??Infinity)-(b.p95Ms??Infinity)||a.index-b.index;
  }
  function* evaluate(reference,proposal,label,sequence,progress,trainSeeds,ranking){
    const rows=[], phase=trainSeeds.length?'holdout':'compare';
    const byKind=Object.fromEntries(kinds.map(k=>[k,{offered:0,reference:0,proposal:0,gained:0,lost:0}]));
    let wins=0,losses=0,gained=0,lost=0;
    for(const seed of sequence){
      const a=Compare.run({...reference,seed});
      yield progress(phase,'Current design');
      const b=Compare.run({...proposal,seed});
      const before=measure(a),after=measure(b);
      const delta=differences(before,after);
      const row={seed,reference:before,proposal:after,delta,gained:0,lost:0};
      for(let i=0;i<a.outcomes.length;i++){
        const x=a.outcomes[i],y=b.outcomes[i];
        if(x.id!==y.id||x.at!==y.at||x.kind!==y.kind)throw Error('Trial inputs differ for seed '+seed+'.');
        const group=byKind[x.kind],first=x.status==='handoff',second=y.status==='handoff';
        group.offered++;
        if(first)group.reference++;
        if(second)group.proposal++;
        if(first&&!second){group.lost++;row.lost++;}
        if(!first&&second){group.gained++;row.gained++;}
      }
      if(row.gained-row.lost!==delta.handed)throw Error('Paired handoff accounting failed.');
      if(delta.handed>0)wins++;
      if(delta.handed<0)losses++;
      gained+=row.gained;
      lost+=row.lost;
      rows.push(row);
      yield progress(phase,label);
    }
    const delta=means(rows.map(r=>r.delta)),diffs=rows.map(r=>r.delta.handed);
    const sd=Math.sqrt(diffs.reduce((sum,x)=>sum+(x-delta.handed)**2,0)/(rows.length-1));
    const summarize=key=>({...means(rows.map(r=>r[key])),worst:Math.min(...rows.map(r=>r[key].handed))});
    return {label,project:proposal,reference:summarize('reference'),proposal:summarize('proposal'),
      delta,rows,wins,losses,ties:rows.length-wins-losses,interval:[Math.min(...diffs),Math.max(...diffs)],
      sd,gained,lost,byKind,ranking,trainSeeds,fixedFeed:!!reference.feed};
  }
  function counter(total){
    let done=0;
    return (phase,label)=>({done:++done,total,phase,label});
  }
  function* compare(reference,proposal,options={}){
    const {runs}=settings(options,false);
    const a=C.normalize(reference),b=C.normalize(proposal);
    if(!D.sameInput(a,b))throw RangeError('Match the shift length, seed, volume and arrival settings or supply identical feeds.');
    return yield* evaluate(a,b,'Proposed design',seeds(a.seed,runs),counter(2*runs),[],[]);
  }
  function* search(reference,options={}){
    const opts=settings(options,true),{runs,train}=opts;
    const a=C.normalize(reference),sequence=seeds(a.seed,train+runs),trainSeeds=sequence.slice(0,train);
    const list=candidates(a,opts),progress=counter(list.length*train+2*runs);
    const ranking=[];
    for(const [index,candidate] of list.entries()){
      const plan=D.clone(a),results=[];
      candidate.apply(plan);
      for(const seed of trainSeeds){
        results.push(measure(Compare.run({...plan,seed})));
        yield progress('train',candidate.label);
      }
      ranking.push({index,label:candidate.label,...means(results),worst:Math.min(...results.map(m=>m.handed))});
    }
    ranking.sort(rank);
    // Lock the winner before touching any evaluation seed. Report regressions
    // as they are, without shopping the holdout for a substitute.
    const top=ranking[0],b=D.clone(a);
    list[top.index].apply(b);
    return yield* evaluate(a,b,top.label,sequence.slice(train),progress,trainSeeds,ranking);
  }
  function finish(iterator){
    let step;
    do{step=iterator.next();}while(!step.done);
    return step.value;
  }
  function csv(result){
    const plans=['reference','proposal','delta'];
    const header=plans.flatMap(p=>keys.map(k=>p+'_'+(k==='p95Ms'?'p95_ms':k)));
    const lines=[['seed',...header,'gained_ids','lost_ids'].join(',')];
    for(const row of result.rows){
      const values=plans.flatMap(p=>keys.map(k=>row[p][k]));
      lines.push([row.seed,...values,row.gained,row.lost].join(','));
    }
    return lines.join('\n')+'\n';
  }
  return Object.freeze({search,compare,finish,csv});
});
