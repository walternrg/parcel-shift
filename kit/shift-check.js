// Reconcile a saved shift from its rows and visits. This module can run
// offline without the scheduler, the motion solver or the CSV importer.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftCellCheck=make();
})(globalThis,function(){
  'use strict';

  const ids=['intake','transfer','exceptions','dispatch'];
  const whole=(n,lo,hi)=>Number.isSafeInteger(n)&&n>=lo&&n<=hi;
  const four=a=>Array.isArray(a)&&a.length===4;
  const measure=(n,max)=>Number.isFinite(n)&&n>0&&n<=max&&Math.round(n*1000)/1000===n;
  class Violation extends Error{}
  function expect(ok,message){
    if(!ok)throw new Violation(message);
  }

  // Intervals are half open. An unreleased place extends one tick past
  // cutoff so even units arriving at the final millisecond count. Use
  // numeric events to keep a 100,000-unit audit compact. Low four bits
  // hold a counter index and a direction (0 release, 1 acquire).
  const waiting=0,ready=1,stopped=2,seat=3;
  function interval(events,begin,end,counter=0){
    if(begin<end)events.push(16*begin+2*counter+1,16*end+2*counter);
  }
  function sweep(events,visit){
    const counts=Array(seat+4).fill(0);
    events.sort((a,b)=>a-b);
    for(let i=0;i<events.length;){
      const time=Math.floor(events[i]/16);
      // Inspect the net state after all simultaneous handoffs.
      while(i<events.length&&events[i]<16*(time+1)){
        const code=events[i++]%16;
        counts[Math.floor(code/2)]+=code%2?1:-1;
      }
      visit(time,counts);
    }
  }
  function peak(events){
    let high=0,at=0;
    sweep(events,(time,[used])=>{
      if(used>high){high=used;at=time;}
    });
    return [high,at];
  }
  function capacity(s){
    const t=s.totals;
    sweep(s.events,(_,counts)=>{
      let free=false;
      for(let k=0;k<t.servers;k++){
        expect(counts[seat+k]<=1,t.id+' service position double-booked.');
        if(!counts[seat+k]&&!counts[stopped])free=true;
      }
      const queued=counts[waiting];
      t.peakWaiting=Math.max(t.peakWaiting,queued);
      expect(queued<=s.buffer,t.id+' waiting buffer exceeded.');
      expect(!free||!queued,t.id+' idle with waiting work.');
      expect(!counts[ready]||(!free&&queued===s.buffer),t.id+' available during a delayed handoff.');
    });
  }
  function station(plan,id,i,end){
    const powered=plan.automated&&i===1,n=powered?1:plan.staff[i],buffer=plan.buffers[i];
    expect(whole(n,1,4)&&(!powered||plan.staff[i]===0)&&whole(buffer,0,200),
      'Invalid staffing or buffer size.');
    const seconds=plan.seconds[i],work=Math.round(seconds*1000);
    expect(Number.isFinite(seconds)&&whole(work,powered?0:100,3600000)&&work/1000===seconds,
      'Invalid service time.');
    const stop=plan.outage,events=[];
    const from=stop.station===id?stop.start*60000:end;
    const to=stop.station===id?(stop.start+stop.duration)*60000:end;
    interval(events,from,to,stopped);
    const totals={id,servers:n,entered:0,started:0,finished:0,released:0,
      peakWaiting:0,waiting:0,working:0,blocked:0,busyMs:0,blockedMs:0,waitMs:0,downMs:to-from};
    return {powered,work,from,to,buffer,totals,events};
  }
  function checkVisit(v,s,destination,end,where,cycle,extra){
    const {work,entered,start,finish,left,slot}=v;
    const {from,to,totals:t}=s;
    expect(work===s.work+extra+(s.powered?cycle:0)&&work>0,where+'invalid service budget.');
    expect(start===null||whole(start,entered,end),where+'service starts outside the visit.');
    interval(s.events,entered,start??end+1,waiting);
    t.entered++;
    t.waitMs+=(start??end)-entered;
    if(start===null){
      expect(slot===null&&finish===null&&left===null,where+'waiting work has a seat or outcome.');
      t.waiting++;
      return;
    }
    expect(whole(slot,0,t.servers-1),where+'unknown service position.');
    expect(start<from||start>=to,where+'service starts during a stop.');
    t.started++;
    interval(s.events,start,left??end+1,seat+slot);
    // Work excludes the overlap with downtime. A unit may finish exactly
    // when the outage starts, then leave while the station is stopped.
    const until=finish??end;
    const paused=Math.max(0,Math.min(until,to)-Math.max(start,from));
    const served=until-start-paused;
    if(finish===null){
      expect(left===null&&served<work,where+'unfinished service should have completed.');
      t.working++;
    }else{
      expect(whole(finish,start+1,end)&&served===work&&!(from<finish&&finish<=to),
        where+'service clock disagrees with work and downtime.');
      t.finished++;
      if(left===null)t.blocked++;
      else{
        expect(whole(left,finish,end),where+'release precedes completion or exceeds cutoff.');
        t.released++;
      }
      if(destination)interval(destination.events,finish,left??end+1,ready);
      t.blockedMs+=(left??end)-finish;
    }
    t.busyMs+=served;
  }

  // Match the original measurements against the physical screen BEFORE
  // looking up an exact or grouped estimate for the powered cycle.
  const key=r=>[r.mass,r.length,r.width,r.height].join('/');
  function routing({plan,profiles,grouped}){
    expect(typeof grouped==='boolean'&&Array.isArray(profiles)&&profiles.length<=12,'Invalid line profiles.');
    const cycles=new Map(),used=new Set(),sizes=new Set();
    for(const {config:c,summary:s} of profiles){
      expect(['mass','length','width','height'].every(k=>Number.isFinite(c[k]))&&
        !cycles.has(key(c))&&c.jam===false&&
        ['gear','speed','mu','resistance','accel','delay'].every(k=>Number.isFinite(c[k])&&c[k]===plan[k])&&
        ['complete','stall','overrun','load','unstable','blocked','timeout'].includes(s.end)&&
        whole(s.duration,s.end==='complete'?1:0,60000),'Invalid or inconsistent line profile.');
      cycles.set(key(c),s);
    }
    function inspect(row,item,where){
      const {mass,length:l,width:w,height:h}=row;
      let reason='',cycle=0;
      if(row.review)reason='review';
      else if(plan.automated){
        if(mass>50)reason='overweight';
        else if(w>.58)reason='wide';
        else if(l<.6)reason='short';
        else if(l>.72)reason='long';
        else if(3*Math.round(1000*h)>2*Math.round(1000*l))reason='tall';
        else if(mass<1||w<.15||h<.1)reason='outside-model';
        else{
          const exact=key(row);
          if(sizes.size<=12)sizes.add(exact);
          const k=grouped?key({mass:5*Math.ceil(mass/5),length:.6,width:.38,height:.32}):exact;
          const profile=cycles.get(k);
          expect(profile,where+'missing powered line profile.');
          used.add(k);
          if(profile.end==='complete')cycle=profile.duration;
          else reason='line-'+profile.end;
        }
      }
      expect(item.route===(reason?'exceptions':'transfer')&&item.reason===reason,where+'invalid route or reason.');
      return cycle;
    }
    function finish(){
      expect(used.size===cycles.size&&grouped===(sizes.size>12),'Unexpected profile or grouping.');
    }
    return {inspect,finish};
  }

  function audit(report,downstream){
    const {plan,rows,items,summary,stations}=report||{};
    expect(whole(plan?.minutes,30,1440)&&typeof plan.automated==='boolean'&&
      four(plan.staff)&&four(plan.buffers)&&four(plan.seconds),'Invalid shift settings.');
    expect(plan.benchHandling===undefined||plan.benchHandling===false||
      (plan.benchHandling===true&&plan.automated),'Invalid handling setting.');
    const end=plan.minutes*60000,stop=plan.outage;
    expect(ids.includes(stop?.station)&&whole(stop.start,0,plan.minutes)&&whole(stop.duration,0,plan.minutes-stop.start),
      'Invalid station stop.');
    expect(Array.isArray(rows)&&whole(rows.length,1,100000)&&Array.isArray(items)&&items.length===rows.length,
      'Expected exactly one result per manifest row.');
    expect(four(stations)&&summary,'Missing station or shift totals.');
    const areas=ids.map((id,i)=>station(plan,id,i,end));
    const counts={offered:rows.length,completed:0,onTime:0,late:0,unfinished:0,outside:0,exceptions:0};
    const seen=new Set(),route=routing(report),reasons=new Map(),outside=[],open=[],durations=[];
    let previous=0;
    for(let i=0;i<rows.length;i++){
      const row=rows[i],item=items[i],where='Row '+(i+1)+', ';
      expect(typeof row?.ref==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(row.ref)&&
        !seen.has(row.ref)&&row.ref===item?.ref,where+'missing, duplicate or reordered reference.');
      seen.add(row.ref);
      expect(whole(row.at,previous,end)&&whole(row.due,row.at,end)&&typeof row.review==='boolean'&&
        measure(row.mass,1000000)&&measure(row.length,1000)&&measure(row.width,1000)&&measure(row.height,1000),
        where+'invalid arrival, promise or measurements.');
      previous=row.at;
      const cycle=route.inspect(row,item,where);
      if(item.reason){
        counts.exceptions++;
        reasons.set(item.reason,(reasons.get(item.reason)||0)+1);
      }
      const visits=item.visits,path=[areas[0],areas[item.route==='transfer'?1:2],areas[3]];
      expect(Array.isArray(visits)&&visits.length<=3,where+'invalid visit list.');
      for(let j=0;j<visits.length;j++){
        const v=visits[j];
        expect(v?.station===path[j].totals.id&&whole(v.entered,row.at,end)&&
          (!j||visits[j-1].left===v.entered),where+'invalid path or custody gap.');
        const allowance=cycle&&plan.benchHandling?areas[1].work:0;
        const load=allowance>>1;
        checkVisit(v,path[j],path[j+1],end,where,cycle,[load,-allowance,allowance-load][j]);
        if(j<2)expect((v.left!==null)===(j+1<visits.length),where+'unaccounted station release.');
        else if(!downstream)expect(v.left===v.finish,where+'dispatch completion must release the unit.');
      }
      const exit=visits.length===3?visits[2].left:null;
      expect(item.end===exit,where+'dispatch outcome disagrees with visits.');
      if(!visits.length)counts.outside++;
      const admitted=visits.length?visits[0].entered:end+1;
      interval(areas[0].events,row.at,admitted,ready);
      interval(outside,row.at,admitted);
      interval(open,row.at,exit??end+1);
      if(exit===null)counts.unfinished++;
      else{
        counts.completed++;
        if(exit<=row.due)counts.onTime++;
        else counts.late++;
        durations.push(exit-row.at);
      }
    }
    route.finish();
    [counts.peakOutside,counts.peakAt]=peak(outside);
    [counts.peakOpen,counts.peakOpenAt]=peak(open);
    durations.sort((a,b)=>a-b);
    counts.p95=durations[Math.ceil(durations.length*.95)-1]??null;
    for(const [key,value] of Object.entries(counts))
      expect(summary[key]===value,'Incorrect shift total for '+key+'.');
    const breakdown=summary.breakdown;
    expect(breakdown&&typeof breakdown==='object'&&!Array.isArray(breakdown)&&
      Object.keys(breakdown).length===reasons.size&&[...reasons].every(([k,n])=>breakdown[k]===n),
      'Incorrect exception breakdown.');
    for(const [i,s] of areas.entries()){
      capacity(s);
      const t=s.totals;
      for(const [key,value] of Object.entries(t))
        expect(stations[i]?.[key]===value,'Incorrect '+t.id+' total for '+key+'.');
    }
  }
  function check(report,downstream=false){
    try{audit(report,downstream===true);return {ok:true,errors:[]};}
    catch(e){
      // Never include raw CSV cells, identifiers or runtime error messages.
      return {ok:false,errors:[e instanceof Violation?e.message:'Unreadable shift records.']};
    }
  }
  return Object.freeze({check});
});
