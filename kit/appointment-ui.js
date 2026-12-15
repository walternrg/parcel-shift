// Compare the same anonymous parcels before and after one appointment change.
(function(root){
  'use strict';
  const A=ShiftAppointment,C=ShiftContinuity,I=ShiftReplayInput,R=ShiftQuoteRisk;
  const why={service:'Deadlines',space:'Outside capacity',reserve:'Screening reserve',break:'Break past cutoff'};
  const rate=m=>Math.floor(10000*m.onTime/m.offered)/100+'%';
  const hm=m=>[Math.floor(m/60),m%60].map(x=>String(x).padStart(2,'0')).join(':');
  const worst=x=>Math.max(...x.cases.map(k=>k.worst.peak));
  const failures=x=>x.reasons.map(k=>why[k]).join(', ');
  function open(api,money,initial){
    const {$,html,txt,on,press,number,numeric,dialog,opt,num,time,download}=api;
    let config=A.example(),configured=!!initial,worker=null,token=0,report=null,selectedCase=0;
    if(initial){
      const b=initial.base,end=b.plan.minutes*60;
      const first=Math.max(0,b.earliest-20);
      config={...config,...initial,from:Math.floor(end*.32),to:Math.ceil(end*.41),maxAdvance:0,slip:0,first,
        last:Math.min(first+120,b.latest+1,b.plan.minutes-b.stop),reserve:0};
    }
    dialog('Prevent queue overflow',`<div id="apRoot">
      <div class="line cnNav"><div class="line seg"><button id="apDemo">5 min delay</button><button id="apExtra">10 min delay</button><button id="apEdit">Test your shifts</button></div>
      <button class="link" id="apSave" hidden>Save report</button></div>
      <div id="apView"></div></div>`,true);
    const anchor=$('apRoot'),alive=t=>t===token&&$('modal').open&&$('apRoot')===anchor;
    function reset(mode){
      worker?.terminate();worker=null;report=null;token++;
      $('apSave').hidden=true;txt('error','');$('modal').scrollTop=0;
      press('apDemo',mode==='demo');press('apExtra',mode==='extra');press('apEdit',mode==='edit');
      return token;
    }
    if($('modal').removeEventListener){
      const close=()=>{
        if($('modal').open&&$('apRoot')===anchor)return;
        $('modal').removeEventListener('close',close);
        token++;worker?.terminate();worker=null;
      };
      $('modal').addEventListener('close',close);
    }
    function edit(){
      reset('edit');
      const s=config,b=s.base,p=b.plan,max=p.minutes-b.stop;
      const field=(k,label,v,lo,hi)=>number('ap'+k,label,v,lo,hi);
      const choices=C.layouts(b).map(z=>opt(z.index,z.distance+' m · '+z.exceptions+' from exceptions + '+z.staging+
        ' from staging to intake · '+money(z.setup)+(z.setup>b.budget?' · over budget':''),s.index)).join('');
      html('apView',`<div class="cnEdit">
        <h3>Hold the operation fixed</h3>
        <p>${initial?'From your stop recovery setup':'Example floor and cart'} · ${p.minutes} min · ${p.staff.reduce((a,n)=>a+n,0)} floor staff + 1 cart operator · ${b.cart.pause} min break · ${b.space} outside places · ${b.minBps/100}% on time.</p>
        <label>Layout to test<select id="apIndex">${choices}</select></label>
        <p class="fine">Select only a feasible layout. To change equipment or service limits, start in Before you buy → Test stop recovery → Test a fix.</p>
        <h3>Which arrivals can move?</h3>
        <p>Enter original elapsed times in seconds. Every arrival from the start up to but excluding the end moves together. Only move freight the supplier can actually release earlier. Promised times stay fixed.</p>
        <div class="fields">
        ${field('From','Start (s)',s.from,0,p.minutes*60-1)}${field('To','End (s)',s.to,1,p.minutes*60)}
        ${field('Max','Maximum advance (min)',s.maxAdvance,0,120)}
        ${field('Step','Search step (min)',s.step,1,120)}${field('Slip','Supplier delay (min)',s.slip,0,10)}
        ${field('Reserve','Spare places for screening',s.reserve,0,b.space)}</div>
        <p class="fine">Use at most 12 steps. Delay cannot exceed a step or the maximum advance. Set both maximum and delay to zero for fixed arrivals.</p>
        <label class="apConsent"><input type="checkbox" id="apConfirm">The supplier can advance every eligible arrival by the maximum in both files.</label>
        <h3>Challenge the selected time</h3>
        <p>${p.outage.station} · ${[...new Set([p.outage.duration,b.stop])].filter(Boolean).join(' or ')} min stops and an uninterrupted shift. Test every whole minute in the range on separate days.</p>
        <div class="cnPair">${field('First','First stop start (min)',s.first,0,max)}${field('Last','Last stop start (min)',s.last,0,max)}</div>
        <div class="cnPair"><label>Screening CSV<input id="apFirstFile" type="file" accept=".csv,text/csv"></label>
        <label>Separate CSV (optional)<input id="apSecondFile" type="file" accept=".csv,text/csv"></label></div>
        <pre>${I.manifestHeader}
D1,A01,0,600,8,620,400,320,0</pre>
        <p class="fine">Keep anonymous IDs and arrival order. Use distinct days, up to 24 shifts and 250,000 parcels per file, 100,000 per shift. Files stay here. Check the layout, original release times and supplier agreement first.</p>
        <div class="line cnButtons"><button class="dark" id="apFiles">Test local shifts</button><button id="apConfig">Save settings</button></div>
        <div id="apError" role="alert"></div></div>`);
      function apply(save){
        try{
          const read=k=>numeric('ap'+k);
          config=A.normalize({...s,index:read('Index'),from:read('From'),to:read('To'),maxAdvance:read('Max'),
            step:read('Step'),slip:read('Slip'),reserve:read('Reserve'),first:read('First'),last:read('Last')});
          configured=true;txt('apError','');
          if(save){download('appointment-settings.json',JSON.stringify(config,null,2));return;}
          if(config.maxAdvance&&!$('apConfirm').checked)throw Error('Confirm supplier flexibility or set both maximum advance and delay to zero.');
          const a=$('apFirstFile').files?.[0],b=$('apSecondFile').files?.[0];
          if(!a)throw Error('Choose a screening CSV.');
          return run(config,b?[a,b]:[a]);
        }catch(e){txt('apError',e.message);}
      }
      on('apFiles',()=>apply(false));on('apConfig',()=>apply(true));
    }
    async function run(s,files,extra=false){
      const t=reset('running');
      html('apView','<div class="qrProgress"><strong id="apProgress" aria-live="polite">Preparing shifts…</strong><progress id="apMeter"></progress><p>Large studies can take several minutes. The check sample never selects a new time.</p><button id="apCancel">Cancel test</button></div>');
      on('apCancel',edit);
      function fail(msg){if(alive(t)){edit();txt('apError',msg);txt('error',msg);}}
      function progress(p){
        txt('apProgress',(p.phase==='check'?'Independent check':'Screening')+' · '+p.lead+' min advance · Shift '+p.shift+' of '+p.shifts+' · '+num(p.checks)+' simulations');
        $('apMeter').max=p.shifts;$('apMeter').value=p.shift-1;
      }
      try{
        let groups;
        if(files){
          const sets=[];
          for(const f of files){
            if(f.size>48000003)throw Error('Limit each file to 48 MB.');
            let data;
            try{data=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());}catch{throw Error('Use a UTF-8 CSV file.');}
            if(!alive(t))return;
            sets.push(I.manifest(data,s.base.plan.minutes));
          }
          groups=R.batches(...sets);
        }else groups=extra?A.extendedSamples():A.samples();
        const finish=r=>show(r,files?null:ShiftAppointmentProof,groups[1],extra);
        if(typeof Worker==='function'&&$('continuityWorker')){
          const url=URL.createObjectURL(new Blob([$('continuityWorker').textContent],{type:'text/javascript'}));
          try{worker=new Worker(url);}catch{worker=null;}finally{URL.revokeObjectURL(url);}
          if(worker){
            const current=worker;
            current.onmessage=({data})=>{
              if(!alive(t)){current.terminate();return;}
              if(data.progress){progress(data.progress);return;}
              current.terminate();worker=null;
              if(data.error)fail(data.error);else finish(data.result);
            };
            current.onerror=()=>fail('The background test stopped. No partial results were saved.');
            current.postMessage({kind:'appointment',settings:s,groups});return;
          }
        }
        const it=A.study(s,...groups);
        for(;;){
          await new Promise(resolve=>setTimeout(resolve,0));if(!alive(t))return;
          const step=it.next();if(step.done){finish(step.value);return;}
          progress(step.value);
        }
      }catch(e){fail(e.message);}
    }
    function show(r,proof,group,extra=false){
      const {settings:s,selection:a,lead,check:b,layout:d}=r,p=s.base.plan,limit=s.base.space;
      const pass=r.status==='passed',found=r.best!==null,m=b||a.designs[r.best];
      const tag=r.source==='synthetic'?'Synthetic shifts · Verify on site':'Local arrivals · Model estimate';
      const title=!found?'No tested appointment cleared screening':!b?'Screened only · Check separate shifts':
        !pass?'Reject this appointment · '+b.failedShifts.length+(b.failedShifts.length===1?' shift failed':' shifts failed'):
        lead?'Test an inbound appointment '+lead+' minutes earlier':'Keep the current arrival times';
      const action=found&&lead?`${time(s.from*1000)}–${time(s.to*1000)} moves to ${time((s.from-lead*60)*1000)}–${time((s.to-lead*60)*1000)} after opening. Deadlines stay fixed.${pass?' Confirm supplier release and dock access.':''}`:
        found?'The original schedule passed screening. No earlier release is required.':'Check the first failure for each option below. Keep the original limits while testing another window.';
      const metric=(name,value,hint)=>`<div><span>${name}</span><strong>${value}</strong><span>${hint}</span></div>`;
      const summary=m?`<div class="cnMetrics">
        ${metric(b?'Validation cases':'Screening cases',num(m.tested),m.failedShifts.length+' of '+(b||a).shifts+((b||a).shifts===1?' shift failed':' shifts failed'))}
        ${metric('Peak outside',num(m.high.peak)+' / '+num(limit),num(Math.abs(limit-m.high.peak))+(limit>=m.high.peak?' places spare':' over capacity'))}
        ${metric('Lowest on time',rate(m.low),num(m.low.onTime)+' of '+num(m.low.offered)+' · target '+s.base.minBps/100+'%')}
        ${metric('Most unfinished',num(m.maxOpen),s.base.cart.pause+' min break')}
        </div>`:'';
      const witness=f=>`Shift ${f.shift} · ${f.duration?hm(f.start)+' / '+f.duration+' min stop':'No stop'} · ${f.lag} min response · ${f.delay} min supplier delay · peak ${num(f.peak)} · ${rate(f)} on time`;
      const risk=b?.firstFailure?`<div class="apNote">${failures(b.firstFailure)} · ${witness(b.firstFailure)}. The selection stayed locked.</div>`:
        b&&b.insideReserve.length?`<div class="apNote">${b.insideReserve.length} of ${b.shifts} shifts needed some of the ${s.reserve} places held in reserve. The queue stayed within ${limit} places.</div>`:'';
      const cards=a.designs.map(x=>{
        const f=x.firstFailure;
        return `<tr><th scope="row">${x.lead?x.lead+' min':'Current'}</th><td>${f?failures(f):'Selected'}</td><td>${f?witness(f):num(x.tested)+' cases passed · peak '+x.high.peak}</td></tr>`;
      }).join('');
      const tests=extra?`<div class="apTests"><h3>When a five-minute guarantee is unrealistic</h3>
        <p>The original 25-minute advance overflowed at 02:40 when the supplier was ten minutes late. This revision asks for a larger advance, allows ten minutes of delay and screens with 15 spare places. The hardest day from the previous check now belongs to screening.</p>
        <p class="fine">The new minute sweep uses 24 different days. Check dock time, release commitments and carrier charges. The 1,000-day study applies only to the first plan.</p></div>`:proof?`<div class="apTests">
        <h3>What held up on fresh shifts?</h3>
        <div class="cnPair"><section><b>Earlier arrivals · ${proof.fresh.failedShifts} of ${num(proof.fresh.shifts)} shifts failed</b>
        <p>Five minutes late to the new appointment. Stops at 02:40, 02:50, 03:04 and 03:11. Peak ${worst(proof.fresh)}. Also checked 1–4 min of delay on ${proof.interior.shifts} other shifts at two stop times. ${proof.interior.failedShifts} failed.</p></section>
        <section class="apNote"><b>Fixed arrivals · Reject the floor change</b>
        <p>Moving more space to dispatch and alerting the worker earlier passed all 24 original early stops. At 02:50, ${proof.alternative.validation.cases[0].failed} of ${num(proof.alternative.validation.shifts)} fresh shifts failed. At 02:40, peak ${proof.alternative.validation.cases[2].worst.peak}.</p></section></div>
        <p class="fine">The two plans used separate synthetic samples. Neither result establishes a site failure probability. Carrier fees, dock congestion and unloading capacity are outside this model.</p>
        </div>`:'';
      html('apView',`<div class="cnHead ${pass?'':'cnFail'}"><span>${tag} · ${s.slip} min delay allowance · ${d.distance} m route · ${money(d.setup)} layout setup</span>
        <h3>${title}</h3><div>${action}</div></div>${summary}${risk}
        ${found?'<section id="apCompare"></section>':''}
        ${tests}
        <details ${found?'':'open'}><summary>Why this result? · ${a.designs.length} appointment options</summary>
        <p>Keep ${s.reserve} spare places in screening. Test every whole minute of supplier delay from zero to ${s.slip} on each proposed change. Stop an option at its first miss. Choose the smallest advance that passes.</p>
        <div class="cnScroll"><table><thead><tr><th>Advance</th><th>Result</th><th>Evidence from screening</th></tr></thead><tbody>${cards}</tbody></table></div></details>
        <details><summary>Operating assumptions and checks</summary>
        <p>${p.minutes} min · ${p.staff.reduce((a,n)=>a+n,0)} floor staff + 1 cart operator · ${s.base.cart.pause} min break. Move ${d.exceptions} waiting places from exceptions and ${d.staging} from cart staging to intake. ${p.buffers.reduce((a,n)=>a+n,0)+s.base.cart.spaces} internal places total. No equipment purchase. The setup amount excludes supplier fees.</p>
        <p>${s.base.rule==='fixed'?'Request at '+hm(s.base.latest):'Break request window '+hm(s.base.earliest)+'–'+hm(s.base.latest)+' · '+(s.base.rule==='active'?'recognize an active stop':'new stops only')+' · up to '+s.base.lag+' min response'}. Finish a trip before leaving. All times are elapsed from opening.</p>
        <p>${a.shifts} screening shifts · ${num(a.offered)} arrivals${found?' · '+num(a.designs[r.best].eligible)+' eligible':''}. ${b?num(b.offered)+' separate arrivals. Check each stop start from '+hm(s.first)+' to '+hm(s.last)+' for '+[...new Set([p.outage.duration,s.base.stop])].filter(Boolean).join(' or ')+' min, every response delay and a no-stop run. Supplier delay in the separate check (min) — '+b.delays.join(', ')+'. The screening reserve is advisory on new shifts.':'Use a separate sample before relying on a choice.'}</p>
        <p>${num(r.checks)} simulations for screening and checking. Identical requests reuse a checked ledger. Multiple conditions on a day count as one shift. Use new days after changing a plan.</p>
        ${b?`<p>Worst queue · ${witness(b.high)}. Lowest on time · ${witness(b.low)}.${b.exceptions?' Lowest on time among exceptions · '+b.exceptions.flaggedTimely+' of '+b.exceptions.flaggedCount+'.':''}</p>`:''}
        ${proof?'<button id="apRerun">Recompute selection and check</button>':''}</details>`);
      if(found){
        const examples=extra?proof.examples.map(({seed,start,lag,duration})=>{
          const v={seed,start,lag,duration,delay:s.slip};
          return {...v,...A.paired(s,d,A.demand(s,{seed}),lead-s.slip,v)};
        }):proof?proof.examples:[r.comparison];
        if(!proof&&b&&group){
          const v=b.firstFailure||b.high;
          examples.push({...v,...A.paired(s,d,A.demand(s,group[v.shift-1]),lead-v.delay,v)});
        }
        report={...r,...(proof&&!extra?{proof}:{comparisons:examples})};
        compare(s,d,lead,examples,proof,extra);
      }else report=r;
      if(proof)on('apRerun',()=>run(extra?A.extendedExample():A.example(),null,extra));
      $('apSave').hidden=false;$('modal').scrollTop=0;
    }
    function compare(s,d,lead,examples,proof,extra){
      const limit=s.base.space,minutes=s.base.plan.minutes,scope={};
      const buttons=examples.map((x,i)=>`<button id="apCase${i}">${proof?[ '02:50 · Early stop','03:04 · Rare surge','02:40 · Stress'][i]:i?'Separate check':'Screening'}</button>`).join('');
      html('apCompare',`<div class="apBar"><b>Same parcels, same deadlines</b><div class="line seg">${buttons}</div></div>
        <div id="apChart"></div>
        ${proof?`<div class="apDelay"><label for="apDelay">Supplier delay</label><input id="apDelay" type="range" min="0" max="${lead}" step="1" value="${s.slip}"><output id="apDelayText" for="apDelay"></output></div>`:''}
        <div id="apOutcome" aria-live="polite"></div>`);
      let index=0,delay=examples[0].delay;
      function draw(){
        const x=examples[index],a=x.before;
        const pair=proof&&delay!==x.delay?A.paired(s,d,A.demand(s,{seed:x.seed}),lead-delay,x,scope):x;
        const b=pair.after,issues=A.failures(s,b);
        const top=Math.max(1,limit,a.peak,b.peak)*1.1;
        const y=n=>100-96*n/top;
        const line=v=>v.queue.series.map((n,i)=>(i?'L':'M')+(i*6)+' '+y(n)+'H'+((i+1)*6)).join('');
        const clock=t=>time(t).slice(0,5);
        const seconds=ms=>Math.round(ms)/1000+' s';
        const info=`Outside queue · peak ${a.peak} before and ${b.peak} after · limit ${limit}`;
        html('apChart',`<div class="apGrid"><div class="apPlot">
          <div class="apKey"><span>Original</span><span>Proposed</span><span>Limit ${limit}</span></div>
          <svg role="img" aria-label="${info}" viewBox="0 0 576 102" preserveAspectRatio="none">
          <path fill="#e3f4ef" d="${line(b)}V100H0Z"/>
          <path class="apLimit" d="M0 ${y(limit)}H576"/><path class="apBefore" d="${line(a)}"/><path class="apAfter" d="${line(b)}"/></svg>
          <div class="cnAxis">${[0,1,2,3,4].map(i=>'<span>'+clock(minutes*15000*i)+'</span>').join('')}</div></div>
          <table><thead><tr><th>Outside queue</th><th>Original</th><th>Proposed</th></tr></thead><tbody>
          <tr><td>Peak</td><td>${num(a.peak)}</td><td>${num(b.peak)}</td></tr>
          <tr><td>Over limit</td><td>${seconds(a.queue.overMs)}</td><td>${seconds(b.queue.overMs)}</td></tr>
          <tr><td>On time / ${num(a.offered)}</td><td>${num(a.onTime)}</td><td>${num(b.onTime)}</td></tr>
          <tr><td>Unfinished</td><td>${a.unfinished}</td><td>${b.unfinished}</td></tr></tbody></table></div>`);
        if(proof)txt('apDelayText',delay+' min · '+(lead-delay)+' min earlier');
        const conditions=proof?hm(x.start)+' · '+x.duration+' min stop · '+x.lag+' min response. ':'';
        const note=extra?'The supplier must be able to agree to the full '+lead+' minute advance.':proof?[
          'Across the 24 original shifts, peak '+proof.early.cases[0].worst.peak+' fell to '+proof.early.cases[1].worst.peak+' at 5 min delay.',
          'The original 1,000-shift replay had one overflow at 03:04. At 5 min delay, '+proof.repeat.cases[1].failed+' failed at this stop time.',
          'Try a 10 or 15 minute delay to challenge the plan.'][index]:'Shift '+x.shift+' · '+(x.duration?hm(x.start)+' stop':'No stop')+' · '+delay+' min supplier delay.';
        const alternative=proof&&!extra&&issues.length&&delay<=10?'<button id="apRepair" class="dark">Try the 10 min plan ↗</button>':'';
        html('apOutcome',`<div class="${issues.length||delay>s.slip?'apNote':'apOk'}"><b>${issues.length?'Failed · '+issues.map(k=>why[k]).join(', '):'Within limits on this shift'}${delay>s.slip?' · Beyond tested agreement':''}</b> · ${num(pair.changed)} moved · ${pair.gained} newly on time · ${pair.lost} newly missed. ${alternative}</div>
          <div class="fine">${conditions}${note} Graph shows peaks in 96 intervals. Totals use exact event times.</div>`);
        if(alternative)on('apRepair',()=>$('apExtra').click());
      }
      function focus(i){
        index=i;if(proof)selectedCase=i;
        if(!proof)delay=examples[i].delay;
        examples.forEach((_,k)=>press('apCase'+k,i===k));draw();
      }
      examples.forEach((_,i)=>on('apCase'+i,()=>focus(i)));
      if(proof)$('apDelay').oninput=()=>{delay=Number($('apDelay').value);draw();};
      focus(proof?selectedCase:0);
    }
    function example(){if(!configured)config=A.example();reset('demo');show(ShiftAppointmentExample,ShiftAppointmentProof);}
    on('apExtra',()=>{if(!configured)config=A.extendedExample();reset('extra');show(ShiftAppointmentExtended,ShiftAppointmentProof,null,true);});
    on('apDemo',example);on('apEdit',edit);
    on('apSave',()=>{if(report)download('appointment-report.json',JSON.stringify(report,null,2));});
    if(initial)edit();else example();
  }
  root.ShiftAppointmentUI=Object.freeze({open});
})(globalThis);
