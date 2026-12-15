// A finite comparison of interventions. Playback samples one shipment independently of the report.
(function(root){
  'use strict';
  const N=ShiftNetwork,R=ShiftRecovery,A=ShiftIncident,I=ShiftInternational,M=ShiftManifest;
  const {name:state,cash,clock}=A;
  const get=(a,id)=>a.find(x=>x.id===id);
  const stageNames=['Intake','Ready','Cutoff','Outcome'];
  const cameras=['Overview','Low','Sort','Gate','Track'];
  function create(api){
    const {$,txt,html,on,change,show,disable,press,dialog,close,esc,number,opt,btn,num,sign,numeric,download,readFile,attempt}=api;
    const visual=ShiftHubScene.create($('rcHubCanvas'));
    let geo=null,active=false,isGeo=false,picked,step=2,variant=false;
    let report,plan,pair,net,o,up,line,coords,refs,source,scenarios=null,holds=null,observed=null;
    let goal=null,trials=null,percent=100;
    const control=(id,label,css='link')=>'<button id="'+id+'" class="'+css+'">'+esc(label)+'</button>';
    const chips=items=>'<div class="scorecards">'+items.map(([k,v])=>'<div>'+esc(k)+'<b>'+esc(v)+'</b></div>').join('')+'</div>';
    const wrap=html=>'<div class="line netActions">'+html+'</div>';
    const table=(labels,rows)=>'<div class="overflow"><table class="ledger"><thead><tr>'+labels.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    const ref=id=>refs?refs[id-1]:'#'+id;
    const save=(name,data)=>download(name+'.json',JSON.stringify(data,null,2));
    const hub=id=>get(net.hubs,id);
    const sized=(n,unit)=>num(n)+' '+unit+(n===1?'':'s');
    const stressName=id=>get(report.plans,id).label;
    const scope=()=>({source,refs,coords});
    const exportPairs=()=>download('shipment-impact.csv',refs?M.writePairs(report,plan.id,refs):R.csv(report,plan.id));
    const labelTime=(at,id)=>clock(net,at,id,true);
    let original=null;
    function mount(r,dataset,objective=null){
      original=null;show('rcFitBand',false);
      goal=objective;trials=null;
      report=r;net=r.network;o=r.options;
      ({source,coords,refs}=dataset);
      up=get(net.legs,o.upstream);line=get(net.legs,o.connection);picked=line.from;
      holds=scenarios=observed=null;
      txt('rcTitle',hub(up.from).name+' → '+hub(up.to).name);
      txt('rcDelay',up.delay?up.delay+' min late':'On schedule');
      $('rcDelay').classList.toggle('good',up.delay===0);
      txt('rcContext',source+' · '+sized(net.hubs.length,'hub')+' · '+sized(r.best.offered,'parcel')+' · '+net.start.slice(0,10)+' UTC');
      txt('rcDisclosure',source+' · Modeled hub handoffs · No live dispatch');
      html('rcHubSelect',net.hubs.map(h=>opt(h.id,h.id+' · '+h.name,picked)).join(''));
      $('rcHubSelect').value=picked;
      const mapped=coords.length===net.hubs.length;
      txt('rcGlobeView',mapped?'Global routes':'Hub totals');
      geo?.destroy();geo=null;
      choose(goal?.selected.id||r.best.id);
      if(isGeo)mapView(true);
    }
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let clip=null,localTime,at=0,ticket=null,last=null,playing=false,seek=null,part=0;
    const sideFor=()=>variant?pair.after:pair.before;
    function halt(){
      if(ticket!=null)cancelAnimationFrame(ticket);
      ticket=last=seek=null;part=0;playing=false;
      txt('rcPlay',clip&&at>=clip.end?'Replay':step===-1?'Resume':'Play path');
    }
    function sample(){
      const frame=clip.sample(at), guided=$('rcRate').value==='guide';
      visual.draw({pose:frame});
      txt('rcMoment',localTime.format(new Date(Date.parse(net.start)+frame.at)));
      const fast=frame.compressed&&guided&&playing;
      const message=(seek?'Seeking · ':fast?'Wait sped up · ':'')+frame.action;
      txt('rcNote',message);
      $('rcScrub').value=String(Math.round(clip.guide.toPosition(at)));
      $('rcScrub').setAttribute('aria-valuetext',$('rcMoment').textContent+' · '+message);
      if(step===-1){
        const remaining=clip.cutoff==null?null:clip.cutoff-at;
        const changed=remaining!=null&&remaining<=0;
        txt('rcFact',remaining===null?frame.action:changed?sideFor().decision:
          A.elapsed(remaining)+' to '+sideFor().planned+' cutoff');
        $('rcFact').classList.toggle('bad',changed&&!sideFor().loaded);
      }
    }
    function draw(){
      if(!active||!pair)return;
      if(isGeo){drawGeo();return;}
      const side=sideFor();
      txt('rcLocation',pair.hub+'  /  '+hub(pair.hub).name+(side.at[0]==null?' · No arrival':' · Schematic'));
      txt('rcParcel','Parcel '+ref(pair.id)+' · '+pair.service+' ↗');
      if(step>=0){
        txt('rcFact',side.facts[step]);
        $('rcFact').classList.toggle('bad',step===2?!side.loaded:step===3&&side.p.status!=='onTime');
      }
      press('rcBefore',!variant);press('rcAfter',variant);
      for(let i=0;i<4;i++){
        const node='rcM'+i;
        const local=i===3?side.p.hub:pair.hub;
        const t=side.at[i];
        const label=stageNames[i]+' · '+local;
        html(node,'<span>'+esc(label)+'</span><b>'+esc(clock(net,t,local))+'</b>');
        $(node).setAttribute('title',labelTime(t,local));press(node,i===step);
        disable(node,t==null);
      }
      $('rcScrub').max=String(Math.max(1,clip.guide.length));
      disable('rcScrub',clip.end===clip.start);disable('rcPlay',clip.end===clip.start);
      sample();
      if(step===3)txt('rcNote','Final handoff summary · Camera stays at '+pair.hub);
    }
    const limits={speed:1,accel:1,mu:.35};
    function screen(){
      const r=ShiftDockAudit.audit(clip,limits);
      const count=r.runs.filter(x=>!x.profileOK).length;
      txt('rcLimits',r.profileOK===null?'Motion unverified':count?count+(count===1?' move':' moves')+' above limits ↗':'Motion check ↗');
      $('rcLimits').classList.toggle('bad',count>0);
      return r;
    }
    // Peak speed scales as 1/T and the acceleration as 1/T². A uniform
    // speed change is only a proposal. Repeat the network calculation and
    // reject it if a different path or integer rounding invalidates it.
    function fittedSpeed(r){
      if(r.profileOK!==false||original)return null;
      const speed=hub(pair.hub).project.speed;
      const ratio=Math.max(...r.runs.map(x=>Math.max(x.peakSpeed/r.limits.speed,
        Math.sqrt(x.peakAccel/r.limits.effectiveAccel))));
      const result=Math.floor(speed*1000/ratio)/1000;
      return result>=.2?result:null;
    }
    function focus(record){
      if(record.id!==plan.id)choose(record.id);
      if(pair.id!==record.parcel)pickParcel(record.parcel);
      variant=record.after;selectClip();
      step=record.step;
      at=step<0?record.at:clip.marks[step];halt();draw();
    }
    function fit(speed){
      const prev={report,data:scope(),goal,trials,observed,holds,scenarios,id:plan.id,parcel:pair.id,after:variant,step,at};
      const proposal=structuredClone(net);
      get(proposal.hubs,pair.hub).project.speed=speed;
      const rerun=R.run(proposal,o),trace=A.explain(rerun,plan.id,pair.id);
      const side=variant?trace.after:trace.before;
      const checked=ShiftDockAudit.audit(ShiftDock.create(side),limits);
      if(trace.hub!==pair.hub||!checked.profileOK)throw Error('The rerun does not produce a verified path at this hub. The original run is unchanged.');
      const data={...prev.data,source:source+' · '+pair.hub+' at '+speed.toFixed(3)+' m/s'};
      const changeLabel=pair.hub+' transfer trial · '+plan.label+' · '+num(plan.onTime)+' → '+num(get(rerun.plans,plan.id).onTime)+' on time';
      txt('error','');close();mount(rerun,data);original=prev;focus({...prev,step:0});
      txt('rcFitNote',changeLabel);show('rcFitBand',true);
    }
    on('rcUndoFit',()=>{
      if(!original)return;
      halt();const saved=original;
      mount(saved.report,saved.data,saved.goal);
      ({trials,observed,holds,scenarios}=saved);focus(saved);
    });
    function audit(){
      halt();const r=screen(),v=fittedSpeed(r);
      dialog('Can the conveyor meet the clock?',
        '<p>Check the illustrated path for parcel '+esc(ref(pair.id))+' at '+esc(pair.hub)+'. Adjust the hypothetical loaded limits below. Checking the limits leaves the original schedule in place.</p>'+
        '<div class="fields three">'+number('daSpeed','Max speed (m/s)',limits.speed,.01,10,.01)+
          number('daAccel','Ramp (m/s²)',limits.accel,.01,20,.01)+number('daGrip','Effective grip',limits.mu,.01,2,.01)+'</div>'+
        btn('daCheck','Check travel times')+
        (r.profileOK===null?'<p>This shipment has no complete, visible set of conveyor transfers.</p>':
          '<h3>'+(r.windowOK?(r.profileOK?'All moves fit':'Different acceleration profiles required'):r.extraSeconds.toFixed(3)+' s more travel time required')+'</h3>'+
          table(['To','Drawn','Window','Peak speed','Peak ramp','Minimum time'],r.runs.map(x=>[
            esc(x.label),x.meters.toFixed(3)+' m',x.seconds.toFixed(3)+' s',
            '<span class="'+(x.speedOK?'good':'bad')+'">'+x.peakSpeed.toFixed(2)+' m/s</span>',
            '<span class="'+(x.accelOK&&x.gripOK?'good':'bad')+'">'+x.peakAccel.toFixed(2)+' m/s²</span>',
            '<span class="'+(x.windowOK?'good':'bad')+'">'+x.minSeconds.toFixed(3)+' s</span>']))+
          '<p>Each move starts and ends at rest. The ideal ramp is limited to '+r.limits.effectiveAccel.toFixed(2)+' m/s² by the lower of drive acceleration and grip × gravity. The shortfall adds only the extra time needed on moves that cannot fit.</p>')+
        '<p class="fine">The dock is a schematic. Its distances can differ from the network floor. This timing check excludes truck loading, roller inertia and parcel interaction. Use the machine test to model those roller forces and try a separate network scenario.</p>'+
        (v?'<h3>Try a slower hub</h3><p>Reduce the average transfer speed across '+esc(pair.hub)+' to fit the illustrated ramps. Recompute all queues and schedules, then check this parcel again. You can restore the previous run.</p>'+
          btn('daFit','Rerun '+esc(pair.hub)+' at '+v.toFixed(3)+' m/s','dark'):'')+
        btn('daMachine','Open roller conveyor test ↗'),true);
      if(v)on('daFit',()=>attempt(()=>{
        if(numeric('daSpeed')!==limits.speed||numeric('daAccel')!==limits.accel||numeric('daGrip')!==limits.mu)throw Error('Check travel times again to apply the new limits first.');
        fit(v);
      }));
      on('daCheck',()=>attempt(()=>{
        const next={speed:numeric('daSpeed'),accel:numeric('daAccel'),mu:numeric('daGrip')};
        if(next.speed<.01||next.speed>10||next.accel<.01||next.accel>20||next.mu<.01||next.mu>2)throw Error('Use 0.01–10 m/s, 0.01–20 m/s² and grip 0.01–2.');
        Object.assign(limits,next);audit();
      }));
      on('daMachine',()=>{close();$('machineTab').click();});
    }
    on('rcLimits',audit);
    function selectClip(){
      clip=ShiftDock.create(sideFor());screen();
      localTime=new Intl.DateTimeFormat('en-GB',{timeZone:hub(pair.hub).zone,hourCycle:'h23',
        hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3});
    }
    function tick(now){
      ticket=null;
      if(!active||isGeo||document.hidden||$('modal').open){halt();return;}
      const dt=last==null?0:Math.max(0,Math.min(80,now-last));last=now;
      if(seek){
        seek.elapsed+=dt;
        const t=Math.min(1,seek.elapsed/seek.duration);
        at=clip.guide.toTime(seek.from+(seek.to-seek.from)*t*t*(3-2*t));
        if(t>=1){
          step=seek.index;at=clip.marks[step];halt();draw();return;
        }
      }else if(playing){
        if($('rcRate').value==='guide'){
          part+=dt;at=clip.guide.toTime(part);
        }else{
          part+=dt*Number($('rcRate').value);at=Math.min(clip.end,clip.start+Math.round(part));
        }
        if(at>=clip.end){
          halt();step=3;draw();return;
        }
      }else return;
      sample();ticket=requestAnimationFrame(tick);
    }
    function jump(index,before=at){
      halt();
      const dest=clip.marks[index],from=clip.guide.toPosition(before),to=clip.guide.toPosition(dest);
      if(reduced||Math.abs(to-from)<80||!active||isGeo){
        at=dest;step=index;halt();draw();return;
      }
      // A manual seek follows the same reversible trajectory as playback.
      step=-1;at=clip.guide.toTime(from);
      seek={from,to,index,elapsed:0,duration:Math.min(1800,Math.max(240,Math.abs(to-from)*.16))};
      draw();ticket=requestAnimationFrame(tick);
    }
    function switchSide(after){
      if(after===variant)return;
      const elapsed=at-clip.start,index=step;
      halt();variant=after;selectClip();
      const sameElapsed=Math.min(clip.end,clip.start+Math.max(0,elapsed));
      if(index>=0)jump(index,sameElapsed);
      else {at=sameElapsed;halt();draw();}
    }
    function play(){
      if(playing){halt();sample();return;}
      halt();
      if(step===2||at>=clip.end)at=clip.start;
      step=-1;playing=true;part=$('rcRate').value==='guide'?clip.guide.toPosition(at):at-clip.start;
      draw();txt('rcPlay','Pause');ticket=requestAnimationFrame(tick);
    }
    on('rcPlay',play);
    on('rcRewind',()=>{halt();step=0;at=clip.start;halt();draw();});
    $('rcScrub').oninput=()=>{
      halt();step=-1;at=clip.guide.toTime(Number($('rcScrub').value));halt();draw();
    };
    change('rcRate',()=>{
      part=$('rcRate').value==='guide'?clip.guide.toPosition(at):at-clip.start;last=null;
    });
    window.addEventListener('blur',()=>{if(playing||seek)halt();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&(playing||seek))halt();});

    function camera(next){
      for(const k of cameras)press('rc'+k,k===next);
      visual.view(next.toLowerCase());draw();
    }
    function mapView(value){
      if(value)halt();
      isGeo=value;show('rcLocation',!value);
      for(const k of ['rcGeography','rcHubSelect'])show(k,isGeo);
      for(const k of ['rcCam','rcHubCanvas','rcEvidence'])show(k,!isGeo);
      show('rcGlobeCanvas',isGeo&&coords.length>0);show('rcNoMap',isGeo&&!coords.length);
      show('rcOut',!isGeo||coords.length>0);show('rcIn',!isGeo||coords.length>0);
      press('rcHubView',!isGeo);press('rcGlobeView',isGeo);draw();if(!isGeo)visual.refresh();
    }
    function drawGeo(){
      const h=get(plan.result.hubs,picked);
      if(!h)return;
      if(coords.length){
        geo??=ShiftGlobe.create($('rcGlobeCanvas'));
        geo.draw({hubs:coords,legs:plan.result.legs.filter(t=>!t.cancelled).map(t=>({id:t.id,from:t.from,to:t.to,volume:t.loaded})),
          selected:picked,disrupted:up.delay?up.id:null,onPick:id=>{picked=id;$('rcHubSelect').value=id;drawGeo();}});
      }else{
        html('rcNoMap','<p>Locations are unknown. Showing modeled hub counts. Add coordinates in Open data to plot routes.</p>'+
          table(['Hub','Intake','Handed off','No connection'],plan.result.hubs.map(x=>[esc(x.id),num(x.arrivals),num(x.handed),num(x.noConnection)])));
      }
      const n=hub(picked);txt('rcLocation',net.hubs.length+' hubs · '+plan.result.legs.filter(t=>!t.cancelled).length+' departures');
      txt('rcPlace',n.name+' · '+picked);
      html('rcHubStats',[['Arrivals',h.arrivals],['Handled',h.handed],['Loaded',h.loaded],['Stranded',h.noConnection]].map(([k,v])=>'<div>'+k+'<b>'+num(v)+'</b></div>').join(''));
      txt('rcGeoNote',plan.label+' · '+n.zone+' · '+num(h.closed+h.refused+h.unfinished)+' closed, refused or unfinished. Each transfer counts at its hub.');
      disable('rcInspect',!h.arrivals||h.arrivals===h.closed);
    }
    function pickParcel(id){
      halt();pair=A.explain(report,plan.id,id);
      step=2;variant=pair.before.p.status==='onTime'&&pair.after.p.status!=='onTime';
      selectClip();at=clip.marks[step];halt();draw();
    }
    function choose(id){
      plan=get(report.plans,id);
      const best=plan.id===report.best.id;
      const trip=get(plan.result.legs,plan.relief||line.id);
      txt('rcLane',line.from+' → '+line.to+'  ·  '+clock(net,trip.departMs,line.from).slice(0,5)+' local  ·  '+num(trip.loaded)+' / '+num(trip.capacity)+' slots');
      const pickedForGoal=goal&&plan.id===goal.selected.id;
      txt('rcCall',pickedForGoal?(goal.met?'Target met · ':'Closest plan · ')+goal.selected.label:best?'Best of four · '+plan.label:plan.eligible?'Review · '+plan.label:'Outside limits · '+plan.label);
      show('rcGoalBand',!!goal);
      if(goal){
        txt('rcGoalText',goal.percent+'% target · '+num(goal.required)+' required · '+(plan.onTime>=goal.required?num(plan.onTime)+' on time':num(goal.required-plan.onTime)+' short')+(plan.eligible?'':' · Outside limits'));
        $('rcGoalText').classList.toggle('bad',!plan.eligible||plan.onTime<goal.required);
      }
      txt('rcNet',sign(plan.net));txt('rcNetLabel',plan.net===0?'change in on-time parcels':plan.net>0?'more on time':'fewer on time');
      html('rcCounts','<span>'+num(plan.before)+' → '+num(plan.onTime)+' on time</span><span>'+num(plan.offered)+' total</span>');
      const size=x=>100*x/plan.offered;
      html('rcBars','<i style="width:'+size(plan.before-plan.lost)+'%"></i><i style="width:'+size(plan.gained)+'%"></i><i style="width:'+size(plan.lost)+'%"></i>');
      txt('rcRisk',num(plan.gained)+' recovered · '+num(plan.lost)+' newly missed · '+num(plan.missed)+' total misses');
      html('rcPlans',report.plans.map(p=>'<button class="rcGrid" id="rcPlan-'+p.id+'" aria-pressed="'+(id===p.id)+'"><span><i></i>'+esc(p.label)+(p.id===report.best.id?' <em>Best</em>':!p.eligible?' <em class="blocked">Limit</em>':'')+'</span><span>'+num(p.onTime)+'</span><span>'+cash(p.cost)+'</span></button>').join(''));
      report.plans.forEach(p=>on('rcPlan-'+p.id,()=>attempt(()=>choose(p.id))));
      txt('rcPolicy',!plan.eligible?plan.flags.join(' · '):'Budget '+cash(o.budget)+' · '+num(o.maxLost)+' new misses allowed · '+cash(o.missCost)+' per avoided miss');
      $('rcPolicy').classList.toggle('bad',!plan.eligible);
      txt('rcValue',cash(plan.value));$('rcValue').classList.toggle('bad',plan.value<0);
      txt('rcServiceNote',plan.label+' compared with the original schedule. Each parcel counts once.');
      const rows=plan.services.slice().sort((a,b)=>(b.lost+b.gained)-(a.lost+a.gained)||b.offered-a.offered).slice(0,5);
      renderServices(rows,'rcServices');
      txt('rcTotals',num(plan.late)+' late · '+num(plan.stranded)+' stranded · '+num(plan.refused)+' refused · '+num(plan.closed)+' closed · '+num(plan.unfinished)+' unfinished');
      pickParcel();

    }
    function renderServices(rows,target){
      html(target,table(['Service','Route','Parcels','On time before','On time after','Recovered','New misses',''],rows.map((s,i)=>{
        const service=get(net.services,s.id);
        return [esc(s.id),esc(service.route.join(' → ')),num(s.offered),num(s.before),num(s.onTime),'<span class="good">'+num(s.gained)+'</span>',
          '<span class="'+(s.lost?'bad':'')+'">'+num(s.lost)+'</span>',control(target+'Row'+i,'Inspect ↗')];
      })));
      rows.forEach((s,i)=>on(target+'Row'+i,()=>lookup(s.id,s.lost?'loss':s.gained?'gain':'all')));
    }
    function journey(id){
      const path=pair.id===id?pair:A.explain(report,plan.id,id);
      const {before:b,after:a}=path;
      const events={inbound:'At hub',intake:'Inducted',ready:'Ready',booked:'Loading closed',depart:'Departed',land:'Arrived',full:'No capacity',...state};
      const render=x=>'<h3>'+esc(x===b?'Original timetable':plan.label)+'</h3><div class="tip '+(x.p.status==='onTime'?'':'warn')+'">'+esc(x.decision)+'<br>'+esc(x.facts[3])+'</div>'+
        table(['Hub','Event','Local time'],x.p.trace.map(t=>[esc(t.hub),esc((events[t.event]||t.event)+(t.leg?' · '+t.leg:'')),esc(labelTime(t.at,t.hub))]));
      dialog('Parcel '+ref(id)+' · '+path.service,
        wrap(control('rcLookupBack','← Find another')+control('rcSee','Inspect in 3D','dark'))+
        '<p>'+esc(path.route.join(' → '))+' · Promise '+esc(labelTime(b.p.due,path.route.at(-1)))+'</p>'+
        '<div class="rcPair">'+renderWrap(b)+renderWrap(a)+'</div><p class="fine">Handoffs are simulated. Each time is shown in the event hub’s zone. A route can cross midnight.</p>',true);
      function renderWrap(x){return '<div>'+render(x)+'</div>';}
      on('rcLookupBack',()=>lookup(path.service));
      on('rcSee',()=>{close();pickParcel(id);mapView(false);camera('Gate');window.scrollTo(0,0);});
    }
    function lookup(service='',filter='all'){
      dialog('Shipment outcomes','<div class="netChoice"><label>Parcel or reference<input type="search" id="rcQuery" placeholder="Search shipments"></label><label>Service<select id="rcSvc">'+
        opt('','All services',service)+net.services.map(s=>opt(s.id,s.id,service)).join('')+'</select></label>'+
        '<label>Result<select id="rcFilter">'+[['all','All parcels'],['gain','Recovered'],['loss','New misses'],['miss','Still missed'],['slower','Slower handoff']].map(([k,v])=>opt(k,v,filter)).join('')+'</select></label></div>'+
        '<div id="rcRows"></div>'+wrap(control('rcPairs','Export all outcomes ↗')),true);
      on('rcPairs',exportPairs);
      function render(page=0){
        const key=$('rcQuery').value.trim().replace(/^#/,'').toUpperCase(),s=$('rcSvc').value,f=$('rcFilter').value;
        const before=report.plans[0].result.parcels;
        const rows=plan.result.parcels.filter(p=>{
          const b=before[p.id-1],was=b.status==='onTime',is=p.status==='onTime';
          return (!s||p.service===s)&&(!key||ref(p.id).toUpperCase().includes(key))&&
            (f==='all'||f==='gain'&&!was&&is||f==='loss'&&was&&!is||f==='miss'&&!was&&!is||
            f==='slower'&&(was||b.status==='late')&&(is||p.status==='late')&&p.end>b.end);
        });
        const offset=page*12,section=rows.slice(offset,offset+12);
        html('rcRows',table(['Reference','Service','Before','After','Final hub'],section.map(p=>[control('rcFind'+p.id,ref(p.id)+' ↗'),esc(p.service),
          state[before[p.id-1].status],state[p.status],esc(p.hub)]))+
          '<div class="line"><button id="rcPrev">Previous</button><span>'+(section.length?(offset+1)+'–'+(offset+section.length)+' of '+num(rows.length):'No matches')+'</span><button id="rcNext">Next</button></div>');
        disable('rcPrev',!page);disable('rcNext',offset+12>=rows.length);
        on('rcNext',()=>render(page+1));on('rcPrev',()=>render(page-1));
        for(const p of section)on('rcFind'+p.id,()=>attempt(()=>journey(p.id)));
      }
      $('rcQuery').oninput=()=>render();change('rcSvc',()=>render());change('rcFilter',()=>render());render();
    }
    function work(title,gen,callback,back){
      dialog(title,'<p id="rcStatus" role="status">Computing the original schedule…</p><div class="bar"><i id="rcBar"></i></div><p class="fine">Close to cancel. The current analysis stays available.</p>'+control('rcReturn','← Back'));
      const token=$('rcStatus');
      on('rcReturn',back||close);
      function tick(){
        if(!$('modal').open||$('rcStatus')!==token)return;
        attempt(()=>{
          const x=gen.next();
          if(x.done){callback(x.value);return;}
          const {done,total,label}=x.value;
          txt('rcStatus',done+' of '+total+' · '+label);$('rcBar').style.width=100*done/total+'%';setTimeout(tick,0);
        });
      }
      setTimeout(tick,0);
    }
    function compare(project,options,dataset=scope(),back){
      work('Comparing four schedules',R.steps(project,options),r=>{
        close();mount(r,dataset);window.scrollTo(0,0);
      },back);
    }
    function settings(cfg=net,current=o,data=scope()){
      const pairs=ShiftStress.pairs(cfg);
      if(!pairs.length)throw Error('Recovery needs two consecutive active departures on one service.');
      const pos=Math.max(0,pairs.findIndex(x=>x.upstream===current.upstream&&x.connection===current.connection));
      const leg=id=>get(cfg.legs,id);
      const fields=[['hold','Hold · min',1,1440],['extraAfter','Extra trip after original · min',1,1440],['extraSlots','Extra trip · slots',1,100000],
        ['holdPerMinute','Holding cost · USD/min',0,1e6,.01],['extraCost','Extra trip cost · USD',0,1e6,.01],['missCost','Avoided miss · USD',0,1e6,.01],
        ['budget','Budget · USD',0,1e9,.01],['maxLost','Maximum new misses',0,100000],['protectPriority','Protect priority ≤ · −1 disables',-1,99]];
      const selected=()=>pairs[Number($('rcPair').value)];
      dialog('Edit the disruption','<p>'+esc(cfg.name)+' · Prices and capacity are assumptions. All alternatives use exactly the same shipment arrivals and promises.</p>'+
        '<div class="netChoice"><label>Feeder and connection<select id="rcPair">'+pairs.map((p,i)=>{
          const a=leg(p.upstream),b=leg(p.connection);
          return opt(i,a.from+' → '+a.to+' → '+b.to+' · '+a.id+' / '+b.id,pos);
        }).join('')+'</select></label>'+number('rcLag','Feeder delay · min',leg(pairs[pos].upstream).delay,0,43200)+'</div>'+
        '<div class="fields three">'+fields.map(([k,n,a,b,s])=>number('rc-'+k,n,current[k],a,b,s)).join('')+'</div>'+
        '<p class="fine">The hold moves the loading cutoff. A delay to a booked feeder does not reopen it. The extra trip copies the connection’s transit time, loading lead, unloading and any mass or volume limits. Net estimate equals the change in on-time handoffs times the value of one avoided miss, less operating cost.</p>'+
        btn('rcRun','Compare four schedules','dark'),true);
      change('rcPair',()=>{$('rcLag').value=leg(selected().upstream).delay;});
      on('rcRun',()=>attempt(()=>{
        const p=selected(),delay=numeric('rcLag');
        const params={...p,...Object.fromEntries(fields.map(([k])=>[k,numeric('rc-'+k)]))};
        compare({...cfg,legs:cfg.legs.map(t=>t.id===p.upstream?{...t,delay}:t)},params,data,()=>settings(cfg,current,data));
      }));
    }
    // A service commitment can call for a different action than maximizing
    // net benefit. Keep the target study separate from the four-way ranking.
    function target(){
      if(trials)return targetDialog();
      work('Testing waits with and without an extra trip',R.targetSteps(report,Math.min(20,43200-line.depart)),r=>{
        trials=r;targetDialog();
      });
    }
    function targetDialog(){
      const limit=trials.rows.length-1;
      dialog('Meet an on-time target',
        '<p><b>'+esc(up.from+' → '+up.to)+' · '+up.delay+' min delay.</b> Find the lowest additional cost that meets your target at the final hub. Compare waits of 0–'+limit+' minutes with and without '+num(o.extraSlots)+' extra slots, plus the current schedules. Your budget and service protections still apply.</p>'+
        '<div class="rcGoalEdits">'+number('rcPercent','Network target · %',percent,0,100,.01)+
        control('rcSolve','Calculate','dark')+[97,99,100].map(v=>control('rcSet'+v,v+'%','')).join('')+'</div>'+
        '<div id="rcGoalResult" aria-live="polite"></div>',true);
      function render(){
        const goal=ShiftTarget.solve(report,trials,numeric('rcPercent'));
        percent=goal.percent;
        const selected=goal.best||goal.closest,met=!!goal.best;
        const difference=selected.onTime-goal.required;
        const rate=t=>(t.onTime*100/goal.offered).toFixed(3)+'%';
        const prev=goal.frontier[goal.frontier.indexOf(selected)-1];
        const comparison=prev?' Compared with '+esc(prev.label)+', this buys '+num(selected.onTime-prev.onTime)+' additional on-time handoffs for '+cash(Math.round((selected.cost-prev.cost)*100)/100)+' more.':'';
        const alternatives=goal.frontier.filter(row=>row!==selected);
        const nearby=[selected,...alternatives.sort((a,b)=>Math.abs(a.onTime-goal.required)-Math.abs(b.onTime-goal.required)).slice(0,3)].sort((a,b)=>a.cost-b.cost);
        const valid=goal.rows.filter(t=>t.eligible).length;
        txt('error','');
        html('rcGoalResult',chips([['Required of '+num(goal.offered),num(goal.required)],['On time',num(selected.onTime)],['New misses',num(selected.lost)],['Additional cost',cash(selected.cost)]])+
          '<div class="tip '+(met?'':'warn')+'"><strong>'+(met?'Lowest qualifying cost':'Target missed by '+num(-difference))+' · '+esc(selected.label)+'</strong><br>'+
          (met?(difference===0?'Meets the target exactly.':num(difference)+' above the required count.')+comparison:'No tested plan within your limits meets the target. This option has the highest eligible on-time count.')+
          ' Net estimate '+cash(selected.value)+'.</div>'+
          table(['Nearby alternatives','On time','Rate','New misses','Cost','Target'],nearby.map(t=>[
            (selected===t?'<b>':'')+esc(t.label)+(selected===t?'</b>':''),num(t.onTime),rate(t),num(t.lost),cash(t.cost),
            t.qualifies?'<span class="good">Met</span>':num(goal.required-t.onTime)+' short']))+
          '<p class="fine">'+num(valid)+' of '+num(goal.rows.length)+' schedules within limits. Each row shown improves on the lower-cost choices. The target uses whole parcels. Rates are rounded for display. Test the selected plan against other feeder delays before using this result.</p>'+
          wrap(control('rcTrialCsv','All '+num(goal.rows.length)+' trials · CSV')+control('rcUseGoal',met?'Inspect qualifying plan →':'Inspect closest plan →','dark')));
        on('rcTrialCsv',()=>download('service-target.csv',['target_percent,required,offered,plan,hold_min,on_time,gained,lost,cost_usd,net_usd,within_limits,meets_target,selected',
          ...goal.rows.map(t=>[percent,goal.required,goal.offered,t.id,t.hold,t.onTime,t.gained,t.lost,t.cost,t.value,+t.eligible,+t.qualifies,+(t===selected)].join(','))].join('\n')+'\n'));
        on('rcUseGoal',()=>{
          const context={percent,required:goal.required,selected,met,count:goal.rows.length,limit};
          const settings={...o,hold:selected.hold||o.hold},data=scope();
          const apply=r=>{
            const p=get(r.plans,selected.id);
            if(!p.eligible||p.onTime!==selected.onTime||p.cost!==selected.cost||p.lost!==selected.lost||p.gained!==selected.gained)
              throw Error('The selected timetable did not reproduce. Run the comparison again.');
            const cache=trials,measurements=observed;
            close();mount(r,data,context);trials=cache;observed=measurements;
            window.scrollTo(0,0);
          };
          if(settings.hold===o.hold)apply(report);
          else work('Verifying the chosen timetable',R.steps(net,settings),apply,targetDialog);
        });
      }
      // Never offer an export for a target that has been edited but not evaluated.
      $('rcPercent').oninput=()=>{html('rcGoalResult','<p>Calculate to update the comparison.</p>');txt('error','');};
      $('rcPercent').onkeydown=e=>{if(e.key==='Enter')attempt(render);};
      on('rcSolve',()=>attempt(render));
      for(const v of [97,99,100])on('rcSet'+v,()=>{$('rcPercent').value=v;attempt(render);});
      render();
    }

    function sensitivity(){
      if(scenarios)return risk();
      work('Recomputing every connection',A.scenarios(report),r=>{scenarios=r;risk();});
    }
    function risk(){
      const values=scenarios.map(t=>get(t.plans,plan.id));
      const failed=values.filter(p=>!p.eligible||p.value<0);
      const worst=Math.min(...values.map(p=>p.value));
      dialog('If the feeder delay changes',
        '<p>Each row reruns all four schedules with a different delay on '+up.from+' → '+up.to+'. The last three columns track <b>'+esc(plan.label)+'</b> even when another option wins.</p>'+
        '<div class="tip '+(failed.length?'warn':'')+'">'+(failed.length?failed.length+' of '+values.length+' cases exceed a limit or have negative estimated value.':'The selected plan stays within limits with nonnegative estimated value at every tested delay.')+' Lowest estimate · '+cash(worst)+'.</div>'+
        (goal?'<p><b>'+values.filter(v=>v.onTime>=goal.required&&v.eligible).length+' of '+values.length+'</b> cases meet the '+goal.percent+'% target and stay within limits. Each needs '+num(goal.required)+' on-time handoffs.</p>':'')+
        table(['Delay','Best of four','Original','Selected','New misses','Net value'],scenarios.map((t,i)=>{
          const p=values[i];
          return [control('rcLag'+i,t.delay+' min ↗'),esc(stressName(t.best)),num(t.plans[0].onTime),num(p.onTime)+(goal&&p.onTime<goal.required?' <span class="bad">(−'+num(goal.required-p.onTime)+')</span>':''),num(p.lost),'<span class="'+(p.value<0||!p.eligible?'bad':'good')+'">'+cash(p.value)+(p.eligible?'':' · Limit')+'</span>'];
        }))+
        '<p class="fine">'+(goal?'Choose a delay to search for a new plan at that delay. Parentheses show the shortfall against your target.':'Choose a delay to make it the new scenario.')+' Each case uses a fresh reference. These cases carry no probability weights. The best action depends on which delay is known at decision time.</p>'+
        wrap(control('rcSaveStress','All cases CSV')+control('rcRiskBrief','Decision brief','dark')),true);
      scenarios.forEach((t,i)=>on('rcLag'+i,()=>{
        const project={...net,legs:net.legs.map(l=>l.id===up.id?{...l,delay:t.delay}:l)};
        if(!goal)return compare(project,o);
        const data=scope(),requested=goal.percent;
        work('Replanning at '+t.delay+' minutes',R.steps(project,o),r=>{
          work('Testing all waits at the revised delay',R.targetSteps(r,Math.min(20,43200-line.depart)),s=>{
            close();mount(r,data);trials=s;percent=requested;window.scrollTo(0,0);targetDialog();
          },risk);
        },risk);
      }));
      on('rcSaveStress',()=>download('delay-scenarios.csv',A.stressCsv(scenarios)));on('rcRiskBrief',brief);
    }
    function sweep(){
      if(holds)return boundary();
      work('Checking each additional minute',R.holdSteps(report,Math.min(20,43200-line.depart)),r=>{holds=r;boundary();});
    }
    function boundary(){
      const {rows,best}=holds,first=rows.find(t=>t.lost);
      const limit=rows.length-1,max=Math.max(...rows.map(x=>Math.abs(x.value)),1);
      dialog('How long should the connection wait?',
        '<p>Hold '+esc(line.from+' → '+line.to)+' for 0–'+limit+' minutes without adding a trip. Each minute shifts loading and departure together.</p>'+
        chips([['Best allowed hold',best.hold+' min'],['Newly on time',num(best.gained)],['New misses',num(best.lost)],['Net estimate',cash(best.value)]])+
        '<div class="rcSweep">'+rows.map(x=>'<button id="rcWait'+x.hold+'" class="'+(!x.eligible?'stop':x.value<0?'debit':'')+'" aria-label="'+x.hold+' min, '+cash(x.value)+', '+x.lost+' new misses" aria-pressed="'+(x.hold===best.hold)+'"><i style="height:'+Math.max(2,Math.abs(x.value)/max*73)+'px"></i><span>'+x.hold+'</span></button>').join('')+'</div>'+
        '<div class="fine">Bar height shows absolute net value · Green is nonnegative, gray is negative, orange exceeds a limit.</div><div id="rcWaitDetail" class="tip"></div>'+
        (first?'<p>The first new miss occurs at <b>'+first.hold+' min</b>. '+control('rcFirstLoss','Trace the affected parcel ↗')+'</p>':'<p>No previously on-time parcel misses its promise in the tested range.</p>')+
        wrap(control('rcHoldCsv','Export trials')+control('rcLoadHold','Compare this hold','dark'))+
        '<p class="fine">Choosing a hold reruns the full four-way comparison. A plan outside your limits can be inspected but cannot be exported as a dispatch proposal.</p>',true);
      function examine(t){
        rows.forEach(x=>press('rcWait'+x.hold,x===t));
        txt('rcWaitDetail',t.hold+' min · '+num(t.gained)+' gained · '+num(t.lost)+' lost · '+cash(t.cost)+' cost · '+cash(t.value)+' net'+(t.flags.length?' · '+t.flags.join(' · '):''));
        txt('rcLoadHold',t.hold?'Compare '+t.hold+' min hold':'Inspect original');
        on('rcLoadHold',()=>{if(!t.hold){choose('keep');close();}else compare(net,{...o,hold:t.hold});});
      }
      rows.forEach(t=>on('rcWait'+t.hold,()=>examine(t)));examine(best);
      if(first)on('rcFirstLoss',()=>work('Tracing a missed connection',R.steps(net,{...o,hold:first.hold}),r=>{
        const data=scope();close();mount(r,data);choose('hold');mapView(false);camera('Gate');journey(pair.id);
      },boundary));
      on('rcHoldCsv',()=>download('hold-times.csv',['hold_min,on_time,gained,lost,protected_lost,cost_usd,value_usd,within_limits',...rows.map(x=>[x.hold,x.onTime,x.gained,x.lost,x.protectedLost,x.cost,x.value,Number(x.eligible)].join(','))].join('\n')+'\n'));
    }
    function brief(){
      const trips=plan.result.legs.filter(l=>l.id===line.id||l.id===plan.relief);
      dialog('Decision brief',
        '<p>'+esc(source)+' · '+esc(up.from+' → '+up.to)+' · '+up.delay+' min late · '+esc(plan.label)+'</p>'+
        chips([['On time',num(plan.onTime)],['Recovered',num(plan.gained)],['New misses',num(plan.lost)],['Net estimate',cash(plan.value)]])+
        '<div class="tip '+(!plan.eligible||plan.value<0?'warn':'')+'">'+esc(!plan.eligible?'Outside limits · '+plan.flags.join(' · '):plan===report.best?'Best estimated value of the four configured plans. Confirm the trip and staff are available.':'The highest eligible value comes from '+report.best.label+'.')+'</div>'+
        A.goalNote(goal,plan,scenarios)+
        table(['Trip','Loaded','Loading closes','Departs'],trips.map(t=>[esc(t.id),num(t.loaded)+' / '+num(t.capacity),esc(labelTime(t.closeMs,t.from)),esc(labelTime(t.departMs,t.from))]))+
        '<p>'+num(plan.delayed)+' final handoffs are slower among parcels completed in both runs. '+num(plan.completedLosses)+' previously completed parcels no longer reach the final handoff.</p>'+
        '<p class="fine">Assumed value · '+sign(plan.net)+' × '+cash(o.missCost)+' − '+cash(plan.cost)+' = '+cash(plan.value)+'. '+(scenarios?scenarios.length+' tested delays are included.':'Run the delay test to include sensitivity results.')+'</p>'+
        wrap(control('rcWithRisk','Test other delays')+control('rcPrint','Save printable HTML','dark'))+
        btn('rcOutcomes','Shipment outcomes · CSV')+btn('rcProject','Save selected network · JSON')+
        '<p class="fine">This is an offline planning report. No trips are booked. Network JSON includes service demand. External references appear in the paired CSV only.</p>',true);
      on('rcPrint',()=>download('connection-decision.html',A.brief(report,plan.id,source,scenarios,goal)));
      on('rcOutcomes',()=>attempt(exportPairs));on('rcWithRisk',sensitivity);
      disable('rcProject',!plan.eligible);on('rcProject',()=>save('proposed-network',plan.network));
    }
    function fieldCheck(){
      dialog('Check the original schedule','<p>Use independent operating records for the original schedule. Include every anonymous reference, final status and ISO event time with a UTC offset. The example file contains simulated results.</p>'+
        '<pre>ref,status,terminal\nPS-000001,onTime,2026-02-17T09:35:00Z</pre>'+
        '<p class="fine">Allowed outcomes · onTime, late, closed, refused, unfinished, noConnection. Do not infer a failure from a missing scan.</p>'+
        btn('rcObservedTemplate','Download simulated outcomes')+
        '<label class="gap">Independent outcomes CSV<input type="file" id="rcObservedFile" accept=".csv"></label>'+
        (observed?btn('rcLastCheck','Previous comparison'):''));
      on('rcObservedTemplate',()=>attempt(()=>download('simulated-outcomes.csv',M.observedTemplate(report,refs))));
      readFile('rcObservedFile',16000000,s=>{observed=M.observed(report,refs,s);accuracy();});
      if(observed)on('rcLastCheck',accuracy);
    }
    function accuracy(){
      const s=observed.summary,err=v=>v==null?'—':A.elapsed(v);
      dialog('Original schedule vs records',chips([['Forecast on time',num(s.onTime)],['Recorded on time',num(s.observedOnTime)],['False on time',num(s.falseOnTime)],['False miss',num(s.falseMiss)]])+
        (!s.statusMismatches&&!s.maeMs?'<div class="tip warn">Exact agreement. Confirm these records were measured independently and did not come from the example download.</div>':'')+
        '<p>'+num(s.statusMismatches)+' status mismatches across '+num(s.offered)+' shipments. For '+num(s.timed)+' completed on both sides, the mean absolute handoff error is '+err(s.maeMs)+' and the 95th percentile is '+err(s.p95Ms)+'.</p>'+
        table(['Service','Forecast','Recorded','Wrong status','Mean error'],observed.services.map(x=>[esc(x.id),num(x.onTime),num(x.observedOnTime),num(x.statusMismatches),err(x.maeMs)]))+
        '<p class="fine">This measures agreement with the original timetable only. A different schedule still needs independent evaluation.</p>'+
        btn('rcExportObserved','Save matched results · CSV','dark'),true);
      on('rcExportObserved',()=>download('matched-results.csv',M.observedCsv(observed)));
    }
    const demoData=()=>({source:'Synthetic case',coords:I.hubs(),refs:null});
    function fileMenu(){
      dialog('Network and shipment data','<p>Use the synthetic case or bring a network, its anonymous arrival manifest and independent final outcomes. Processing stays local. Reloading clears browser edits.</p>'+
        '<h3>1 · Network</h3><label>Network JSON<input type="file" id="rcData" accept=".json"></label>'+
        wrap(control('rcDownload','Current network JSON')+control('rcEdit','Edit network')+control('rcPoints','Map coordinates'))+
        '<h3>2 · Replace shipment arrivals</h3><label>One row per shipment · CSV<input id="rcIntake" type="file" accept=".csv"></label>'+
        control('rcExample','Download arrival template ↗')+
        '<p class="fine">Use every service and anonymous references. Supply timestamps with Z or an explicit UTC offset. Keep real records and exported files private.</p>'+
        '<h3>3 · Check against observed outcomes</h3>'+btn('rcCheck','Compare the original schedule with records')+
        '<h3>Synthetic cases</h3>'+wrap(control('rcDemo','11-hub international','dark')+control('rcScale','100,000 parcels','')),true);
      readFile('rcData',32000000,data=>loadProject(JSON.parse(data)));
      on('rcDownload',()=>save('original-network',net));
      on('rcEdit',()=>{
        dialog('Edit carrier network','<p>Define hubs, operating windows, processing floors, services, promises and departures. Saving replaces the input and clears previous reference mappings.</p><textarea id="rcText" aria-label="Network JSON" spellcheck="false"></textarea>'+btn('rcValidate','Validate and set limits','dark'),true);
        $('rcText').value=JSON.stringify(net,null,2);
        on('rcValidate',()=>attempt(()=>loadProject(JSON.parse($('rcText').value))));
      });
      on('rcPoints',()=>{
        dialog('Hub coordinates','<p>Use one latitude and longitude pair per hub. Coordinates affect the globe only. Actual transit times come from the schedule.</p>'+
          '<textarea id="rcMapText" aria-label="Hub coordinates JSON" spellcheck="false"></textarea>'+btn('rcMapSave','Show on globe','dark'),true);
        $('rcMapText').value=JSON.stringify(net.hubs.map(h=>({id:h.id,lat:get(coords,h.id)?.lat??null,lon:get(coords,h.id)?.lon??null})),null,2);
        on('rcMapSave',()=>attempt(()=>{
          const data=JSON.parse($('rcMapText').value);
          if(!Array.isArray(data)||data.length!==net.hubs.length)throw Error('Supply every hub exactly once.');
          coords=net.hubs.map(h=>{
            const p=get(data,h.id);
            if(!Number.isFinite(p?.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180)throw Error('Check the latitude and longitude for '+h.id+'.');
            return {id:h.id,name:h.name,lat:p.lat,lon:p.lon};
          });geo?.destroy();geo=null;close();txt('rcGlobeView','Global routes');mapView(true);
        }));
      });
      on('rcExample',()=>attempt(()=>download('origin-intake.csv',M.template(net))));
      readFile('rcIntake',16000000,data=>{
        const batch=M.read(net,data);
        settings(batch.network,o,{source:'Imported arrivals',coords,refs:batch.refs});
      });
      on('rcDemo',()=>compare(I.demo(),I.settings(),demoData()));on('rcScale',large);
      on('rcCheck',fieldCheck);
    }
    function loadProject(raw){
      const cfg=N.normalize(raw);
      const matches=cfg.hubs.every(h=>I.hubs().some(l=>l.id===h.id&&l.name===h.name));
      const points=matches?I.hubs().filter(l=>get(cfg.hubs,l.id)):[];
      settings(cfg,R.defaults(),{source:'Imported network',refs:null,coords:points});
    }
    function large(){
      compare(ShiftScale,{upstream:'West10',connection:'Run20',extraSlots:2500},{source:'Synthetic scale test',refs:null,coords:[]},fileMenu);
    }
    function guide(){
      dialog('Recover a connection',
        '<h3>1 · Find the decision</h3><p>Start with a delayed feeder. Compare leaving on time, holding the next departure, adding a trip, or doing both. All four plans process the same parcels at each hub. The suggested plan has the highest positive modeled value within the selected limits. A tie at zero keeps the original schedule.</p>'+
        '<h3>2 · Inspect a parcel</h3><p>Select a row in Recovery options. Choose Track and Play path to follow one shipment. Guided shortens stationary waits. Use 1× or ½× for continuous time and drag the slider to seek. Before and After compare the same reference. Select Intake, Ready, Cutoff or Outcome to inspect a milestone. If a proposal causes a new miss, you see an affected parcel first. Full journey shows times for each local hub.</p>'+
        '<h3>3 · Check other choices</h3><p>Search each minute of holding time, test different feeder delays, or change costs and priority protection. Service target checks waits with and without an extra trip and finds the least expensive tested plan that meets your required percentage. The Best badge ranks the four configured plans by net benefit. The recommended schedule depends on the assumptions you enter. Save a printable decision brief before leaving the tab.</p>'+
        '<h3>4 · Verify at a real site</h3><p>Use Open data to load an anonymous arrival manifest and compare the original schedule with terminal events. Keep a separate day for evaluation. A better simulated plan does not establish a real-world saving.</p>'+
        '<h3>Model boundaries</h3><p>The dock uses the selected parcel’s actual simulated floor and booking events. The belt layout, bridge motion and vehicle pull-away are schematic. Loading is illustrated after the booking cutoff only when the timetable leaves a loading interval. Outcome shows the destination result while the camera stays at the transfer hub. The globe shows illustrative routes. Neither determines elapsed time. Each hub runs its own queueing model. Delivery means the final modeled hub handoff. Confirm vehicle and crew availability, physical handling, dispatch lead time, customs and last-mile performance separately.</p>'+
        btn('rcCheckNow','Check observed outcomes','dark'));
      on('rcCheckNow',fieldCheck);
    }
    on('rcHubView',()=>mapView(false));on('rcGlobeView',()=>mapView(true));
    on('rcOut',()=>{(isGeo?geo:visual)?.zoom(.81);});on('rcIn',()=>{(isGeo?geo:visual)?.zoom(1.23);});
    on('rcReset',()=>{if(isGeo)geo?.reset();else camera('Overview');});
    for(const k of cameras)on('rc'+k,()=>camera(k));
    for(let i=0;i<4;i++)on('rcM'+i,()=>jump(i));
    on('rcBefore',()=>switchSide(false));on('rcAfter',()=>switchSide(true));
    on('rcTrace',()=>journey(pair.id));on('rcParcel',()=>journey(pair.id));
    change('rcHubSelect',()=>{picked=$('rcHubSelect').value;drawGeo();geo?.focus(picked);});
    on('rcInspect',()=>attempt(()=>{
      const project=N.run(plan.network,{keepHub:picked}).hubProject;
      if(!project)throw Error('No active arrivals at this hub.');
      api.load(project);
    }));
    on('rcSettings',()=>settings());on('rcCost',()=>settings());on('rcExport',brief);
    on('rcTarget',target);on('rcGoalReview',target);
    on('rcClearGoal',()=>{goal=null;show('rcGoalBand',false);choose(plan.id);});
    on('rcFind',()=>lookup());on('rcTest',sensitivity);on('rcSearch',sweep);
    on('rcAll',()=>{
      dialog('Service impact','<p>'+esc(plan.label)+' compared with the original schedule. Select any service to see changed parcels.</p><div id="rcAllRows"></div>',true);
      renderServices(plan.services,'rcAllRows');
    });
    on('rcGuide',guide);on('rcAbout',guide);on('rcOpen',fileMenu);on('rcBench',large);
    window.addEventListener('resize',()=>{if(active){draw();if(!isGeo)visual.refresh();}});
    return {visible(on){
      active=on;
      if(!active){halt();return;}
      if(!report)mount(R.run(I.demo(),I.settings()),demoData());
      else {draw();visual.refresh();}
    }};
  }
  root.ShiftDesk=Object.freeze({create});
})(globalThis);
