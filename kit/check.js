/* Inspect a saved report independently of the model, its queue and its planner.
 * All durations are in integer milliseconds. Distances include partial journeys.
 * Reports are aggregates. Passing does not establish individual parcel identity. */
(function(root,make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.ShiftCheck = make();
})(globalThis,function() {
  'use strict';

  const kinds = ['regular','flag','heavy'];
  const range = (x,a,b) => Number.isFinite(x) && x >= a && x <= b;
  const whole = (x,a=0,b=Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(x) && x >= a && x <= b;
  const laneKeys = ['laneWaiting','laneWaitMs','laneBlocks','laneRefused'];
  const close = (x,y) => Math.abs(x-y) <= 1e-9*Math.max(1,Math.abs(y));
  const label = (from,to) => from+' → '+to;
  function requireThat(pass,reason) {
    if (!pass) throw new Error('Shift check failed. '+reason);
  }

  // This independent reader applies the two input counters only. It never
  // draws service times, chooses a station or replays the simulation.
  function draw(seed,n,key) {
    const avalanche=(value,shift,multiplier)=>Math.imul(value^(value>>>shift),multiplier);
    const bits=seed^Math.imul(0x9e3779b1,n)^Math.imul(0x85ebca6b,key);
    const next=avalanche(avalanche(bits,16,0x7feb352d),15,0x846ca68b);
    return ((next^(next>>>16))>>>0)/4294967296;
  }
  function arrivals(c,now,end) {
    const {seed,minutes,volume,feed,flagPct,heavyPct,pattern}=c;
    requireThat(whole(volume,1,100000) && whole(seed,0,0xffffffff) && range(flagPct,0,100) &&
      range(heavyPct,0,100-flagPct+1e-12) && ['even','front','waves'].includes(pattern),'Invalid arrival settings.');
    if (feed!==undefined) requireThat(Array.isArray(feed) && feed.length===volume,'Invalid arrival list.');
    const keys=feed?new Uint8Array(100001):null;
    const windows=Math.ceil(minutes/30), times=[], totals={regular:0,flag:0,heavy:0};
    const first={regular:Infinity,flag:Infinity,heavy:Infinity};
    let prev=0;
    for (let i=1;i<=volume;i++) {
      let at,kind;
      if (feed) {
        const r=feed[i-1];
        requireThat(whole(r?.at,prev,end) && kinds.includes(r.kind),'Invalid arrival '+i+'.');
        const key=r.key===undefined?i:r.key;
        requireThat(whole(key,1,100000)&&!keys[key],'Invalid or duplicate arrival key at row '+i+'.');
        keys[key]=1;
        at=r.at;kind=r.kind;prev=at;
      } else {
        const rank=(i-1+draw(seed,i,1))/volume;
        const bin=rank*windows,window=Math.floor(bin);
        const elapsed=pattern==='even'?rank*end:pattern==='front'?rank*.6*end:
          (window+(bin-window)*.6)*end/windows;
        at=Math.min(end-1,Math.floor(elapsed));
        const u=100*draw(seed,i,2);
        kind=u<flagPct?'flag':u<flagPct+heavyPct?'heavy':'regular';
      }
      if(at<=now){times.push(at);totals[kind]++;first[kind]=Math.min(first[kind],at);}
    }
    return {times,totals,first};
  }

  // Use an unpadded grid and walk a complete flood from each origin. Obstacles
  // block travel. A station terminates a path even when it is not our target.
  function floor(c,plan) {
    const {width:w,depth:h,stations,obstacles}=c;
    requireThat(whole(w,4,200)&&whole(h,4,200)&&range(c.speed,.2,5),'Invalid room or speed.');
    requireThat(Array.isArray(stations)&&whole(stations.length,2,64)&&
      Array.isArray(obstacles)&&obstacles.length<=100,'Invalid floor inventory.');
    requireThat(plan?.ok===true && Array.isArray(plan.paths),'Missing route plan.');
    const board=new Int8Array(w*h), nodes=new Map(), paths=new Map();
    const cell=p=>p.y*w+p.x;
    const inside=p=>whole(p?.x,0,w-1)&&whole(p?.y,0,h-1);
    for (const ob of obstacles) {
      requireThat(inside(ob)&&whole(ob.w,1,w-ob.x)&&whole(ob.h,1,h-ob.y),'Obstacle outside the floor.');
      for(let y=ob.y;y<ob.y+ob.h;y++)for(let x=ob.x;x<ob.x+ob.w;x++){
        requireThat(!board[y*w+x],'Overlapping obstacles.');
        board[y*w+x]=-1;
      }
    }
    let source;
    for(const s of stations){
      requireThat(inside(s)&&!board[cell(s)],'Station overlaps another item or is outside the floor.');
      board[cell(s)]=1;
      requireThat(typeof s.id==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]{0,23}$/.test(s.id)&&!nodes.has(s.id),
        'Unknown or duplicate station ID.');
      requireThat(['source','process','sink'].includes(s.type)&&Array.isArray(s.routes)&&s.routes.length<=256&&
        whole(s.servers,1,64)&&whole(s.capacity,s.servers,100000)&&range(s.seconds,.1,3600)&&
        range(s.variation,0,90),s.id+' has invalid station settings.');
      const node={s,inbound:[],outbound:[],stops:[],stopped:false,earliest:kinds.map(()=>Infinity),mask:0};
      nodes.set(s.id,node);
      if(s.type==='source'){
        requireThat(!source,'Multiple sources.');
        source=node;
      }
    }
    requireThat(source,'No source.');
    for(const from of nodes.values()){
      for(const r of from.s.routes){
        const to=nodes.get(r?.to);
        requireThat(to&&to!==source&&from.s.type!=='sink'&&[...kinds,'any'].includes(r.when)&&
          whole(r.weight,1,1000),'Invalid route from '+from.s.id+'.');
        const key=label(from.s.id,r.to);
        if(!paths.has(key)){
          const edge={from,to,key,mask:0};
          paths.set(key,edge);from.outbound.push(edge);to.inbound.push(edge);
        }
      }
      if(from.s.type==='sink') continue;
      kinds.forEach((kind,index)=>{
        const match=from.s.routes.some(r=>r.when===kind)?kind:'any';
        const routes=from.s.routes.filter(r=>r.when===match);
        requireThat(routes.length,from.s.id+' cannot route '+kind+'.');
        for(const r of routes)paths.get(label(from.s.id,r.to)).mask|=1<<index;
      });
    }
    // A visited set independent of station ordering also rejects cycles.
    const order=[],visited=new Set(),active=new Set();
    function visit(n) {
      requireThat(!active.has(n),'Loop at '+n.s.id+'.');
      if(visited.has(n))return;
      active.add(n);
      for(const edge of n.outbound)visit(edge.to);
      visited.add(n);active.delete(n);order.unshift(n);
    }
    visit(source);
    requireThat(visited.size===nodes.size,'Unreachable stations.');
    requireThat(plan.paths.length===paths.size,'Missing or duplicate path.');
    for(const p of plan.paths){
      const edge=paths.get(label(p?.from,p?.to));
      requireThat(edge&&!edge.route&&p.from===edge.from.s.id&&p.to===edge.to.s.id,'Unknown or duplicate path.');
      edge.route=p;
    }
    const dist=new Int32Array(w*h),queue=new Int32Array(w*h);
    for(const n of order){
      if(!n.outbound.length)continue;
      dist.fill(-1);
      const start=cell(n.s);
      let head=0,tail=1;
      queue[0]=start;dist[start]=0;
      function add(k,d){
        if(board[k]===-1||dist[k]!==-1)return;
        dist[k]=d;
        if(board[k]===0)queue[tail++]=k;
      }
      while(head<tail){
        const k=queue[head++], d=dist[k]+1;
        if(k%w!==0)add(k-1,d);
        if(k%w!==w-1)add(k+1,d);
        if(k>=w)add(k-w,d);
        if(k+w<dist.length)add(k+w,d);
      }
      for(const edge of n.outbound){
        const {points,distance}=edge.route,goal=cell(edge.to.s);
        requireThat(whole(distance,1,w*h-1)&&distance===dist[goal]&&Array.isArray(points)&&
          points.length===distance+1,edge.key+' has incorrect path length.');
        let last;
        for(let i=0;i<=distance;i++){
          const p=points[i];
          requireThat(inside(p)&&dist[cell(p)]===i&&(i===0?cell(p)===start:
            Math.abs(p.x-last.x)+Math.abs(p.y-last.y)===1)&&
            (i===distance?cell(p)===goal:i===0||!board[cell(p)]),edge.key+' has a bad path step at '+i+'.');
          last=p;
        }
        edge.ms=c.laneGap?distance*Math.ceil(1000/c.speed):Math.ceil(1000*distance/c.speed);
      }
    }
    return {nodes,paths,order,source};
  }

  // No booking log is needed for a necessary capacity bound. Every launched
  // transfer has a booked visit to each resource on its path. The completed
  // subset must also fit inside a shorter window ending before the cutoff.
  function aisleAudit(c,now) {
    const step=Math.ceil(1000/c.speed);
    const gap=Math.max(step,Math.round(c.laneGap*1000));
    const area=c.width*c.depth, slots=area*3;
    const tile=p=>p.x+p.y*c.width;
    const demand=new Uint32Array(slots), active=[];
    // A cell has one key. Horizontal and vertical segments get disjoint keys,
    // with the two directions of each segment intentionally sharing a key.
    function visit({points},fn) {
      let prior=tile(points[0]);
      for(let i=1;i<points.length;i++){
        const next=tile(points[i]);
        const group=points[i].x===points[i-1].x?2:1;
        fn(group*area+Math.min(prior,next),(i-1)*step);
        if(i<points.length-1)fn(next,i*step);
        prior=next;
      }
    }
    function windows() {
      const uses=new Uint32Array(slots), first=new Int32Array(slots), last=new Int32Array(slots);
      return {
        add(k,count,lo,hi){
          if(!count)return;
          if(!uses[k]||lo<first[k])first[k]=lo;
          if(!uses[k]||hi>last[k])last[k]=hi;
          uses[k]+=count;
        },
        verify(k){
          requireThat(!uses[k]||(uses[k]-1)*gap<=last[k]-first[k],
            'Shared aisle traffic exceeds the available time between reservations.');
        }
      };
    }
    const launched=windows(), completed=windows(), delayed=[];
    function inspect(e,ready) {
      const t=e.m;
      if(!t.departed)return;
      const started=t.departed-t.laneWaiting, done=t.departed-t.incoming, moving=started-done;
      const latest=moving?now:now-e.ms;
      // Moving ages are integer ms in [0, duration-1] spaced at least gap
      // apart. Prior completed journeys use the first possible launch slots.
      const spread=gap*moving*(moving-1)/2;
      const upper=moving*Math.min(e.ms-1,now-ready-done*gap)-spread;
      requireThat(range(e.elapsed,spread,upper),e.key+' moving trips violate aisle spacing.');
      requireThat(t.laneWaitMs<=(t.laneWaiting?now:latest)-ready,
        e.key+' staging time exceeds the available single-slot clock.');
      visit(e.route,(k,offset)=>{
        if(!demand[k])active.push(k);
        demand[k]+=t.departed;
        launched.add(k,started,ready+offset,latest+offset);
        completed.add(k,done,ready+offset,now-e.ms+offset);
      });
      if(t.laneWaiting||t.laneWaitMs)delayed.push(e);
    }
    function finish() {
      for(const k of active){
        launched.verify(k);
        completed.verify(k);
      }
      for(const e of delayed){
        let shared=false;
        visit(e.route,k=>{if(demand[k]>e.m.departed)shared=true;});
        // On an isolated path the first transfer always launches immediately.
        // Each later booking waits at most one gap after the previous launch.
        requireThat(shared||e.m.departed>1&&e.m.laneWaitMs<=(e.m.departed-1)*gap,
          e.key+' staging delay cannot be explained by other traffic.');
      }
    }
    return {inspect,finish};
  }

  function shutdowns(graph,summary) {
    const {commands,now,end}=summary;
    requireThat(Array.isArray(commands),'Missing intervention log.');
    let last=0;
    for(const action of commands){
      const n=graph.nodes.get(action?.id);
      requireThat(n?.s.type==='process' && whole(action.at,last,now)&&action.at<end&&
        action.type===(n.stopped?'resume':'stop'),'Incorrect station intervention.');
      last=action.at;
      if(n.stopped)n.stops[n.stops.length-1][1]=last;
      else n.stops.push([last,now]);
      n.stopped=!n.stopped;
    }
  }
  const sum=(a,f)=>a.reduce((s,item)=>s+f(item),0);
  const occupied=m=>m.incoming+m.waiting+m.working+m.blocked;
  function amount(mean,n,now,name) {
    const total=mean*n;
    requireThat(range(mean,0,n?now:0)&&Math.abs(total-Math.round(total))<.005,name+' is not a possible mean.');
    return Math.round(total);
  }
  function check(report) {
    requireThat(report?.version===1&&report.config?.version===1&&report.summary,'Expected a version 1 report.');
    const {config:c,summary:s,plan}=report;
    const {now,end,counts}=s;
    requireThat(whole(c.minutes,1,1440)&&end===c.minutes*60000&&whole(now,0,end),'Invalid clock.');
    requireThat(c.laneGap===undefined||range(c.laneGap,0,60)&&c.laneGap===Math.round(c.laneGap*1000)/1000,
      'Invalid aisle spacing.');
    const graph=floor(c,plan);
    const lanes=c.laneGap?aisleAudit(c,now):null;
    const {order,nodes,paths,source}=graph;
    const {times,totals,first:firstOffer}=arrivals(c,now,end);
    const offered=times.length;
    const states=['working','blocked','waiting','traveling'];
    requireThat(counts?.offered===offered && [...states,'handed','refused'].every(k=>whole(counts[k],0,offered)) &&
      offered===counts.refused+counts.handed+sum(states,k=>counts[k]),'Arrival or parcel conservation mismatch.');
    const accepted=offered-counts.refused;
    shutdowns(graph,s);
    requireThat(Array.isArray(s.stations)&&s.stations.length===nodes.size,'Station ledger size differs.');
    for(const entry of s.stations){
      const n=nodes.get(entry?.id);
      requireThat(n&&!n.m,'Duplicate or unknown station ledger.');
      n.m=entry;
    }
    requireThat(Array.isArray(s.transfers)&&s.transfers.length===paths.size,'Link ledger size differs.');
    let transportMs=0,refusedAtLane=0;
    for(const t of s.transfers){
      const e=paths.get(label(t?.from,t?.to));
      requireThat(e&&!e.m&&e.from.s.id===t.from&&e.to.s.id===t.to,'Duplicate or unknown link ledger.');
      e.m=t;
      requireThat(whole(t.departed,0,accepted)&&whole(t.incoming,0,t.departed)&&Number.isFinite(t.metres)&&t.metres>=0,
        e.key+' invalid transfer count.');
      if(lanes){
        const entry=e.from===source;
        requireThat(whole(t.laneWaiting,0,Math.min(1,t.incoming))&&whole(t.laneWaitMs,0,t.departed?now:0)&&
          whole(t.laneRefused,0,entry?counts.refused:0)&&whole(t.laneBlocks,0,entry?0:accepted),
          e.key+' invalid aisle ledger.');
        requireThat(!t.laneBlocks&&!t.laneRefused||t.laneWaiting||t.laneWaitMs,
          e.key+' staging slot was never occupied.');
        refusedAtLane+=t.laneRefused;
        transportMs+=t.laneWaitMs;
      }else requireThat(laneKeys.every(k=>!Object.hasOwn(t,k)),e.key+' unexpected aisle ledger.');
      const d=e.route.distance,complete=t.departed-t.incoming;
      const elapsed=(t.metres-complete*d)*e.ms/d;
      // Recover the exact clock from the fractional distance. Even at the
      // largest supported path and volume, roundoff stays below half a ms.
      const eps=Math.max(.0001,Number.EPSILON*e.ms*t.departed*8);
      e.elapsed=Math.round(elapsed);
      const moving=t.incoming-(lanes?t.laneWaiting:0);
      requireThat(range(e.elapsed,0,moving*(e.ms-1))&&Math.abs(elapsed-e.elapsed)<=eps,
        e.key+' distance inconsistent with transit time.');
      transportMs+=complete*e.ms+e.elapsed;
    }
    requireThat(Number.isFinite(s.totalMetres)&&close(s.totalMetres,sum(s.transfers,t=>t.metres)),
      'Total distance differs from the sum of the links.');
    let handed=0,knownMs=transportMs,possibleExtraMs=0;
    source.mask=7;
    source.earliest=kinds.map(k=>firstOffer[k]);
    const maxFor=mask=>sum(kinds.filter((_,i)=>mask&(1<<i)),k=>totals[k]);
    for(const node of order){
      const {s:spec,m,stops,earliest,inbound,outbound}=node,{id,servers,capacity}=spec;
      const first=Math.min(...earliest);
      const assert=(ok,msg)=>requireThat(ok,id+' '+msg);
      const process=spec.type==='process',sink=spec.type==='sink';
      const entering=sum(inbound,e=>e.m.departed),leaving=sum(outbound,e=>e.m.departed);
      const occ=occupied(m);
      assert(['done','peak','started','waiting','blocked','incoming','working'].every(k=>whole(m[k],0,accepted))&&
        ['idleMs','busyMs','pausedMs','blockedMs'].every(k=>whole(m[k],0,servers*now))&&
        range(m.progress,0,1)&&range(m.utilization,0,1),'invalid ledger counts or clock.');
      assert(m.incoming===sum(inbound,e=>e.m.incoming)&&m.done===(sink?entering-m.incoming:leaving)&&
        (node===source?m.done===accepted:entering===m.done+occ),'does not balance inbound and outbound parcels.');
      assert(m.peak>=occ&&m.peak<=entering&&(!entering||m.peak>0)&&(!process||m.peak<=capacity),
        'reservation peak cannot fit its traffic or capacity.');
      assert(m.stopped===node.stopped&&m.pausedMs===servers*sum(stops,([a,b])=>b-a),
        'stop history and paused clock differ.');
      const slots=process?servers*now:0;
      assert(m.busyMs+m.pausedMs+m.blockedMs+m.idleMs===slots&&
        close(m.utilization,slots?m.busyMs/slots:0),'worker or machine time does not balance.');
      const waitingMs=amount(m.meanWaitMs,m.started,now,id+' waiting time');
      // A late heavy parcel cannot use an earlier regular arrival as proof
      // that its own branch had time to reach a shared aisle.
      const release=earliest.slice();
      if(process){
        const completed=m.done+m.blocked;
        const lo=Math.round(spec.seconds*1000*(1-spec.variation/100));
        const hi=Math.round(spec.seconds*1000*(1+spec.variation/100));
        let running=Math.max(0,now-first);
        for(let i=0;i<kinds.length;i++)release[i]+=lo;
        for(const [a,b] of stops){
          running-=Math.max(0,b-Math.max(first,a));
          for(let i=0;i<kinds.length;i++)if(a<release[i])release[i]+=Math.max(0,b-Math.max(earliest[i],a));
        }
        assert(m.started===completed+m.working&&m.blocked+m.working<=servers&&
          (!m.waiting||m.stopped||m.blocked+m.working===servers),'job counts cannot fit available servers.');
        assert(m.working?m.progress<1:m.progress===(m.blocked?1:0),'progress conflicts with worker state.');
        assert(m.busyMs>=completed*lo && m.busyMs<=m.started*hi-m.working&&
          m.busyMs+m.blockedMs<=running*servers && completed<=servers*Math.floor(running/lo),
          'service clock outside duration or staffing bounds.');
        const laneBlocks=lanes?sum(outbound,e=>e.m.laneBlocks):0;
        assert(laneBlocks<=completed,'more jobs held by an aisle than completed service.');
        if(m.blocked||m.blockedMs){
          assert(laneBlocks||outbound.some(({to})=>to.s.type==='process'&&to.m.peak===to.s.capacity),
            'reported blocking without a full station or occupied staging slot.');
          if(m.blocked&&!m.stopped)assert(outbound.some(({to,m:t})=>t.laneWaiting||
            to.s.type==='process'&&occupied(to.m)===to.s.capacity),
            'has a blocked server with no current downstream constraint.');
        }
        knownMs+=m.busyMs+m.blockedMs+waitingMs;
        possibleExtraMs+=(m.started?m.pausedMs:0)+m.waiting*Math.max(0,now-first);
      }else{
        assert(m.started===0&&m.waiting===0&&m.working===0&&m.blocked===0&&m.progress===0,
          'source or sink cannot process jobs.');
        if(sink)handed+=m.done;
      }
      for(const e of outbound){
        const mask=e.mask&node.mask;
        const edge=e.m;
        let ready=Infinity;
        for(let i=0;i<kinds.length;i++)if(mask&(1<<i)){
          ready=Math.min(ready,release[i]);
          if(edge.departed>edge.incoming)e.to.earliest[i]=Math.min(e.to.earliest[i],release[i]+e.ms);
        }
        assert(edge.departed+(lanes?edge.laneRefused:0)<=maxFor(mask),
          'traffic exceeds the number eligible for '+e.to.s.id+'.');
        assert((!edge.departed||ready<=now)&&
          (edge.departed===edge.incoming||ready+e.ms<=now),'link delivered earlier than physically possible.');
        if(lanes)lanes.inspect(e,ready);
        e.to.mask|=mask;
      }
    }
    if(lanes)lanes.finish();
    requireThat(refusedAtLane<=counts.refused,'Aisle refusal count exceeds all refusals.');
    if(counts.refused>refusedAtLane)requireThat(source.outbound.some(e=>e.to.s.type==='process'&&e.to.m.peak===e.to.s.capacity),
      'Refusal without any full first station.');
    requireThat(handed===counts.handed&&states.every(k=>
      sum(order,n=>n.m[k==='traveling'?'incoming':k])===counts[k]),'Floor and station counts differ.');

    // At a cut through the shift, every accepted millisecond has to belong
    // to transport, service, blocking, a pre-start wait or an occupied pause.
    // Only waits still in queue and the occupied part of pauses are unreported.
    const deliveredMs=amount(s.meanFlowMs,handed,now,'Handoff time');
    let oldest=0,wipMax=0,wipMin=0,deliveredMax=0;
    for(let i=0;i<accepted;i++){
      const age=now-times[i];
      oldest+=age;
      if(i<accepted-handed){
        wipMax+=age;
        wipMin+=now-times[offered-1-i];
      }
      if(i<handed)deliveredMax+=age;
    }
    requireThat(deliveredMs<=deliveredMax && knownMs<=oldest &&
      knownMs<=deliveredMs+wipMax && deliveredMs+wipMin<=knownMs+possibleExtraMs,
      'Handoff, travel and station times cannot be reconciled.');
    return {ok:true,now,counts:{...counts},stations:nodes.size,transfers:paths.size};
  }
  return Object.freeze({check});
});

