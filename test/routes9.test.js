'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const R=require('../kit/routes.js');

function station(id,x,y,...targets) {
  return {id,x,y,type:targets.length?'process':'sink',routes:targets.map(to=>({to}))};
}
const project=(stations,obstacles=[],width=8,depth=6)=>({width,depth,stations,obstacles});
function line(count,width,depth,obstacles) {
  const stations=Array.from({length:count},(_,i)=>station('s'+i,-1,-1,...(i+1<count?['s'+(i+1)]:[])));
  stations[0].type='source';
  return project(stations,obstacles,width,depth);
}
const total=cfg=>R.plan(cfg).paths.reduce((s,p)=>s+p.distance,0);
const key=p=>p.x+','+p.y;
function reject(cfg,err) {
  const result=R.plan(cfg);
  assert.equal(result.ok,false);
  assert.deepEqual(result.paths,[]);
  assert.ok(result.errors.length && result.errors.every(x=>typeof x==='string'));
  if (err) assert.match(result.errors.join(' '),err);
}

// Independent shortest-distance oracle by repeated relaxation of unit edges.
function distance(cfg,source,target) {
  const {width,depth,stations,obstacles}=cfg;
  const blocked=new Set(stations.filter(s=>s!==source && s!==target).map(key));
  for (const {x,y,w,h} of obstacles)
    for(let i=0;i<w;i++)for(let j=0;j<h;j++)blocked.add([x+i,y+j].join(','));
  const steps=Array.from({length:depth},()=>Array(width).fill(Infinity));
  steps[source.y][source.x]=0;
  for (let changed=true;changed;) {
    changed=false;
    for(let y=0;y<depth;y++)for(let x=0;x<width;x++) {
      if(blocked.has(key({x,y})))continue;
      const best=1+Math.min(steps[y-1]?.[x]??Infinity,steps[y+1]?.[x]??Infinity,
        steps[y][x-1]??Infinity,steps[y][x+1]??Infinity);
      if(best<steps[y][x]){steps[y][x]=best;changed=true;}
    }
  }
  return steps[target.y][target.x];
}
function prove(cfg) {
  const follow=R.plan(cfg);
  const expected=[];
  for(const s of cfg.stations)for(const t of new Set(s.routes.map(e=>e.to))){
    const other=cfg.stations.find(p=>p.id===t);
    expected.push({from:s.id,to:t,distance:distance(cfg,s,other)});
  }
  if(expected.some(p=>!Number.isFinite(p.distance))) {reject(cfg,/No open path/);return false;}
  assert.equal(follow.ok,true,follow.errors.join(' '));
  assert.deepEqual(follow.errors,[]);
  assert.deepEqual(follow.paths.map(({from,to,distance})=>({from,to,distance})),expected);
  for(const {from,to,distance:d,points:p} of follow.paths){
    assert.equal(p.length,d+1);
    assert.equal(key(p[0]),key(cfg.stations.find(s=>s.id===from)));
    assert.equal(key(p[d]),key(cfg.stations.find(s=>s.id===to)));
    for(const [i,{x,y}] of p.entries()){
      assert(Number.isInteger(x)&&x>=0&&x<cfg.width&&Number.isInteger(y)&&y>=0&&y<cfg.depth);
      if(i) assert.equal(Math.abs(x-p[i-1].x)+Math.abs(y-p[i-1].y),1);
      if(i>0 && i<d) assert(!cfg.stations.some(s=>s.x===x&&s.y===y));
      assert(!cfg.obstacles.some(o=>x>=o.x&&x<o.x+o.w&&y>=o.y&&y<o.y+o.h));
    }
  }
  return true;
}

test('route lengths follow aisle geometry and stop at unrelated stations even if those are destinations too',()=>{
  const cfg=project([station('A',0,2,'B','C','C'),station('B',3,2,'C'),station('C',7,2)]);
  const snapshot=structuredClone(cfg);
  assert(prove(cfg));
  const p=R.plan(cfg);
  assert.deepEqual(p.paths.map(p=>p.distance),[3,9,4]);
  assert.deepEqual(cfg,snapshot);
  assert.deepEqual(R.plan(cfg),p);
  cfg.obstacles.push({x:2,y:0,w:1,h:5});
  assert(prove(cfg));
  assert.deepEqual(R.plan(cfg).paths.map(p=>p.distance),[9,13,4]);
  cfg.obstacles[0].h=6;
  reject(cfg,/No open path from A/);
});

test('a shared crossing is open to both directed routes and singleton links have zero length',()=>{
  const cfg=project([station('W',0,2,'E'),station('N',3,5,'S'),station('E',7,2),
    station('S',3,0,'S')]);
  assert(prove(cfg));
  const p=R.plan(cfg).paths;
  assert.deepEqual(p[0].points[3],p[1].points[3]);
  assert.deepEqual(p[2].points,[{x:3,y:0}]);
  assert(Object.isFrozen(p[0].points[3]));
});

