(function(){
  'use strict';
  const C=ShiftConfig,D=ShiftDesign,E=ShiftEngine,R=ShiftRoutes,What=ShiftCompare,Scene=ShiftScene;
  const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn,change=(id,fn)=>$(id).onchange=fn;
  function txt(id,s){const n=$(id),v=String(s);if(n.textContent!==v)n.textContent=v;}
  const html=(id,s)=>$(id).innerHTML=s;
  function show(id,b){const n=$(id);if(n.hidden!==!b)n.hidden=!b;}
  function press(id,b){const n=$(id),v=String(b);if(n.getAttribute('aria-pressed')!==v)n.setAttribute('aria-pressed',v);}
  function disable(id,b){const n=$(id);if(n.disabled!==!!b)n.disabled=!!b;}
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  const opt=(v,s,k)=>'<option value="'+esc(v)+'"'+(v===k?' selected':'')+'>'+esc(s)+'</option>';
  const number=(k,name,v,min,max,step=1)=>'<label>'+esc(name)+'<input id="'+k+'" type="number" value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
  const editName=(k,name,v,max)=>'<label>'+name+'<input id="'+k+'" type="text" value="'+esc(v)+'" maxlength="'+max+'"></label>';
  const btn=(id,s,c='')=>'<button class="wide '+c+'" id="'+id+'">'+s+'</button>';
  const num=v=>v.toLocaleString('en-US'),pad=n=>String(n).padStart(2,'0');
  const time=t=>pad(Math.floor(t/3600000))+':'+pad(Math.floor(t/60000)%60)+':'+pad(Math.floor(t/1000)%60);
  const span=ms=>ms<60000?(ms/1000).toFixed(1)+' s':(ms/60000).toFixed(1)+' min';
  const pct=x=>Math.round(100*x)+'%',sign=x=>(x>0?'+':'')+num(x);
  const kpi=s=>s.offered-s.refused-s.handed;
  const defaultId=c=>(c.stations.find(s=>s.type==='process'&&!s.machine)||c.stations.find(s=>s.type==='process')||c.stations[0]).id;
  const world=$('world'),scene=Scene.create(world);
  let m=new E.Model(C.preset('parcel')).advance(331000),mode='run',selection=defaultId(m.config);
  let picking=false,wh,recovering=false,desk,testing=false,machine,planning=false,planner,carting=false,cart;
  let running=!matchMedia('(prefers-reduced-motion: reduce)').matches,prior=false;
  let draft,undo=[],redo=[],valid,pressed,viewMode='home',paths=true,tags=true,retro=false;
  let traffic=false,comp,refView=false,notice,epoch=0;
  const active=()=>mode==='run'||mode==='compare'&&refView?m.config:draft;
  const find=(c=active())=>D.locate(c,selection);
  const stationLabel=(s,i)=>pad(i+1)+' · '+s.name;
  const flowLabel=s=>s.type==='sink'?'Exit':s.type==='source'?'Intake':s.machine?'Machine':'Staffed';
  function numeric(id){
    const n=$(id),x=Number(n.value);
    if(!n.value.trim()||!Number.isFinite(x))throw Error('Enter a number.');
    return x;
  }
  function toast(s){
    txt('toast',s);show('toast',true);clearTimeout(notice);notice=setTimeout(()=>show('toast',false),3800);
  }
  // Both workspaces spend elapsed time on one integer simulation timestamp
  // per frame. Never pay back time spent in a different tab, dialog or window.
  const clocks=new Set();
  let away=false;
  function makeClock(speedId,enabled,consume,large=()=>false){
    let ticket=null,stamp=null,fraction=0;
    const active=()=>!away&&!document.hidden&&!$('modal').open&&enabled();
    function schedule(){
      if(ticket===null&&active())ticket=requestAnimationFrame(frame);
    }
    function reset(seek=false){
      if(ticket!==null)cancelAnimationFrame(ticket);
      ticket=null;stamp=null;if(seek)fraction=0;
      schedule();
    }
    function frame(t){
      ticket=null;
      if(!active()){stamp=null;return;}
      const elapsed=t-stamp;
      // Throttle heavy histories to ~30 fps. Fractional milliseconds carry
      // through ordinary frames and pauses, including half-speed playback.
      if(stamp===null||elapsed<0||elapsed>500)stamp=t;
      else if(elapsed>=(large()?29:15)){
        const rate=Number($(speedId).value);
        // Under sustained load run slower instead of skipping a handoff.
        const dt=Math.min(elapsed,rate<=5?80:125)*rate+fraction;
        const whole=Math.floor(dt);
        stamp=t;fraction=dt-whole;
        if(whole>0)consume(whole);
      }
      schedule();
    }
    change(speedId,()=>reset());
    clocks.add(reset);
    return reset;
  }
  function rebase(){for(const reset of clocks)reset();}
  document.addEventListener('visibilitychange',rebase);
  window.addEventListener('blur',()=>{away=true;rebase();});
  window.addEventListener('focus',()=>{away=false;rebase();});
  window.addEventListener('pagehide',()=>{away=true;rebase();});
  window.addEventListener('pageshow',()=>{away=false;rebase();});
  $('modal').addEventListener('close',rebase);
  function dialog(title,contents,wide=false){
    $('modal').classList.toggle('roomy',wide);
    txt('modalTitle',title);html('body',contents);txt('error','');
    if(!$('modal').open)$('modal').showModal();
    $('modal').scrollTop=0;rebase();
  }
  function close(){if($('modal').open){$('modal').close();rebase();}}
  on('close',close);
  for(const id of ['rcSolve','mcSolve'])on(id,()=>attempt(()=>ShiftSolveUI.open(api)));
  function attempt(action){
    try{return action();}catch(e){
      if($('modal').open)txt('error',e.message);else toast(e.message);
    }
  }
  function download(file,data){
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type:file.endsWith('.csv')?'text/csv':file.endsWith('.html')?'text/html;charset=utf-8':'application/json'}));
    link.href=url;link.download=file;document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  function badge(){
    const b=mode==='build'?'Draft':mode==='compare'?'Preview':m.now===m.end?'Complete':running?'Running':'Paused';
    txt('badge',b);$('badge').classList.toggle('pause',mode==='run'&&!running);$('badge').classList.toggle('edit',mode!=='run');
    txt('play',m.now===m.end?'Restart':running?'Ⅱ  Pause':'▶ Run');
    for(const id of ['step','jump','finish'])disable(id,m.now===m.end);
  }
  function heading(){
    const c=active(),t=D.totals(c);
    txt('title',c.name);
    txt('sub',c.width+' × '+c.depth+' m · '+num(c.volume)+' parcels · '+t.people+' staff · '+t.machines+' machine'+(t.machines===1?'':'s')+' · '+c.minutes+' min');
    txt('footnote',(c.feed?'Imported arrivals':'Synthetic arrivals')+' · Seed '+c.seed+' · One tile per station · Queue visuals are representative');
    for(const k of ['run','build','compare']){
      press(k+'Tab',mode===k);show(k==='run'?'liveStrip':k==='build'?'editStrip':'compareStrip',mode===k);show(k==='build'?'editor':k,mode===k);
    }
    txt('build',mode==='run'?'Customize':mode==='compare'?'Edit proposal':'Run design');
    disable('build',mode==='build'&&!valid.ok);
    disable('compareTab',mode==='build'&&!valid.ok);
    txt('end',time(m.end));
    hint();badge();
  }
  function hint(){
    const map=viewMode==='map';
    for(const id of ['map','home','top'])press(id,viewMode===id);
    show('world',!map);show('diagram',map);show('viewTools',!map);show('key',map);
    show('less',!map);show('more',!map);
    txt('hint',map?'Follow the arrows · Select a station to inspect its rules':mode==='build'?'Drag to move · Arrow keys to nudge · Shift+drag to pan':'Drag to orbit · Scroll to zoom · Shift+drag to pan');
    txt('focus',map?'Show in 3D':'Focus');
  }
  function paint(v,graph=false){
    show('traffic',mode==='run');
    if(!traffic||mode!=='run'||viewMode==='map')show('heat',false);
    if(viewMode==='map'){
      if(graph)ShiftFlow.render($('diagram'),active(),selection,select);
      return;
    }
    if(world.clientWidth<20)return;
    if(!v)v=mode==='run'?m.view():{config:active(),plan:mode==='compare'&&refView?m.plan:valid.plan,stations:[],parcels:[],now:0};
    scene.draw(v,{selected:selection,paths,labels:tags,invalid:!v.plan.ok,edit:mode==='build',dragging:!!pressed?.drag,traffic:traffic&&mode==='run'});
    if(traffic&&mode==='run'){
      const {peak,x,y}=scene.traffic();
      show('heat',true);show('hotTile',peak>0);
      txt('heatNote',peak?'Peak '+num(peak)+' completed trips at ('+x+', '+y+')':'No completed aisle trips yet');
    }
  }
  function camera(mode){
    viewMode=mode;hint();
    if(mode==='top')scene.top();if(mode==='home')scene.reset();paint(null,true);
  }
  for(const id of ['home','top','map'])on(id,()=>camera(id));
  on('focus',()=>{if(viewMode==='map')camera('home');scene.focus(selection);});
  on('routes',()=>{press('routes',paths=!paths);paint();});
  on('traffic',()=>{press('traffic',traffic=!traffic);paint();});
  on('hotTile',()=>{const {peak,x,y}=scene.traffic();if(peak>0)scene.focusTile(x,y);});
  on('tags',()=>{press('tags',tags=!tags);paint();});
  on('pixel',()=>{press('pixel',retro=!retro);scene.retro(retro);});
  on('less',()=>scene.zoom(.84));on('more',()=>scene.zoom(1.18));
  window.addEventListener('resize',()=>paint(null,true));
  function select(id){
    if(!D.locate(active(),id))return;
    if(mode==='run'&&id.startsWith('@')){enter();selection=id;renderEditor();return;}
    selection=id;
    if(mode==='build')renderEditor();
    else{if(mode==='run')refresh();paint(null,true);}
  }
  function stationList(){
    html('list',m.config.stations.map((s,i)=>'<button id="station'+i+'" class="station"><span class="num" style="--lane:'+Scene.color(s)+'">'+pad(i+1)+'</span><span class="stitle">'+esc(s.name)+'</span><span id="q'+i+'" class="q"></span><span class="stat" id="stat'+i+'"></span></button>').join(''));
    m.config.stations.forEach((s,i)=>on('station'+i,()=>select(s.id)));
    html('selected','<div class="line"><b id="chosen"></b><button id="stop"></button></div><div id="detail" class="fine"></div><div class="line"><span id="busy" class="fine"></span><button class="link" id="editOne">Edit ↗</button></div>');
    on('editOne',enter);
    on('stop',()=>attempt(()=>{
      const s=m.summary().stations.find(t=>t.id===selection);
      m.command({id:s.id,type:s.stopped?'resume':'stop'});refresh();
    }));
  }
  function refresh(){
    if(mode!=='run')return;
    if(m.now>=m.end&&running){running=false;badge();}
    const v=m.view(),n=v.counts;
    txt('clock',time(v.now));$('clock').title=time(v.now)+'.'+String(v.now%1000).padStart(3,'0');
    $('progress').style.width=(100*v.now/v.end)+'%';
    txt('arrived',num(n.offered));txt('handed',num(n.handed));txt('refused',num(n.refused));txt('inside',num(kpi(n)));
    $('refused').classList.toggle('bad',n.refused>0);
    for(const [k,q] of [['okBar',n.handed],['openBar',kpi(n)],['lossBar',n.refused]])$(k).style.width=100*q/Math.max(1,n.offered)+'%';
    txt('flow',num(n.waiting)+' queued · '+num(n.working)+' active · '+num(n.blocked)+' blocked · '+num(n.traveling)+' in transit');
    show('laneNote',!!m.config.laneGap);
    if(m.config.laneGap){
      const wait=v.transfers.reduce((s,t)=>s+t.laneWaitMs,0);
      const waiting=v.transfers.reduce((s,t)=>s+t.laneWaiting,0);
      txt('laneNote','Shared aisles · '+waiting+' staged · '+span(wait)+' total delay');
    }
    v.stations.forEach((s,i)=>{
      const def=m.config.stations[i],p=def.type==='process';
      txt('q'+i,p?s.stopped?'Stopped':s.blocked?s.blocked+' held':num(s.waiting):flowLabel(def));
      txt('stat'+i,p?pct(s.utilization):num(s.done));press('station'+i,s.id===selection);
      $('q'+i).classList.toggle('bad',s.stopped||s.blocked>0);
      if(s.id===selection){
        txt('chosen',def.name);show('stop',p);disable('stop',m.now===m.end);
        txt('stop',s.stopped?'Resume':'Stop');$('stop').classList.toggle('bad',s.stopped);
        txt('detail',p?num(s.working)+' working · '+num(s.incoming)+' incoming · '+num(s.done)+' sent':def.type==='sink'?num(s.done)+' handed off at this exit':num(s.done)+' accepted · '+num(n.refused)+' refused');
        txt('busy',p?def.servers+' × '+def.seconds+' s · Peak '+s.peak+'/'+def.capacity:flowLabel(def));
      }
    });
    paint(v);
  }
  function run(model,auto=true){
    epoch++;m=model;mode='run';draft=valid=comp=pressed=null;refView=false;undo=[];redo=[];
    running=auto&&m.now<m.end;floorClock(true);
    if(!find()||selection.startsWith('@'))selection=defaultId(m.config);
    heading();stationList();refresh();if(viewMode==='map')paint(null,true);
  }
  function advance(dt){running=false;floorClock(true);m.advance(Math.min(m.end,m.now+dt));badge();refresh();}
  on('play',()=>{if(m.now===m.end)return run(new E.Model(m.config));running=!running;floorClock();badge();});
  on('step',()=>advance(60000));on('jump',()=>advance(900000));on('finish',()=>advance(m.end));
  on('reset',()=>run(new E.Model(m.config),false));
  const floorClock=makeClock('speed',()=>!carting&&!planning&&!testing&&!recovering&&!picking&&running&&mode==='run',dt=>{
    m.advance(Math.min(m.end,m.now+dt));refresh();
  });
  // Editing keeps the current shift intact. Inputs and feeds are shared until replaced.
  function enter(){
    if(mode==='run'){
      draft=D.clone(m.config);undo=[];redo=[];prior=running;running=false;floorClock();
    }
    epoch++;comp=null;refView=false;mode='build';
    if(!find())selection=defaultId(draft);
    renderEditor();
  }
  function commit(c,id=selection,render=true){
    undo.push({draft,selection});if(undo.length>48)undo.shift();
    draft=c;redo=[];selection=id;
    if(!find())selection=defaultId(draft);
    if(render)renderEditor();else validate();
  }
  function history(a,b){
    if(!a.length)return;
    b.push({draft,selection});const previous=a.pop();draft=previous.draft;selection=previous.selection;renderEditor();
  }
  function validate(){
    valid=D.evaluate(draft);heading();
    disable('undo',undo.length===0);disable('redo',redo.length===0);
    for(const id of ['evaluate','apply'])disable(id,!valid.ok);
    $('validity').classList.toggle('bad',!valid.ok);
    txt('validity',valid.ok?valid.plan.paths.length+' connections · Layout valid · Running starts a new shift.':valid.error);
    paint(null,true);
  }
  const listOptions=(c,v)=>c.stations.map((s,i)=>opt(s.id,stationLabel(s,i),v)).join('')+
    c.obstacles.map((o,i)=>opt('@'+i,'Obstacle '+(i+1),v)).join('');
  function renderEditor(){
    validate();
    const s=find(),obs=selection.startsWith('@'),proc=s.type==='process';
    html('picker','<select id="choose" aria-label="Select floor item">'+listOptions(draft,selection)+'</select>');
    change('choose',()=>select($('choose').value));
    const pos='<div class="fields">'+number('x','X · metres',s.x,0,draft.width-(s.w||1))+number('y','Y · metres',s.y,0,draft.depth-(s.h||1))+'</div>';
    const fields=obs?'<div class="fields">'+number('w','Width · m',s.w,1,draft.width-s.x)+number('h','Depth · m',s.h,1,draft.depth-s.y)+'</div><p>Blocked rectangles force transfers around the obstacle.</p>':
      editName('stationName','Station name',s.name,48)+(proc?
      '<div class="fields"><label>Resource<select id="stationMachine">'+opt('no','Workers',s.machine?'yes':'no')+opt('yes','Machines',s.machine?'yes':'no')+'</select></label>'+number('servers','Parallel units',s.servers,1,64)+'</div>'+
      '<div class="fields three">'+number('seconds','Seconds',s.seconds,.1,3600,'any')+number('variation','Spread ± %',s.variation,0,90,'any')+number('capacity','Capacity',s.capacity,1,100000)+'</div>'+
      '<p class="fine">Capacity includes service, queues and reserved arrivals.</p>':'<p class="fine gap">'+(s.type==='source'?'Arrivals enter here. A full destination can refuse a parcel.':'Handoffs count as soon as a parcel reaches this exit.')+'</p>');
    html('form',fields+pos+(!obs&&s.type!=='sink'?'<div id="router"></div>':''));
    disable('trash',s.type==='source'||s.type==='sink'&&draft.stations.filter(t=>t.type==='sink').length===1);
    function update(field,value,rebuild=false){
      const c=D.clone(draft);D.locate(c,selection)[field]=value;commit(c,selection,rebuild);
    }
    for(const field of ['x','y',...(obs?['w','h']:proc?['servers','seconds','variation','capacity']:[])]){
      change(field,()=>attempt(()=>{
        const el=$(field),n=Number(el.value),current=find();
        const ranges={seconds:[.1,3600],servers:[1,64],variation:[0,90],capacity:[1,100000],
          x:[0,draft.width-(current.w||1)],y:[0,draft.depth-(current.h||1)],w:[1,draft.width-current.x],h:[1,draft.depth-current.y]};
        const [lo,hi]=ranges[field];
        if(!el.value.trim()||!Number.isFinite(n)||n<lo||n>hi||(!['variation','seconds'].includes(field)&&!Number.isInteger(n))){
          el.value=current[field];throw Error('Choose '+(field==='variation'||field==='seconds'?'a number':'a whole number')+' from '+lo+' to '+hi+'.');
        }
        update(field,n);
      }));
    }
    if(!obs)change('stationName',()=>{
      const n=$('stationName').value.trim();if(!n){$('stationName').value=find().name;return;}
      update('name',n);
      html('choose',listOptions(draft,selection));$('choose').value=selection;
    });
    if(proc)change('stationMachine',()=>update('machine',$('stationMachine').value==='yes'));
    if(!obs&&s.type!=='sink')routing();
  }
  function routing(){
    const choices=draft.stations.filter(s=>s.id!==selection&&s.type!=='source');
    const rows=find().routes;
    html('router','<div class="line"><h3>Send parcels to</h3><button class="link" id="connect">+ Route</button></div>'+
      '<div class="connections titleRow"><span>Destination</span><span>Class</span><span>Weight</span></div>'+
      rows.map((r,i)=>'<div class="connections"><select aria-label="Destination '+(i+1)+'" id="to'+i+'">'+choices.map(s=>opt(s.id,s.name,r.to)).join('')+'</select><select aria-label="Class '+(i+1)+'" id="when'+i+'">'+
        ['any','flag','heavy','regular'].map(k=>opt(k,k==='any'?'Other':k==='flag'?'Flagged':k==='heavy'?'Heavy':'Regular',r.when)).join('')+'</select><input type="number" min="1" max="1000" aria-label="Weight '+(i+1)+'" value="'+r.weight+'" id="weight'+i+'"><button aria-label="Delete route '+(i+1)+'" id="del'+i+'">×</button></div>').join('')+
        '<div class="fine">Specific classes take priority. Other handles the rest. Weights 3 and 1 split matching traffic 75% and 25% on average.</div>');
    function modify(fn,rebuild){
      const c=D.clone(draft);fn(D.locate(c,selection).routes);commit(c,selection,rebuild);
    }
    on('connect',()=>modify(edges=>{
      const target=choices.find(t=>!edges.some(e=>t.id===e.to)&&t.type==='sink')||choices.find(t=>t.type==='sink');
      edges.push({to:target.id,when:'any',weight:1});
    },true));
    disable('connect',rows.length>=256);
    rows.forEach((r,i)=>{
      for(const field of ['to','when','weight'])change(field+i,()=>attempt(()=>{
        const el=$(field+i);let v=el.value;
        if(field==='weight'){
          v=Number(v);
          if(!Number.isInteger(v)||v<1||v>1000){el.value=find().routes[i].weight;throw Error('Use a weight from 1 to 1,000.');}
        }
        modify(edges=>{edges[i][field]=v;},false);
      }));
      on('del'+i,()=>modify(edges=>edges.splice(i,1),true));
    });
  }
  function add(){
    let edges=[],preferred;
    for(const s of draft.stations)for(const [i,e] of s.routes.entries()){
      const id=s.id+':'+i;
      edges.push([id,s.name+' → '+D.locate(draft,e.to).name+' ('+e.when+')']);
      if(!preferred&&s.id===selection)preferred=id;
    }
    preferred=preferred||edges.find(([key])=>D.locate(draft,key.split(':')[0]).routes[Number(key.split(':')[1])].to===selection)?.[0]||edges[0]?.[0];
    dialog('Add to floor','<p>Choose an existing connection. You can change the new station’s name, location and routing afterward.</p>'+
      '<label>Connection<select id="edge">'+edges.map(([k,v])=>opt(k,v,preferred)).join('')+'</select></label>'+
      btn('insert','Insert a processing station','dark')+btn('parallel','Duplicate a station in parallel')+btn('exit','Split traffic to a new exit')+
      '<p>A parallel station or new exit takes the same routing class and weight as the chosen branch.</p>'+btn('obstacle','Add a floor obstacle'));
    for(const mode of ['insert','parallel','exit','obstacle']){
      disable(mode,!edges.length&&mode!=='obstacle');
      on(mode,()=>attempt(()=>{
        const [from,i]=$('edge').value.split(':');const a=D.add(draft,from,mode,Number(i));close();
        if(mode==='obstacle'&&viewMode==='map')camera('top');
        commit(a.config,a.id);
      }));
    }
  }
  on('add',add);on('trash',()=>attempt(()=>commit(D.remove(draft,selection),'*')));
  on('arrange',()=>attempt(()=>{commit(R.arrange(draft));if(viewMode==='map')camera('top');}));
  on('undo',()=>history(undo,redo));on('redo',()=>history(redo,undo));
  function apply(){
    if(!valid.ok)return;
    const next=new E.Model(valid.config);run(next);camera('home');toast('New shift started. The floor and routing rules are live.');
  }
  function discard(){if(mode!=='run'){run(m,prior);camera('home');}}
  on('apply',apply);on('accept',apply);on('buildTab',enter);on('back',enter);
  on('runTab',discard);on('cancel',discard);on('build',()=>mode==='build'?apply():enter());
  function load(c){
    if(mode!=='build')enter();
    commit(c,defaultId(c));camera('home');
  }
  on('templates',()=>{
    dialog('Start from a template','<p>Open a layout as an editable draft. Apply it to start a shift, or discard to return to the live run.</p>'+
      C.presets().map(p=>{
        const c=C.preset(p.id);return '<button class="template" id="load-'+p.id+'"><span class="line"><b>'+esc(p.name)+'</b><span class="fine">'+c.width+' × '+c.depth+' m · '+num(c.volume)+' parcels</span></span><span class="sub">'+esc(p.description)+'</span></button>';
      }).join(''));
    C.presets().forEach(p=>on('load-'+p.id,()=>{close();load(C.preset(p.id));}));
  });
  function setup(){
    const c=active();
    dialog('Facility & shift',editName('facility','Project name',c.name,80)+
      '<div class="fields">'+number('width','Room width · m',c.width,4,200)+number('depth','Room depth · m',c.depth,4,200)+'</div>'+
      '<div class="fields">'+number('minutes','Shift length · minutes',c.minutes,1,1440)+number('volume','Parcels per shift',c.volume,1,100000)+'</div>'+
      '<div class="fields"><label>Inbound pattern<select id="pattern">'+(c.feed?opt('feed','Keep imported rows','feed'):'')+
        [['even','Even'],['waves','Repeated waves'],['front','Early rush']].map(([k,v])=>opt(k,v,c.feed?'feed':c.pattern)).join('')+
        '</select></label>'+number('seed','Random seed',c.seed,0,4294967295)+'</div>'+
      '<div class="fields three">'+number('flagPct','Flagged %',c.flagPct,0,100,'any')+number('heavyPct','Heavy %',c.heavyPct,0,100,'any')+number('travel','Transfer m/s',c.speed,.2,5,'any')+'</div>'+
      number('laneGap','Shared aisle spacing · seconds',c.laneGap||0,0,60,.001)+
      '<p class="fine">Use 0 for free flow. A positive gap reserves each shared tile and link for at least one metre of travel. Each route has one staging slot.</p>'+
      '<p id="patternNote"></p><label>Placement<select id="place"><option value="keep">Keep station coordinates</option><option value="fit">Rearrange stations to fit</option></select></label>'+
      btn('update','Update draft','dark')+btn('arrivalFile','Import CSV arrivals'));
    function explain(){
      const k=$('pattern').value;
      ['flagPct','heavyPct','volume'].forEach(id=>disable(id,k==='feed'));
      txt('patternNote',({feed:'Imported times and classes override generated demand. Choosing another pattern removes the imported rows from this draft.',even:'Spread all arrivals over the full shift.',waves:'Concentrate arrivals in the first 60% of each roughly half-hour window.',front:'Deliver every parcel in the first 60% of the shift.'})[k]+' Transfers use shortest open routes between station centers.');
    }
    explain();change('pattern',explain);
    on('update',()=>attempt(()=>{
      const a=D.clone(c);a.name=$('facility').value.trim();a.speed=numeric('travel');a.laneGap=numeric('laneGap');
      for(const field of ['width','depth','minutes','seed'])a[field]=numeric(field);
      if($('pattern').value!=='feed'){
        delete a.feed;a.pattern=$('pattern').value;
        for(const field of ['volume','heavyPct','flagPct'])a[field]=numeric(field);
      }
      if(!Number.isInteger(a.width)||a.width<4||a.width>200||!Number.isInteger(a.depth)||a.depth<4||a.depth>200)throw Error('Each side must be a whole number from 4 to 200 m.');
      const next=C.normalize($('place').value==='fit'?R.arrange(a):a);
      close();if(mode!=='build')enter();commit(next);camera('home');
    }));
    on('arrivalFile',()=>csvDialog(c));
  }
  on('configure',setup);
  function forecast(){
    const cont=E.reproduce(m.report());cont.advance(cont.end);
    const r=cont.summary(),n=r.counts;
    const row=(s,i)=>'<tr><td>'+esc(m.config.stations[i].name)+'</td><td>'+num(s.done)+'</td><td>'+pct(s.utilization)+'</td><td>'+span(s.blockedMs)+'</td></tr>';
    const aisles=m.config.laneGap?'<h3>Shared aisles</h3><p>Delay sums elapsed staging time. The final column counts intake refusals due to a full staging slot.</p><table><tr><th>Route</th><th>Delay</th><th>Blocks</th><th>Refused</th></tr>'+
      r.transfers.slice().sort((a,b)=>b.laneWaitMs-a.laneWaitMs).slice(0,12).map(t=>'<tr><td>'+esc(t.from)+' → '+esc(t.to)+'</td><td>'+span(t.laneWaitMs)+'</td><td>'+num(t.laneBlocks)+'</td><td>'+num(t.laneRefused)+'</td></tr>').join('')+'</table><p class="fine">Up to twelve routes, ordered by staging delay.</p>':'';
    dialog('Full-shift forecast','<p>Continue from '+time(m.now)+' with stopped stations left offline and no new interventions.</p>'+
      '<div class="tip"><b>'+num(n.handed)+' / '+num(n.offered)+' handed off</b><br>'+num(n.refused)+' refused · '+num(kpi(n))+' unfinished · '+(n.handed?span(r.meanFlowMs)+' mean time to handoff':'No completions')+'</div>'+
      '<table><tr><th>Process</th><th>Sent</th><th>Busy</th><th>Blocked</th></tr>'+r.stations.map((s,i)=>m.config.stations[i].type==='process'?row(s,i):'').join('')+'</table>'+
      '<p>Blocked time sums occupied resource slots waiting for space downstream. Averages cover completed parcels.</p>'+aisles+btn('toCompare','Compare changes','dark'));
    on('toCompare',()=>{close();compare();});
  }
  on('forecast',forecast);
  function trace(id){
    const log=m.trace(id);
    const captions={launch:'Entered aisle','wait-lane':'Waiting for lane',offer:'Arrival',refuse:'Intake refused',arrive:'Reached',depart:'Sent to',start:'Started',finish:'Finished',block:'Held for space',stop:'Outage',resume:'Restored',handoff:'Handed off'};
    dialog('Trace parcel','<div class="line"><label>Parcel ID<input type="number" id="parcel" min="1" value="'+id+'"></label><button id="lookup">Look up</button></div>'+
      (log.length?'<p>'+esc(log[0].kind)+' · '+log.length+' recorded events</p><table><tr><th>Elapsed</th><th>Action</th><th>Station</th></tr>'+
      log.map(e=>'<tr><td>'+time(e.at)+'.'+String(e.at%1000).padStart(3,'0')+'</td><td>'+esc((e.type==='depart'&&e.launchAt!==undefined?'Reserved':captions[e.type]||e.type)+(e.reason==='lane'?' · staging full':'')+(e.laneWaitMs?' · '+span(e.laneWaitMs)+' planned wait':''))+'</td><td>'+esc(D.locate(m.config,e.to||e.station)?.name||'')+'</td></tr>').join('')+'</table>':'<p>That parcel has not arrived. The current arrival count is '+num(m.summary().counts.offered)+'.</p>'));
    on('lookup',()=>attempt(()=>trace(numeric('parcel'))));
  }
  on('trace',()=>trace(Math.max(1,m.summary().counts.offered)));
  function preview(ref){
    refView=ref;press('seeReference',ref);press('seeVariant',!ref);heading();paint(null,true);
  }
  on('seeReference',()=>preview(true));on('seeVariant',()=>preview(false));
  function compare(){
    if(mode==='compare')return;
    if(mode==='run')enter();
    if(!valid.ok)return;
    attempt(()=>{
      epoch++;comp=What.pair(m.config,valid.config);mode='compare';preview(false);
      const a=comp.reference.summary,b=comp.proposal.summary,ac=a.counts,bc=b.counts;
      const row=(label,x,y)=>'<tr><td>'+label+'</td><td>'+x+'</td><td>'+y+'</td></tr>';
      const delta=bc.handed-ac.handed;
      html('analysis','<div class="sub">'+esc(m.config.name)+' → '+esc(draft.name)+'</div>'+
        '<div class="tip'+(comp.same?'':' warn')+'">'+(comp.same?
          '<b>'+sign(delta)+' handoffs on matching arrivals</b><br>'+num(comp.gained)+' gained · '+num(comp.lost)+' previously completed IDs missed':
          'Different demand, seeds or shift lengths. The totals cannot isolate the effect of the design.')+'</div>'+
        '<table><tr><th>Full shift</th><th>Reference</th><th>Proposal</th></tr>'+
        row('Arrivals',num(ac.offered),num(bc.offered))+row('Handed off',num(ac.handed),num(bc.handed))+
        row('Refused',num(ac.refused),num(bc.refused))+row('Unfinished',num(kpi(ac)),num(kpi(bc)))+
        row('Mean flow',ac.handed?span(a.meanFlowMs):'—',bc.handed?span(b.meanFlowMs):'—')+
        row('People',comp.reference.resources.people,comp.proposal.resources.people)+row('Machines',comp.reference.resources.machines,comp.proposal.resources.machines)+
        row('Parcel travel',num(Math.round(a.totalMetres))+' m',num(Math.round(b.totalMetres))+' m')+'</table>'+
        '<p class="fine">Both designs start fresh with no outages. Mean flow covers completed parcels only.</p>');
      html('experiments','<h3>Test one change</h3><div class="sub">Try an extra worker or machine at each station and different routing weights. Keep the current demand.</div>'+btn('search','Search variations','dark'));
      on('search',search);
    });
  }
  on('pairExport',()=>download('parcel-outcomes.csv',What.csv(comp)));
  on('compareTab',compare);on('evaluate',compare);on('improve',compare);
  // Bounded one-change search. Yield between runs so a user can leave it.
  function search(){
    const target=++epoch;const base=valid.config,opts=[];
    const posts=base.stations.filter(s=>s.type==='process'&&s.servers<64);
    const index=new Map(comp.proposal.summary.stations.map(s=>[s.id,s]));
    const score=s=>index.get(s.id).utilization;
    posts.sort((a,b)=>score(b)-score(a));
    const runJobs=posts.slice(0,10).map(s=>({config:What.addUnit(base,s.id),label:'Add 1 '+(s.machine?'machine':'worker')+' · '+s.name+(s.capacity===s.servers?' and 1 space':''),id:s.id}));
    const splits=[];
    for(const s of base.stations)for(const [i,e] of s.routes.entries()){
      if(!s.routes.some(other=>other.when===e.when&&other.to!==e.to))continue;
      for(const w of [1,2,3]){
        if(e.weight===w||splits.length>=10)continue;
        const copy=D.clone(base);
        D.locate(copy,s.id).routes[i].weight=w;
        splits.push({config:copy,id:s.id,label:s.name+' → '+D.locate(base,e.to).name+' · '+e.when+' weight '+e.weight+' to '+w});
      }
    }
    const candidates=splits.concat(runJobs),n=candidates.length;
    html('experiments','<h3 id="estimating">Testing variations</h3><div class="sub">Select Edit proposal to cancel.</div>');
    function next(){
      if(epoch!==target||mode!=='compare')return;
      const t=candidates.shift();
      if(t){
        const m2=new E.Model(t.config);m2.advance(m2.end);t.summary=m2.summary();
        opts.push(t);txt('estimating','Tested '+opts.length+' / '+n);
        setTimeout(next,0);return;
      }
      const current=comp.proposal.summary;
      const best=opts.sort((a,b)=>b.summary.counts.handed-a.summary.counts.handed||a.summary.meanFlowMs-b.summary.meanFlowMs);
      const showList=[];
      for(const kind of [splits,runJobs]){
        const c=best.find(x=>kind.includes(x));if(c)showList.push(c);
      }
      for(const c of best)if(!showList.includes(c)&&showList.length<3)showList.push(c);
      html('experiments','<h3>'+n+' one-change trials</h3><div class="fine">Best tested split and added unit, then an alternative. Select to compare with the original floor.</div>'+
        showList.map((x,i)=>'<button id="try'+i+'" class="template"><b>'+esc(x.label)+'</b><span class="sub">'+num(x.summary.counts.handed)+' through ('+sign(x.summary.counts.handed-current.counts.handed)+') · '+(x.summary.counts.handed?span(x.summary.meanFlowMs)+' mean':'No handoffs')+'</span></button>').join('')+
        (!showList.length?'<p>No adjustable stations or routing splits.</p>':''));
      showList.forEach((x,i)=>on('try'+i,()=>{enter();commit(x.config,x.id);compare();}));
    }
    next();
  }
  function readFile(id,limit,fn){
    const node=$(id);
    let readVersion=0;
    node.onchange=async()=>{
      const version=++readVersion,f=node.files?.[0];if(!f)return;
      try{
        if(f.size>limit)throw Error('The selected file exceeds '+(limit/1000000)+' MB.');
        const data=await f.text();
        if(version!==readVersion||!$('modal').open||$(id)!==node)return;
        fn(data);
      }catch(e){
        if(version===readVersion&&$('modal').open&&$(id)===node)txt('error',e instanceof SyntaxError?'Choose valid JSON.':e.message);
      }
    };
  }
  function csvDialog(config){
    dialog('Import arrivals','<p>Use anonymous rows sorted by arrival time in seconds from shift start. Parcel classes are regular, flag and heavy. Import replaces generated arrivals.</p>'+
      '<pre>arrival_s,kind\n0,regular\n1.25,flag\n10,heavy</pre><p>Up to 100,000 rows within the '+config.minutes+'-minute shift.</p>'+
      '<input type="file" id="csvFile" accept=".csv,text/csv">'+btn('sample','Download example CSV'));
    on('sample',()=>download('arrival-example.csv','arrival_s,kind\n0,regular\n1.25,flag\n10,heavy\n'));
    readFile('csvFile',6000000,data=>{
      const feed=ShiftArrivals.parse(data,config.minutes);
      const next=C.normalize({...config,volume:feed.length,feed});close();load(next);
    });
  }
  function verify(r){
    ShiftCheck.check(r);
    const replay=E.reproduce(r);
    if(JSON.stringify(replay.report())!==JSON.stringify(r))throw Error('The report differs from the current simulation. Open its original project instead.');
    return replay;
  }
  function jsonEditor(){
    dialog('Edit project JSON','<p>Change the complete project, including station IDs and links. The project is validated before it replaces the draft.</p><textarea id="json" spellcheck="false" aria-label="Project JSON"></textarea>'+btn('useJson','Validate and load draft','dark'));
    $('json').value=JSON.stringify(active(),null,2);
    on('useJson',()=>attempt(()=>{
      const project=C.normalize(JSON.parse($('json').value));close();load(project);
    }));
  }
  function files(){
    const c=active(),clean=D.evaluate(c);
    dialog('Project files','<p>Save a reusable project or open JSON from another installation. Projects include any imported arrival rows. Files stay on this device unless you share them.</p>'+
      btn('saveProject','Save project JSON','dark')+btn('editJson','Edit project JSON')+btn('importRows','Import arrivals CSV')+btn('exportRows','Export arrivals CSV')+
      '<h3>Open a project or shift report</h3><p>A project becomes a draft. A verified report replaces the current session and opens paused.</p><input type="file" id="openFile" accept=".json,application/json">'+
      (mode==='run'?btn('saveShift','Check & export live shift'):'<p>Return to Simulate to save the active shift.</p>'));
    for(const k of ['saveProject','exportRows','importRows'])disable(k,!clean.ok);
    on('editJson',jsonEditor);
    on('saveProject',()=>{download('parcel-project.json',JSON.stringify(clean.config,null,2));close();toast('Project downloaded.');});
    on('importRows',()=>csvDialog(clean.config));
    on('exportRows',()=>attempt(()=>{
      const out=What.run(clean.config).outcomes;
      download('arrivals.csv',ShiftArrivals.stringify(out.map(({at,kind})=>({at,kind})),c.minutes));
    }));
    if(mode==='run')on('saveShift',()=>attempt(()=>{
      const r=m.report();verify(r);download('parcel-shift-report.json',JSON.stringify(r));close();toast('Report checked and reproduced.');
    }));
    readFile('openFile',40000000,data=>{
      const obj=JSON.parse(data);
      if(obj?.summary&&obj?.config){
        const model=verify(obj);close();run(model,false);camera('home');toast('Verified shift restored.');
      }else{const next=C.normalize(obj);close();load(next);}
    });
  }
  on('files',files);
  function local(e){
    const r=world.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};
  }
  world.onpointerdown=e=>{
    if(pressed||e.button!==0)return;
    const {x,y}=local(e),p=scene.unproject(x,y);
    if(!p)return;
    const id=e.shiftKey?null:scene.pick(x,y);
    pressed={x,y,lx:x,ly:y,p,id,pan:e.shiftKey,ref:draft,drag:false,pointer:e.pointerId};
    world.setPointerCapture(e.pointerId);
    if(mode==='build'&&id)select(id);
  };
  world.onpointermove=e=>{
    const t=pressed;if(!t||e.pointerId!==t.pointer)return;
    const {x,y}=local(e);
    if(!t.drag&&Math.hypot(t.x-x,t.y-y)<4)return;
    t.drag=true;
    if(t.pan)scene.pan(x-t.lx,y-t.ly);
    else if(mode==='build'&&t.id){
      const p=scene.unproject(x,y),o=D.locate(t.ref,t.id);
      const c=D.move(t.ref,t.id,o.x+p.x-t.p.x,o.y+p.y-t.p.y);
      const q=D.locate(c,t.id);
      if(q.x!==find().x||q.y!==find().y){
        draft=c;const plan=R.plan(c);
        paint({config:c,plan,stations:[],parcels:[],now:0});
        txt('validity',plan.ok?'X '+q.x+' m · Y '+q.y+' m':plan.errors[0]);
        $('validity').classList.toggle('bad',!plan.ok);
      }
    }else if(viewMode==='top')scene.pan(x-t.lx,y-t.ly);
    else scene.turn((t.lx-x)*.009,(y-t.ly)*.008,1);
    t.lx=x;t.ly=y;
  };
  world.onpointerup=e=>{
    const t=pressed;if(!t||t.pointer!==e.pointerId)return;pressed=null;
    if(t.pan)return;
    if(t.drag&&t.id&&mode==='build'){
      const next=draft;draft=t.ref;commit(next,t.id);
    }else if(!t.drag){
      if(t.id)select(t.id);
      else if(mode==='build'&&t.p.x>=-.5&&t.p.y>=-.5&&t.p.x<draft.width-.5&&t.p.y<draft.depth-.5)
        commit(D.move(draft,selection,t.p.x,t.p.y));
    }
  };
  world.onpointercancel=()=>{if(pressed&&mode==='build'){draft=pressed.ref;renderEditor();}pressed=null;};
  world.addEventListener('wheel',e=>{e.preventDefault();const p=local(e);scene.zoom(Math.exp(Math.max(-.25,Math.min(.25,-e.deltaY*.002))),p.x,p.y);},{passive:false});
  document.addEventListener('keydown',e=>{
    if(carting||planning||testing||recovering||picking||$('modal').open||e.ctrlKey||e.altKey||e.metaKey||pressed||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
    const d={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(mode==='build'&&d){e.preventDefault();const p=find();commit(D.move(draft,selection,p.x+d[0],p.y+d[1]));}
    else if(mode==='run'&&e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click();}
  });
  on('guide',()=>dialog('A warehouse of your own',
    '<h3>1 · Start with a floor</h3><p>Choose 1× or ½× to follow handoffs. Faster settings can skip visible steps. A manual step pauses the clock. Playback holds while the window is in the background or a dialog is open.</p><p>Open Templates and try Blank workflow or Order fulfillment. In Facility &amp; shift, set your room size in metres, daily volume and parcel mix. Choose Rearrange stations to fit when shrinking a room. Obstacles stay fixed.</p>'+
    '<h3>2 · Customize the work</h3><p>In Build, drag a station to a grid square or type its coordinates. Each station occupies a one-metre tile. Change parallel workers or machines, seconds per parcel, timing variation and total capacity. Add a stage on any connection, split it in parallel or create a separate exit.</p>'+
    '<h3>3 · Route each class</h3><p>In Workflow, select a step. Specific rules take priority over Other. Matching weights of 1 and 2 send about one third and two thirds to the respective destinations. A full first destination refuses an arrival. Later stages wait for space.</p>'+
    '<h3>4 · Try a real comparison</h3><p>Run the Order fulfillment template. Select Build → Order picking. Change the Packing line A weight from 3 to 1. Compare shift shows the difference with the same arrivals. Search variations also tries added workers and machines.</p>'+
    '<h3>5 · Keep your results</h3><p>Use Open / save for project JSON, arrival CSV and verified runs. Store files locally before leaving the page. Exports include all loaded rows. Trace a parcel by its arrival number or stop a station to observe backpressure.</p>'+
    '<h3>6 · Test the plan</h3><p>Plan evaluates staffing and routing on fresh shifts. Validate checks predictions against anonymous handoff records. Network connects complete floors with scheduled departures and finite capacity. Open any case below the floor for a synthetic example.</p>'+
    '<h3>Model boundaries</h3><p>One entrance, up to 64 total stations, multiple exits, no routing loops. Set shared aisle spacing in Facility &amp; shift to reserve contested links and floor tiles. Zero allows unlimited simultaneous travel. Server pools stay at their own stations. Graphics sample up to 250 transfers and representative workers. Physical clearance, vehicle dynamics, ergonomics and site performance require separate validation.</p>'));
  on('license',()=>{
    dialog('Developer tools','<p>This offline build uses the same simulation modules as the Node CLI. A saved project can be opened in either environment. The source distribution includes a JSON Schema, six templates, tests and a JavaScript API.</p>'+
      '<pre>node kit/cli.js run @parcel\nnode kit/cli.js validate my-floor.json\nnode kit/cli.js batch @ecommerce --runs 8 --change pick.to.packA.any=1</pre>'+
      btn('code','Edit project JSON')+'<h3>License</h3><pre id="legal"></pre>');
    txt('legal',$('notice').textContent.trim());on('code',jsonEditor);
  });
  const api={makeClock,dialog,close,on,change,$,txt,html,show,disable,esc,opt,number,btn,num,time,span,pct,sign,numeric,download,attempt,readFile,press,toast,
    load(c){if(carting||planning||testing||picking||recovering)workspace(false);load(c);}};
  function workspace(warehouse,board=false,test=false,plan=false,transfer=false,payload){
    carting=transfer;
    planning=plan;
    testing=test;
    picking=warehouse;recovering=board;floorClock();
    for(const id of ['recoveryDesk','rcLinks'])show(id,recovering);
    press('rcTab',recovering);
    for(const id of ['warehouse','whLinks'])show(id,picking);
    for(const id of ['parcelWorkspace','parcelLinks'])show(id,!carting&&!planning&&!testing&&!picking&&!recovering);
    press('warehouseTab',picking);press('floorTab',!carting&&!planning&&!testing&&!picking&&!recovering);
    show('machine',testing);show('mcLinks',testing);press('machineTab',testing);
    show('shiftCell',planning);show('scLinks',planning);press('shiftTab',planning);
    show('cartCell',carting);show('ctLinks',carting);press('cartTab',carting);
    if(carting){
      wh?.visible(false);desk?.visible(false);machine?.visible(false);planner?.visible(false);
      cart??=ShiftCartUI.create(api);cart.visible(true,payload);return;
    }
    cart?.visible(false);
    if(planning){
      wh?.visible(false);desk?.visible(false);machine?.visible(false);
      planner??=ShiftCellUI.create(api);planner.visible(true);return;
    }
    planner?.visible(false);
    if(testing){
      wh?.visible(false);desk?.visible(false);
      machine??=ShiftMachineUI.create(api);machine.visible(true);return;
    }
    machine?.visible(false);
    if(recovering){
      wh?.visible(false);
      desk??=ShiftDesk.create(api);
      desk.visible(true);
      return;
    }
    desk?.visible(false);
    if(picking){
      wh??=ShiftWarehouse.create(api);
      wh.visible(true);
    }else{
      wh?.visible(false);
      paint(null,true);
    }
  }
  on('cartTab',()=>workspace(false,false,false,false,true));
  on('scCart',()=>{workspace(false,false,false,false,true,planner.snapshot());$('cartCell').scrollIntoView?.({block:'start'});});
  on('shiftTab',()=>workspace(false,false,false,true));
  on('mcShift',()=>{workspace(false,false,false,true);planner.drive(machine.settings());});
  on('machineTab',()=>workspace(false,false,true));
  on('rcTab',()=>workspace(false,true));
  on('warehouseTab',()=>workspace(true));
  on('floorTab',()=>workspace(false));
  on('custodyTab',()=>attempt(()=>ShiftCustodyUI.open(api)));
  on('cargoTab',()=>attempt(()=>ShiftNetworkUI.open(api,m.config,'cargo')));
  const project=()=>{if(mode==='run')return m.config;if(!valid.ok)throw Error(valid.error);return valid.config;};
  on('trialsTab',()=>attempt(()=>ShiftTrialsUI.open(api,m.config,mode==='run'?null:project())));
  on('validateTab',()=>attempt(()=>ShiftFieldUI.open(api,project())));
  on('caseStudy',()=>attempt(()=>ShiftTrialsUI.open(api,C.preset('ecommerce'),null,true)));
  on('fieldStudy',()=>attempt(()=>ShiftFieldUI.open(api,mode==='run'?m.config:valid?.ok?valid.config:m.config,true)));
  on('networkTab',()=>attempt(()=>ShiftNetworkUI.open(api,carting||planning||testing||picking||recovering?m.config:project())));
  on('scaleStudy',()=>attempt(()=>ShiftNetworkUI.open(api,m.config,'scale')));
  on('networkStudy',()=>attempt(()=>ShiftNetworkUI.open(api,m.config,true)));
  run(m,running);camera('home');
  const jumpTo=new Map([['#scale','scaleStudy'],['#network','networkStudy'],['#staffing','caseStudy'],['#validation','fieldStudy'],
    ['#cargo','cargoTab'],['#custody','custodyTab'],['#delivery','whDelivery'],['#actuals','whValidate'],['#series','whSeries'],['#slotting','whSample'],['#rescue','whTry'],['#dispatch','whDispatch'],['#orders','whOrders']]);
  function navigate(){
    const hash=window.location?.hash;
    close();
    if(hash==='#appointment'){workspace(false,false,false,false,true,{preset:'appointment'});return;}
    if(hash==='#continuity'){workspace(false,false,false,false,true,{preset:'continuity'});return;}
    if(hash==='#search'){workspace(false,false,false,false,true,{preset:'search'});return;}
    if(hash==='#risk'){workspace(false,false,false,false,true,{preset:'risk'});return;}
    if(hash==='#backtest'){workspace(false,false,false,false,true,{preset:'backtest'});return;}
    if(hash==='#space'){workspace(false,false,false,false,true,{preset:'space'});return;}
    if(hash==='#buy'){workspace(false,false,false,false,true,{preset:'buy'});return;}
    if(hash==='#queue'){workspace(false,false,false,false,true,{preset:'queue'});return;}
    if(hash==='#solve'||hash==='#protect'){workspace(false,false,true);ShiftSolveUI.open(api,null,hash==='#protect');return;}
    if(hash==='#cart'){workspace(false,false,false,false,true);return;}
    if(hash==='#shift'){workspace(false,false,false,true);return;}
    if(['#physics','#cell','#unload','#receiver'].includes(hash)){
      workspace(false,false,true);machine.physics(true);
      if(hash!=='#physics')machine.capacity(hash==='#receiver'?'receiver':hash==='#unload');
      return;
    }
    if(hash==='#machine'){workspace(false,false,true);return;}
    if(!hash||['#recovery','#motion','#globe','#decision','#target'].includes(hash)){
      workspace(false,true);
      if(hash==='#motion'){
        $('rcHubView').click();$('rcAfter').click();$('rcRewind').click();$('rcTrack').click();
      }
      if(hash==='#target')$('rcTarget').click();
      if(hash==='#globe')$('rcGlobeView').click();
      if(hash==='#decision')$('rcExport').click();
      return;
    }
    workspace(!['#floor','#network','#staffing','#scale','#validation','#cargo'].includes(hash));
    if(jumpTo.has(hash))$(jumpTo.get(hash)).click();
  }
  navigate();window.addEventListener('hashchange',navigate);
})();
