/* Convert observed induction times to the existing network's fixed feeds.
 * Keep the external reference map outside network, trace and model objects. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./network.js'),require('./recovery.js'));
  else root.ShiftManifest=make(root.ShiftNetwork,root.ShiftRecovery);
})(globalThis,function(N,R){
  'use strict';
  const min=60000,header='ref,service,arrival,kind',full=header+',weight_g,volume_cm3';
  const permitted=new Set([header,header+',weight_g',header+',volume_cm3',full]);
  const bindings=new WeakMap();
  const datePattern=/^(\d{4}-\d\d-\d\dT\d\d:\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?(Z|([+-])(\d\d):(\d\d))$/;

  function elapsed(value,epoch,where,terminal=false){
    const m=datePattern.exec(value);
    if(!m)throw Error(where+' needs an ISO timestamp with Z or an explicit offset, for example 2026-02-16T13:15:00-05:00.');
    const local=m[1]+':'+(m[2]||'00')+'.'+(m[3]||'').padEnd(3,'0')+'Z';
    const ms=Date.parse(local);
    if(!Number.isFinite(ms)||new Date(ms).toISOString()!==local)
      throw Error(where+' has an invalid calendar date or time.');
    const h=Number(m[6]||0),minutes=Number(m[7]||0);
    if(minutes>=60||h*60+minutes>14*60||m[4]==='-00:00')
      throw Error(where+' needs a known UTC offset between -14:00 and +14:00.');
    const offset=(m[5]==='-'?-1:1)*(h*60+minutes);
    const at=ms-offset*min-epoch;
    if(!terminal&&(at<0||at>43200*min))throw RangeError(where+' is outside the 30-day arrival window from network start.');
    return at;
  }
  function measure(cell,field,where){
    const n=Number(cell);
    if(!/^\d+$/.test(cell)||n<1||n>1e9)
      throw RangeError(where+' needs '+field+' between 1 and 1,000,000,000 in whole units, or an empty cell.');
    return n;
  }
  const cell=v=>v.length>=2&&v[0]==='"'&&v.at(-1)==='"'?v.slice(1,-1):v;
  // Lexicographic reference order breaks same-service timestamp ties. A
  // file reordered by a spreadsheet gives exactly the same global IDs.
  const order=(a,b)=>a.row.at-b.row.at||(a.ref<b.ref?-1:a.ref>b.ref?1:0);

  function read(raw,text){
    if(typeof text!=='string')throw TypeError('Supply an intake CSV.');
    const input=text.replace(/^\uFEFF/,'');
    if(input.length>16000000)throw RangeError('Limit the intake CSV to 16,000,000 characters.');
    if(/[^\x20-\x7e\r\n]/.test(input))throw Error('Use plain ASCII in the intake CSV.');
    const lines=input.split(/\r\n|\r|\n/,100003);
    if(lines.at(-1)==='')lines.pop();
    if(lines.length<2||lines.length>100001)throw RangeError('Supply 1–100,000 intake rows and a header.');
    const columns=lines[0].split(',',7).map(cell);
    if(!permitted.has(columns.join(',')))throw Error('Use the intake header '+full+'. The last two columns are optional.');
    const cfg=N.normalize(raw),epoch=Date.parse(cfg.start);
    const groups=new Map(cfg.services.map(s=>[s.id,[]])),seen=new Set();
    for(let i=1;i<lines.length;i++){
      const where='Intake line '+(i+1),cells=lines[i].split(',',columns.length+1).map(cell);
      if(cells.length!==columns.length)throw Error(where+' must match the header width.');
      const [ref,service,arrival,kind]=cells;
      if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(ref))
        throw Error(where+' needs an anonymous 1–40 character reference starting with a letter or digit.');
      if(seen.has(ref))throw Error(where+' repeats a shipment reference.');
      seen.add(ref);
      if(!groups.has(service))throw Error(where+' has an unknown service. Check capitalization and the selected network.');
      if(!['regular','flag','heavy'].includes(kind))throw Error(where+' needs regular, flag or heavy.');
      const row={at:elapsed(arrival,epoch,where),kind};
      for(let k=4;k<columns.length;k++)if(cells[k]!==''){
        const field=columns[k]==='weight_g'?'weightGrams':'volumeCm3';
        row[field]=measure(cells[k],columns[k],where);
      }
      groups.get(service).push({ref,row});
    }
    const refs=[];
    for(const [i,s] of cfg.services.entries()){
      const data=groups.get(s.id);
      if(!data.length)throw Error('Missing intake for service '+(i+1)+'. Supply at least one parcel for every service.');
      data.sort(order);
      s.volume=data.length;
      s.feed=data.map(item=>{refs.push(item.ref);return item.row;});
    }
    // Validate cargo coverage on all eligible departures, including fallbacks.
    // Store a separate canonical copy. Caller edits must not mutate the binding.
    let network;
    try{network=N.normalize(cfg);}
    catch(e){
      if(/^Supply (weightGrams|volumeCm3) on service /.test(e.message)){
        const field=e.message.includes('weightGrams')?'weight_g':'volume_cm3';
        throw Error('A departure limits cargo. Supply '+field+' for every applicable row without a service default.');
      }
      throw Error('The imported arrivals are incompatible with this network.');
    }
    bindings.set(Object.freeze(refs),cfg);
    return {network,refs};
  }

  // Draw through the actual engine to preserve service order, classes,
  // millisecond times, and all effective service-level cargo defaults.
  function template(network){
    const out=N.run(network),epoch=Date.parse(out.start),rows=[full];
    for(const p of out.parcels){
      const timestamp=new Date(epoch+p.start).toISOString();
      if(timestamp.length!==24)throw RangeError('Use an intake year between 0000 and 9999.');
      rows.push(['PS-'+String(p.id).padStart(6,'0'),p.service,timestamp,p.kind,p.weightGrams,p.volumeCm3].join(','));
    }
    return rows.join('\n')+'\n';
  }

  function stale(){throw Error('Use the original reference map from the matching intake CSV.');}
  function match(report,refs){
    const cfg=bindings.get(refs);
    const original=report?.plans?.find(x=>x.id==='keep')?.result;
    if(!cfg||original?.start!==cfg.start||original.parcels?.length!==refs.length||
      report.network?.services?.length!==cfg.services.length)stale();
    let i=0;
    for(const [j,s] of cfg.services.entries()){
      const a=report.network.services[j];
      if(a.id!==s.id||a.route[0]!==s.route[0])stale();
      for(const row of s.feed){
        const p=original.parcels[i++];
        if(!p||p.id!==i||p.service!==s.id||p.start!==row.at||p.kind!==row.kind||
          p.weightGrams!==(row.weightGrams??s.weightGrams)||p.volumeCm3!==(row.volumeCm3??s.volumeCm3))stale();
      }
    }
  }
  function writePairs(report,planId,refs){
    match(report,refs);
    // Recovery owns the count, outcome and alignment rules. Prepend only the
    // local external token. Never attach it to a project, parcel or trace.
    const rows=R.csv(report,planId).trimEnd().split('\n');
    if(rows.length!==refs.length+1||!rows[0].startsWith('id,'))stale();
    rows[0]='ref,'+rows[0];
    for(let k=1;k<rows.length;k++){
      if(!rows[k].startsWith(k+','))stale();
      rows[k]=refs[k-1]+','+rows[k];
    }
    return rows.join('\n')+'\n';
  }
  const observedHeader='ref,status,terminal';
  const statuses=new Set(['onTime','late','closed','refused','unfinished','noConnection']);
  const handoff=s=>s==='onTime'||s==='late';

  // Only the original schedule can be compared with actual dispatch outcomes.
  // Never substitute a simulated outcome from the selected alternative.
  function baseline(report,refs){
    const original=report?.plans?.find(x=>x.id==='keep')?.result;
    if(!original?.parcels?.length)throw Error('Select a completed recovery report.');
    if(refs==null)refs=original.parcels.map(p=>'PS-'+String(p.id).padStart(6,'0'));
    else match(report,refs);
    return {refs,original,epoch:Date.parse(original.start)};
  }
  function observedTemplate(report,refs){
    const src=baseline(report,refs),rows=[observedHeader];
    for(const p of src.original.parcels){
      const terminal=new Date(src.epoch+p.end).toISOString();
      if(terminal.length!==24)throw RangeError('Use a terminal year between 0000 and 9999.');
      rows.push([src.refs[p.id-1],p.status,terminal].join(','));
    }
    return rows.join('\n')+'\n';
  }
  function ledger(){
    return {offered:0,onTime:0,observedOnTime:0,falseOnTime:0,falseMiss:0,statusMismatches:0,
      timed:0,errors:[]};
  }
  function add(s,row){
    s.offered++;
    const model=row.status==='onTime',actual=row.observedStatus==='onTime';
    if(model)s.onTime++;
    if(actual)s.observedOnTime++;
    if(model&&!actual)s.falseOnTime++;
    if(actual&&!model)s.falseMiss++;
    if(row.disagree)s.statusMismatches++;
    if(row.errorMs!==null){s.timed++;s.errors.push(Math.abs(row.errorMs));}
  }
  function finish(s){
    const {errors,...counts}=s;
    const confirmed=s.onTime-s.falseOnTime;
    errors.sort((a,b)=>a-b);
    return {...counts,precision:s.onTime?confirmed/s.onTime:null,recall:s.observedOnTime?confirmed/s.observedOnTime:null,
      maeMs:s.timed?errors.reduce((a,b)=>a+b,0)/s.timed:null,
      p95Ms:s.timed?errors[Math.ceil(.95*s.timed)-1]:null};
  }
  function observed(report,refs,text){
    if(typeof text!=='string')throw TypeError('Supply an observed outcome CSV.');
    const input=text.replace(/^\uFEFF/,'');
    if(input.length>16000000||/[^\x20-\x7e\r\n]/.test(input))
      throw RangeError('Use up to 16,000,000 ASCII characters in the observed CSV.');
    const lines=input.split(/\r\n|\r|\n/,100003);
    if(lines.at(-1)==='')lines.pop();
    if(!lines.length||lines[0].split(',',4).map(cell).join(',')!==observedHeader)
      throw Error('Use the outcome header '+observedHeader+'.');
    const src=baseline(report,refs),parcels=src.original.parcels;
    if(lines.length!==parcels.length+1)throw Error('Supply exactly one terminal outcome for every original parcel.');
    const ids=new Map(src.refs.map((ref,i)=>[ref,i])),rows=new Array(parcels.length);
    const summary=ledger(),services=new Map(src.original.services.map(s=>[s.id,ledger()]));
    for(let i=1;i<lines.length;i++){
      const values=lines[i].split(',',4).map(cell),where='Outcome line '+(i+1);
      if(values.length!==3)throw Error(where+' must have three cells.');
      const [ref,observedStatus,terminal]=values,j=ids.get(ref);
      if(j===undefined)throw Error(where+' has an unknown reference.');
      if(rows[j])throw Error(where+' repeats a reference.');
      if(!statuses.has(observedStatus))throw Error(where+' needs a recognized terminal status.');
      const p=parcels[j],observedEnd=elapsed(terminal,src.epoch,where,true);
      if(observedEnd<p.start)throw Error(where+' precedes the origin offer.');
      if(handoff(observedStatus)&&((observedEnd<=p.due)!==(observedStatus==='onTime')))
        throw Error(where+' contradicts the service promise. Verify the final timestamp and status.');
      rows[j]={id:p.id,ref,service:p.service,status:p.status,observedStatus,end:p.end,observedEnd,
        disagree:p.status!==observedStatus,errorMs:handoff(p.status)&&handoff(observedStatus)?p.end-observedEnd:null};
      add(summary,rows[j]);add(services.get(p.service),rows[j]);
    }
    return {summary:finish(summary),services:Array.from(services,([id,s])=>({id,...finish(s)})),rows};
  }
  function observedCsv(result){
    const lines=['ref,id,service,modeled_status,observed_status,modeled_terminal_ms,observed_terminal_ms,status_mismatch,handoff_error_ms'];
    for(const r of result.rows)lines.push([r.ref,r.id,r.service,r.status,r.observedStatus,r.end,r.observedEnd,
      Number(r.disagree),r.errorMs].join(','));
    return lines.join('\n')+'\n';
  }
  return Object.freeze({read,template,writePairs,observedTemplate,observed,observedCsv});
});
