// One fixed operating decision across four disruptions and a separate replay.
(function(root){
  'use strict';
  const T=ShiftQuoteTrials,R=ShiftQuoteRisk,I=ShiftReplayInput;
  const labels={quoted:'As quoted',slow:'Slower equipment',stop:'Longer stop',joint:'Both changes'};
  const tasks={handling:'Load and unload, each',intake:'Intake per item',dispatch:'Dispatch per item',exceptions:'Exception per item'};
  const rate=m=>(Math.floor(10000*m.onTime/m.offered)/100)+'%';
  const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  function open(api,options,names,money,demo,evidence){
    const {$,html,txt,on,numeric,number,download,dialog,press,num}=api;
    const {rows,...purchase}=options,{offer,plan,cost}=purchase;
    const ceiling=offer.kind==='handling'?120:offer.kind==='intake'?3600-(purchase.queue?.extra||0):3600;
    const end=plan.minutes-plan.outage.start;
    const start={purchase,slower:Math.min(Math.round(ceiling*1000)/1000,offer.target+1),stop:Math.min(end,plan.outage.duration+17)};
    start.slower=Math.round(start.slower*1000)/1000;
    let generation=0,primary,second,report,mode,config=T.normalize(start);
    const sourceNames={demo:'Synthetic sample',current:'Open shift',files:'Local manifests',rerun:'Synthetic rerun'};
    dialog('Would the equipment still pay off?',`<div id="qrRoot">
      <div class="line qrNav"><div class="line seg"><button id="qrDemo">Example</button><button id="qrOpen">Open shift</button>
        <button id="qrEdit">Set up test</button></div>
        <button id="qrSave" class="link" hidden>Save report</button></div>
      <div id="qrView"></div></div>`,true);
    const anchor=$('qrRoot'),live=t=>generation===t&&$('modal').open&&$('qrRoot')===anchor;
    function reset(key){
      generation++;report=null;primary=second=null;mode=key;
      txt('error','');$('qrSave').hidden=true;$('modal').scrollTop=0;
      press('qrDemo',key==='demo'||key==='rerun');press('qrOpen',key==='current');press('qrEdit',key==='edit'||key==='files');
      return generation;
    }
    function error(err){
      report=null;$('qrSave').hidden=true;
      html('qrView','<p>The study stopped. No partial results are shown.</p><button id="qrRetry">Return to inputs</button>');
      on('qrRetry',edit);txt('error',err.message);
    }
    function sample(){
      reset('demo');
      try{show(ShiftQuoteSamples[0],ShiftQuoteSamples[1]);}catch(err){error(err);}
    }
    function edit(){
      reset('edit');
      html('qrView',`<div class="qrSetup">
        <h3>Stress the current quote</h3>
        <p>${tasks[offer.kind]} · ${offer.target} s quoted. The ${plan.outage.station} stop starts at minute ${plan.outage.start} and lasts ${plan.outage.duration} min. The shift lasts ${plan.minutes} min. The route changes from ${purchase.cart.distance} to ${offer.distance} m.</p>
        <div class="fields">
          ${number('qrSlow','Slower task time (s)',config.slower,offer.target,ceiling,.001)}
          ${number('qrStop','Longer stop (min)',config.stop,plan.outage.duration,end)}
        </div>
        <p class="fine">Enter the total time under stress. The slower time applies only to purchased equipment. All plans see the longer stop. Close to edit the original quote and costs.</p>
        <div class="line qrActions"><button id="qrSettings">Save settings</button><button id="qrNow">Run on open shift</button></div>
        <h3>Test local arrivals</h3>
        <p>Use the arrival CSV from the recorded-shift check, sorted by arrival within each shift. Use different shift codes for a second sample. The initial selection stays fixed during that check.</p>
        <pre>${I.manifestHeader}
D1,A01,0,600,8,620,400,320,0</pre>
        <div class="fields"><label>Selection shifts<input id="qrFirst" type="file" accept=".csv,text/csv"></label>
        <label>Separate check (optional)<input id="qrSecond" type="file" accept=".csv,text/csv"></label></div>
        <p class="fine">Each file may contain up to 24 shifts and 250,000 arrivals, 100,000 per shift. Only use anonymous codes. Local processing. Reports omit shipment and shift references.</p>
        <button class="wide dark" id="qrRun">Test local shifts</button></div>`);
      function apply(fn){
        try{
          config=T.normalize({purchase,slower:numeric('qrSlow'),stop:numeric('qrStop')});
          txt('error','');return fn();
        }catch(err){txt('error',err.message);}
      }
      on('qrNow',()=>apply(()=>compute('current')));
      on('qrSettings',()=>apply(()=>download('quote-settings.json',JSON.stringify(config,null,2))));
      on('qrRun',()=>apply(()=>{
        const a=$('qrFirst').files?.[0],b=$('qrSecond').files?.[0];
        if(!a)throw Error('Choose a selection manifest.');
        return compute('files',b?[a,b]:[a]);
      }));
    }
    async function compute(key,files){
      const token=reset(key);
      html('qrView','<div class="qrProgress"><strong id="qrStatus" aria-live="polite">Reading arrivals…</strong><progress id="qrMeter"></progress><p>Close to cancel. Only complete comparisons are shown.</p></div>');
      try{
        const settings=key==='rerun'?T.example():config;
        let groups;
        if(key==='files'){
          const sets=[];
          for(const f of files){
            if(f.size>48000003)throw Error('Limit each CSV to 48 MB.');
            let data;
            try{data=await f.text();}catch{throw Error('Cannot read the selected manifest.');}
            if(!live(token))return;
            sets.push(I.manifest(data,settings.purchase.plan.minutes));
          }
          groups=R.batches(...sets);
        }else groups=key==='rerun'?[R.sampleDays(false),R.sampleDays(true)]:[[{rows}]];
        const results=[];
        for(const days of groups){
          const g=T.study(settings,days);
          for(;;){
            await tick();if(!live(token))return;
            const item=g.next();
            if(item.done){results.push(item.value);break;}
            const {done,total}=item.value;
            txt('qrStatus',(results.length?'Second sample':'Selection')+' · '+done+' of '+total+' shifts and plans checked');
            $('qrMeter').max=total;$('qrMeter').value=done;
          }
        }
        if(live(token))show(...results);
      }catch(err){if(live(token))error(err);}
    }
    function show(first,repeat){
      primary=first;second=repeat;
      const {settings:s}=first,{cost:c,plan:p,offer:o}=s.purchase;
      const demoCase=mode==='demo'||mode==='rerun';
      const history=demoCase?'Synthetic exercise · No site measurements':
        evidence==='mismatch'?'Warning · The current baseline was outside the recorded limits':
        evidence==='incomplete'?'Warning · The recorded baseline has missing evidence':
        evidence==='within'?'Baseline within sample limits · Upgrade unverified':'Scenario only · No recorded baseline checked';
      html('qrView',`<div class="qrFilters">
        ${number('qrPrice','Installed price ($)',c.price/100,0,100000000,.01)}
        ${number('qrSpace','Outside spaces',c.space,0,100000)}
        ${number('qrFloor','On time per shift (%)',c.requireAll?100:0,0,100,.01)}
        <button id="qrReset">Reset</button></div>
        <div class="qrPresets line"><div id="qrSteps" class="line"></div><span class="fine">${history}</span></div>
        <div id="qrResults" aria-live="polite"></div>
        <details><summary>Assumptions and scoring</summary>
          <p>${sourceNames[mode]} · ${first.shifts} selection shifts · ${num(first.offered)} arrivals · ${num(first.checks)} checked ledgers. ${repeat?num(repeat.checks)+' additional ledgers in the separate sample.':''} Identical physical runs are reused. ${demoCase?'The example starts from saved synthetic results. You can rerun every shift below.':''}</p>
          <p>${tasks[o.kind]} takes ${o.target} s as quoted and ${s.slower} s in the slower case. The ${p.outage.station} stop at minute ${p.outage.start} lasts ${p.outage.duration} or ${s.stop} minutes. Distance changes from ${s.purchase.cart.distance} to ${o.distance} m. ${s.purchase.queue?'Deadline order adds '+s.purchase.queue.extra+' s per pickup, '+money(s.purchase.queue.setup)+' setup and '+money(s.purchase.queue.perShift)+' each shift.':''}</p>
          <p>Each plan pays installation once. Moving the route costs ${money(c.routeCost)}. Equipment adds ${money(c.perShift)} per shift. Each late delivery costs ${money(c.lateCost)}, each open item ${money(c.unfinishedCost)}. The projection uses ${num(c.shifts)} times the average recurring cost across selection shifts in each case. It excludes any cost of new space. A space counts one waiting item.</p>
          <p>Each plan must meet both limits on every shift in all four cases. Zero percent leaves service unconstrained. For each case compare the cheapest remaining plans with and without equipment. To choose one fixed plan, measure its extra cost above each case’s lowest eligible cost. The smallest worst gap wins. Ties favor no purchase, then lower setup. No probabilities are assumed.</p>
          <p>The second sample checks the selected plan without replacing it. Repeated tuning on the second sample makes it exploratory. Test any revised plan on untouched data. A fresh simulation cannot verify a vendor’s claim or predict actual savings.</p>
          ${demoCase?'<button id="qrRerun">Recompute both samples</button>':''}</details>`);
      $('qrFloor').disabled=!!c.requireAll;
      for(const k of ['qrPrice','qrSpace','qrFloor'])$(k).oninput=reprice;
      if(demoCase)on('qrRerun',()=>compute('rerun'));
      on('qrReset',()=>{$('qrSpace').value=c.space;$('qrPrice').value=c.price/100;$('qrFloor').value=c.requireAll?100:0;reprice();});
      reprice();
    }
    function reprice(){
      $('qrSave').hidden=true;report=null;
      try{
        const integer=(id,mult,limit)=>{
          const v=numeric(id),n=Math.round(v*mult);
          if(v<0||v>limit||n/mult!==v)throw Error('Use whole spaces (0–100,000), a price up to $100,000,000 and a percentage up to 100. Use at most two decimal places.');
          return n;
        };
        const edits={price:integer('qrPrice',100,1e8),space:integer('qrSpace',1,1e5),minBps:integer('qrFloor',100,100)};
        const r=R.evaluate(primary,edits,second);render(r);
        txt('error','');report=r;$('qrSave').hidden=false;
      }catch(err){html('qrSteps','');html('qrResults','<p>Complete the three settings to compare plans.</p>');txt('error',err.message);}
    }
    function spaceTo(n){$('qrSpace').value=n;reprice();}
    function low(m){
      return rate(Object.values(m.metrics).map(x=>x.lowest).sort((a,b)=>a.onTime/a.offered-b.onTime/b.offered)[0]);
    }
    function render(r){
      const {plans,best,status,eligible,cases,settings:s,ceiling:cap,repeat:v}=r;
      const {cost:c,plan:p,offer:o}=s.purchase,choice=plans[best],ids=Object.keys(plans);
      const examples=mode==='demo'||mode==='rerun';
      const points=examples?[150,170,227,228]:[...new Set([primary.settings.purchase.cost.space,...r.steps.slice(0,3)])];
      html('qrSteps','<span>Try spaces</span>'+points.map(n=>`<button id="qrStep${n}" aria-pressed="${n===c.space}">${num(n)}</button>`).join(''));
      points.forEach(n=>on('qrStep'+n,()=>spaceTo(n)));
      const info=`${sourceNames[mode]} · ${r.shifts} ${r.shifts===1?'shift':'shifts'} · ${num(r.offered)} arrivals · ${eligible.length} of ${ids.length} plans fit all cases`;
      const titles={'no-fit':'No plan meets the limits','one-side':choice?.buy?'Only equipped plans fit':'Only plans without equipment fit',
        reversal:'The cheaper option changes',tie:'The prices tie in every case',
        stable:cases.some(x=>x.advantage>0)?'Equipment costs less or ties in every case':'Skipping equipment costs less or ties in every case'};
      const winner=choice?`<div class="qrWinner"><span>Lowest maximum extra cost</span><strong>${names[best]}</strong>
        <span>Up to ${money(choice.worstGap)} extra · ${low(choice)} on time at worst</span></div>`:'';
      const bars=cap?chart(r):`<div class="qrEmpty"><b>Price comparison unavailable</b><p>${choice?'At least one fixed plan on each side must qualify.':r.steps.length?'The smallest peak among plans meeting the service target is '+num(r.steps[0])+' waiting items.':'No plan meets the service target on every shift, even with extra space.'}</p></div>`;
      const capText=cap?cap.price<0?'Even free equipment cannot match the best eligible non-purchase in every case.':
        `<b>Equipment price ceiling · ${money(cap.price)}</b> for ${names[cap.id]} to match or beat the best eligible plan without equipment in all four cases. The limiting case is “${labels[cap.binding]}”.`:'';
      const nominal=cases[0].nominal;
      const warn=nominal&&!plans[nominal].eligible?`<p class="qrExplain">${names[nominal]} wins under the quote alone but fails ${plans[nominal].failures} of ${4*r.shifts} shift and case combinations. It is excluded from the comparison.</p>`:'';
      let check='';
      if(v){
        const h=v.plan,ok=h.eligible,count=v.failedShifts.length;
        check=`<div class="qrCheck ${ok?'':'qrFail'}"><div><b>${names[v.id]} ${ok?'meets both limits on '+v.shifts+' additional shifts':'fails on '+count+' of '+v.shifts+' additional shifts'}</b>
          <span>Fixed plan · ${num(v.offered)} additional arrivals · Peak ${num(h.peak)} on shift ${h.metrics[h.peakCase].peakShift}${h.peak>c.space?' · '+num(h.peak-c.space)+' over capacity':''}${!h.service?' · Below the service target':''}</span></div>
          <button id="qrInspect">Inspect check ↓</button></div>`;
      }
      html('qrResults',`<div class="qrSummary"><div><div>${info}</div><h3 id="qrTitle">${titles[status]}</h3></div>${winner}</div>
        ${bars}${cap?`<div class="qrLimit">${capText}</div>`:''}${check}${warn}
        <details id="qrDetails"><summary>Inspect all ${ids.length} plans and rejected shifts</summary>
        <p class="fine">Peak is the largest number waiting outside across all cases. Lowest service is the worst on-time percentage on a single shift, rounded down. Cost gap compares only plans that fit throughout.</p>
        <div class="qrScroll"><table><thead><tr><th>Fixed plan</th><th>Peak</th><th>Lowest service</th><th>Worst gap</th><th>Result</th></tr></thead>
        <tbody>${ids.sort((a,b)=>Number(plans[b].eligible)-Number(plans[a].eligible)||plans[a].peak-plans[b].peak).map(id=>{
          const x=plans[id],worst=Object.values(x.metrics).map(m=>m.lowest).sort((a,b)=>a.onTime/a.offered-b.onTime/b.offered)[0];
          const rejection=[x.peak>c.space?'Space':'',!x.service?'Service':''].filter(Boolean).join(' + ');
          return `<tr><th>${names[id]}</th><td>${num(x.peak)}</td><td>${rate(worst)}</td><td>${x.eligible?money(x.worstGap):'—'}</td><td class="${x.eligible?'':'ctBad'}">${rejection||(id===best?'Lowest gap':'Fits')}</td></tr>`;
        }).join('')}</tbody></table></div>
        <label>Inspect plan<select id="qrPlan">${ids.map(id=>api.opt(id,names[id],best||ids[0])).join('')}</select></label>
        <div id="qrPlanTable"></div></details>
        ${v?`<details id="qrCheckDetails"><summary>Second sample · ${names[v.id]}</summary>
          <p>${v.failedShifts.length?'Shifts outside the limits · '+v.failedShifts.join(', '):'This plan met the limits on all additional shifts.'} The original choice stays fixed. Costs use the additional shifts alone.</p>
          ${metrics(v.plan)}</details>`:''}`);
      const panel=()=>html('qrPlanTable',metrics(plans[$('qrPlan').value]));
      $('qrPlan').onchange=panel;panel();
      if(v)on('qrInspect',()=>{const node=$('qrCheckDetails');node.open=true;node.scrollIntoView?.({block:'nearest'});});
    }
    function metrics(plan){
      return `<div class="qrScroll"><table><thead><tr><th>Case</th><th>On time</th><th>Late</th><th>Open</th><th>Peak</th><th>First failure</th><th>Cost</th></tr></thead>
        <tbody>${Object.entries(plan.metrics).map(([key,x])=>`<tr><th>${labels[key]}</th><td>${num(x.onTime)}</td><td>${num(x.late)}</td>
        <td>${num(x.unfinished)}</td><td>${num(x.peak)}</td><td>${x.firstFailure?'Shift '+x.firstFailure.shift:'—'}</td><td>${x.failures?'Ineligible':money(x.total)}</td></tr>`).join('')}</tbody></table></div>`;
    }
    function chart(r){
      const {cases,settings:s}=r,{plan:p,cost:c,offer:o}=s.purchase;
      const max=Math.max(1,...cases.map(x=>Math.abs(x.advantage)));
      const onePair=cases.every(x=>x.purchase===cases[0].purchase&&x.alternative===cases[0].alternative);
      const pair=onePair?names[cases[0].purchase]+' vs '+names[cases[0].alternative]:'Lowest eligible costs on each side';
      return `<div class="line qrLegend"><b>Equipment over ${num(c.shifts)} shifts</b><span>${pair}</span></div>
        <div class="qrChart">${cases.map(({id,advantage:a,purchase,alternative},i)=>{
          const timing=(i%2?s.slower:o.target)+' s · '+(i>=2?s.stop:p.outage.duration)+' min stop';
          const effect=a>0?'Saves ':a<0?'Adds ':'Tied ';
          return `<div class="qrLine"><div><b>${labels[id]}</b><span>${timing}${onePair?'':' · '+names[purchase]+' vs '+names[alternative]}</span></div>
            <div class="qrTrack" aria-hidden="true"><i class="${a>=0?'qrLess':'qrMore'}" style="width:${49*Math.abs(a)/max}%"></i></div>
            <strong class="${a<0?'ctBad':''}">${effect}${money(Math.abs(a))}</strong></div>`;
        }).join('')}</div>`;
    }
    on('qrDemo',sample);on('qrOpen',()=>compute('current'));on('qrEdit',edit);
    on('qrSave',()=>{if(report)download('quote-risk.json',JSON.stringify(report,null,2));});
    return demo?sample():compute('current');
  }
  root.ShiftQuoteUI=Object.freeze({open});
})(globalThis);
