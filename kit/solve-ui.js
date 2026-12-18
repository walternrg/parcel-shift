// Everything on this page stays local. Keep draft inputs and the last
// completed decision separate so cancelling a search cannot relabel a run.
(function(root){
  'use strict';
  const Z=ShiftSolve,I=ShiftCellInput;
  const issues={space:'Overflow',reserve:'Low reserve',service:'On-time target',cutoff:'Unfinished',break:'Break window',promise:'Newly missed deadline'};
  const fault={loader:'Loader stops',receiver:'Receiver stops',grip:'Grip wear'};
  const labels=xs=>xs.map(k=>issues[k]).join(' · ')||'Clear';
  const costs={intakeCost:'New intake pair',slotCost:'New receiver pair',moveCost:'Reuse intake pair',
    receiverCost:'Receiver restart',loaderCost:'Loader restart',gripCost:'Maintain grip'};
  const sec=n=>+(n/1000).toFixed(3)+' s';
  const table=(head,rows)=>`<div class="overflow"><table class="ledger"><thead><tr>${head.map(k=>'<th>'+k+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(cols=>'<tr>'+cols.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
  function open(api,active,protectedMode=true){
    const example=protectedMode?ShiftProtectExample:ShiftSolveExample;
    const proof=protectedMode?ShiftProtectStress:ShiftSolveStress;
    const {$,on,txt,html,esc,dialog,readFile,opt,num,time,number,numeric,attempt,download}=api;
    const click=(id,fn)=>on(id,()=>attempt(fn)),usd=n=>'$'+num(n);
    const save=(name,data)=>download('parcel-shift-'+name+'.json',JSON.stringify(data,null,2));
    const inputs=(m,p)=>({physics:m.physics,plan:m.plan,unloader:m.unloader,receiver:m.receiver,policy:p});
    const fresh=()=>({first:Z.screen(),second:protectedMode?Z.protectedHoldout():Z.holdout(),settings:inputs(example.model,example.policy),origin:'Synthetic shifts'});
    let data=active?null:fresh(),r=active?null:example;
    let draft=active?{first:active.first,second:active.last,settings:inputs(active.model,protectedMode?Z.protectedPolicy():Z.example()),origin:'Receiver study'}:data;
    const extended=()=>r&&data.origin==='Synthetic shifts'&&
      ['model','policy','choice','screen','test'].every(k=>JSON.stringify(r[k])===JSON.stringify(example[k]))&&
      ['model','policy','choice'].every(k=>JSON.stringify(proof[k])===JSON.stringify(r[k]))?proof:null;
    const cartons=()=>ShiftPromiseUI.draw(api,view,r,data,extended());
    const tabs={Decision:decision,Trace:trace,Cartons:cartons,Evidence:evidence,Limits:edit};
    function view(tab,body){
      const names={Decision:'Decision',Trace:'Trace failure',Cartons:'Cartons',Evidence:'Evidence',Limits:'Set limits'};
      dialog((tab==='Limits'?draft.settings.policy:r.policy).protectDeadlines?'Protect individual deadlines':'Find and fix failures',`<div class="sz">
        <div class="szNav">${Object.keys(names).map(k=>`<button id="sz${k}" aria-pressed="${tab===k}" ${(!r&&k!=='Limits')||(k==='Cartons'&&!r?.choice)?'disabled':''}>${names[k]}</button>`).join('')}
        ${active?'<button id="szBack" class="link">← Receiver</button>':''}</div>${body}</div>`,true);
      for(const key of Object.keys(tabs))click('sz'+key,()=>{if(key!==tab)tabs[key]();});
      if(active)click('szBack',active.back);
    }
    function parts(d){
      const {model:m,policy:p}=r,y=m.receiver,lines=[];
      if(d.intake)lines.push(['Add '+num(2*d.intake)+' intake places',d.intake+' pairs × '+usd(p.intakeCost),d.intake*p.intakeCost]);
      if(d.bought)lines.push(['Add '+d.bought+' receiver positions','New floor space',d.bought*p.slotCost]);
      if(d.moved)lines.push(['Convert '+d.moved+' intake pairs','Lose '+(d.moved*2)+' intake places',d.moved*p.moveCost]);
      if(d.fast)lines.push(['Receiver restart',sec(y.jamMs)+' → '+sec(y.restoreMs),p.receiverCost]);
      if(d.protect)lines.push(['Loader restart',sec(p.loaderMs)+' → '+sec(p.loaderTarget),p.loaderCost]);
      if(d.maintain)lines.push(['Maintain grip','Keep fresh timing all shift',p.gripCost]);
      if(d.gate)lines.push(['Coordinate the break','Wait for the original line’s signal',p.referenceCost]);
      if(d.trigger!==m.trigger)lines.push(['Change break trigger',time(m.trigger)+' → '+time(d.trigger),0]);
      return lines;
    }
    function caption(d){
      return parts(d).map(x=>x[0]).join(' · ')||'Keep current line';
    }
    const shotName={both:'Both',receiver:'Receiver',loader:'Loader'};
    const misses=()=>r.probe?.shots.filter(x=>x.failure)||[];
    function exposure(){
      const v=r.probe?.resize;
      if(!v)return '';
      const short=[];
      if(v.otherFailures)short.push(num(v.otherFailures)+' cases also fail a non-space limit');
      if(v.limit>10000)short.push('the required intake exceeds the model limit');
      if(v.cost===null)short.push('intake expansion is disabled');
      if(v.additionalFloor)short.push(num(v.additionalFloor)+' extra floor positions beyond the allowance');
      if(v.aboveBudget)short.push(usd(v.aboveBudget)+' over budget');
      return `<div class="pmSummary"><div><b>${v.fits?'Recheck on fresh shifts':'Outside current constraints'}</b>
        <p>At +${sec(v.padMs)} beyond the quoted times, ${num(v.failed)} of ${num(v.runs)} screening cases fail. Peak demand reaches ${num(v.peak)}.
        Keeping this equipment requires ${num(v.pairs*2)} more intake places for the reserve${v.cost===null?'':' · '+usd(v.cost)+' total'}.
        ${short.length?'Limits exceeded · '+short.join(' · ')+'.':''}</p></div>
        <button id="pmSize">Replay peak ↗</button></div>`;
    }
    function decision(){
      const {model:m,policy:p,choice:d,test,screen,ledger,quoteOnly:q,status}=r;
      const extra=extended()?.overview,withhold=extra?.after.failed>0;
      const title=withhold?'Failed extended test':{passed:'Lowest cost that passed',unchanged:'Keep the current line',rejected:'Candidate failed the second test',
        'no-fit':'No tested plan fits','over-budget':'No passing plan within budget'}[status];
      const bad=withhold||!d||status==='rejected',a=screen.before.worst,price=r.shortlist[0]?.plan.cost;
      const detail=withhold?'Withhold this plan. Inspect the extended results in Evidence.':!d?(status==='over-budget'?'The cheapest screening pass costs '+usd(price)+'. Check the quotes or revise the budget.':
        'Inspect the missed limits and change the available space or recovery options.') :
        status==='rejected'?'Withhold this plan. The locked design failed on '+num(test.after.failedDays)+' new days. Review the incident before changing the design.':
        status==='unchanged'?'All modeled limits held. No extra spending is justified by this test.':
        'Uses '+d.space+' of '+p.floorPairs+' new pair positions. '+num(d.limit)+' intake places and '+d.slots+' receiver positions in total.';
      const metric=(name,left,right)=>`<div><span>${name}</span><b>${num(left)}${right==null?'':' → <em>'+num(right)+'</em>'}</b></div>`;
      const lines=d?parts(d):[];
      const cleared=r.diagnosis.tests.find(t=>t.removed.length===2&&t.removed.includes('receiver')&&t.removed.includes('loader'));
      const mechanism=cleared&&cleared.peak+p.reserve>m.plan.queueLimit?
        ' Removing both sets of stops still leaves '+num(cleared.peak)+' cartons waiting. With '+p.reserve+' places reserved, the limit is '+num(m.plan.queueLimit-p.reserve)+'.':'';
      const lead=a.issues.length?`On ${esc(a.info.id)}, ${num(a.summary.peak)} cartons waited for ${num(m.plan.queueLimit)} places. ${num(a.summary.late)} missed their deadlines.${mechanism}`:
        'The starting line cleared the screening shifts.';
      const strict=p.protectDeadlines,control=test.control;
      const boundary=misses().sort((a,b)=>a.extra-b.extra)[0]?.failure;
      const caution=boundary?`<p class="szNotice"><b>Outside the tested allowance</b> · ${esc(boundary.info.id)} fails with
        ${boundary.info.recv.length?'receiver restart in '+sec(boundary.receiverMs):''}${boundary.info.feed.length&&boundary.info.recv.length?' and ':''}${boundary.info.feed.length?'loader restart in '+sec(boundary.loaderMs):''}.
        ${labels(boundary.issues)}. <button class="link" id="pmBeyond">Replay ↗</button></p>`:'';
      const compare=control?`<div class="pmSummary"><div><b>${num(control.lost)} → ${num(test.lost)} newly missed deadlines</b>
        <p>Same equipment, different break timing. Over ${num(test.before.runs)} test cases, the proposed plan recovered ${num(test.gained)} deadlines the original line missed. ${num(test.after.late)} were late.</p></div>
        <button id="pmSee">Inspect cartons ↗</button></div>`:'';
      view('Decision',`<div class="szHero ${bad?'szBad':''}">
        <div class="szTag">${data.origin} · ${num(ledger.plans)} designs · ${usd(p.budget)} limit</div>
        <div class="szTitle"><strong>${title}</strong>${d?'<strong>'+usd(d.cost)+'</strong>':''}</div>
        <p>${detail}</p></div>
        <div class="szMetrics">${metric('Failed screen cases',screen.before.failed,screen.after?.failed)}
          ${metric('Failed test days / '+r.testDays,test.before.failedDays,test.after?.failedDays)}
          ${metric('Peak waiting · screen',screen.before.peak,screen.after?.peak)}</div>
        ${compare}<p>${lead} <button class="link" id="szWhy">Trace the cause ↗</button></p>
        ${lines.length?`<h3>${bad?'Rejected changes':'What would change'}</h3>
        <div class="szParts">${lines.map(([label,description,cost])=>`<div><b>${label}</b><span>${description}</span><b>${usd(cost)}</b></div>`).join('')}</div>`:''}
        ${caution|| (q?.exposed.failed?`<p class="szNotice">The ${usd(q.plan.cost)} plan based on quoted times fails ${num(q.exposed.failed)} screening cases when restarts slip by up to ${sec(p.padMs)}.</p>`:'')}
        ${test.after&&!control?`<p>Across ${num(test.before.runs)} paired test cases, ${num(test.gained)} deadlines were recovered and <b>${num(test.lost)} were newly missed</b>. ${num(test.regressions)} cases had more late cartons overall.</p>`:''}
        ${strict&&d?.gate?`<p class="fine">Run the original line in parallel as a simulation. Once it begins its break, the upgraded line may take its full break when idle. The latest allowed start still applies. Remaining budget · ${usd(p.budget-d.cost)}.</p>`:''}
        ${!strict?'<div class="pmSummary"><div><b>Require every previously on-time carton to stay on time</b><p>Compare alternatives under a stricter rule.</p></div><button id="pmProtect">Protect deadlines ↗</button></div>':''}
        <div class="szActions"><button id="szRun" class="dark">Run search again</button><button id="szEdit">Change inputs</button><button id="szProof" class="link">Review the tests ↗</button></div>
        <p class="fine">Paired conveyor line · ${m.plan.goal}% on time at final exit · ${p.reserve} spare intake places required. Cases reuse shifts. Confirm prices, floor space and restart times on site before purchasing.</p>`);
      if(boundary)click('pmBeyond',()=>trace(boundary));
      if(control)click('pmSee',cartons);
      if(!strict)click('pmProtect',()=>{
        if(r===ShiftSolveExample)return open(api,null,true);
        draft={...data,settings:{...data.settings,policy:{...p,protectDeadlines:true,referenceCost:0}}};edit();
      });
      click('szWhy',trace);click('szEdit',edit);click('szProof',evidence);click('szRun',()=>run(data));
    }
    function trace(index=0){
      const {model,policy,choice:d,screen,test}=r;
      const picks=[[r.status==='rejected'?'Rejected on test':'Screen · proposed plan',r.status==='rejected'?test.after:screen.after],
        ['Screen · current line',screen.before],['Test · current line',test.before],['Test · proposed plan',test.after],
        ['Quote only · delayed restart',r.quoteOnly?.exposed],
        ...misses().map(x=>['Beyond allowance · '+shotName[x.mode],{worst:x.failure}]),
        ['Wider test · peak',r.probe?.resize]].filter(x=>x[1]);
      if(typeof index==='object')index=picks.findIndex(x=>x[1].worst===index);
      const [key,group]=picks[index],info=group.worst.info,raw=[...data.first,...data.second].find(x=>x.id===info.id);
      const plan=key.startsWith('Quote')?r.quoteOnly.plan:d;
      const pair=Z.replay(model,policy,raw,info,plan),{day,a,b,before,after}=pair;
      const diag=Z.diagnose(model,policy,raw,info),block=diag.block,x=before.summary,y=after.summary;
      const result=z=>z.removed.map(k=>fault[k]).join(' + ')||'None';
      const end=diag.tests.at(-1);
      const atLabel=ms=>time(ms)+'.'+String(ms%1000).padStart(3,'0');
      const jumps=[['First block',x.firstBlock],['Overflow',x.firstOver],['Original peak',x.peakAt],['Revised peak',plan?y.peakAt:null]].filter(([,t])=>t!=null&&t<=a.cutoff);
      view('Trace',`<label>Most severe case in each group<select id="szPick">${picks.map(([name,v],i)=>opt(i,name+' · '+v.worst.info.id,index)).join('')}</select></label>
        <p>${esc(info.id)} · ${info.key} rollers · ${info.offset/60000} min arrival shift · ${info.recv.length} receiver stops · ${info.feed.length} loader stops</p>
        ${key.startsWith('Wider')?`<p class="szNotice">Wider restart test · Same equipment and original floor allowance. Peak intake needs ${group.pairs*2} additional places for the reserve.</p>`:''}
        ${key.startsWith('Beyond')?`<p class="szNotice">Outside the design allowance. Receiver restart ${sec(group.worst.receiverMs)} · Loader restart ${sec(group.worst.loaderMs)}. ${group.worst.intakePairs?num(2*group.worst.intakePairs)+' additional carton places needed for the reserve in this case.':''}</p>`:''}
        <div id="szPlot"></div><input id="szTime" type="range" min="0" max="${a.cutoff}" step="1" aria-label="Shift time in milliseconds">
        <output id="szRead" aria-live="polite"></output>
        <div class="szActions">${jumps.map(([label],i)=>`<button id="szJump${i}">${label}</button>`).join('')}</div>
        ${plan?`<p><b>${usd(plan.cost)}</b> · ${caption(plan)}. ${num(pair.gained)} recovered deadlines, ${num(pair.lost)} newly missed. ${num(x.late)} → ${num(y.late)} late. ${labels(Z.reasons(y,b,policy,pair.lost))}.</p>`:''}
        ${block?`<p>At ${atLabel(block.from)}, pair <b>${esc(block.pair)}</b> waited ${sec(block.until-block.from)} for ${esc(block.waitingFor)} to clear the receiver.</p>`:''}
        <h3>What changes when a problem is removed?</h3>
        <p>Replay the original line with the same arrivals, disabling one or more problems. ${end.issues.length&&diag.tests.length>1?'Even removing all listed problems leaves a violation.':'Check the smallest changes that clear every limit.'}</p>
        ${table(['Problem removed','Peak','Late','New misses','Limit missed'],diag.tests.map(z=>[result(z),num(z.peak),num(z.late),num(z.lost),labels(z.issues)]))}
        <button id="szLedger" class="link">Save the timed events ↓</button>`);
      const draw=t=>{
        $('szTime').value=t;
        const waiting=(cfg,z)=>ShiftSpillView.frame(day,cfg,z,t).waiting;
        txt('szRead',atLabel(t)+'  ·  Waiting now  '+waiting(a,before)+' / '+a.queueLimit+(plan?'  →  '+waiting(b,after)+' / '+b.queueLimit:''));
        html('szPlot',ShiftSolvePlot.plot(day,a,b,before,after,t));
      };
      $('szPick').onchange=()=>attempt(()=>trace(numeric('szPick')));
      $('szTime').oninput=()=>draw(numeric('szTime'));
      jumps.forEach(([,t],i)=>click('szJump'+i,()=>draw(t)));
      draw(Math.min(a.cutoff,x.peakAt??0));click('szLedger',()=>save('events',{model,policy,plan,diag,...pair}));
    }
    function evidence(){
      const {screen,test,ledger:l,shortlist,rejections,policy:p,model:m}=r;
      const ext=extended();
      const line=(name,n,{before:a,after:b})=>[name+' · '+num(n)+' days',num(a.runs),num(a.failed),b?num(b.failed):'—',
        b?num(b.failedDays):'—',b?(b.worstBps/100).toFixed(2)+'%':'—'];
      const row=(k,t)=>[t,num(screen.before[k]),screen.after?num(screen.after[k]):'—',num(test.before[k]),test.after?num(test.after[k]):'—'];
      view('Evidence',`<div class="szTag">${data.origin} · paired tests</div>
        ${table(['Stage','Cases','Fails before','After','Days failing after','Worst on time after'],[
          line('Screen',r.trainingDays,screen),line('New shifts',r.testDays,test),...(ext?[line('Extended',ext.days,ext.overview)]:[])])}
        <p>Choose on screening shifts only. Hold that design fixed for new shifts, including different outage times. Each case pairs the same arrivals, deadlines and fault starts. Baseline runs repeat when only a proposed restart time changes. These counts cannot estimate failure probabilities.</p>
        ${ext?`<p class="szNotice">On ${num(ext.days)} further synthetic shifts, ${num(ext.overview.before.failedDays)} days failed before and ${num(ext.overview.after.failedDays)} after. ${num(ext.overview.gained)} deadlines recovered, ${num(ext.overview.lost)} newly missed. ${num(ext.overview.regressions)} cases got worse. <button class="link" id="szExtra">Save extended test ↓</button></p>`:''}
        ${test.control?`<h3>Effect of coordinating the break</h3>
        ${table(['Case set','Equipment only · new misses','With rule','Recovered with rule','Late after changes'],
          [['Screen',screen],['Test',test],...(ext?[['Extended',ext.overview]]:[])].map(([k,v])=>[k,num(v.control.lost),num(v.lost),num(v.gained),num(v.after.late)]))}
        <p class="fine">Recovered and newly missed deadlines are counted against the original line in each case. Counts include repeated shifts.</p>`:''}
        ${r.probe?`<h3>What fails beyond the restart allowance?</h3>
        <p>On ${esc(r.probe.id)}, add delay beyond the allowed ${sec(p.padMs)} in one-second steps. Stop at the first failure, 60 extra seconds or the original stop duration. The line stays fixed. These extra checks are outside the pass criteria.</p>
        ${table(['Slower restart','Extra time','Peak','First failed check'],r.probe.shots.map(x=>[shotName[x.mode],sec(x.extra),x.failure?.peak??'—',x.failure?labels(x.failure.issues):'None found']))}
        ${exposure()}<p class="fine">The wider check compares the same equipment on every screening case. It leaves the recommended plan unchanged. Use Set limits to change the restart slip, prices or space and provide fresh test days.</p>`:''}
        <h3>Failures by limit</h3>
        ${table(['Limit missed','Screen before','After','Test before','After'],Object.entries(issues).filter(([k])=>k!=='promise'||p.protectDeadlines).map(([k,t])=>row(k,t)))}
        <p>${p.protectDeadlines?'Even one newly missed carton vetoes a design. ':''}Each violation vetoes that case. A case can miss several limits. The on-time target is ${m.plan.goal}% by receiver exit. At least ${p.reserve} intake places must stay free. Every pair must exit by ${time(m.plan.cutoff)} and the break must start in its window.</p>
        <h3>How the search chose</h3>
        ${r.quoteOnly?.exposed.failed?`<p>The ${usd(r.quoteOnly.plan.cost)} plan based on quoted restart times failed ${num(r.quoteOnly.exposed.failed)} cases with delays.</p>`:''}
        <p>Of ${num(l.plans)} designs, ${num(l.excluded)} failed, ${num(l.pruned)} cost more than a passing design of the same type and ${num(l.passed)} passed all screening checks. ${num(l.overBudget)} of all designs exceeded the budget. The search ranks passing designs by added cost, late cartons, peak queue and blocking time.</p>
        ${shortlist.length?table(['Best in class on screen','Cost','Peak','Late'],shortlist.map(x=>[caption(x.plan),usd(x.plan.cost),num(x.peak),num(x.late)])):''}
        ${Object.keys(rejections).length?`<h3>Examples ruled out</h3>${table(['Plan','Day','Peak / places','Reason'],Object.values(rejections).map(x=>[caption(x.plan),esc(x.info.id),x.summary.peak+' / '+x.limit,labels(x.issues)]))}`:''}
        <p class="fine">Scope covers one paired line at ${m.speed} m/s. Break trigger ${time(m.trigger)} from the station study. Stops are imposed. Verify recovery, grip, staffing, maintenance costs and actual space independently. Changing inputs after seeing a test needs fresh test days.</p>
        <div class="szActions"><button id="szReport">Save report ↓</button><button id="szConfig">Save settings ↓</button>
        <button class="link" id="szFirst">Screen CSV ↓</button><button class="link" id="szLast">Test CSV ↓</button></div>
        <p class="fine">${r.manifests?'Report includes SHA-256 fingerprints of the two shift files. Use the CLI to repeat and compare the decision.':r===example?'Bundled sample. Run node tools/solve.js '+(p.protectDeadlines?'--verify-protected':'--verify')+' to reproduce it.':'This browser did not supply CSV fingerprints. Save both files for reproduction.'}</p>`);
      click('szReport',()=>save('report',r));click('szConfig',()=>save('settings',data.settings));
      click('szFirst',()=>download('screen.csv',I.csv(data.first)));
      click('szLast',()=>download('holdout.csv',I.csv(data.second)));
      if(r.probe?.resize)click('pmSize',()=>trace(r.probe.resize.worst));
      if(ext)click('szExtra',()=>save('extended',ext));
    }
    function edit(){
      const {policy:p,receiver:y,plan:a}=draft.settings;
      const fields=[];
      const field=(name,k,title,min,max,factor=1)=>{
        fields.push({name,k,factor});
        return number('sz_'+k,title,draft.settings[name][k]/factor,min,max,1/factor);
      };
      const limit=(...args)=>field('policy',...args),rx=(...args)=>field('receiver',...args);
      const stamp=(key,days)=>`<label>${key==='first'?'Screening':'Separate test'} CSV · ${num(days.length)} days
        <input type="file" accept=".csv,text/csv" id="sz_${key}"><span id="sz_${key}Msg">${esc(draft.origin)}</span></label>`;
      view('Limits',`<p>Set constraints for one paired line. Use whole USD for added costs. Enter −1 to exclude an action. A pair position holds two cartons.</p>
        <div class="szGrid">${limit('budget','Spending limit · USD',0,1e8)}${field('plan','goal','On-time target · %',1,100)}
        ${field('plan','queueLimit','Intake · cartons',0,10000)}${limit('reserve','Keep free · cartons',0,1000)}
        ${limit('floorPairs','New floor positions · pairs',0,24)}${limit('movePairs','Reusable intake pairs',0,24)}</div>
        <h3>Individual deadlines</h3>
        <div class="pmSelect"><label>For every simulated case<select id="pmRule">${opt(1,'Keep every on-time carton on time',p.protectDeadlines?1:0)}${opt(0,'Allow tradeoffs within the shift target',p.protectDeadlines?1:0)}</select></label>
          ${number('pmCost','Break control cost · USD',p.referenceCost??0,-1,1e8)}</div>
        <p class="fine">The optional rule waits for a simulation of the starting line to signal a break. Price the integration here. Use −1 to exclude the rule. Keeping the station trigger also excludes it.</p>
        <h3>Actions and prices</h3><div class="szGrid">${Object.entries(costs).map(([k,v])=>limit(k,v,-1,1e8)).join('')}</div>
        <h3>Line conditions</h3><div class="szGrid">
        ${rx('jamMs','Receiver stop · s',0,86400,1000)}${rx('restoreMs','Target restart · s',0,86400,1000)}
        ${limit('padMs','Restart slip · s',0,86400,1000)}
        ${limit('loaderMs','Loader stop · s',0,86400,1000)}${limit('loaderTarget','Target restart · s',0,86400,1000)}
        <label>Break trigger<select id="sz_retime">${opt(1,'Explore changes',+p.retime)}${opt(0,'Keep station choice',+p.retime)}</select></label>
        ${rx('slots','Receiver pairs now',1,5000)}${rx('expanded','Max receiver pairs',1,5000)}${rx('service','Receiver cycle · s',.001,600,1000)}
        </div>
        <h3>Shift data</h3><p>Use both sample files or replace both with anonymous days. Times are seconds after opening. Source files stay on this device.</p>
        <div class="szFiles">${stamp('first',draft.first)}${stamp('second',draft.second)}</div>
        <div class="szActions"><button id="szStart" class="dark">Find the lowest cost</button><button id="szReset">Load example</button>
          <button id="szTemplate" class="link">Sample CSV ↓</button></div>
        <p class="fine">The line runs for ${time(a.cutoff)}. Arrivals also shift by ±${a.drift/60000} min. Receiver stop at ${time(y.jamAt)} and extra outages near surges. Grip changes after ${y.wearAfter} pairs. For other equipment, open the receiver study or edit the CLI settings.</p>`);
      $('pmRule').onchange=()=>{$('pmCost').disabled=$('pmRule').value==='0';};
      $('pmRule').onchange();
      const picked={},pending=new Set();
      for(const k of ['first','second']){
        const id='sz_'+k,node=$(id);
        readFile(id,16000003,s=>{
          picked[k]=I.parse(s);pending.delete(k);
          txt(id+'Msg',num(picked[k].length)+' local days ready');txt('error','');
        });
        const read=node.onchange;
        node.onchange=()=>{
          delete picked[k];pending.add(k);txt(id+'Msg','Select a valid CSV');
          return read();
        };
      }
      click('szReset',()=>{draft=fresh();edit();});
      click('szTemplate',()=>download('example.csv',I.csv(I.sample(1,1))));
      click('szStart',()=>{
        if(pending.size||!!picked.first!==!!picked.second)throw Error('Provide both valid CSVs or reload the example.');
        const settings=structuredClone(draft.settings);
        for(const {name,k,factor} of fields){
          const v=numeric('sz_'+k)*factor;
          if(Math.abs(v-Math.round(v))>1e-7)throw Error('Use whole amounts and up to three decimals for seconds.');
          settings[name][k]=Math.round(v);
        }
        settings.policy.retime=!!numeric('sz_retime');
        if(numeric('pmRule')){
          settings.policy.protectDeadlines=true;settings.policy.referenceCost=numeric('pmCost');
        }else{
          delete settings.policy.protectDeadlines;delete settings.policy.referenceCost;
        }
        Z.normalize(settings.policy);ShiftTransfer.normalize(settings.plan);
        ShiftReceiver.normalize(settings.receiver,settings.plan,settings.unloader);
        draft={...draft,...picked,settings,origin:picked.first?'Local shifts':draft.origin};
        run(draft);
      });
    }
    function run(input){
      if(typeof Worker!=='function')throw Error('Enable local workers or run node tools/solve.js with the same settings and CSVs.');
      const url=URL.createObjectURL(new Blob([$('solveWorker').textContent],{type:'text/javascript'}));
      let worker;
      try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
      dialog('Testing the line',`<div class="sz"><div class="szTag">${input.origin} · local search</div>
        <h3 id="szStage" aria-live="polite">Checking inputs…</h3>
        <progress id="szProgress"></progress><p>Testing the current line first. A plan must pass every screening case before it can be checked on the separate days.</p>
        <button id="szCancel">Cancel search</button></div>`,true);
      const modal=$('modal'),token=$('szStage');
      let closed=false;
      const end=()=>{closed=true;worker.terminate();modal.removeEventListener?.('close',end);};
      const current=()=>!closed&&modal.open&&$('szStage')===token;
      const fail=msg=>{if(!current())return;end();draft=input;edit();txt('error',msg);};
      modal.addEventListener('close',end);
      click('szCancel',()=>{end();draft=input;edit();});
      worker.onerror=()=>fail('Local worker failed. Check browser support or run the CLI.');
      let quote=false;
      worker.onmessage=({data:message})=>{
        if(!current())return;
        if(message.error)return fail(message.error);
        if(message.progress){
          const {phase,index,count}=message.progress;
          const names={physics:'Checking roller and transfer physics',inspect:'Finding failures',search:'Comparing designs',
            sensitivity:'Testing quoted restart times',resize:'Checking space at slower restarts',challenge:'Checking the locked design on new shifts'};
          if(phase==='sensitivity')quote=true;
          txt('szStage',(phase==='search'&&quote?'Checking quote-only plans':names[phase])+(index==null?'…':' · '+index+' / '+count));
          if(index!=null){$('szProgress').max=count;$('szProgress').value=index;}
          else $('szProgress').removeAttribute?.('value');
          return;
        }
        end();r=message.result;data=draft=input;decision();
      };
      try{worker.postMessage({settings:input.settings,first:input.first,second:input.second});}
      catch(e){fail(e.message);}
    }
    if(active)edit();else decision();
  }
  root.ShiftSolveUI=Object.freeze({open});
})(globalThis);
