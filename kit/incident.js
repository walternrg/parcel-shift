// Explain a courier decision using the original trace on each timetable.
// No scene coordinates determine operational timing or outcomes.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./recovery.js'));
  else root.ShiftIncident=make(root.ShiftRecovery);
})(globalThis,function(R){
  'use strict';
  const fmt=n=>n.toLocaleString('en-US');
  const cash=n=>(n<0?'−':'')+'$'+fmt(Math.abs(n));
  const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const name={onTime:'On time',late:'Late',noConnection:'No connection',refused:'Intake refused',closed:'Hub closed',unfinished:'Unfinished'};
  const get=(a,id)=>a.find(x=>x.id===id);
  const elapsed=ms=>Math.abs(ms)<60000?(Math.abs(ms)/1000).toFixed(3)+' s':(Math.abs(ms)/60000).toFixed(1)+' min';
  function clock(network,at,hub,full=false){
    if(at==null)return '—';
    const d=new Date(Date.parse(network.start)+at);
    const z=get(network.hubs,hub)?.zone||'UTC';
    return new Intl.DateTimeFormat('en-GB',{timeZone:z,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit',
      ...(full?{day:'2-digit',month:'short',fractionalSecondDigits:3,timeZoneName:'shortOffset'}:{})}).format(d);
  }
  function witness(report,plan){
    if(plan.lost)return plan.lostIds[0];
    if(plan.gained)return plan.gainedIds[0];
    const feeder=get(report.network.legs,report.options.upstream);
    const traverses=new Set(report.network.services.filter(s=>s.route.some((v,i)=>v===feeder.from&&s.route[i+1]===feeder.to)).map(s=>s.id));
    const a=plan.result.parcels;
    return (a.find(p=>traverses.has(p.service)&&p.status!=='onTime')||a.find(p=>traverses.has(p.service))||a[0]).id;
  }
  function explain(report,id,parcelId){
    const plan=get(report.plans,id),base=report.plans[0];
    if(!plan)throw Error('Choose a plan.');
    const {before,after}=R.trace(report,id,parcelId??witness(report,plan),{traceFloor:true});
    const connection=get(base.result.legs,report.options.connection);
    const booked=(p,h)=>p.trace.find(x=>x.hub===h&&x.event==='booked')?.leg;
    const route=get(report.network.services,before.service).route;
    const changed=route.find(h=>booked(before,h)!==booked(after,h));
    const hub=changed||[connection.from,...route].find(h=>before.trace.some(t=>t.hub===h&&t.event==='ready'))||before.hub;
    const other=after.status==='onTime'&&before.status!=='onTime'?booked(after,hub):booked(before,hub);
    function detail(p,source){
      const legs=source.result.legs;
      const event=t=>p.trace.find(x=>x.hub===hub&&x.event===t);
      const intake=event('inbound')?.at,ready=event('ready')?.at;
      const trip=get(legs,booked(p,hub));
      const target=route[route.indexOf(hub)+1];
      const requested=hub===connection.from&&target===connection.to?connection.id:other;
      const planned=get(legs,requested)||legs.filter(x=>x.from===hub&&x.to===target&&!x.cancelled).sort((a,b)=>a.closeMs-b.closeMs)[0];
      const intended=trip?.id===source.relief?trip:planned;
      const cutoff=intended?.closeMs,loaded=!!trip&&trip===intended;
      const denied=p.trace.find(x=>x.event==='full'&&x.leg===intended?.id);
      const margin=cutoff!=null&&ready!=null?cutoff-ready:null;
      const completed=['late','onTime'].includes(p.status);
      let decision;
      if(ready==null)decision=event('inbound')?'No onward handoff at '+hub:'Did not reach '+hub;
      else if(!intended)decision='No departure scheduled';
      else if(loaded)decision='Booked on '+trip.id+' · '+elapsed(margin)+' to spare';
      else if(margin<0)decision='Missed '+intended.id+' cutoff by '+elapsed(margin);
      else if(denied)decision=intended.id+' full · '+(denied.reason||'no slots');
      else if(trip)decision='Booked on '+trip.id;
      else decision='No onward booking';
      const at=[intake,ready,cutoff,p.end];
      const facts=[intake==null?'Did not reach '+hub:'Entered '+hub+' for processing',
        ready==null?'No dispatch scan':('Ready after '+elapsed(ready-intake)+' at '+hub),decision,
        completed?(p.hub+' · '+(p.end===p.due?'Exactly on deadline':elapsed(p.end-p.due)+(p.end<p.due?' before deadline':' late'))):name[p.status]+' at '+p.hub];
      return {p,hub,departAt:intended?.departMs,trip:trip?.id,planned:intended?.id,loaded,margin,decision,at,facts,completed};
    }
    return {id:before.id,service:before.service,route,hub,before:detail(before,base),after:detail(after,plan)};
  }

  // Re-evaluate all four actions when the reported feeder delay changes.
  // These are conditional decisions, with no probability or expected value assigned to scenarios.
  function delays(report){
    const delay=get(report.network.legs,report.options.upstream).delay;
    return [...new Set([0,...[-20,-10,-5,0,5,10,20,30].map(x=>Math.max(0,Math.min(43200,delay+x)))])].sort((a,b)=>a-b);
  }
  function* scenarios(report,times=delays(report)){
    if(!Array.isArray(times)||times.length<2||times.length>12||new Set(times).size!==times.length||
      !times.every(v=>Number.isInteger(v)&&v>=0&&v<=43200))throw Error('Choose 2–12 distinct delays in minutes.');
    const net=report.network,o=report.options,rows=[];
    let done=0;
    for(const delay of times.slice().sort((a,b)=>a-b)){
      const gen=R.steps({...net,legs:net.legs.map(l=>l.id===o.upstream?{...l,delay}:l)},o);
      let x=gen.next();
      while(!x.done){
        yield {done:++done,total:4*times.length,label:delay+' min · '+x.value.label};x=gen.next();
      }
      rows.push({delay,best:x.value.best.id,plans:x.value.plans.map(p=>({id:p.id,onTime:p.onTime,gained:p.gained,lost:p.lost,value:p.value,cost:p.cost,eligible:p.eligible}))});
    }
    return rows;
  }
  const stressCsv=rows=>['delay_min,best,plan,on_time,gained,lost,cost_usd,value_usd,within_limits',
    ...rows.flatMap(t=>t.plans.map(p=>[t.delay,t.best,p.id,p.onTime,p.gained,p.lost,p.cost,p.value,Number(p.eligible)].join(',')))].join('\n')+'\n';
  function goalNote(goal,plan,rows){
    if(!goal)return '';
    const reaches=plan.eligible&&plan.onTime>=goal.required;
    const detail=goal.met?'Lowest tested cost to qualify':'Closest plan within limits';
    const result=rows?rows.filter(t=>{const p=get(t.plans,plan.id);return p.eligible&&p.onTime>=goal.required;}).length+' of '+rows.length+' feeder delays meet the target within limits.':'';
    return '<p><strong>'+goal.percent+'% target · '+(reaches?'Met':'Unmet')+'</strong> · '+fmt(goal.required)+' on time required. '+detail+' among '+goal.count+' schedules · '+esc(goal.selected.label)+' ('+cash(goal.selected.cost)+'). Tested waits of 0–'+goal.limit+' min with and without the extra trip, plus configured plans. '+result+'</p>';
  }
  function brief(report,id,source,rows,goal){
    const p=get(report.plans,id),{options:o,network:n,best}=report,up=get(n.legs,o.upstream),c=get(n.legs,o.connection);
    const out=p.result.legs.filter(t=>t.id===c.id||t.id===p.relief);
    function table(labels,body){
      return '<table><thead><tr>'+labels.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
        body.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
    }
    const heading=(label,v)=>'<div>'+esc(label)+'<b>'+esc(v)+'</b></div>';
    const issue=p.eligible?p.id===best.id?'Best estimated value among four configured plans':'Alternative for review':'Outside limits · '+p.flags.join(' · ');
    return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
      '<title>Parcel Shift · '+esc(n.name)+'</title><style>body{color:#172f3c;font:14px/1.5 system-ui;margin:4% auto;width:92%;max-width:980px}h1,h2{line-height:1.15;letter-spacing:-.04em}h2{margin-top:28px;font-size:18px}p{color:#465b68}small{font-weight:bold;color:#067966}section{display:flex;flex-wrap:wrap;gap:14px;border-block:1px solid #ccd;padding:12px 0}div{flex:1}b{display:block;font-size:22px}table{width:100%;border-collapse:collapse;text-align:right;font-size:13px}td,th{padding:7px 4px;border-bottom:1px solid #dde3e4;overflow-wrap:anywhere}td:first-child,th:first-child{text-align:left}tr{break-inside:avoid}h2{break-after:avoid}@media print{body{font-size:11px;width:100%;margin:0}td,th{padding:3px}table{font-size:10px}}@media(max-width:640px){table{display:block;overflow:auto}}</style>'+
      '<small>PARCEL SHIFT &nbsp; / &nbsp; SCENARIO REVIEW &nbsp; / &nbsp; '+esc(source)+'</small>'+
      '<h1>'+esc(up.from+' → '+up.to+' · '+up.delay+' min delay')+'</h1><p>'+esc(n.name+' · '+n.start+' · '+fmt(p.offered)+' parcels')+'</p>'+
      '<h2>'+esc(p.label+' · '+issue)+'</h2><section>'+heading('On time',fmt(p.onTime))+heading('Gained',fmt(p.gained))+heading('New misses',fmt(p.lost))+heading('Cost',cash(p.cost))+heading('Net estimate',cash(p.value))+'</section>'+
      goalNote(goal,p,rows)+
      '<p>Selected timetable in origin local time. Confirm capacity, staffing and onward schedules before dispatch.</p>'+
      table(['Departure','Lane','Loading cutoff','Departs','Slots'],out.map(t=>[t.id,t.from+' → '+t.to,clock(n,t.closeMs,t.from,true),clock(n,t.departMs,t.from,true),fmt(t.capacity)]))+
      '<h2>Alternatives</h2>'+table(['Plan','On time','Gained','Lost','Cost','Net','Within limits'],report.plans.map(x=>[x.label,fmt(x.onTime),fmt(x.gained),fmt(x.lost),cash(x.cost),cash(x.value),x.eligible?'Yes':'No']))+
      '<p>'+esc('Best configured plan · '+best.label+'. An avoided miss is valued at '+cash(o.missCost)+', holding costs '+cash(o.holdPerMinute)+' per minute and a relief trip costs '+cash(o.extraCost)+'. Budget '+cash(o.budget)+', at most '+fmt(o.maxLost)+' new misses. '+(o.protectPriority<0?'No priority protection.':'Priority numbers through '+o.protectPriority+' are protected.'))+'</p>'+
      '<h2>Service commitments</h2>'+table(['Service','Route','Before','After','Gained','Lost','Open'],p.services.map((s,i)=>[s.id,n.services[i].route.join(' → '),s.before,s.onTime,s.gained,s.lost,s.undelivered]))+
      '<p>'+esc(fmt(p.late)+' late · '+fmt(p.stranded)+' stranded · '+fmt(p.closed)+' closed · '+fmt(p.refused)+' refused · '+fmt(p.unfinished)+' unfinished. Among parcels handed off in both runs, '+fmt(p.delayed)+' finish later.')+'</p>'+
      (rows?'<h2>Other possible feeder delays</h2>'+table(['Delay','Best of four','Current on time','Selected on time','New misses','Net estimate'],rows.map(r=>{
        const k=get(r.plans,id);return [r.delay+' min',get(report.plans,r.best).label,r.plans[0].onTime,k.onTime,k.lost,cash(k.value)];
      })):'<p>Other feeder delays have not been tested for this report.</p>')+
      '<p>Planning simulation only. Amounts are assumptions in USD. Delivery means final modeled hub handoff. A service loss is a previously on-time parcel that now misses its promise. Revenue, customer compensation, available vehicles and regulatory feasibility require independent review. No dispatch was issued.</p></html>';
  }
  return Object.freeze({clock,witness,explain,scenarios,delays,stressCsv,brief,goalNote,name,cash,elapsed});
});
