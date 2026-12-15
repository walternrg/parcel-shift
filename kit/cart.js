// One dedicated operator, one returning cart and one finite dispatch buffer.
// The shift engine advances only when a real visit or cart event requires it.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./shift.js'),require('./cart-motion.js'));
  else root.ShiftCart=make(root.ShiftCell,root.ShiftCartMotion);
})(globalThis,function(S,M){
  'use strict';
  const defaults=Object.freeze({...M.defaults,capacity:90,batch:2,spaces:12,wait:6,load:2.5,unload:2.5,turn:4,breakAt:0,pause:0});
  const ranges={capacity:[.1,500],batch:[1,2],spaces:[2,200],wait:[0,180],load:[1,120],unload:[1,120],turn:[2,120],breakAt:[0,1440],pause:[0,1440]};
  const milli=x=>Math.round(1000*x);
  function normalize(input={}){
    const p={...defaults,...M.normalize(input)};
    if(Object.keys(input).some(k=>!Object.hasOwn(defaults,k)))throw RangeError('Unknown cart setting.');
    for(const [k,[lo,hi]] of Object.entries(ranges)){
      const v=Object.hasOwn(input,k)?input[k]:defaults[k];
      if(!Number.isFinite(v)||v<lo||v>hi||(['batch','spaces','breakAt','pause'].includes(k)?!Number.isInteger(v):milli(v)/1000!==v))
        throw RangeError('Check '+k+' ('+lo+' to '+hi+').');
      p[k]=v;
    }
    return p;
  }
  const example=()=>({...S.defaults('parcel'),staff:[1,0,1,2],benchHandling:true});
  function run(shiftPlan=example(),input,settings={},scope){
    const plan=normalize(settings),trips=[],items=[],stage=[],cache=new Map();
    const {spaces,batch,capacity}=plan,wait=milli(plan.wait),turn=milli(plan.turn);
    const empty=M.run(plan,0);
    let rest=null,free=0,peakStaged=0,peakAt=0;
    function leg(kg){
      if(!cache.has(kg))cache.set(kg,M.run(plan,kg));
      return cache.get(kg);
    }
    function exclude(row){
      if(row.length>1.56||row.width>.72||row.height>.8)return 'size';
      if(row.mass>capacity)return 'weight';
      if(!empty.ok)return 'return';
      return leg(row.mass).reason;
    }
    function gate(rows,end){
      const bell=plan.breakAt*60000;
      if(bell+plan.pause*60000>end)throw RangeError('Planned break must fit within the shift.');
      for(const r of rows)items.push({ref:r.ref,reason:'',trip:null,end:null});
      return (now,pending)=>{
        // Special loads stay visible in a separate unresolved count.
        // A full staging buffer blocks the actual dispatch service positions.
        const regular=[];
        for(const q of pending){
          const reason=exclude(rows[q.j]);
          if(reason){items[q.j].reason=reason;q.take();}
          else regular.push(q);
        }
        function fill(){
          while(stage.length<spaces&&regular.length){
            const q=regular.shift();q.take();stage.push({j:q.j,at:now});
          }
        }
        fill();
        if(plan.pause&&!rest&&now===bell){
          // Finish active work and both turns before leaving the cart.
          const start=Math.max(now,free);
          rest={start,end:start+plan.pause*60000};
          free=rest.end;
        }
        let wake=free>now?free:Infinity;
        if(free<=now&&stage.length){
          const first=stage[0],a=rows[first.j],b=stage.length>1?rows[stage[1].j]:null;
          const join=batch===2&&a.length<=.78&&a.mass<capacity;
          if(join&&!b&&now<first.at+wait)wake=first.at+wait;
          else{
            const sum=b?(milli(a.mass)+milli(b.mass))/1000:0;
            const pair=join&&b&&b.length<=.78&&sum<=capacity&&leg(sum).ok;
            const indices=stage.splice(0,pair?2:1).map(x=>x.j);
            const mass=pair?sum:a.mass,travel=leg(mass);
            const start=now,depart=start+milli(plan.load),arrive=depart+travel.duration;
            const delivered=arrive+milli(plan.unload),back=delivered+turn,home=back+empty.duration,ready=home+turn;
            for(const j of indices){
              items[j].trip=trips.length;
              if(delivered<=end)items[j].end=delivered;
            }
            trips.push({indices,mass,start,depart,arrive,delivered,back,home,ready});
            free=wake=ready;
            fill();
          }
        }
        if(stage.length>peakStaged){peakStaged=stage.length;peakAt=now;}
        return plan.pause&&now<bell?Math.min(wake,bell):wake;
      };
    }
    const floor=S.connect(shiftPlan,input,gate,scope);
    let delivered=0,onTime=0,riding=0,special=0,paired=0;
    const reasons={};
    for(let j=0;j<items.length;j++){
      const x=items[j];
      if(x.reason){special++;reasons[x.reason]=(reasons[x.reason]||0)+1;}
      else if(x.end!==null){delivered++;if(x.end<=floor.rows[j].due)onTime++;}
      else if(x.trip!==null)riding++;
    }
    for(const t of trips)if(t.indices.length===2)paired++;
    const offered=items.length,unfinished=offered-delivered,upstream=floor.summary.unfinished;
    const summary={offered,onTime,late:delivered-onTime,unfinished,delivered,special,staged:stage.length,riding,upstream,
      peakStaged,peakAt,trips:trips.length,paired,reasons};
    if(unfinished!==upstream+riding+special+stage.length)throw Error('Unaccounted transfer.');
    return {floor,plan,trips,items,summary,rest};
  }
  function compare(shiftPlan=example(),rows,current={},trial={distance:5}){
    const base=run(shiftPlan,rows,current);
    const proposal=run(shiftPlan,base.floor.rows,{...base.plan,...trial});
    return difference(base,proposal);
  }
  // Only the floor changes policy. Staged freight always departs FIFO.
  function order(shiftPlan=example(),rows,settings={},extraSeconds=0){
    const p=S.normalize(shiftPlan);
    if(!Number.isFinite(extraSeconds)||extraSeconds<0||extraSeconds>3600||
      milli(extraSeconds)/1000!==extraSeconds||milli(p.seconds[0])+milli(extraSeconds)>3600000)
      throw RangeError('Check added pick time. Total intake must stay within 3,600 seconds.');
    const base=run({...p,priority:false},rows,settings);
    const seconds=p.seconds.slice();
    seconds[0]=(milli(p.seconds[0])+milli(extraSeconds))/1000;
    return difference(base,run({...p,priority:true,seconds},base.floor.rows,base.plan));
  }
  function difference(base,proposal){
    const gained=[],lost=[];
    base.floor.rows.forEach((r,j)=>{
      const a=base.items[j].end,b=proposal.items[j].end;
      const before=a!==null&&a<=r.due,after=b!==null&&b<=r.due;
      if(before!==after)(after?gained:lost).push(r.ref);
    });
    return {base,trial:proposal,gained,lost};
  }
  function changes({base,trial}){
    const output=['ref,arrival_s,due_s,current_dispatch_s,current_trip,current_bay_s,current_result,trial_dispatch_s,trial_trip,trial_bay_s,trial_result,deadline_change'];
    const time=t=>t===null?'':t/1000;
    const columns=(r,j)=>{
      const item=r.items[j];
      const status=item.reason|| (item.end===null?'unfinished':item.end<=r.floor.rows[j].due?'on_time':'late');
      return [time(r.floor.items[j].end),item.trip===null?'':item.trip+1,time(item.end),status];
    };
    base.floor.rows.forEach((r,j)=>{
      const x=columns(base,j),y=columns(trial,j);
      const change=(x[3]==='on_time')===(y[3]==='on_time')?'same':x[3]==='on_time'?'lost':'gained';
      output.push([r.ref,time(r.at),time(r.due),...x,...y,change].join(','));
    });
    return output.join('\n')+'\n';
  }
  return Object.freeze({example,defaults,normalize,run,compare,order,changes});
});
