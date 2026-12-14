/* A local evidence review. Keep manual observations separate from the floor model. */
(function(root){
  'use strict';
  let session;
  const statuses={held:'Unsafe · held',pending:'Pending',onTime:'Confirmed on time',late:'Confirmed late'};
  const names={capture:'Capture',authorize:'Authorize route',apply:'Apply label',verify:'Verify label',
    outlet:'Observe outlet',reset:'Inspect and restart',revoke:'Revoke approval',print:'Print receipt'};
  const labels={body:'Body scan',id:'Event ID',device:'Device',at:'Observed at · ms',photo:'Photo reference',
    grams:'Weight · grams',route:'Observed route',revision:'Revision',label:'Label scan',after:'Failed event ID'};
  const maximum={at:2592000000,grams:10000000,revision:1000000};
  const perPage=20;
  function open(api){
    const {dialog,on,change,$,txt,html,disable,esc,opt,number,num,numeric,download,attempt,readFile}=api;
    const C=root.ShiftCustody;
    const button=(key,label,cls='')=>'<button id="cust'+key+'" class="'+cls+'">'+label+'</button>';
    const count=(n,word)=>num(n)+' '+word+(n===1?'':'s');
    const actions='<div class="line actions" style="align-items:end;flex-wrap:wrap">';
    const alias=(key,label)=>'<label style="flex:1 1 130px">'+label+'<input id="cust'+key+
      '" type="text" autocomplete="off" spellcheck="false" autocapitalize="none"></label>';
    const select=(key,options,value)=>'<select id="cust'+key+'">'+Object.keys(options).map(k=>opt(k,options[k],value)).join('')+'</select>';
    const value=key=>$('cust'+key).value;
    function enter(key,fn){
      $('cust'+key).onkeydown=event=>{
        if(event.key==='Enter'&&!event.isComposing){event.preventDefault();fn();}
      };
    }
    function use(data,source,id){
      const result=C.run(data);
      session={data,source,id:id||result.parcels.find(p=>p.status==='held')?.id||result.parcels[0].id,result};
    }
    if(!session)use(C.demo(),'Synthetic example','PK-102');
    function jump(count){
      const data=session.data;
      session.result=C.run(data,count);
      if(count)session.id=data.events[count-1].parcel;
      desk();
    }
    function lookup(){
      const query=value('Lookup');
      const found=session.result.parcels.filter(p=>p.id===query||p.body===query);
      if(found.length!==1){
        disable('custAdd',true);
        if($('custRepair'))disable('custRepair',true);
        txt('custFeedback',found.length?'Ambiguous code. Choose the parcel from the manifest.':'Unknown code. Check the exact parcel or body ID.');
        $('custLookup').value='';$('custLookup').focus();
        return;
      }
      session.id=found[0].id;
      desk();$('custLookup').focus();
    }
    function facts(e){
      return [e.body,e.device,e.photo,e.grams&&num(e.grams)+' g',e.label,e.revision&&'v'+e.revision,
        e.route,e.after&&'after '+e.after].filter(Boolean).map(esc).join(' · ');
    }
    function observation(e,last){
      return '<tr'+(e.row===last?' style="background:var(--muted)"':'')+'><td>'+e.row+
        (e.delayed?'<br><span class="bad">Delayed</span>':'')+'</td><td>'+num(e.at)+'</td><td style="text-align:left">'+
        '<b>'+esc(e.id)+'</b> · '+names[e.type]+'<div class="fine">'+facts(e)+'</div></td>'+
        '<td style="text-align:left"><span class="'+(['held','conflict','blocked'].includes(e.action)?'bad':e.action==='accepted'?'good':'')+
        '">'+esc(e.action)+'</span><div class="fine">'+esc(e.detail)+'</div></td></tr>';
    }
    function desk(message='',start){
      const {data,source,id,result}=session,s=result.summary,total=data.events.length;
      const {parcel:p,events}=C.trace(result,id);
      const offset=start??Math.max(0,Math.floor((events.length-1)/perPage)*perPage);
      const shown=events.slice(offset,offset+perPage);
      const full=s.events===total,held=p.status==='held',demo=source==='Synthetic example';
      const canRepair=demo&&full&&id==='PK-102';
      const hint=p.locked?'Resolve the source conflict across all affected records. Local resets cannot clear this hold.':
        held?'Inspect the body, then reference '+esc(p.failure)+' from a different device. Repeat all checks with a revision above '+num(p.highestApplied)+'.':
        p.completedAt!==null?'Observed at '+num(p.completedAt)+' ms · '+num(Math.abs(p.due-p.completedAt))+' ms '+(p.status==='late'?'late':'to spare')+'.':
        'Next step · '+names[p.stage];
      dialog('Parcel custody',
        actions+'<b>'+source+' · '+count(s.parcels,'parcel')+'</b>'+button('Import','Load JSON')+
        button('JSON','Save full log')+button('CSV','Status CSV')+'</div>'+
        '<div class="scorecards"><div>Confirmed<b>'+num(s.confirmed)+'</b></div><div>Of those, late<b>'+num(s.late)+
        '</b></div><div>Pending<b>'+num(s.pending)+'</b></div><div>Unsafe · held<b class="bad">'+num(s.held)+'</b></div></div>'+
        '<div class="sub">'+num(s.onTime)+' on time · '+count(s.duplicates,'repeat')+' · '+count(s.conflicts,'conflict')+' · '+
        count(s.outOfOrder,'delayed row')+' · '+count(s.reworked,'reworked parcel')+'</div>'+
        '<p class="fine">Confirmation needs a capture, authorized route, applied label, independent read and correct outlet. Incomplete chains stay pending. Contradictions stop credit.</p>'+
        actions+alias('Lookup','Scan a parcel or body ID, then press Enter')+button('Find','Find','dark')+button('Queue','Manifest')+
        button('Add','Add observation')+'</div>'+
        '<div id="custFeedback" class="sub" role="status" aria-live="polite">'+esc(message)+'</div>'+
        '<div class="tip'+(held||p.status==='late'?' warn':'')+'" id="custDecision"><b>'+esc(p.id)+' · '+statuses[p.status]+
        '</b> &nbsp; '+esc(p.reason)+'<br>'+hint+'<br>Expected body '+esc(p.body)+' · Outlet '+esc(p.route)+
        ' · Due '+num(p.due)+' ms · Applied '+(p.revision?'v'+p.revision:'—')+'</div>'+
        (canRepair?actions+'<span class="sub">Try a new inspection, fresh evidence and label v2.</span>'+button('Repair','Simulate rework','dark')+'</div>':'')+
        (source==='Synthetic rework'?button('UndoDemo','Return to original example','link'):'')+
        '<h3>Evidence in observation order</h3>'+
        actions+number('custThrough','Through receipt '+num(s.events)+' of '+num(total),s.events,0,total)+button('Go','Go')+
        button('Prev','← Back')+button('Next','Step →')+button('Latest','Latest')+'</div>'+
        '<div class="fine">Step by receipt to inspect the affected parcel. Earlier observations can arrive late and change the decision.</div>'+
        (shown.length?'<div class="overflow"><table style="min-width:520px;table-layout:fixed"><thead><tr><th style="width:13%">Receipt</th>'+
          '<th style="width:17%">Time · ms</th><th style="text-align:left;width:34%">Event and observations</th>'+
          '<th style="text-align:left">Local check</th></tr></thead><tbody>'+shown.map(e=>observation(e,s.events)).join('')+'</tbody></table></div>':
          '<p>No observations for this parcel through this receipt.</p>')+
        (events.length>perPage?actions+button('Older','Earlier')+num(offset+1)+'–'+num(offset+shown.length)+' of '+num(events.length)+button('Newer','Later')+'</div>':'')+
        '<p class="fine">Local review only. A device ID cannot authenticate a scan. Save the full log before refreshing or replacing it. Status CSV reflects the selected receipt. Both exports contain identifiers.</p>',true);
      on('custFind',lookup);enter('Lookup',lookup);
      $('custLookup').oninput=()=>{
        disable('custAdd',true);
        if(canRepair)disable('custRepair',true);
      };
      on('custQueue',()=>queue());on('custImport',importer);
      on('custJSON',()=>download('custody.json',JSON.stringify(data,null,2)+'\n'));
      on('custCSV',()=>download('custody-through-'+s.events+'.csv',C.csv(result)));
      on('custAdd',()=>append(p));disable('custAdd',!full);
      if(canRepair)on('custRepair',()=>{
        use(C.correctionDemo(),'Synthetic rework','PK-102');
        desk('Six new observations added. The failed read remains in the history.');
      });
      if(source==='Synthetic rework')on('custUndoDemo',()=>{use(C.demo(),'Synthetic example','PK-102');desk();});
      const go=()=>attempt(()=>jump(numeric('custThrough')));
      on('custGo',go);enter('Through',go);
      on('custPrev',()=>jump(s.events-1));disable('custPrev',s.events===0);
      on('custNext',()=>jump(s.events+1));disable('custNext',full);
      on('custLatest',()=>jump(total));disable('custLatest',full);
      if(events.length>perPage){
        on('custOlder',()=>desk('',offset-perPage));disable('custOlder',!offset);
        on('custNewer',()=>desk('',offset+perPage));disable('custNewer',offset+shown.length===events.length);
      }
    }
    function queue(filter='all',start=0){
      const list=session.result.parcels.filter(p=>filter==='all'||p.status===filter);
      const rows=list.slice(start,start+perPage);
      dialog('Manifest',
        actions+'<label>Parcel status'+select('Filter',{all:'All parcels',...statuses},filter)+'</label>'+
        '<span class="sub">'+num(list.length)+' matching · Through receipt '+num(session.result.summary.events)+'</span>'+button('Back','Back to evidence')+'</div>'+
        (rows.length?'<div class="overflow"><table><thead><tr><th>Parcel</th><th>Body</th><th>Outlet</th><th>Status</th><th>Decision</th></tr></thead><tbody>'+
          rows.map((p,i)=>'<tr><td>'+button('Row'+i,esc(p.id),'link')+'</td><td>'+esc(p.body)+'</td><td>'+esc(p.route)+
            '</td><td>'+statuses[p.status]+'</td><td>'+esc(p.reason)+'</td></tr>').join('')+'</tbody></table></div>':'<p>No matching parcels.</p>')+
        actions+button('Earlier','Previous page')+(rows.length?num(start+1)+'–'+num(start+rows.length):'0')+button('Later','Next page')+'</div>',true);
      change('custFilter',()=>queue(value('Filter')));
      on('custEarlier',()=>queue(filter,start-perPage));disable('custEarlier',!start);
      on('custLater',()=>queue(filter,start+perPage));disable('custLater',start+rows.length===list.length);
      rows.forEach((p,i)=>on('custRow'+i,()=>{session.id=p.id;desk();}));
      on('custBack',()=>desk());
    }
    function importer(){
      const bytes=16000000;
      dialog('Load custody log',
        '<p>Use anonymous aliases for every identifier, including photos. Keep tracking numbers, names and addresses out. Include expected parcels and receipt-ordered observations in one JSON document.</p>'+
        '<div class="tip warn">A valid import or example replaces the entire local log. Save any changes first. Use the CLI for files above 16 MB.</div>'+
        '<label>Choose JSON to load immediately<input type="file" accept=".json,application/json" id="custFile"></label>'+
        '<label>Or paste JSON<textarea id="custPaste" style="height:21vh" spellcheck="false"></textarea></label>'+
        actions+button('Parse','Validate and replace','dark')+button('Sample','Load example')+button('Back','Cancel')+'</div>',true);
      const load=text=>{
        if(text.length>bytes||new TextEncoder().encode(text).length>bytes)throw Error('Use a JSON file up to 16 MB.');
        let data;
        try{data=JSON.parse(text);}catch{throw Error('Choose valid custody JSON.');}
        use(data,'Imported log');desk();
      };
      readFile('custFile',bytes,load);
      on('custParse',()=>attempt(()=>load(value('Paste'))));
      on('custSample',()=>{use(C.demo(),'Synthetic example','PK-102');desk();});
      on('custBack',()=>desk());
    }
    function append(p){
      const field=k=>maximum[k]?number('custScan'+k,labels[k],'',k==='at'?0:1,maximum[k]):alias('Scan'+k,labels[k]);
      const base=['id','body','device','at'];
      const initial=p.status==='held'&&!p.locked?'reset':p.status==='pending'?p.stage:'revoke';
      dialog('Add observation',
        '<p>Recording for <b>'+esc(p.id)+'</b>. Enter the observed values from an anonymous log. Use elapsed milliseconds from the same origin as the manifest. Press Enter after each scan to move to the next field.</p>'+
        '<div class="tip warn">A wrong read can suspend confirmation. This app cannot verify a physical scan. Submitting adds a permanent row to this local session.</div>'+
        '<label>Observation'+select('Type',names,initial)+'</label><div class="fields">'+base.map(field).join('')+
        '</div><div class="fields" id="custExtra"></div>'+
        '<div class="sub">Use 1–32 letters, digits, underscores or hyphens per code. Start with a letter or digit. No personal details.</div>'+
        actions+button('Submit','Record observation','dark')+button('Back','Cancel')+'</div>',true);
      function extra(){
        const keys=C.fields[value('Type')];
        html('custExtra',keys.map(field).join(''));
        const all=[...base,...keys];
        all.forEach((k,i)=>enter('Scan'+k,()=>$(i+1<all.length?'custScan'+all[i+1]:'custSubmit').focus()));
      }
      extra();change('custType',extra);
      on('custSubmit',()=>attempt(()=>{
        const type=value('Type'),row={type,parcel:p.id};
        for(const key of [...base,...C.fields[type]])row[key]=maximum[key]?numeric('custScan'+key):value('Scan'+key);
        const {data}=session;
        use({...data,events:[...data.events,row]},'Edited log',p.id);
        const receipt=session.result.summary.events;
        const event=C.trace(session.result,p.id).events.find(e=>e.row===receipt);
        desk('Receipt '+num(receipt)+' · '+event.action+' · '+event.detail);
      }));
      on('custBack',()=>desk());
    }
    desk();
  }
  root.ShiftCustodyUI=Object.freeze({open});
})(globalThis);
