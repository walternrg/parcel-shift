// Replay the same rest-to-rest move that supplies the FIFO timing study.
(function(root){
  'use strict';
  const U=ShiftUnload,View=ShiftUnloadView;
  const sec=t=>(t/1000).toFixed(3)+' s',mm=x=>(x*1000).toFixed(1)+' mm';
  const table=(head,rows)=>'<div class="phTable"><table class="ledger"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const fields=[
    ['Layout & timing',[['target','Time target (ms)'],['distance','Proposed move (mm)'],['compact','Shorter move (mm)'],['gap','Seam (mm)'],
      ['response','Response (ms)'],['lift','Raise (ms)'],['confirm','Confirm clear (ms)'],['lower','Lower (ms)'],['wait','Extra wait (ms)']]],
    ['Carton & belt contact',[['muA','Belt grip A'],['muB','Belt grip B'],['gripPct','Grip retained (%)'],['usePct','Traction used (%)'],['offset','Side offset limit (mm)']]],
    ['Drive per lane',[['speed','Speed (m/s)'],['accel','Acceleration (m/s²)'],['jerk','Jerk (m/s³)'],['force','Force (N)'],['watts','Mechanical power (W)'],
      ['tare','Moving equivalent (kg)'],['drag','Running drag (N)'],['stroke','Lift travel (mm)'],['liftKg','Lift mass (kg)'],['liftN','Lift force (N)']]]
  ];
  const names={proposed:'Proposed',compact:'Shorter'};
  function create(api,back){
    const {$,on,txt,html,dialog,attempt,press,num,download,numeric,number,esc}=api;
    let source,cell,first,last,demo=false,r,extended,key='proposed',least=false,s=U.example(),ticket=null;
    const receiver=ShiftReceiverUI.create(api,home);
    function downstream(){receiver.open(source,cell,s,first,last,extended);}
    function open(physics,study,screen,holdout,standard,direct=false){
      source=physics;cell=study;first=screen;last=holdout;demo=standard;
      calculate(s);
      if(direct&&r.compact)downstream();
    }
    function calculate(input){
      const out=U.build(source,cell,input,first,last);
      s=out.unloader;r=out;key='proposed';least=false;
      extended=demo&&JSON.stringify(s)===JSON.stringify(U.normalize(U.example()));
      home();
    }
    function cancel(){
      if(ticket!==null)cancelAnimationFrame(ticket);
      ticket=null;
    }
    const save=()=>download('unloader.json',JSON.stringify(r,null,2));
    const action=(id,fn)=>on(id,()=>{cancel();attempt(fn);});
    function top(){
      return `<div class="line ulTop"><button class="link" id="ulBack">← Full shift</button><span>${demo?'Synthetic arrivals':'Active shift data'} · Model estimates</span><button class="link" id="ulEdit">Edit unloader ↗</button></div>`;
    }
    function bind(){
      action('ulBack',back);action('ulEdit',edit);action('ulSave',save);
    }
    function home(){
      if(!r.proposed){
        dialog('Transfer blocked',`<div class="phDoc ul">${top()}<p>${r.support.issues.map(esc).join(' ')}</p>
          <p>Cycle times and shift forecasts are withheld. Review the transfer settings or adjust the cartons in the mixed-load test.</p>
          <button id="ulSave">Save findings ↓</button></div>`,true);bind();return;
      }
      const card=k=>{
        const m=r[k],delta=m.slack;
        return `<button id="ul${k}" class="ulCard" aria-pressed="${k===key}"><span>${names[k]} · ${num(m.mm)} mm</span>
          <strong>${sec(m.duration)}</strong><small class="${delta<0?'ulMiss':''}">${Math.abs(delta)} ms ${delta<0?'over target':'to spare'}</small></button>`;
      };
      const max=r.maxDistance,free=r.plan.queueLimit-peak('compact');
      dialog('Can two cartons clear in '+Number((s.target/1000).toFixed(3))+' s?',`<div class="phDoc ul">
        ${top()}
        <div class="line spCall"><b>What if the receiver stops?</b><button class="link" id="ulReceiver">Test the line ↗</button></div>
        <div class="ulChoices">${card('proposed')}${card('compact')}</div>
        <div class="line ulInfo"><b id="ulPhase"></b><span id="ulRead"></span></div>
        <div id="ulView"></div>
        <div class="ulControls"><button class="dark" id="ulPlay">Play</button><input type="range" id="ulSeek" aria-label="Transfer time in milliseconds" min="0" step="1" value="0">
        <span id="ulClock"></span><button class="link" id="ulPose">Least support</button></div>
        <div id="ulReason"></div>
        <div class="ulBudget">${max===null?'Neither route fits the time budget':'Up to <strong>'+num(max)+' mm</strong> fits the time budget'} with ${s.wait} ms of extra waiting per pair.
        <span>${extended?'Peak queue across 3,000 synthetic days':'Peak queue on the separate test days'} with that delay</span>
        <b>${['proposed','compact'].map(k=>num(peak(k))).join(' → ')} cartons</b> · ${num(r.plan.queueLimit)} places · shorter route ${free<0?num(-free)+' over capacity':num(free)+' spare'}</div>
        <div class="line ulFoot"><button class="link" id="ulPhysics">Check the physics ↗</button>
        <button class="link" id="ulStress">Compare shift results ↗</button><button class="link" id="ulSave">Save model ↓</button></div>
        <p class="fine">Two hypothetical powered transfers move together. The receiver is assumed clear and synchronized after the specified wait. Verify the actual geometry and handling times before purchase.</p>
        </div>`,true);
      bind();
      for(const k of ['proposed','compact'])action('ul'+k,()=>{key=k;load();});
      action('ulPose',()=>{least=!least;load();});
      action('ulReceiver',downstream);action('ulPhysics',physics);action('ulStress',stress);
      load();
    }
    function peak(k){
      if(!extended)return r[k].delayed.test.peak;
      return Math.max(...ShiftUnloadStress.groups.map(g=>g.cases.find(x=>x.key===k&&x.timing==='delayed').peak));
    }
    function load(){
      cancel();
      const m=r[key],scene=U.scene(r,key,least),range=$('ulSeek'),total=m.duration;
      for(const k of ['proposed','compact'])press('ul'+k,k===key);
      txt('ulPose',least?'Nominal pair':'Least support');
      const msg=forcedMessage(m);
      const subject={'A grip':'Carton A’s grip','B grip':'Carton B’s grip','A force':'Drive force for A','B force':'Drive force for B',
        'A stability':'Carton A’s stability','B stability':'Carton B’s stability',power:'Drive power',speed:'Belt speed',
        acceleration:'Acceleration',jerk:'Jerk'}[m.limit];
      html('ulReason',`<b>${esc(subject)} limits this move.</b> ${msg}`);
      range.max=total;
      let t=0,stamp=null;
      function draw(at){
        t=Math.min(total,Math.max(0,Math.round(at)));
        const f=U.frame(r,key,t);
        html('ulView',View.svg(scene,f));
        txt('ulPhase',f.phase+' · '+Math.round(f.y*1000)+' mm');
        txt('ulRead',f.v.toFixed(3)+' m/s  ·  '+f.a.toFixed(3)+' m/s²');
        txt('ulClock',sec(t)+' / '+sec(total));
        range.value=t;
        txt('ulPlay',ticket!==null?'Pause':t===total?'Replay':'Play');
      }
      function tick(now){
        ticket=null;
        if(!$('modal').open||range!==$('ulSeek'))return;
        const elapsed=stamp===null||document.hidden||now-stamp>500?0:Math.min(100,now-stamp);
        stamp=now;
        if(t+Math.round(elapsed)<total)ticket=requestAnimationFrame(tick);
        draw(t+elapsed);
      }
      range.oninput=()=>{cancel();draw(numeric('ulSeek'));};
      on('ulPlay',()=>{
        if(ticket!==null){cancel();draw(t);return;}
        stamp=null;ticket=requestAnimationFrame(tick);draw(t===total?0:t);
      });
      draw(0);
    }
    function forcedMessage(m){
      const f=m.forced;
      if(f.status==='slip'){
        const v=f.rows[0],fine=v.runs.at(-1);
        return 'At the requested time, carton '+v.key+' would slip.'+(v.stable?' Peak tracking error '+mm(fine.maxError)+' in the sliding model.':' Step sizes disagree. Treat the magnitude as unresolved.');
      }
      return {'no-time':'The fixed phases consume the target.',drive:'The requested time exceeds a drive constraint.',support:'The requested time violates the support limit.',
        reserve:'The requested time consumes the assumed traction reserve.',tracks:'The target fits the motion limits before extra waiting.'}[f.status];
    }
    function bar(){
      return `<div class="line ulTop"><button class="link" id="ulHome">← Transfer replay</button><button class="link" id="ulEdit">Edit unloader ↗</button></div>`;
    }
    function physics(){
      const m=r[key],h=r.support,b=h.limits,peak=m.peak,x=m.requested,f=m.forced;
      const mu=m.minGrip===null?null:Math.ceil(m.minGrip*1000)/1000;
      const cmp=(label,k,limit)=>[label,x?x[k].toFixed(3):'—',peak[k].toFixed(3),limit.toFixed(3)];
      dialog('What limits the transfer?',`<div class="phDoc ul">${bar()}
        <p><b>${names[key]} · ${num(m.mm)} mm.</b> Each lane first waits ${s.response} ms for response, lifts for ${s.lift} ms, travels for ${m.travel} ms, confirms clearance for ${s.confirm} ms and lowers the empty belts for ${s.lower} ms. Both lanes share a clock.</p>
        ${table(['Peak per lane','At target','Replay','Limit'],[cmp('Speed · m/s','speed',s.speed),cmp('Acceleration · m/s²','accel',s.accel),
          cmp('Traction A · m/s²','accel',b.A.grip),cmp('Traction B · m/s²','accel',b.B.grip),cmp('Support · m/s²','accel',Math.min(b.A.tip,b.B.tip)),
          cmp('Jerk · m/s³','jerk',s.jerk),cmp('Force · N','force',s.force),cmp('Power bound · W','powerBound',s.watts)])}
        <p>${forcedMessage(m)} The two time columns exclude additional waiting. The power bound multiplies separate force and speed peaks. Available grip uses ${s.gripPct}% of the entered belt coefficients with ${s.usePct}% traction utilization.</p>
        ${f.status==='slip'?`<h3>What if the target were forced?</h3>
          ${table(['Load','Time step','Total sliding','Peak error','End offset','Stop delay'],f.rows.flatMap(v=>v.runs.map(z=>[
          v.key,z.step+' ms',mm(z.slip),mm(z.maxError),mm(z.error),z.settleMs.toFixed(1)+' ms'])))}
          <p>Once a load slips, kinetic friction is assumed to be 80% of available static friction. This diagnostic assumes a continuous surface and ignores impacts. The schedule uses the constrained motion shown in the replay.</p>`:''}
        <h3>How much grip does the target need?</h3>
        <p>${mu===null?'The wait and fixed phases alone exhaust the time budget.':
          'With the '+s.wait+' ms wait, both belt coefficients must be at least '+mu.toFixed(3)+' before derating. Inputs are '+s.muA+' for A and '+s.muB+' for B. Other constraints still apply.'}
        Times are conditional on the assumed grip throughout the handoff.</p>
        <h3>Where the cartons land</h3>
        <p>Checked ${h.tests} stopped pairs. Smallest longitudinal support margin ${mm(h.least.margin)} on ${h.least.conditions.order}, using the actual final centers. Five belt centers per lane fit between the modeled rollers. Each lift needs up to ${h.need.toFixed(1)} N against an assumed ${s.liftN} N capacity.</p>
        <p>The model assumes the side guide is clear and both receiving belts are level with the raised transfer. It deducts the full seam, the side offset allowance and 10 mm from half the base width for stability.</p>
        <details><summary>Independent trajectory checks · ${m.audit.checks.filter(z=>z.ok).length} / ${m.audit.checks.length}</summary>
          ${table(['Check','Actual','Expected','Unit'],m.audit.checks.map(z=>[z.name,Number(z.actual.toPrecision(6)),Number(z.expected.toPrecision(6)),z.unit]))}</details>
        <p class="fine"><a href="https://www.interroll.com/fileadmin/products/product_data/RM-8731/RM8731_EN.pdf#page=2" target="_blank" rel="noopener noreferrer">Interroll RM 8731 ↗</a> lists a 0.3 s lift, up to 1 m/s and 50 kg in standard service. Maximum ratings may not combine. This custom 120 mm spacing differs from the catalog blade layout. No equipment compatibility or measured performance is implied.</p>
        </div>`,true);
      action('ulHome',home);action('ulEdit',edit);
    }
    function stress(){
      const row=(name,x)=>[name,sec(x.unload),num(x.failedDays)+' / '+num(x.days),num(x.runs-x.passed)+' / '+num(x.runs),num(x.peak),num(x.late)];
      const head=['Route','Pair time','Failed days','Failed tests','Peak queue','Late¹'];
      const cases=extended?ShiftUnloadStress.groups:[];
      dialog('How much waiting space is needed?',`<div class="phDoc ul">${bar()}
        <p>Keep the current arrival files, roller request of ${r.speed.toFixed(2)} m/s and flexible stop trigger at minute ${r.trigger/60000}. The station loads each pair in ${sec(r.plan.load)} and resets in ${sec(r.plan.reset)}. The second row per route adds ${s.wait} ms of receiver waiting to every pair.</p>
        <h3>${last.length} separate test days · six tests each</h3>
        ${table(head,['proposed','compact'].flatMap(k=>[row(names[k],r[k].standard.test),row(names[k]+' + wait',r[k].delayed.test)]))}
        <p>Each day runs with nominal and longest roller cycles, at the original arrivals and with a shift of ±${r.plan.drift/60000} minutes. Deadlines stay fixed. Each test needs at least ${r.plan.goal}% on time, zero unfinished and no more than ${num(r.plan.queueLimit)} waiting.</p>
        ${extended?`<h3>3,000 synthetic days with the same stop rule</h3>
          <p>The first two groups repeat the earlier station study. The final 1,000 days use new seeds from the same generator. All four route and timing combinations use the same orders on a given day.</p>
          ${cases.map(({start,cases:rows})=>`<h3>Days ${start}–${start+999}</h3>${table(head,rows.map(x=>row(names[x.key]+(x.timing==='delayed'?' + wait':''),x)))}`).join('')}
          <button id="ulBlocks" class="link">Save extended test ↓</button>`:'<p>The extended test belongs to the original synthetic example. Use these recalculated results for your settings.</p>'}
        <p class="fine">¹ Late cartons across repeated scenarios, including days meeting the percentage goal. Peak queue is the largest simultaneous waiting count. Excess demand stays visible. No buffer spillback or downstream evacuation is simulated.</p>
        </div>`,true);
      if(extended)action('ulBlocks',()=>download('unloader-stress.json',JSON.stringify(ShiftUnloadStress,null,2)));
      action('ulHome',home);action('ulEdit',edit);
    }
    function edit(){
      dialog('Edit the powered transfer',`<div class="phDoc ul"><div class="line ulTop">
        <button class="link" id="ulHome">← Cancel</button><button id="ulReset">Reset unloader</button></div>
        <p>Both lanes use the same settings. Enter center-to-center travel. Keep at least 620 mm plus the seam for the shorter route. The extra wait tests a delayed receiver after each pair.</p>
        ${fields.map(([name,list])=>`<h3>${name}</h3><div class="phFields phFour">${list.map(([k,label])=>number('ul_'+k,label,s[k],...U.ranges[k])).join('')}</div>`).join('')}
        <p class="fine">Grip values apply to the transfer belts. Enter force and mechanical power available at each drive. The side offset is uncertainty about transverse mass distribution. All defaults are study inputs. Change carton properties in the mixed-load test.</p>
        <div class="line"><button class="link" id="ulConfig">Save current settings ↓</button><button class="dark" id="ulApply">Test both layouts</button></div></div>`,true);
      action('ulHome',home);action('ulReset',()=>calculate(U.example()));
      action('ulConfig',()=>download('unloader-settings.json',JSON.stringify({physics:r.physics,plan:r.plan,unloader:s},null,2)));
      action('ulApply',()=>calculate(Object.fromEntries(Object.keys(s).map(k=>[k,numeric('ul_'+k)]))));
    }
    return {open};
  }
  root.ShiftUnloadUI=Object.freeze({create});
})(globalThis);
