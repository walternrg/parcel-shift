/* Parcel Shift | stock, picking and packing.
 * All decisions use the clock, pending work and inventory at that instant.
 * A path is a series of walkable metre cells. Times are integer milliseconds.
 */
(function(root, make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftFulfillment=make();
})(globalThis,function(){
  'use strict';
  const MIN=60000;
  const check=(ok,message)=>{if(!ok)throw RangeError(message);};
  const int=(v,lo,hi,name)=>{
    check(Number.isSafeInteger(v)&&v>=lo&&v<=hi,name+' must be an integer from '+lo+' to '+hi+'.');
    return v;
  };
  const dec=(v,lo,hi,name)=>{
    check(Number.isFinite(v)&&v>=lo&&v<=hi,name+' must be a number from '+lo+' to '+hi+'.');
    return v;
  };
  const code=(s,name)=>{
    check(typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(s),
      name+' needs 1–24 letters, numbers, hyphens or underscores. Start with a letter or number.');
    return s;
  };
  const object=(x,keys,label)=>{
    check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k)),
      'Check the fields in '+label+'.');
  };
  const list=(a,lo,hi,label,fn)=>{
    check(Array.isArray(a)&&a.length>=lo&&a.length<=hi,'Supply '+lo+'–'+hi+' '+label+'.');
    return Array.from(a,fn);
  };

  // Flood the walkable component once during validation. For planning, cache one
  // breadth-first search per origin face, never one per order or animation frame.
  function grid(c){
    const w=c.width+2, count=(c.depth+2)*w;
    const key=p=>(p.y+1)*w+1+p.x;
    const point=k=>({x:k%w-1,y:Math.floor(k/w)-1});
    const step=[1,w,-1,-w], open=new Uint8Array(count);
    for(let y=0;y<c.depth;y++)open.fill(1,(y+1)*w+1,(y+1)*w+w-1);
    for(const b of c.bins){
      check(open[key(b)],'Two bins overlap at '+b.x+', '+b.y+'.');open[key(b)]=0;
    }
    for(const o of c.obstacles)for(let y=o.y;y<o.y+o.h;y++){
      for(let x=o.x;x<o.x+o.w;x++){
        const n=key({x,y});check(open[n],'An obstacle overlaps another item at '+x+', '+y+'.');
        open[n]=0;
      }
    }
    const depot=key(c.depot);
    check(open[depot],'Place the depot on an unoccupied tile.');
    const cache=new Map(),queue=new Int16Array(count);
    function reach(from){
      if(cache.has(from))return cache.get(from);
      const d=new Int16Array(count).fill(-1),prev=new Int16Array(count);
      d[from]=0;queue[0]=from;
      for(let i=0,j=1;i<j;i++){
        const k=queue[i];
        for(const s of step){
          const to=k+s;
          if(open[to]&&d[to]===-1){prev[to]=k;d[to]=d[k]+1;queue[j++]=to;}
        }
      }
      const map={d,prev,paths:new Map()};cache.set(from,map);return map;
    }
    const start=reach(depot),faces=new Map();
    for(const b of c.bins){
      const slots=step.map(s=>key(b)+s).filter(k=>start.d[k]>=0);
      check(slots.length,'No reachable aisle beside bin '+b.sku+'.');faces.set(b.sku,slots);
    }
    function nearest(from,sku){
      const d=reach(from).d;
      let target=null;
      for(const n of faces.get(sku))if(target===null||d[n]<d[target])target=n;
      return {target,metres:d[target]};
    }
    let cachedPoints=0;
    function path(from,to){
      const {prev,paths}=reach(from);
      if(paths.has(to))return paths.get(to);
      const points=[];
      for(let n=to;n!==from;n=prev[n])points.push(point(n));
      points.push(point(from));points.reverse();
      cachedPoints+=points.length;
      check(cachedPoints<=1500000,'Too many distinct path cells. Use a smaller room or fewer bins.');
      paths.set(to,points);return points;
    }
    return {depot,nearest,path};
  }

  function read(raw){
    object(raw,['version','name','width','depth','minutes','pickers','packers','speed','pickSeconds','packSeconds',
      'batch','cartUnits','packCapacity','depot','bins','obstacles','receipts','orders','breaks'],'the fulfillment project');
    const {version=1,name='Fulfillment',width=16,depth=11,minutes=120,pickers=3,packers=2,speed=1.25,
      pickSeconds=8,packSeconds=24,batch=1,cartUnits=20,packCapacity=24,depot={x:0,y:0}}=raw;
    check(version===1,'Use fulfillment project version 1.');
    check(typeof name==='string'&&name.trim()&&name.length<=80&&!/[\x00-\x1f\x7f]/.test(name),'Use a project name of 1–80 characters.');
    int(width,4,64,'Width');int(depth,4,64,'Depth');int(minutes,1,1440,'Minutes');
    int(pickers,1,32,'Pickers');int(packers,1,32,'Packers');int(batch,1,16,'Batch size');int(cartUnits,1,10000,'Cart capacity');
    int(packCapacity,1,10000,'Packing capacity');
    dec(speed,.1,5,'Walking speed');dec(pickSeconds,.1,3600,'Pick time');dec(packSeconds,.1,3600,'Pack time');
    const end=minutes*MIN;
    function place(p){return {x:int(p.x,0,width-1,'Column'),y:int(p.y,0,depth-1,'Row')};}
    object(depot,['x','y'],'depot');
    const skus=new Set(),labels=new Set();
    const bins=list(raw.bins,1,256,'bins',b=>{
      object(b,['sku','x','y','capacity','stock'],'a bin');
      const sku=code(b.sku,'SKU'),capacity=int(b.capacity??1000,1,10000000,'Bin capacity');
      check(!skus.has(sku),'Duplicate SKU '+sku+'. Use one face per SKU.');skus.add(sku);
      return {sku,...place(b),capacity,stock:int(b.stock??0,0,capacity,'Opening stock')};
    });
    const obstacles=list(raw.obstacles??[],0,256,'obstacles',o=>{
      object(o,['x','y','w','h'],'an obstacle');
      return {...place(o),w:int(o.w??1,1,width-o.x,'Obstacle width'),h:int(o.h??1,1,depth-o.y,'Obstacle height')};
    });
    function skuLine(r){
      check(skus.has(r.sku),'Every stock line must reference an existing SKU.');
      return {sku:r.sku,units:int(r.units,1,10000000,'Units')};
    }
    const receipts=list(raw.receipts??[],0,10000,'receipts',r=>{
      object(r,['at','sku','units'],'a receipt');
      return {at:int(r.at,0,end,'Receipt time'),...skuLine(r)};
    }).sort((a,b)=>a.at-b.at);
    const breaks=list(raw.breaks??[],0,512,'breaks',b=>{
      object(b,['at','worker','role','duration'],'a break');
      check(['picker','packer'].includes(b.role),'A break needs role picker or packer.');
      return {role:b.role,worker:int(b.worker,1,b.role==='picker'?pickers:packers,'Break worker'),
        at:int(b.at,0,end-1,'Break time'),duration:int(b.duration,1,86400000,'Break duration')};
    }).sort((a,b)=>a.at-b.at);
    let size=0;
    const orders=list(raw.orders,1,10000,'orders',o=>{
      object(o,['id','at','due','lines'],'an order');
      const id=code(o.id,'Order ID');
      check(!labels.has(id),'Use unique order IDs.');labels.add(id);
      const at=int(o.at,0,end,'Order release'),due=int(o.due??end,at,86400000*30,'Deadline');
      const unique=new Set();
      let total=0;
      const lines=list(o.lines,1,20,'lines per order',l=>{
        object(l,['sku','units'],'an order line');
        const row=skuLine(l);
        check(!unique.has(l.sku),'Combine duplicate lines on order '+id+'.');
        unique.add(l.sku);total+=l.units;return row;
      });
      check(total<=cartUnits,'Order '+id+' exceeds the cart capacity of '+cartUnits+' units. Split it or increase capacity.');
      size+=lines.length;check(size<=50000,'Supply at most 50,000 total order lines.');
      return {id,at,due,lines};
    }).sort((a,b)=>a.at-b.at);
    const config={version,name:name.trim(),width,depth,minutes,pickers,packers,speed,pickSeconds,packSeconds,
      batch,cartUnits,packCapacity,depot:place(depot),bins,obstacles,receipts,breaks,orders};
    return {config,room:grid(config)};
  }
  const normalize=raw=>read(raw).config;
  function distances(raw){
    const {config,room}=read(raw);
    return config.bins.map(b=>({sku:b.sku,metres:room.nearest(room.depot,b.sku).metres}));
  }

  // A fixed four-aisle example. Only order lines and release times respond to
  // the seed. Receipts, stock, staff and breaks stay the same across days.
  function demo(seed=1702){
    int(seed,0,4294967295,'Seed');
    let z=seed;
    function next(){z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296;}
    const bins=[];
    for(const x of [2,5,10,13])for(let y=3;y<=7;y++){
      const index=bins.length;
      bins.push({sku:'S'+String(index+1).padStart(2,'0'),x,y,capacity:360,stock:index===4?68:index===19?86:180});
    }
    function sample(){
      const v=next();
      return v<.26?4:v<.49?19:v<.62?3:Math.floor(next()*20);
    }
    const orders=[];
    for(let i=0;i<270;i++){
      const at=Math.floor((Math.floor(i/30)*12+((i%30+next())/30)*5)*MIN);
      const due=Math.min(120*MIN,at+Math.floor((next()<.25?10:21)*MIN));
      const count=1+(next()<.68?1:0)+(next()<.35?1:0);
      const skuSet=new Set();
      while(skuSet.size<count)skuSet.add(sample());
      const lines=Array.from(skuSet,j=>({sku:bins[j].sku,units:next()<.38?2:1}));
      orders.push({id:'O'+String(i+1).padStart(3,'0'),at,due,lines});
    }
    return {version:1,name:'Four-aisle fulfillment',width:16,depth:11,minutes:120,pickers:3,packers:2,
      speed:1.2,pickSeconds:11,packSeconds:28,batch:1,cartUnits:20,packCapacity:24,depot:{x:7,y:1},
      bins,obstacles:[],receipts:[{at:48*MIN,sku:'S05',units:200},{at:58*MIN,sku:'S20',units:160}],
      breaks:[{role:'picker',worker:1,at:60*MIN,duration:10*MIN},{role:'packer',worker:1,at:72*MIN,duration:10*MIN}],
      orders};
  }

  // A nearest-face tour uses exact shortest walks for each leg. No claim of
  // optimal ordering within the tour. Batch units are combined at each stop.
  function plan(room,c,batch,rows){
    const remaining=new Map(),ids=rows.map(r=>r.id);
    for(const row of rows)for(const l of row.lines){
      remaining.set(l.sku,(remaining.get(l.sku)||0)+l.units);
    }
    const legs=[];
    let here=room.depot;
    function walk(to){
      if(here===to)return;
      const path=room.path(here,to);
      legs.push({type:'walk',batch,ids,path,sku:null,units:0,
        duration:(path.length-1)*Math.ceil(1000/c.speed)});
      here=to;
    }
    while(remaining.size){
      let next,sku;
      for(const code of remaining.keys()){
        const test=room.nearest(here,code);
        if(!next||test.metres<next.metres){next=test;sku=code;}
      }
      walk(next.target);
      const units=remaining.get(sku);
      legs.push({type:'pick',batch,ids,path:room.path(here,here),sku,units,
        duration:Math.round(1000*c.pickSeconds)*units});
      remaining.delete(sku);
    }
    walk(room.depot);
    return {rows,batch,legs,step:0};
  }
  const units=order=>order.lines.reduce((sum,l)=>sum+l.units,0);
  const initial=b=>({...b,initial:b.stock,received:0,rejected:0,reserved:0,picked:0,shipped:0});
  function reconcile(b){
    const available=b.stock-b.reserved,inProcess=b.picked-b.shipped;
    check(b.stock>=0&&b.stock<=b.capacity&&b.reserved>=0&&available>=0&&inProcess>=0&&
      b.stock+b.picked===b.initial+b.received,'Bin ledger does not reconcile.');
    return {...b,available,inProcess};
  }

  // An order waits on one missing SKU. A receipt can make that order
  // eligible for a fresh whole-kit check. Each SKU indexes its lines in
  // release order, with a segment tree holding the smallest waiting quantity
  // in each interval. A small receipt can skip a large order without scanning
  // the whole backlog again. Only replenishable SKUs need an index.
  function shortageQueue(orders,receipts){
    const queues=new Map(),empty=0xffffffff;
    for(const {sku} of receipts)if(!queues.has(sku))queues.set(sku,{ranks:[],slots:new Map()});
    if(queues.size)for(const [rank,order] of orders.entries())for(const line of order.lines){
      const q=queues.get(line.sku);
      if(q){q.slots.set(order,q.ranks.length);q.ranks.push(rank);}
    }
    for(const q of queues.values()){
      q.base=1;
      while(q.base<q.ranks.length)q.base*=2;
      q.minimum=new Uint32Array(2*q.base).fill(empty);
    }
    function set(q,order,units){
      let i=q.base+q.slots.get(order);
      const a=q.minimum;
      a[i]=units;
      while(i>1){
        i>>=1;
        const value=Math.min(a[2*i],a[2*i+1]);
        if(a[i]===value)break;
        a[i]=value;
      }
    }
    function block(order,line){
      const q=queues.get(line.sku);
      if(q)set(q,order,line.units);
    }
    function retry(changed,stock,reserve){
      while(changed.size){
        let chosen,rank=Infinity;
        for(const sku of changed){
          const q=queues.get(sku),b=stock.get(sku),free=b.stock-b.reserved;
          if(q.minimum[1]>free){changed.delete(sku);continue;}
          let i=1;
          while(i<q.base){
            i*=2;
            if(q.minimum[i]>free)i++;
          }
          const candidate=q.ranks[i-q.base];
          if(candidate<rank){rank=candidate;chosen=q;}
        }
        if(!chosen)break;
        set(chosen,orders[rank],empty);
        reserve(orders[rank],false);
      }
    }
    return {block,retry};
  }

  function run(project){
    const {config:c,room}=read(project),end=c.minutes*MIN;
    const orders=c.orders.map(o=>({...o,units:units(o),status:'short',shortages:[],
      reservedAt:null,pickStart:null,returnedAt:null,packReady:null,packStart:null,end:null,
      picker:null,packer:null,batch:null}));
    const stock=new Map(c.bins.map(b=>[b.sku,initial(b)]));
    const receipts=[],tasks=[],ready=[],packing=[],held=[],backlog=shortageQueue(orders,c.receipts);
    let now=0,nextOrder=0,nextReceipt=0,nextBreak=0,nextBatch=0,nextPack=0,firstHold=0;
    let batch=0,packUsed=0;
    const staff=(role,n)=>Array.from({length:n},(_,i)=>({
      role,worker:i+1,task:null,trip:null,breaks:[],order:null
    }));
    const pickers=staff('picker',c.pickers),packers=staff('packer',c.packers),team=pickers.concat(packers);
    function reserve(o,first){
      for(const l of o.lines){
        const b=stock.get(l.sku);
        if(l.units>b.stock-b.reserved){
          if(first){
            for(const item of o.lines){
              const face=stock.get(item.sku),missing=item.units-face.stock+face.reserved;
              if(missing>0)o.shortages.push({sku:item.sku,missing});
            }
          }
          backlog.block(o,l);
          return false;
        }
      }
      for(const l of o.lines)stock.get(l.sku).reserved+=l.units;
      o.reservedAt=now;o.status='waiting';ready.push(o);
      return true;
    }
    function replenish(){
      const changed=new Set();
      while(c.receipts[nextReceipt]?.at===now){
        const r=c.receipts[nextReceipt++],b=stock.get(r.sku);
        const accepted=Math.min(b.capacity-b.stock,r.units),rejected=r.units-accepted;
        b.stock+=accepted;b.received+=accepted;b.rejected+=rejected;
        receipts.push({...r,accepted,rejected});
        if(accepted)changed.add(r.sku);
      }
      // Reservations and picks cannot raise free stock. Retry only when a
      // receipt adds inventory. An infeasible order never locks part of a kit.
      backlog.retry(changed,stock,reserve);
    }

    function start(w,type,duration,fields){
      const task={type,role:w.role,worker:w.worker,start:now,end:now+duration,
        path:[c.depot],sku:null,units:0,ids:[],batch:null,...fields};
      tasks.push(task);w.task=task;
    }
    function advancePicker(w){
      const trip=w.trip;
      if(trip.step<trip.legs.length){
        if(now===end)return;
        const {type,duration,...leg}=trip.legs[trip.step++];
        start(w,type,duration,leg);
      }else{
        for(const o of trip.rows)o.returnedAt=now;
        trip.unloaded=0;held.push(w);
      }
    }
    function finish(w){
      const task=w.task;
      w.task=null;
      if(task.type==='break')return;
      if(task.type==='pack'){
        const o=w.order;
        o.end=now;o.status=now<=o.due?'onTime':'late';
        for(const line of o.lines)stock.get(line.sku).shipped+=line.units;
        packUsed--;w.order=null;
      }else{
        if(task.type==='pick'){
          const b=stock.get(task.sku);
          b.stock-=task.units;b.reserved-=task.units;b.picked+=task.units;
        }
        advancePicker(w);
      }
    }
    function hold(w){
      if(w.task||now===end)return;
      const trip=w.trip,rows=trip.rows.slice(trip.unloaded);
      // Break the hold whenever a slot opens. Only orders still on this
      // cart appear on its next segment. The horizon ends an open segment.
      start(w,'hold',end-now+1,{batch:trip.batch,ids:rows.map(o=>o.id),
        units:rows.reduce((sum,o)=>sum+o.units,0)});
    }
    function unload(){
      while(firstHold<held.length){
        const w=held[firstHold],trip=w.trip;
        if(packUsed<c.packCapacity&&w.task){w.task.end=now;w.task=null;}
        while(trip.unloaded<trip.rows.length&&packUsed<c.packCapacity){
          const o=trip.rows[trip.unloaded++];
          o.packReady=now;o.status='packQueue';
          packing.push(o);packUsed++;
        }
        if(trip.unloaded<trip.rows.length){hold(w);break;}
        w.trip=null;firstHold++;
      }
      // Further carts wait in return order, including when all slots are busy.
      for(let i=firstHold+1;i<held.length;i++)hold(held[i]);
    }
    function dispatch(w){
      if(w.task||w.trip)return;
      if(w.breaks.length){
        const b=w.breaks.shift();
        start(w,'break',b.duration,{requestedAt:b.at});
      }else if(w.role==='picker'&&nextBatch<ready.length){
        const rows=[];let load=0;
        while(nextBatch<ready.length&&rows.length<c.batch){
          const o=ready[nextBatch];
          if(o.units+load>c.cartUnits)break;
          o.batch=batch+1;o.picker=w.worker;o.pickStart=now;o.status='picking';
          rows.push(o);load+=o.units;nextBatch++;
        }
        w.trip=plan(room,c,++batch,rows);advancePicker(w);
      }else if(w.role==='packer'&&nextPack<packing.length){
        const o=packing[nextPack++];w.order=o;o.packStart=now;o.packer=w.worker;o.status='packing';
        start(w,'pack',Math.round(c.packSeconds*1000),{ids:[o.id],units:o.units,batch:o.batch});
      }
    }
    while(true){
      let t=Math.min(orders[nextOrder]?.at??Infinity,c.receipts[nextReceipt]?.at??Infinity,
        c.breaks[nextBreak]?.at??Infinity);
      for(const w of team)if(w.task&&w.task.end<t)t=w.task.end;
      if(t>end)break;
      now=t;
      for(const w of team)if(w.task?.end===now)finish(w);
      if(c.receipts[nextReceipt]?.at===now)replenish();
      while(orders[nextOrder]?.at===now)reserve(orders[nextOrder++],true);
      while(c.breaks[nextBreak]?.at===now){
        const b=c.breaks[nextBreak++];(b.role==='picker'?pickers:packers)[b.worker-1].breaks.push(b);
      }
      unload();
      if(now<end)for(const w of team)dispatch(w);
    }
    for(const w of pickers)if(w.task?.type==='hold'){w.task.end=end;w.task.open=true;}
    const bins=Array.from(stock.values(),reconcile);
    const result={config:c,end,orders,bins,tasks,receipts};
    result.summary=summarize(result,end);
    const s=result.summary;
    const claimed=new Map(),shipped=new Map();
    for(const o of orders)for(const line of o.lines){
      if(o.reservedAt!==null)claimed.set(line.sku,(claimed.get(line.sku)||0)+line.units);
      if(o.end!==null)shipped.set(line.sku,(shipped.get(line.sku)||0)+line.units);
    }
    for(const b of bins){
      check(b.reserved+b.picked===(claimed.get(b.sku)||0)&&b.shipped===(shipped.get(b.sku)||0),
        'Order lines do not reconcile for '+b.sku+'.');
    }
    check(s.handed+s.unfinished===s.orders&&
      s.unfinished===s.short+s.waiting+s.picking+s.packQueue+s.packing&&
      c.receipts.reduce((n,r)=>n+r.units,0)===s.unitsReceived+s.unitsRejected&&
      bins.reduce((n,b)=>n+b.shipped,0)===s.unitsShipped,'Order ledger does not reconcile.');
    return result;
  }

  const happened=(t,now)=>t!==null&&t<=now;
  function statusAt(o,now){
    if(o.at>now)return 'future';
    if(happened(o.end,now))return o.status;
    if(happened(o.packStart,now))return 'packing';
    if(happened(o.packReady,now))return 'packQueue';
    if(happened(o.pickStart,now))return 'picking';
    if(happened(o.reservedAt,now))return 'waiting';
    return 'short';
  }
  function summarize(r,now){
    const s={orders:0,units:0,handed:0,onTime:0,late:0,unfinished:0,short:0,waiting:0,picking:0,held:0,
      packing:0,packQueue:0,metres:0,batches:0,meanFlowMs:null,p95Ms:null,peakPackQueue:0,unitsShipped:0,
      pickerUtilization:0,packerUtilization:0,pickerHoldMs:0,pickerBreakMs:0,packerBreakMs:0,
      shortAtRelease:0,unitsReceived:0,unitsRejected:0,overdue:0};
    const flow=[],qTimes=new Map();
    let walkMs=0;
    for(const o of r.orders){
      const state=statusAt(o,now);
      if(state==='future')break;
      s.orders++;s.units+=o.units;s[state]++;
      if(o.shortages.length)s.shortAtRelease++;
      if(happened(o.pickStart,now))s.batches=Math.max(s.batches,o.batch);
      if(state==='picking'&&happened(o.returnedAt,now))s.held++;
      if(happened(o.packReady,now))qTimes.set(o.packReady,(qTimes.get(o.packReady)||0)+1);
      if(happened(o.packStart,now))qTimes.set(o.packStart,(qTimes.get(o.packStart)||0)-1);
      if(happened(o.end,now)){flow.push(o.end-o.at);s.unitsShipped+=o.units;}
      else if(o.due<=now)s.overdue++;
    }
    s.handed=s.onTime+s.late;s.unfinished=s.orders-s.handed;
    if(flow.length){
      flow.sort((a,b)=>a-b);
      s.meanFlowMs=flow.reduce((sum,v)=>sum+v,0)/flow.length;
      s.p95Ms=flow[Math.ceil(flow.length*.95)-1];
    }
    let waiting=0;
    for(const t of Array.from(qTimes.keys()).sort((a,b)=>a-b)){
      waiting+=qTimes.get(t);s.peakPackQueue=Math.max(s.peakPackQueue,waiting);
    }
    for(const t of r.tasks){
      if(t.start>now)break;
      const elapsed=Math.min(now,t.end)-t.start;
      if(t.type==='walk')walkMs+=elapsed;
      if(t.type==='hold')s.pickerHoldMs+=elapsed;
      else if(t.type==='break')s[t.role+'BreakMs']+=elapsed;
      else s[t.role+'Utilization']+=elapsed;
    }
    s.metres=walkMs/Math.ceil(1000/r.config.speed);
    if(now>0){
      s.pickerUtilization/=now*r.config.pickers;s.packerUtilization/=now*r.config.packers;
    }
    for(const t of r.receipts)if(t.at<=now){s.unitsReceived+=t.accepted;s.unitsRejected+=t.rejected;}
    s.orderedUnits=s.units;
    return s;
  }

  function snapshot(r,now=r.end){
    int(now,0,r.end,'Elapsed milliseconds');
    const c=r.config,stock=new Map(c.bins.map(b=>[b.sku,initial(b)]));
    const staff=(role,n)=>Array.from({length:n},(_,i)=>({
      role,worker:i+1,...c.depot,task:null,progress:0
    }));
    const pickers=staff('picker',c.pickers),packers=staff('packer',c.packers);
    for(const x of r.receipts)if(x.at<=now){
      const b=stock.get(x.sku);b.stock+=x.accepted;b.received+=x.accepted;b.rejected+=x.rejected;
    }
    for(const o of r.orders)if(happened(o.reservedAt,now)){
      for(const l of o.lines){
        const b=stock.get(l.sku);b.reserved+=l.units;
        if(happened(o.end,now))b.shipped+=l.units;
      }
    }
    for(const task of r.tasks){
      if(task.start>now)break;
      const w=(task.role==='picker'?pickers:packers)[task.worker-1];
      if(task.end<=now&&!task.open){
        if(task.type==='walk')Object.assign(w,task.path[task.path.length-1]);
        if(task.type==='pick'){
          const b=stock.get(task.sku);b.picked+=task.units;b.stock-=task.units;b.reserved-=task.units;
        }
        continue;
      }
      w.task=task;w.progress=task.end>task.start?(now-task.start)/(task.end-task.start):0;
      const p=task.path,d=w.progress*(p.length-1),i=Math.floor(d),a=p[i],b=p[i+1]||a;
      w.x=a.x+(b.x-a.x)*(d-i);w.y=a.y+(b.y-a.y)*(d-i);
    }
    return {config:c,now,end:r.end,bins:Array.from(stock.values(),reconcile),pickers,packers,
      summary:now===r.end?r.summary:summarize(r,now)};
  }
  function trace(r,id){
    const order=r.orders.find(o=>o.id===id);
    check(order,'Choose an existing order ID.');
    const events=[{type:'release',at:order.at}];
    if(order.shortages.length)events.push({type:'short',at:order.at,shortages:order.shortages});
    if(order.reservedAt!==null)events.push({type:'reserve',at:order.reservedAt});
    if(order.pickStart!==null)events.push({type:'dispatch',at:order.pickStart,picker:order.picker,batch:order.batch});
    if(order.returnedAt!==null)events.push({type:'return',at:order.returnedAt});
    for(const t of r.tasks){
      if(t.batch!==order.batch||!t.ids.includes(id)||t.type==='pack')continue;
      const until=Math.min(t.end,r.end);
      const event={type:t.type,at:t.start,until,complete:!t.open&&t.end<=r.end};
      if(t.type==='walk'){event.path=t.path;event.metres=(t.path.length-1)*(until-t.start)/(t.end-t.start);}
      if(t.type==='pick'){
        event.sku=t.sku;event.batchUnits=t.units;
        event.orderUnits=order.lines.find(l=>l.sku===t.sku)?.units||0;
      }
      events.push(event);
    }
    if(order.packReady!==null)events.push({type:'queue',at:order.packReady});
    if(order.packStart!==null)events.push({type:'pack',at:order.packStart,packer:order.packer,
      until:order.end??r.end,complete:order.end!==null});
    if(order.end!==null)events.push({type:'handoff',at:order.end,status:order.status});
    else events.push({type:'cutoff',at:r.end,status:order.status});
    return {order,events:events.sort((a,b)=>a.at-b.at)};
  }
  function csv(r){
    const header='id,at_ms,due_ms,units,status,batch,picker,reserved_ms,pick_start_ms,pack_ready_ms,packer,pack_start_ms,handoff_ms';
    return header+'\n'+r.orders.map(o=>[o.id,o.at,o.due,o.units,o.status,o.batch,o.picker,o.reservedAt,o.pickStart,
      o.packReady,o.packer,o.packStart,o.end].join(',')).join('\n')+'\n';
  }
  return Object.freeze({normalize,distances,demo,run,snapshot,trace,csv,statusAt});
});
