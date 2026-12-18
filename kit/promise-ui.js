// Explain a deadline at the receiver exit using the same clock on all
// three runs. Only synthetic reference studies can add an extended witness.
(function(root){
  'use strict';
  const Z=ShiftSolve,A=ShiftPromiseAudit,I=ShiftCellInput;
  function draw(api,view,report,data,extended,index=0){
    const {$,txt,html,esc,opt,numeric,time,num,on,download,attempt}=api;
    const {model,policy,choice,screen,test}=report,alt=Z.controlPlan(choice,policy);
    const clock=t=>time(t)+'.'+String(t%1000).padStart(3,'0');
    const periods=[];
    function add(name,event,extra=false){
      if(event?.info)periods.push({name,info:event.info,extra});
    }
    add('Test · most newly missed',test.witness);
    add('Test · most at risk without rule',test.control?.witness);
    add('Screen · most at risk without rule',screen.control?.witness);
    add('Screen · tightest proposed case',screen.after?.worst);
    add('Screen · original line',screen.before.worst);
    add('Test · original line',test.before.worst);
    add('Test · proposed line',test.after?.worst);
    if(extended){
      add('Extended · most newly missed',extended.overview.witness,true);
      add('Extended · most at risk without rule',extended.overview.control?.witness,true);
    }
    const {info,extra}=periods[index];
    const raw=extra?I.sample(Number(info.id.slice(1)),1)[0]:[...data.first,...data.second].find(x=>x.id===info.id);
    const selected=Z.replay(model,policy,raw,info,choice),other=alt?Z.replay(model,policy,raw,info,alt):null;
    const {day,a,b,before,after}=selected;
    function audit(x){
      const r=A.inspect(day,before,x.after,a.cutoff);
      if(r.gained!==x.gained||r.lost!==x.lost)throw Error('The deadline checks disagree. Review this run.');
      return r;
    }
    const outcome=audit(selected),base=other?audit(other):null;
    const all=[...(base?.changes||[]),...outcome.changes];
    const affected=new Map();
    for(const item of all){
      const key=item.pair+'/'+item.side;
      if(!affected.has(key)||item.kind==='lost')affected.set(key,item);
    }
    const positions=new Map(day.pairs.map((x,i)=>[x.id,i]));
    const cartons=Array.from(affected.values()).sort((x,y)=>Number(y.kind==='lost')-Number(x.kind==='lost')||
      positions.get(x.pair)-positions.get(y.pair));
    const groups=[['Original',before],...(other?[['Equipment only',other.after]]:[]),['Proposed',after]];
    const name=x=>x.pair+' · '+x.side;
    const message=other?`The same equipment without the break rule creates <b>${base.lost} new misses</b>. The proposed line creates <b>${outcome.lost}</b>.`:
      `The proposal recovers ${outcome.gained} deadlines and creates ${outcome.lost} new misses.`;
    view('Cartons',`<div class="pmSelect"><label>Incident<select id="pmCase">${periods.map(({name,info},i)=>opt(i,name+' · '+info.id,index)).join('')}</select></label>
      ${cartons.length?`<label>Changed carton<select id="pmPick">${cartons.map((x,i)=>opt(i,name(x),0)).join('')}</select></label>`:''}</div>
      <p>${message} All times run from shift opening. ${num(2*day.pairs.length)} cartons · ${info.offset/60000} min arrival shift · ${info.key} rollers.</p>
      ${cartons.length?'<div id="pmCard" aria-live="polite"></div>':'<p>No individual deadline changes in this case. Select another incident.</p>'}
      <div class="szActions"><button id="pmExport">Proposed changes CSV ↓</button>
        ${other?'<button id="pmAlt">Equipment only CSV ↓</button>':''}<button class="link" id="pmAll">Full incident ↓</button></div>
      <p class="fine">Each CSV compares one version with the original for this incident, in milliseconds. Each carton must exit by its deadline and the shift cutoff. A tie is on time.</p>`);
    const prefix='promises-'+(extra?'extended':index)+'-'+info.id;
    $('pmCase').onchange=()=>attempt(()=>draw(api,view,report,data,extended,numeric('pmCase')));
    on('pmExport',()=>download(prefix+'-plan.csv',A.csv(outcome.changes)));
    if(other)on('pmAlt',()=>download(prefix+'-equipment.csv',A.csv(base.changes)));
    on('pmAll',()=>download(prefix+'.json',JSON.stringify({model,policy,choice,selected,other,outcome,base})));
    if(!cartons.length)return;
    function update(){
      const item=cartons[numeric('pmPick')],i=positions.get(item.pair),limit=item.limit;
      const pick=row=>row?.changes.find(x=>x.pair===item.pair&&x.side===item.side);
      const changes=[pick(base),pick(outcome)],which=changes[1]?.kind==='lost'||!changes[0]?1:0;
      const reason=A.explain(day,before,which?after:other.after,changes[which]);
      const stamps=groups.map(([,run])=>run.rows[i].exit);
      const lo=Math.min(limit,...stamps),hi=Math.max(limit,...stamps);
      const margin=Math.max(1,(hi-lo)/10),left=lo-margin,span=hi-lo+2*margin;
      const pct=t=>((t-left)/span*100).toFixed(3)+'%';
      const format=ms=>{
        const t=Math.abs(ms),s=Math.floor(t/60000);
        return (s?s+' min ':'')+Number(((t%60000)/1000).toFixed(3))+' s';
      };
      const status=delta=>delta===0?'On time':format(delta)+(delta>0?' late':' early');
      const rows=groups.map(([label,run],j)=>{
        const t=stamps[j],diff=t-limit;
        return `<div class="pmRow ${diff>0?'pmLate':''}"><div><b>${label}</b><span>${clock(t)}</span></div>
        <div class="pmTrack" aria-hidden="true"><i style="left:${pct(limit)}"></i><b style="left:${pct(t)}"></b></div>
        <strong>${status(diff)}</strong></div>`;
      }).join('');
      const tag=changes[1]?.kind==='lost'?'New miss':changes[1]?.kind==='gained'?'Recovered':
        changes[0]?.kind==='lost'?'Deadline protected':'Remains late';
      html('pmCard',`<section class="pmPanel"><div class="szTitle"><strong>${esc(name(item))}</strong>
        <span class="szTag">${tag}</span></div>
        <p>${limit<item.due?'Cutoff':'Deadline'} <b>${clock(limit)}</b> · Vertical mark shows the limit. Dots show exits.</p>
        ${rows}</section>
        <h3>Where the timing changed</h3>
        <p><b>${which?'Proposed line':'Equipment only'}</b> · ${esc(reason.summary)}</p>
        <div class="overflow"><table class="ledger"><thead><tr><th>Shift event</th>${groups.map(([n])=>'<th>'+n+'</th>').join('')}</tr></thead>
        <tbody>${[['Break starts',run=>run.summary.stop],['Loads '+esc(item.pair),run=>run.rows[i].start],
          ['Receiver starts',run=>run.rows[i].serviceStart],['Final exit',run=>run.rows[i].exit]].map(([label,get])=>
          '<tr><td>'+label+'</td>'+groups.map(([,run])=>'<td>'+clock(get(run))+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`);
    }
    $('pmPick').onchange=()=>attempt(update);update();
  }
  root.ShiftPromiseUI=Object.freeze({draw});
})(globalThis);