test('malformed drafts and off-floor or overlapping obstacles give no partial usable result',()=>{
  const cfg=project([station('a',0,0,'b'),station('b',2,3)]);
  for(const draft of [null,[],{},'room',{...cfg,width:3},{...cfg,depth:201},{...cfg,width:5.25},
    {...cfg,obstacles:{}},{...cfg,obstacles:[null]},{...cfg,obstacles:[{x:7,y:4,w:2,h:1}]},
    {...cfg,obstacles:[{x:5,y:4,w:1,h:0}]},{...cfg,stations:[,null]},
    {...cfg,obstacles:new Array(101)},line(65,100,200),
    project([{id:123,x:1,y:1}]),
    project([{id:'x',x:0,y:0,routes:null}]),project([{id:'x',x:0,y:0,routes:[null]}])]){
    reject(draft);
    assert.throws(()=>R.arrange(draft),RangeError);
  }
  for(const draft of [project([station('a',-1,0)]),project([station('a',0,6)])]){
    reject(draft);
    assert(R.plan(R.arrange(draft)).ok);
  }
  reject(project([station('X',0,0,'missing')]),/destination/);
  reject(project([station('X',0,0),station('X',1,0)]),/unique/);
  reject(project([station('X',1,0),station('Y',1,0)]),/another station/);
  reject({...cfg,obstacles:[{x:1,y:1,w:3,h:3}]},/an obstacle/);
  reject(project([], [{x:0,y:0,w:2,h:3},{x:1,y:2,w:2,h:3}]),/overlaps/);
  assert.equal(R.vacancy(null),null);
  reject({...cfg,obstacles:[{x:0,y:0}]},/an obstacle/);
  assert.deepEqual(R.plan({...cfg,obstacles:[{x:1,y:1}]}),
    R.plan({...cfg,obstacles:[{x:1,y:1,w:1,h:1}]}));
});

test('large coordinates, no horizontal wrap and no inherited map keys',()=>{
  const cfg=project([station('__proto__',0,199,'constructor'),station('constructor',199,0)],[],200,200);
  const p=R.plan(cfg);
  assert(p.ok);
  assert.equal(p.paths[0].distance,398);
  cfg.obstacles.push({x:50,y:0,w:100,h:200});
  reject(cfg,/No open path/);
});

test('deterministic random boards match a separate geodesic check on every link',()=>{
  let state=90210,success=0;
  function pick(n){state=(1664525*state+1013904223)>>>0;return state%n;}
  for(let n=0;n<192;n++){
    const w=4+pick(6),h=4+pick(5);
    const pool=Array.from({length:w*h},(_,i)=>[i%w,Math.floor(i/w)]);
    const cell=()=>pool.splice(pick(pool.length),1)[0];
    const group=[station('a',...cell(),'b','c'),station('b',...cell(),'c'),station('c',...cell())];
    const obs=Array.from({length:pick(Math.floor(pool.length*.65))},()=>{
      const [x,y]=cell();return {x,y,w:1,h:1};
    });
    success+=Number(prove(project(group,obs,w,h)));
  }
  assert(success>10&&success<182);
});

test('auto placement repairs a draft and retains a deep copy of configuration and fixed geometry',()=>{
  const draft=project([station('end',-1,1),station('a',3,3,'end'),station('b',3,3,'end'),
    station('in',4,3,'a','b')],[{x:7,y:0,w:1,h:8}],16,8);
  draft.custom={nested:[[1,2]]};
  draft.stations[2].routes[0].weight=3;
  const snapshot=structuredClone(draft);
  const cfg=R.arrange(draft);
  assert(prove(cfg));
  assert.deepEqual(cfg,R.arrange(draft));
  assert.deepEqual(cfg.obstacles,draft.obstacles);
  assert(cfg.stations.every(s=>s.x>7));
  const [out,a,b,input]=cfg.stations;
  assert(input.x<a.x&&a.x===b.x&&a.x<out.x);
  assert(a.y>b.y);
  assert.equal(b.routes[0].weight,3);
  assert.deepEqual(cfg.custom,draft.custom);
  cfg.custom.nested[0][0]=-1;
  cfg.obstacles[0].x=5;
  b.routes[0].weight=10;
  assert.deepEqual(draft,snapshot);
});

test('dense chains use adjacent folded rows, vacancy avoids existing routes and full rooms report no space',()=>{
  const dense=R.arrange(line(64,8,8));
  assert(prove(dense));
  assert.equal(total(dense),63);
  assert.equal(R.vacancy(dense),null);
  const longer=R.arrange(line(20,10,10));
  assert.equal(total(longer),23);
  assert.throws(()=>R.arrange(line(17,4,4)),/free tiles/);
  const cfg=project([station('one',0,2,'two'),station('two',7,2)]);
  const v=R.vacancy(cfg);
  assert(v&&v.y!==2);
  cfg.stations.push(station('added',v.x,v.y));
  assert.equal(total(cfg),7);
  assert.equal(R.vacancy(project([],[{x:0,y:0,w:8,h:6}])),null);
  const split=line(5,4,4,[{x:1,y:0,w:2,h:4}]);
  assert.throws(()=>R.arrange(split),/place all routes/);
});

test('a connected aisle can link every pair around a fixed interior obstruction',()=>{
  const cfg=line(7,4,4,[{x:1,y:1,w:1,h:1}]);
  cfg.stations.forEach((s,i)=>{
    s.routes=cfg.stations.slice(i+1).map(t=>({to:t.id}));
  });
  const arranged=R.arrange(cfg);
  assert(prove(arranged));
  assert.equal(R.plan(arranged).paths.length,21);
  assert.deepEqual(arranged.obstacles,cfg.obstacles);
});

test('the browser API runs with no import, build or network dependency',()=>{
  const env=vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve('../kit/routes.js'),'utf8'),env);
  const cfg=line(8,13,13);
  const localPlan=R.plan(R.arrange(cfg));
  const client=env.ShiftRoutes;
  assert.equal(JSON.stringify(client.plan(client.arrange(cfg))),JSON.stringify(localPlan));
});
