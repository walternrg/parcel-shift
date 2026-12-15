// Inspect the locked layout and the limits of its separate replay.
(function(root){
  'use strict';
  const D=ShiftContinuity,I=ShiftReplayInput,R=ShiftQuoteRisk;
  const hm=m=>[Math.floor(m/60),m%60].map(x=>String(x).padStart(2,'0')).join(':');
  const rate=(n,total)=>Math.floor(10000*n/total)/100+'%';
  const pct=x=>rate(x.onTime,x.offered);
  const label={active:'Station still stopped',start:'Start signal only',fixed:'Fixed time'};
  const why={service:'Deadlines',space:'Outside space',break:'Break ends late',budget:'Setup budget'};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
  function open(api,options,money,demo,evidence){
    const {$,on,txt,press,html,num,time,number,numeric,dialog,opt,download}=api;
    const {plan,cart,cost,offer,rows}=options;
    const original={plan,cart,routes:[{distance:offer.distance,setup:cost.routeCost}],
      earliest:Math.max(0,cart.breakAt-60),latest:cart.breakAt,lag:0,rule:'fixed',
      stop:Math.max(1,Math.min(plan.outage.duration+17,plan.minutes-Math.max(plan.outage.start,cart.breakAt))),
      fromExceptions:0,fromStage:0,step:4,moveCost:0,minBps:cost.requireAll?10000:9500,space:cost.space,budget:5000000};
    if(cart.distance!==offer.distance)original.routes.push({distance:cart.distance,setup:0});
    let config=demo?D.example():original,token=0,worker=null,report=null,mode='';
    dialog('Test stop recovery',`<div id="cnRoot"><div class="line cnNav">
      <div class="line seg"><button id="cnExample">Example</button><button id="cnEdit">Set up test</button></div>
      <button class="link" id="cnSave" hidden>Save report</button></div><div id="cnView"></div></div>`,true);
    const anchor=$('cnRoot'),alive=t=>token===t&&$('modal').open&&$('cnRoot')===anchor;
    function stop(){
      token++;worker?.terminate();worker=null;
      report=null;$('cnSave').hidden=true;
    }
    function reset(key){
      stop();mode=key;txt('error','');$('modal').scrollTop=0;
      press('cnExample',key==='example');press('cnEdit',key==='edit');
      return token;
    }
    // A modal close can race a file read or the final worker message.
    if($('modal').removeEventListener){
      const close=()=>{
        if($('modal').open&&$('cnRoot')===anchor)return;
        $('modal').removeEventListener('close',close);
        token++;worker?.terminate();worker=null;
      };
      $('modal').addEventListener('close',close);
    }
    function example(){reset('example');show(ShiftContinuityExample);}
    function edit(){
      reset('edit');
      const s=config,p=s.plan,c=s.cart;
      if(!c.pause){
        html('cnView','<p>Set a nonzero cart break in Cart, then reopen this test. The search keeps that full break.</p>');return;
      }
      const field=(id,name,value,lo,hi,step=1)=>number('cn'+id,name,value,lo,hi,step);
      html('cnView',`<div class="cnEdit">
        <h3>Operating limits</h3>
        <p>${p.minutes} minutes · ${p.staff.reduce((a,b)=>a+b,0)} on the floor and one cart operator · ${c.pause} min break · ${p.priority?'Deadline order':'Arrival order'}. Staff and equipment stay fixed. Times run from shift start.</p>
        <div class="fields">
        ${field('Target','On time each shift (%)',s.minBps/100,.01,100,.01)}
        ${field('Space','Outside waiting places',s.space,0,100000)}
        ${field('Budget','Setup budget ($)',s.budget/100,0,1e9,.01)}</div>
        <h3>How the operator takes the break</h3>
        <p>${p.outage.station} normally stops for ${p.outage.duration} min at ${hm(p.outage.start)}. With a signal rule the operator requests the break during the window if the stop is still active after the response delay. Otherwise the last request time applies. Fixed timing always uses that last minute.</p>
        <label>Allowed rule<select id="cnRule">${opt('fixed','Fixed at the last minute',s.rule)}${opt('start','Only a new stop during the window',s.rule)}${opt('active','Also recognize a stop already in progress',s.rule)}</select></label>
        <div class="fields">
        ${field('Earliest','Window opens (min)',s.earliest,0,p.minutes-c.pause)}
        ${field('Latest','Last request (min)',s.latest,0,p.minutes-c.pause)}
        ${field('Delay','Max response (min)',s.lag,0,5)}
        ${field('Duration','Longer stop (min)',s.stop,Math.max(1,p.outage.duration),p.minutes)}
        </div>
        <p class="fine">Use a window of up to 120 min. Each stop must end by cutoff. Allow flexible requests only if authorized and observable. An active trip finishes before the operator leaves.</p>
        <h3>Which routes are physically possible?</h3>
        <p>The first route is the comparison baseline. Enter each route’s setup cost before moving places. Clear the length to exclude an optional route.</p>
        ${[0,1,2].map(i=>`<div class="cnPair">${field('Route'+i,i?'Alternative '+i+' (m)':'Reference route (m)',s.routes[i]?.distance??'',3,40,.001)}
          ${field('Cost'+i,'Route setup ($)',(s.routes[i]?.setup??0)/100,0,1e9,.01)}</div>`).join('')}
        <h3>Relocate existing waiting places</h3>
        <p>Intake has ${p.buffers[0]} places, exceptions ${p.buffers[2]} and cart staging ${c.spaces}. Only include interchangeable positions that can move to intake. Enter zero for a fixed area. The model keeps at least two staging places.</p>
        <div class="fields">
        ${field('FromE','Max from exceptions',s.fromExceptions,0,p.buffers[2])}
        ${field('FromS','Max from staging',s.fromStage,0,c.spaces-2)}
        ${field('Step','Increment (places)',s.step,1,200)}
        ${field('Move','Cost per move ($)',s.moveCost/100,0,1e9,.01)}
        </div><p class="fine">Up to four increments per source. The combined intake limit is 200. The example assumes $25 per move and $3,000 to establish the 3 m route. Replace these illustrative prices.</p>
        <div class="line cnButtons"><button id="cnNow">Screen open shift</button><button id="cnSynthetic">Run synthetic study</button>
        <button id="cnSettings" class="link">Save settings</button></div>
        <h3>Test local shifts</h3>
        <p>Use anonymous arrival files. One file screens the layouts. A separate file tests the fixed choice at every minute and response delay. Each file allows 24 shifts, 250,000 arrivals total and 100,000 per shift. Large tests can take several minutes.</p>
        <pre>${I.manifestHeader}
D1,A01,0,600,8,620,400,320,0</pre>
        <div class="cnPair"><label>Screening CSV<input type="file" id="cnFirst" accept=".csv,text/csv"></label>
        <label>Separate CSV (optional)<input type="file" id="cnSecond" accept=".csv,text/csv"></label></div>
        <p class="fine">Files stay in this browser. Reports include operating settings and aggregate results. Use different anonymous shift codes, and preserve arrival order.</p>
        <button class="dark wide" id="cnFiles">Test local shifts</button></div>`);
      $('cnTarget').disabled=!!cost.requireAll;
      function apply(next){
        try{
          const read=id=>numeric('cn'+id),scale=id=>{
            const v=read(id),n=Math.round(100*v);
            if(n/100!==v||v<0||v>1e9)throw Error('Use positive values or zero with up to two decimal places.');
            return n;
          };
          const routes=[];
          for(const i of [0,1,2])if(!i||$('cnRoute'+i).value.trim())routes.push({distance:read('Route'+i),setup:scale('Cost'+i)});
          const rule=$('cnRule').value;
          config=D.normalize({...s,routes,minBps:scale('Target'),space:read('Space'),budget:scale('Budget'),
            earliest:read('Earliest'),latest:read('Latest'),lag:rule==='fixed'?0:read('Delay'),rule,stop:read('Duration'),
            fromExceptions:read('FromE'),fromStage:read('FromS'),step:read('Step'),moveCost:scale('Move')});
          txt('error','');return next();
        }catch(e){txt('error',e.message);}
      }
      on('cnSettings',()=>apply(()=>download('continuity-settings.json',JSON.stringify(config,null,2))));
      on('cnNow',()=>apply(()=>run('open',config)));
      on('cnSynthetic',()=>apply(()=>run('synthetic',config)));
      on('cnFiles',()=>apply(()=>{
        const a=$('cnFirst').files?.[0],b=$('cnSecond').files?.[0];
        if(!a)throw Error('Choose a screening CSV.');
        return run('files',config,b?[a,b]:[a]);
      }));
    }
    async function run(key,s,files){
      const t=reset(key);
      html('cnView','<div class="qrProgress"><strong id="cnProgress" aria-live="polite">Preparing shifts…</strong><progress id="cnMeter"></progress><p>Complete shifts can take a few minutes. The selection stays fixed during the separate check.</p><button id="cnCancel">Cancel test</button></div>');
      on('cnCancel',edit);
      function progress(p){
        const names={screen:'Screening layouts',check:'Checking every minute',compare:'Matching parcels',probe:'Testing an earlier stop'};
        txt('cnProgress',names[p.phase]+' · Shift '+p.shift+' of '+p.shifts+' · '+num(p.checks)+' simulations in this phase');
        $('cnMeter').max=p.shifts;$('cnMeter').value=p.shift-1;
      }
      function fail(msg){if(alive(t)){edit();txt('error',msg);}}
      try{
        let groups;
        if(files){
          const sets=[];
          for(const f of files){
            if(f.size>48000003)throw Error('Limit each CSV to 48 MB.');
            let data;
            try{data=await f.text();}catch{throw Error('Could not read the CSV.');}
            if(!alive(t))return;
            sets.push(I.manifest(data,s.plan.minutes));
          }
          groups=R.batches(...sets);
        }else if(key==='open')groups=[[{rows}]];
        else groups=D.samples().map(group=>group.slice(0,Math.floor(250000/s.plan.volume)));
        if(typeof Worker==='function'&&$('continuityWorker')){
          const url=URL.createObjectURL(new Blob([$('continuityWorker').textContent],{type:'text/javascript'}));
          try{worker=new Worker(url);}catch{worker=null;}finally{URL.revokeObjectURL(url);}
          if(worker){
            const current=worker;
            current.onmessage=({data})=>{
              if(!alive(t)){current.terminate();return;}
              if(data.progress){progress(data.progress);return;}
              current.terminate();worker=null;
              if(data.error)fail(data.error);else show(data.result,groups[1]);
            };
            current.onerror=()=>fail('Background test stopped. No partial results were saved.');
            current.postMessage({settings:s,groups});return;
          }
        }
        const it=D.study(s,...groups);
        for(;;){
          await wait();if(!alive(t))return;
          const part=it.next();if(part.done){show(part.value,groups[1]);return;}
          progress(part.value);
        }
      }catch(e){fail(e.message);}
    }
    function replay(r,point,day){
      try{
        const q=D.trace(r,point,day),ticks=q.timeline;
        const ms=t=>time(t)+'.'+String(t%1000).padStart(3,'0');
        const index=ticks.findIndex(x=>x.at===q.peakAt);
        const cap=r.settings.space;
        const min=ticks.reduce((v,x)=>Math.min(v,x.waiting),cap);
        const floor=Math.max(0,min-1),ceiling=Math.max(cap,q.peak)+1;
        const y=n=>+(105-100*(n-floor)/(ceiling-floor)).toFixed(3);
        // Plot a step function on elapsed time. The slider visits each event.
        const left=ticks[0].at,span=ticks.at(-1).at-left;
        const coord=x=>+(1000*(x.at-left)/span).toFixed(3);
        const path=ticks.map((x,i)=>(i?'H'+coord(x)+'V':'M0 ')+y(x.waiting)).join('');
        const limit=y(cap);
        const over=ticks.slice(0,-1).map((x,i)=>x.waiting>cap?
          `<rect x="${coord(x)}" width="${coord(ticks[i+1])-coord(x)}" height="115" fill="#ffdfbf"/>`:'').join('');
        html('cnTrace',`<div class="cnHeading"><b>Queue replay · ${hm(point.start)} stop</b><button class="link" id="cnHide">Hide replay</button></div>
          <p>${num(q.onTime)} of ${num(q.offered)} on time · Peak ${num(q.peak)} at ${ms(q.peakAt)} · ${(q.overMs/1000).toFixed(3)} s over capacity during the shift</p>
          <svg viewBox="0 0 1000 115" preserveAspectRatio="none" aria-hidden="true">${over}<path d="${path}" fill="none" stroke="#147366" stroke-width="2" vector-effect="non-scaling-stroke"/>
          <path d="M0 ${limit} H1000" stroke="#b94816" stroke-width="1.5" stroke-dasharray="6 5"/><path id="cnCursor" d="M0 0V115" stroke="#153c4b" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>
          <div class="cnAxis"><span>${ms(left)}</span><span>Scale ${floor}–${ceiling} · Limit ${cap}</span><span>${ms(ticks.at(-1).at)}</span></div>
          <div class="cnPicker"><button id="cnBack" aria-label="Previous event">‹</button>
          <input type="range" id="cnEvent" min="0" max="${ticks.length-1}" step="1" aria-label="Arrival or admission">
          <button id="cnForward" aria-label="Next event">›</button></div>
          <div id="cnReadout" aria-live="polite"></div><p class="fine">Orange marks time over capacity. The vertical line shows the selected event. Step through arrivals and admissions around the peak. Counts are cumulative since shift start.</p>`);
        const slider=$('cnEvent');
        function set(i){
          slider.value=i;const x=ticks[i];
          $('cnBack').disabled=!i;$('cnForward').disabled=i===ticks.length-1;
          txt('cnReadout',ms(x.at)+' · '+num(x.arrived)+' arrived − '+num(x.admitted)+' admitted = '+num(x.waiting)+' waiting');
          $('cnCursor').setAttribute('d','M'+coord(x)+' 0V115');
        }
        slider.oninput=()=>set(Number(slider.value));
        on('cnForward',()=>set(Number(slider.value)+1));on('cnBack',()=>set(Number(slider.value)-1));
        on('cnHide',()=>{$('cnTrace').hidden=true;html('cnTrace','');});
        $('cnTrace').hidden=false;set(index);
        $('cnTrace').scrollIntoView?.({block:'nearest'});
      }catch(e){txt('error',e.message);}
    }
    function show(r,group){
      const {settings:s,selection:a,check:b,paired:pair,earlier:e}=r,d=a.list[r.best],m=b||d;
      const audit=r.source==='synthetic'&&JSON.stringify(r)===JSON.stringify(ShiftContinuityExample)?ShiftContinuityAudit:null;
      const extreme=audit?.cases[0];
      const replica=audit?`<div class="cnAudit"><div><b>${audit.failed} of ${num(audit.shifts)} new shifts exceeded capacity</b>
        <div>${num(audit.arrivals)} arrivals tested at ${audit.cases.map(x=>hm(x.start)).join(' and ')} only. Peak ${extreme.worst.peak} against ${s.space} spaces.</div></div>
        <button class="dark" id="cnRare">Replay overflow ↗</button></div>`:'';
      const source=r.source==='synthetic'?'Synthetic shifts · No site measurements':mode==='open'?'Open shift':'Local arrivals';
      const title=!d?'No layout met every limit':!b?'Screened candidate · Separate shifts needed':
        b.first?b.failedShifts.length+' of '+b.shifts+' shifts failed the minute sweep':
        b.shifts+' of '+b.shifts+' shifts passed from '+hm(b.range[0])+' to '+hm(b.range[1]);
      const info=`${source} · ${a.ranked.length} of ${a.list.length} layouts passed screening`;
      const action=d?`${d.distance} m route · Move ${d.exceptions+d.staging} waiting places to intake · ${money(d.setup)} ${r.source==='synthetic'?'assumed ':''}setup`:'Inspect the first failure for each layout below.';
      const metric=(name,v,hint)=>`<div><span>${name}</span><strong>${v}</strong><span>${hint}</span></div>`;
      const numbers=m?`<div class="cnMetrics">
        ${metric('Lowest on time',pct(m.low),'Target '+s.minBps/100+'%')}
        ${metric('Peak waiting',num(m.high.peak),'Limit '+num(s.space))}
        ${metric('Most unfinished',num(m.maxOpen),'At shift cutoff')}
        ${metric('Setup cost',money(d.setup),money(s.budget)+' budget')}
        </div>`:'';
      const failure=x=>`${x.failedShifts.length} of ${b.shifts} shifts missed a limit. Peak ${num(x.high.peak)} waiting · ${pct(x.low)} on time at worst.`;
      const warning=e?`<div id="cnProbe" class="${e.first?'cnNotice':'cnNeutral'}"><b>${e.first?'Earlier stop failed':'Earlier stop passed'} · ${hm(e.start)}</b>
        <span>${failure(e)} ${e.duration} min stop${s.rule==='fixed'?'':' · '+e.lag+' min response'}.</span></div>`:'';
      const signal=s.rule==='fixed'?`Request the ${s.cart.pause} min break at ${hm(s.latest)}.`:
        `Between ${hm(s.earliest)} and ${hm(s.latest)}, request the ${s.cart.pause} min break if ${s.plan.outage.station} is still stopped after up to ${s.lag} min of response time. ${s.rule==='active'?'Check for an ongoing stop when the window opens.':'Only a new stop triggers a request.'} Otherwise request it at ${hm(s.latest)}.`;
      const evidenceText=evidence==='mismatch'?'The previous baseline missed recorded events.':evidence==='incomplete'?'The previous baseline lacked evidence.':'Validate the layout against recorded events before changing operations.';
      const plan=d?`<section class="cnPlan"><div class="cnHeading"><b>Proposed layout</b><span>Same staff and equipment</span></div>
        <div class="cnAllocation">${[['Intake',s.plan.buffers[0],d.staging+d.exceptions],['Exceptions',s.plan.buffers[2],-d.exceptions],['Cart staging',s.cart.spaces,-d.staging]].map(([name,n,v])=>
          `<div><span>${name}</span><b>${n} → ${n+v}</b></div>`).join('')}</div>
        <p>${signal} An active trip finishes before the break begins.</p></section>`:'';
      const chart=b?`<section class="cnChart">
        <div class="cnHeading"><b>Outside queue by stop start</b><span>${num(b.tested)} shift and timing combinations</span></div>
        <p class="fine">Peak waiting at each minute across ${b.shifts} separate shifts. Dashed line at ${num(s.space)} places. Times are elapsed from shift start.</p>
        <div id="cnBars"></div><div class="cnAxis"><span>${hm(b.range[0])}</span><span>${hm(Math.round((b.range[0]+b.range[1])/2))}</span><span>${hm(b.range[1])}</span></div>
        <div id="cnPoint" aria-live="polite"></div>
        <div class="cnPicker"><button id="cnPrev" aria-label="Previous stop minute">‹</button>
        <input id="cnMinute" type="range" min="${b.range[0]}" max="${b.range[1]}" step="1" aria-label="Stop start minute">
        <button id="cnNext" aria-label="Next stop minute">›</button></div><button id="cnPeak" class="link">Replay the main peak ↗</button></section>`:'';
      const parts=pair?`<section class="cnPairStudy"><div class="cnHeading"><b>What changed at ${hm(pair.start)}?</b><span>${num(b.offered)} matched arrivals</span></div>
        <p class="fine">${pair.duration} min stop${s.rule==='fixed'?'':' · '+pair.lag+' min response'}. Gains and losses compare each row with the first route and its reference rule.</p>
        <div class="cnScroll"><table><thead><tr><th>Operating plan</th><th>On time</th><th>Gained</th><th>Lost</th><th>Peak</th><th>Failed shifts</th></tr></thead><tbody>
        ${pair.stages.map((z,i)=>{
          const name=[label[z.rule],label[z.rule],'Selected route','Selected route + moves'][i];
          if(i===1&&z.rule===pair.stages[0].rule||i===2&&z.distance===pair.stages[1].distance||i===3&&!z.exceptions&&!z.staging)return '';
          return `<tr><th>${z.distance} m · ${name}</th><td>${num(z.onTime)}</td><td>${i?'+'+num(z.gained):'—'}</td>
            <td>${i?num(z.lost):'—'}</td><td>${num(z.high.peak)}</td><td>${z.failedShifts.length} / ${b.shifts}</td></tr>`;
        }).join('')}</tbody></table></div></section>`:'';
      const reportTitle=b?'Minute sweep':'Screening only';
      function witness(x){
        return `Shift ${x.shift} · ${x.duration?hm(x.start)+' stop for '+x.duration+' min':'No stop'} · ${num(x.onTime)} of ${num(x.offered)} on time · ${num(x.peak)} peak · ${num(x.unfinished)} unfinished · Break ${time(x.actualMs)}–${time(x.endMs)}`;
      }
      const extra=b?`<details id="cnEvidence"><summary>Inspect the separate shifts</summary>
        <p>${b.first?'First failure · '+witness(b.first):'All '+num(b.tested)+' combinations met the main limits.'}</p>
        <p>Lowest service · ${witness(b.low)}</p><p>Highest queue · ${witness(b.high)}</p>
        ${b.exceptionLow?`<p>Weakest exception result · ${num(b.exceptionLow.exceptionOnTime)} of ${num(b.exceptionLow.exceptionCount)} on time (${rate(b.exceptionLow.exceptionOnTime,b.exceptionLow.exceptionCount)}). The target applies to all parcels combined.</p>`:''}
        <p>Latest actual break start · ${time(b.latest.actualMs)} after a request at ${hm(b.latest.request)}.</p>
        ${b.minutes.filter(x=>x.start===null||x.start<b.range[0]||x.start>b.range[1]).map(x=>`<p>${x.start===null?'No stop':'Additional stop at '+hm(x.start)} · ${x.failed} failed shifts · ${x.peak} peak · ${rate(x.low,x.offered)} lowest service</p>`).join('')}
        ${e?.first?`<p>Earlier stop outside the sweep · ${witness(e.first)}. Failed shifts · ${e.failedShifts.join(', ')}.</p>`:''}
        </details>`:'';
      const screen=`<details id="cnAll" ${!d?'open':''}><summary>Compare all ${a.list.length} layouts</summary>
        <p>Move places from exceptions and cart staging to intake. A failed row shows the first violation. A qualifying row shows the worst screening results. Only the selected layout goes to the separate check.</p>
        <div class="cnScroll"><table><thead><tr><th>Route</th><th>From exceptions</th><th>From staging</th><th>Setup</th><th>On time</th><th>Peak</th><th>Screen</th></tr></thead><tbody>
        ${a.list.slice().sort((x,y)=>(x.first?999:x.high.peak)-(y.first?999:y.high.peak)||x.index-y.index).map(z=>{
          const f=z.first,lo=f||z.low,high=f||z.high;
          return `<tr class="${z===d?'cnChosen':''}"><th>${z.distance} m</th><td>${z.exceptions}</td><td>${z.staging}</td><td>${money(z.setup)}</td>
            <td>${lo.offered?pct(lo):'—'}</td><td>${high.peak??'—'}</td>
            <td><button class="link" id="cnCase${z.index}">${f?f.reasons.map(t=>why[t]).join(' + '):z===d?'Selected':'Fits'}</button></td></tr>`;
        }).join('')}</tbody></table></div><p id="cnCaseInfo" aria-live="polite">Select a result to see the shift.</p></details>`;
      html('cnView',`<div class="cnHead ${!d||b?.first?'cnFail':''}">
        <span>${info}</span><h3>${title}</h3><div>${action}</div></div>
        ${numbers}${warning}${replica}<div class="apLaunch"><b>Can an earlier inbound appointment prevent overflow?</b><button id="cnFix">Test a fix ↗</button></div><section id="cnTrace" hidden></section>
        <div class="cnGrid ${b?'':'cnSolo'}">${chart}${plan}</div>${parts}
        ${extra}${screen}
        <details><summary>Assumptions and reproducibility</summary>
        <p>${reportTitle} · ${num(r.checks)} checked simulations. ${a.shifts} screening shifts with ${a.cases} cases each. A layout stops on its first violation. Survivors rank by lowest peak, then best minimum on-time rate, lower setup and fewer moves.</p>
        <p>${b?`The selected layout remains fixed on ${b.shifts} separate shifts. Test every minute from ${hm(b.range[0])} to ${hm(b.range[1])} with ${b.durations.join(' or ')} min stops, response delays of ${b.lags.join(', ')} min and a separate no-stop case. Identical physical requests reuse one checked simulation. The earlier stop is a separate challenge.`:'A separate file is required for a local minute sweep.'}</p>
        <p>${s.routes.map(o=>o.distance+' m at '+money(o.setup)).join(' · ')}. Each waiting place moved costs ${money(s.moveCost)}. No new staff or machines. A place holds one parcel. Verify aisle clearance, route length, staging, signal availability and the feasibility of moving places on the floor. ${evidenceText}</p>
        <p>Absolute counts refer to the tested arrivals. Reusing a check sample for tuning makes it exploratory. Use new days for a revised plan. Synthetic prices and outcomes cannot establish site performance.</p>
        ${mode==='example'?'<button id="cnRerun">Recompute the full example</button>':''}</details>`);
      on('cnFix',()=>{const config=audit?null:{base:s,index:d?.index??0};stop();ShiftAppointmentUI.open(api,money,config);});
      for(const z of a.list)on('cnCase'+z.index,()=>{
        const x=z.first||z.high;
        txt('cnCaseInfo',z.distance+' m · '+z.exceptions+' from exceptions · '+z.staging+' from staging · '+
          (x.offered?(z.first?'First failure · ':'Peak in screening · ')+witness(x):'Setup exceeds budget.'));
        $('cnCaseInfo').scrollIntoView?.({block:'nearest'});
      });
      if(b){
        plot(b,s);
        const day=group?.[b.high.shift-1]??{seed:b.seeds[b.high.shift-1]};
        on('cnPeak',()=>replay(r,b.high,day));
      }
      if(audit)on('cnRare',()=>replay(r,{...extreme,...extreme.worst},{seed:extreme.worst.seed}));
      if(mode==='example')on('cnRerun',()=>run('example',D.example()));
      report=audit?{...r,replication:audit}:r;$('cnSave').hidden=false;$('modal').scrollTop=0;
    }
    function plot(b,s){
      const [first,last]=b.range,points=b.minutes.filter(x=>x.start!==null&&x.start>=first&&x.start<=last);
      const top=Math.max(1,s.space,...points.map(x=>x.peak))*1.08;
      html('cnBars',points.map(x=>`<button id="cnBar${x.start}" aria-label="Inspect ${hm(x.start)}" tabindex="-1" class="${x.failed?'miss':''}" title="${hm(x.start)} · Peak ${num(x.peak)}">
        <i style="height:${100*x.peak/top}%"></i></button>`).join('')+`<b style="bottom:${100*s.space/top}%"></b>`);
      const slider=$('cnMinute');
      function focus(t){
        const x=points[t-first];slider.value=t;
        for(const n of points)press('cnBar'+n.start,n===x);
        $('cnPrev').disabled=t===first;$('cnNext').disabled=t===last;
        txt('cnPoint',hm(t)+' · Peak '+num(x.peak)+' · '+rate(x.low,x.offered)+' lowest on time · '+x.failed+' failed shifts');
        slider.setAttribute('aria-valuetext',hm(t));
      }
      for(const x of points)on('cnBar'+x.start,()=>focus(x.start));
      slider.oninput=()=>focus(Number(slider.value));
      on('cnPrev',()=>focus(Number(slider.value)-1));on('cnNext',()=>focus(Number(slider.value)+1));
      focus(points.reduce((x,y)=>x.peak>=y.peak?x:y).start);
    }
    on('cnExample',example);on('cnEdit',edit);
    on('cnSave',()=>{if(report)download('continuity.json',JSON.stringify(report,null,2));});
    if(demo)example();else edit();
  }
  root.ShiftContinuityUI=Object.freeze({open});
})(globalThis);
