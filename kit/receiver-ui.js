// The plot and station readouts share two audited ledgers. All controls
// operate on shift time, including jumps to the exact first blocking event.
(function(root){
  'use strict';
  const R=ShiftReceiver,I=ShiftCellInput,V=ShiftSpillView,proof=ShiftReceiverStress,M=60000;
  const seconds=t=>Number((t/1000).toFixed(3))+' s';
  const minutes=t=>Number((t/M).toFixed(4))+' min';
  const clock=t=>[Math.floor(t/3600000),Math.floor(t/M)%60,Math.floor(t/1000)%60].map(x=>String(x).padStart(2,'0')).join(':')+'.'+String(t%1000).padStart(3,'0');
  const table=(head,rows)=>'<div class="phTable"><table class="ledger"><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const names={clear:'No stop or wear',grip:'Grip loss only',stop:'Stop only',current:'Stop + grip loss',
    expanded:'Add positions',shared:'Reuse intake space',restore:'Faster restart'};
  function create(api,back){
    const {$,txt,html,on,change,dialog,attempt,number,numeric,num,opt,esc,download}=api;
    let source,cell,u,first,last,standard,model,days,index,key,offset,which,at,ticket=null,extra;
    const stop=()=>{if(ticket!==null)cancelAnimationFrame(ticket);ticket=null;};
    const action=(id,fn)=>on(id,()=>{stop();attempt(fn);});
    const send=(file,data)=>download(file+'.json',JSON.stringify(data,null,2));
    const defaults=()=>({...R.example(),muB:Math.min(u.muB,.06),jamAt:Math.min(Math.floor(cell.plan.cutoff/2),12000000)});
    function open(physics,study,fixture,screen,test,demo){
      source=physics;cell=study;u=fixture;first=screen;last=test;standard=demo;
      days=demo?[I.sample(862,1)[0],...last]:last;
      index=0;key='slow';offset=study.plan.drift;which='expanded';
      calculate(defaults());
    }
    function calculate(input){
      const r=R.setup(source,cell,u,input);
      if(r.status!=='ready')throw Error('Review the roller and transfer settings before testing the receiver.');
      model=r;extra=standard&&JSON.stringify(model)===JSON.stringify(proof.model);
      if(!R.alternatives(r).includes(which))which='expanded';
      home();
    }
    function home(preserve=false){
      const r=model,p=r.plan,s=r.receiver;
      const x=R.replay(r,days[index],offset,key,which),{day,a,b,before,after}=x;
      const left=before.summary,right=after.summary;
      const gap=2*(s.expanded-s.slots);
      const choices=R.alternatives(r).filter(k=>k!=='current');
      const options=(items,value)=>items.map(([k,label])=>opt(k,label,value)).join('');
      const field=(label,id,body)=>`<label>${label}<select id="${id}">${body}</select></label>`;
      const card=(name,z,c,i)=>`<section class="spSide">
        <div><b>${name}</b><span class="${z.pass?'spOK':'spFail'}">${z.pass?'Pass':'Fail'}</span></div>
        <div class="spCount"><strong>${num(z.peak)} <small>/ ${num(c.queueLimit)}</small></strong><span>peak waiting</span></div>
        <div class="spStats">${num(z.late)} late · ${num(z.unfinished)} unfinished · ${num(c.slots)} pair positions</div>
        <div class="spNow" id="spCount${i}"></div><div id="spState${i}" class="spState"></div></section>`;
      const detail=which==='expanded'?`${gap} additional carton places at the receiver. Intake keeps all ${p.queueLimit}.`:
        which==='shared'?`Moving ${gap} carton places leaves ${b.queueLimit} at intake. This assumes interchangeable space.`:
        which==='restore'?`Restart in ${seconds(b.jamMs)} instead of ${seconds(a.jamMs)}, using the same positions. This is a recovery target.`:
        `Original stop ${seconds(a.jamMs)}. Comparison stop ${seconds(b.jamMs)} with ${b.wearAfter===5000?'initial grip throughout':'the same grip change'}.`;
      const spare=b.queueLimit-right.peak;
      const jump=(id,label,t)=>t===null?'':`<button id="sp${id}" class="link">${label}</button>`;
      dialog('Where does the line back up?',`<div class="phDoc sp">
        <div class="line spTop"><button class="link" id="spBack">← Unloader</button>
        <span>${standard?'Synthetic shift':'Active shift inputs'} · ${num(day.pairs.length*2)} cartons</span>
        <button class="link" id="spEdit">Edit receiver ↗</button></div>
        <div class="spInputs">
          ${field('Day','spDay',options(days.map((d,i)=>[i,d.id]),index))}
          ${field('Arrivals','spOffset',options([-p.drift,0,p.drift].map(t=>[t,t?(t>0?'+':'−')+minutes(Math.abs(t)):'As given']),offset))}
          ${field('Roller cycle','spTiming',options([['slow','Longest'],['nominal','Nominal']],key))}
          ${field('Compare with','spOption',options(choices.map(k=>[k,names[k]]),which))}
        </div>
        <div class="spPair">${card('Current line',left,a,0)}${card(names[which],right,b,1)}</div>
        <div id="spGraph"></div>
        <div class="spControls"><button class="dark" id="spPlay">Play</button>
          <input type="range" min="0" step="1" max="${p.cutoff}" value="0" id="spTime" aria-label="Milliseconds from shift opening">
          <output id="spClock"></output><select id="spRate" aria-label="Replay speed">${options([1,10,60,300,900].map(v=>[v,v+'×']),60)}</select></div>
        <div class="line spJumps">${jump('Jam','Stop begins',a.jamAt)}${jump('Block','First block',left.firstBlock)}
          ${jump('Restart','Restart',a.jamAt+a.jamMs<=p.cutoff?a.jamAt+a.jamMs:null)}
          ${jump('Over','First overflow',left.firstOver)}${jump('Peak','Peak queue',left.peakAt)}</div>
        <div class="spResult"><strong>${spare<0?num(-spare)+' places short':spare===0?'No spare intake space':num(spare)+' spare intake places'} in the comparison</strong>
          <span>${detail}</span><span>${num(x.gained)} deadlines recovered · ${num(x.lost)} newly missed. Counted at receiver exit.</span></div>
        <div class="line spLinks"><button class="dark" id="spSolve">Find fixes ↗</button><button class="link" id="spExplain">Inspect events ↗</button><button id="spSize">Size the buffer ↗</button><button id="spStudy">Compare shifts ↗</button>
          <button class="link" id="spSave">Save both ledgers ↓</button></div>
        <p class="fine">The original receiver stops ${minutes(a.jamAt)} after opening for ${seconds(a.jamMs)}. The shaded interval and jump buttons follow the original. ${which==='shared'?'The dotted green line marks the reduced intake limit.':''} Counts include active reservations. The plot zooms around the stop. Drag outside it to view the whole shift.</p></div>`,true);
      action('spSolve',()=>ShiftSolveUI.open(api,{model,first,last,back:()=>home(true)}));
      action('spBack',back);action('spEdit',edit);action('spExplain',()=>explain(x));
      action('spSize',size);action('spStudy',study);action('spSave',()=>send('receiver-replay',{model:r,...x}));
      for(const id of ['spDay','spOffset','spTiming','spOption'])change(id,()=>{
        stop();index=numeric('spDay');offset=numeric('spOffset');key=$('spTiming').value;which=$('spOption').value;
        attempt(()=>home(id==='spOption'));
      });
      const slider=$('spTime');
      function draw(t){
        at=Math.min(p.cutoff,Math.max(0,Math.round(t)));
        slider.value=at;txt('spClock',clock(at));
        html('spGraph',V.plot(day,a,before,after,at,b.queueLimit));
        for(const [i,c,run] of [[0,a,before],[1,b,after]]){
          const f=V.frame(day,c,run,at);
          txt('spCount'+i,num(f.waiting)+' waiting · '+f.occupied+'/'+c.slots+' occupied · '+num(f.exited)+' out');
          txt('spState'+i,'Station  '+f.station+'   /   Receiver  '+f.receiver);
        }
        txt('spPlay',ticket!==null?'Pause':at>=p.cutoff?'Replay':'Play');
      }
      let stamp=null;
      function tick(now){
        ticket=null;
        if(!$('modal').open||slider!==$('spTime'))return;
        const dt=stamp===null||document.hidden||now-stamp>500?0:Math.min(100,now-stamp);
        stamp=now;
        const t=at+Math.round(dt*numeric('spRate'));
        if(t<p.cutoff)ticket=requestAnimationFrame(tick);
        draw(t);
      }
      on('spPlay',()=>{
        if(ticket!==null){stop();draw(at);return;}
        stamp=null;ticket=requestAnimationFrame(tick);draw(at>=p.cutoff?0:at);
      });
      slider.oninput=()=>{stop();draw(numeric('spTime'));};
      for(const [id,t] of [['Jam',a.jamAt],['Block',left.firstBlock],['Restart',a.jamAt+a.jamMs],['Over',left.firstOver],['Peak',left.peakAt]])
        if($('sp'+id))action('sp'+id,()=>draw(t));
      draw(preserve?at:left.firstBlock??left.firstOver??a.jamAt);
    }
    function edit(){
      const r=model.receiver;
      const fields=[['slots','Current pair positions',1,1,5000],['expanded','Revised pair positions',1,1,5000],
        ['service','Receiver cycle (s)',1000,.001,600],['jamAt','Stop begins (s)',1000,0,model.plan.cutoff/1000],
        ['jamMs','Stop duration (s)',1000,0,86400],['restoreMs','Shorter stop (s)',1000,0,86400],
        ['wearAfter','Pairs before grip loss',1,0,5000],['muB','Reduced grip B',1,.01,u.muB]];
      dialog('Test a receiver stop',`<div class="phDoc sp">
        <div class="line"><button class="link" id="spHome">← Cancel</button><button id="spReset">Reset receiver</button></div>
        <p>One position holds a pair from the start of transfer until both cartons leave the receiver. One processor works through the pairs in order. During a stop, transfer into unoccupied positions remains possible.</p>
        <div class="phFields phFour">${fields.map(([k,label,unit,lo,hi])=>number('sp_'+k,label,r[k]/unit,lo,hi,(k==='muB'||unit===1000) ? .001 : 1)).join('')}</div>
        <p>Times start at shift opening. The reduced grip replaces B’s initial coefficient of ${u.muB} after the specified number of pairs. The controller adjusts the common cycle, including for AA pairs. Check both surfaces and restart times on site.</p>
        <p class="fine">To change arrivals or waiting places, return to the full station study and edit the shift. The unloader sets the ${u.compact} mm route and ${u.wait} ms handshake.</p>
        <div class="line spLinks"><button class="link" id="spConfig">Save active settings ↓</button><button id="spApply" class="dark">Recalculate</button></div></div>`,true);
      action('spHome',()=>home(true));action('spReset',()=>calculate(defaults()));
      action('spConfig',()=>send('receiver-settings',{physics:model.physics,plan:model.plan,unloader:u,receiver:r}));
      action('spApply',()=>{
        const next={};
        for(const [k,label,unit] of fields){
          const n=numeric('sp_'+k)*unit;
          if(unit===1000&&Math.abs(n-Math.round(n))>1e-7)throw Error('Use up to three decimals for '+label+'.');
          next[k]=unit===1000?Math.round(n):n;
        }
        calculate(next);
      });
    }
    function size(){
      const r=model,z=R.size(r,days[index],offset,key),c=r.receiver,e=r.envelope;
      const label=slots=>slots===null?'No passing size':slots+' pair positions';
      const row=option=>[
        '<button class="link" id="spTry'+option.slots+'">'+option.slots+' ↗</button>',
        seconds(option.blockedMs),option.peak,option.late,option.unfinished,
        option.pass?'Pass':'Fail',option.remaining<0?'No space':(option.sharedPass?'Pass':'Fail')+' · '+option.remaining];
      dialog('How many pair positions fit this shift?',`<div class="phDoc sp">
        <div class="line"><button class="link" id="spHome">← Replay</button><button class="link" id="spGrid">Save size test ↓</button></div>
        <p>Tested every size from ${c.slots} to ${z.through} on ${esc(z.id)} with the same ${seconds(c.jamMs)} stop and grip loss. These are the first passing sizes for this single run.</p>
        <div class="spResult"><strong>${label(z.minimum)} with all ${r.plan.queueLimit} intake places</strong>
          <span>${label(z.sharedMinimum)} if each new pair position takes two places from intake.</span></div>
        <p>Choose a size to replay it. The last column shows whether it would still pass with the reduced intake limit.</p>
        ${table(['Pairs','Blocked','Peak','Late','Unfinished','Add space','Reuse · limit'],z.options.map(row))}
        <p>${e?'With these timings, '+num(e.slots)+' pair positions suffice to prevent blocking for any single stop of this duration.':'The receiver cycle exceeds the shortest interval between requests. There is no simple single-stop bound.'} Individual deadlines and the break window can still fail. The search checks at most 64 additional positions. It does not verify the available floor area.</p></div>`,true);
      action('spHome',()=>home(true));action('spGrid',()=>send('receiver-sizes',{model:r,...z}));
      for(const o of z.options)action('spTry'+o.slots,()=>{which='expanded';calculate({...c,expanded:o.slots});});
    }
    function explain(x){
      const {a,b,before,after}=x,r=model,e=r.envelope,match=before.rows.findIndex(row=>row.stationary===before.summary.firstBlock);
      const item=match>=0?match:Math.max(0,before.rows.findIndex(row=>row.exit>=a.jamAt));
      const y=before.rows[item],z=after.rows[item],pair=x.day.pairs[item];
      const events=[['Ready',pair.at,pair.at],...Object.entries({start:'Load',motion:'Roll',stationary:'Stopped on rollers',reserve:'Position reserved',done:'Transfer complete',serviceStart:'Processing begins',exit:'Receiver exit'}).map(([k,label])=>[label,y[k],z[k]])];
      const summary=[['Peak waiting','peak'],['Time over capacity','overMs',seconds],['Station blocked','blockedMs',seconds],
        ['Break starts','stop',clock],['On time at transfer','stationOnTime'],['On time at exit','onTime'],['Late','late'],['Unfinished','unfinished']];
      dialog('Follow a pair through the stop',`<div class="phDoc sp"><div class="line"><button class="link" id="spHome">← Replay</button>
        <button class="link" id="spEdit">Edit receiver ↗</button></div>
        <h3>${esc(y.id)} · ${pair.order} · ${match>=0?'first blocked pair':'example pair'}</h3>
        <p>The station held this pair for <b>${seconds(y.reserve-y.stationary)}</b> waiting for space. Front and rear deadlines are ${clock(pair.front)} and ${clock(pair.rear)} from opening.</p>
        ${table(['Event','Current line',names[which]],events.map(([label,t,v])=>[label,clock(t),clock(v)]))}
        <h3>Effect on the shift</h3>
        ${table(['Measure','Current line',names[which]],summary.map(([name,k,fmt=num])=>[name,fmt(before.summary[k]),fmt(after.summary[k])]))}
        <p>A shift needs ${a.goal}% on time at exit, zero unfinished, enough waiting places and the full ${minutes(a.breakMs)} break starting by ${clock(a.latest)}. A pair admitted before a surprise blockage stays on the station. The break can start late, which fails the shift.</p>
        <h3>How much room would prevent blocking?</h3>
        ${e?`<p>Requests are at least ${seconds(e.gap)} apart. Allow up to ${seconds(e.maxTransfer)} for transfer plus ${seconds(a.service)} of receiver work. For a single ${seconds(a.jamMs)} stop, <b>${num(e.slots)} paired positions suffice</b> to prevent blocking under these assumptions. ${e.outage===null?'The current layout has no such bound.':'With '+a.slots+' positions, the same calculation covers up to '+seconds(e.outage)+' of downtime.'}</p>`:
          '<p>The receiver cycle exceeds the shortest gap between requests. Persistent congestion is possible even without an outage.</p>'}
        <p>Preventing a block alone cannot ensure deadlines. The example assumes an independently powered buffer, FIFO service and no loss of completed work on restart. Extra positions need space, controls and a verified transfer path.</p>
        <h3>Grip and cycle time</h3><p>For ${u.compact} mm of travel, the controller changes from ${seconds(r.fresh.total)} to ${seconds(r.worn.total)} after ${r.receiver.wearAfter} pairs when grip B falls from ${u.muB} to ${r.receiver.muB}. Both include ${u.wait} ms of handshake time. The second cycle ${r.worn.withinTarget?'meets':'exceeds'} the earlier ${seconds(u.target)} target. The shift test uses actual modeled times.</p>
        <p class="fine">Times beyond cutoff show eventual completion only. Queue excess is retained to reveal missing space. This example cannot establish the mechanism of a jam or predict wear from age.</p></div>`,true);
      action('spHome',()=>home(true));action('spEdit',edit);
    }
    function study(){
      const screen=R.batch(model,first),test=R.batch(model,last);
      function comparison(blocks){
        const keys=Object.keys(blocks[0].configs);
        return table(['Scenario','Failed tests','Peak / places','Late','Unfinished','Gained / lost'],keys.map(k=>{
          const all=blocks.map(z=>z.configs[k]),sum=field=>num(all.reduce((n,w)=>n+w[field],0));
          return [names[k],sum('failed')+' / '+sum('runs'),Math.max(...all.map(w=>w.peak))+' / '+R.settings(model,key,k).queueLimit,
            sum('late'),sum('unfinished'),k==='current'?'—':sum('gained')+' / '+sum('lost')];
        }));
      }
      dialog('Does the fix hold across shifts?',`<div class="phDoc sp"><div class="line"><button class="link" id="spHome">← Replay</button>
        <button class="link" id="spExport">Save shift comparison ↓</button></div>
        <p>Each day runs with both roller timings and three arrival offsets. Deadlines stay fixed. Gains and losses count individual promises against the original stop plus grip loss. Late cartons are summed over repeated tests.</p>
        ${extra?`<h3>3,000 additional synthetic days · five stop times</h3>
          ${comparison(proof.challenge)}
          <p>Days 3033–6032 use the same generator with fresh seeds. Each test has one stop beginning at minute 175, 200, 225, 265 or 310. The faster restart limits that stop to 20 seconds. Assumptions and thresholds stayed fixed.</p>
          <div class="line spLinks"><button id="spWitness">Replay a new failure ↗</button><button class="link" id="spProof">Save extended test ↓</button></div>
          <h3>Known failure · D862 at 477 stop times</h3>
          ${comparison([proof.sweep])}
          <p>Move the four-minute stop in one-minute steps from opening through minute 476. Thirteen pair positions meet the shift requirements here, with some blocking. Reallocating those positions from intake fails every case on this day.</p>`:
          '<p>The published 3,000-day experiment applies only to the unchanged example. These results use the active inputs.</p>'}
        <h3>${test.days} separate test days</h3>${comparison([test])}
        <h3>${screen.days} screening days</h3>${comparison([screen])}
        <p class="fine">Peak means required intake places. The current and revised receiver have ${model.receiver.slots} and ${model.receiver.expanded} paired positions. The space exchange subtracts two intake places for every added pair position and is omitted if the exchange is impossible. The receiver cycle is assumed. No measured field reliability is implied.</p></div>`,true);
      action('spHome',()=>home(true));action('spExport',()=>send('receiver',{model,screen,test}));
      if(extra){
        action('spProof',()=>send('receiver-stress',proof));
        action('spWitness',()=>{
          const w=proof.challenge.find(g=>g.configs.current.first).configs.current.first;
          if(!days.some(d=>d.id===w.id))days.push(I.sample(Number(w.id.slice(1)),1)[0]);
          index=days.findIndex(d=>d.id===w.id);offset=w.offset;key=w.key;which='expanded';
          calculate({...model.receiver,jamAt:w.jamAt});
        });
      }
    }
    return {open};
  }
  root.ShiftReceiverUI=Object.freeze({create});
})(globalThis);
