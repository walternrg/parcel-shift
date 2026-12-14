// Parcel Shift • order picking floor. All time and quantity values are
// sampled from a fulfillment result. Nothing here schedules or moves work.
(function(root, build) {
  'use strict';
  if (typeof module==='object' && module.exports) module.exports=build(root, require('./fulfillment.js'));
  else root.ShiftPickScene=build(root,root.ShiftFulfillment);
})(globalThis,function(root,F) {
  'use strict';
  const {sin,cos,hypot,PI}=Math;
  const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
  const ease=t=>clamp(t)**2*(3-2*clamp(t));
  const sides=[-1,1];
  const colors=['#1475d1','#e85d21','#008576','#854ac1','#b44179','#087c99'];
  const color=id=>colors[(id-1)%colors.length]||colors[0];
  const ink='#172f42',rail='#41596b',alum='#839da9',fog='#bfced6',
    paper='#f5faf9!',yellow='#ffad20!',mint='#2edda8!',red='#ec442e!';
  const cardboards=['#cb8847','#d99853','#e5a662','#bf773d','#d69456'];
  const labels=['#1b70b6!','#378a82!','#ce6237!','#675cb3!'];
  const key=(x,y)=>y*10000+x;
  const styleFor=sku=>{
    let h=0;
    for(const ch of sku)h=(h*31+ch.charCodeAt(0))>>>0;
    return h;
  };

  // Basis vectors make it possible to articulate the hands and legs in the
  // same local coordinates on every leg. Forward is local +Y, right is +X.
  function geometry(divisor){
    let mesh=[],x0=0,y0=0,z0=0,u=0,v=1;
    const point=(x,y,z)=>[(x0+x*v+y*u)/divisor,(y0+y*v-x*u)/divisor,(z0+z)/divisor];
    const quad=(a,b,c,d,t)=>mesh.push([a,b,c,t],[a,c,d,t]);
    function at(x,y,z,fn,ux=0,uy=1){
      const xx=x0,yy=y0,zz=z0,uu=u,vv=v;
      x0+=x*v+y*u;y0+=y*v-x*u;z0+=z;
      u=ux*vv+uy*uu;v=uy*vv-ux*uu;
      fn();
      x0=xx;y0=yy;z0=zz;u=uu;v=vv;
    }
    function box(x,y,z,w,d,h,t){
      const l=x-w/2,r=x+w/2,f=y-d/2,b=y+d/2,m=z-h/2,n=z+h/2;
      const A=point(l,f,n),B=point(r,f,n),C=point(r,b,n),D=point(l,b,n);
      quad(A,B,C,D,t);
      if(!h)return;
      const a=point(l,f,m),g=point(r,f,m),c=point(r,b,m),j=point(l,b,m);
      quad(a,g,B,A,t);quad(g,c,C,B,t);quad(c,j,D,C,t);quad(j,a,A,D,t);
      if(m>0.05)quad(j,c,g,a,t);
    }
    const tile=(x,y,z,w,d,t)=>box(x,y,z,w,d,0,t);
    function shadow(x,y,w,d){
      tile(x+.035,y-.045,.008,w+.21,d+.22,'#bacbd1!');
      tile(x+.025,y-.03,.009,w+.10,d+.12,'#a6bac2!');
      tile(x,y,.010,w,d,'#91aab4!');
    }
    // An articulated limb between two joints. Local +Z is the up direction.
    function bar(a,b,w,t){
      const [x,y,z]=a,dx=b[0]-x,dy=b[1]-y,dz=b[2]-z;
      const h=hypot(dx,dy),l=hypot(dx,dy,dz);
      if(l<1e-7)return;
      const s=h>1e-6?dx/h:0,c=h>1e-6?dy/h:1;
      const by=(p,m,n)=>point(p[0]+(c*m+s*dz/l*n)*w,p[1]+(-s*m+c*dz/l*n)*w,p[2]-h/l*n*w);
      const corners=p=>[by(p,-1,-1),by(p,1,-1),by(p,1,1),by(p,-1,1)];
      const low=corners(a),high=corners(b);
      for(let i=0;i<4;i++)quad(low[i],low[(i+1)%4],high[(i+1)%4],high[i],t);
      quad(high[0],high[1],high[2],high[3],t);
    }
    function start(records=[]){mesh=records;}
    function append(faces){for(const f of faces)mesh.push(f);}
    return {point,quad,box,tile,bar,at,shadow,start,append,get mesh(){return mesh;}};
  }

  function room(p) {
    const w=p.width,d=p.depth;
    return {w,d,x:(w-1)/2,y:(d-1)/2,span:hypot(w,d),divisor:Math.max(1,(hypot(w,d)*.5+10)/56)};
  }
  function shell(g,r,p,lod,walls){
    const {box,at,tile,shadow}=g,{w,d,x,y}=r;
    g.start();
    box(x,y,-.18,w+.28,d+.28,.32,alum);
    box(x,y,-.083,w+.31,d+.31,.066,ink);
    box(x,y,-.032,w+.28,d+.28,.062,'#d6e1e6');
    for(let i=1;i<w;i++)tile(i-.5,y,.001,i%5?.014:.024,d,'#bcced5');
    for(let i=1;i<d;i++)tile(x,i-.5,.002,w,i%5?.014:.024,'#bcced5');
    for(let i=0;i<4;i++){
      const a=PI*i/2,half=(i%2?d:w)/2,edge=-(i%2?w:d)/2;
      at(x,y,0,()=>{
        tile(0,edge+.054,.004,half*2-.04,.045,paper);
        box(0,edge-.15,-.185,half*2+.27,.018,.067,rail);
        for(const s of sides)box(s*(half-.57),edge-.152,-.14,1.07,.018,.092,yellow);
        for(let k=0;k<=2*half;k++)tile(k-half,edge-.057,.002,k%5?.016:.05,.104,rail);
      },sin(a),cos(a));
    }
    // A removable north wall keeps the front edge of the floor visible.
    if(walls&1){
      at(x,d-.415,0,()=>{
        const bays=Math.max(1,Math.min(12,Math.floor(w/3.7)));
        const step=w/bays,wide=Math.min(3.2,step-.47);
        box(0,.009,1.45,w+.19,.16,2.9,'#b6c7cc');
        box(0,.018,2.92,w+.27,.24,.1,rail);
        box(0,-.087,.16,w+.19,.06,.29,rail);
        box(0,-.085,1.087,w+.19,.057,.105,'#e47524');
        for(let i=0;i<bays;i++){
          const mid=step*(i+.5)-w/2;
          box(mid-step*.5,-.064,1.38,.14,.112,2.8,'#647d8a');
          if(i===0||i===bays-1){
            box(mid,-.111,1.2,wide,.08,2.4,ink);
            box(mid,-.151,1.17,wide-.24,.044,2.29,'#acbdc7');
            for(let j=1;j<11;j++)box(mid,-.175,.203*j,wide-.22,.03,.023,'#7d949f');
            for(let k=-1;k<=1;k++){
              box(mid+k*wide*.23,-.194,1.56,wide*.18,.034,.242,rail);
              box(mid+k*wide*.23,-.216,1.57,wide*.164,.015,.19,'#8db7cb!');
            }
            for(const s of sides){
              const dx=mid+s*(wide*.5+.027);
              box(dx,-.142,.51,.123,.134,1.02,yellow);
              box(dx,-.143,.40,.124,.135,.14,ink);
              box(dx,-.143,.77,.124,.135,.14,ink);
              box(mid+s*(wide*.5-.19),-.19,2.2,.086,.045,.135,mint);
            }
            box(mid,-.135,2.42,wide+.12,.21,.144,alum);
            box(mid,-.119,2.655,.665,.076,.248,ink);
            for(let k=0;k<1+(i>0);k++)box(mid+(k-i/Math.max(1,bays-1)*.5)*.145,-.16,2.66,.069,.015,.15,paper);
          }else{
            box(mid,-.104,1.86,wide,.1,1.30,rail);
            for(let j=-1;j<=1;j++){
              box(mid+j*(wide-.048)/3,-.163,1.658,wide/3-.052,.044,.794,'#82b4ca!');
              box(mid+j*(wide-.048)/3,-.163,2.276,wide/3-.052,.044,.378,'#afd5e3!');
            }
            box(mid,-.13,1.20,wide+.06,.21,.09,'#dfebed');
          }
        }
      });
    }
    if(walls&2){
      box(-.57,y,.76,.087,d+.17,1.52,'#abbec9');
      box(-.54,y,1.53,.17,d+.27,.097,rail);
      box(-.517,y,.55,.063,d+.12,.074,'#f47c2b');
      for(let i=0;i<d;i+=2){
        box(-.561,i-.41,.775,.13,.115,1.53,rail);
        box(-.55,i-.41,.26,.15,.15,.52,yellow);
      }
    }
    for(const o of p.obstacles){
      const ox=o.x+(o.w-1)*.5,oy=o.y+(o.h-1)*.5;
      shadow(ox,oy,o.w-.04,o.h-.04);
      box(ox,oy,.35,o.w-.09,o.h-.09,.7,'#8196a0');
      box(ox,oy,.715,o.w-.12,o.h-.12,.06,rail);
      if(lod)for(let i=0;i<o.w;i++)for(const s of sides)
        tile(o.x+i,oy+s*(o.h/2-.132),.749,.56,.07,yellow);
    }
    return g.mesh;
  }

  function parcel(g,x,y,z,w,d,h,k,lod){
    const {box,tile}=g;
    box(x,y,z+h*.5,w,d,h,cardboards[k%cardboards.length]);
    if(!lod)return;
    tile(x,y,z+h+.003,w*.12,d,'#f1cd97');
    tile(x-w*.24,y-d*.13,z+h+.005,w*.26,d*.28,paper);
    box(x-w*.20,y-d*.50,z+h*.57,w*.23,.009,h*.25,paper);
    box(x,y-d*.505,z+h*.84,w*.12,.009,h*.32,'#ebbc7b');
  }

  // Fixed drawers stay put. Stock changes only affect their indicator
  // strips and the exact stock bar, never a group of unrelated cartons.
  function rack(g,b,level,lod,h,n){
    const {box,tile,shadow,at}=g;
    g.start();
    at(b.x,b.y,0,()=>{
      const k=styleFor(b.sku),color=labels[k%labels.length];
      if(!lod){
        box(0,0,h*.5,.88,.94,h,'#9baeb5');
        tile(0,0,h+.012,.78,.21,level?color:red);
        return;
      }
      shadow(0,0,.88,.956);
      for(const s of sides)for(const f of sides){
        box(.378*s,.412*f,h*.5,.064,.063,h,rail);
        if(lod>1)box(.378*s,.412*f,.09,.087,.086,.18,yellow);
      }
      const tier=(h-.077)/3;
      for(let i=0;i<3;i++){
        const z=.054+i*tier;
        box(0,0,z,.81,.877,.064,'#7794a2');
        for(const s of sides)box(.408*s,0,z,.033,.9,.067,'#f78e24');
        box(0,-.444,z,.757,.044,.07,'#f49226');
        for(let j=0;j<2;j++){
          const x=j?.174:-.174,high=z+.401;
          box(x,0,z+.22,.321,.774,.364,cardboards[(k+i+j)%cardboards.length]);
          box(x,-.395,high-.071,.119,.019,.043,ink);
          if(lod>1)box(x-.025,-.392,high-.186,.17,.011,.062,paper);
          box(x,-.405,high,.276,.015,.024,2*i+j<level?mint:rail);
        }
        if(i===1)for(const s of sides){
          // Recesses at hand height on the exterior faces.
          box(s*.397,0,1.005,.045,.675,.176,ink);
          box(0,s*.419,1.005,.68,.049,.176,ink);
        }
      }
      box(0,0,h-.054,.81,.87,.054,ink);
      box(0,-.435,h-.061,.84,.045,.120,color);
      if(lod>1){
        box(-.16,-.459,h-.056,.292,.011,.067,paper);
        for(let j=0;j<5;j++)box(-.266+.05*j,-.47,h-.056,(n+j)%2?.02:.012,.012,.053,ink);
        for(const s of sides)box(.396*s,0,h-.07,.055,.85,.09,color);
      }
      for(const side of sides){
        box(.17*side,.057,h+.018,.31,.495,.081,'#93aeba');
        box(.17*side,.057,h+.073,.174,.047,.029,ink);
        if(lod>1)tile(.17*side,.198,h+.059,.178,.108,paper);
      }
    });
    return g.mesh;
  }

  // Workbench and outbound gravity rollers. Packing is pooled at the depot.
  function packBay(g,x,y,lod,{active,item},id){
    const {box,tile,at,shadow}=g;
    at(x,y,0,()=>{
      shadow(0,0,.934,.712);
      for(const s of sides)for(const v of sides){
        box(s*.392,.27*v,.392,.058,.068,.784,alum);
        if(lod)box(s*.392,.27*v,.037,.144,.138,.073,ink);
      }
      // Closed lift below the rollers hides the incoming and outgoing
      // carton once its top has crossed the work surface.
      box(.046,0,.491,.655,.695,.624,rail);
      box(.046,-.353,.508,.534,.018,.448,alum);
      box(.046,-.365,.628,.188,.024,.036,ink);
      box(0,0,.765,.967,.711,.103,rail);
      box(0,0,.836,.915,.668,.061,'#c3d3d8');
      for(const s of sides)box(s*.434,0,.887,.046,.703,.089,'#02796c');
      for(let i=0;i<7;i++)box(0,(i-3)*.09,.877,.807,.06,.083,'#d5e0e6');
      box(-.39,.27,1.144,.05,.076,.612,ink);
      box(-.363,.27,1.433,.42,.105,.27,ink);
      box(-.36,.212,1.44,.326,.022,.167,'#1d5966!');
      tile(-.36,.26,1.575,.296,.066,active?mint:yellow);
      if(lod>1){
        box(-.38,.198,1.46,.22,.013,.02,paper);
        box(-.426,.198,1.396,.13,.013,.02,mint);
      }
      if(active)parcel(g,item.x,item.y,item.z,.434,.396,.293,id,lod);
    });
  }

  // Hands meet a cart handle while walking. A pick rotates the body toward
  // the bin face and moves a sample case into the tote during its service.
  function person(g,coat,stride,walk,pick,pack,phase,lod,k,hands) {
    const {box,bar}=g,skin=['#ba7953','#db9f71','#985535','#d08b54'][k%4];
    const lean=pick?.09*Math.sin(PI*phase):.053*pack;
    const bounce=Math.abs(Math.cos(stride))*.027*walk;
    const z=.81+bounce;
    for(const s of sides){
      const step=walk*s*sin(stride),lift=.116*Math.max(0,s*cos(stride))*walk;
      const ankle=[s*.098,.199*step,.102+lift],knee=[s*.103,.09*step+.073+lift,.462+.032*lift];
      bar([s*.092,0,z],knee,.074,rail);bar(knee,ankle,.067,ink);
      box(ankle[0],ankle[1]+.031,lift+.076,.142,.235,.119,ink);
      if(lod>1)box(ankle[0],ankle[1]+.039,lift+.033,.145,.236,.037,'#24343a');
    }
    box(0,lean*.51,z+.24,.346,.253,.48,coat);
    box(0,lean,z+.459,.39,.242,.11,coat);
    box(0,lean*.25,z+.027,.34,.248,.067,ink);
    if(lod){
      box(0,lean*.5,z+.127,.351,.263,.035,paper);
      for(const s of sides)box(s*.119,lean*.79,z+.339,.038,.265,.322,'#d6e9af!');
      box(0,lean-.13,z+.405,.136,.025,.081,ink);
    }
    box(0,lean,z+.557,.136,.143,.185,skin);
    box(0,lean+.033,z+.68,.235,.227,.245,skin);
    box(0,lean-.039,z+.724,.249,.146,.164,'#352d31');
    box(0,lean+.018,z+.805,.266,.246,.098,color(k));
    box(0,lean+.054,z+.766,.28,.336,.047,color(k));
    if(lod>1){
      box(0,lean+.15,z+.69,.211,.012,.046,ink);
      box(0,lean+.166,z+.658,.047,.046,.042,skin);
    }
    const reach=pick?Math.sin(PI*phase):0;
    for(const s of sides){
      const elbow=[s*.249,.087+lean+.089*reach,1.028+bounce+.075*reach];
      const wrist=[hands.x+s*hands.spread,hands.y,hands.z];
      bar([s*.19,lean,z+.446],elbow,.064,ink);
      bar(elbow,wrist,.052,skin);
      box(...wrist,.097,.114,.107,rail);
    }
  }
  function cart(g,x,y,accent,lod){
    const {box,at,tile}=g;
    at(x,y,0,()=>{
      for(const s of sides){
        for(const f of sides){
          box(.192*s,.185*f,.096,.067,.132,.137,ink);
          if(lod>1)box(.205*s,.185*f,.103,.056,.06,.066,alum);
        }
        box(s*.203,-.262,.561,.035,.043,.79,rail);
      }
      box(0,-.262,.959,.501,.047,.044,ink);
      box(0,0,.196,.51,.549,.073,alum);
      box(0,0,.405,.481,.505,.379,accent);
      box(0,0,.603,.528,.546,.071,accent);
      tile(0,0,.641,.427,.441,ink);
      if(lod)box(0,.254,.451,.176,.009,.082,paper);
    });
  }

  // The depot is a pooled resource at a single coordinate. Fan its benches
  // out into nearby unoccupied cells, preferring the row facing the aisle.
  function depotLayout(p){
    const occupied=new Set(p.bins.map(b=>key(b.x,b.y)));
    for(const o of p.obstacles)for(let x=o.x;x<o.x+o.w;x++)for(let y=o.y;y<o.y+o.h;y++)occupied.add(key(x,y));
    const {x,y}=p.depot;
    const spaces=[];
    for(let row=0;row<p.depth;row++)for(let col=0;col<p.width;col++){
      if(!occupied.has(key(col,row)))spaces.push({x:col,y:row});
    }
    function take(n,row){
      const cost=a=>Math.abs(a.y-row)*2+Math.abs(a.x-x-.19);
      spaces.sort((a,b)=>cost(a)-cost(b));
      return spaces.splice(0,n);
    }
    const benches=take(p.packers,Math.max(0,y-1)),parking=take(p.pickers,y);
    return {benches,parking};
  }
  function batchIndex(tasks){
    const batches=new Map();
    for(const t of tasks)if(t.type==='walk'||t.type==='pick'){
      if(!batches.has(t.batch))batches.set(t.batch,[]);
      batches.get(t.batch).push(t);
    }
    return batches;
  }
  function ribbon(g,t,accent,current,id,start,count){
    // A narrow lane for each of the first three pickers keeps shared edges
    // visible when their routes use the same metre of floor.
    const {tile,point,quad,at}=g;
    const d=current?.086:.04,off=(id%3-1)*.103,z=(current?.021:.014)+id*.0001;
    for(let j=start+1;j<=start+count;j++){
      const a=t.path[j-1],b=t.path[j];
      const dx=b.x-a.x,dy=b.y-a.y;
      at(a.x,a.y,0,()=>{
        const shift=off*(dx+dy);
        if(current){
          tile(shift,.5,z,d,1.02,accent);
          for(const s of sides)quad(point(shift,.79,z+.001),point(shift+s*.143,.647,z+.001),
            point(shift+s*.143,.562,z+.001),point(shift,.705,z+.001),accent);
        }else for(let k=0;k<3;k++)tile(shift,(k+.5)/3,z,d,.213,accent);
      },dx,dy);
    }
  }
  function routes(g,tour,p,selected,now,limit){
    // Bound triangle count even for a long serpentine maze. Give the
    // walk in progress priority, then its next legs, then selected history.
    const walks=tour.filter(t=>t.type==='walk');
    const legs=walks.filter(t=>t.end>now);
    if(selected)legs.push(...walks.filter(t=>t.end<=now).reverse());
    for(const leg of legs){
      const current=leg.start===p.task.start,count=Math.min(limit,leg.path.length-1);
      const centre=current?Math.floor(p.progress*(leg.path.length-1)):0;
      const start=clamp(centre-Math.floor(count*.25),0,leg.path.length-1-count);
      ribbon(g,leg,color(p.worker)+'!',current,p.worker,start,count);
      limit-=count;
      if(!limit)return;
    }
  }
  function direction(t,phase){
    const path=t.path,travel=phase*(path.length-1);
    const j=clamp(Math.floor(travel),0,path.length-2);
    if(path.length<2)return [0,1];
    const delta=k=>[path[k+1].x-path[k].x,path[k+1].y-path[k].y];
    const [dx,dy]=delta(j),k=travel-j<.5?j-1:j+1;
    if(k<0||k>=path.length-1)return [dx,dy];
    const f=.5*ease(1-Math.abs(travel-j-(k>j?1:0))/.27),[nx,ny]=delta(k);
    const x=dx+(nx-dx)*f,y=dy+(ny-dy)*f,len=hypot(x,y);
    return len<1e-6?[dx,dy]:[x/len,y/len];
  }
  const mix=(x,y,t)=>x+(y-x)*t;
  const face=(x,y,a)=>[sin(Math.atan2(x,y)*a),cos(Math.atan2(x,y)*a)];
  const turnTo=([x,y],[u,v],a)=>{
    const angle=Math.atan2(x,y)+a*Math.atan2(u*y-v*x,u*x+v*y);
    return [sin(angle),cos(angle)];
  };
  // Each batch has one immutable timeline. The picture of the top item
  // changes only after a drop. The load count still follows the ledger.
  function motion(result){
    const c=result.config,layout=depotLayout(c),tours=batchIndex(result.tasks);
    const bins=new Map(c.bins.map(b=>[b.sku,b])),states=new Map();
    const holds=new Map(),lastByWorker=new Map();
    const retained=new Set(result.orders.filter(o=>o.batch!=null&&o.packReady==null).map(o=>o.batch));
    for(const t of result.tasks)if(t.role==='picker'){
      if(t.type==='hold'){
        if(!holds.has(t.batch))holds.set(t.batch,[]);
        holds.get(t.batch).push(t);
      }
      lastByWorker.set(t.worker,t);
    }
    for(const [batch,tour] of tours){
      let load=0,style=0;
      const sequence=tour.concat(holds.get(batch)||[]);
      sequence.forEach((t,i)=>{
        const before=sequence[i-1],after=sequence[i+1];
        states.set(t,{before,after,load:t.type==='hold'?t.units:load,style});
        if(t.type==='pick'){load+=t.units;style=styleFor(t.sku);}
      });
    }
    function picker(p,now){
      const id=p.worker,home=layout.parking[id-1]||c.depot;
      let t=p.task,phase=p.progress;
      // A horizon can land exactly on a non-depot task boundary with
      // no next task in the retained history. Keep that final pose.
      const last=lastByWorker.get(id);
      if(!t&&now===result.end&&last?.end===now&&states.has(last)){
        t=last;phase=1;
      }
      const {before,after,load=0,style=0}=states.get(t)||{};
      const b=t?.type==='pick'?bins.get(t.sku):null;
      const walk=t?.type==='walk',rest=t?.type==='break';
      let ux=0,uy=1,weight=1,side=0,cycle=0,placed=0,gait=0,stride=0;
      let unload=0;
      const unloading=t&&!after&&!retained.has(t.batch);
      const atDepot=q=>q.x===c.depot.x&&q.y===c.depot.y;
      if(walk){
        const length=t.path.length-1,distance=phase*length,left=length-distance;
        [ux,uy]=direction(t,phase);
        const out=!before,back=atDepot(t.path.at(-1))&&(!after||after.type==='hold');
        // Turn into and out of the parking pose rather than flipping the
        // whole cart when adjacent batches run in opposite directions.
        if(out&&distance<.48)[ux,uy]=face(ux,uy,ease(distance/.48));
        if(back&&left<.48)[ux,uy]=face(ux,uy,ease(left/.48));
        weight=out?1-ease(distance/Math.min(length,1.75)):back?1-ease(left/Math.min(length,1.75)):0;
        stride=distance*2*PI/1.41;
        gait=ease(Math.min(distance,left)/.31);
        if(unloading)unload=ease(1-left/.44);
      }else if(b){
        const turn=clamp(400/(t.end-t.start),.035,.16);
        const arriving=phase<.5,other=arriving?before:after;
        side=ease(Math.min(phase,1-phase)/turn);
        const adj=other?.type==='walk'?direction(other,arriving?1:0):[0,1];
        [ux,uy]=turnTo(adj,[b.x-p.x,b.y-p.y],side);
        const units=clamp((phase-turn)/(1-2*turn))*t.units;
        placed=Math.floor(units);cycle=units-placed;
        weight=atDepot(p)&&(!before&&arriving||(!after||after.type==='hold')&&!arriving)?1-side:0;
        if(unloading&&!arriving)unload=1-side;
      }else if(t?.type==='hold'&&unloading&&!t.open){
        unload=ease(1-(t.end-now)/Math.min(t.end-t.start,370));
      }
      // Idle and held staff have reserved display positions around the
      // pooled depot. Do not displace a picker across a distant aisle.
      const dx=home.x-c.depot.x,dy=home.y-c.depot.y;
      weight*=Math.min(1,1.55/Math.max(.001,hypot(dx,dy)));
      const center={x:p.x+weight*dx,y:p.y+weight*dy};
      const person={x:-.167*side,y:-.256+.22*side};
      const cart={x:.22*side,y:.304-.113*side};
      const handle={x:cart.x,y:cart.y-.262,z:.958};
      // Reach out, draw a case through the bin opening, carry it above
      // the rim, settle it into the tote and release before steering.
      const reach=ease(cycle/.26),pull=ease((cycle-.26)/.19);
      const swing=ease((cycle-.45)/.245),drop=ease((cycle-.695)/.14);
      const release=ease((cycle-.835)/.165);
      const item={
        x:mix(person.x,cart.x,swing),y:mix(.647-.217*pull,cart.y,swing),
        z:1.002+.086*sin(PI*swing)-.29*drop
      };
      const grip=ease((cycle-.14)/.12)*(1-release);
      const hands={
        x:mix(handle.x,item.x,reach),
        y:mix(handle.y,Math.min(.505,item.y),reach),
        z:mix(handle.z,item.z,reach),
        spread:mix(.166,.123,grip)
      };
      if(release){
        hands.x=mix(item.x,handle.x,release);
        hands.y=mix(item.y,handle.y,release);
        hands.z=mix(item.z,handle.z,release)+.115*sin(release*PI);
      }
      // A box can only enter through a rack face. Clip the covered part
      // against the opening rather than creating it out in the aisle.
      const depth=clamp(.56-item.y+.087,0,.174);
      const carried=b&&cycle>=.26&&cycle<.835&&depth>.000001?
        {...item,y:item.y-.087+depth/2,depth,style:styleFor(t.sku)}:null;
      const current=b&&(placed>0||cycle>=.835);
      const sink=cycle<.835?ease((cycle-.53)/.155):0;
      const top=(load||current)?{x:cart.x,y:cart.y,z:.712-.188*Math.max(sink,unload),
        style:current?styleFor(t.sku):style}:null;
      return {center,ux,uy,side,person,cart,hands,gait,stride,carried,top,rest,cycle,load};
    }
    function packer(p){
      const active=p.task?.type==='pack',phase=active?p.progress:0;
      const lift=ease(phase/.145)*ease((1-phase)/.145);
      const slide=ease((phase-.54)/.29),reach=ease((phase-.13)/.125)*ease((.87-phase)/.125);
      const item={x:.046,y:.094-.182*slide,z:.548+.376*lift};
      // The packer faces -Y, so convert the centre of the case on the
      // roller table into local arm coordinates.
      const hands={x:-item.x*reach,y:mix(.19,.483-item.y,reach),
        z:mix(.956,1.098-.045*cos(phase*6*PI),reach),spread:.166+.074*reach};
      return {active,phase,hands,item,reach,rest:p.task?.type==='break'};
    }
    return {layout,tours,picker,packer};
  }
  function drawPicker(g,id,pose,lod,selected){
    const {center,ux,uy,person:body,cart:tote,top,carried,rest}=pose;
    g.at(center.x,center.y,0,()=>{
      if(selected)g.tile(0,0,.005,.91,.97,yellow);
      g.shadow(0,0,.522,.861);
      const hands={...pose.hands,x:pose.hands.x-body.x,y:pose.hands.y-body.y};
      g.at(body.x,body.y,0,()=>person(g,rest?rail:'#cfde27',pose.stride,
        pose.gait,pose.side,false,pose.cycle,lod,id,hands));
      cart(g,tote.x,tote.y,color(id),lod);
      for(const a of [top,carried])if(a&&a.z>.56){
        parcel(g,a.x,a.y,a.z-.071,.171,a.depth||.174,.142,a.style,lod);
      }
    },ux,uy);
  }


  // Pixel type, drawn directly by both renderers. Rows run from top to bottom.
  const glyphs=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
  glyphs.P='75744';
  function tag(g,c,width,height,depth,px,py,text,fill,selected){
    const s=sin(c.yaw),a=cos(c.yaw),t=sin(c.pitch),u=cos(c.pitch);
    const scale=c.scale;
    function point(x,y,z){
      const X=(x-width/2-c.offsetX)/scale,Y=(height/2+c.offsetY-y)/scale,D=depth+z*.012;
      return [c.center[0]+a*X+s*(u*D-t*Y),c.center[1]+s*X-a*(u*D-t*Y),c.center[2]+u*Y+t*D];
    }
    function rect(x,y,w,h,z,tint){
      g.quad(point(x,y,z),point(x+w,y,z),point(x+w,y+h,z),point(x,y+h,z),tint);
    }
    const w=8*text.length+6,x=Math.round(px-w*.5),y=Math.round(py)-21;
    rect(x-1,y-1,w+2,18,0,selected?yellow:paper);
    rect(x,y,w,16,1,fill);
    rect(x+w*.5-2,y+16,4,3,1,fill);
    for(let j=0;j<text.length;j++){
      const glyph=glyphs[text[j]];
      for(let i=0;i<5;i++)for(let k=0;k<3;k++)if(glyph[i]&(4>>k))
        rect(x+4+8*j+2*k,y+3+2*i,2,2,2,paper);
    }
    return {x:x-1,y:y-1,w:w+2,h:20};
  }

  function create(canvas){
    const renderer=root.createRenderer(canvas);
    let result,frame,options={},r,g,base,layout,batches,camera,baseKey,poses;
    let yaw=.247,pitch=.658,mag=1,panX=0,panY=0,follow=null,destroyed=false;
    let racks=new Map(),objects=[],tags=[],positions=new Map();
    const project=(x,y,z=0)=>{
      if(!camera)return null;
      const [px,py]=renderer.project([x/r.divisor,y/r.divisor,z/r.divisor],camera);
      return {x:px,y:py};
    };
    function view(width,height){
      const a=Math.abs(sin(yaw)),b=Math.abs(cos(yaw));
      const W=r.w+.54,D=r.d+.54;
      const fit=Math.min(Math.max(1,width-24)/(W*b+D*a),
        Math.max(1,height-26)/((W*a+D*b)*sin(pitch)+3.68*cos(pitch)));
      camera={yaw,pitch,scale:fit*r.divisor*mag,
        center:[r.x/r.divisor,r.y/r.divisor,1.26/r.divisor],offsetX:panX,offsetY:panY};
      if(follow){
        const pt=follow.sku?frame.bins.find(b=>b.sku===follow.sku):positions.get(follow.worker);
        if(pt){
          const p=project(pt.x,pt.y,.875);
          camera.offsetX+=width/2-p.x;
          camera.offsetY+=height/2-p.y;
        }
      }
      return fit*mag;
    }
    function draw(data,ms,opts={}){
      if(destroyed)return;
      if(data!==result){
        result=data;r=room(result.config);g=geometry(r.divisor);base=null;
        poses=motion(result);layout=poses.layout;batches=poses.tours;
        racks.clear();
      }
      options=opts;
      frame=opts.snapshot||F.snapshot(data,ms);
      paint();
      return frame;
    }
    function paint(){
      const width=canvas.clientWidth,height=canvas.clientHeight;
      if(!frame||destroyed||!width||!height)return;
      const {pickers,packers,bins}=frame;
      const selected=options.worker||follow?.worker,sku=options.sku||follow?.sku;
      positions=new Map();
      const actors=pickers.map(p=>poses.picker(p,frame.now));
      for(const p of pickers)positions.set(p.worker,actors[p.worker-1].center);
      const scale=view(width,height);
      const lod=scale>=19&&bins.length<=32?2:scale>=10&&bins.length<=104?1:0;
      const walls=pitch>=1.48?0:(cos(yaw)>.08?1:0)|(sin(yaw)>.08?2:0);
      const key=lod*4+walls;
      if(!base||key!==baseKey){
        base=shell(g,r,result.config,lod,walls);baseKey=key;racks.clear();
      }
      const h=1.705;
      bins.forEach((b,index)=>{
        const level=Math.ceil(6*b.stock/b.capacity);
        if(racks.get(b.sku)?.level!==level)racks.set(b.sku,{level,faces:rack(g,b,level,lod,h,index)});
      });
      g.start(base.slice());
      tags=[];objects=[];
      const labels=[];
      const targeting=new Map();
      for(const p of pickers){
        const t=p.task;
        if(!t||t.type==='break')continue;
        if(t.type==='pick')targeting.set(t.sku,p.worker);
        if(options.routes===false)continue;
        routes(g,batches.get(t.batch)||[],p,p.worker===selected,frame.now,Math.floor(3072/pickers.length));
      }
      for(const b of bins){
        const hit={sku:b.sku},from=g.mesh.length;
        g.append(racks.get(b.sku).faces);
        const active=targeting.get(b.sku),chosen=sku===b.sku;
        const stock=b.stock/b.capacity,reserved=(b.reserved||0)/b.capacity;
        const accent=chosen?yellow:active?color(active)+'!':null;
        if(accent){
          for(const s of sides){
            g.tile(b.x+s*.424,b.y,h+.002,.069,.91,accent);
            g.tile(b.x,b.y+s*.432,h+.003,.89,.059,accent);
            if(lod)g.box(b.x+s*.428,b.y-.441,h*.5,.052,.05,h,accent);
          }
        }
        const z=h+.024;
        g.tile(b.x,b.y-.333,z,.762,.142,b.stock?ink:red);
        if(stock)g.tile(b.x-.348+stock*.348,b.y-.333,z+.002,.696*stock,.081,stock<.2?yellow:mint);
        if(reserved)g.tile(b.x-.348+.696*(stock-reserved*.5),b.y-.333,z+.003,.696*reserved,.081,yellow);
        objects.push({from,to:g.mesh.length,hit,x:b.x,y:b.y});
        if(chosen)labels.push({hit,x:b.x,y:b.y,z:h+.33,text:String(b.stock),fill:ink+'!',selected:true});
      }
      for(const p of packers){
        const pos=layout.benches[p.worker-1];
        if(!pos)continue;
        const {x,y}=pos,pose=poses.packer(p);
        packBay(g,x,y-.111,lod,pose,p.worker);
        g.at(x,y+.372,0,()=>{
          g.shadow(0,0,.4,.27);
          person(g,pose.rest?rail:'#029a88',0,0,false,pose.reach,pose.phase,lod,p.worker+2,pose.hands);
        },0,-1);
      }
      for(const p of pickers){
        const id=p.worker,pos=positions.get(id);
        if(!pos)continue;
        const {x,y}=pos,hit={worker:id},from=g.mesh.length;
        drawPicker(g,id,actors[id-1],lod,id===selected);
        objects.push({from,to:g.mesh.length,hit,x,y});
        if(!actors[id-1].rest&&options.labels!==false&&(scale>17||id===selected))
          labels.push({hit,x,y,z:1.74,text:'P'+id,fill:color(id)+'!',selected:id===selected});
      }
      // Keep badges legible when several pickers share a cell. Priority
      // goes to the selected worker, then to the remaining staff in order.
      labels.sort((a,b)=>Number(b.selected)-Number(a.selected));
      if(options.labels!==false)for(const label of labels){
        const q=project(label.x,label.y,label.z);
        if(q.x<0||q.x>width||q.y<0||q.y>height+20)continue;
        const x=clamp(q.x,4*label.text.length+5,width-4*label.text.length-5);
        let y=Math.max(q.y,23);
        const overlaps=()=>tags.some(a=>x+4*label.text.length+4>=a.x&&x-4*label.text.length-4<=a.x+a.w&&y>=a.y&&y-22<=a.y+a.h);
        if(overlaps())y-=23;
        if(y<22||overlaps())continue;
        const rect=tag(g,camera,width,height,(r.span*.5+5)/r.divisor,x,y,label.text,label.fill,label.selected);
        tags.push({...rect,hit:label.hit});
      }
      renderer.draw(g.mesh,camera);
    }

    // Check the actual projected faces, including gaps between shelves, so
    // rotating the room never requires a hand-authored map of click targets.
    function pick(x,y){
      if(!camera||destroyed||!Number.isFinite(x)||!Number.isFinite(y))return null;
      for(const rect of tags)if(x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h)return rect.hit;
      let hit=null,depth=-Infinity;
      const spread=camera.scale/r.divisor;
      const screen=p=>renderer.project(p,camera);
      for(const obj of objects){
        const mid=project(obj.x,obj.y,1);
        if(Math.abs(x-mid.x)>spread||Math.abs(y-mid.y)>spread*1.56)continue;
        for(let i=obj.from;i<obj.to;i++){
          const f=g.mesh[i],[ax,ay,az]=screen(f[0]),[bx,by,bz]=screen(f[1]),[cx,cy,cz]=screen(f[2]);
          const det=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
          if(Math.abs(det)<1e-8)continue;
          const u=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/det;
          if(u<0||u>1)continue;
          const v=((bx-ax)*(y-ay)-(by-ay)*(x-ax))/det;
          if(v<0||v+u>1)continue;
          const z=az+(bz-az)*u+(cz-az)*v;
          if(z>depth){hit=obj.hit;depth=z;}
        }
      }
      return hit;
    }
    function reset(){
      yaw=.247;pitch=.658;mag=1;follow=null;panX=panY=0;paint();
    }
    function top(){
      yaw=0;pitch=PI*.5;mag=1;follow=null;panX=panY=0;paint();
    }
    function focus(id){
      follow=id?{worker:id}:null;
      if(id)mag=Math.max(mag,1.75);
      panX=panY=0;paint();
    }
    function focusSku(sku){
      follow=sku?{sku}:null;
      if(sku)mag=Math.max(mag,1.75);
      panX=panY=0;paint();
    }
    function zoom(factor,px=canvas.clientWidth*.5,py=canvas.clientHeight*.5){
      if(!Number.isFinite(factor)||factor<=0)return;
      const next=clamp(mag*factor,.45,9);
      panX=panX*next/mag+(px-canvas.clientWidth*.5)*(1-next/mag);
      panY=panY*next/mag+(py-canvas.clientHeight*.5)*(1-next/mag);
      mag=next;paint();
    }
    function turn(dx,dy=0){
      yaw+=dx;pitch=clamp(pitch+dy,.22,PI/2);paint();
    }
    function pan(dx,dy){
      if(follow&&camera){panX=camera.offsetX;panY=camera.offsetY;follow=null;}
      panX+=dx;panY+=dy;paint();
    }
    const pointers=new Map(),events=[];
    const initialTitle=canvas.title||'';
    const listen=(type,fn,opts)=>{
      canvas.addEventListener?.(type,fn,opts);
      events.push([type,fn,opts]);
    };
    const local=e=>{
      const rect=canvas.getBoundingClientRect();
      return {x:e.clientX-rect.left,y:e.clientY-rect.top};
    };
    const distance=()=>{
      const [a,b]=pointers.values();
      return hypot(b.x-a.x,b.y-a.y);
    };
    let moved=false,dragPan=false;
    listen('pointerdown',e=>{
      if(e.button>1)return;
      if(!pointers.size){moved=false;dragPan=e.shiftKey||e.button===1||pitch===PI/2;}
      else moved=true;
      pointers.set(e.pointerId,local(e));
      canvas.setPointerCapture?.(e.pointerId);
    });
    listen('pointermove',e=>{
      const prev=pointers.get(e.pointerId);
      if(!prev){
        if(e.pointerType!=='mouse'||!frame)return;
        const q=local(e),hit=pick(q.x,q.y);
        const b=hit?.sku&&frame.bins.find(b=>b.sku===hit.sku);
        canvas.title=b?b.sku+' · '+b.stock+' on hand · '+b.reserved+' reserved':
          hit?.worker?'Picker '+hit.worker:initialTitle;
        return;
      }
      const q=local(e),dx=q.x-prev.x,dy=q.y-prev.y;
      if(!moved&&hypot(dx,dy)<4)return;
      moved=true;
      const span=pointers.size===2?distance():0;
      pointers.set(e.pointerId,q);
      if(span>0){
        const [a,b]=pointers.values();
        zoom(distance()/span,(a.x+b.x)/2,(a.y+b.y)/2);
      }else if(dragPan)pan(dx,dy);
      else turn(-dx*.009,dy*.007);
    });
    listen('pointerup',e=>{
      if(!pointers.delete(e.pointerId)||moved)return;
      const q=local(e),hit=pick(q.x,q.y);
      if(hit)options.onPick?.(hit);
    });
    for(const type of ['pointercancel','lostpointercapture'])listen(type,e=>pointers.delete(e.pointerId));
    listen('wheel',e=>{
      e.preventDefault();
      const q=local(e);
      zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-360,360)*.0015),q.x,q.y);
    },{passive:false});
    const observer=root.ResizeObserver?new root.ResizeObserver(paint):null;
    observer?.observe(canvas);
    function destroy(){
      destroyed=true;
      observer?.disconnect?.();
      for(const args of events)canvas.removeEventListener?.(...args);
      canvas.title=initialTitle;
      pointers.clear();racks.clear();positions.clear();tags=[];objects=[];
      g=frame=result=base=layout=batches=camera=poses=null;
    }
    return {draw,reset,top,zoom,turn,pan,focus,focusSku,pick,project,destroy,
      retro(enabled){renderer.setRetro(enabled);paint();}};
  }
  return Object.freeze({create,color,motion});
});
