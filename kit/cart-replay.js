// Seek the ledger in either direction. Intervals are closed at the start
// and open at the end, including the last millisecond of a shift.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cart-motion.js'));
  else root.ShiftCartReplay=make(root.ShiftCartMotion);
})(globalThis,function(M){
  'use strict';
  const order=(x,y)=>x-y;
  function count(a,t){
    let lo=0,hi=a.length;
    while(lo<hi){
      const m=(lo+hi)>>>1;
      if(a[m]<=t)lo=m+1;else hi=m;
    }
    return lo;
  }
  function create(report){
    const {floor,items,trips,plan}=report,end=floor.plan.minutes*60000;
    const {distance}=plan,empty=M.run(plan,0);
    const arrived=[],admitted=[],special=[],removed=[],delivered=[],due=[],starts=[],holds=[],leaves=[];
    const turned=[];
    let focus=-1,best=-Infinity;
    trips.forEach((t,k)=>{
      starts.push(t.start);
      for(const _ of t.indices)removed.push(t.start);
      // Open on a mid-aisle load from a busy interval when available.
      const score=(t.arrive<=end?3:0)+t.indices.length-Math.abs(t.depart/end-.35);
      if(score>best){focus=k;best=score;}
    });
    items.forEach((item,j)=>{
      const row=floor.rows[j],visit=floor.items[j].visits[2],release=floor.items[j].end;
      arrived.push(row.at);
      if(visit&&visit.finish!==null){
        holds.push(visit.finish);
        if(release!==null)leaves.push(release);
      }
      if(release!==null)(item.reason?special:admitted).push(release);
      if(item.end!==null){delivered.push(item.end);if(item.end<=row.due)due.push(item.end);}
    });
    for(const a of [admitted,special,delivered,due,holds,leaves])a.sort(order);
    for(let j=0;j<trips.length;j++){
      const t=trips[j];turned.push(t.delivered,t.home);
    }
    function totals(ms){
      const released=count(admitted,ms),off=count(special,ms),loaded=count(removed,ms),done=count(delivered,ms);
      const offered=count(arrived,ms);
      return {arrived:offered,upstream:offered-released-off,special:off,waiting:released-loaded,riding:loaded-done,
        completed:done,onTime:count(due,ms),held:count(holds,ms)-count(leaves,ms)};
    }
    const midpoint=k=>Math.min(end,Math.floor((trips[k].depart+trips[k].arrive)/2));
    let cached=-1,loaded;
    function sample(ms){
      if(!Number.isSafeInteger(ms)||ms<0||ms>end)throw RangeError('Time outside the cart shift.');
      const j=count(starts,ms)-1,t=trips[j];
      const frame={...totals(ms),ms,distance,phase:'waiting',progress:0,trip:null,pieces:[],payload:0,
        x:0,v:0,a:0,force:0,loadedDistance:Math.max(0,j)*distance,emptyDistance:Math.max(0,j)*distance};
      if(t){
        const section=(phase,from,to)=>{
          frame.phase=phase;frame.progress=(ms-from)/(to-from);
        };
        if(ms<t.ready)frame.trip=j;
        if(ms<t.delivered){frame.payload=t.mass;frame.pieces=t.indices.map(i=>floor.rows[i]);}
        if(ms<t.depart)section('loading',t.start,t.depart);
        else if(ms<t.arrive){
          section('outbound',t.depart,t.arrive);
          if(cached!==j){loaded=M.run(plan,t.mass);cached=j;}
          Object.assign(frame,loaded.sample(ms-t.depart));
        }else if(ms<t.back){
          frame.x=distance;
          if(ms<t.delivered)section('unloading',t.arrive,t.delivered);
          else section('turnDock',t.delivered,t.back);
        }else if(ms<t.home){
          section('return',t.back,t.home);
          const q=empty.sample(ms-t.back);
          frame.x=distance-q.x;frame.v=-q.v;frame.a=-q.a;frame.force=-q.force;
        }else if(ms<t.ready)section('turnOrigin',t.home,t.ready);
        frame.loadedDistance+=ms<t.arrive?frame.x:distance;
        frame.emptyDistance+=ms<t.back?0:distance-frame.x;
      }
      frame.off=!!report.rest&&ms>=report.rest.start&&ms<report.rest.end;
      frame.travel=frame.loadedDistance+frame.emptyDistance;
      frame.turns=count(turned,ms);
      return frame;
    }
    return {sample,totals,end,midpoint,focus:focus<0?Math.min(end,floor.rows[0].at):midpoint(focus)};
  }
  return Object.freeze({create});
});
