/* Parcel Shift project format. Pure data in, a fresh canonical project out.
 * Browser and Node use exactly the same validation and templates. */
(function(root, make) {
  'use strict';
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ShiftConfig = api;
})(globalThis, function() {
  'use strict';
  function fail(path, reason) {
    throw new RangeError(path + ' ' + reason);
  }
  function record(value, path, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path, 'must be an object.');
    for (const k of Object.keys(value)) if (!keys.includes(k)) fail(path + '.' + k, 'is not a supported field.');
    return value;
  }
  function list(value, path, min, max, convert) {
    if (!Array.isArray(value) || value.length < min || value.length > max)
      fail(path, 'must be an array with ' + min + '–' + max + ' entries.');
    return Array.from(value, (row, i) => convert(row, path + '[' + i + ']'));
  }
  function number(v, path, lo, hi, whole = false) {
    if (!Number.isFinite(v) || whole && !Number.isSafeInteger(v) || v < lo || v > hi)
      fail(path, 'must be ' + (whole ? 'an integer' : 'a number') + ' from ' + lo + ' to ' + hi + '.');
    return v;
  }
  const int = (v,p,a,b) => number(v,p,a,b,true);
  function choice(v, path, choices) {
    if (!choices.includes(v)) fail(path, 'must be one of ' + choices.join(', ') + '.');
    return v;
  }
  function label(v, path, max) {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > max || /[\x00-\x1f\x7f]/.test(v))
      fail(path, 'must be a single line of 1–' + max + ' characters.');
    return v.trim();
  }

  function id(v,path) {
    if (typeof v !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(v) ||
        Object.hasOwn(Object.prototype, v))
      fail(path, 'needs 1–24 letters, numbers, underscores or hyphens. Start with a letter and avoid reserved names.');
    return v;
  }
  const kinds = ['regular','heavy','flag'];
  const conditions = [...kinds,'any'];
  const projectKeys = ['$schema','version','name','width','depth','minutes','volume','seed','speed','laneGap','pattern','flagPct','heavyPct','stations','obstacles','feed'];
  const stationKeys = ['id','name','type','x','y','servers','capacity','seconds','variation','machine','routes'];
  const edgeKeys = ['to','when','weight'];
  const rowKeys = ['at','kind','key'];
  const obstacleKeys = ['x','y','w','h'];
  function edge(raw,path) {
    record(raw,path,edgeKeys);
    const {to,when='any',weight=1} = raw;
    return {to:id(to,path+'.to'),when:choice(when,path+'.when',conditions),weight:int(weight,path+'.weight',1,1000)};
  }
  function readStation(raw,path,width,depth) {
    record(raw,path,stationKeys);
    const {id:key,type='process',name=key,x,y,servers=1,variation=20,seconds=12,machine=false,routes=[]} = raw;
    id(key,path+'.id');
    int(servers,path+'.servers',1,64);
    const {capacity=Math.max(8,servers)}=raw;
    if (typeof machine !== 'boolean') fail(path+'.machine','must be true or false.');
    return {
      id:key,
      name:label(name,path+'.name',48),
      type:choice(type,path+'.type',['source','process','sink']),
      x:int(x,path+'.x',0,width-1),
      y:int(y,path+'.y',0,depth-1),
      servers,
      capacity:int(capacity,path+'.capacity',servers,100000),
      seconds:number(seconds,path+'.seconds',.1,3600),
      variation:number(variation,path+'.variation',0,90),
      machine,
      routes:list(routes,path+'.routes',0,256,edge)
    };
  }
  function station(key,type='process',x=0,y=0) {
    return readStation({id:key,type,x,y},'station',200,200);
  }
  function validateGraph(stations) {
    const byId=new Map(), degree=new Map();
    for (const s of stations) {
      if (byId.has(s.id)) fail(s.id,'appears twice. Give each station a distinct ID.');
      byId.set(s.id,s);
      degree.set(s.id,0);
    }
    const starts=stations.filter(s=>s.type==='source');
    if (starts.length!==1) fail('The workflow','needs exactly one source.');
    if (!stations.some(s=>s.type==='sink')) fail('The workflow','needs an exit (sink).');
    for (const s of stations) {
      if (s.type==='sink') {
        if (s.routes.length) fail(s.id,'is an exit. Remove its outgoing routes.');
        continue;
      }
      const matches=new Set();
      for (const r of s.routes) {
        if (!byId.has(r.to)) fail(s.id,'points to missing station '+r.to+'.');
        if (r.to===s.id) fail(s.id,'cannot route back to itself.');
        if (byId.get(r.to).type==='source') fail(s.id,'cannot send parcels to the source.');
        matches.add(r.when);
        degree.set(r.to,degree.get(r.to)+1);
      }
      if (!matches.has('any') && !kinds.every(k=>matches.has(k)))
        fail(s.id,'needs an “any” route or a route for each parcel class.');
    }
    // A single root, no other zero-indegree nodes and a completed topological
    // traversal guarantee that every node is reachable from the source.
    for (const s of stations) if (s.type!=='source' && degree.get(s.id)===0)
      fail(s.id,'is unreachable. Connect an incoming route from another station.');
    const queue=starts.slice();
    for (let i=0;i<queue.length;i++) {
      for (const r of queue[i].routes) {
        const n=degree.get(r.to)-1;
        degree.set(r.to,n);
        if (!n) queue.push(byId.get(r.to));
      }
    }
    if (queue.length!==stations.length) {
      const loop=stations.find(s=>degree.get(s.id)>0);
      fail('The workflow','contains a cycle. Check connections leading to '+loop.id+'.');
    }
  }
  function normalize(raw) {
    record(raw,'Project',projectKeys);
    // The link belongs to an editor and is never loaded or used by the model.
    if (raw.$schema!==undefined) label(raw.$schema,'$schema',512);
    const {version=1,name='My facility',width=16,depth=11,minutes=480,seed=97001,
      speed=1.25,pattern='even',flagPct=10,heavyPct=5,feed,stations,obstacles=[]}=raw;
    const {volume=feed===undefined?2000:feed?.length}=raw;
    const out={
      version:choice(version,'version',[1]),
      name:label(name,'name',80),
      width:int(width,'width',4,200),
      depth:int(depth,'depth',4,200),
      minutes:int(minutes,'minutes',1,1440),
      volume:int(volume,'volume',1,100000),
      seed:int(seed,'seed',0,4294967295),
      speed:number(speed,'speed',.2,5),
      pattern:choice(pattern,'pattern',['even','waves','front']),
      flagPct:number(flagPct,'flagPct',0,100),
      heavyPct:number(heavyPct,'heavyPct',0,100)
    };
    if (raw.laneGap!==undefined) {
      const gap=number(raw.laneGap,'laneGap',0,60);
      if (Math.round(1000*gap)/1000!==gap) fail('laneGap','requires seconds with up to three decimals.');
      if (gap>0) out.laneGap=gap;
    }
    if (flagPct+heavyPct>100) fail('flagPct + heavyPct','cannot exceed 100%.');
    out.stations=list(stations,'stations',2,64,(s,p)=>readStation(s,p,width,depth));
    validateGraph(out.stations);
    out.obstacles=list(obstacles,'obstacles',0,100,(r,p)=>{
      record(r,p,obstacleKeys);
      const {x,y,w=1,h=1}=r;
      return {x:int(x,p+'.x',0,width-1),y:int(y,p+'.y',0,depth-1),
        w:int(w,p+'.w',1,width-x),h:int(h,p+'.h',1,depth-y)};
    });
    if (feed!==undefined) {
      if (!Array.isArray(feed)||feed.length!==volume)
        fail('feed','must contain exactly one arrival per parcel in volume.');
      let previous=0;
      const seen=new Set();
      out.feed=list(feed,'feed',1,100000,(r,p)=>{
        record(r,p,rowKeys);
        const at=int(r.at,p+'.at',previous,minutes*60000);
        previous=at;
        const key = r.key===undefined ? seen.size+1 : int(r.key,p+'.key',1,100000);
        if (seen.has(key)) fail(p+'.key','duplicates an earlier draw key. Omitted keys use the one-based row number.');
        seen.add(key);
        const row = {at,kind:choice(r.kind,p+'.kind',kinds)};
        if(r.key!==undefined) row.key=key;
        return row;
      });
    }
    return out;
  }

  // Compact declarations keep the six bundled examples legible. The exported
  // project files contain explicit fields and do not depend on these helpers.
  const to=(id,when='any',weight=1)=>({to:id,when,weight});
  const source=(name,x,y,...routes)=>({id:'in',name,type:'source',x,y,routes});
  const exit=(id,name,x,y)=>({id,name,type:'sink',x,y});
  const step=(id,name,x,y,servers,capacity,seconds,variation,machine,...routes)=>
    ({id,name,type:'process',x,y,servers,capacity,seconds,variation,machine,routes});
  const block=(x,y,w=1,h=1)=>({x,y,w,h});
  const samples = {
    parcel: {
      name:'Parcel hub',
      description:'Two staffed scan desks, a large-carton scale and a separate verification path.',
      width:16,depth:11,minutes:480,volume:2000,seed:97001,speed:1.25,pattern:'waves',flagPct:10,heavyPct:5,
      stations:[
        source('Receiving',1,5,to('scale','heavy'),to('deskA'),to('deskB')),
        step('scale','Large carton scale',4,5,1,5,28,15,true,to('deskA'),to('deskB')),
        step('deskA','Scan desk A',4,8,1,12,13,25,false,to('verify','flag'),to('sort')),
        step('deskB','Scan desk B',4,2,1,12,13,25,false,to('verify','flag'),to('sort')),
        step('verify','Automated verification',8,5,1,6,36,30,true,to('sort')),
        step('sort','Outbound sorter',11,5,1,12,8,12,true,to('out')),
        exit('out','Dispatch',14,5)
      ],
      obstacles:[block(0,8,2),block(0,2,2),block(8,8),block(12,2,2)]
    },
    forwarding: {
      name:'Freight forwarding',
      description:'Separate document checks, oversize handling and export consolidation.',
      width:32,depth:18,minutes:600,volume:6800,seed:113,speed:1.6,pattern:'front',flagPct:13,heavyPct:9,
      stations:[
        source('Inbound freight',1,9,to('register')),
        step('register','Register shipment',5,9,3,45,8,20,false,to('oversize','heavy'),to('capture')),
        step('capture','Measure and weigh',10,13,2,24,5,15,true,to('documents','flag'),to('merge')),
        step('oversize','Special freight desk',10,4,2,20,42,35,false,to('merge')),
        step('documents','Document review',16,14,3,30,58,25,false,to('merge')),
        step('merge','Consolidation',21,9,4,70,11,20,false,to('linehaul','heavy'),to('air')),
        exit('linehaul','Road carrier',29,4),exit('air','Airport transfer',29,13)
      ],
      obstacles:[block(3,14,4,2),block(7,0,7,2),block(15,5,2,4),block(24,6,2,6)]
    },
    returns: {
      name:'Returns center',
      description:'Inspect returns and route them to restocking, repair, or a separate disposition.',
      width:20,depth:14,minutes:480,volume:1200,seed:701,speed:1,pattern:'even',flagPct:16,heavyPct:8,
      stations:[
        source('Returns counter',1,7,to('check')),
        step('check','Identify return',4,7,1,15,19,30,false,to('inspect')),
        step('inspect','Condition inspection',8,7,2,18,42,30,false,
          to('repair','flag',4),to('reject','flag',1),to('bulk','heavy'),to('stock')),
        step('repair','Repair bench',13,11,2,20,180,45,false,to('stock')),
        step('bulk','Large item desk',13,3,1,8,70,15,false,to('stock')),
        exit('reject','Disposition hold',18,11),exit('stock','Return to stock',18,5)
      ],
      obstacles:[block(3,2,5,1),block(10,9,1,3),block(15,8,3)]
    },
    ecommerce: {
      name:'Order fulfillment',
      description:'Fix a packing bottleneck by changing staff or routing weights.',
      width:36,depth:20,minutes:540,volume:4500,seed:1702,speed:1.4,pattern:'waves',flagPct:8,heavyPct:7,
      stations:[
        source('Released orders',1,10,to('pick')),
        step('pick','Order picking',6,10,6,80,23,30,false,to('large','heavy'),to('packA','any',3),to('packB','any',2)),
        step('packA','Packing line A',14,16,1,40,18,25,false,to('label')),
        step('packB','Packing line B',14,10,2,32,18,25,false,to('label')),
        step('large','Oversize packing',14,4,1,15,43,25,false,to('label')),
        step('label','Print and apply',23,10,1,45,4,10,true,to('express','flag'),to('ground','heavy'),to('ground','any',4),to('express')),
        exit('express','Express carrier',33,15),exit('ground','Ground carrier',33,5)
      ],
      obstacles:[block(2,3,7,2),block(2,15,7,2),block(18,7,2,7),block(26,7,2,7)]
    },
    sorter: {
      name:'Regional sorter',
      description:'A 100,000-parcel shift with parallel inductions, manual review and regional exits.',
      width:100,depth:55,minutes:840,volume:100000,seed:4407,speed:3.5,pattern:'waves',flagPct:2,heavyPct:4,
      stations:[
        source('Inbound merge',2,27,to('induct1'),to('induct2'),to('induct3'),to('induct4')),
        ...[47,34,20,7].map((y,i)=>step('induct'+(i+1),'Induction '+(i+1),17,y,1,80,.95,10,true,
          to('manual','flag'),to('large','heavy'),to(i<2?'north':'south'))),
        step('manual','Review team',38,33,4,70,36,35,false,to('north'),to('south')),
        step('large','Large freight bypass',38,21,2,60,10,15,true,to('oversize')),
        step('north','Upper sorter',63,40,2,150,1.05,8,true,to('region1','any',3),to('region2','any',2),to('region3')),
        step('south','Lower sorter',63,14,2,150,1.05,8,true,to('region4'),to('region5','any',2),to('region6','any',2)),
        exit('oversize','Freight exit',97,27),
        ...[50,42,35,19,12,4].map((y,i)=>exit('region'+(i+1),'Region '+(i+1),97,y))
      ],
      obstacles:[block(9,10,2,12),block(9,33,2,12),block(26,10,6,10),block(26,35,6,10),block(49,9,5,15),block(49,31,5,15),block(77,12,4,30)]
    },
    minimal: {
      name:'Blank workflow',
      description:'Start small with one workbench between entry and exit.',
      width:8,depth:6,minutes:240,volume:300,seed:1,speed:1,pattern:'even',flagPct:0,heavyPct:0,
      stations:[
        source('Entry',1,3,to('work')),
        step('work','Workbench',4,3,1,8,17,20,false,to('out')),
        exit('out','Exit',6,3)
      ]
    }
  };
  function presets() {
    return Object.entries(samples).map(([id,{name,description}])=>({id,name,description}));
  }
  function preset(key='parcel') {
    if (typeof key!=='string'||!Object.hasOwn(samples,key)) fail('Template','must be one of '+Object.keys(samples).join(', ')+'.');
    const {description,...project}=samples[key];
    return normalize(project);
  }
  return Object.freeze({normalize,presets,preset,station});
});

