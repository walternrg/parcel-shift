// A plan is selected once. Inspecting another cell never changes the check.
(function(root){
  'use strict';
  const D=ShiftPlanSearch,I=ShiftReplayInput,R=ShiftQuoteRisk,P=ShiftPurchase;
  const rate=x=>Math.floor(x.onTime*10000/x.offered)/100+'%';
  const label={space:'Space',service:'Time',budget:'Cost',break:'Break'};
  const hm=m=>[Math.floor(m/60),m%60].map(v=>String(v).padStart(2,'0')).join(':');
  const when=d=>d.minute===null?'On stop':hm(d.minute);
  const tick=()=>new Promise(done=>setTimeout(done,0));
  function open(api,options,names,money,demo,evidence){
    const {$,on,html,txt,press,dialog,number,numeric,num,time,opt,download}=api;
    const {rows,...purchase}=options,{plan,cart,offer,cost}=purchase;
    const ceiling=offer.kind==='handling'?120:offer.kind==='intake'?3600-(purchase.queue?.extra||0):3600;
    const end=plan.minutes-plan.outage.start,stop=Math.min(end,plan.outage.duration+17);
    let settings=demo?D.example():{trial:{purchase,stop,slower:Math.round(Math.min(ceiling,offer.target+1)*1000)/1000},
      earliest:Math.max(0,cart.breakAt-60),latest:cart.breakAt,step:10,react:false,
      drift:Math.min(10,plan.outage.start,end-stop),minBps:cost.requireAll?10000:9500,budget:5000000};
    let generation=0,report;
    dialog('Find a workable plan',`<div id="psRoot"><div class="line qrNav">
      <div class="line seg"><button id="psDemo">Example</button><button id="psSetup">Set up search</button></div>
      <div class="line"><button id="psSave" class="link" hidden>Save report</button><button id="psContinuity" class="dark">Test stop recovery ↗</button></div></div><div id="psBody"></div></div>`,true);
    const anchor=$('psRoot'),live=t=>generation===t&&$('modal').open&&$('psRoot')===anchor;
    function reset(example){
      generation++;report=null;txt('error','');$('psSave').hidden=true;$('modal').scrollTop=0;
      press('psDemo',example);press('psSetup',!example);return generation;
    }
    function sample(){
      reset(true);render(ShiftSearchExample,'example');
    }
    function setup(){
      reset(false);
      const s=settings,t=s.trial,c=t.purchase.cost,last=plan.minutes-cart.pause;
      if(!cart.pause){
        html('psBody','<p>This search moves an existing break. Set a break duration in Cart and reopen the purchase comparison.</p>');
        return;
      }
      html('psBody',`<h3>Search the open layout</h3>
        <p>${plan.minutes} min shift · ${cart.distance} m current route · ${offer.distance} m alternative · ${money(cost.price)} equipment quote for ${offer.kind} at ${offer.target} s. Close to edit the quote, route and work order.</p>
        <div class="fields">
        ${number('psFloor','On time each shift (%)',s.minBps/100,.01,100,.01)}
        ${number('psSpace','Outside spaces',c.space,0,100000)}
        ${number('psBudget','Setup budget ($)',s.budget/100,0,1e9,.01)}
        ${number('psEarly','First request (min)',s.earliest,0,last)}
        ${number('psLate','Last request (min)',s.latest,0,last)}
        ${number('psStep','Spacing (min)',s.step,1,1440)}
        ${number('psDrift','Stop timing ± (min)',s.drift,0,end)}
        ${number('psStop','Longer stop (min)',t.stop,plan.outage.duration,end)}
        ${number('psSlow','Slower task (s)',t.slower,offer.target,ceiling,.001)}
        </div>
        <p>The ${cart.pause}-minute cart break is scheduled for minute ${cart.breakAt}. Use up to 13 grid times. The scheduled request is also included if inside the window. The usual ${plan.outage.station} stop starts at minute ${plan.outage.start} and lasts ${plan.outage.duration} min.</p>
        <label>Allowed break requests<select id="psReact">${opt('no','Fixed times only',s.react?'yes':'no')}${opt('yes','Also test a request when the station stops',s.react?'yes':'no')}</select></label>
        <p class="fine">Only include the stop rule if operators can see the stop as it happens and can move the break. Otherwise use fixed times. Requests can be delayed by an active trip. All times are elapsed from shift start.</p>
        <div class="line psActions"><button id="psNow" class="dark">Search this shift</button><button id="psSynthetic">Test synthetic shifts</button><button class="link" id="psExport">Save settings</button></div>
        <h3>Check separate days of arrivals</h3>
        <p>Choose one CSV for selection and a different one for the optional check. Use distinct anonymous shift codes and ordered arrivals. Files stay on this device. Each allows 24 shifts, 100,000 arrivals per shift and 250,000 in total.</p>
        <pre>${I.manifestHeader}
D1,A01,0,600,8,620,400,320,0</pre>
        <div class="psFiles"><label>Selection<input id="psFirst" type="file" accept=".csv,text/csv"></label>
        <label>Independent check<input id="psSecond" type="file" accept=".csv,text/csv"></label></div>
        <button id="psFiles" class="wide dark">Search local shifts</button>`);
      $('psFloor').disabled=!!cost.requireAll;
      function apply(action){
        try{
          function cents(id,max){
            const v=numeric(id),x=Math.round(v*100);
            if(x/100!==v||v<0||v>max)throw Error('Use a valid percentage and budget with up to two decimals.');
            return x;
          }
          const space=numeric('psSpace');
          if(space>100000)throw Error('Use at most 100,000 spaces.');
          settings=D.normalize({trial:{purchase:{...purchase,cost:{...cost,space}},slower:numeric('psSlow'),stop:numeric('psStop')},
            earliest:numeric('psEarly'),latest:numeric('psLate'),step:numeric('psStep'),react:$('psReact').value==='yes',
            drift:numeric('psDrift'),minBps:cents('psFloor',100),budget:cents('psBudget',1e9)});
          txt('error','');return action();
        }catch(err){txt('error',err.message);}
      }
      on('psNow',()=>apply(()=>compute('open',settings)));
      on('psSynthetic',()=>apply(()=>compute('synthetic',settings)));
      on('psExport',()=>apply(()=>download('plan-settings.json',JSON.stringify(settings,null,2))));
      on('psFiles',()=>apply(()=>{
        const a=$('psFirst').files?.[0],b=$('psSecond').files?.[0];
        if(!a)throw Error('Choose a selection manifest.');
        return compute('files',settings,b?[a,b]:[a]);
      }));
    }
    async function compute(mode,s,files){
      const token=reset(mode==='example');
      html('psBody','<div class="qrProgress"><strong id="psStatus" aria-live="polite">Preparing shifts…</strong><progress></progress><p>Checking a full shift at a time. Large studies can take several minutes.</p><button id="psCancel">Cancel search</button></div>');
      on('psCancel',setup);
      try{
        let batches;
        if(files){
          const parsed=[];
          for(const f of files){
            if(f.size>48000003)throw Error('Limit each CSV to 48 MB.');
            let source;
            try{source=await f.text();}catch{throw Error('Could not read the manifest.');}
            if(!live(token))return;
            parsed.push(I.manifest(source,plan.minutes));
          }
          batches=R.batches(...parsed);
        }else if(mode==='open')batches=[[{rows}]];
        else batches=D.samples().map(list=>list.slice(0,Math.floor(250000/s.trial.purchase.plan.volume)));
        const g=D.study(s,...batches);
        for(;;){
          await tick();if(!live(token))return;
          const x=g.next();
          if(x.done){render(x.value,mode);return;}
          const {phase,shift,shifts,checks}=x.value;
          txt('psStatus',(phase==='search'?'Selecting a plan':phase==='compare'?'Replaying the original break':phase==='boundary'?'Testing break window boundaries':'Checking the fixed plan')+' · Shift '+shift+' of '+shifts+' · '+num(checks)+' simulations in this phase');
        }
      }catch(err){
        if(!live(token))return;
        setup();txt('error',err.message);
      }
    }
    function render(r,mode){
      const {settings:s,selection:a,conditions,repeat:b}=r,p=s.trial.purchase,c=p.cost;
      const list=a.designs,d=list[r.best],check=b?.designs[0],m=check||d;
      const source=r.source==='synthetic'?'Synthetic shifts':mode==='open'?'Open shift':'Local arrivals';
      const history=r.source==='synthetic'?'No site measurements':evidence==='mismatch'?'Baseline outside recorded limits':
        evidence==='incomplete'?'Incomplete baseline evidence':evidence==='within'?'Baseline within previous sample limits':'No baseline check';
      const title={'no-fit':'No plan meets every limit',failed:'Selected plan failed the separate check',
        sensitive:'The plan fails at the break window boundary',
        unchecked:'Candidate found · Separate check needed',passed:'Passed all '+b?.shifts+' additional shifts'}[r.status];
      const firstFixed=list[a.qualified.find(i=>list[i].minute!==null)];
      function action(x){
        const y=P.scenario(p,x.id),route=y.cart.distance===p.cart.distance?'Current '+p.cart.distance+' m route':
          'Route changes from '+p.cart.distance+' m to '+y.cart.distance+' m';
        return route+' · '+(y.plan.priority?'Deadline order':'Arrival order')+' · '+
          (['equipment','both','dueEquipment','dueBoth'].includes(x.id)?'New equipment':'Existing equipment');
      }
      function rule(x){
        return x.minute===null?'The rule requests the '+p.cart.pause+' min break when '+p.plan.outage.station+' stops between '+hm(s.earliest)+' and '+hm(s.latest)+'. Otherwise the request is at '+hm(s.latest)+'.':
          'The plan requests the '+p.cart.pause+' min cart break at '+hm(x.minute)+'.';
      }
      const stat=(key,value)=>`<div><small>${key}</small><strong>${value}</strong></div>`;
      const head=`<section class="psHead ${r.status==='failed'||r.status==='sensitive'||!d?'psWarn':''}">
        <small>${source} · ${history} · ${a.qualified.length} of ${list.length} plans passed screening</small>
        <h3>${title}</h3>${d?`<strong>${action(d)}</strong><div>${rule(d)}</div>`:'<div>Select a cell below to see which limit was exceeded.</div>'}
        </section>`;
      const metrics=m?`<div class="psStats">
        ${stat('Lowest on time · '+(b?'main check':'screen'),rate(m.low)+' / '+s.minBps/100+'%')}
        ${stat('Peak waiting · '+(b?'main check':'screen'),num(m.high.peak)+' / '+num(c.space))}
        ${stat('Setup · limit '+money(s.budget),money(d.upfront))}
        ${stat('Staffing','Unchanged')}</div>`:'';
      function edges(e){
        if(!e)return '';
        const first=e.cases.find(x=>x.first),warning=first?
          `With a ${e.duration}-minute stop at ${hm(first.start)}, the break was requested at ${hm(first.request)}. ${first.failedShifts.length} of ${b.shifts} shifts missed a limit.`:
          'The selected rule also passed the break window boundary tests.';
        const intro=r.status==='sensitive'?`All ${b.shifts} shifts passed the main check. `:'';
        return `<section id="psEdges" class="${first?'sensitive':''}"><b>${intro}${warning}</b>
          <details ${first?'open':''}><summary>Inspect stop times at the window boundaries</summary>
          <p>Same ${b.shifts} shifts and fixed rule. The ${p.plan.outage.station} stop lasts ${e.duration} min. Equipment, if added, runs at ${e.target} s. A stop that started before the window cannot trigger the request, even if it is still in progress.</p>
          <div class="psScroll"><table><thead><tr><th>Stop starts</th><th>Request</th><th>Lowest on time</th><th>Peak</th><th>Failed shifts</th></tr></thead><tbody>
          ${e.cases.map(x=>`<tr><td>${hm(x.start)}</td><td>${hm(x.request)}</td><td>${rate(x.low)}</td><td>${num(x.high.peak)}</td><td>${x.failedShifts.length} of ${b.shifts}</td></tr>`).join('')}
          </tbody></table></div></details></section>`;
      }
      const byId=[...new Set(list.map(x=>x.id))],times=[...new Set(list.map(x=>x.minute))];
      const columns=times.includes(null)?[null,...times.filter(t=>t!==null)]:times;
      const grid=byId.map(id=>`<tr><th scope="row">${names[id]}</th>${columns.map(t=>{
        const x=list.find(y=>y.id===id&&y.minute===t),bad=x.failure?.reasons;
        const text=bad?bad.map(k=>label[k]).join('+'):x===d?'Pick':'Fits';
        const style=bad?bad.includes('space')?'space':bad.includes('service')?'time':'other':x===d?'pick':'fit';
        return `<td><button class="psCell ${style}" id="psCell${x.index}" aria-label="${names[id]}, ${when(x)}, ${text}">${text}</button></td>`;
      }).join('')}</tr>`).join('');
      const original=list.filter(x=>x.originalTime);
      const timing=original.length?original.filter(x=>!x.failure).length+' of '+original.length+' plans passed at the scheduled '+hm(p.cart.breakAt)+'.':'The scheduled request is outside the window.';
      const alternate=d?.minute===null?(firstFixed?`Best fixed time in screening · ${names[firstFixed.id]} at ${when(firstFixed)}, ${money(firstFixed.upfront)} setup. This alternative needs its own check.`:'No fixed time passed screening.'):'';
      function witness(x){
        if(!x)return '';
        const k=conditions[x.scenario],stop=k.duration?p.plan.outage.station+' stopped at '+hm(k.start)+' for '+k.duration+' min':'no stop';
        return `Shift ${x.shift} · ${stop} · ${num(x.onTime)} of ${num(x.offered)} on time (${rate(x)}) · ${num(x.late)} late · ${num(x.unfinished)} unfinished · Peak ${num(x.peak)} · Break ${time(x.actualMs)}–${time(x.endMs)}`;
      }
      function compare(t){
        if(!t)return '';
        const {scheduled:u,selected:v,gained,lost}=t,z=conditions[t.scenario];
        const top=Math.max(1,u.peak,v.peak,c.space),height=x=>100*x/top;
        const bars=x=>x.queue.series.map(n=>`<i style="height:${height(n)}%"></i>`).join('');
        const row=(x,label,cls)=>`<div class="psTrace ${cls}"><span>${label} · ${hm(x.request)}</span>
          <div aria-hidden="true">${bars(x)}<b style="bottom:${height(c.space)}%"></b></div>
          <strong>${num(x.onTime)} on time · ${num(x.peak)} peak</strong></div>`;
        return `<section id="psTiming"><b>What did moving the break change?</b>
          <p>Lowest on-time rate in the ${b?'main check':'screening sample'} · Shift ${t.shift} · ${z.duration?z.duration+' min '+p.plan.outage.station+' stop at '+hm(z.start):'No stop'}. Same arrivals, route, equipment and work order. Only the scheduled request changes.</p>
          ${row(u,'Original','original')}${row(v,'Selected','selected')}
          <div class="fine">Bars show peak waiting in each of 96 equal intervals from 00:00 to ${hm(p.plan.minutes)}. The dashed line marks ${num(c.space)} spaces.</div>
          <strong>${num(gained)} newly on time · ${num(lost)} newly missed</strong>
          <span> · One paired shift, selected for its low service rate</span></section>`;
      }
      const detail=check?`<details id="psCheck" ${check.failure?'open':''}><summary>Separate check · ${num(b.offered)} arrivals · ${b.shifts} shifts × ${conditions.length} cases</summary>
        ${check.failure?`<p>Failed shifts · ${check.failedShifts.join(', ')}. No substitution. First failure · ${witness(check.failure)}</p>`:''}
        <p>Lowest service · ${witness(check.low)}</p><p>Highest queue · ${witness(check.high)}</p>
        <p>Latest actual break start · ${time(check.last.actualMs)}. The request was at ${hm(check.last.request)}.</p>
        <div class="psScroll"><table><thead><tr><th>Stop start</th><th>Minutes</th><th>Purchased task</th><th>On time</th><th>Late</th><th>Open</th><th>Peak</th></tr></thead>
        <tbody>${check.byCase.map((y,j)=>{
          const z=conditions[j];
          return `<tr><td>${z.duration?hm(z.start):'None'}</td><td>${z.duration}</td><td>${z.target} s</td><td>${num(y.onTime)}</td><td>${num(y.late)}</td><td>${num(y.unfinished)}</td><td>${num(y.peak)}</td></tr>`;
        }).join('')}</tbody></table></div><p>Purchased task times apply only when equipment is added. Each row replays the same arrivals.</p></details>`:'';

      html('psBody',`${head}${metrics}${edges(r.edges)}
        <div class="psLead"><b>${a.shifts} screening ${a.shifts===1?'shift':'shifts'} × ${conditions.length} cases</b>
        <span>${timing}</span></div>
        <div class="psScroll" tabindex="0" aria-label="Plans by elapsed break request time"><table class="psGrid">
          <thead><tr><th scope="col">Break request →</th>${columns.map(t=>`<th scope="col">${t===null?'On stop':hm(t)}${t===p.cart.breakAt?' *':''}</th>`).join('')}</tr></thead><tbody>${grid}</tbody></table></div>
        <p class="fine">Select any cell. Space exceeds the queue limit. Time misses the on-time target. Cost exceeds setup budget. Break ends after cutoff. Times run from shift start. ${original.length?'* Scheduled request.':''}</p>
        <div id="psDetail" aria-live="polite"></div>${alternate?`<p>${alternate}</p>`:''}${compare(r.timing)}${detail}
        <details><summary>How the search works</summary>
          <p>${num(a.offered)} screening arrivals · ${num(a.checks)} screening simulations${b?' plus '+num(b.checks)+' in the separate check':''}${r.edges?', '+r.edges.checks+' at break window boundaries':''}${r.timing?' and two for the timing comparison':''}. Plans stop at their first violation during screening. The separate check runs every case with the selected plan locked. A failed check never promotes another plan. The check loses independence if you tune against it.</p>
          <p>${p.plan.outage.station} stop at minute ${p.plan.outage.start} ± ${s.drift} min for ${p.plan.outage.duration} or ${s.trial.stop} min, plus a shift without a stop. Purchased ${p.offer.kind} takes ${p.offer.target} or ${s.trial.slower} s. Duplicate simulations count once. ${p.queue?'Deadline order adds '+p.queue.extra+' s per intake, '+money(p.queue.setup)+' setup and '+money(p.queue.perShift)+' per shift.':''}</p>
          <p>Equipment costs ${money(c.price)} plus ${money(c.perShift)} per shift. The route change costs ${money(c.routeCost)}. Late and unfinished items add ${money(c.lateCost)} and ${money(c.unfinishedCost)} respectively. For each case, project the average shift cost over ${num(c.shifts)} shifts and add setup once. The lowest worst projection among plans meeting every limit wins. No probability is assigned.</p>
          <p>Break times are requests. Finish the active trip, then take the full break. The model assumes changing the schedule is permitted and free. Only use a stop rule if the station can signal it immediately. Confirm the route is physically possible. Validate times, waiting space and costs at your site before spending.</p>
          ${mode==='example'?'<button id="psAgain">Recompute the example</button>':''}</details>`);
      function inspect(x){
        const f=x.failure;
        for(const y of list)press('psCell'+y.index,y===x);
        const description=f?f.reasons[0]==='budget'?'Setup exceeds the budget by '+money(x.upfront-s.budget)+'. No shift run.':
          'First failure · '+witness(f)+' · '+(f.reasons.includes('space')?num(f.peak-c.space)+' spaces short. ':'')+
          (f.reasons.includes('service')?num(Math.ceil(f.offered*s.minBps/10000)-f.onTime)+' more on-time arrivals needed. ':'')+
          (f.reasons.includes('break')?'Break runs past cutoff.':''):
          'Passed screening · Worst projection '+money(x.worstCost)+' over '+num(c.shifts)+' shifts · Peak '+num(x.high.peak)+' · Lowest on time '+rate(x.low);
        html('psDetail',`<b>${names[x.id]} · ${when(x)} · ${money(x.upfront)} setup</b><div>${description}</div>`);
      }
      for(const x of list)on('psCell'+x.index,()=>inspect(x));
      inspect(d||list.find(x=>x.originalTime)||list[0]);
      if(mode==='example')on('psAgain',()=>compute('example',D.example()));
      report=r;$('psSave').hidden=false;
    }
    on('psContinuity',()=>{
      const example=report===ShiftSearchExample;
      generation++;
      ShiftContinuityUI.open(api,options,money,example,evidence);
    });
    on('psDemo',sample);on('psSetup',setup);
    on('psSave',()=>{if(report)download('plan-search.json',JSON.stringify(report,null,2));});
    if(demo)sample();else setup();
  }
  root.ShiftPlanUI=Object.freeze({open});
})(globalThis);
