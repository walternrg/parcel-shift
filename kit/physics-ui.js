// Inspect actual trajectories. All metrics, replay and downloads use the
// same run. The speed study never edits the other planning workspaces.
(function(root){
  'use strict';
  const P=ShiftPhysics,M=ShiftMachine;
  const ms=t=>(t/1000).toFixed(3)+' s',mps=n=>n.toFixed(2)+' m/s';
  const mm=n=>n===null?'—':n<0?'Crossed':(1000*n).toFixed(1)+' mm';
  const fmt=n=>Number.isFinite(n)?Number(n.toPrecision(6)).toString():'—';
  const scale=n=>Math.round(n*1e6)/1000;
  const labels={overload:'Overweight',load:'Support overloaded',overrun:'Boundary crossed',width:'Too wide',support:'Base too short',
    stall:'Insufficient force',timeout:'Timed out',blocked:'Obstruction',collision:'Contact',unstable:'Unstable load',
    reserve:'Below target',sensitivity:'Step disagreement',convergence:'Solver limit',energy:'Energy mismatch'};
  const table=(head,rows)=>'<div class="phTable"><table class="ledger"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function create(api,player){
    const {$,html,txt,on,press,dialog,close,download,number,numeric,opt,attempt,show}=api;
    let report=ShiftPhysicsExample,active=null,token=0;
    const cell=ShiftTransferUI.create(api,m=>{close();select('Inspect',m);});
    function capacity(unload){
      player.pause();
      attempt(()=>cell.open(report,unload==='receiver'?unload:unload===true));
    }
    const send=()=>download('roller-study.json',JSON.stringify(report,null,2));
    function open(){
      html('phPanel',`<div class="line"><h2>Stop test</h2><button class="link" id="phEdit">Edit loads ↗</button></div>
        <div class="line seg" id="phTabs"><button id="phControl">A + A</button><button id="phOriginal">A + B</button><button id="phProposed">Slower A + B</button></div>
        <div id="phLoads"></div>
        <div id="phEvent" aria-live="polite"></div>
        <div id="phChoice"></div>
        <button class="dark" id="phCapacity">Test a full shift ↗</button>
        <div class="line phFoot"><button id="phEvidence" class="link">Physics checks ↗</button><button id="phSave" class="link">Save study ↓</button></div>`);
      on('phCapacity',capacity);
      on('phEdit',edit);on('phEvidence',evidence);on('phSave',send);
      for(const id of ['Original','Control','Proposed'])on('ph'+id,()=>select(id));
      select('Original');
    }
    function frame(f){
      const o=f.boxes[1],gap=f.followLimit-o.x-o.l/2;
      txt('phGauge',f.staged?'Loads off the line':(f.followLimit?'Second · final limit':'Second · waiting limit')+' · '+mm(gap));
      $('phGauge').className=gap<=0?'crossed':'';
      for(const i of [0,1]){
        const o=f.boxes[i];
        txt('phV'+i,o.v.toFixed(3)+' m/s');
        txt('phN'+i,o.rollers+' rollers · '+o.peak.toFixed(1)+' N peak');
      }
    }
    function select(key,point){
      const r=report,s=r.settings,line=s.line,ok=r.status==='passed',chosen=r.selected;
      const c=point?.conditions||P.nominal(s,key==='Control'?'AA':'AB');
      const speed=point?.speed??(key==='Proposed'?chosen:line.speed);
      const config=P.settings(s,c,speed),run=M.simulatePair(config,point?.step||2);
      const {summary:x}=run,f=run.frames.at(-1),margin=x.followMargin===null?null:Math.min(x.margin,x.followMargin);
      active={speed,conditions:c,step:run.stepMs};
      for(const id of ['Original','Control','Proposed'])press('ph'+id,key===id);
      show('phProposed',ok&&chosen!==line.speed);
      html('phLoads',[config.lead,config.follow].map((o,i)=>`<div><span class="phTag">${c.order[i]}</span><div>
        <b>${o.mass} kg · ${scale(o.length)} mm base</b><small>Grip ${fmt(o.mu)} · Resistance ${fmt(o.resistance)}</small></div>
        <div><b id="phV${i}"></b><small id="phN${i}"></small></div></div>`).join(''));
      const j=x.margin<0?0:1;
      const headline=x.end==='overrun'?(j?'Second':'Lead')+' carton crossed the line':
        x.end!=='complete'?labels[x.end]:margin*1000+1e-7<s.reserve?'Stopped short of target margin':'Both cartons stopped within limits';
      const risk=x.end!=='complete'||margin*1000+1e-7<s.reserve;
      const detail=x.end==='overrun'?'Still moving at '+f.boxes[j].v.toFixed(3)+' m/s at the crossing.':
        x.end==='complete'?'Target '+s.reserve+' mm clearance for each carton.':x.message;
      $('phEvent').className=risk?'phRisk':'phGood';
      html('phEvent',`<div class="line phSmall"><span>Request ${mps(speed)} · ${config.delay} ms</span><span>${ms(x.duration)}</span></div>
        <h3>${headline}</h3><div>${detail}</div>
        <div class="phMargins"><span>Lead <b>${x.followMargin===null?'—':mm(x.margin)}</b></span><span>Second <b>${mm(x.followMargin)}</b></span></div>
        <div class="line"><button class="link" id="phSlow">Slow replay ↗</button><button class="link" id="phLedger">Energy balance ↗</button></div>`);
      show('phSlow',!!x.duration);
      const last=r.results.at(-1),n=r.challenge;
      const action=ok?(chosen===line.speed?'Request passed the grid':'Try '+mps(chosen)):(r.status==='sensitive'?'Rejected on extra cases':r.status==='check-failed'?'Reference check failed':'No tested request passed');
      html('phChoice',`<div class="line"><strong>${action}</strong><button class="link" id="phGrid">See tests ↗</button></div>
        <p>${ok?last.tested+' runs · '+mm(last.worst.margin)+' minimum clearance.':'Review the first failure before changing settings.'}
        ${n?.tested?n.originalMisses+' → '+n.misses+' misses in '+n.tested+' extra cases.':''}</p>
        <small>Model estimates · Verify hardware before use.</small>`);
      on('phGrid',grid);on('phLedger',ledger);
      on('phSlow',()=>{
        const hit=run.events.find(e=>e.code==='impact');
        player.pause(Math.max(0,(hit?.ms??x.duration)-1700));
        player.view(x.end==='overrun'&&j===1&&f.boxes[1].x>0||hit?'Sensor':'Overview');
        $('mcRate').value='0.25';$('mcPlay').click();
      });
      player.mount(run);
      player.view('Overview');
      if(point)player.pause(run.summary.duration);
    }
    function grid(){
      player.pause();
      const r=report,s=r.settings,n=r.challenge,ok=r.status==='passed',row=r.results.at(-1);
      const inspect=[];
      const list=r.results.map((x,i)=>{
        const m=x.first||x.worst,c=m.conditions;
        inspect.push(m);
        return [`<button class="link" id="phPick${i}">${mps(m.speed)} ↗</button>`,x.tested,x.first?m.reasons.map(k=>labels[k]).join(', '):'Grid passed',
          c.order,c.delay+' ms',c.torque+'%',c.front+' / '+c.rear+'%',mm(m.margin)];
      });
      dialog('Which requests held up?',`<div class="phDoc">
        <p>Test both load orders and both matching pairs. For each position vary grip independently between ${s.gripPct}% and 100% of its input, torque between ${s.torquePct}% and 100% of rated output, and response between ${s.line.delay} and ${s.delayMax} ms. These are endpoint scenarios.</p>
        <p>${r.conditions} combinations per integration step · ${r.steps.join(', ')} ms · ${s.reserve} mm minimum clearance. Reject on the first failure. Select a speed to replay that failure or the smallest clearance in a passing row.</p>
        ${table(['Request','Runs','Result','Order','Delay','Torque','Grip %','Margin'],list)}
        ${row?.worst?`<h3>Grid at ${mps(r.selected)}</h3>
          <p>Smallest stop clearance ${mm(row.worst.margin)} · longest cycle ${ms(row.longest)}. Across time steps, clearance differed by at most ${mm(row.maxSpread)} and cycle time by ${row.maxTimeSpread} ms. Reject above 10 mm or 60 ms difference. These are numerical checks.</p>`:''}
        ${n?.tested?`<h3>Additional conditions · ${n.tested} paired cases</h3>
          <p>After selection, test other combinations inside the same ranges at 2 ms. Original misses ${n.originalMisses} · revised misses ${n.misses} · recovered ${n.recovered} · newly failed ${n.regressed}. ${ok?'All extra cases passed.':'The extra cases rejected this speed.'} This fixed sample does not estimate failure probability.</p>
          <button id="phExtra">Replay ${n.first?'first failure':'tightest extra case'} ↗</button>`:''}
        <p>The teal marker tracks the second carton’s front edge. The yellow marker shows its current boundary. Tick spacing is 20 mm. Only the speed request changes between trials. A grip percentage multiplies the material coefficient. Torque scales rated output after gearing. A miss includes crossing a boundary, inadequate reserve, instability or numerical failure. The waiting boundary counts until the next zone clears.</p>
        <div class="line"><button id="phRun" class="dark">Recompute all tests</button><button id="phReset">Restore example</button></div>
        </div>`,true);
      inspect.forEach((m,i)=>on('phPick'+i,()=>{close();select('Inspect',m);}));
      if(n?.tested)on('phExtra',()=>{close();select('Inspect',n.first?.after||n.worst);});
      on('phRun',()=>calculate(s));
      on('phReset',()=>{report=ShiftPhysicsExample;close();open();});
    }
    function ledger(){
      player.pause();
      const r=player.get(),x=r.summary,e=x.energy;
      dialog('Where did the drive work go?',`<div class="phDoc"><p>Full replay · ${active.conditions.order} · ${mps(active.speed)} request · ${active.step} ms step · ${active.conditions.torque}% rated torque · ${active.conditions.delay} ms delay</p>
        ${table(['Mechanical energy','Joules'],[
          ['Positive drive work',fmt(e.input)],['Removed by braking',fmt(e.brake)],['Rolling resistance',fmt(e.rolling)],
          ['Sliding contacts',fmt(e.sliding)],['Rigid impact loss',fmt(e.impact)],['Still moving at end',fmt(e.kinetic)],['Unexplained difference',fmt(e.residual)]])}
        <p>Each contact impulse acts on a carton and its supporting rollers with opposite signs. Residual is drive input less braking, rolling, sliding, impact and remaining kinetic energy. Numerical contact gain is ${fmt(e.contactGain)} J. ${x.solverLimitSteps} steps reached the iteration cap.</p>
        <p>Highest roller reaction ${x.peakNormal.toFixed(1)} N. ${x.minSupport===null?'Loads staged off the line.':'Smallest distance from the load resultant to an outer support '+mm(x.minSupport)+'. Fewest loaded rollers under a carton '+x.leastRollers+'.'}
        Lead motion without direct motor-roller support ${ms(x.followerOnlyMs)}. Check transmission and support geometry before relying on these times.</p>
        <p class="fine">Mechanical work at the rollers excludes electrical losses and heat recovery. Impact uses an inelastic stop. No peak contact force or carton damage is inferred.</p></div>`);
    }
    function evidence(){
      player.pause();
      const r=report;
      dialog('Checks against known physics',`<div class="phDoc"><p>${r.checks.filter(q=>q.ok).length} of ${r.checks.length} integration steps passed. Compare the production model with independent equations and a published steady-speed example.</p>
        <p><a href="https://www.interroll.com/fileadmin/Downloads/Catalogs/RollerDrive_and_Controls/DC_Platform_USA.pdf#page=75" target="_blank" rel="noopener noreferrer">Interroll DC Platform · p. 75 ↗</a> uses 30 kg, 0.04 resistance, 25 mm roller radius and 0.5 m/s. The first three rows use its printed precision.</p>
        ${table(['Check','Target','2 ms','1 ms','4 ms','Unit'],r.checks[0].checks.map((v,i)=>[v.name,fmt(v.expected),
          ...r.checks.map(q=>fmt(q.checks[i].actual)+(q.checks[i].ok?'':' · FAIL')),v.unit]))}
        <p>These checks can catch calculation errors. They cannot establish real-world accuracy. The flat rigid base, level line, assumed friction, 82% transmission efficiency and equivalent 10 kg rotary inertia per zone remain model inputs. The model stops on loss of support. It does not simulate a falling carton, crushed packaging, fatigue or lateral motion.</p></div>`,true);
    }
    function edit(){
      player.pause();
      const s=report.settings,c=s.line;
      function form(k,o){
        return `<section><h3>Carton ${k}</h3><div class="phFields">
          ${number(k+'Kg','Mass (kg)',o.mass,1,100,.1)}
          ${number(k+'L','Length (mm)',scale(o.length),240,720)}
          ${number(k+'W','Width (mm)',scale(o.width),150,800)}
          ${number(k+'H','Height (mm)',scale(o.height),100,700)}
          ${number(k+'Cg','Mass center height (mm)',scale(o.cg),.1,699.9,.1)}
          ${number(k+'X','Forward offset (mm)',scale(o.offset),-359.9,359.9,.1)}
          ${number(k+'Grip','Grip coefficient',o.mu,.01,.9,.001)}
          ${number(k+'Roll','Rolling resistance',o.resistance,.005,.12,.001)}
          </div></section>`;
      }
      dialog('Edit the mixed-load test',`<div class="phDoc"><div class="phForms">${form('A',c.lead)}${form('B',c.follow)}</div>
        <p>Measure height above the carton base. Positive offset moves the mass center toward the leading face. A high or off-center load can lose support during braking or acceleration.</p>
        <h3>Drive and controller</h3>
        <div class="phFields phFour">
        <label>Gear ratio<select id="phGear">${[18,21,30].map(k=>opt(k,k+':1',c.gear)).join('')}</select></label>
        ${number('phSpeed','Speed request (m/s)',c.speed,.1,1,.01)}
        ${number('phRamp','Ramp (m/s²)',c.accel,.2,3,.1)}
        ${number('phDelay','Response (ms)',c.delay,0,500)}
        ${number('phLag','Upper delay (ms)',s.delayMax,0,500)}
        ${number('phTorque','Minimum torque (%)',s.torquePct,50,100)}
        ${number('phGrip','Minimum grip (%)',s.gripPct,10,100)}
        ${number('phReserve','Stop reserve (mm)',s.reserve,0,400)}</div>
        <p>Keep the exact requested speed first. Test lower requests on a 0.05 m/s grid. The drive may cap actual speed. The 50 kg zone limit, 600 mm minimum carton length and 580 mm clear width screen remain in effect.</p>
        <div class="line"><label><input type="checkbox" id="phJam" ${c.jam?'checked':''}> Obstruction in zone 3</label>
        <button id="phApply" class="dark">Test mixed loads</button></div></div>`,true);
      on('phApply',()=>attempt(()=>{
        function load(k){
          const get=n=>numeric(k+n);
          return {mass:get('Kg'),length:get('L')/1000,width:get('W')/1000,height:get('H')/1000,cg:get('Cg')/1000,
            offset:get('X')/1000,mu:get('Grip'),resistance:get('Roll')};
        }
        const s=P.normalize({line:{lead:load('A'),follow:load('B'),gear:numeric('phGear'),speed:numeric('phSpeed'),
          accel:numeric('phRamp'),delay:numeric('phDelay'),jam:$('phJam').checked},reserve:numeric('phReserve'),
          gripPct:numeric('phGrip'),torquePct:numeric('phTorque'),delayMax:numeric('phLag')});
        return calculate(s);
      }));
    }
    async function calculate(s){
      const t=++token;
      dialog('Testing mixed loads','<div class="phDoc"><b id="phProgress" aria-live="polite">Checking equations…</b><progress id="phMeter"></progress><p>Leave this window open while the solver compares both load orders and matching pairs. Closing cancels the search.</p><button id="phCancel">Cancel test</button></div>');
      const marker=$('phProgress');
      const current=()=>t===token&&$('modal').open&&marker===$('phProgress');
      on('phCancel',()=>{token++;close();});
      try{
        const it=P.study(s);
        for(;;){
          await new Promise(resolve=>setTimeout(resolve,0));
          if(!current())return;
          const {done,value:v}=it.next();
          if(done){report=v;close();open();return;}
          txt('phProgress',(v.challenge?'Additional cases':'Request '+mps(v.speed))+' · '+v.tested+' / '+v.total);
          $('phMeter').max=v.total;$('phMeter').value=v.tested;
        }
      }catch(e){if(current())txt('error',e.message);}
    }
    return {open,frame,capacity};
  }
  root.ShiftPhysicsUI=Object.freeze({create});
})(globalThis);
