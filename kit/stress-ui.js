/* Interactive delay scenarios. The only change sent back to the network
 * editor is the selected departure offset, never a trial inbound delay. */
(function(root){
  'use strict';
  const styles=`<style>
  .stressSetup{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:12px 0 8px}
  .stressSetup label{flex:1 1 170px}.stressSetup label+label{flex:1.35 1 217px}
  #stressResults .line{flex-wrap:wrap}
  .stressSummary{margin:14px 0 12px;background:#eaf5f1;border-radius:11px;padding:12px 14px}
  .stressSummary strong{font-size:17px;letter-spacing:-.4px;color:#005c50}
  .stressSummary .fine{margin-top:5px;color:#24554b}
  #stressMatrix{margin:6px 0;overflow:auto;padding:2px}
  #stressMatrix table{border-spacing:3px;border-collapse:separate;table-layout:fixed;margin:0}
  #stressMatrix td,#stressMatrix th{padding:0;border:0;text-align:center;vertical-align:middle;white-space:nowrap}
  #stressMatrix th{line-height:1.3;font-size:12px;font-weight:650}
  #stressMatrix th:first-child{position:sticky;left:0;background:white;text-align:left;padding-left:3px;z-index:1}
  #stressMatrix thead th{padding:4px 0}
  #stressMatrix th small{display:block;font-size:10px;font-weight:450}
  #stressMatrix th.pick{background:#173747;color:white;border-radius:7px}
  #stressMatrix th.live{border-left:3px solid #008373;color:#006d60}
  #stressMatrix td button{width:100%;height:31px;border:0;padding:0;font-weight:620;letter-spacing:-.02em;border-radius:5px}
  #stressMatrix td button:hover{box-shadow:0 0 0 2px #6f8998}
  #stressMatrix td button[aria-pressed=true]{box-shadow:inset 0 0 0 2px white,0 0 0 2px #142e3e}
  #stressMatrix tfoot td,#stressMatrix tfoot th{padding:6px 0;font-size:12px;font-weight:660}
  #stressMatrix tfoot td{background:#eef3f1;border-radius:5px}
  #stressMatrix tfoot td.pick{background:#173747;color:white}
  #stressPreview{border-top:1px solid var(--line);margin-top:10px;padding-top:11px}
  #stressPreview b{font-size:15px;letter-spacing:-.025em}
  #stressPreview .fine{margin-top:4px}
  #stressPreview>div{flex:1 1 390px}
  #stressLegend{gap:5px;justify-content:flex-start;font-size:11px;margin-top:5px}
  #stressLegend span{padding:3px 6px;border-radius:4px;font-weight:550}
  #stressProgress{margin-top:19px}
  </style>`;

  function open(api,data,legId='Early',back,adopt){
    const {dialog,on,change,$,txt,html,disable,esc,opt,num,sign,download,attempt}=api;
    const S=root.ShiftStress;
    const ids=S.pairs(data).filter(p=>p.connection===legId).map(p=>p.upstream);
    const trip=id=>data.legs.find(t=>t.id===id);
    const outbound=trip(legId),hub=data.hubs.find(h=>h.id===outbound?.from);
    const button=(id,title,cls='')=>'<button class="'+cls+'" id="'+id+'">'+title+'</button>';
    if(!ids.length){
      dialog('Delay stress test','<p>Choose a connection with an active inbound trip and time to reschedule.</p>'+
        button('stressBack','Back to network'),true);
      on('stressBack',back);
      return;
    }
    const inbound=ids.includes('West')?'West':ids[0];
    const epoch=Date.parse(data.start);
    const date=extra=>new Intl.DateTimeFormat('en-GB',{timeZone:hub.zone,hourCycle:'h23',
      hour:'2-digit',minute:'2-digit',...extra});
    const day=date({month:'short',day:'2-digit'}),clock=date({});
    const local=(minutes,short=false)=>(short?clock:day).format(new Date(epoch+minutes*60000));
    const leaves=delta=>outbound.depart+delta+outbound.delay;
    const presets=id=>[...new Set([0,30,45,60,75,90,105,trip(id).delay])].sort((a,b)=>a-b).join(', ');
    const options=ids.map(id=>opt(id,id+' · '+trip(id).from+' → '+trip(id).to,inbound)).join('');
    dialog('Delay stress test',styles+
      '<div class="line netActions"><span class="sub">'+esc(legId)+' · '+esc(hub.name)+' → '+esc(outbound.to)+
      ' · Current departure '+local(leaves(0))+' · '+esc(hub.zone)+'</span>'+button('stressBack','Back to network')+'</div>'+
      '<div class="stressSetup"><label>Inbound trip<select id="stressInbound">'+options+'</select></label>'+
      '<label>Inbound delays · minutes<input type="text" id="stressDelays" value="'+presets(inbound)+'"></label>'+
      button('stressRun','Test delays','orange')+'</div>'+
      '<div class="fine">Enter 2–12 different delays, separated by commas. Each replaces the inbound delay for one test row. Parcel arrivals and deadlines stay fixed.</div>'+
      '<div id="stressResults"></div>',true);
    let generation=0;
    function clear(){
      generation++;
      disable('stressRun',false);
      disable('stressInbound',false);
      disable('stressDelays',false);
      txt('error','');
      html('stressResults','');
    }
    on('stressBack',()=>{generation++;back();});
    change('stressInbound',()=>{
      clear();
      $('stressDelays').value=presets($('stressInbound').value);
    });
    $('stressDelays').oninput=clear;
    change('stressDelays',clear);
    function run(){
      clear();
      const parts=$('stressDelays').value.split(',');
      if(parts.length<2||parts.length>12||parts.some(s=>!/^\d+$/.test(s.trim())))
        throw Error('Enter 2–12 whole-minute delays separated by commas.');
      const id=$('stressInbound').value;
      const it=S.steps(data,id,legId,parts.map(Number));
      const counter=generation;
      html('stressResults','<div class="line" id="stressProgress"><span id="stressDone" role="status"></span>'+
        button('stressCancel','Cancel')+'</div><div class="bar"><i id="stressBar" style="width:0"></i></div>');
      const marker=$('stressProgress');
      on('stressCancel',clear);
      disable('stressRun',true);
      disable('stressInbound',true);
      disable('stressDelays',true);
      txt('stressDone','Preparing the first scenario…');
      function step(){
        if(generation!==counter||!$('modal').open||$('stressProgress')!==marker)return;
        try{
          const packet=it.next(),v=packet.value;
          if(packet.done){clear();render(v,trip(id));return;}
          txt('stressDone',num(v.done)+' of '+num(v.total)+' scenarios · '+v.delay+' min inbound delay · departure +'+v.change+' min');
          $('stressBar').style.width=100*v.done/v.total+'%';
          setTimeout(step,0);
        }catch(e){clear();txt('error',e.message);}
      }
      setTimeout(step,0);
    }
    on('stressRun',()=>attempt(run));
    attempt(run);

    function render(r,up){
      const {matrix,changes,delays,ranking,best,baseline,offered}=r;
      const bestColumn=changes.indexOf(best.change),current=delays.indexOf(up.delay);
      const preserved=ranking.find(t=>t.lost===0);
      const worst=r.rows.reduce((a,b)=>a.onTime<=b.onTime?a:b);
      const penalty=r.rows.reduce((a,b)=>a.net<=b.net?a:b);
      let column=bestColumn,row=current<0?delays.indexOf(worst.delay):current,delta=false;
      const offset=x=>x?'+'+x+' min':'Current time';
      const recommendation=best.change?'Move '+esc(legId)+' '+best.change+' min later':'Keep the current departure';
      const warning=penalty.net<0?' At '+penalty.delay+' min of inbound delay, the change costs '+num(-penalty.net)+' on-time handoffs.':
        ' No tested delay lowers the on-time total.';
      const alternative=best.lost?'<div class="fine">'+(preserved.change?
        'Moving '+preserved.change+' min later keeps every previously on-time parcel on time across these cases. Minimum '+num(preserved.worst)+'. '+
          button('stressPreserve','Inspect +'+preserved.change+' min','link'):
        'Every later departure loses at least one previously on-time parcel in a tested case.')+'</div>':'';
      const header='<div class="stressSummary"><div class="line"><strong>'+recommendation+'</strong>'+
        '<b>'+num(baseline.worst)+' → '+num(best.worst)+' worst case</b></div>'+
        '<div class="fine">This departure has the most on-time handoffs in its worst tested case ('+worst.delay+' min late).'+warning+'</div>'+alternative+'</div>';
      html('stressResults',header+
        '<div class="line"><div><b>Final handoffs by deadline</b><div class="fine">'+num(offered)+' originals per case · '+esc(legId)+' departure in '+esc(hub.zone)+'</div></div>'+
        '<div class="line seg">'+button('stressCount','On time')+button('stressDelta','Net change')+'</div></div>'+
        '<div id="stressMatrix" tabindex="0" role="region" aria-label="Delays and departure times"></div>'+
        '<div class="line" id="stressLegend"></div>'+
        '<div id="stressPreview" class="line" aria-live="polite"></div>'+
        '<div class="line netActions" style="margin-top:10px">'+button('stressBest','View recommended departure','link')+
        button('stressCSV','Export matrix CSV')+'</div>'+
        '<div class="fine" style="margin-top:7px">Each cell is a complete simulation. The bottom row shows each departure’s lowest on-time count. The recommendation maximizes that count. Ties favor fewer lost promises, then more on-time handoffs in total, then less rescheduling. Scenarios have no assigned likelihood.</div>');
      const tone=[['#f7cfb7','#793411'],['#fce8cd','#79481c'],['#edf1ef','#334b54'],['#bde6d9','#104f49'],['#087566','#fff']];
      const swatch=i=>'background:'+tone[i][0]+';color:'+tone[i][1];
      const level=t=>{
        const pct=(delta?t.net:t.onTime)*100/offered;
        if(delta)return pct<=-10?0:pct<0?1:pct===0?2:pct<10?3:4;
        return pct<50?0:pct<70?1:pct<85?2:pct<95?3:4;
      };
      const cell=(i,j)=>'stressCell'+i+'_'+j;
      function select(i,j){
        $(cell(row,column)).setAttribute('aria-pressed','false');
        row=i;column=j;
        $(cell(i,j)).setAttribute('aria-pressed','true');
        const t=matrix[i][j],delay=delays[i],c=t.change;
        const landing=local(up.depart+delay+up.minutes),cutoff=local(outbound.depart+c-outbound.cutoff);
        html('stressPreview','<div><b>'+num(t.onTime)+' on time · '+sign(t.net)+' net</b>'+
          '<div class="fine">'+num(t.gained)+' gained · '+num(t.lost)+' lost vs the current departure at the same delay.</div>'+
          '<div class="fine">'+esc(up.id)+' reaches '+esc(hub.id)+' '+landing+' ('+delay+' min late). '+esc(legId)+
          ' closes '+cutoff+' and leaves '+local(leaves(c))+'.</div>'+
          '<div class="fine">Applying keeps '+esc(up.id)+' at its original '+up.delay+' min delay.</div></div>'+
          button('stressApply',c?'Apply +'+c+' min':'Current schedule','dark'));
        disable('stressApply',!c);
        on('stressApply',()=>attempt(()=>adopt(c)));
      }
      function draw(){
        $('stressCount').setAttribute('aria-pressed',String(!delta));
        $('stressDelta').setAttribute('aria-pressed',String(delta));
        const cols=changes.map((c,j)=>'<th scope="col"'+(j===bestColumn?' class="pick"':'')+'>'+
          (c?'+'+c:'Now')+'<small>'+local(leaves(c),true)+'</small></th>').join('');
        const cells=matrix.map((line,i)=>'<tr><th scope="row"'+(i===current?' class="live"':'')+'>'+delays[i]+' min'+
          (i===current?'<small>Current</small>':'')+'</th>'+line.map((t,j)=>{
            const tip=delays[i]+' min inbound delay · '+offset(t.change)+' · '+local(leaves(t.change))+' · '+num(t.onTime)+' on time · '+
              num(t.gained)+' gained · '+num(t.lost)+' lost';
            return '<td><button id="'+cell(i,j)+'" style="'+swatch(level(t))+'" aria-pressed="false" title="'+esc(tip)+
              '" aria-label="'+esc(tip)+'">'+(delta?sign(t.net):num(t.onTime))+'</button></td>';
          }).join('')+'</tr>').join('');
        const footer=changes.map((c,j)=>'<td'+(j===bestColumn?' class="pick"':'')+'>'+num(ranking.find(t=>t.change===c).worst)+'</td>').join('');
        html('stressMatrix','<table aria-label="Inbound delay by departure change in minutes" style="min-width:'+(92+62*changes.length)+'px">'+
          '<thead><tr><th scope="col" style="width:76px">Delay ↓<small>Depart →</small></th>'+cols+'</tr></thead>'+
          '<tbody>'+cells+'</tbody><tfoot><tr><th scope="row">Min. on time</th>'+footer+'</tr></tfoot></table>');
        const legend=delta?['≤ −10%','Loss < 10%','Even','Gain < 10%','≥ +10%']:['< 50%','50–70%','70–85%','85–95%','≥ 95%'];
        html('stressLegend','<b>'+(delta?'Net share of originals':'On-time share')+'</b>'+
          legend.map((a,i)=>'<span style="'+swatch(i)+'">'+esc(a)+'</span>').join(''));
        matrix.forEach((line,i)=>line.forEach((_,j)=>on(cell(i,j),()=>select(i,j))));
        select(row,column);
      }
      on('stressCount',()=>{delta=false;draw();});
      on('stressDelta',()=>{delta=true;draw();});
      on('stressBest',()=>select(current<0?delays.indexOf(worst.delay):current,bestColumn));
      if(best.lost&&preserved.change)on('stressPreserve',()=>select(row,changes.indexOf(preserved.change)));
      on('stressCSV',()=>download('network-delay-matrix.csv',S.csv(r)));
      draw();
    }
  }
  root.ShiftStressUI=Object.freeze({open});
})(globalThis);
