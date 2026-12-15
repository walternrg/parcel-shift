// Early appointment search. Only authorized arrivals can move. The shift
// origin, all promises, staffing, material handling and space remain fixed.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./continuity.js'),require('./plan-search.js'),
    require('./shift-examples.js'),require('./outside-queue.js'));
  else root.ShiftAppointment=make(root.ShiftContinuity,root.ShiftPlanSearch,root.ShiftExamples,root.ShiftOutsideQueue);
})(globalThis,function(C,P,X,Q){
  'use strict';
  const int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
  const unique=values=>[...new Set(values)];
  const range=(a,b,step=1)=>Array.from({length:Math.max(0,Math.floor((b-a)/step)+1)},(_,i)=>a+i*step);
  function example(){
    return {base:C.example(),index:32,from:9216,to:11808,maxAdvance:25,step:5,slip:5,first:160,last:241,reserve:10};
  }
  function normalize(x){
    const fields=Object.keys(example());
    if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==fields.length||!fields.every(k=>Object.hasOwn(x,k)))
      throw Error('Supply the fixed layout, appointment window and all test parameters.');
    const base=C.normalize(x.base),{index,from,to,maxAdvance,step,slip,first,last,reserve}=x;
    const list=C.layouts(base);
    if(!int(index,0,list.length-1)||list[index].setup>base.budget)throw Error('Choose a layout within its setup budget.');
    if(!int(from,0,base.plan.minutes*60-1)||!int(to,from+1,base.plan.minutes*60))
      throw Error('Set the eligible arrival window in whole seconds from shift start.');
    if(!int(maxAdvance,0,Math.min(120,Math.floor(from/60)))||!int(step,1,120)||Math.ceil(maxAdvance/step)>12||
        !int(slip,0,Math.min(10,step,maxAdvance)))
      throw Error('Use up to 12 steps, no arrivals before opening, and a delay up to 10 minutes within one step.');
    if(!int(first,0,base.plan.minutes-base.stop)||!int(last,first,Math.min(first+120,base.plan.minutes-base.stop)))
      throw Error('Use an outage start range up to 120 minutes wide and fit every stop inside the shift.');
    if(!int(reserve,0,base.space))throw Error('Reserve cannot exceed the outside waiting limit.');
    return {base,index,from,to,maxAdvance,step,slip,first,last,reserve};
  }
  // Keep original tie order, including ties with unaffected shipments.
  function advance(s,rows,minutes){
    if(!int(minutes,0,s.maxAdvance))throw Error('Advance exceeds the allowed appointment change.');
    let eligible=0;
    const moved=rows.map(row=>{
      if(row.at<s.from*1000||row.at>=s.to*1000)return row;
      eligible++;
      if(row.at<minutes*60000)throw Error('Appointment would move an arrival before opening.');
      return minutes?{...row,at:row.at-minutes*60000}:row;
    });
    if(minutes)moved.sort((a,b)=>a.at-b.at);
    return {rows:moved,eligible,changed:minutes?eligible:0};
  }
  function demand(s,day){
    return day.rows??X.generate(s.base.plan.id,{...s.base.plan,seed:day.seed});
  }
  function cases(s,dense){
    const b=s.base,nom=b.plan.outage;
    const anchors=unique([s.first,s.last,b.earliest-10,b.earliest-1,b.earliest,b.earliest+4,b.earliest+11,nom.start,b.latest])
      .filter(t=>t>=s.first&&t<=s.last);
    const starts=dense?range(s.first,s.last):anchors;
    const durations=dense?unique([b.stop,nom.duration]).filter(Boolean):[b.stop];
    const lags=b.rule==='fixed'?[0]:dense?range(0,b.lag):unique([b.lag,0]);
    const list=[];
    for(const start of starts)for(const duration of durations)for(const lag of lags)list.push({start,duration,lag});
    list.push({start:nom.start,duration:0,lag:0});
    return list;
  }
  function runCase(s,d,rows,c,scope,inspect){
    const {plan,cart}=C.scenario(s.base,d,c);
    let flagged=0,flaggedTimely=0;
    const m=P.checked(plan,rows,cart,scope,r=>{
      for(let j=0;j<rows.length;j++)if(r.floor.items[j].reason){
        flagged++;
        if(r.items[j].end!==null&&r.items[j].end<=rows[j].due)flaggedTimely++;
      }
      if(inspect)inspect(r);
    });
    return {...m,flagged,flaggedTimely};
  }
  function failures(s,m,strict=false){
    const result=[];
    if(m.peak>s.base.space)result.push('space');
    else if(strict&&m.peak>s.base.space-s.reserve)result.push('reserve');
    if(m.onTime*10000<m.offered*s.base.minBps)result.push('service');
    if(m.endMs>s.base.plan.minutes*60000)result.push('break');
    return result;
  }
  function totals(){
    return {tested:0,checks:0,low:null,high:null,exceptions:null,maxOpen:0,firstFailure:null,failedShifts:[],insideReserve:[]};
  }
  const lower=(x,y)=>x.onTime*y.offered<y.onTime*x.offered;
  function add(list,i){if(list.at(-1)!==i)list.push(i);}
  function record(s,x,m,strict){
    x.tested++;
    if(!x.low||lower(m,x.low))x.low=m;
    if(!x.high||m.peak>x.high.peak)x.high=m;
    if(m.flagged&&(!x.exceptions||m.flaggedTimely*x.exceptions.flaggedCount<x.exceptions.flaggedTimely*m.flagged))
      x.exceptions={shift:m.shift,flaggedCount:m.flagged,flaggedTimely:m.flaggedTimely};
    x.maxOpen=Math.max(x.maxOpen,m.unfinished);
    if(m.peak>s.base.space-s.reserve)add(x.insideReserve,m.shift);
    const reasons=failures(s,m,strict);
    if(reasons.length){
      x.firstFailure??={...m,reasons};
      add(x.failedShifts,m.shift);
    }
  }
  function* evaluate(s,d,batch,lead,dense,scope){
    const grid=cases(s,dense),x={lead,...totals()},byStart=new Map();
    const delays=lead===0?[0]:dense?unique([s.slip,0]):range(0,s.slip).reverse();
    let eligible=0;
    for(let i=0;i<batch.shifts;i++){
      const input=demand(s,batch.input[i]);
      for(const delay of delays){
        const changed=advance(s,input,lead-delay),cache=new Map();
        if(delay===delays[0])eligible+=changed.eligible;
        for(const c of grid){
          const request=C.request(s.base,c.start,c.duration,c.lag),key=[c.start,c.duration,request].join('/');
          if(!cache.has(key)){
            cache.set(key,runCase(s,d,changed.rows,c,scope));
            yield {phase:dense?'check':'screen',lead,shift:i+1,shifts:batch.shifts,checks:++x.checks};
          }
          const m={...cache.get(key),...c,delay,shift:i+1,changed:changed.changed};
          record(s,x,m,!dense);
          if(!dense&&x.firstFailure){
            for(const k of ['low','high','exceptions','maxOpen'])delete x[k];
            return x;
          }
          if(dense){
            const mark=c.duration?c.start:null;
            if(!byStart.has(mark))byStart.set(mark,{start:mark,peak:0,onTime:null,offered:0,failed:0});
            const k=byStart.get(mark);
            k.peak=Math.max(k.peak,m.peak);
            if(k.onTime===null||lower(m,k)){k.onTime=m.onTime;k.offered=m.offered;}
            if(failures(s,m).length)k.failed++;
          }
        }
      }
    }
    x.eligible=eligible;x.delays=delays;
    if(dense)x.byStart=[...byStart.values()];
    return x;
  }
  // Two ledgers joined by anonymous ID. Reordering a wave invalidates an
  // index-to-index comparison. Reject any change to a parcel or its promise.
  function paired(s,d,original,minutes,c,scope={}){
    const change=advance(s,original,minutes),map=new Map(),out={changed:change.changed,gained:0,lost:0};
    for(const [name,rows] of [['before',original],['after',change.rows]]){
      let queue;
      const m=runCase(s,d,rows,c,scope,r=>{
        queue=Q.measure(r,s.base.space);
        rows.forEach((row,i)=>{
          const end=r.items[i].end,ok=end!==null&&end<=row.due;
          if(name==='before'){map.set(row.ref,{row,ok});return;}
          const prior=map.get(row.ref),a=prior?.row;
          if(!a||a.due!==row.due||a.length!==row.length||a.mass!==row.mass||a.width!==row.width||
             a.height!==row.height||a.review!==row.review||
             a.at-row.at!==(a.at>=s.from*1000&&a.at<s.to*1000?minutes*60000:0))throw Error('Appointment pairing mismatch.');
          if(ok&&!prior.ok)out.gained++;
          if(!ok&&prior.ok)out.lost++;
          map.delete(row.ref);
        });
      });
      out[name]={...m,queue};
    }
    if(map.size||out.before.onTime+out.gained-out.lost!==out.after.onTime)throw Error('Changes do not balance.');
    return out;
  }
  const info=({shifts,offered,seeds})=>({shifts,offered,seeds});
  function* study(input,days,other){
    const s=normalize(input),d=C.layouts(s.base)[s.index],scope={};
    const [a,b]=P.batches(s.base.plan,days,other);
    const selection={...info(a),designs:[]};
    const leads=unique([...range(0,s.maxAdvance,s.step),s.maxAdvance]);
    let best=null,lead=null,check=null,comparison=null,checks=0;
    for(const candidate of leads){
      const x=yield* evaluate(s,d,a,candidate,false,scope);
      checks+=x.checks;
      selection.designs.push(x);
      if(!x.firstFailure){
        best=selection.designs.length-1;
        lead=candidate;
        break;
      }
    }
    if(best!==null){
      if(b){
        check={...info(b),...yield* evaluate(s,d,b,lead,true,scope)};
        checks+=check.checks;
      }
      const v=selection.designs[0].firstFailure||selection.designs[0].high;
      const {start,duration,lag,shift}=v,delay=lead?s.slip:0;
      comparison={start,duration,lag,shift,delay,...paired(s,d,demand(s,a.input[shift-1]),lead-delay,v,scope)};
    }
    const status=best===null?'no-fit':!check?'unchecked':check.firstFailure?'failed':'passed';
    return {version:1,source:a.seeds?'synthetic':'manifest',settings:s,layout:d,selection,best,lead,check,comparison,checks,status};
  }
  function run(...args){
    const g=study(...args);
    for(;;){const step=g.next();if(step.done)return step.value;}
  }
  function samples(){
    return [[810023700,810022011,810022016,810022001,810022007,810022010,810022023,790008].map(seed=>({seed})),
      range(820023001,820023024).map(seed=>({seed}))];
  }
  const demo=()=>run(example(),...samples());
  // Once a day informs a revision it is training evidence. Start the
  // second challenge on completely new days, including a new seed range.
  const extendedExample=()=>({...example(),step:10,slip:10,maxAdvance:35,reserve:15});
  const extendedSamples=()=>[[...samples()[0],{seed:820023006}],range(840023001,840023024).map(seed=>({seed}))];
  const extended=()=>run(extendedExample(),...extendedSamples());
  return Object.freeze({example,normalize,advance,demand,cases,runCase,failures,paired,study,run,samples,demo,extendedExample,extendedSamples,extended});
});
