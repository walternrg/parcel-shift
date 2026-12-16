// The same selected roller study supplies the schedule, cycle replays and exports.
(function(root){
  'use strict';
  const C=ShiftTransfer,I=ShiftCellInput,M=60000;
  const sec=t=>Number((t/1000).toFixed(3))+' s',mins=t=>Number((t/M).toFixed(2))+' min';
  const clock=t=>Math.floor(t/3600000)+'h '+String(Math.floor(t/M)%60).padStart(2,'0')+'m';
  const pct=x=>(100*x.onTime/(x.parcels||2*x.pairs)).toFixed(2)+'%';
  const result=v=>v==='passed'?'Passed':v==='sensitive'?'Failed on new days':'Failed screening';
  const table=(head,rows)=>'<div class="phTable"><table class="ledger"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const colors=['#b34719','#667187','#007369'];
  function graph(lines,p){
    // Use the maximum in each column so even a very brief overload survives downsampling.
    const w=600,h=122,x=i=>46+i,top=Math.max(2,p.queueLimit,...lines.map(l=>l.run.summary.peak)),y=n=>14+h-h*n/top;
    const marks=[0,1,2,3,4].map(i=>`<text x="${x(i*w/4)}" y="157" text-anchor="${i===4?'end':i?'middle':'start'}">${clock(p.cutoff*i/4)}</text>`).join('');
    const curves=lines.map(({run,color},k)=>{
      const data=Array(w).fill(0),bin=t=>Math.min(w-1,Math.floor(t*w/p.cutoff));
      for(let i=0;i<run.points.length;i++){
        const [t,n]=run.points[i],next=run.points[i+1]?.[0]??p.cutoff;
        if(next===t&&i+1<run.points.length)continue;
        const end=bin(Math.max(t,next-1));
        for(let j=bin(t);j<=end;j++)data[j]=Math.max(data[j],n);
      }
      const d=data.map((v,i)=>(i?'L':'M')+x(i)+' '+y(v).toFixed(2)).join(' ');
      return `<path d="${d}" stroke="${color}" fill="none" stroke-width="${k===lines.length-1?2.6:1.8}" stroke-linejoin="round"/>`;
    }).join('');
    return `<svg class="tcPlot" role="img" aria-label="Peak waiting parcels through the shift. Exact peaks in the table." viewBox="0 0 664 164">
      <path d="M46 14V136H646" fill="none" stroke="#ccd9d7"/>
      <text x="38" y="140" text-anchor="end">0</text>${curves}
      <path d="M46 ${y(p.queueLimit)}H646" stroke="#162d3a" stroke-dasharray="5 4"/>
      <text x="38" y="${y(p.queueLimit)+4}" text-anchor="end">${p.queueLimit}</text>${marks}</svg>`;
  }
  function create(api,inspect){
    const {$,txt,on,html,dialog,change,esc,numeric,number,readFile,download,attempt,num,opt}=api;
    let screen=I.sample(),hold=I.sample(9,24),sample=true,p=C.example(),report,r,extended;
    let day=0,offset=0,key='slow',trial=0;
    const transfer=ShiftUnloadUI.create(api,home);
    function unload(direct){attempt(()=>transfer.open(report,r,screen,hold,extended,direct==='receiver'));}
    const send=(name,data)=>download(name+'.json',JSON.stringify(data,null,2));
    function compute(study,plan,a,b,synthetic){
      const next=C.study(study,plan,a,b);
      report=study;r=next;p=r.plan;screen=a;hold=b;sample=synthetic;
      extended=sample&&JSON.stringify(study.settings)===JSON.stringify(ShiftPhysics.example())&&
        JSON.stringify(p)===JSON.stringify(C.example())&&r.stress?.trigger===ShiftTransferChallenge.first.trigger;
      day=0;offset=0;key='slow';trial=0;
      if(extended){
        const {failures,worst}=ShiftTransferChallenge.first;
        trial=failures.flatMap(x=>x.misses).findIndex(m=>m.n===worst.n&&m.offset===worst.offset&&m.key===worst.key);
      }
      if(r.stress){
        const fail=r.stress.test.find(z=>z.fixedMisses.length);
        if(fail){day=hold.findIndex(d=>d.id===fail.fixedMisses[0]);offset=fail.offset;key=fail.key;}
      }
      home();
    }
    function open(study,direct=false){
      if(study.status!=='passed'){
        dialog('No shift forecast','<p>The mixed-load study found no qualifying speed. Close this window and check the cartons, stop reserve or obstruction before scheduling the station.</p>');return;
      }
      if(report!==study)compute(study,p,screen,hold,sample);else home();
      if(direct)unload(direct);
    }
    function home(){
      const s=r.stress,t=r.timing,slow=s.test.filter(x=>x.key==='slow'),n=hold.length*3;
      const counts=k=>slow.reduce((v,x)=>v+x[k].passed,0);
      const label=sample?'Synthetic':'Imported';
      const header=extended?`<div class="tcHero"><div class="tcKicker">Extended test · 1,000 synthetic days</div>
        <strong>${ShiftTransferChallenge.first.failures.length} days exposed a bottleneck</strong>
        <p>Peak demand reached ${ShiftTransferChallenge.first.peak} waiting places. Test a ${sec(ShiftTransferChallenge.replay.unload)} unload target against the original ${sec(p.unload)} per pair.</p>
        <button id="tcFailures">Inspect failures &amp; fix ↗</button></div>`:'';
      dialog('Can the station keep up?',`<div class="phDoc tc">
        <div class="line tcMeta"><span>${label}${sample?' · 2,000 parcels/day':''} · ${screen.length} screening days + ${hold.length} test days · ${t.speed.toFixed(2)} m/s</span>
        <button class="link" id="tcEdit">Change shift ↗</button></div>
        ${header}
        <div class="line ulCall"><b>Can the unloader meet its target?</b><button id="tcUnload" class="link">Test the transfer ↗</button></div>
        <div class="line"><h3>Test scenarios meeting all three limits</h3><button class="link" id="tcWhy">See calculations ↗</button></div>
        <div class="tcStats">${[['Current','before',clock(p.baseline)],['Fixed','fixed',clock(r.stop)],['When clear','flexible','From '+clock(s.trigger)]].map(([name,k,sub],i)=>
          `<div style="--series:${colors[i]}"><span>${name}</span><strong>${counts(k)}<small> / ${n}</small></strong>${sub}</div>`).join('')}</div>
        <p>${hold.length} test days with arrivals as planned, ${mins(p.drift)} early and ${mins(p.drift)} late. Use the longest tested motion per order. Each shift needs ${p.goal}% on time, no unfinished cartons and at most ${num(p.queueLimit)} waiting.</p>
        <p class="tcRule"><b>Flexible stop · ${result(s.flexStatus)} on these shifts</b> &nbsp; From ${clock(s.trigger)}, take the ${mins(p.breakMs)} stop when both station and queue are empty. Start by ${clock(p.latest)} even if work is waiting. All times run from shift opening.</p>
        <div class="line tcControls"><b>Queue by shift</b>
          <select id="tcDay" aria-label="Test shift">${hold.map((d,i)=>opt(i,d.id,i===day?i:-1)).join('')}</select>
          <select id="tcOffset" aria-label="Arrival timing">${[-p.drift,0,p.drift].map(v=>opt(v,v?mins(Math.abs(v))+(v>0?' late':' early'):'As planned',offset)).join('')}</select>
          <select id="tcKey" aria-label="Motion times">${opt('slow','Longest cycles',key)+opt('nominal','Nominal cycles',key)}</select>
        </div>
        <div id="tcGraph"></div>
        <div class="line tcFoot"><button id="tcLedger" class="link">Save shift ledger ↓</button><button id="tcSave" class="link">Save study ↓</button>
        <button id="tcTimes" class="link">Replay physical cycles ↗</button></div>
        <p class="fine">One powered station handles two cartons per cycle. The queue shows required space even after overflow. Deadlines apply at discharge. Loading, unloading and reset are assumptions. No field calibration.</p></div>`,true);
      on('tcUnload',unload);
      if(extended)on('tcFailures',failures);
      on('tcWhy',details);on('tcTimes',cycles);on('tcEdit',edit);
      on('tcSave',()=>send('station-study',r));
      const update=()=>{day=numeric('tcDay');offset=numeric('tcOffset');key=$('tcKey').value;plot();};
      for(const id of ['tcDay','tcOffset','tcKey'])change(id,update);
      plot();
    }
    function line(d,p,key,stop,i,name){
      return {name,color:colors[i],stop,plan:p,run:C.trace(d,p,r.timing[key],stop)};
    }
    function display(d,lines,mode){
      html('tcGraph',graph(lines,p)+table(['Rule','Stop starts','Peak','Over limit','On time','Late','Unfinished'],lines.map(({name,color,stop,run:{summary:x}})=>
        [`<b style="color:${color}">${name}</b>`,clock(stop)+' '+Math.floor(stop/1000)%60+'s',num(x.peak),x.overMs>=M?mins(x.overMs):x.overMs?sec(x.overMs):'—',pct(x),num(x.late),num(x.unfinished)])));
      on('tcLedger',()=>send('station-ledger',{day:d,mode,times:r.timing[mode],lines:lines.map(({name,stop,plan,run})=>({name,stop,plan,summary:run.summary,rows:run.rows}))}));
    }
    function plot(){
      const d=C.shift(hold[day],offset),st=C.idleStop(d,p,r.timing[key],r.stress.trigger);
      display(d,[line(d,p,key,p.baseline,0,'Current'),line(d,p,key,r.stop,1,'Fixed'),line(d,p,key,st,2,'When clear')],key);
    }
    function failures(){
      const {first,replay,second,probes}=ShiftTransferChallenge;
      const picks=first.failures.flatMap(x=>x.misses),x=picks[trial];
      dialog('What broke on the longer run?',`<div class="phDoc tc">
        <div class="line"><button class="link" id="tcBack">← Shift study</button><button id="tcCheckUnload" class="link">Test unload physics ↗</button><button class="link" id="tcProof">Save challenge ↓</button></div>
        <p>Keep the same transfer speed, arrival pattern generator and stop rule from ${clock(first.trigger)}. Each day gets six tests across two cycle models and three arrival times. A day fails if any one misses a target.</p>
        ${table(['Synthetic block','Unload / pair','Failed days','Failed tests','Peak','Late¹'],[first,replay,second].map((a,i)=>[
          ['1,000 new days','Same days','Next 1,000 days'][i],sec(a.unload),a.failures.length,num(a.runs-a.passed),num(a.peak),num(a.late)]))}
        <p class="fine">¹ Late cartons summed across all six scenarios per day, including shifts above the ${p.goal}% target. Scenario totals count the same demand repeatedly.</p>
        <p class="tcRule">Tried ${probes.length} shorter unload times in 0.25 s steps on the failed days. <b>${sec(replay.unload)} per pair</b> was the first that cleared all of them. The full replay used all ${p.queueLimit} waiting places at peak. Verify the handling time and allow for variability before specifying equipment.</p>
        <div class="line tcControls"><b>Reproduce a failure</b>
        <select aria-label="Failed test" id="tcMiss">${picks.map((m,i)=>opt(i,m.id+' · '+(m.offset?mins(Math.abs(m.offset))+(m.offset>0?' late':' early'):'on time')+' · '+(m.key==='slow'?'longest':'nominal'),trial)).join('')}</select></div>
        <div id="tcGraph"></div>
        <div class="line"><button class="link" id="tcLedger">Save shift ledger ↓</button><button class="link" id="tcDayFile">Save original arrivals ↓</button></div>
        <p class="fine">The dashed line marks the space limit. Only the unloading assumption changes. These synthetic days cannot establish the probability of a failure in a warehouse.</p></div>`,true);
      const raw=I.sample(x.n,1)[0],d=C.shift(raw,x.offset);
      display(d,[first,replay].map((a,i)=>{
        const adjusted={...p,unload:a.unload},stop=C.idleStop(d,adjusted,r.timing[x.key],a.trigger);
        return line(d,adjusted,x.key,stop,2*i,sec(a.unload));
      }),x.key);
      change('tcMiss',()=>{trial=numeric('tcMiss');failures();});
      on('tcCheckUnload',unload);on('tcProof',()=>send('station-challenge',ShiftTransferChallenge));on('tcBack',home);
      on('tcDayFile',()=>download('original-arrivals.csv',I.csv([raw])));
    }
    function details(){
      const s=r.stress,x=r.test.slow,f=r.budget?.firstFailure;
      dialog('How the stop was chosen',`<div class="phDoc tc">
        <div class="line"><button id="tcBack" class="link">← Shift study</button><button id="tcTimes" class="link">Inspect cycle times ↗</button></div>
        <p>Keep the same FIFO pairs and the whole ${mins(p.breakMs)} stop. Pick a fixed time on ${screen.length} screening days at the original arrival times using the longest tested cycles. A viable current slot stays in place.</p>
        <p>Test the fixed times and flexible triggers again for early, unchanged and late arrivals on the screening set, with nominal and longest motion times. Choose the trigger that passes the most cases, then compare unfinished work, timely cartons, queue peak and time over the limit. In a tie use the latest trigger.</p>
        ${table(['Start','Fixed · planned','Fixed · stress','When clear · stress','Peak if flexible'],r.options.map((a,i)=>{
          const z=s.options[i];
          return [clock(a.stop)+(a.stop===p.baseline?' · current':''),a.passed+'/'+a.days+(a.stop===r.stop?' ✓':''),z.fixed.passed+'/'+z.days,
            z.passed+'/'+z.days+(z.trigger===s.trigger?' ✓':''),z.peak];
        }))}
        <p>Check marks indicate the selected times. ${hold.length} other shifts then test both choices without retuning. Deadlines stay fixed when arrivals move. Early arrivals wait until opening. Demand after cutoff stays unfinished.</p>
        <h3>Results on separate shifts</h3>
        ${table(['Arrivals','Cycles','Current','Fixed','Flexible','Flexible peak','Flexible late'],s.test.map(z=>[
          z.offset===0?'Planned':mins(Math.abs(z.offset))+(z.offset>0?' late':' early'),z.key==='slow'?'Longest':'Nominal',
          ...[z.before,z.fixed,z.flexible].map(a=>a.passed+'/'+a.days),z.flexible.peak,num(z.flexible.late)]))}
        <p>Fixed stop at ${clock(r.stop)} · ${result(s.fixedStatus)} across timing scenarios. Flexible stop · ${result(s.flexStatus)}. Arrival offsets apply to the entire intake. These cases do not cover every possible wave.</p>
        <p>At the original arrivals with longest cycles, the fixed comparison recovered ${num(x.gained)} individual deadlines and lost ${num(x.lost)}. ${r.budget?('The fixed plan passed with up to '+sec(r.budget.tested)+' extra per unload in this test. '+(f?'At +'+sec(f.extra)+', '+esc(f.id)+' failed.':'The search stopped at its limit.')):'No additional unload allowance is claimed.'}</p></div>`,true);
      on('tcBack',home);on('tcTimes',cycles);
    }
    function cycles(){
      const t=r.timing,orders=['AA','AB','BA','BB'];
      dialog('From roller motion to station time',`<div class="phDoc tc"><button class="link" id="tcBack">← Shift study</button>
        <p>At ${t.speed.toFixed(2)} m/s a powered fixture loads two cartons in ${sec(p.load)}, waits for both to stop, unloads them in ${sec(p.unload)} and resets in ${sec(p.reset)}. No overlap. Select a pair to replay the longest tested motion in 3D.</p>
        ${table(['Pair','Tests','Nominal','Longest','Full slot','Clearance'],orders.map(k=>[
          `<button class="link" id="tc${k}">${k} ↗</button>`,t.counts[k],sec(t.nominal[k]),sec(t.slow[k]),sec(t.slow[k]+p.load+p.unload+p.reset),
          (t.witness[k].margin*1000).toFixed(1)+' mm']))}
        <p>A is ${r.physics.line.lead.mass} kg and B is ${r.physics.line.follow.mass} kg. Front carton first. Each pair occupies the entire line. Both cartons discharge after unloading, with separate due times. A full slot must fit before the scheduled stop. A reset may extend past cutoff.</p>
        <p>Nominal uses the original grip, rated torque and controller delay at a 2 ms step. Longest takes the largest observed duration per order across all passing grid and additional trials. Clearance belongs to that specific replay. Untested conditions can take longer.</p>
        <p class="fine">The powered load and unload mechanism is assumed. The roller model does not verify its feasibility. Waiting demand can exceed the available space and stays visible. The study excludes upstream blocking, subsequent sorting and truck departure.</p></div>`,true);
      for(const k of orders)on('tc'+k,()=>inspect(t.witness[k]));
      on('tcBack',home);
    }
    function edit(){
      const fields=[
        ['cutoff','Cutoff (min)',M,1,1440],['goal','On time (%)',1,1,100],['queueLimit','Waiting places',1,0,10000],['drift','Arrival shift (± min)',M,1,60],
        ['load','Load pair (s)',1000,.001,600,.001],['unload','Unload pair (s)',1000,.001,600,.001],['reset','Reset (s)',1000,0,600,.001],['breakMs','Stop length (min)',M,1,1440],
        ['baseline','Current start (min)',M,0,1440],['earliest','Earliest (min)',M,0,1440],['latest','Latest (min)',M,0,1440],['step','Search step (min)',M,1,1440]];
      dialog('Change the shift',`<div class="phDoc tc">
        <div class="line"><button id="tcBack" class="link">← Cancel</button><button id="tcReset">Reset shift &amp; arrivals</button></div>
        <p>Use elapsed time from opening. Keep the whole stop inside the shift. The current start must lie in the search window. You can test up to 48 slots plus the current start.</p>
        <div class="phFields phFour">${fields.map(([k,label,u,a,b,step])=>number('tc_'+k,label,p[k]/u,a,b,step)).join('')}</div>
        <h3>Fixed carton pairs · ${sample?'Synthetic arrivals':'Imported arrivals'}</h3>
        <p>Use these shifts or replace both CSVs with separate groups of days. Keep anonymous IDs. Ready time and both deadlines use seconds from opening. Sort pairs by readiness within each day. Keep files and downloads private.</p>
        <div class="phForms">${['Screen','Test'].map((k,i)=>`<section><label>${k} days<input id="tc${k}" type="file" accept=".csv,text/csv"></label>
        <div class="line"><span id="tc${k}State">${(i?hold:screen).length} days</span><button class="link" id="tc${k}Down">Current CSV ↓</button></div></section>`).join('')}</div>
        <p class="fine">The extended 1,000-day challenge applies only to the unchanged example. Use the command line for larger files. Browser limit per set is 30,000 pairs.</p>
        <div class="line"><button class="link" id="tcConfig">Save current settings ↓</button><button class="dark" id="tcApply">Test shift</button></div></div>`,true);
      const pending=[null,null];
      for(const [i,k] of ['Screen','Test'].entries()){
        const id='tc'+k;
        on(id+'Down',()=>download(k.toLowerCase()+'.csv',I.csv(i?hold:screen)));
        readFile(id,16000003,data=>{
          pending[i]=null;txt(id+'State','Check file');
          const days=I.parse(data);
          if(days.reduce((n,d)=>n+d.pairs.length,0)>30000)throw Error('Use at most 30,000 pairs per CSV in the browser.');
          pending[i]={days,file:$(id).files[0]};txt(id+'State',days.length+' new days');txt('error','');
        });
      }
      on('tcBack',home);on('tcConfig',()=>send('station-settings',{physics:r.physics,plan:p}));
      on('tcReset',()=>attempt(()=>compute(report,C.example(),I.sample(),I.sample(9,24),true)));
      on('tcApply',()=>attempt(()=>{
        const data={};
        for(const [k,label,u] of fields){
          const n=numeric('tc_'+k)*(u===M?1:u);
          if(Math.abs(n-Math.round(n))>1e-7)throw Error('Check the precision for '+label+'.');
          data[k]=Math.round(n)*(u===M?M:1);
        }
        const files=['tcScreen','tcTest'].map(id=>$(id).files?.[0]);
        if(files.some(Boolean)&&!files.every((f,i)=>f&&pending[i]?.file===f))throw Error('Load both valid CSVs before running the test.');
        const replace=files.every(Boolean);
        compute(report,data,replace?pending[0].days:screen,replace?pending[1].days:hold,!replace&&sample);
      }));
    }
    return {open};
  }
  root.ShiftTransferUI=Object.freeze({create});
})(globalThis);
