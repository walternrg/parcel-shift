/* Small public editing functions. Each operation produces a new project.
 * Drafts may be incomplete. Call evaluate() before simulating them.
 * Feed rows are immutable inputs and shared across undo checkpoints. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./config.js'),require('./routes.js'));
  else root.ShiftDesign=make(root.ShiftConfig,root.ShiftRoutes);
})(globalThis,function(C,R){
  'use strict';
  function clone(c){
    return {...c,stations:c.stations.map(s=>({...s,routes:s.routes.map(e=>({...e}))})),obstacles:c.obstacles.map(o=>({...o}))};
  }
  function locate(c,id){return id?.startsWith('@')?c.obstacles[Number(id.slice(1))]:c.stations.find(s=>s.id===id);}
  function evaluate(c){
    try{
      const config=C.normalize(c);
      const plan=R.plan(config);
      if(!plan.ok)return {ok:false,error:plan.errors[0],plan};
      return {ok:true,config,plan};
    }catch(e){return {ok:false,error:e.message,plan:R.plan(c)};}
  }
  function available(c){
    const p=R.vacancy(c);
    if(!p)throw Error('Fix any overlaps or enlarge the room to free a tile.');
    return p;
  }
  function newId(c,base){
    for(let i=1;i<1000;i++)if(!locate(c,base+i))return base+i;
    throw Error('No available station ID.');
  }
  function add(c,from,mode='insert',routeIndex=0){
    const a=clone(c),p=available(a);
    if(mode==='obstacle'){
      if(a.obstacles.length>=100)throw Error('The floor already has 100 obstacles.');
      a.obstacles.push({...p,w:1,h:1});
      return {config:a,id:'@'+(a.obstacles.length-1)};
    }
    if(a.stations.length>=64)throw Error('The floor already has 64 stations.');
    const origin=locate(a,from),edge=origin?.routes?.[routeIndex];
    if(!edge)throw Error('Choose a connection to extend.');
    const exit=mode==='exit', key=newId(a,exit?'exit':'work');
    let station=C.station(key,exit?'sink':'process',p.x,p.y);
    if(exit){
      station.name='Exit '+key.slice(4);
      origin.routes.splice(routeIndex+1,0,{...edge,to:key});
    }else if(mode==='parallel'){
      const original=locate(a,edge.to);
      if(original.type!=='process')throw Error('Choose a connection leading to a work station.');
      station={...original,...p,id:key,name:original.name.slice(0,41)+' copy',routes:original.routes.map(e=>({...e}))};
      origin.routes.splice(routeIndex+1,0,{...edge,to:key});
    }else if(mode==='insert'){
      station.name='Work station '+key.slice(4);
      station.routes=[{to:edge.to,when:'any',weight:1}];
      edge.to=key;
    }else throw Error('Unknown type of addition.');
    a.stations.push(station);
    return {config:a,id:key};
  }
  function remove(c,id){
    const a=clone(c),s=locate(a,id);
    if(!s)throw Error('Select an item.');
    if(id.startsWith('@')){a.obstacles.splice(Number(id.slice(1)),1);return a;}
    if(s.type==='source')throw Error('Keep the intake point. It can be moved or renamed.');
    if(s.type==='sink'&&a.stations.filter(r=>r.type==='sink').length===1)throw Error('Add a second exit before removing this one.');
    const destinations=new Set(s.routes.map(e=>e.to));
    // Bypass only an unambiguous destination. Other connections need review.
    for(const source of a.stations){
      if(destinations.size===1){
        for(const e of source.routes)if(e.to===s.id)e.to=s.routes[0].to;
      }else source.routes=source.routes.filter(e=>e.to!==s.id);
    }
    a.stations=a.stations.filter(n=>n.id!==s.id);
    return a;
  }
  function move(c,id,x,y){
    const a=clone(c),p=locate(a,id);
    if(!p||!Number.isFinite(x)||!Number.isFinite(y))throw Error('Select an item and an available tile.');
    p.x=Math.max(0,Math.min(c.width-(p.w||1),Math.round(x)));
    p.y=Math.max(0,Math.min(c.depth-(p.h||1),Math.round(y)));
    return a;
  }
  function totals(c){
    const p=c.stations.filter(s=>s.type==='process');
    return {stations:p.length,people:p.reduce((v,s)=>v+(s.machine?0:s.servers),0),
      machines:p.reduce((v,s)=>v+(s.machine?s.servers:0),0)};
  }
  function sameInput(a,b){
    if(a.seed!==b.seed||a.volume!==b.volume||a.minutes!==b.minutes)return false;
    if(a.feed||b.feed)return !!a.feed&&!!b.feed&&a.feed.every((row,i)=>row.at===b.feed[i].at&&row.kind===b.feed[i].kind&&(row.key??i+1)===(b.feed[i].key??i+1));
    return ['pattern','heavyPct','flagPct'].every(k=>a[k]===b[k]);
  }
  return Object.freeze({clone,locate,evaluate,add,remove,move,totals,sameInput});
});
