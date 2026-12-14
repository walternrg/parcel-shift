/* Floor geometry in one-metre cells. Origins and destinations occupy tiles.
 * Other stations and rectangular obstructions cannot be crossed. */
(function (root, create) {
  if (typeof module === 'object' && module.exports) module.exports = create();
  else root.ShiftRoutes = create();
})(globalThis, function () {
  'use strict';

  const integer = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const failed = errors => ({ok:false, errors, paths:[]});
  const WALL = 1, STATION = 2;
  const tag = (s,i) => typeof s?.id === 'string' && /^[a-zA-Z0-9_.-]{1,48}$/.test(s.id)
    ? s.id : 'station ' + (i+1);

  function read(config, positions=true, edges=true) {
    const errors = [];
    const {width, depth, stations, obstacles=[]} = config || {};
    if (!integer(width,4,200) || !integer(depth,4,200))
      errors.push('Set room width and depth to whole metres from 4 to 200.');
    if (!Array.isArray(stations) || stations.length > 64)
      errors.push('Use an array of up to 64 stations.');
    if (!Array.isArray(obstacles) || obstacles.length > 100)
      errors.push('Use an array of up to 100 rectangular obstacles.');
    if (errors.length) return {errors};

    // A one-tile border prevents wraparound from one row to the next.
    const stride=width+2, count=stride*(depth+2);
    const key = (x,y) => (y+1)*stride+x+1;
    const point = k => ({x:k%stride-1,y:Math.floor(k/stride)-1});
    const inside = p => integer(p?.x,0,width-1) && integer(p.y,0,depth-1);
    const tiles = new Uint8Array(count).fill(WALL);
    for (let y=0;y<depth;y++) tiles.fill(0,key(0,y),key(width,y));
    for (const [i,o] of obstacles.entries()) {
      const {w=1,h=1}=o || {};
      if (!inside(o) || !integer(w,1,width-o.x) || !integer(h,1,depth-o.y)) {
        errors.push('Obstacle '+(i+1)+' needs a whole, positive width and height and must fit inside the room.');
        continue;
      }
      let overlap=false;
      for (let y=o.y;y<o.y+h;y++) for (let x=o.x;x<o.x+w;x++) {
        const k=key(x,y);
        if (tiles[k]) overlap=true;
        tiles[k]=WALL;
      }
      if (overlap) errors.push('Obstacle '+(i+1)+' overlaps an earlier obstacle. Separate the rectangles.');
    }

    const byId=new Map(), cell=[], links=[];
    for (const [i,s] of stations.entries()) {
      if (edges && (typeof s?.id !== 'string' || !s.id.trim() || byId.has(s.id))) {
        errors.push('Station '+(i+1)+' needs a unique, nonempty ID.');
        continue;
      }
      if (edges) byId.set(s.id,i);
      if (!positions) continue;
      if (!inside(s)) {
        errors.push('Move '+tag(s,i)+' to a whole tile inside the room.');
        continue;
      }
      const k=key(s.x,s.y);
      if (tiles[k]) errors.push(tag(s,i)+' overlaps '+(tiles[k]===WALL?'an obstacle':'another station')+'. Choose a free tile.');
      else tiles[k]=STATION;
      cell[i]=k;
    }
    if (errors.length) return {errors};
    if (edges) for (const [i,s] of stations.entries()) {
      const targets=new Set();
      if (s.routes !== undefined && !Array.isArray(s.routes)) {
        errors.push('Use an array of routes at '+tag(s,i)+'.');
        continue;
      }
      for (const r of s.routes || []) {
        const j=byId.get(r?.to);
        if (j === undefined) {
          errors.push('Choose an existing route destination at '+tag(s,i)+'.');
          break;
        }
        targets.add(j);
      }
      links.push([...targets]);
    }
    return {errors,width,depth,tiles,cell,key,point,stations,links,step:[1,stride,-1,-stride]};
  }

  // One breadth-first search per origin. A station may be the final step of
  // a route but never a shortcut on the way to any other destination.
  function trace(b,checkOnly) {
    const {tiles,stations,links,cell,step,point}=b;
    const prev=new Int32Array(tiles.length), queue=new Int32Array(tiles.length);
    // A dense graph can reuse a long aisle hundreds of times. Share read-only
    // coordinates within a plan without sharing any mutable station record.
    const paths=[], errors=[], cache=[];
    const coord=k=>cache[k] || (cache[k]=Object.freeze(point(k)));
    for (const [i,targets] of links.entries()) {
      if (!targets.length) continue;
      const start=cell[i];
      prev.fill(-1);
      prev[start]=start;
      queue[0]=start;
      const goals=new Set(targets.map(j=>cell[j]));
      goals.delete(start);
      for (let head=0,tail=1; head<tail && goals.size; head++) {
        const k=queue[head];
        for (const delta of step) {
          const n=k+delta;
          if (tiles[n]===WALL || prev[n]!==-1) continue;
          prev[n]=k;
          if (tiles[n]===STATION) goals.delete(n);
          else queue[tail++]=n;
        }
      }
      if (checkOnly) {
        if (goals.size) return false;
        continue;
      }
      for (const j of targets) {
        const end=cell[j];
        if (prev[end]===-1) {
          errors.push('No open path from '+tag(stations[i],i)+' to '+tag(stations[j],j)+'. Clear an aisle or move a station.');
          break;
        }
        const points=[];
        for (let k=end;;k=prev[k]) {
          points.push(coord(k));
          if (k===start) break;
        }
        paths.push({from:stations[i].id,to:stations[j].id,points:points.reverse(),distance:points.length-1});
      }
    }
    if (checkOnly) return true;
    return errors.length ? failed(errors) : {ok:true, errors, paths};
  }

  function plan(config) {
    const b=read(config);
    return b.errors.length ? failed(b.errors) : trace(b,false);
  }

  // Offer a central free tile. Prefer one off the current route network so
  // adding a disconnected station to a valid draft need not reroute the rest.
  function vacancy(config) {
    const b=read(config,true,false);
    if (b.errors.length) return null;
    const {width,depth,tiles,key}=b;
    const used=new Set();
    for (const path of plan(config).paths) for (const p of path.points) used.add(key(p.x,p.y));
    let best=null,score=Infinity;
    for (let y=0;y<depth;y++) for (let x=0;x<width;x++) {
      const k=key(x,y);
      if (tiles[k]) continue;
      const cost=(used.has(k)?1e6:0)+(2*x+1-width)**2+(2*y+1-depth)**2;
      if (cost<score) {score=cost; best={x,y};}
    }
    return best;
  }

  // Longest upstream chain places each level one column further east.
  // Break ties by input order, and open cycles deterministically so unfinished
  // diagrams can still be positioned before workflow validation.
  function levels(b) {
    const {stations,links}=b;
    const incoming=stations.map(()=>0), depth=stations.map(()=>0);
    const remaining=new Set(stations.keys());
    for (const row of links) for (const j of row) incoming[j]++;
    while (remaining.size) {
      let i;
      for (const next of remaining) if (!incoming[next]) {i=next; break;}
      if (i===undefined) i=remaining.values().next().value;
      remaining.delete(i);
      for (const j of links[i]) if (remaining.has(j)) {
        incoming[j]--;
        depth[j]=Math.max(depth[j],depth[i]+1);
      }
    }
    if (!links.some(r=>r.length)) {
      const order=['source','process','sink'];
      stations.forEach((s,i)=>{ depth[i]=Math.max(0,order.indexOf(s.type)); });
    }
    const groups=[];
    for (const i of stations.keys()) (groups[depth[i]] ||= []).push(i);
    return groups.filter(Boolean);
  }

  // Prefer the largest connected free area if a wall cuts the room in two.
  function spaces(b) {
    const {tiles,step}=b;
    const seen=tiles.slice(), areas=[];
    for (let k=0;k<seen.length;k++) {
      if (seen[k]) continue;
      const a=[k];
      seen[k]=1;
      for (let h=0;h<a.length;h++) for (const d of step) {
        const n=a[h]+d;
        if (seen[n]) continue;
        seen[n]=1;
        a.push(n);
      }
      areas.push(a);
    }
    return areas.sort((a,b)=>b.length-a.length);
  }

  // If blockages break the regular aisle patterns, grow one connected
  // aisle and reserve it. Each extension opens as many new adjacent tiles
  // as possible. Any subset of those tiles can now hold connected stations.
  function aisleSides(b,area) {
    const UNSEEN=1, SIDE=2, AISLE=3;
    const state=new Uint8Array(b.tiles.length), options=[[],[],[],[],[]];
    for (const k of area) state[k]=UNSEEN;
    const score=k=>b.step.reduce((n,d)=>n+(state[k+d]===UNSEEN),0);
    const extend=k=>{
      state[k]=AISLE;
      for (const d of b.step) {
        const next=k+d;
        if (state[next]!==UNSEEN) continue;
        state[next]=SIDE;
        options[score(next)].push(next);
      }
    };
    extend(area[0]);
    for (let i=4;i>0;) {
      if (!options[i].length) {i--;continue;}
      const k=options[i].pop(), n=score(k);
      if (n<i) options[n].push(k);
      else {extend(k);i=4;}
    }
    return (x,y)=>state[b.key(x,y)]===SIDE;
  }

  function place(b,groups,area) {
    const {stations,point,key}=b;
    const all=area.map(point);
    let left=Infinity,bottom=Infinity,right=-1,top=-1;
    for (const {x,y} of all) {
      left=Math.min(left,x); bottom=Math.min(bottom,y);
      right=Math.max(right,x); top=Math.max(top,y);
    }
    const width=right-left+1, height=top-bottom+1;
    const spaced=(i,n,size)=>Math.floor((i+.5)*size/n);
    const ordered=groups.flat();
    function attempt(positions) {
      if (positions.length!==stations.length) return false;
      const tiles=b.tiles.slice();
      const cell=positions.map(p=>key(p.x,p.y));
      for (const k of cell) tiles[k]=STATION;
      return trace({...b,tiles,cell},true);
    }
    // Fold a long unbranched workflow into evenly spaced rows when there is
    // no room for a column per step. Alternate rows face opposite directions.
    if (groups.length>width && stations.length===groups.length &&
        b.links.every(r=>r.length<=1) && area.length===width*height) {
      const pos=[], rows=Math.ceil(stations.length/width);
      const span=Math.ceil(stations.length/rows);
      ordered.forEach((index,k)=>{
        const row=Math.floor(k/span), x=spaced(k%span,span,width);
        pos[index]={x:left+(row%2?width-1-x:x),y:top-spaced(row,rows,height)};
      });
      if (attempt(pos)) return pos;
    }
    for (const vertical of [false,true]) {
      const oriented=all.map(p=>({p,u:vertical?top-p.y:p.x-left,v:vertical?p.x-left:top-p.y}));
      const w=vertical?height:width, h=vertical?width:height;
      // Leave open aisles between rows or columns on alternate passes.
      const patterns=[()=>true, (u,v)=>v%3!==1 && u!==Math.floor(w/2),
        (u,v)=>u%3!==1 && v!==Math.floor(h/2), (u,v)=>!(u%2) && !(v%2)];
      let sides;
      if (!vertical) patterns.push((u,v,p)=>(sides ||= aisleSides(b,area))(p.x,p.y));
      for (const allow of patterns) {
        const pool=oriented.filter(({u,v,p})=>allow(u,v,p));
        if (pool.length<stations.length) continue;
        const pos=[];
        for (const [level,group] of groups.entries()) {
          const u=spaced(level,groups.length,w);
          for (const [row,index] of group.entries()) {
            const v=spaced(row,group.length,h);
            let winner=0, distance=Infinity;
            for (let n=0;n<pool.length;n++) {
              const d=(u-pool[n].u)**2+(v-pool[n].v)**2;
              if (d<distance) {winner=n; distance=d;}
              if (!d) break;
            }
            pos[index]=pool[winner].p;
            pool[winner]=pool[pool.length-1];
            pool.pop();
          }
        }
        if (attempt(pos)) return pos;
      }
      // A completely filled room can still fit a chain with adjacent steps.
      const snake=oriented.sort((a,b)=>a.v-b.v || (a.v%2?b.u-a.u:a.u-b.u));
      const pos=[];
      ordered.forEach((index,n)=>{pos[index]=snake[n].p;});
      if (attempt(pos)) return pos;
    }
    return null;
  }

  function arrange(config) {
    const b=read(config,false);
    if (b.errors.length) throw new RangeError(b.errors[0]);
    const clone=()=>JSON.parse(JSON.stringify(config));
    if (!b.stations.length) return clone();
    const groups=levels(b), areas=spaces(b);
    const all=areas.flat();
    if (all.length<b.stations.length) throw new RangeError('Too few free tiles for the stations. Enlarge the room or remove an obstacle.');
    const choices=areas.filter(a=>a.length>=b.stations.length).slice(0,4);
    if (areas.length>1) choices.push(all);
    for (const area of choices) {
      const pos=place(b,groups,area);
      if (!pos) continue;
      const copy=clone();
      copy.stations.forEach((s,i)=>Object.assign(s,pos[i]));
      return copy;
    }
    if (plan(config).ok) return clone();
    throw new RangeError('Could not place all routes. Clear more aisle space, enlarge the room or place the stations manually.');
  }
  return Object.freeze({plan,arrange,vacancy});
});
