/* Dispatch desk. This workspace retains edits in memory until the page
 * closes. Opening one floor is an explicit copy into the main editor. */
(function(root){
  'use strict';
  const N=root.ShiftNetwork;
  let saved;
  function sample(){
    const data=N.demo();
    data.legs[0].delay=75;
    return {base:N.normalize(data),data:N.normalize(data),leg:'Early',synthetic:true};
  }
  const captions={onTime:'On time',late:'Late',noConnection:'No connection',closed:'Hub closed',
    unfinished:'Unfinished',refused:'Refused',inbound:'Arrival after unloading',intake:'Intake offer',
    ready:'Ready for transfer',booked:'Load cutoff',full:'No remaining capacity',depart:'Departed',land:'Reached hub'};
  const reasons={slots:'Slots',weight:'Weight',volume:'Volume',both:'Weight and volume',loaded:'Loaded',missedCutoff:'Missed cutoff'};
  const kg=g=>g==null?'—':(g/1000).toLocaleString('en-US',{maximumFractionDigits:3});
  const cube=cm3=>cm3==null?'—':(cm3/1e6).toLocaleString('en-US',{maximumFractionDigits:6});
  function open(api,floor,demo=false){
    const {dialog,close,on,change,$,txt,html,show,disable,esc,opt,number,num,sign,numeric,download,attempt,readFile,load}=api;
    const scale=demo==='scale';
    const session=demo==='cargo'?{base:N.normalize(N.cargo()),data:N.normalize(N.cargo()),leg:'Van',synthetic:true,cargo:true}:
      scale?{base:N.normalize(root.ShiftScale),data:N.normalize(root.ShiftScale),leg:'Run20',synthetic:true,scale:true}:demo?sample():(saved||sample());
    if(scale)byLeg(session.data.legs,'Run20').depart+=15;
    function byLeg(legs,id){return legs.find(t=>t.id===id);}
    if(!demo||!saved)saved=session;
    const persist=()=>{if(!demo||!saved||saved===session)saved=session;};
    const action=(id,s,cls='')=>'<button class="'+cls+'" id="'+id+'">'+s+'</button>';
    const buttons=s=>'<div class="line actions netActions">'+s+'</div>';
    const pick=(id,title,opts)=>'<label>'+title+'<select id="'+id+'">'+opts+'</select></label>';
    const tile=(s,val)=>'<div>'+s+'<b>'+val+'</b></div>';
    const rate=(x,n)=>n?(100*x/n).toFixed(1)+'%':'—';
    const byId=(list,id)=>list.find(p=>p.id===id);
    const local=new Map();
    function when(id,at,seconds=false){
      const h=byId(session.data.hubs,id), key=h.zone+seconds;
      if(!local.has(key))local.set(key,new Intl.DateTimeFormat('en-GB',{
        timeZone:h.zone,day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
        ...(seconds?{second:'2-digit'}:{})
      }));
      return local.get(key).format(new Date(Date.parse(session.data.start)+at));
    }
    function showTrip(t){
      const d=esc(t.id),cls=t.cancelled?'disabledTrip':t.loaded===t.capacity?'bad':'';
      const percent=t.loaded/t.capacity*100;
      return '<tr><td><button class="link" id="editLeg-'+d+'">'+d+' ↗</button><small>'+esc(t.from)+' → '+esc(t.to)+'</small></td>'+
        '<td>'+when(t.from,t.closeMs)+'</td><td>'+when(t.from,t.departMs)+(t.delay?'<small class="bad">+'+t.delay+' min</small>':'')+'</td>'+
        '<td>'+when(t.to,t.arrivalMs)+'</td><td class="'+cls+'">'+(t.cancelled?'Cancelled':
          num(t.loaded)+' / '+num(t.capacity)+'<div class="bar"><i style="width:'+percent+'%"></i></div>')+'</td><td>'+num(t.denied)+'</td></tr>';
    }
    function showHub(h){
      const site=byId(session.data.hubs,h.id);
      return '<tr><td><button class="link" id="inspect-'+h.id+'">'+esc(site.name)+' ↗</button><small>'+esc(site.zone)+'</small></td>'+
        [h.arrivals,h.early,h.refused,h.closed+h.unfinished,h.noConnection,h.loaded,h.final].map(x=>'<td>'+num(x)+'</td>').join('')+'</tr>';
    }
    function table(h,rows) {
      return '<div class="overflow"><table class="ledger"><thead><tr>'+h.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    }
    function payload(r,changed){
      if(!r.legs[0].deniedBy)return '';
      const meter=(value,limit,format)=>'<td'+(value===limit?' class="bad"':'')+'>'+format(value)+
        (limit===undefined?'<small>Uncapped</small>':' / '+format(limit)+'<div class="bar"><i style="width:'+(100*value/limit)+'%"></i></div>')+'</td>';
      const rows=r.legs.map(t=>{
        const denied=Object.entries(t.deniedBy).filter(([,n])=>n).map(([key,n])=>reasons[key]+' · '+num(n));
        return '<tr><td><button class="link" id="payload-'+t.id+'">'+esc(t.id)+' ↗</button></td>'+
          (t.cancelled?'<td colspan="5">Cancelled</td>':meter(t.loaded,t.capacity,num)+meter(t.loadedGrams,t.maxWeightGrams,kg)+
            meter(t.loadedCm3,t.maxVolumeCm3,cube)+'<td>'+(denied.join('<br>')||'—')+'</td>'+
            '<td>'+action('manifest-'+t.id,'Manifest ↗','link')+'</td>')+'</tr>';
      });
      return '<h3>Payload fit</h3>'+
        (session.cargo&&!changed?'<div class="tip"><b>Seven slots left, but the van is full.</b> Parcels #3, #4 and #5 wait for Relief. Smaller parcels fill the gaps.</div>'+
          buttons('<span class="fine">Keep 12 slots. Test a larger vehicle on the same route.</span>'+action('largerVan','Try 190 kg · 2.12 m³','dark')):'')+
        '<div id="payloadTable">'+table(['Edit trip','Slots','kg','m³','Denied by','Details'],rows)+'</div>'+
        '<p class="fine">Loaded / limit. Select a trip to edit limits. A dash in a measurement means incomplete data. Volume is the sum of package sizes. Shape and stacking are outside this model.</p>';
    }
    function manifest(id){
      const result=N.run(session.data,{manifestLeg:id}),trip=byId(result.legs,id);
      const entries=result.manifest;
      const row=m=>'<tr><td><button class="link" id="inspectParcel-'+m.id+'">#'+m.id+' ↗</button><small>'+esc(m.service)+'</small></td>'+
        '<td>'+when(trip.from,m.ready,true)+'</td><td>'+kg(m.weightGrams)+'</td><td>'+cube(m.volumeCm3)+'</td>'+
        '<td>'+reasons[m.decision]+'</td><td>'+m.slotsLeft+' / '+kg(m.gramsLeft)+' / '+cube(m.cm3Left)+'</td>'+
        '<td>'+captions[result.parcels[m.id-1].status]+'</td></tr>';
      dialog(id+' manifest',buttons(action('backNet','Back to network')+action('manifestCsv','Manifest CSV','dark'))+
        '<div class="sub">'+esc(trip.from)+' → '+esc(trip.to)+' · Cutoff '+when(trip.from,trip.closeMs,true)+' local · '+
        num(trip.loaded)+' loaded · '+num(trip.denied)+' denied</div>'+
        '<p class="fine">A missed cutoff does not count as a denial. Remaining slots, kg and m³ follow each decision. Dashes mark unknown measurements or uncapped dimensions. Select a parcel to trace it.</p>'+
        '<div id="manifestRows"></div><div class="line netSub"><span id="manifestRange" class="fine"></span>'+action('manifestPrev','Previous')+action('manifestNext','Next')+'</div>',true);
      function render(start){
        const page=entries.slice(start,start+50);
        html('manifestRows',table(['Parcel','Ready','kg','m³','Decision','Left · slots / kg / m³','Final status'],page.map(row)));
        txt('manifestRange',entries.length?num(start+1)+'–'+num(start+page.length)+' of '+num(entries.length):'No parcels reached this departure.');
        for(const m of page)on('inspectParcel-'+m.id,()=>attempt(()=>trace(m.id)));
        disable('manifestPrev',!start);disable('manifestNext',start+page.length>=entries.length);
        on('manifestPrev',()=>render(start-50));on('manifestNext',()=>render(start+50));
      }
      render(0);
      on('manifestCsv',()=>attempt(()=>download('manifest-'+id+'.csv',N.manifest(session.data,id))));
      on('backNet',()=>home());
    }
    function trace(id){
      const p=N.run(session.data,{traceId:id}).parcels[id-1];
      const route=byId(session.data.services,p.service).route;
      const promise=when(route.at(-1),p.due,true);
      const rows=p.trace.map((e,i)=>{
        const event=e.reason?'Denied · '+reasons[e.reason]:e.event==='inbound'&&i===0?'Original arrival':captions[e.event];
        return '<tr><td>'+event+(e.leg?' · '+esc(e.leg):'')+(e.localId?' · #'+e.localId:'')+'</td><td>'+esc(e.hub)+'</td><td>'+
          when(e.hub,e.at,true)+'</td><td>'+new Date(Date.parse(session.data.start)+e.at).toISOString().slice(11,23)+'</td><td>'+((e.at-p.start)/60000).toFixed(2)+'</td></tr>';
      });
      const ready=p.trace.filter(e=>e.event==='ready');
      const missed=ready.map(e=>{
        const next=p.trace.find(t=>t.hub===e.hub&&t.event==='depart');
        const trip=next&&byId(session.data.legs,next.leg);
        return trip&&session.data.legs.filter(d=>!d.cancelled&&d.from===trip.from&&d.to===trip.to&&
          (d.depart-d.cutoff)*60000<e.at).sort((a,b)=>(b.depart-b.cutoff)-(a.depart-a.cutoff)).map(d=>
            'Ready at '+esc(e.hub)+' '+((e.at-(d.depart-d.cutoff)*60000)/1000).toFixed(3)+' seconds after the '+esc(d.id)+' cutoff.')[0];
      }).filter(Boolean);
      const margin=['late','onTime'].includes(p.status)?' Finished '+(Math.abs(p.due-p.end)/60000).toFixed(2)+' minutes '+(p.due>=p.end?'before':'after')+' the deadline.':'';
      const cargo=(p.weightGrams?' · '+kg(p.weightGrams)+' kg':'')+(p.volumeCm3?' · '+cube(p.volumeCm3)+' m³':'');
      dialog('Parcel #'+id,buttons('<span class="sub">'+esc(p.service)+' · '+esc(p.kind)+cargo+' · '+route.map(esc).join(' → ')+'</span>'+action('goNet','Back to network'))+
        '<div class="tip'+(p.status==='onTime'?'':' warn')+'"><b>'+captions[p.status]+'</b> at '+esc(p.hub)+'. Final hub deadline '+promise+' local time.'+margin+'</div>'+(missed.length?'<p>'+missed.join(' ')+'</p>':'')+
        table(['Event','Hub','Local time','UTC clock','Elapsed min'],rows)+
        '<p class="fine">Intake numbers match the floor trace at that hub. The original parcel keeps its network ID across connections.</p>'+
        buttons(number('newTrace','Original ID',id,1,100000)+action('findAgain','Trace another','dark')),true);
      on('goNet',()=>home());
      on('findAgain',()=>attempt(()=>trace(numeric('newTrace'))));
    }

    function inspect(id) {
      const p=N.run(session.data,{keepHub:id}).hubProject;
      const site=byId(session.data.hubs,id);
      dialog(site.name+' · '+id,'<div class="sub">'+esc(site.zone)+' · Opens '+when(id,site.open*60000)+' · '+site.project.minutes+' minutes</div>'+
        '<h3>'+esc(site.project.name)+'</h3><p>'+(p?'Inspect '+num(p.volume)+' arrivals on this floor, including connections from earlier hubs. The draft preserves arrival times and original draw keys.':'No parcels arrived within this operating window.')+'</p>'+
        buttons(action('backNet','Back')+action('intoFloor','Open in Build','dark'))+
        '<h3>Test your current floor here</h3><p>Replace the site layout, timing and shift duration with <b>'+esc(floor.name)+'</b>. The network supplies arrival rows. The hub opens at the same time.</p>'+
        buttons(action('useFloor','Simulate this substitution','orange')),true);
      disable('intoFloor',!p);on('intoFloor',()=>{close();load(p);});
      on('backNet',()=>home());
      on('useFloor',()=>attempt(()=>{
        const next=N.normalize(session.data),project={...floor};
        delete project.feed;
        byId(next.hubs,id).project=project;
        update(next);
      }));
    }

    function update(data){
      const next=N.normalize(data);
      const pair=N.compare(session.base,next);
      session.data=next;session.tested=null;
      persist();home(pair);
    }
    function edit(id){
      const trip=byId(session.data.legs,id);
      function setLimit(next,key,field,places){
        const input=$(field),value=input.value.trim();
        if(input.validity?.badInput)throw Error('Enter a number or leave the limit blank.');
        if(!value){delete next[key];return;}
        if(!/^\d*\.?\d+$/.test(value)||(value.split('.')[1]?.length||0)>places||Number(value)<=0)
          throw Error('Use a positive limit with at most '+places+' decimal places.');
        next[key]=Math.round(Number(value)*10**places);
      }
      dialog('Edit '+id,'<div class="sub">'+esc(trip.from)+' → '+esc(trip.to)+' · '+esc(session.data.start)+' is minute 0</div>'+
        '<div class="fields three">'+number('dep','Departure · min',trip.depart,0,43200)+number('lead','Cutoff lead · min',trip.cutoff,0,43200)+number('duration','Transit · min',trip.minutes,1,43200)+'</div>'+
        '<div class="fields three">'+number('places','Parcel capacity',trip.capacity,1,100000)+number('delay','Delay · min',trip.delay,0,43200)+number('unload','Unload · min',trip.unload,0,1440)+'</div>'+
        '<div class="fields three">'+number('maxKg','Weight limit · kg',trip.maxWeightGrams?trip.maxWeightGrams/1000:'',0.001,1e11,0.001)+
        number('maxCube','Volume limit · m³',trip.maxVolumeCm3?trip.maxVolumeCm3/1e6:'',0.000001,1e8,0.000001)+
        pick('operates','Status',opt('go','In service',trip.cancelled?'':'go')+opt('cancel','Cancelled',trip.cancelled?'cancel':''))+'</div>'+
        '<p class="fine">Leave a limit blank to remove it. For capped dimensions, supply weightGrams or volumeCm3 in the network JSON for each service or each parcel on this route.</p>'+
        '<p>Rescheduling departure also moves its loading cutoff. A delay keeps the original cutoff. Unloading spreads arrivals over the specified time at destination.</p>'+
        buttons(action('backNet','Back')+action('saveTrip','Run change','dark')),true);
      on('backNet',()=>home());
      on('saveTrip',()=>attempt(()=>{
        const next=N.normalize(session.data);
        Object.assign(byId(next.legs,id),{depart:numeric('dep'),minutes:numeric('duration'),capacity:numeric('places'),
          delay:numeric('delay'),cutoff:numeric('lead'),unload:numeric('unload'),cancelled:$('operates').value==='cancel'});
        setLimit(byId(next.legs,id),'maxWeightGrams','maxKg',3);
        setLimit(byId(next.legs,id),'maxVolumeCm3','maxCube',6);
        update(next);
      }));
    }
    function settings(){
      dialog('Network scenario','<p>Open an anonymous network JSON or edit the example. Each service has a route, a promise in minutes from the UTC start and generated or measured arrivals. Each hub contains an editable floor project.</p>'+
        '<label>Open a network<input type="file" id="openNet" accept=".json,application/json"></label>'+
        '<textarea aria-label="Network scenario JSON" id="netCode" spellcheck="false"></textarea>'+
        '<p class="fine">Loading sets a fresh reference. Save your existing network first. All processing stays in this browser.</p>'+
        buttons(action('backNet','Back')+action('saveNet','Save current JSON')+action('loadNet','Load as reference','dark')),true);
      $('netCode').value=JSON.stringify(session.data,null,2);
      readFile('openNet',16000000,s=>{$('netCode').value=s;txt('error','');});
      on('saveNet',save);
      on('backNet',()=>home());
      on('loadNet',()=>attempt(()=>{
        const raw=$('netCode').value;
        if(raw.length>16000000)throw Error('Use a file of at most 16 million characters.');
        let data;
        try{data=JSON.parse(raw);}catch{throw Error('Choose valid network JSON.');}
        const next=N.normalize(data),pair=N.compare(next,next);
        Object.assign(session,{base:next,data:N.normalize(data),synthetic:false,scale:false,cargo:false,leg:next.legs[0].id,tested:null});
        saved=session;home(pair);
      }));
    }
    function save(){
      download('courier-network.json',JSON.stringify(session.data,null,2));
    }
    function sweep(id){
      const it=N.steps(session.data,id);
      const tested=[];
      html('recover','<p id="sweeping" role="status">Checking feasible departure times…</p>');
      const marker=$('sweeping');
      disable('netSweep',true);disable('whichLeg',true);
      const next=()=>{
        if(!$('modal').open||$('sweeping')!==marker)return;
        try{
          const step=it.next();
          if(!step.done){
            tested.push(step.value);
            txt('sweeping','Checked '+tested.length+' departure times · Close to cancel');
            setTimeout(next,0);return;
          }
          session.leg=id;session.tested=tested;disable('netSweep',false);disable('whichLeg',false);
          plot(tested,id);
        }catch(e){txt('sweeping',e.message);disable('netSweep',false);disable('whichLeg',false);}
      };
      next();
    }
    function plot(rows,id){
      const best=rows.reduce((a,b)=>b.onTime>a.onTime?b:a);
      const offset=best.onTime-rows[0].onTime;
      const d=byId(session.data.legs,id);
      const label=offset?'Move '+esc(id)+' '+best.change+' min later':'Keep the current departure';
      const peak=Math.max(1,best.onTime);
      html('recover','<div class="recommend"><div><strong>'+label+'</strong>'+
        '<div class="fine">'+sign(offset)+' on time · '+num(best.gained)+' gained · '+num(best.lost)+' lost vs current plan</div></div>'+
        action('takeTime','Apply '+(offset?'+'+best.change+' min':'schedule'),'dark')+'</div>'+
        '<div class="netBars">'+rows.map((r,i)=>'<button id="pickTime'+i+'" class="'+(best===r?'bestTime':'')+'" title="'+num(r.onTime)+' on time · '+r.gained+' gained · '+r.lost+' lost">'+
          '<b>'+num(r.onTime)+'</b><i style="height:'+Math.round(69*r.onTime/peak)+'px"></i><span>'+(!i?'Now':'+'+r.change)+'</span></button>').join('')+'</div>'+
        '<div class="fine">On-time final handoffs by schedule change in minutes. Choose any bar to inspect the tradeoff. This test holds arrivals and other departures fixed.</div>'+
        '<div id="timePreview" class="tip"></div>'+
        (root.ShiftStress.pairs(session.data).some(p=>p.connection===id)?
          buttons('<span class="fine">Would this hold up under different inbound delays?</span>'+action('netStress','Test multiple delays')):''));
      if($('netStress'))on('netStress',()=>attempt(()=>root.ShiftStressUI.open(api,session.data,id,()=>home(),delta=>{
        const data=N.normalize(session.data);
        byId(data.legs,id).depart+=delta;update(data);
      })));
      function preview(i){
        const t=rows[i];
        rows.forEach((r,j)=>$('pickTime'+j).setAttribute('aria-pressed',String(i===j)));
        txt('timePreview',when(d.from,(d.depart+t.change+d.delay)*60000)+' at '+d.from+' · '+num(t.onTime)+' on time · '+t.gained+' gained · '+t.lost+' lost');
        txt('takeTime',t.change?'Apply +'+t.change+' min':'Current schedule');
        disable('takeTime',!t.change);
        on('takeTime',()=>attempt(()=>{
          const data=N.normalize(session.data);
          byId(data.legs,id).depart+=t.change;
          update(data);
        }));
      }
      rows.forEach((r,i)=>on('pickTime'+i,()=>preview(i)));
      preview(rows.indexOf(best));
    }
    function home(pair,auto=false){
      const data=session.data;
      pair=pair||N.compare(session.base,data);
      const r=pair.proposal,t=r.totals,a=pair.reference.totals;
      const missing=t.offered-t.onTime-t.late;
      const changed=JSON.stringify(session.base)!==JSON.stringify(data);
      const selected=r.legs.find(l=>l.id===session.leg)||r.legs[0];
      const serviceRow=(s,i)=>{
        const svc=data.services[i],to=svc.route.at(-1);
        return '<tr><td>'+esc(s.id)+'<small>'+svc.route.map(esc).join(' → ')+'</small></td><td>'+when(to,svc.due*60000)+'</td><td>'+
          num(s.offered)+'</td><td>'+num(s.onTime)+'<small>'+sign(s.onTime-pair.reference.services[i].onTime)+' vs ref</small></td><td>'+
          num(s.late)+'</td><td>'+num(s.offered-s.late-s.onTime)+'</td></tr>';
      };
      const candidate=r.parcels.find((p,i)=>p.status!==pair.reference.parcels[i].status)||r.parcels.find(p=>p.status!=='onTime')||r.parcels[0];
      const details=changed?'Reference '+num(a.onTime)+' · '+num(pair.gained)+' gained · '+num(pair.lost)+' lost · '+sign(t.onTime-a.onTime)+' net':
        'Reference plan · '+num(t.offered)+' original parcels';
      dialog('Courier network',buttons('<span class="sub">'+esc(data.name)+' · '+(session.synthetic?'Synthetic example':'User scenario')+'</span>'+
        (session.cargo?'':action('cargoCase','Cargo example'))+((session.scale||session.cargo)?action('smaller','Small example'):'')+
        (session.scale?'':action('scaleCase','100k example'))+
        action('netSettings','Open / edit JSON')+action('netSave','Save plan'))+
        '<div class="scorecards">'+tile('On time',num(t.onTime))+tile('On-time rate',rate(t.onTime,t.offered))+
        tile('Late handoffs',num(t.late))+tile('No final handoff',num(missing))+'</div>'+
        '<div class="line netSub"><span class="fine" id="networkStatus">'+details+'</span>'+
        action('traceCandidate','Trace #'+candidate.id+' ↗','link')+(changed?action('resetNet','Reset to reference','link')+action('pinNet','Set as reference','link'):'')+'</div>'+
        payload(r,changed)+
        (session.scale?'<div class="tip"><b>'+num(t.noConnection)+' without a connection</b> · '+num(a.noConnection)+' in the reference. The reference has a 20-minute inbound delay on West10. Check the deadline count separately. This example starts with Run20 scheduled 15 minutes later.</div>':'')+
        '<h3>Connection recovery</h3>'+
        ((session.synthetic&&!changed&&!session.scale&&!session.cargo)?'<div class="sub">The Miami departure is 75 minutes late. Test a later connection in Madrid while keeping the Barcelona deadlines fixed.</div>':'')+
        '<div class="netChoice">'+pick('whichLeg','Departure to reschedule',r.legs.map(t=>opt(t.id,t.id+' · '+t.from+' → '+t.to+(t.cancelled?' · cancelled':''),selected.id)).join(''))+
        action('netSweep','Test departure times','orange')+'</div><div id="recover"></div>'+
        '<h3>Service promises</h3>'+table(['Service','Due at final hub','Originals','On time','Late','No handoff'],r.services.map(serviceRow))+
        '<p class="fine">Deadlines apply to the final hub handoff. A final delivery to the customer would need a separate last-mile model.</p>'+
        '<h3>Departure board</h3><div class="fine">All times are local to the listed hubs. Select a trip to change capacity, delay, scheduled time or cancellation.</div>'+
        table(['Departure','Cutoff','Leaves','Reaches','Loaded / slots','Denied'],r.legs.map(showTrip))+
        '<p class="fine">Denied counts eligible parcels that did not fit. One parcel may try multiple departures.</p>'+
        '<h3>Hub performance</h3><div class="fine">Select a site to inspect its incoming parcels in 3D or test your current floor there.</div>'+
        table(['Hub','Arrived','Early','Refused','Closed / open work','Stranded','Sent','Final'],r.hubs.map(showHub))+
        '<div class="fine">Early arrivals wait outside until opening. Stranded parcels completed work but found no remaining connection.</div>'+
        '<div class="netChoice">'+number('netOriginal','Trace original parcel ID',candidate.id,1,t.offered)+action('netTrace','Follow parcel','dark')+action('netCsv','Outcomes CSV')+'</div>'+
        '<p class="fine">Schedule starts '+esc(data.start)+'. Exports contain parcel timing data. Use anonymous inputs and keep operating data private. The model tests published schedules with fixed travel times and one shift per hub.</p>',true);
      if(session.scale||session.cargo)on('smaller',()=>open(api,floor,true));
      if(!session.scale)on('scaleCase',()=>open(api,floor,'scale'));
      if(!session.cargo)on('cargoCase',()=>open(api,floor,'cargo'));
      if(session.cargo&&!changed)on('largerVan',()=>attempt(()=>{
        const next=N.normalize(data);
        Object.assign(byId(next.legs,'Van'),{maxWeightGrams:190000,maxVolumeCm3:2120000});
        update(next);
      }));
      on('netSave',save);on('netSettings',settings);
      on('netCsv',()=>download('network-outcomes.csv',N.csv(r)));
      on('traceCandidate',()=>attempt(()=>trace(candidate.id)));
      on('netTrace',()=>attempt(()=>trace(numeric('netOriginal'))));
      if(changed){
        on('resetNet',()=>update(session.base));
        on('pinNet',()=>{session.base=N.normalize(data);session.synthetic=false;session.scale=false;session.cargo=false;saved=session;home();});
      }
      r.legs.forEach(t=>{
        on('editLeg-'+t.id,()=>edit(t.id));
        if(t.deniedBy){
          on('payload-'+t.id,()=>edit(t.id));
          if(!t.cancelled)on('manifest-'+t.id,()=>attempt(()=>manifest(t.id)));
        }
      });
      r.hubs.forEach(h=>on('inspect-'+h.id,()=>attempt(()=>inspect(h.id))));
      change('whichLeg',()=>{
        session.leg=$('whichLeg').value;session.tested=null;html('recover','');
        disable('netSweep',byId(data.legs,session.leg).cancelled);
      });
      disable('netSweep',selected.cancelled);
      on('netSweep',()=>sweep($('whichLeg').value));
      if(session.tested)plot(session.tested,selected.id);
      else if(auto)sweep(selected.id);
    }
    if(session.scale){
      dialog('Regional sort and transfer','<p id="loadingNet">Simulating 100,000 originals across four hubs and 40 departures. Comparing the same parcels with and without a timetable change…</p>',true);
      const job=$('loadingNet');
      setTimeout(()=>{if($('modal').open&&$('loadingNet')===job)attempt(()=>home());},20);
    }else home(null,!session.cargo&&(demo||session.synthetic&&!session.tested&&JSON.stringify(session.data)===JSON.stringify(session.base)));
  }
  root.ShiftNetworkUI=Object.freeze({open});
})(globalThis);
