(function(root){
  'use strict';
  const S=ShiftCell,I=ShiftInput,R=ShiftCellReplay;
  const ids=['intake','transfer','exceptions','dispatch'];
  const table=(head,rows)=>'<div class="overflow"><table class="ledger'+(head.length>2?' scLedger scCols'+head.length:'')+'"><thead><tr>'+
    head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr>'+r.map((v,i)=>'<td data-col="'+head[i]+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const example=p=>ShiftExamples.presets.find(x=>x.id===p.id);
  const people=p=>p.staff.reduce((a,b)=>a+b,0);
  const reason=k=>({review:'Marked for review',short:'Too short',long:'Too long',wide:'Too wide',tall:'Height / length',overweight:'Above 50 kg',
    'outside-model':'Outside model range'}[k]||k.replace('line-','Roller test · ')||'Standard');
  const verify=r=>{const c=ShiftCellCheck.check(r);if(!c.ok)throw Error(c.errors[0]);};
  function create(api){
    const {$,on,change,txt,html,show,disable,press,esc,opt,num,time,span,sign,makeClock,dialog,close,attempt,number,numeric,btn,download,readFile}=api;
    const scene=ShiftCellScene.create($('scWorld'));
    let active=false,playing=false,now=0,result,source,camera='overview',side='base',index,best,stressRows;
    const plan=()=>result.base.plan,labels=()=>example(plan()).labels,run=()=>result[side],duration=()=>index.base.end;
    const clock=makeClock('scRate',()=>active&&playing,dt=>{
      now=Math.min(duration(),now+dt);if(now===duration())playing=false;paint();
    });
    function paint(){
      const f=index[side].sample(now);
      scene.draw(f);
      txt('scClock',time(now));
      txt('scPlay',playing?'Ⅱ Pause':now===duration()?'Replay':'▶ Play');
      $('scSeek').value=now;
      $('scSeek').setAttribute('aria-valuetext',time(now));
      $('scCursor').style.left=100*now/duration()+'%';
      txt('scLive',num(f.arrived)+' arrived  ·  '+num(f.completed)+' finished');
      txt('scPressure',num(f.open)+' unfinished  ·  '+num(f.outside)+' outside intake');
      const i=ids.indexOf(camera),focus=i<0?1:i,ref=f.stations[focus].refs.find(Boolean);
      const box=focus===1&&f.machine?.boxes[0];
      const down=f.stations[focus].down;
      txt('scTag',ref?ref+(box?'   ·   '+box.mass+' kg   ·   '+(down?'paused':box.v.toFixed(2)+' m/s'):down?'   ·   paused':'')+'   ↗':'');
      show('scTag',!!ref);on('scTag',()=>trace(ref));
      f.stations.forEach((s,j)=>{
        const k='scStation'+j;
        txt(k+'A',s.down?'Stopped':s.held?s.held+' held':s.active+' / '+s.servers+' active');
        txt(k+'B',num(s.waiting)+' waiting');
        $(k).className=s.down?'scDown':s.held?'scHeld':'';
        press(k,s.id===camera);
      });
    }
    function seek(t){
      playing=false;now=Math.min(duration(),Math.max(0,Math.round(t)));clock(true);paint();
    }
    function view(k){
      camera=k;scene.view(k);paint();
    }
    function floor(k){
      side=k;press('scBase',k==='base');press('scTrial',k==='trial');
      const o=run().plan.outage;
      disable('scStop',!o.duration);$('scStop').title=labels()[ids.indexOf(o.station)]+' · '+o.duration+' min';
      paint();
    }
    function graph(){
      const max=Math.max(1,result.base.summary.peakOpen,result.trial.summary.peakOpen);
      const o=plan().outage;
      const line=(k,color)=>{
        const coords=Array.from({length:501},(_,i)=>i+','+(66-62*index[k].totals(Math.round(duration()*i/500)).open/max).toFixed(2)).join(' ');
        return `<polyline points="${coords}" fill="none" vector-effect="non-scaling-stroke" stroke="${color}" stroke-width="2"/>`;
      };
      html('scGraph',`<svg viewBox="0 0 500 68" preserveAspectRatio="none" role="img" aria-label="Peak unfinished work. Current ${result.base.summary.peakOpen}, trial ${result.trial.summary.peakOpen}.">
        <rect x="${500*o.start/plan().minutes}" width="${500*o.duration/plan().minutes}" height="68" fill="#ffd9bf"/>
        ${line('base','#607a91')}${line('trial','#008473')}</svg>`);
    }
    function detail(){
      const {base:a,trial:b}=result;
      const cap=(r,i)=>{const s=r.stations[i];return (duration()-s.downMs)*s.servers;};
      const busy=(r,i)=>cap(r,i)?(r.stations[i].busyMs*100/cap(r,i)).toFixed(1)+'%':'—';
      const pair=(i,value)=>value(a,i)+' → '+value(b,i);
      const rows=labels().map((name,i)=>[
        name,pair(i,(r,k)=>r.plan.staff[k]||'Auto'),pair(i,busy),pair(i,(r,k)=>r.stations[k].peakWaiting),
        pair(i,(r,k)=>span(r.stations[k].blockedMs)),pair(i,(r,k)=>num(r.stations[k].released))]);
      html('scTable',table(['Current → Trial','People','Busy while up','Peak queue','Time held','Handed off'],rows));
      const bounds=ids.map((id,i)=>{
        const task=Math.round(a.plan.seconds[i]*1000);
        const demand=i===1?a.summary.offered-a.summary.exceptions:i===2?a.summary.exceptions:a.summary.offered;
        let limit=a.plan.staff[i]?Math.floor(cap(a,i)/a.stations[i].servers/task)*a.stations[i].servers:Infinity;
        if(a.plan.benchHandling&&(i===0||i===3)){
          // Upper bound for mixed work. Give the shortest jobs first access
          // to all available labor and ignore release times and blocking.
          const fast=Math.min(a.summary.exceptions,limit);
          const half=Math.round(a.plan.seconds[1]*1000)/2;
          const longer=task+(i===0?Math.floor(half):Math.ceil(half));
          limit=Math.min(limit,fast+Math.floor((cap(a,i)-fast*task)/longer));
        }
        return {i,limit,demand};
      }).sort((x,y)=>(x.limit-x.demand)-(y.limit-y.demand));
      const {i,limit,demand}=bounds[0];
      const lead=limit<demand?labels()[i]+' can finish at most '+num(limit)+' of '+num(demand)+' units in the current plan, even with no idle time. ':'';
      txt('scFinding',lead+(b.summary.peakOutside?'The trial still needs space outside intake for up to '+num(b.summary.peakOutside)+' waiting units at '+time(b.summary.peakAt)+'.':'The trial admits every arrival without waiting outside intake.'));
      show('scHandling',a.plan.automated);
      const staffed=a.plan.benchHandling;
      const budget=Math.round(a.plan.seconds[1]*1000)*(a.summary.offered-a.summary.exceptions);
      txt('scHandlingNote',(budget/60000).toFixed(1)+' min of handling for all standard loads. '+(staffed?'Split between intake and dispatch. Staged work can overlap other roller cycles.':'Reserved on the line only. No worker assigned to this task.'));
      txt('scCharge',staffed?'Use line time only':'Assign to staff');
      txt('scLimits','Time held sums finished work blocking a station. Workstations are illustrative. Queues are counted. Task times include assumed handling and travel. '+
        (a.plan.automated?'One carton at a time from zone 2 to 4. ':'')+
        (a.grouped?'Grouped roller estimates use 5 kg bands and a standard carton. ':'')+
        'Check floor space, staffing, loads and equipment on site before use.');
    }
    function decision(){
      const {choice:c,options,base,trial}=result,a=base.summary,b=trial.summary;
      const gain=b.onTime-a.onTime;
      html('scScore',`<div><small>Current</small>${num(a.onTime)}</div><span>→</span><div><small>Trial</small>${num(b.onTime)}</div><b class="${gain<0?'scLoss':''}">${sign(gain)}</b>`);
      txt('scChange',c.id==='base'?(c.id===best?'Keep the current plan. No eligible change improves the result.':'Current plan selected.') :
        c.from!==undefined?'Move one person for the shift. '+c.label+'.':c.id==='uptime'?'Reference only. The trial removes the stop.':'Use '+c.label.toLowerCase()+' in each queue.');
      html('scStats',[
        ['Finished late','late'],['Unfinished','unfinished'],['Peak outside intake','peakOutside'],['P95 time · finished only','p95']
      ].map(([name,k])=>{
        const fmt=v=>v===null?'—':k==='p95'?span(v):num(v);
        return `<div><span>${name}</span><span>${fmt(a[k])}</span><b>${fmt(b[k])}</b></div>`;
      }).join(''));
      html('scOptions','<div><span>Trial</span><span>On time</span><span>Gained</span><span>Lost</span></div>'+
        options.filter(o=>o.id!=='base').map(o=>`<button id="scOpt${o.id}" aria-pressed="${c.id===o.id}"><span>${esc(o.label)}</span><b>${num(o.summary.onTime)}</b><span>${num(o.gained)}</span><span class="${o.lost?'scLoss':''}">${num(o.lost)}</span></button>`).join(''));
      for(const o of options)if(o.id!=='base')on('scOpt'+o.id,()=>choose(o.id));
      txt('scProtect',(c.id==='uptime'?'Reference excluded from selection. ':!c.eligible?'Excluded from selection. ':c.id===best?'Best eligible plan. ':'Manual comparison. ')+
        (plan().protect?'Any newly missed deadline rules out a change.':'New misses are allowed.')+' Same '+people(plan())+' people.');
      $('scProtect').classList.toggle('scLoss',c.lost>0);
      detail();graph();
    }
    function accept(comparison,rows){
      verify(comparison.base);verify(comparison.trial);
      result=comparison;source=rows;best=result.choice.id;stressRows=null;
      index={base:R.create(result.base),trial:R.create(result.trial)};
      const p=plan();
      $('scPreset').value=p.id;
      txt('scSub',(source?'Imported':'Synthetic')+'  ·  '+num(result.base.rows.length)+' items  ·  '+people(p)+' people  ·  '+p.minutes+' min  ·  '+p.outage.duration+' min stop'+(p.benchHandling?'  ·  Staffed handling':''));
      txt('scDuration',time(duration()));
      $('scSeek').max=duration();
      html('scStations',labels().map((n,i)=>`<button id="scStation${i}"><b>${esc(n)}</b><span id="scStation${i}A"></span><small id="scStation${i}B"></small></button>`).join(''));
      ids.forEach((id,i)=>on('scStation'+i,()=>view(camera===id?'overview':id)));
      playing=false;clock(true);now=index.base.focus;camera='overview';scene.view(camera);
      txt('scChecked','Ledger checked');decision();floor('base');
    }
    function solve(p,rows){
      const steps=S.study(p,rows);
      const next=()=>{
        const st=steps.next();
        if(st.done){accept(st.value,rows);close();return true;}
        return st.value;
      };
      if(p.volume<=5000){while(next()!==true){}return;}
      const first=next();
      dialog('Comparing shifts','<p id="scBuilding"></p><p class="fine">Close to cancel. The previous comparison stays in place until both new ledgers pass their checks.</p>');
      const node=$('scBuilding');
      function step(status){
        txt('scBuilding',status.done+' of '+status.total+' plans simulated');
        setTimeout(()=>attempt(()=>{
          if(!$('modal').open||$('scBuilding')!==node)return;
          const n=next();if(n!==true)step(n);
        }),0);
      }
      step(first);
    }
    function choose(id){
      attempt(()=>{
        const choice=result.options.find(o=>o.id===id),base=result.base;
        const trial=id==='base'?base:S.run(choice.plan,base.rows);
        verify(trial);
        const gained=[],lost=[];
        trial.items.forEach((x,j)=>{
          const a=base.items[j].end,b=x.end,d=base.rows[j].due;
          if((a!==null&&a<=d)!==(b!==null&&b<=d))(a!==null&&a<=d?lost:gained).push(x.ref);
        });
        result={...result,choice,trial,gained,lost};stressRows=null;
        index.trial=R.create(trial);
        playing=false;clock();decision();floor('trial');
      });
    }
    function edit(p=plan(),config){
      const machine=p.automated;
      const field=(id,name,v,lo,hi,step)=>number('scF'+id,name,v,lo,hi,step);
      const check=(id,name,v)=>`<label class="scCheck"><input id="scF${id}" type="checkbox" ${v?'checked':''}>${name}</label>`;
      const d=config||p;
      dialog(config?'Apply machine settings to a shift':'Edit shift',`
        <p>${config?'Copies gear, speed, grip, resistance, ramp and delay. Each arrival supplies its own weight and dimensions. The two-carton jam stays in Machine. Use the scheduled stop below for downtime.':esc(example(p).description)+' This describes the original example.'}</p>
        <div class="fields three">${field('mins','Shift minutes',p.minutes,30,1440)}
          ${source?'<span class="sub">Using '+num(source.length)+' local rows. All deadlines must fit inside the shift.</span>':
            field('volume','Items',p.volume,1,100000)+field('seed','Random seed',p.seed,1,1e9)+field('review','Review %',p.reviewPct,0,100)+field('bulky','Special loads %',p.bulkyPct,0,100)}</div>
        <h3>Work per unit</h3><p class="fine">Enter seconds including travel. Waiting spaces exclude people or machine positions. At zero, the previous station must hold finished units until handoff. ${machine?'Roller seconds cover handling in addition to motor travel. The default charges that allowance to the line only.':''}</p>
        <div class="scInputs"><b>Station</b><b>People</b><b>Seconds</b><b>Spaces</b>
          ${example(p).labels.map((n,i)=>`<span>${esc(n)}</span>${machine&&i===1?'<span>Auto</span>':field('staff'+i,n+' people',p.staff[i],1,4)}
            ${field('work'+i,n+' seconds',p.seconds[i],machine&&i===1?0:.1,3600,.001)}
            ${field('wait'+i,n+' spaces',p.buffers[i],0,200)}`).join('')}</div>
        ${machine?check('benchHandling','Split roller handling between intake and dispatch instead of the line',p.benchHandling):''}
        <h3>Scheduled stop</h3><div class="fields three"><label>Station<select id="scFstation">${ids.map((id,i)=>opt(id,example(p).labels[i],p.outage.station)).join('')}</select></label>
          ${field('start','Start minute',p.outage.start,0,1440)}${field('duration','Minutes down',p.outage.duration,0,1440)}</div>
        ${check('priority','Serve the earliest deadline first in the current plan',p.priority)}
        ${check('protect','Exclude changes that cause even one new miss',p.protect)}
        ${machine?`<details ${config?'open':''}><summary>Powered line · drive and traction</summary><div class="fields three">
          <label>Gear ratio<select id="scFgear">${[18,21,30].map(k=>opt(k,k+':1',d.gear)).join('')}</select></label>
          ${field('speed','Request (m/s)',d.speed,.1,1,.01)}${field('mu','Grip coefficient',d.mu,.01,.9,.001)}
          ${field('resistance','Rolling resistance',d.resistance,.005,.12,.001)}${field('accel','Ramp (m/s²)',d.accel,.2,3,.01)}${field('delay','Delay (ms)',d.delay,0,500)}</div></details>`:''}
        ${btn('scApply','Compare this shift','dark')}${btn('scDefaults','Reset to synthetic example')}`,true);
      const val=k=>numeric('scF'+k);
      on('scApply',()=>attempt(()=>{
        const q={...p,minutes:val('mins'),priority:$('scFpriority').checked,protect:$('scFprotect').checked,
          staff:ids.map((_,i)=>i===1&&machine?0:val('staff'+i)),seconds:ids.map((_,i)=>val('work'+i)),buffers:ids.map((_,i)=>val('wait'+i)),
          outage:{station:$('scFstation').value,start:val('start'),duration:val('duration')}};
        if(!source)Object.assign(q,{volume:val('volume'),seed:val('seed'),reviewPct:val('review'),bulkyPct:val('bulky')});
        if(machine)q.benchHandling=$('scFbenchHandling').checked;
        if(machine)for(const k of ['gear','speed','mu','resistance','accel','delay'])q[k]=val(k);
        solve(q,source);
      }));
      on('scDefaults',()=>solve(S.defaults(p.id)));
    }
    function route(){
      const r=result.base,s=r.summary;
      dialog('Where each item goes',`<p>After ${esc(labels()[0])}, each item takes one of two routes. Both finish at ${esc(labels()[3])}.</p>
        ${table(['Route','Items'],[[labels()[1],num(s.offered-s.exceptions)],[labels()[2],num(s.exceptions)],...Object.entries(s.breakdown).map(([k,v])=>['↳ '+esc(reason(k)),num(v)])])}
        <p>${r.plan.automated?'Review flags take priority. The illustrated line tests cartons of 1–50 kg, 600–720 mm long, 150–580 mm wide and at least 100 mm tall. Height cannot exceed two thirds of length. An unsuccessful simulated stop sends the item to review.':'A review flag sends the item to the alternate bench. All other items use the standard bench.'}</p>
        ${r.grouped?'<p>More than 12 eligible profiles. Each item keeps its own dimensions for screening. The motor test uses mass rounded up to 5 kg bands and a 600 × 380 × 320 mm carton. Individual dynamics can differ.</p>':''}
        <p class="fine">These limits define the simulation. Review assumes trained capacity and appropriate equipment for every special load. Confirm feasibility separately.</p>
        ${s.exceptions?btn('scReviewExample','Trace the first review item'):''}`);
      if(s.exceptions)on('scReviewExample',()=>trace(r.items.find(x=>x.reason).ref));
    }
    function trace(ref){
      const {base,trial,gained,lost}=result;
      const j=base.rows.findIndex(r=>r.ref===ref);
      if(j<0)throw Error('No exact match. Check the reference and its capitalization.');
      const r=base.rows[j],a=base.items[j],b=trial.items[j];
      const resultText=x=>x.end===null?'Unfinished':(x.end<=r.due?'On time':'Late')+' · '+time(x.end);
      const jump=[];
      function path(x,k){
        const elapsed=(t,u)=>t===null?'—':span((u??duration())-t);
        return table(['Station','Entered','Start','Finished','Left','Wait','Held','Replay'],x.visits.map(v=>{
          const i=jump.push({v,k})-1;
          return [labels()[ids.indexOf(v.station)],...[v.entered,v.start,v.finish,v.left].map(t=>t===null?'—':time(t)),
            elapsed(v.entered,v.start),elapsed(v.finish,v.left),`<button class="link" id="scGo${i}">View ↗</button>`];
        }));
      }
      dialog('Trace an item',`<div class="line scSearch"><input type="text" id="scRef" value="${esc(ref)}" aria-label="Item reference"><button id="scFind" class="dark">Find</button></div>
        <div class="line"><button id="scGained" class="link">Newly on time (${num(gained.length)})</button><button id="scLost" class="link">Newly missed (${num(lost.length)})</button></div>
        <p>${r.mass} kg · ${[r.length,r.width,r.height].map(x=>Math.round(x*1000)).join(' × ')} mm · ${esc(reason(a.reason))}<br>Arrival <b>${time(r.at)}</b> · Due <b>${time(r.due)}</b></p>
        <h3>Current · ${resultText(a)}</h3>${path(a,'base')}
        <h3>Trial · ${resultText(b)}</h3>${path(b,'trial')}
        <p class="fine">Time runs from shift start. A dash means the event has yet to happen at cutoff. Wait and hold include unfinished intervals. Before entry, the item waits outside intake. The floor shows occupied positions and queue counts. Save data includes every reference.</p>`,true);
      disable('scGained',!gained.length);disable('scLost',!lost.length);
      on('scGained',()=>trace(gained[(gained.indexOf(ref)+1)%gained.length]));
      on('scLost',()=>trace(lost[(lost.indexOf(ref)+1)%lost.length]));
      on('scFind',()=>attempt(()=>trace($('scRef').value.trim())));
      $('scRef').onkeydown=e=>{if(e.key==='Enter')$('scFind').click();};
      jump.forEach(({v,k},i)=>on('scGo'+i,()=>{
        close();seek(index[k].midpoint(v));floor(k);view(v.station);$('scWorld').scrollIntoView?.({block:'center'});
      }));
    }
    function stress(){
      const cached=stressRows;
      dialog('Stress test the selected plan',`<p>${esc(result.choice.label)} · ${num(result.base.rows.length)} items. Keep both plans fixed. Change one condition at a time and check every deadline.</p>
        <div id="scShocks"></div><p id="scStressNote" aria-live="polite">Running four comparisons…</p>
        <p class="fine">Manual times cap at one hour. Stops end by cutoff. Half spaces round down. Extra review diverts every tenth standard item. Lost counts items on time in the stressed current plan that miss in the stressed trial.</p>
        ${btn('scStressSave','Save stress results')}`,true);
      const box=$('scShocks'),rows=cached||[],steps=ShiftCellStress.stress(result);
      disable('scStressSave',true);
      function next(){
        if(!$('modal').open||$('scShocks')!==box)return;
        if(!cached)rows.push(steps.next().value);
        const present=[{label:'As planned',base:result.base.summary,trial:result.trial.summary,gained:result.gained.length,lost:result.lost.length},...rows];
        html('scShocks',table(['Condition','Current on time','Trial on time','Gained','Lost','Trial unfinished','Trial peak outside'],
          present.map(r=>[r.label,num(r.base.onTime),num(r.trial.onTime),num(r.gained),num(r.lost),num(r.trial.unfinished),num(r.trial.peakOutside)])));
        if(rows.length<4){setTimeout(()=>attempt(next),0);return;}
        stressRows=rows;
        const worst=rows.reduce((a,b)=>a.trial.onTime<=b.trial.onTime?a:b);
        txt('scStressNote','Lowest trial result under stress was '+num(worst.trial.onTime)+' on time with “'+worst.label+'”. '+rows.filter(r=>r.lost).length+' of 4 tests caused new misses compared with the same stressed current plan.');
        disable('scStressSave',false);
        on('scStressSave',()=>download('shift-stress.json',JSON.stringify({current:plan(),trial:result.trial.plan,demand:source?'csv':'synthetic',results:present},null,2)));
      }
      if(cached)next();else setTimeout(()=>attempt(next),0);
    }
    function files(){
      dialog('Save shift data',`<p>Save a plan and its arrivals together to reproduce this shift. The change list and manifest contain your item references. All calculations stay in the browser.</p>
        ${btn('scChanges','Deadline changes · CSV','dark')}${btn('scData','Arrivals and loads · CSV')}${btn('scPlan','Current settings · JSON')}${btn('scSaveTrial','Trial settings · JSON')}
        ${btn('scReport','Both plans and checked event histories · JSON')}<p class="fine">Full histories can be large. Use the settings and CSV for a compact handoff.</p>`);
      on('scChanges',()=>download('shift-changes.csv',S.changes(result)));
      on('scData',()=>download('shift-arrivals.csv',I.stringify(result.base.rows,plan().minutes)));
      on('scPlan',()=>download('shift-current.json',JSON.stringify(plan(),null,2)));
      on('scSaveTrial',()=>download('shift-trial.json',JSON.stringify(result.trial.plan,null,2)));
      on('scReport',()=>attempt(()=>download('shift-report.json',JSON.stringify({version:1,demand:source?'csv':'synthetic',...result}))));
    }
    function input(){
      dialog('Use local data',`<p>Set shift length and station times first, or load settings below. Use anonymous references in arrival order. Enter seconds from shift start through ${num(plan().minutes*60)} seconds, kilograms, whole millimetres and 0 or 1 for review.</p>
        <pre>ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review
A01,0,1200,7,600,380,320,0
A02,15,1800,13.5,640,410,260,1</pre>
        <label>Import up to 100,000 arrivals<input id="scCsv" type="file" accept=".csv,text/csv"></label>
        ${btn('scSample','Download synthetic CSV example')}
        <h3>Restore settings</h3><p>Settings replace the current plan and keep an imported list if it fits. Reload the arrivals CSV separately when restoring a saved shift.</p>
        <label>Plan file<input id="scConfig" type="file" accept=".json,application/json"></label>
        <p class="fine">Local processing only. Keep a separate copy of your inputs. Changing examples resets the shift.</p>`);
      readFile('scCsv',16000000,data=>{
        const rows=I.parse(data,plan().minutes);
        solve({...plan(),volume:rows.length},rows);
      });
      readFile('scConfig',30000,data=>{
        const p=S.normalize(JSON.parse(data));
        if(source)p.volume=source.length;
        solve(p,source);
      });
      on('scSample',()=>download('example-shift.csv',I.stringify(ShiftExamples.generate(plan().id,{...plan(),volume:32}),plan().minutes)));
    }
    function help(){
      dialog('Run a warehouse comparison',`<h3>1 · Describe one shift</h3>
        <p>Choose a warehouse operation, then Edit shift. Enter observed handling times, staffed positions and waiting spaces. Import CSV replaces generated arrivals, load sizes and deadlines. A single scheduled stop suspends work at one station.</p>
        <h3>2 · Read the decision</h3><p>Each item needs intake, one of two middle stations, then dispatch. Dispatch by the individual deadline counts as on time. Assign to staff moves the line handling allowance to the intake and dispatch benches and reruns both plans. The selection compares full-shift moves of one trained person and a separate switch in queue order. It maximizes on-time items first, then completions. The no-stop case is a reference. Trial choices stay available for inspection even if excluded.</p>
        <h3>3 · Follow a handoff</h3><p>Click a station for a close-up. Select Stop event, then switch Current and Trial. Both share a clock. Amber means a queue, red means a stop and mint means occupied. Held positions wait for the next station to open up. Click the item tag to see its history. The plot samples 501 points. Peak backlog jumps to the exact event.</p>
        <h3>4 · Test the weak spots</h3><p>Stress test keeps the selected change fixed under four disruptions. Check peak waiting outside, new misses and unfinished work together. An outside queue has no modeled space limit. A ledger check reconciles item counts, capacity and timing against the visit history.</p>
        <h3>Before acting</h3><p>Bench motion illustrates service. Transfers between desks use recorded handoff times with no carrying simulation. The roller line moves a single carton from zone 2 to 4. An interrupted cycle freezes and resumes its clock. Loading is an assumed allowance. Verify staffing, breaks, travel, storage space, load handling and equipment against site measurements. This tool cannot certify a design or predict injury risk.</p>`,true);
    }
    on('scPlay',()=>{if(now===duration())now=0;playing=!playing;clock(true);paint();});
    on('scStart',()=>seek(0));on('scEnd',()=>seek(duration()));
    on('scPeak',()=>seek(run().summary.peakOpenAt));
    on('scStop',()=>seek(run().plan.outage.start*60000));
    $('scSeek').oninput=()=>seek(Number($('scSeek').value));
    on('scBase',()=>floor('base'));on('scTrial',()=>floor('trial'));
    on('scFit',()=>view('overview'));on('scPlus',()=>scene.zoom(1.2));on('scMinus',()=>scene.zoom(1/1.2));
    $('scWorld').addEventListener('keyup',e=>{if(e.key==='Home')view('overview');});
    on('scCharge',()=>attempt(()=>solve({...plan(),benchHandling:!plan().benchHandling},source)));
    on('scImport',input);on('scExport',files);on('scHelp',help);on('scEdit',()=>edit());
    on('scBest',()=>choose(best));on('scStress',stress);on('scRoutes',route);
    on('scTrace',()=>trace(result.lost[0]||result.gained[0]||result.base.rows[0].ref));
    html('scPreset',ShiftExamples.presets.map(x=>opt(x.id,x.name,'parcel')).join(''));
    change('scPreset',()=>{
      const id=$('scPreset').value;
      if(!source){solve(S.defaults(id));return;}
      $('scPreset').value=plan().id;
      dialog('Switch example?','<p>This replaces the local arrivals and settings with a synthetic example.</p>'+btn('scReplace','Load '+example({id}).name,'dark'));
      on('scReplace',()=>solve(S.defaults(id)));
    });
    return {
      snapshot(){
        return {plan:run().plan,rows:run().rows,label:(source?'Imported':'Synthetic')+' · '+(side==='trial'?'trial':'current')};
      },
      drive(config){
        const p=plan().automated?plan():{...S.defaults('parcel'),minutes:plan().minutes,volume:plan().volume,outage:{...plan().outage}};
        edit(p,config);
      },
      visible(on){
        active=on;if(!active)playing=false;clock();
        if(active){
          if(!result)accept(S.compare(S.defaults()));
          else{scene.refresh();paint();}
        }
      }
    };
  }
  root.ShiftCellUI=Object.freeze({create});
})(globalThis);
