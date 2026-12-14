/* A dispatch study belongs to one completed fulfillment run. */
(function(root){
  'use strict';
  const D=root.ShiftDispatch,studies=new WeakMap();
  const names={onTime:'On time',late:'Late',stranded:'Stranded',unfinished:'Unfinished',primary:'Primary',relief:'Relief',
    loaded:'Loaded',missedCutoff:'Missed cutoff',slots:'No space',short:'Stock short',packing:'Packing',picking:'Picking',
    waiting:'Waiting',packQueue:'Pack queue',held:'Held'};
  function open(api,warehouse){
    const {dialog,on,change,$,txt,html,disable,esc,opt,number,numeric,num,time,sign,download,attempt,readFile}=api;
    const initial=D.normalize(warehouse);
    const session=studies.get(warehouse)||{base:initial,plan:initial};
    studies.set(warehouse,session);
    const action=(id,label,css='')=>'<button id="'+id+'" class="'+css+'">'+label+'</button>';
    const buttons=s=>'<div class="line netActions">'+s+'</div>';
    const title=s=>'<span class="sub">'+s+'</span>';
    const table=(header,rows)=>'<div class="overflow"><table class="ledger"><thead><tr>'+
      header.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
    const clock=t=>t===null?'—':time(t)+'.'+String(t%1000).padStart(3,'0');
    const name=k=>k===null?'—':esc(names[k]||k);
    function apply(options){
      const next=D.normalize(warehouse,options);
      if(next.promiseMinutes!==session.plan.promiseMinutes)session.base=next;
      session.plan=next;home();
    }
    function settings(){
      const fields=[['depart','Departure · min',0,43200],['cutoff','Cutoff lead · min',0,43200],['capacity','Primary slots',1,100000],
        ['reliefDepart','Relief · min',0,43200],['reliefCapacity','Relief slots',0,100000],['minutes','Transit · min',1,43200],
        ['promiseMinutes','Promise extension · min',0,43200]];
      dialog('Dispatch plan','<p>Times start at the beginning of the shift. Both trips share a cutoff lead and transit time. Set relief slots to zero to disable the second trip.</p>'+
        '<div class="fields three">'+fields.map(([k,label,lo,hi])=>number('ds-'+k,label,session.plan[k],lo,hi)).join('')+'</div>'+
        '<div class="tip">The downstream deadline is each packing deadline plus the promise extension. Changing this extension starts a new comparison.</div>'+
        '<label>Fill fields from a saved plan<input type="file" id="dsImport" accept=".json,application/json"></label>'+
        buttons(action('dsBack','Back')+action('dsRun','Run dispatch','dark')),true);
      on('dsBack',home);
      on('dsRun',()=>attempt(()=>apply(Object.fromEntries(fields.map(([k])=>[k,numeric('ds-'+k)])))));
      readFile('dsImport',100000,s=>{
        const p=D.normalize(warehouse,JSON.parse(s));
        for(const [k] of fields)$('ds-'+k).value=p[k];
        txt('error','');
      });
    }
    function home(){
      const pair=D.compare(warehouse,session.base,session.plan);
      const {proposal:r,reference:ref}=pair,{plan:p,totals:t}=r;
      const changed=Object.keys(p).some(k=>p[k]!==ref.plan[k]);
      const rows=D.sweep(warehouse,p);
      const best=rows.reduce((a,b)=>b.onTime>a.onTime||b.onTime===a.onTime&&b.lost<a.lost?b:a,rows.find(x=>!x.change));
      const peak=Math.max(1,best.onTime);
      const tile=(label,n)=>'<div>'+label+'<b>'+num(n)+'</b></div>';
      const legRow=l=>'<tr><td>'+name(l.id)+'</td><td>'+time(l.closeMs)+'</td><td>'+time(l.departMs)+'</td><td>'+time(l.arrivalMs)+
        '</td><td>'+num(l.loaded)+' / '+num(l.capacity)+'<div class="bar"><i style="width:'+(100*l.loaded/l.capacity)+'%"></i></div></td><td>'+
        num(l.missedCutoff)+'</td><td>'+num(l.denied)+'</td></tr>';
      const bars=rows.map((x,i)=>'<button id="dsTry'+i+'" class="'+(x===best?'bestTime':'')+'" aria-label="Depart minute '+x.depart+
        ', '+x.onTime+' on time, '+x.gained+' gained and '+x.lost+' lost" title="'+num(x.stranded)+' stranded · '+num(x.gained)+' gained · '+num(x.lost)+' lost">'+
        '<b>'+num(x.onTime)+'</b><i style="height:'+Math.round(69*x.onTime/peak)+'px"></i><span>'+x.depart+'</span></button>').join('');
      const count=changed?'Reference '+num(ref.totals.onTime)+' on time · '+num(pair.gained)+' gained · '+num(pair.lost)+' lost · '+
        sign(t.onTime-ref.totals.onTime)+' net':'Reference · '+num(t.orders)+' orders · '+num(t.packed)+' packed by shift end';
      dialog('From packing to dispatch',buttons(title(esc(warehouse.config.name)+' · Whole shift')+
        action('dsEdit','Edit schedule','dark')+action('dsSave','Save plan')+action('dsCsv','Orders CSV'))+
        '<div class="scorecards">'+tile('On time',t.onTime)+tile('Late',t.late)+tile('Packed, stranded',t.stranded)+tile('Unfinished',t.unfinished)+'</div>'+
        buttons('<span class="fine" id="dsDelta">'+count+'</span>'+(changed?action('dsReset','Reset','link')+action('dsPin','Set as reference','link'):''))+
        '<h3>Departures</h3>'+table(['Trip','Closes','Departs','Arrives','Loaded / slots','Missed cutoff','No space'],r.legs.map(legRow))+
        '<p class="fine">Elapsed from shift start. Each packed order uses one slot. '+num(t.rolled)+' moved to relief. Promises end '+num(p.promiseMinutes)+
        ' min after each packing deadline. Arrival is at the next depot.</p>'+
        '<h3>How long should the first trip wait?</h3>'+
        '<div class="fine">Select a departure minute to preview on-time arrivals. The relief trip and packing times stay fixed.</div>'+
        '<div class="netBars">'+bars+'</div><div class="tip" id="dsPreview"></div>'+
        buttons(title('Green marks the highest on-time count tested.')+action('dsApply','Use departure','dark'))+
        '<h3>Order ledger</h3><div class="netChoice"><label>Filter<select id="dsFilter"></select></label>'+
        '<label>Find order ID<input id="dsOrder" maxlength="24" type="text"></label>'+action('dsFind','Find')+'</div>'+
        '<div id="dsRows"></div>'+buttons('<span class="fine" id="dsRange"></span>'+action('dsPrev','Previous')+action('dsNext','Next'))+
        '<p class="fine">Packing times come from the completed simulation, including its stock and staffing constraints. Dispatch assumes fixed transit and no extra sorting at the destination. Export only anonymous order IDs.</p>',true);
      on('dsEdit',settings);
      on('dsSave',()=>download('dispatch-plan.json',JSON.stringify(p,null,2)));
      on('dsCsv',()=>download('dispatch-orders.csv',D.csv(r)));
      if(changed){
        on('dsReset',()=>apply(session.base));
        on('dsPin',()=>{session.base=p;home();});
      }
      function choose(x){
        rows.forEach((row,i)=>$('dsTry'+i).setAttribute('aria-pressed',String(x===row)));
        txt('dsPreview','Depart minute '+x.depart+' · Cutoff '+x.close+' · '+num(x.onTime)+' on time · '+num(x.stranded)+
          ' stranded · '+num(x.gained)+' gained · '+num(x.lost)+' lost vs current plan');
        txt('dsApply',x.change?'Try '+sign(x.change)+' min':'Current plan');
        disable('dsApply',!x.change);
        on('dsApply',()=>apply({...p,depart:x.depart}));
      }
      rows.forEach((row,i)=>on('dsTry'+i,()=>choose(row)));
      choose(best);
      const gained=new Set(pair.gainedIds),lost=new Set(pair.lostIds);
      const options=[['all','All orders',()=>true],['lost','Lost on time',o=>lost.has(o.id)],['gained','Gained on time',o=>gained.has(o.id)],
        ['rolled','Moved to relief',o=>o.leg==='relief'],...['stranded','unfinished','late','onTime'].map(k=>[k,names[k],o=>o.status===k])];
      const filter=pair.lost?'lost':pair.gained?'gained':t.stranded?'stranded':t.unfinished?'unfinished':'all';
      html('dsFilter',options.map(([k,label,keep])=>opt(k,label+' · '+num(r.orders.filter(keep).length),filter)).join(''));
      $('dsFilter').value=filter;
      function render(start){
        const keep=options.find(([k])=>k===$('dsFilter').value)[2],query=$('dsOrder').value.trim();
        const matches=r.orders.filter(o=>keep(o)&&(!query||o.id===query));
        const page=matches.slice(start,start+25);
        const row=o=>'<tr><td>'+esc(o.id)+'<small>'+(lost.has(o.id)?'Lost':gained.has(o.id)?'Gained':'')+'</small></td>'+
          '<td>'+clock(o.ready)+'<small>'+name(o.warehouseStatus)+'</small></td><td>'+name(o.primary)+'</td><td>'+name(o.relief)+
          '</td><td>'+clock(o.arrival)+'</td><td>'+clock(o.promise)+'</td><td>'+name(o.status)+'</td></tr>';
        html('dsRows',table(['ID','Packed','Primary','Relief','Arrival','Promise','Result'],page.map(row)));
        txt('dsRange',matches.length?num(start+1)+'–'+num(start+page.length)+' of '+num(matches.length):'No matching orders.');
        disable('dsPrev',!start);disable('dsNext',start+page.length>=matches.length);
        on('dsPrev',()=>render(start-25));on('dsNext',()=>render(start+25));
      }
      change('dsFilter',()=>{$('dsOrder').value='';render(0);});
      on('dsFind',()=>{$('dsFilter').value='all';render(0);});
      render(0);
    }
    home();
  }
  root.ShiftDispatchUI=Object.freeze({open});
})(globalThis);
