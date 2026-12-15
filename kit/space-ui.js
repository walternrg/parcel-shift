// A fixed pair across several full shifts. Reuse the equipment and queue
// assumptions, with a separate outside limit for sensitivity checks.
(function(root){
  'use strict';
  const S=ShiftSpaceStudy;
  function open(api,settings,names,money,demo=false){
    const {$,on,txt,html,num,time,dialog,numeric,number,opt,download,esc}=api;
    const {plan,cart,cost,offer,queue,rows}=settings;
    const cfg={plan,cart,cost,offer,queue};
    const choices=S.choices(queue);
    let {alternative:a,purchase:b}=settings.decision;
    a??='keep';b??='equipment';
    let space=cost.space,extra=queue?.extra,mode=demo?'sample':'current',files=[],generation=0;
    const titles={current:'Open shift',sample:'Synthetic shifts',files:'Local CSVs'};
    function duration(ms){
      if(!ms)return '0 s';
      if(ms<1000)return ms+' ms';
      return (ms>=60000?Math.floor(ms/60000)+' min ':'')+Number(((ms%60000)/1000).toFixed(3))+' s';
    }
    const stamp=t=>time(t)+'.'+String(t%1000).padStart(3,'0');
    const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
    dialog('Will both plans fit every shift?',`<div id="sqRoot">
      <div class="line sqActions">
        <button id="sqCurrent">Open shift</button><button id="sqSample">24 synthetic shifts</button>
        <button id="sqLocal">Choose CSVs…</button>
        <input type="file" id="sqFiles" multiple accept=".csv,text/csv" hidden>
        <button id="sqEdit" class="link">Change test</button>
      </div>
      <div id="sqSetup" hidden></div><div id="sqBody" aria-live="polite"></div>
      <details id="sqInfo"><summary>How to test local shifts</summary>
      <p>Choose up to 24 CSVs, one per shift, with anonymous rows in arrival order. Each file uses time from shift start and covers the same ${num(plan.minutes)} minutes. Count only waiting places outside intake. The ${num(plan.buffers[0])} internal waiting places are separate.</p>
      <pre>${ShiftInput.header}
A001,0,600,8,620,400,320,0</pre>
      <p>Times are seconds, dimensions are millimetres and review is 0 or 1. Each file may contain up to 100,000 items. Use shifts you did not use to select the two plans. Local files stay in this browser. The report omits names and shipment records.</p>
      <p>The space test counts all arrivals. Overflow does not turn freight away. It flags a layout that would need somewhere else to wait. The cost comparison requires both plans to fit on every shift and respects the deadline requirement in your quote. Each shift has equal weight, even when volumes differ. Any cost to create extra waiting space is excluded.</p>
      <p>Each chart shows the peak in each of 96 intervals. Time above the limit comes from individual arrival and admission events and can include several separate periods. The shift clock starts at zero.</p></details></div>`,true);
    const anchor=$('sqRoot');
    const live=token=>generation===token&&$('modal').open&&$('sqRoot')===anchor;
    const message=err=>txt('error',err.message);
    const pairLabel=()=>names[a]+'  /  '+names[b];
    function edit(){
      const select=(id,title,items,current)=>`<label>${title}<select id="${id}">${items.map(k=>opt(k,names[k],current)).join('')}</select></label>`;
      html('sqSetup',`<div class="fields">${select('sqA','Without the purchase',choices.alternatives,a)}
        ${select('sqB','With the purchase',choices.purchases,b)}
        ${number('sqSpace','Spaces outside intake',space,0,100000)}
        ${queue?number('sqExtra','Extra seconds per deadline pick',extra,0,3600,.001):''}</div>
        <p class="fine">These test settings leave the original quote unchanged. Close this window to change the quote or add a queue policy.</p>
        <div class="line"><button id="sqCancel">Cancel</button><button id="sqApply" class="dark">Test these plans</button></div>`);
      $('sqSetup').hidden=false;
      on('sqCancel',()=>{$('sqSetup').hidden=true;txt('error','');});
      on('sqApply',()=>{
        try{
          const limit=numeric('sqSpace'),pick=queue?numeric('sqExtra'):undefined;
          if(!Number.isInteger(limit)||limit<0||limit>100000)throw RangeError('Use 0–100,000 whole spaces.');
          ShiftPurchase.normalize({...cfg,queue:queue?{...queue,extra:pick}:undefined});
          a=$('sqA').value;b=$('sqB').value;space=limit;extra=pick;
          return run();
        }catch(err){message(err);}
      });
    }
    async function run(){
      const token=++generation;
      txt('error','');$('sqSetup').hidden=true;
      for(const [k,id] of [['current','sqCurrent'],['sample','sqSample'],['files','sqLocal']])api.press(id,mode===k);
      const seeds=S.seeds(plan.seed),n=mode==='files'?files.length:mode==='sample'?seeds.length:1;
      html('sqBody',`<div class="sqProgress"><strong>${esc(pairLabel())}</strong>
        <p id="sqStatus">Checking both plans…</p><progress id="sqMeter" max="${n}" value="0"></progress>
        <p class="fine">Close to cancel. Each shift uses the same shipments for both plans.</p></div>`);
      try{
        const study=S.create({...cfg,cost:{...cost,space},queue:queue?{...queue,extra}:undefined},a,b);
        for(let i=0;i<n;i++){
          txt('sqStatus',titles[mode]+' · '+(i+1)+' of '+n);
          await wait();
          if(!live(token))return;
          if(mode==='sample')study.sample(seeds[i]);
          else if(mode==='current')study.add(rows);
          else{
            const f=files[i];
            let data;
            try{
              if(f.size>16000000)throw Error('size');
              data=await f.text();
            }catch{throw Error('Cannot read shift '+(i+1)+'. Choose a CSV of up to 16 MB.');}
            if(!live(token))return;
            let manifest;
            try{manifest=ShiftInput.parse(data,plan.minutes);}
            catch(err){throw Error('Shift '+(i+1)+' · '+err.message);}
            study.add(manifest);
          }
          $('sqMeter').value=i+1;
        }
        if(live(token))render(study.report());
      }catch(err){
        if(!live(token))return;
        html('sqBody','<p>Test stopped. No partial results are shown.</p>');message(err);
      }
    }
    function graph(x,ceiling,label){
      const y=v=>100-100*v/ceiling;
      const bars=x.series.map((v,i)=>v?`<rect x="${i*10}" y="${y(v)}" width="8" height="${100-y(v)}" fill="${v>space?'#bb4818':'#237e75'}"><title>${time(i*plan.minutes*625)} · ${num(v)} waiting</title></rect>`:'').join('');
      const peak=x.peak?num(x.peak)+' at '+stamp(x.peakAt):'0';
      return `<div class="sqPlot"><div class="line"><strong>${esc(label)}</strong><span>Peak ${peak}</span></div>
        <svg viewBox="0 0 960 100" preserveAspectRatio="none" role="img" aria-label="${esc(label)}. Peak ${peak}. ${duration(x.overMs)} above the limit.">
          ${bars}<path d="M0 ${y(space)} H960" stroke="#923f20" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
        </svg>
        <div class="line fine"><span>Start</span><span class="${x.excess?'ctBad':''}">${x.excess?'First over at '+stamp(x.firstOver)+' · '+duration(x.overMs)+' total over':'Within limit'}</span><span>${time(plan.minutes*60000).slice(0,5)}</span></div></div>`;
    }
    function render(r){
      const {days,base:x,trial:y,projectionCents:v,needed}=r,n=days.length;
      const more=needed-space;
      const title=r.serviceBlocked?'A required deadline was missed':more>0?num(more)+' more '+(more===1?'space':'spaces')+' needed to compare':'Both plans fit '+(n===1?'this shift':'all '+n+' shifts');
      const delta=v?.advantage;
      const costText=r.serviceBlocked?'No projection. Both plans must meet every deadline.'+(more>0?' Space is also short by '+num(more)+'.':''):!v?'Cost comparison paused. At least one plan runs out of waiting space.':
        (delta===0?'Both plans cost the same.':'The purchase plan costs '+money(Math.abs(delta))+(delta>0?' less.':' more.'))+
        ' Over '+num(cost.shifts)+' shifts at this mix, totals are '+money(v.base)+' without and '+money(v.trial)+' with the purchase.';
      const row=(k,x)=>`<tr><th scope="row">${k}</th><td>${num(x.onTime)}</td><td>${num(x.late)}</td><td>${num(x.unfinished)}</td><td>${num(x.peak)}</td><td class="${x.overDays?'ctBad':''}">${n-x.overDays}/${n}</td></tr>`;
      const pickup=queue&&(a.startsWith('due')||b.startsWith('due'))?' · +'+extra+' s per deadline pick':'';
      const source=mode==='current'?'Open shift':mode==='files'?n+' local CSV'+(n>1?'s':''):n+' synthetic shifts';
      html('sqBody',`<section class="sqVerdict ${more>0?'sqOverflow':''}">
        <div class="sqMeta">${source} · ${num(r.offered)} ${r.offered===1?'item':'items'} · ${num(space)} outside spaces${pickup}${cost.requireAll?' · All deadlines required':''}</div>
        <h3 id="sqVerdict">${title}</h3><p id="sqFinding">${costText}</p>
        ${more>0?'<button id="sqFit">Test with '+num(needed)+' spaces</button>':''}
        ${space!==cost.space?'<button id="sqReset">Restore '+num(cost.space)+' spaces</button>':''}
        ${space>cost.space?'<p class="fine">Extra space is a what-if. Its cost is excluded.</p>':''}</section>
        <div class="sqComparison"><strong>Without</strong> · ${esc(names[a])} &nbsp; <strong>With</strong> · ${esc(names[b])}</div>
        <table aria-label="Outcomes across all shifts"><thead><tr><th>Purchase</th><th>On time</th><th>Late</th><th>Open</th><th>Peak</th><th>Fit space</th></tr></thead>
          <tbody id="sqTotals">${row('Without',x)}${row('With',y)}</tbody></table>
        <div class="fine" id="sqChanges">${num(r.gained)} gained · ${num(r.lost)} newly missed · Space fits both on ${r.jointDays}/${n} shifts. Open items remain unfinished.</div>
        <div class="line sqInspect"><strong>Waiting outside intake</strong><button id="sqSave" class="link">Save results · JSON</button></div>
        <div id="sqShifts">${days.map((d,i)=>`<button id="sqDay${i}" class="${d.base.excess||d.trial.excess?'sqOver':''}" aria-label="Shift ${i+1}, peaks ${d.base.peak} and ${d.trial.peak}${d.base.excess||d.trial.excess?', over limit':''}">${i+1}</button>`).join('')}</div>
        <div id="sqCharts"></div>`);
      if(more>0)on('sqFit',()=>{space=needed;return run();});
      if(space!==cost.space)on('sqReset',()=>{space=cost.space;return run();});
      on('sqSave',()=>download('space-study.json',JSON.stringify({...r,inputMode:mode},null,2)));
      function inspect(i){
        days.forEach((_,j)=>api.press('sqDay'+j,i===j));
        const d=days[i],ceiling=Math.max(1,space,d.base.peak,d.trial.peak)*1.08;
        html('sqCharts',`<div class="fine" id="sqLabel">Shift ${i+1}${d.seed?' · seed '+d.seed:''} · ${num(d.base.offered)} ${d.base.offered===1?'item':'items'} · ${num(d.gained)} gained · ${num(d.lost)} newly missed</div>
          ${graph(d.base,ceiling,'Without purchase')}${graph(d.trial,ceiling,'With purchase')}
          <div class="fine">Dashed line at ${num(space)} items. Orange marks peaks above it. Each bar covers ${plan.minutes%96===0?plan.minutes/96+' min':plan.minutes*0.625+' s'}. Duration uses exact events.</div>`);
      }
      days.forEach((_,i)=>on('sqDay'+i,()=>inspect(i)));
      inspect(x.peak>=y.peak?x.worst:y.worst);
    }
    on('sqCurrent',()=>{mode='current';return run();});
    on('sqSample',()=>{mode='sample';return run();});
    on('sqEdit',edit);
    on('sqLocal',()=>{$('sqFiles').value='';$('sqFiles').click();});
    $('sqFiles').onchange=()=>{
      const next=Array.from($('sqFiles').files||[]);
      if(!next.length)return;
      if(next.length>24){txt('error','Choose up to 24 shifts.');return;}
      files=next;mode='files';return run();
    };
    return run();
  }
  root.ShiftSpaceUI=Object.freeze({open});
})(globalThis);
