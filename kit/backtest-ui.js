// The synthetic exercise is isolated from the imported baseline. Only the
// latter can attach an evidence result to the active equipment comparison.
(function(root){
  'use strict';
  const B=ShiftBacktest,I=ShiftReplayInput;
  const demoNames=['Slower intake','Slower loading','Longer stop'];
  const demoNotes=[
    'Intake took 11.25 s instead of 11 s per item. The same 2,000 deadlines were met, but the extra quarter second filled the waiting area.',
    'Loading and unloading each took 3.5 s per trip instead of 2.5 s. The last 16 parcels were still open at cutoff.',
    'Dispatch stopped for 40 minutes instead of 18. The model promised 125 parcels that did not make their deadlines.'
  ];
  const titles={incomplete:'Missing evidence',mismatch:'Outside limits',within:'Within limits'};
  const units=v=>v===null?'—':v.toLocaleString('en-US');
  const seconds=v=>v===null?'—':Number((v/1000).toFixed(3))+' s';
  const elapsed=ms=>ms>=60000?Math.floor(ms/60000)+' min '+seconds(ms%60000):seconds(ms);
  function open(api,options,demo,attach){
    const {$,html,txt,esc,dialog,on,press,number,numeric,opt,attempt,download,time}=api;
    const {plan,cart,cost,rows}=options;
    const stamp=t=>t===null?'Open':time(t)+'.'+String(t%1000).padStart(3,'0');
    const initial={...B.defaults,space:cost.space};
    let generation=0;
    dialog('Check the model against recorded shifts',`<div id="btRoot">
      <div class="line btNav"><div class="line seg">
        <button id="btDemo">Synthetic test</button><button id="btLocal">Use local data</button>
      </div><button class="link" id="btSave" hidden>Save report</button></div>
      <div id="btView"></div></div>`,true);
    const anchor=$('btRoot');
    const active=token=>token===generation&&$('modal').open&&$('btRoot')===anchor;
    function reset(isDemo){
      generation++;txt('error','');$('btSave').hidden=true;
      press('btDemo',isDemo);press('btLocal',!isDemo);
      $('modal').scrollTop=0;
      return generation;
    }
    function settings(){
      const limits={space:cost.space,minShifts:numeric('btMinimum'),maxP95s:numeric('btTime'),
        maxWrongBps:Math.round(numeric('btPct')*100),maxQueueError:numeric('btError')};
      if(limits.maxWrongBps/100!==numeric('btPct'))throw Error('Enter an error percentage to two decimal places.');
      return B.normalize({plan,cart,limits});
    }
    function local(){
      reset(false);
      html('btView',`<div class="btForm"><h3>1. Confirm the current operation</h3>
        <p>${plan.minutes} min · ${plan.staff.reduce((x,y)=>x+y,0)} floor staff + 1 cart operator · ${cart.distance} m each way · ${plan.priority?'Deadline order':'Arrival order'}<br>
        ${plan.seconds[0]} s intake before bench handling · ${cart.load} / ${cart.unload} s per trip to load / unload · ${units(cost.space)} spaces outside intake</p>
        <p class="fine">This uses the current plan from Before you buy. The synthetic test uses its own settings. Choose the floor and cart that handled these shifts. The equipment quote stays out of this test. Return to Shift or Cart to change the current plan. Set the outside limit in Edit quote &amp; costs.</p>
        <h3>2. Set limits before opening the results</h3>
        <div class="fields">
          ${number('btMinimum','Minimum shifts',initial.minShifts,1,100)}
          ${number('btPct','Wrong outcomes per shift (%)',initial.maxWrongBps/100,0,100,.01)}
          ${number('btTime','95th percentile timing error (s)',initial.maxP95s,0,86400)}
          ${number('btError','Largest queue error (items)',initial.maxQueueError,0,100000)}
        </div>
        <p class="fine">These example limits are editable. A missed overflow or false overflow alarm always fails. Missing observations prevent a pass. Use untouched shifts from the same operation.</p>
        <div class="line btButtons"><button id="btConfig">Save settings</button>
        <button id="btManifest">Arrival template</button><button id="btBlank">Blank observations</button></div>
        <h3>3. Match two anonymous CSV files</h3>
        <div class="fields"><label>Arrivals<input type="file" id="btInput" accept=".csv,text/csv"></label>
        <label>Recorded outcomes<input type="file" id="btActual" accept=".csv,text/csv"></label></div>
        <p class="fine">Use the same shift code and reference in both files. Include arrivals that never reached intake. Up to 100 shifts, 100,000 rows per shift and 250,000 total. Local processing only.</p>
        <details><summary>File format and event definitions</summary>
          <pre>${I.manifestHeader}
D1,A01,0,600,8,620,400,320,0</pre>
          <pre>${I.observationHeader}
D1,A01,20.5,403.7</pre>
          <p>Use elapsed seconds from the start of each shift. Arrival is entry to the outside queue. Intake is admission to the internal waiting area. Bay is the end of unloading. Enter OPEN for work still unfinished at cutoff. UNKNOWN or blank means the time is missing. Include every arrival, even if it never entered.</p>
          <p>The two templates contain the open shift's anonymous rows. Use settings and arrivals with the command-line freeze tool for an exact input receipt before checking observed times.</p>
        </details>
        <button id="btCheck" class="dark wide">Check recorded shifts</button></div>`);
      on('btConfig',()=>attempt(()=>download('baseline.json',JSON.stringify(settings(),null,2))));
      const template=()=>I.templates([{shift:'D1',rows}],plan.minutes);
      on('btManifest',()=>attempt(()=>download('arrivals.csv',template().manifest)));
      on('btBlank',()=>attempt(()=>download('observations.csv',template().observations)));
      on('btCheck',()=>execute(false));
    }
    async function execute(sample){
      const token=reset(sample),localRows=[];
      const record=entry=>localRows.push(entry);
      try{
        let g;
        if(sample)g=B.rehearsal(record);
        else{
          attach(null);
          const config=settings(),files=[$('btInput').files?.[0],$('btActual').files?.[0]];
          if(files.some(f=>!f||f.size>48000003))throw Error('Choose both CSV files, up to 48 MB each.');
          $('btCheck').disabled=true;
          let csv;
          try{csv=await Promise.all(files.map(f=>f.text()));}
          catch{throw Error('Cannot read the selected CSV files.');}
          if(!active(token))return;
          g=B.study(config,csv[0],csv[1],record);
        }
        html('btView','<div class="btProgress"><h3 id="btStatus" aria-live="polite">Matching arrivals and outcomes…</h3><p>Close to cancel. A partial run cannot qualify.</p></div>');
        for(;;){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(!active(token))return;
          const step=g.next();
          if(!step.done){txt('btStatus','Checked '+step.value.done+' of '+step.value.total+' shifts');continue;}
          const report=step.value;
          render(report,localRows);
          if(!sample)attach(report);
          return;
        }
      }catch(err){
        if(!active(token))return;
        if($('btCheck'))$('btCheck').disabled=false;
        else{
          html('btView','<p>Check stopped. No partial results are shown.</p><button id="btAgain">Return to inputs</button>');
          on('btAgain',local);
        }
        txt('error',err.message);
      }
    }
    function render(r,inspect){
      const demo=r.source==='synthetic',n=r.days.length,t=r.total,L=r.settings.limits;
      const missed=r.days.filter(d=>d.queue?.missedOverflow).length;
      const falseAlarms=r.days.filter(d=>d.queue?.falseOverflow).length;
      const dayTitle=i=>demo?demoNames[i]:'Shift '+(i+1)+' · '+inspect[i].shift;
      const explanation=demo?'Demonstration only. The comparison records come from three deliberately changed simulator runs.':
        r.status==='incomplete'?'Resolve the evidence gaps before interpreting the result.':
        r.status==='mismatch'?'Review these discrepancies before relying on the purchase estimate.':
        'The baseline met the entered limits on this sample. The proposed machinery still needs independent evidence.';
      const badge=demo?'Synthetic exercise':'Imported records';
      const block=(key,v)=>`<div><strong>${v}</strong><span>${key}</span></div>`;
      html('btView',`<div class="btSummary">
        <div class="btTag">${badge} · ${n} ${n===1?'shift':'shifts'} · ${units(t.items)} arrivals</div>
        <h3 id="btResult">${titles[r.status]}</h3>
        <div class="btFacts">${block('Predicted on time, missed',units(t.falseOnTime))}${block('Predicted miss, on time',units(t.falseMiss))}
        ${block('Shifts with missed overflow',r.queueDays?missed+' / '+r.queueDays:'—')}${block('Shifts with false alarms',r.queueDays?falseAlarms+' / '+r.queueDays:'—')}</div></div>
        <p class="fine btNote">${explanation} ${r.gaps.length?r.gaps.map(k=>B.labels[k]).join(' · ')+'.':''}</p>
        <div class="line btDays" id="btDays">${demo?r.days.map((_,i)=>`<button id="btDay${i}">${i+1}. ${demoNames[i]}</button>`).join(''):
        `<label>Inspect shift<select id="btPick">${r.days.map((d,i)=>opt(String(i),dayTitle(i)+' · '+titles[d.status],i===0?'0':'')).join('')}</select></label>`}</div>
        <div id="btDetail"></div>
        <details><summary>Scoring rules and coverage</summary>
          <p>${units(t.scored)} of ${units(t.items)} bay outcomes scored. ${units(t.paired)} paired unload times. ${units(t.unknownIntake)} unknown intake times and ${units(t.unknownBay)} unknown bay times. Queue comparisons cover ${r.queueDays} of ${n} shifts.</p>
          <p>For each shift, at most ${L.maxWrongBps/100}% of matched outcomes can differ among on time, late and still open. The 95th percentile absolute error must be at most ${L.maxP95s} seconds on deliveries completed in both records. The largest simultaneous queue error must be at most ${L.maxQueueError} items. An overflow predicted on just one side always fails.</p>
          <p>Minimum ${L.minShifts} shifts. A missing timestamp or a shift with no paired deliveries blocks a pass. Each shift has its own cutoff. The calculator cannot verify that observations are independent or that equipment will work as quoted.</p>
          <p class="fine">The report includes settings, aggregate outcomes and queue profiles. It excludes reference codes and individual records. Keep operational results private.</p>
        </details>`);
      $('btSave').hidden=false;
      on('btSave',()=>download('baseline-'+(demo?'demo':'report')+'.json',JSON.stringify(r,null,2)));
      const select=i=>{
        const d=r.days[i],s=d.summary,q=d.queue,x=inspect[i];
        if(demo)r.days.forEach((_,j)=>press('btDay'+j,j===i));
        else $('btPick').value=String(i);
        const reasons=[...d.gaps,...d.failures].map(k=>B.labels[k]);
        const finding=q?.missedOverflow&&!q.missedOverMs?'The model missed an overflow at the exact shift cutoff.':
          q?.missedOverflow?'The model missed '+elapsed(q.missedOverMs)+' above the '+units(L.space)+'-item limit. First missed at '+stamp(q.missedOverflowAt)+'.':
          q?.falseOverflow?'The model first signaled an overflow in error at '+stamp(q.falseOverflowAt)+'.':
          !q?'Missing intake times prevent a queue comparison.':
          s.falseOnTime?'Missed deadlines the model did not predict · '+units(s.falseOnTime)+'.':
          s.wrong?'Delivery outcomes differed for '+units(s.wrong)+' of '+units(s.scored)+' matched items.':
          !q.observed.overMs&&q.observed.peak<=L.space?'Both queues stayed within the space limit.':'Both records agree on when the queue exceeded the limit.';
        const events=x.outliers.length?x.outliers:x.largest?[x.largest]:[];
        const rows=events.map(o=>`<tr><th>${esc(o.ref)}</th><td>${stamp(o.due)}</td><td>${stamp(o.predicted)}</td><td>${stamp(o.bay)}</td></tr>`).join('');
        const labels=['On time','Late','Open'];
        const matrix=d.matrix.map((row,j)=>`<tr><th>${labels[j]}</th>${row.map((v,k)=>`<td class="${j!==k&&v?'ctBad':''}">${units(v)}</td>`).join('')}</tr>`).join('');
        html('btDetail',`<div class="btReason"><b>${finding}</b>${demo?'<p>'+demoNotes[i]+'</p>':''}</div>
          ${q?chart(q,L.space,r.settings.plan.minutes,demo):''}
          <div class="btMetrics">
          ${block('On time · model / '+(demo?'test':'record'),units(s.modelOnTime)+' / '+units(s.observedOnTime))}
          ${block('Wrong outcomes',units(s.wrong)+' / '+units(s.scored))}
          ${block('95th percentile error',seconds(d.times.p95Ms))}
          ${block('Predicted done, still open',units(s.falseComplete))}</div>
          <div class="btFlags">${reasons.length?reasons.join(' · '):'This shift meets the entered limits.'}</div>
          <details><summary>Outcome matrix and individual examples</summary>
          <p class="fine">Rows are model predictions. Columns are ${demo?'simulated test outcomes':'recorded outcomes'}. A wrong on-time prediction can also be a wrong completion.</p>
          <table><thead><tr><th>Model</th><th>On time</th><th>Late</th><th>Open</th></tr></thead><tbody>${matrix}</tbody></table>
          <p>${units(s.paired)} unloads in both records. Mean absolute error ${seconds(d.times.maeMs)}. Mean signed error ${seconds(d.times.biasMs)} (negative means early). Standard items had ${units(d.groups.standard.wrong)} errors among ${units(d.groups.standard.scored)} scored. Exceptions had ${units(d.groups.exceptions.wrong)} among ${units(d.groups.exceptions.scored)}.</p>
          ${d.groupedMass?'<p>Conveyor cycles use grouped mass profiles on this manifest.</p>':''}
          ${events.length?`<h3>${x.outliers.length?'First '+events.length+' outcome differences':'Largest timing error'}</h3>
          <div class="btScroll"><table><thead><tr><th>Reference</th><th>Due</th><th>Model</th><th>${demo?'Test':'Record'}</th></tr></thead><tbody>${rows}</tbody></table></div>`:''}
          </details>`);
      };
      if(demo)r.days.forEach((_,i)=>on('btDay'+i,()=>select(i)));
      else $('btPick').onchange=()=>select(Number($('btPick').value));
      select(demo?0:Math.max(0,r.days.findIndex(d=>d.status!=='within')));
    }
    function chart(q,space,minutes,demo){
      const a=q.model,b=q.observed,cap=Math.max(1,a.peak,b.peak,space)*1.09;
      const y=x=>Math.round((1-x/cap)*1080)/10;
      const path=s=>s.map((v,i)=>(i?'V':'M0 ')+y(v)+'H'+((i+1)*8)).join('');
      const end=minutes*60000;
      const label=demo?'Test':'Recorded';
      return `<div class="btLegend"><b>Outside intake${b.peak>space?' · <strong>'+units(b.peak-space)+' over capacity</strong>':''}</b><span>Model · ${units(a.peak)} peak</span><span>${label} · ${units(b.peak)} peak</span></div>
        <svg class="btChart" viewBox="0 0 768 108" preserveAspectRatio="none" role="img" aria-label="Model peak ${a.peak}, ${label} peak ${b.peak}, limit ${space}">
        <path d="M0 ${y(space)}H768" stroke="#6b7980" stroke-dasharray="5 4"/>
        <path d="${path(b.series)}V108H0Z" fill="#f28b4922"/>
        <path d="${path(b.series)}" fill="none" stroke="#c65317" stroke-width="2.4" vector-effect="non-scaling-stroke"/>
        <path d="${path(a.series)}" fill="none" stroke="#00695d" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>
        <div class="line btAxis">${[0,1,2,3,4].map(i=>'<span>'+time(end*i/4).slice(0,5)+'</span>').join('')}</div>
        <div class="fine">Dashed line at ${units(space)}. Peaks in 96 time intervals. Exact events drive the test. Largest undercount ${units(q.maxUnder)}, overcount ${units(q.maxOver)}.</div>`;
    }
    on('btDemo',()=>execute(true));on('btLocal',local);
    return demo?execute(true):local();
  }
  root.ShiftBacktestUI=Object.freeze({open});
})(globalThis);
