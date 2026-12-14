/* A reversible, single-hub view of one original consignment. Times are
 * integer milliseconds since network start. Pose never advances the model. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftDock=make();
})(globalThis,function(){
  'use strict';
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const ease=t=>t*t*(3-2*t);
  // Integrate a straight run with linear acceleration and braking.
  function glide(t,r=.16){
    if(t<=0)return 0;
    if(t>=1)return 1;
    if(t<r)return t*t/(2*r*(1-r));
    if(t>1-r)return 1-(1-t)*(1-t)/(2*r*(1-r));
    return (t-r/2)/(1-r);
  }
  const X0=-6.4,scanX=-3.534,gate=2.844,bed=5.735;
  const loadMs=4800,driveMs=2400;
  const lerp=(a,b,t)=>t<=0?a:t>=1?b:a+(b-a)*t;
  // Compress only periods in which there is no movement. Preserve the
  // processing event boundaries and the clock at every intermediate pose.
  function scale(start,end,intervals){
    const keys=[...new Set([start,end,...intervals.flat().filter(t=>t>start&&t<end)])].sort((a,b)=>a-b);
    let length=0;
    const spans=[];
    for(let i=1;i<keys.length;i++){
      const a=keys[i-1],b=keys[i];
      const active=intervals.some(([l,r])=>a<r&&b>l);
      const duration=active?b-a:Math.min(1200,b-a);
      spans.push({a,b,u:length,v:length+duration,fast:duration<b-a});
      length+=duration;
    }
    function toTime(pos){
      if(!spans.length)return start;
      const s=spans.find(s=>pos<s.v)||spans.at(-1);
      return Math.round(lerp(s.a,s.b,(pos-s.u)/(s.v-s.u)));
    }
    function toPosition(at){
      if(!spans.length)return 0;
      const s=spans.find(s=>at<s.b)||spans.at(-1);
      return lerp(s.u,s.v,(at-s.a)/(s.b-s.a));
    }
    return {length,spans,toTime,toPosition};
  }
  function create(side){
    const {hub,p,departAt:departure,loaded,planned}=side;
    const [inbound,ready,cutoff]=side.at;
    const events=(p.floor||[]).filter(e=>e.hub===hub);
    const offered=events.find(e=>e.type==='offer')?.at;
    const moves=events.filter(e=>e.type==='depart');
    const start=inbound??p.end;
    const present=inbound!=null&&offered!=null&&!events.some(e=>e.type==='refuse');
    const complete=ready!=null;
    const stopHere=complete?ready:p.hub===hub?p.end:start;
    // A zero lead time records a booking but cannot resolve a physical
    // transfer. Freeze at the gate rather than invent an instant load.
    const unresolved=loaded&&(departure==null||cutoff==null||departure-cutoff<loadMs);
    const canLoad=loaded&&complete&&ready<=cutoff&&!unresolved;
    const canDrive=departure!=null&&!unresolved;
    const end=inbound==null?start:Math.max(start,stopHere,complete&&canDrive?departure+driveMs:stopHere);
    const points=[X0];
    if(moves.length===3&&complete)points.push(scanX,-.33,gate);
    else for(let i=0;i<moves.length;i++)points.push(lerp(X0,gate,(i+1)/(moves.length+(complete?0:1))));
    const runs=moves.map((e,i)=>{
      const a=e.launchAt??e.at;
      return {a,b:a+e.duration,from:points[i],to:points[i+1],label:e.to};
    });
    const services=events.filter(e=>e.type==='start').map(e=>({a:e.at,b:e.at+e.duration,label:e.station}));
    const intervals=runs.map(({a,b})=>[a,b]);
    for(const s of services){
      // Short gestures during a service, then the box stays on that station.
      intervals.push([s.a,Math.min(s.b,s.a+1800)]);
    }
    if(canLoad)intervals.push([cutoff,cutoff+loadMs]);
    if(canDrive)intervals.push([departure,departure+driveMs]);
    if(cutoff!=null)intervals.push([cutoff-250,cutoff+250]);
    const guide=scale(start,end,intervals);
    function sample(time){
      const at=clamp(Math.round(time),start,end);
      const sealed=cutoff!=null&&at>=cutoff;
      let x=X0,scan=null,action='Waiting for intake';
      if(!present)action=(inbound==null?'No arrival at ':'No floor intake at ')+hub;
      else if(complete&&at>=ready)action='Ready at gate';
      else if(offered!=null&&at>=offered)action='Waiting on floor';
      for(const r of runs){
        if(at<r.a)break;
        if(at<r.b){
          x=lerp(r.from,r.to,glide((at-r.a)/(r.b-r.a)));
          action='Moving to '+r.label;break;
        }
        x=r.to;
      }
      for(const s of services)if(at>=s.a&&at<s.b){
        action='Processing · '+s.label;
        if(x===scanX&&at-s.a<1800)scan=(at-s.a)/Math.min(1800,s.b-s.a);
      }
      let bridge=0,transfer=0;
      const truck=canDrive?1.44*clamp((at-departure)/driveMs)**2:0;
      if(present&&complete&&at>=ready&&sealed){
        if(canLoad){
          const t=at-cutoff;
          bridge=ease(clamp(t/500))*ease(clamp((loadMs-t)/500));
          transfer=glide((t-500)/(loadMs-1000),.22);
          x=lerp(gate,bed,transfer)+truck;
          action=t<500?'Extending bridge':transfer<1?'Loading · '+planned:
            at<departure?'On board · '+planned:'Departed · '+planned;
        }else if(unresolved)action='Booked · No loading interval';
        else action=side.trip?'Waiting for '+side.trip:'No onward booking';
      }else if(sealed&&!loaded&&complete&&at<ready)action+=' · Cutoff passed';
      if(!complete&&present&&at===end)action='No dispatch scan · '+hub;
      return {at,x,truck,bridge,transfer,scan,action,planned,present,sealed,
        compressed:!!guide.spans.find(s=>at>=s.a&&at<s.b)?.fast};
    }
    // The final network result is contextual. The local camera stops as
    // this vehicle clears its berth, never simulating an entire road trip.
    const marks=[start,ready??end,clamp(cutoff??end,start,end),end];
    return Object.freeze({start,end,marks,guide,sample,ready,cutoff,departure,unresolved,runs});
  }
  return Object.freeze({create});
});
