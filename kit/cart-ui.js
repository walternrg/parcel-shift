(function(root){
  'use strict';
  const C=ShiftCart,R=ShiftCartReplay,K=ShiftCartCheck,F=ShiftCartField;
  const phases=['loading','outbound','unloading','turnDock','return','turnOrigin'];
  const names=['Load','Outbound','Unload','Turn','Return','Reset'];
  const edges=['start','depart','arrive','delivered','back','home','ready'];
  const views=['Overview','Follow','Origin','Dock'];
  const why={size:'Outside deck envelope',weight:'Above cart limit',return:'Empty return unavailable',
    stall:'Insufficient drive force',timeout:'Travel exceeds one day'};
  const secs=t=>(t/1000).toFixed(3)+' s';
  const setup=()=>({plan:C.example(),rows:undefined,label:'Synthetic · staffed parcel shift'});
  const totalPeople=p=>p.staff.reduce((n,x)=>n+x,0);
  const miss=(report,j)=>report.items[j].end===null||report.items[j].end>report.floor.rows[j].due;
  function create(api){
    const {$,on,change,txt,html,esc,disable,press,show,btn,number,numeric,dialog,close,num,time,span,sign,download,readFile,attempt,makeClock}=api;
    const scene=ShiftCartScene.create($('ctWorld'));
    let active=false,playing=false,source,result,index,side='base',now=0,camera='Follow',lastTrip='',timing='',firstMiss=null;
    const current=()=>result[side],end=()=>index.base.end;
    const clock=makeClock('ctRate',()=>active&&playing,dt=>{
      now=Math.min(now+dt,end());if(now===end())playing=false;paint();
    });
    const pause=()=>{playing=false;clock(true);txt('ctPlay',index&&now===end()?'Replay':'▶ Play');};
    function seek(t){pause();now=Math.max(0,Math.min(end(),Math.round(t)));paint();}
    function view(v){camera=v;scene.view(v.toLowerCase());for(const k of views)press('ct'+k,v===k);}
    function center(){ $('ctWorld').scrollIntoView?.({block:'center'}); }
    function timeline(f){
      const r=current(),trips=r.trips,k=f.trip;
      let n=k;
      if(n===null){
        let l=0,h=trips.length;
        while(l<h){const m=(l+h)>>>1;if(trips[m].ready<=now)l=m+1;else h=m;}
        n=l;
      }
      const prev=n-1,next=k===null?n:n+1;
      const signature=[side,n,k,f.off].join('/');
      if(lastTrip!==signature){
        lastTrip=signature;
        disable('ctPrev',prev<0);disable('ctNext',next>=trips.length);
        on('ctPrev',()=>seek(index[side].midpoint(prev)));
        on('ctNext',()=>seek(index[side].midpoint(next)));
        show('ctPhases',k!==null);show('ctRefs',k!==null);
        txt('ctTrip',k!==null?'Trip '+num(k+1)+' of '+num(trips.length):
          f.off?'Operator break':n<trips.length?'Waiting for pickup':'No further trips');
        if(k===null){
          txt('ctTripNote',f.off?'Available from '+time(r.rest.end):n<trips.length?'Next load at '+time(trips[n].start):
            r.summary.special?'Check excluded loads below.':'All recorded movements through cutoff.');
        }else{
          const trip=trips[k];
          txt('ctTripNote',trip.mass+' kg · '+secs(trip.ready-trip.start)+' round trip'+(trip.ready>end()?' · extends past cutoff':''));
          html('ctRefs',trip.indices.map(j=>`<button class="link" id="ctRef${j}">${esc(r.items[j].ref)} ↗</button>`).join(''));
          for(const j of trip.indices)on('ctRef'+j,()=>trace(j));
          html('ctPhases',names.map((label,i)=>`<button id="ctSeg${i}"><b>${label}</b><span>${((trip[edges[i+1]]-trip[edges[i]])/1000).toFixed(1)} s</span></button>`).join(''));
          phases.forEach((_,i)=>{
            const from=trip[edges[i]],to=trip[edges[i+1]];
            disable('ctSeg'+i,from>end());on('ctSeg'+i,()=>seek((from+Math.min(to,end()))/2));
          });
        }
      }
      if(k!==null)phases.forEach((p,i)=>press('ctSeg'+i,p===f.phase));
    }
    function paint(){
      const r=current(),f=index[side].sample(now);
      scene.draw(f);
      txt('ctBadge',(f.off?'Operator break':f.phase==='waiting'?'Waiting':names[phases.indexOf(f.phase)])+'  ·  '+f.x.toFixed(1)+' / '+r.plan.distance+' m');
      txt('ctTime',time(now));
      txt('ctPlay',playing?'Ⅱ Pause':now===end()?'Replay':'▶ Play');
      txt('ctKg',f.payload+' kg');txt('ctVelocity',Math.abs(f.v).toFixed(2)+' m/s');
      txt('ctForceKind',f.force*f.v<0?'Braking':'Push');txt('ctForce',Math.abs(f.force).toFixed(1)+' N');
      txt('ctDone',num(f.completed));
      txt('ctBacklog',num(f.waiting)+' / '+r.plan.spaces+' staged · '+f.held+' dispatch positions held');
      txt('ctOutside',num(f.upstream)+' upstream');
      $('ctSeek').value=now;$('ctSeek').setAttribute('aria-valuetext',time(now));
      timeline(f);
    }
    function flip(k){
      side=k;press('ctBase',k==='base');press('ctTrial',k==='trial');
      disable('ctFull',!current().summary.peakStaged);paint();
    }
    const purchase=ShiftPurchaseUI.create(api,display,center);
    const policyName=k=>source.buy?source.buy[k]:source.policy?(k==='base'?'Arrival':'Earliest due'):(k==='base'?'Current':'Trial');
    function compareView(){
      const {base:a,trial:b,gained,lost}=result,A=a.summary,B=b.summary;
      const people=totalPeople(a.floor.plan),p=a.plan,q=b.plan;
      const delta=B.onTime-A.onTime,policy=!!source.policy;
      const buy=!!source.buy;
      show('purchase',buy);
      for(const id of ['ctModes','ctChoices','ctPresets','ctDemand','ctField'])show(id,!buy);
      txt('ctTitle',buy?'Before you buy':'Dispatch to bay');
      txt('ctBuy',buy?'Back to Cart':'Before you buy');
      txt('ctEdit',buy?'Edit quote & costs':'Edit transfer');
      press('ctOrder',policy);press('ctLayout',!policy);
      txt('ctVariable',policy?'Extra time per pickup':'Trial distance');
      const route=x=>x.distance+' m · '+x.batch+' max';
      txt('ctSource',source.label+' · '+num(A.offered)+' items · '+people+' on floor + 1 cart operator');
      txt('ctBase',policy?'Arrival order':'Current · '+p.distance+' m');txt('ctTrial',policy?'Earliest due':'Trial · '+q.distance+' m');
      if(buy){
        txt('ctBase',source.buy.base+' · '+p.distance+' m');
        txt('ctTrial',source.buy.trial+' · '+q.distance+' m');
      }
      txt('ctCheck','Both checked');
      html('ctScore',`<div><small>${policyName("base")}</small>${num(A.onTime)}</div><span>→</span><div><small>${policyName("trial")}</small>${num(B.onTime)}</div><b class="${delta<0?'ctBad':''}">${sign(delta)}</b>`);
      txt('ctEffect',num(gained.length)+' newly on time · '+num(lost.length)+' newly missed. '+(B.unfinished?num(B.unfinished)+' still unfinished at cutoff.':num(B.late)+' arrived late. Every item reached the bay.'));
      $('ctEffect').classList.toggle('ctWarn',lost.length>0);
      const metrics=[
        ['One way · items per trip',r=>route(r.plan)],
        ...(policy||buy?[['Base intake time',r=>r.floor.plan.seconds[0]+' s']]:[]),
        ['Delivered late',r=>num(r.summary.late)],['Unfinished',r=>num(r.summary.unfinished)],
        ['Peak outside intake',r=>num(r.floor.summary.peakOutside)],
        ['Dispatch time held',r=>span(r.floor.stations[3].blockedMs)],
        ['Trips started',r=>num(r.trips.length)],
        ['Cart travel',(_,k)=>(index[k].sample(end()).travel/1000).toFixed(2)+' km']];
      html('ctStats',metrics.map(([name,fn])=>`<div><span>${name}</span><span>${fn(a,'base')}</span><b>${fn(b,'trial')}</b></div>`).join(''));
      const distances=policy?[0,1,3,4,5]:[3,4,5,8,12];
      html('ctPresets',distances.map(d=>`<button id="ctD${d}" aria-pressed="${d===(policy?source.extra:q.distance)}">${d} ${policy?"s":"m"}</button>`).join(''));
      distances.forEach(d=>on('ctD'+d,()=>attempt(()=>policy?compute({...source,extra:d},p,q,'trial',true,timing):
        compute(source,p,{...q,distance:d},'trial',true,timing))));
      txt('ctBreak',p.pause?'Remove break':'Test 30 min break');
      txt('ctConditions',p.spaces+' staging spaces · '+p.speed+' m/s cap · '+(p.pause?p.pause+' min off after '+time(p.breakAt*60000):'continuous coverage')+
        (timing?' · '+timing:'')+'. '+(buy?'Delivery is timed at the end of unloading. Deadline order affects upstream queues only. The cart takes staged items in order.':policy?'Earliest due adds '+source.extra+' s at intake for every item. Cart staging stays in arrival order.':
          (source.plan.priority?'Earliest due first. ':'Arrival order. ')+'Distance changes the trial only.'));
      firstMiss=null;
      b.floor.rows.forEach((r,j)=>{if(miss(b,j)&&(firstMiss===null||r.due<b.floor.rows[firstMiss].due))firstMiss=j;});
      disable('ctMiss',firstMiss===null);
      const totals=[['On time','onTime'],['Late','late'],['On the cart','riding'],['Staged','staged'],['Upstream','upstream'],['Set aside','special']];
      html('ctTotals',totals.map(([label,key])=>`<div><span>${label}</span><b>${num(A[key])} → ${num(B[key])}</b></div>`).join(''));
      const note=Object.entries(B.reasons).map(([k,v])=>num(v)+' '+why[k].toLowerCase()).join(', ');
      txt('ctFinding',(buy?source.buy.base+' → '+source.buy.trial+'. All ':policy?'Arrival order → earliest due. All ':'Current → trial. All ')+num(A.offered)+' arrivals are counted. '+
        (B.special?'Trial loads set aside remain unfinished. '+note+'. ':'')+
        'The trial reached '+num(B.peakStaged)+' staged and '+num(b.floor.summary.peakOutside)+' waiting outside intake. Held time sums delays across all dispatch positions.'+
        (a.floor.grouped?' Conveyor travel uses 5 kg groups. Cart travel uses each actual payload.':''));
    }
    function compute(data,p={},q={distance:5},k='base',keep=false,tag=''){
      const comparison=data.policy?C.order(data.plan,data.rows,{...p,...q},data.extra):C.compare(data.plan,data.rows,p,q);
      for(const r of [comparison.base,comparison.trial]){
        const c=K.check(r);if(!c.ok)throw Error(c.errors[0]);
      }
      purchase.clear();
      display(data,comparison,k,keep,tag);
    }
    function display(data,comparison,k='base',keep=false,tag=''){
      pause();lastTrip='';timing=tag;result=comparison;
      source={...data,rows:comparison.base.floor.rows};
      index={base:R.create(result.base),trial:R.create(result.trial)};
      if(!keep)now=index[k].focus;
      $('ctSeek').max=end();
      compareView();flip(k);view(camera);
    }
    function edit(){
      const p=result.base.plan,q=result.trial.plan;
      const field=(key,label,value,lo,hi,step=.001)=>number('ctF'+key,label,value,lo,hi,step);
      const both=(key,label,lo,hi,step)=>field(key,label,p[key],lo,hi,step);
      dialog('Edit the bay transfer',`<p>Keep the same shift, arrivals and deadlines. Each plan uses one additional operator and a dedicated cart with a 1.60 × 0.72 m roller deck.</p>
        ${source.policy?`<p>Compare arrival order with earliest deadlines first at every upstream queue. Both plans keep the same FIFO cart staging.</p><div class="fields three">${both('distance','Both routes (m)',3,40)}${both('batch','Maximum items',1,2,1)}${field('extra','Added pickup time (s)',source.extra,0,3600)}</div>`:`<div class="fields">${both('distance','Current route (m)',3,40)}${field('trial','Trial route (m)',q.distance,3,40)}
          ${both('batch','Current maximum items',1,2,1)}${field('batchTrial','Trial maximum items',q.batch,1,2,1)}</div>`}
        <h3>Shared operating conditions</h3>
        <div class="fields three">${both('spaces','Staging slots',2,200,1)}${both('wait','Wait for a pair (s)',0,180)}${both('capacity','Payload limit (kg)',.1,500)}
          ${both('load','Load cycle (s)',1,120)}${both('unload','Unload cycle (s)',1,120)}${both('turn','Walk around each end (s)',2,120)}</div>
        <p class="fine">Both deck positions load together. A full staging buffer holds work at dispatch. Loads that cannot move are counted separately.</p>
        <h3>Operator availability</h3>
        <div class="fields">${both('breakAt','Break start (minute)',0,source.plan.minutes,1)}${both('pause','Duration (min)',0,source.plan.minutes,1)}</div>
        <p class="fine">Zero means continuous coverage. The operator completes an active round trip before taking the entire break. This shift lasts ${source.plan.minutes} minutes.</p>
        <h3>Motion assumptions</h3>
        <div class="fields three">${both('tare','Empty cart (kg)',5,300)}${both('speed','Speed cap (m/s)',.1,2.5)}${both('accel','Acceleration cap (m/s²)',.1,3)}
          ${both('force','Push cap (N)',1,500)}${both('power','Power cap (W)',1,1000)}${both('brake','Brake cap (N)',1,500)}
          ${both('resistance','Rolling resistance',0,.15)}</div>
        <p class="fine">Illustrative limits for a level aisle. Use measured settings. The model cannot establish safe operating limits.</p>
        ${btn('ctApply','Run both routes','dark')}${btn('ctReset','Reset transfer settings')}`,true);
      on('ctApply',()=>attempt(()=>{
        const next=Object.fromEntries(Object.keys(p).map(key=>[key,numeric('ctF'+key)]));
        compute(source.policy?{...source,extra:numeric('ctFextra')}:source,next,source.policy?next:{distance:numeric('ctFtrial'),batch:numeric('ctFbatchTrial')},'base',false,next.speed===p.speed?timing:'');close();
      }));
      on('ctReset',()=>{compute({...source,policy:false,extra:0});close();});
    }
    function demand(){
      dialog('Choose a shift',`<p>Each example includes one dedicated cart operator in addition to its floor team. Switching examples or importing a manifest replaces the current inputs.</p>
        ${btn('ctDefault','Parcel cross-dock · 4 on floor','dark')}
        ${ShiftExamples.presets.filter(p=>p.id!=='parcel').map(p=>btn('ctDemo'+p.id,p.name+' · '+totalPeople(p)+' on floor')).join('')}
        <h3>Use your own floor</h3>
        <p>In Shift, set processing times, staffing and buffers. Choose Current or Trial and select <b>Test this plan</b> under the station details. This restarts the same floor with a finite outbound buffer.</p>
        ${btn('ctShift','Go to Shift planner')}
        <h3>Keep this floor and change its arrivals</h3>
        <p class="fine">Up to 100,000 anonymous rows in arrival order within ${source.plan.minutes} minutes. Enter seconds from shift start. Calculations stay in this browser.</p>
        <pre>ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
A01,0,240,12,620,380,320,0</pre>
        <label>Local arrivals CSV<input type="file" id="ctCsv" accept=".csv,text/csv"></label>${btn('ctSample','Get sample CSV')}`);
      on('ctDefault',()=>{compute(setup());close();});
      for(const p of ShiftExamples.presets)if(p.id!=='parcel')on('ctDemo'+p.id,()=>{
        compute({plan:ShiftCell.defaults(p.id),label:'Synthetic · '+p.name});close();
      });
      on('ctShift',()=>{close();$('shiftTab').click();$('shiftCell').scrollIntoView?.({block:'start'});});
      on('ctSample',()=>download('cart-shift-example.csv',ShiftInput.stringify(ShiftExamples.generate(source.plan.id,{...source.plan,volume:40}),source.plan.minutes)));
      readFile('ctCsv',16000000,data=>{
        const rows=ShiftInput.parse(data,source.plan.minutes);
        compute({...source,plan:{...source.plan,volume:rows.length},rows,label:'Imported · '+ShiftExamples.presets.find(p=>p.id===source.plan.id).name},
          result.base.plan,result.trial.plan,'base',false,timing);close();
      });
    }
    function trace(j){
      const {base,trial,gained,lost}=result;
      if(!Number.isInteger(j)||j<0||j>=base.items.length)throw Error('No exact reference match.');
      const row=base.floor.rows[j],ms=t=>t===null?'—':time(t)+'.'+String(t%1000).padStart(3,'0');
      function history(r,k){
        const item=r.items[j],released=r.floor.items[j].end,finish=r.floor.items[j].visits[2]?.finish??null;
        const trip=item.trip===null?null:r.trips[item.trip];
        const status=item.end===null?(why[item.reason]||(trip?'Still on cart':released!==null?'Still staged':'Still upstream')):
          item.end===row.due?'On deadline':secs(Math.abs(item.end-row.due))+(item.end>row.due?' late':' early');
        return `<section><h3>${policyName(k)} · ${r.plan.distance} m</h3>
          <b class="${miss(r,j)?'ctBad':'ctGood'}">${status}</b>
          <dl class="ctSteps">${[['Scan finished',finish],['Staged',item.reason?null:released],['Cart loading',trip?.start??null],['Bay handoff',item.end]].map(([label,t])=>'<dt>'+label+'</dt><dd>'+ms(t)+'</dd>').join('')}</dl>
          ${trip?btn('ctJump'+k,'View trip '+num(item.trip+1)+' ↗'):''}</section>`;
      }
      dialog('Follow a shipment',`<div class="line"><input id="ctSearch" type="text" value="${esc(row.ref)}" aria-label="Item reference"><button class="dark" id="ctFind">Find</button></div>
        <div class="line ctTraceBar"><button class="link" id="ctGains">Gained (${num(gained.length)})</button><button class="link" id="ctLosses">Lost (${num(lost.length)})</button><button class="link" id="ctLate">Next trial miss</button></div>
        <p>${row.mass} kg · ${[row.length,row.width,row.height].map(v=>Math.round(v*1000)).join(' × ')} mm<br>Arrival ${ms(row.at)} · Due <b>${ms(row.due)}</b></p>
        <div class="ctTrace">${history(base,'base')}${history(trial,'trial')}</div>
        <p class="fine">The bay handoff is complete only after unloading. A dash marks an event that did not occur by cutoff, including any bypassed stage.</p>`,true);
      const find=ref=>base.items.findIndex(x=>x.ref===ref);
      on('ctFind',()=>attempt(()=>trace(find($('ctSearch').value.trim()))));
      $('ctSearch').onkeydown=e=>{if(e.key==='Enter')$('ctFind').click();};
      for(const [id,list] of [['ctGains',gained],['ctLosses',lost]]){
        disable(id,!list.length);on(id,()=>trace(find(list[(list.indexOf(row.ref)+1)%list.length])));
      }
      disable('ctLate',firstMiss===null);
      on('ctLate',()=>{for(let n=1;n<=trial.items.length;n++){const i=(j+n)%trial.items.length;if(miss(trial,i)){trace(i);break;}}});
      for(const k of ['base','trial'])if(result[k].items[j].trip!==null)on('ctJump'+k,()=>{
        close();pause();now=index[k].midpoint(result[k].items[j].trip);flip(k);view('Follow');center();
      });
    }
    function field(){
      dialog('Check travel against real times',`<p>Use anonymous observations from one straight, level route type. Measure from motion start to rest. Exclude loading, turns and stops. Reserve independent trips marked <b>check</b> before fitting.</p>
        <pre>distance_m,payload_kg,observed_s,split
12,0,12.650,fit
12,40,12.420,check</pre>
        <p class="fine">Keep equipment, surface and operator conditions comparable. Supply 2–256 rows with at least one per split. Only the speed cap changes. All other assumptions stay fixed.</p>
        <label>Observed trips CSV<input type="file" id="ctObservations" accept=".csv,text/csv"></label>
        <div class="line ctFieldBar"><button id="ctExample">Try synthetic observations</button><button id="ctFileExample">CSV template ↓</button></div>
        <div id="ctErrors"></div>`,true);
      function fit(csv,demo){
        html('ctErrors','');txt('error','');
        const x=F.analyze(csv,result.base.plan);
        const signed=v=>(v>0?'+':'')+secs(v);
        const measure=(label,run)=>`<section><h3>${label} · ${run.speed} m/s</h3>
          <dl class="ctSteps"><dt>Fit error</dt><dd>${secs(run.fit.maeMs)}</dd><dt>Check error</dt><dd>${secs(run.check.maeMs)}</dd>
          <dt>Check bias</dt><dd>${signed(run.check.biasMs)}</dd><dt>Worst check</dt><dd>${secs(run.check.worstMs)}</dd><dt>Worst CSV line</dt><dd>${run.check.worstLine}</dd></dl></section>`;
        html('ctErrors',`<p><b>${demo?'Synthetic example':'Local observations'}</b> · ${x.entered.fit.n} fit · ${x.entered.check.n} held out</p>
          <div class="ctTrace">${measure('Entered',x.entered)}${measure('Fitted',x.fitted)}</div>
          <p>Mean absolute error on held-out trips ${x.checkGainMs===0?'was unchanged.':(x.checkGainMs>0?'fell':'rose')+' by '+secs(Math.abs(x.checkGainMs))+'.'} ${x.ties>1?x.ties+' speed caps tied on the fitting rows.':''}</p>
          <p class="fine">Positive bias means predicted trips took longer. A fitted cap approximates travel time. A small sample cannot validate staffing, shift results or safe workloads.</p>
          ${x.checkGainMs>0?btn('ctUseFit','Test fitted cap on both routes','dark'):''}${btn('ctSaveFit','Save timing comparison')}`);
        if(x.checkGainMs>0)on('ctUseFit',()=>attempt(()=>{
          const speed=x.fitted.speed;
          compute(source,{...result.base.plan,speed},{...result.trial.plan,speed},side,true,demo?'synthetic timing fit':'local timing fit');close();
        }));
        on('ctSaveFit',()=>download('cart-fit.json',JSON.stringify({synthetic:demo,measurements:x},null,2)));
      }
      on('ctExample',()=>attempt(()=>fit(F.example(),true)));
      on('ctFileExample',()=>download('cart-observations.csv',F.example()));
      readFile('ctObservations',32768,data=>fit(data,false));
    }
    function save(){
      dialog('Save transfer results',`<p>Summaries omit individual references. Keep arrival lists and detailed results private.</p>
        ${source.buy?btn('pcSave','All plans & costs · JSON','dark'):''}${btn('ctSaveSummary','Summary · JSON','dark')}${btn('ctChanges','All deadlines · CSV')}${btn('ctManifest','Arrivals · CSV')}
        ${btn('ctPlan','Current floor settings · JSON')}${btn('ctTrialPlan','Trial floor settings · JSON')}${btn('ctSettings','Current cart settings · JSON')}${btn('ctOther','Trial cart settings · JSON')}${btn('ctFullReport','Both complete ledgers · JSON')}`);
      const json=(file,obj)=>download('cart-'+file+'.json',JSON.stringify(obj));
      if(source.buy)on('pcSave',()=>download('purchase-summary.json',JSON.stringify({...purchase.summary(),demand:source.label},null,2)));
      on('ctSaveSummary',()=>json('summary',{version:1,demand:source.label,timing,staff:totalPeople(source.plan)+1,
        comparison:source.buy|| (source.policy?'queue':'routes'),current:{plan:result.base.plan,floor:result.base.floor.plan,summary:result.base.summary},
        trial:{plan:result.trial.plan,floor:result.trial.floor.plan,summary:result.trial.summary},
        gained:result.gained.length,lost:result.lost.length}));
      on('ctChanges',()=>download('cart-changes.csv',C.changes(result)));
      on('ctManifest',()=>download('cart-arrivals.csv',ShiftInput.stringify(source.rows,source.plan.minutes)));
      on('ctPlan',()=>json('floor',result.base.floor.plan));on('ctTrialPlan',()=>json('floor-trial',result.trial.floor.plan));on('ctSettings',()=>json('current',result.base.plan));on('ctOther',()=>json('trial',result.trial.plan));
      on('ctFullReport',()=>attempt(()=>json('report',result)));
    }
    function help(){
      dialog('Count the last transfer',`<p>Use the same arrivals, shift team and individual promises on two dedicated cart routes. The example has one receiver, a powered transfer, one exception handler, two dispatch workers and one cart operator. Both routes include the 18-minute dispatch stop.</p>
        <h3>Test one route without moving the bay</h3><p>Compare queue order uses the trial route for both runs. The trial serves the earliest known deadline in each available upstream queue, including outside intake. The cart still takes the next staged load. Add time for finding the right item at intake. This assumes the other queues are accessible. Check new misses and peak outside intake along with the headline total.</p>
        <h3>Follow the work</h3><p>Choose Follow and Play at 1×, or pick any phase of a trip. Switch Current and Trial to compare the same instant. Outbound and return motion start and finish at rest. The operator walks around the cart at both ends. Higher speeds skip visible frames.</p>
        <h3>Read the queue</h3><p>Finished scans wait at dispatch if all staging slots are full. This can delay the entire floor. The cart takes the first available item and can wait for a second. Only adjacent items that fit together can pair. A shipment counts as on time when unloading ends by its deadline.</p>
        <h3>Account for every item</h3><p>Items exceeding 1.56 × 0.72 × 0.80 m or the weight limit, or failing the motion test, remain unresolved. Each paired item can be up to 0.78 m long. Separate space for rejected loads and waiting outside intake is unbounded. A replay shows one cart and its current cargo. The checker reconciles times, item custody and space.</p>
        <h3>Make the comparison local</h3><p>In Shift, choose your operation, import anonymous arrivals, then select Test this plan. Use Check real times to compare model predictions with travel observations kept separate from fitting. This is a planning model. Check actual staffing, aisle conflicts, handling, surface and equipment at your facility.</p>`,true);
    }
    on('ctPlay',()=>{if(now===end())now=0;playing=!playing;clock(true);paint();});
    on('ctStart',()=>seek(0));on('ctFinish',()=>seek(end()));on('ctFull',()=>seek(current().summary.peakAt));
    on('ctBase',()=>flip('base'));on('ctTrial',()=>flip('trial'));
    $('ctSeek').oninput=()=>seek(Number($('ctSeek').value));
    for(const k of views)on('ct'+k,()=>view(k));
    on('ctPlus',()=>scene.zoom(1.2));on('ctMinus',()=>scene.zoom(1/1.2));
    $('ctWorld').addEventListener('keyup',e=>{if(e.key==='Home')view('Overview');});
    function buyDemo(risk=false){
      const data=setup(),cart={...C.defaults,distance:12,breakAt:240,pause:30};
      purchase.opening({...data,syntheticDemo:true,before:{data,p:cart,q:{distance:5}}},{plan:data.plan,cart,offer:{kind:'handling',target:1.25},queue:{extra:3},cost:risk?{space:170}:undefined});
    }
    on('ctBuy',()=>attempt(()=>{
      if(source.buy){
        const {data,p,q,side,tag}=source.before;
        compute(data,p,q,side,false,tag);
      }else{
        const {floor,plan:cart}=current();
        const distance=cart.distance!==result.trial.plan.distance?result.trial.plan.distance:undefined;
        const before={data:source,p:result.base.plan,q:result.trial.plan,side,tag:timing};
        purchase.opening({label:source.label,plan:floor.plan,before},{plan:floor.plan,rows:floor.rows,cart,offer:{distance}});
      }
    }));
    on('ctEdit',()=>source.buy?purchase.edit():edit());on('ctDemand',demand);on('ctField',field);
    on('ctHelp',()=>source.buy?purchase.explain():help());on('ctExplain',help);on('ctExport',save);
    on('ctMiss',()=>trace(firstMiss));
    on('ctTrace',()=>trace(Math.max(0,result.base.items.findIndex(x=>x.ref===(result.lost[0]||result.gained[0])))));
    on('ctOrder',()=>attempt(()=>{
      if(source.policy)return;
      compute({...source,policy:true,extra:0,previous:result.base.plan},result.trial.plan,result.trial.plan,'base',true,timing);
    }));
    on('ctLayout',()=>attempt(()=>{
      if(!source.policy)return;
      const p=result.base.plan,old=source.previous;
      compute({...source,policy:false,extra:0},{...p,distance:old?.distance??12,batch:old?.batch??p.batch},p,'base',true,timing);
    }));
    on('ctBreak',()=>attempt(()=>{
      const pause=result.base.plan.pause?0:30,breakAt=pause?Math.min(Math.floor(source.plan.minutes/2),source.plan.minutes-pause):0;
      compute(source,{...result.base.plan,breakAt,pause},{...result.trial.plan,breakAt,pause},side,true,timing);
    }));
    return {visible(value,input){
      active=value;
      if(!active){pause();return;}
      if(input?.preset==='appointment'){buyDemo(true);purchase.appointment();return;}
      if(input?.preset==='continuity'){buyDemo(true);purchase.continuity(true);return;}
      if(input?.preset==='search'){buyDemo(true);purchase.search(true);return;}
      if(input?.preset==='risk'){buyDemo(true);purchase.risk(true);return;}
      if(input?.preset==='backtest'){buyDemo();purchase.backtest(true);return;}
      if(input?.preset==='space'){buyDemo();purchase.space(true);return;}
      if(input?.preset==='buy'){buyDemo();return;}
      if(input?.preset==='queue'){
        const p={distance:5,breakAt:240,pause:30};
        compute({...setup(),policy:true,extra:0},p,p);
      }else if(input||!result)compute(input||setup());
      else{scene.refresh();paint();}
    }};
  }
  root.ShiftCartUI=Object.freeze({create});
})(globalThis);
