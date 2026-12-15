// A purchase is only competitive against the cheapest alternative that fits.
// All plan costs and the selectable pair of ledgers share one input.
(function(root){
  'use strict';
  const P=ShiftPurchase;
  const names={keep:'Current',route:'Route only',equipment:'Equipment only',both:'Route + equipment',
    dueKeep:'Deadline order',dueRoute:'Route + deadline order',dueEquipment:'Equipment + deadline order',dueBoth:'Route + equipment + deadline order'};
  const short={keep:'Current',route:'Route',equipment:'Equipment',both:'Both',
    dueKeep:'By due',dueRoute:'Route · due',dueEquipment:'Equip · due',dueBoth:'Both · due'};
  const tasks={dispatch:'Dispatch',handling:'Load and unload',intake:'Intake',exceptions:'Exception work'};
  const trials=[['dispatch',10,'Dispatch · 10 s'],['handling',1.25,'Transfer · 1.25 s'],['handling',1.5,'Transfer · 1.5 s']];
  const money=c=>{const n=Math.abs(c);return (c<0?'−':'')+'$'+Math.floor(n/100).toLocaleString('en-US')+(n%100?'.'+String(n%100).padStart(2,'0'):'');};
  const minutes=t=>(t/60000).toFixed(1);
  function create(api,display,center){
    const {$,on,txt,html,show,press,dialog,close,number,numeric,num,opt,btn,attempt}=api;
    let state,sequence=0;
    const gap=v=>v===null?'no comparison':v===0?'a tie':money(Math.abs(v))+(v>0?' less':' more');
    function pairs({decision:d,queue}){
      const result=[];
      function add(key,a,b,label){
        if(a&&b&&a!==b&&!result.some(([,x,y])=>x===a&&y===b))result.push([key,a,b,label]);
      }
      add('Best',d.alternative,d.purchase,'Cost comparison');
      add('Change','keep',d.best,'Current vs lowest cost');
      add('Route','keep','route','Route only');
      add('Quote','keep','equipment','Equipment only');
      if(queue)add('Queue','route','dueRoute','Queue on new route');
      add('Both','route','both','Upgrade on new route');
      return result;
    }
    function opening(data,options){
      const {plan,rows,cart}=options;
      const distance=options.offer?.distance??(cart.distance>5?5:3);
      run(data,{plan,rows,cart,cost:options.cost,offer:{...options.offer,distance},queue:options.queue});
    }
    function clear(){sequence++;state=null;show('purchase',false);}
    function run(data,options){
      const config=P.normalize(options);
      const token=++sequence;
      const scope={},g=P.study(options,scope);
      const big=(options.rows?.length??config.plan.volume)>5000;
      const count=config.queue?8:4;
      if(big)dialog('Testing '+count+' plans','<p id="pcProgress">Checking the current layout…</p><p class="fine">Close to cancel. Each run uses the same shipments.</p>');
      const progress=big?$('pcProgress'):null;
      function step(){
        if(sequence!==token||big&&(!$('modal').open||$('pcProgress')!==progress))return;
        const part=g.next();
        if(!part.done){
          if(big){
            txt('pcProgress',part.value.checks+' of '+count+' ledgers checked.');
            setTimeout(()=>attempt(step),0);
          }else step();
          return;
        }
        const report=part.value;
        const optionsForPair={...config,rows:options.rows};
        const choices=pairs(report),[,from,to]=choices[0];
        const pair=P.pair(optionsForPair,from,to,scope);
        state={data,report,pairs:choices,options:{...config,rows:pair.base.floor.rows},
          queueSettings:config.queue??state?.queueSettings??{extra:3,setup:0,perShift:0}};
        close();show('purchase',true);render();
        select(from,to,pair);
      }
      step();
    }
    function select(from,to,ready){
      const {data,options,report}=state;
      const paired=ready||P.pair(options,from,to);
      for(const [id,r] of [[from,paired.base],[to,paired.trial]]){
        if(['onTime','late','unfinished'].some(k=>report.metrics[id][k]!==r.summary[k]))throw Error('Replay disagrees with the purchase check.');
      }
      display({...data,plan:options.plan,policy:false,buy:{base:short[from],trial:short[to]}},paired);
      for(const [key,a,b] of state.pairs)press('pcPair'+key,a===from&&b===to);
      const {gained,lost}=paired;
      txt('pcTrace',lost.length?'Trace '+num(lost.length)+' lost ↗':gained.length?'Trace '+num(gained.length)+' gained ↗':'Trace items ↗');
      txt('pcSelected',names[from]+' → '+names[to]+' · '+num(gained.length)+' gained · '+num(lost.length)+' lost');
      if(!ready)center();
    }
    function render(){
      const {report:r}=state;
      const {decision:d,metrics:m,cost:c,plan:p,cart,offer:o,queue,original,comparison:x}=r;
      const task=tasks[o.kind],handling=o.kind==='handling';
      const current=handling?(cart.load===cart.unload?cart.load:cart.load+' / '+cart.unload):p.seconds[P.tasks[o.kind]];
      const caption=task+' '+current+' → '+o.target+' s'+(handling?' each':'')+' · Route '+cart.distance+' → '+o.distance+' m';
      const ids=Object.keys(m),best=m[d.best];
      const noService=best&&!best.delivered;
      const perfect=ids.filter(id=>m[id].onTime===m[id].offered);
      const minSpace=Math.min(...perfect.map(id=>m[id].peakOutside));
      const blocked=perfect.length&&minSpace>c.space;
      const headline=!best?(c.requireAll?'No plan meets both limits':'No plan fits the space limit'):noService?'Lowest cost delivers nothing':
        !d.alternative?'Only equipment plans qualify':!d.purchase?'Only plans without equipment qualify':
        d.advantage===0?'Same cost at this price':'Equipment costs '+gap(d.advantage);
      const message=!best?(c.requireAll&&!perfect.length?'Every plan misses at least one deadline. Try a different shift or layout.':
        'No qualifying comparison. Check waiting space or try a different layout.'):
        names[d.best]+' costs '+money(d.plans[d.best].total)+' over '+num(c.shifts)+' shifts. '+
        num(best.onTime)+' of '+num(best.offered)+' reach the bay on time per shift. Peak outside intake is '+num(best.peakOutside)+'.';
      const trade=x?(x.gained===0&&x.lost===0?'The lowest-cost plans with and without equipment meet exactly the same deadlines.':
        names[d.alternative]+' → '+names[d.purchase]+'. '+num(x.gained)+' newly on time and '+num(x.lost)+' newly missed.'):
        'A price comparison requires a qualifying plan on each side.';
      const noDue=queue&&P.dueIds.every(id=>m[id].peakOutside>c.space);
      const change=blocked?'Plans meeting every deadline need at least '+num(minSpace)+' waiting spaces. You allowed '+num(c.space)+'.':
        queue?(noDue?'Every deadline-order plan exceeds '+num(c.space)+' spaces. The smallest peak is '+
        num(Math.min(...P.dueIds.map(id=>m[id].peakOutside)))+'.':
        original.advantage===null?'Arrival order alone leaves no comparable pair.':
        'With arrival order only, the equipment '+(original.advantage===0?'breaks even':'costs '+gap(original.advantage))+'.'):'';
      const service=best&&(best.lost||best.special||noService)?
        'Check service before choosing. Current deadlines lost '+num(best.lost)+'. Items set aside '+num(best.special)+'.':'';
      const controls=p.priority?'<p class="fine">This floor already uses deadline order. Select an arrival-order floor to compare both policies.</p>':
        `<div class="pcExamples"><div class="fine">Extra time to pick by deadline</div>
          <div class="line">${[null,1,3,4].map((s,i)=>`<button id="pcDue${i}" aria-pressed="${s===null?!queue:s===queue?.extra}">${s===null?'Off':'+'+s+' s'}</button>`).join('')}</div>
          <p id="pcAssumption">${queue?'Testing +'+queue.extra+' s per item, '+money(queue.setup)+' setup and '+money(queue.perShift)+' per shift.':'Only arrival order is included.'}</p></div>`;
      const volumes=[2000,2050,2100];
      const volumeControls=state.data.syntheticDemo?volumes.map(v=>`<button id="pcVol${v}" aria-pressed="${p.volume===v}">${num(v)}</button>`).join(''):'';
      const row=id=>{
        const v=m[id],q=d.plans[id];
        return `<tr class="${id===d.best?'pcBest':''}">
          <th scope="row">${names[id]}${id===d.best?'<small>Lowest cost</small>':''}</th>
          <td><strong>${num(v.onTime)}</strong>${c.requireAll&&v.onTime<v.offered?'<small class="ctBad">Misses</small>':''}<div class="pcBar"><i style="width:${100*v.onTime/v.offered}%"></i></div></td>
          <td class="pcWide">${num(v.late)}</td><td>${num(v.unfinished)}</td>
          <td class="${v.peakOutside>c.space?'ctBad':''}">${num(v.peakOutside)}${v.peakOutside>c.space?'<small>Over limit</small>':''}</td>
          <td>${money(q.total)}</td></tr>`;
      };
      const a=m.keep.bound,b=m.route.bound;
      const bound=a&&b?`<b>${num(a.trips)} trips minimum</b> · Even with full batches and empty-cart speed, the current route needs ${minutes(a.minimumMs)} min and the alternative needs ${minutes(b.minimumMs)} min. The shift lasts ${p.minutes} min. This assumes current equipment and skips breaks and waiting.`:
        'The empty cart cannot complete this route with these settings. Check the motion assumptions.';
      const {pairs}=state;
      const limit=r.queueSetupLimit;
      const sensitivity=blocked?'Check whether the floor can safely hold '+num(minSpace)+' waiting items. A higher limit here does not create physical space.':
        queue&&limit!=null?
        (limit<0?'Even with free setup, deadline order costs more.':
        'At '+money(queue.perShift)+' per shift, the best deadline-order plan ties the best arrival-order plan at '+money(limit)+' in one-time queue setup costs.')+
        ' Time the extra work needed to reach each item during your busiest wave.':
        noDue?'Try a smaller pickup delay only if your staff can reach the right item in that time. Measure the peak queue outside intake.':
        'Confirm travel, loading and unloading times with a working cart. Check clearance and congestion during the busiest wave.';
      state.headline=headline;
      html('purchase',`<div class="card pcTop">
        <div class="pcHeadline">
          <div class="pcEyebrow">${money(c.price)} equipment quote · ${num(c.shifts)} shifts</div>
          <div id="pcEvidence" role="status">Scenario only · No recorded baseline checked</div>
          <h2 id="pcVerdict" aria-live="polite">${headline}</h2><p id="pcFinding">${message}</p>
          <p id="pcTrade" class="${x?.lost?'pcWarn':''}">${trade}</p>
          ${service?'<p class="pcWarn">'+service+'</p>':''}
          ${change?'<p id="pcChange">'+change+'</p>':''}
          <button class="link" id="pcWhy">See costs and break-even price ↗</button>
          ${controls}
          <div class="pcExamples"><div class="fine">Test another task at the same price</div>
          <div class="line">${trials.map((t,i)=>`<button id="pcTry${i}" aria-pressed="${o.kind===t[0]&&o.target===t[1]}">${t[2]}</button>`).join('')}</div></div>
        </div>
        <div class="pcTable">
          <div class="line"><h2>${num(m.keep.offered)} items per shift</h2><span>${r.checks} plans checked</span></div>
          <div class="line pcLimits">
            ${volumeControls?'<div class="line seg" role="group" aria-label="Synthetic shift volume">'+volumeControls+'</div>':''}
            <button id="pcRequire" aria-pressed="${!!c.requireAll}">${c.requireAll?'✓ All deadlines required':'Require all deadlines'}</button>
          </div>
          <div class="sub" id="pcCaption">${caption}</div>
          <table aria-label="Costs and shift outcomes"><thead><tr><th scope="col">Plan</th><th>On time</th><th class="pcWide">Late</th><th>Open</th><th>Outside<br>limit ${num(c.space)}</th><th>Cost over<br>${num(c.shifts)} shifts</th></tr></thead>
          <tbody id="pcRows">${ids.map(row).join('')}</tbody></table>
          <p class="fine">Open items are unfinished at cutoff. The outside limit always applies. Costs assume ${money(c.routeCost)} for the route, ${money(c.perShift)} per equipment shift, ${money(c.lateCost)} per late item and ${money(c.unfinishedCost)} per unfinished item.</p>
          <div class="pcChecks"><button id="pcContinuity" class="dark">Test stop recovery ↗</button><button id="pcSearch">Find a workable plan ↗</button><button id="pcRisk">Stress test the quote ↗</button><button id="pcBacktest">Check recorded shifts ↗</button>
          <button id="pcMoreDays">Check peak space across shifts ↗</button></div>
        </div></div>
        <div class="card pcReason"><div><h3>Can one cart finish?</h3><p id="pcBound">${bound}</p></div>
          <div><h3>Waiting for staging space</h3><p id="pcBlock">Dispatch positions spend <b>${minutes(m.keep.blockedMs)} min</b> blocked now, <b>${minutes(m.equipment.blockedMs)} min</b> with equipment alone and <b>${minutes(m.route.blockedMs)} min</b> with the route alone. Time is summed across ${p.staff[3]} positions.</p></div>
          <div><h3>What to check on site</h3><p id="pcSensitivity">${sensitivity}</p></div></div>
        <div class="line pcReplay"><div><h2>Compare in 3D</h2><p id="pcSelected"></p></div>
          <div class="line pcPairs">${pairs.map(([key,,,label])=>`<button id="pcPair${key}">${label}</button>`).join('')}<button id="pcTrace" class="dark">Trace items ↗</button></div>
        </div>`);
      on('pcRequire',()=>attempt(()=>{
        run(state.data,{...state.options,cost:{...c,requireAll:!c.requireAll}});
        $('pcRequire')?.focus();
      }));
      if(state.data.syntheticDemo)for(const volume of volumes)on('pcVol'+volume,()=>attempt(()=>{
        if(p.volume===volume)return;
        // Only the bundled demo may regenerate arrivals. Never scale an import.
        const plan={...p,volume},before=state.data.before;
        const data={...state.data,plan,before:{...before,data:{...before.data,plan}}};
        run(data,{...state.options,plan,rows:undefined});
        $('pcVol'+volume)?.focus();
      }));
      trials.forEach(([kind,target],i)=>on('pcTry'+i,()=>attempt(()=>{
        if(o.kind===kind&&o.target===target)return;
        run(state.data,{...state.options,offer:{...o,kind,target}});
        $('pcTry'+i)?.focus();
      })));
      if(!p.priority)[null,1,3,4].forEach((extra,i)=>on('pcDue'+i,()=>attempt(()=>{
        if((queue?.extra??null)===extra)return;
        run(state.data,{...state.options,queue:extra===null?undefined:{...state.queueSettings,extra}});
        $('pcDue'+i)?.focus();
      })));
      on('pcContinuity',()=>continuity());on('pcSearch',()=>search());on('pcRisk',()=>risk());
      on('pcBacktest',()=>backtest());
      on('pcMoreDays',()=>space());
      on('pcWhy',explain);
      for(const [key,a,b] of pairs)on('pcPair'+key,()=>attempt(()=>select(a,b)));
      on('pcTrace',()=>$('ctTrace').click());
    }
    function explain(){
      const {decision:d,cost:c,metrics:m,comparison:x,cart,plan,offer,queue}=state.report;
      const breakdown=id=>{
        const v=m[id],q=d.plans[id];
        return `<tr><td>${names[id]}</td><td>${money(q.upfront)}</td><td>${num(v.late)}</td><td>${num(v.unfinished)}</td><td>${money(q.recurring)}</td><td>${money(q.total)}</td></tr>`;
      };
      dialog('What the quote has to beat',`<p>Each plan pays for its installation once, then repeats the same shift ${num(c.shifts)} times. Prices are USD assumptions. Replace the examples with measured costs, task times and usable space.</p>
        <div class="pcScroll"><table><thead><tr><th>Plan</th><th>Up front</th><th>Late</th><th>Open</th><th>Per shift</th><th>Total</th></tr></thead>
        <tbody>${Object.keys(m).map(breakdown).join('')}</tbody></table></div>
        <p>Installation includes ${money(c.price)} for the equipment or ${money(c.routeCost)} to move the route, combined when both change. Each shift adds ${money(c.perShift)} if equipped, ${money(c.lateCost)} for each delivered late, and ${money(c.unfinishedCost)} for each still open. Each item has one outcome.</p>
        ${queue?`<p>Deadline order adds ${money(queue.setup)} once, ${money(queue.perShift)} per shift and ${queue.extra} s per item at intake, even after an intake upgrade. Upstream staff must have access to the earliest due item. Cart staging stays in arrival order.</p>`:''}
        ${x?`<h3>${names[d.alternative]} → ${names[d.purchase]}</h3>
        <p>${num(x.gained)} newly on time and ${num(x.lost)} newly missed in one shift. The change in cost per shift is ${money(d.plans[d.purchase].recurring-d.plans[d.alternative].recurring)}. ${d.maxPrice<0?'No nonnegative purchase price breaks even in this period.':'The break-even installed price is '+money(d.maxPrice)+'.'} A tie favors no purchase. ${d.payback===null?'The purchase does not stay ahead over time.':d.payback===0?'No extra upfront spend.':'Payback at the quoted price takes '+num(d.payback)+' shifts for this pair.'}</p>`:'<p>There is no comparison within the selected limits. Check the peak outside queue and missed deadlines before valuing an upgrade.</p>'}
        <h3>What stays fixed</h3>
        <p>Same deadlines, ${plan.staff.reduce((a,b)=>a+b,0)} floor staff, one dedicated cart operator, ${cart.spaces} staging slots and ${cart.pause} min off. The quote replaces ${tasks[offer.kind].toLowerCase()} time only. ${plan.benchHandling?'Extra bench handling on regular items stays in both models.':''} No one is removed from payroll.</p>
        <p>For the route check, the fastest possible loaded travel is bounded by the empty trip. Include loading, travel and unloading on every trip. Add a return and two turns except on the last one. Actual loads, waiting, exceptions and breaks can increase time. Passing this check cannot guarantee completion.</p>
        <p class="fine">${c.requireAll?'Only plans meeting every deadline qualify.':'The cost ranking allows newly missed deadlines. Shift planner protections apply to its own search.'} The outside space limit filters results after the run. It does not reroute arrivals. The calculation omits financing, taxes, resale and costs outside the inputs. Test actual clearance, timing, demand and operating costs before committing funds.</p>`,true);
    }
    function edit(){
      const {offer:o,cost:c,plan,cart}=state.report;
      const amount=(key,label,value=c[key])=>number('pc'+key,label,value/100,0,100000000,.01);
      const q=state.queueSettings;
      const option=([kind,name])=>opt(kind,name+' · '+(kind==='handling'?cart.load+' / '+cart.unload:plan.seconds[P.tasks[kind]])+' s now',o.kind);
      dialog('Test an equipment quote',`<p>Replace the example prices and cycle times with your own estimates. Only the selected task changes. Staff, downtime and all arrivals stay the same.</p>
        <div class="fields"><label>Task<select id="pcKind">${Object.entries(tasks).map(option).join('')}</select></label>
          ${number('pcTarget','Quoted time (s)',o.target,.1,3600,.001)}</div>
        <div class="fine" id="pcTaskNote"></div>
        <h3>Installed and operating costs · USD</h3>
        <div class="fields">${amount('price','Installed equipment')}${amount('perShift','Extra cost per shift')}
          ${number('pcDistance','Alternative route (m) · now '+cart.distance,o.distance,3,40,.001)}${amount('routeCost','One-time route change')}</div>
        ${plan.priority?'':`<h3>Test a change in queue order</h3>
        <div class="fields"><label>Upstream queues<select id="pcQueue">${opt('off','Arrival order only',state.report.queue?'on':'off')}${opt('on','Compare both orders',state.report.queue?'on':'off')}</select></label>
          ${number('pcExtra','Added seconds per pickup',q.extra,0,3600,.001)}</div>
        <div class="fields">${amount('Setup','Queue setup',q.setup)}${amount('Running','Queue cost per shift',q.perShift)}</div>
        <p class="fine">Apply these costs only to deadline order. Include training, queue access and software where needed.</p>`}
        <h3>What does a missed cutoff cost?</h3>
        <div class="fields">${amount('lateCost','Per late delivery')}${amount('unfinishedCost','Per unfinished item')}
          ${number('pcShifts','Repeated shifts',c.shifts,1,1000000)}${number('pcSpace','Outside waiting spaces',c.space,0,100000)}</div>
        <p class="fine">Late and unfinished are separate outcomes. Outside space counts units, independent of internal buffers. Setting a limit screens out plans that exceed it.</p>
        ${btn('pcApply','Compare plans','dark')}`,true);
      function hint(){
        const handling=$('pcKind').value==='handling';
        txt('pcTaskNote',handling?'Seconds for each end of a trip. Both loading and unloading take this time per batch.':'Seconds per item at this task. Keep any separate bench handling allowance outside the quote.');
        $('pcTarget').min=handling?1:.1;$('pcTarget').max=handling?120:3600;
      }
      hint();$('pcKind').onchange=hint;
      if(!plan.priority){
        const toggle=()=>{for(const id of ['pcExtra','pcSetup','pcRunning'])$(id).disabled=$('pcQueue').value!=='on';};
        $('pcQueue').onchange=toggle;toggle();
      }
      on('pcApply',()=>attempt(()=>{
        const cost={...c,shifts:numeric('pcShifts'),space:numeric('pcSpace')};
        if(cost.shifts>1000000||cost.space>100000)throw Error('Use at most 1,000,000 shifts and 100,000 outside spaces.');
        function dollars(key){
          const v=numeric('pc'+key),cents=Math.round(100*v);
          if(v<0||v>100000000||cents/100!==v)throw Error('Use amounts from $0 to $100,000,000 with at most two decimals.');
          return cents;
        }
        for(const key of ['price','perShift','routeCost','lateCost','unfinishedCost'])cost[key]=dollars(key);
        const queue=!plan.priority&&$('pcQueue').value==='on'?
          {extra:numeric('pcExtra'),setup:dollars('Setup'),perShift:dollars('Running')}:undefined;
        const offer={kind:$('pcKind').value,target:numeric('pcTarget'),distance:numeric('pcDistance')};
        run(state.data,{...state.options,offer,cost,queue});
      }));
    }
    function space(demo=false){
      return ShiftSpaceUI.open(api,{...state.options,decision:state.report.decision},names,money,demo);
    }
    function appointment(){return ShiftAppointmentUI.open(api,money);}
    function continuity(demo=false){
      return ShiftContinuityUI.open(api,state.options,money,demo,state.evidence?.status);
    }
    function search(demo=false){
      return ShiftPlanUI.open(api,state.options,names,money,demo,state.evidence?.status);
    }
    function risk(demo=false){
      return ShiftQuoteUI.open(api,state.options,names,money,demo,state.evidence?.status);
    }
    function backtest(demo=false){
      const current=state;
      return ShiftBacktestUI.open(api,current.options,demo,report=>{
        if(state!==current)return;
        current.evidence=report;
        const failed=report?.status==='mismatch',missing=report?.status==='incomplete';
        const label=failed?'Baseline outside limits':missing?'Incomplete baseline':
          report?'Baseline within sample limits':'No recorded baseline checked';
        txt('pcEvidence','Scenario only · '+label+(report?' · '+report.checks+' shift'+(report.checks===1?'':'s'):''));
        $('pcEvidence').classList.toggle('pcCaution',failed||missing);
        txt('pcVerdict',failed?'Model missed recorded events':missing?'Baseline needs more evidence':current.headline);
      });
    }
    return {opening,clear,edit,explain,space,backtest,risk,search,continuity,appointment,summary:()=>state.evidence?
      {...state.report,baselineCheck:state.evidence}:state.report};
  }
  root.ShiftPurchaseUI=Object.freeze({create});
})(globalThis);
