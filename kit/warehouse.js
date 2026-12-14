// The renderer and the ledgers read the same timestamped work history.
// Edits run a new simulation and retain the previous inputs for undo.
(function(root){
  'use strict';
  const F=ShiftFulfillment,S=ShiftSlotting,R=ShiftRescue,W=ShiftWaves,Scene=ShiftPickScene;
  const states={future:'Not released',short:'Short stock',waiting:'Waiting for picker',picking:'Picking',packQueue:'Pack queue',packing:'Packing',onTime:'On time',late:'Late'};
  const events={release:'Released',short:'Stock unavailable',reserve:'Units reserved',dispatch:'Cart left depot',walk:'Walk',pick:'Pick',hold:'Pack area full',return:'Back at depot',queue:'Admitted to packing',pack:'Packing started',handoff:'Packed',cutoff:'Shift ended'};
  function create(api){
    const {dialog,close,on,change,$,txt,html,show,disable,press,esc,opt,number,btn,num,time,span,pct,sign,numeric,download,attempt,readFile}=api;
    const scene=Scene.create($('pickWorld'));
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sample='Synthetic example',start=F.demo(),history=[];
    let result=F.run(start),c=result.config,now=1525500,source=sample,seen=false,play=!reduced,last=null;
    let routes=true,labels=true,retro=false,worker=null,sku=null,snap,first;
    const grid=(rows)=>'<div class="scorecards">'+rows.map(([k,v])=>'<div>'+esc(k)+'<b>'+esc(v)+'</b></div>').join('')+'</div>';
    const table=(heads,rows)=>'<div class="overflow"><table class="ledger"><thead><tr>'+heads.map(k=>'<th>'+esc(k)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
    const link=(id,label)=>'<button id="'+id+'" class="link">'+esc(label)+'</button>';
    const save=(name,d)=>download(name+'.json',JSON.stringify(d,null,2));
    const moment=t=>t==null?'—':time(t)+'.'+String(t%1000).padStart(3,'0');
    const duration=t=>t==null?'—':span(t);
    const units=n=>num(n)+' unit'+(n===1?'':'s');
    const late=o=>o.status==='late'||o.end===null&&o.due<=result.end;
    const reason=o=>o.shortages.length?'Short at release · '+o.shortages.map(x=>x.sku+' × '+x.missing).join(', '):
      o.pickStart===null?'No cart dispatched':o.packReady===null?'Still with picker':o.packStart===null?'Awaiting packer':'Released '+time(o.at)+' · due '+time(o.due);
    function setup(){
      c=result.config;
      first=R.first(result);
      txt('whTitle',c.name);txt('whSub',num(c.orders.length)+' orders · '+num(result.summary.units)+' units · '+c.width+' × '+c.depth+' m · '+c.pickers+' pickers · '+c.packers+' packers');
      txt('whSource',source+' · Planning simulation · Local to this browser');
      show('whUndo',history.length>0);
      $('whTime').max=result.end;txt('whEnd',time(result.end));
      html('whPeople',Array.from({length:c.pickers},(_,i)=>'<button class="station" id="whP'+(i+1)+'"><span class="num" style="--lane:'+Scene.color(i+1)+'">'+(i+1)+'</span><span class="stitle" id="whDoing'+(i+1)+'"></span><span class="stat" id="whTask'+(i+1)+'"></span></button>').join(''));
      for(let i=1;i<=c.pickers;i++)on('whP'+i,()=>focus(i));
      const s=result.summary;
      txt('whPercent',(100*s.onTime/s.orders).toFixed(1)+'%');txt('whTotal',num(s.onTime)+' of '+num(s.orders)+' orders');
      $('whOK').style.width=(100*s.onTime/s.orders)+'%';$('whLate').style.width=(100*s.late/s.orders)+'%';
      txt('whLine',num(s.late)+' late · '+num(s.unfinished)+' unfinished · '+num(Math.round(s.metres))+' m walked');
      txt('whMissTitle',first?'First missed deadline · '+first.id:'No deadlines missed by shift end');
      txt('whMissText',first?time(first.due)+' · '+reason(first):s.unfinished?num(s.unfinished)+' still open · Check future deadlines':'Inspect all '+num(s.orders)+' order histories');
      $('whMiss').classList.toggle('clear',!first);
      txt('whTry',R.receipt(result,first)>=0?'Test earlier stock':'Test a change');
    }
    function focus(i){
      worker=i===worker?null:i;sku=null;
      if(!worker)return look();
      scene.focus(worker);draw();
    }
    function look(top=false){
      worker=sku=null;
      top?scene.top():scene.reset();press('whHome',!top);press('whTop',top);draw();
    }
    function choose(item){
      if(item.sku)bin(item.sku);
      else if(item.worker)focus(item.worker);
    }
    function draw(){
      if(!seen)return;
      snap=F.snapshot(result,now);
      scene.draw(result,now,{routes,labels,worker,sku,snapshot:snap,onPick:choose});
      const s=snap.summary;
      txt('whReleased',num(s.orders));txt('whPicking',num(s.picking));txt('whPacking',num(s.packQueue+s.packing));txt('whPacked',num(s.handed));
      txt('whQueue',num(s.waiting)+' waiting · '+num(s.short)+' short stock');
      txt('whHeld',s.held?num(s.held)+' held at pack':num(s.packQueue)+' in pack queue');
      txt('whClock',time(now));$('whTime').value=now;$('whTime').setAttribute('aria-valuetext',time(now));
      txt('whPlay',now===result.end?'Restart':play?'Ⅱ  Pause':'▶  Run');
      txt('whBadge',now===result.end?'Complete':play?'Running':'Paused');
      $('whBadge').classList.toggle('off',!play);
      for(const id of ['whStep','whNext','whFinish'])disable(id,now===result.end);
      for(const p of snap.pickers){
        const i=p.worker,t=p.task;
        const what=!t?'Idle':t.type==='walk'?'Walking · batch '+t.batch:t.type==='pick'?'Pick '+t.sku+' × '+t.units:t.type==='hold'?'Waiting for pack space':'On break';
        txt('whDoing'+i,what);txt('whTask'+i,t?.ids?.length?(t.ids.length===1?t.ids[0]:t.ids.length+' orders'):'—');press('whP'+i,worker===i);
      }
      const b=sku&&snap.bins.find(x=>x.sku===sku);
      txt('whHint',b?b.sku+' · '+num(b.available)+' available · '+num(b.reserved)+' reserved':worker?'Picker '+worker+' selected · Fit to return':$('whTop').getAttribute('aria-pressed')==='true'?'Drag to pan · Select a shelf or picker':'Drag to rotate · Select a shelf or picker');
    }
    function seek(at,resume=false){
      now=Math.min(result.end,Math.max(0,Math.round(at)));play=resume&&now<result.end;
      last=null;draw();
    }
    function changeRun(next,description,at=now){
      const nextRun=F.run(next);
      history.push({c,source,now});if(history.length>5)history.shift();
      result=nextRun;source=description;now=Math.min(at,result.end);
      play=false;last=null;close();setup();look();
    }
    on('whUndo',()=>{
      const old=history.pop();if(!old)return;
      result=F.run(old.c);source=old.source;now=old.now;play=false;last=null;setup();look();
    });
    function frame(t){
      requestAnimationFrame(frame);
      if(!seen||!play||document.hidden||$('modal').open){last=null;return;}
      if(last===null){last=t;return;}
      if(t-last<(c.orders.length>3000?145:40))return;
      now=Math.min(result.end,now+Math.round(Math.min(300,t-last)*Number($('whSpeed').value)));
      last=t;if(now===result.end)play=false;draw();
    }
    on('whPlay',()=>seek(now===result.end?0:now,!play));
    on('whReset',()=>seek(0));on('whStep',()=>seek(now+60000));on('whNext',()=>seek(now+900000));on('whFinish',()=>seek(result.end));
    $('whTime').oninput=()=>seek(numeric('whTime'));change('whTime',$('whTime').oninput);
    on('whHome',()=>look());on('whResetView',()=>look());on('whTop',()=>look(true));
    on('whPlus',()=>scene.zoom(1.22));on('whMinus',()=>scene.zoom(1/1.22));
    on('whRoutes',()=>{press('whRoutes',routes=!routes);draw();});
    on('whLabels',()=>{press('whLabels',labels=!labels);draw();});
    on('whPixel',()=>{press('whPixel',retro=!retro);scene.retro(retro);});
    window.addEventListener('resize',()=>{if(seen)draw();});
    function detail(){
      const s=result.summary;
      dialog('Shift forecast',grid([['Packed on time',num(s.onTime)],['Late',num(s.late)],['Still open',num(s.unfinished)],['Of those, due',num(s.overdue)]])+
        table(['Measure','At shift end'],[
          ['Units packed',num(s.unitsShipped)+' / '+num(s.units)],['Units received / rejected',num(s.unitsReceived)+' / '+num(s.unitsRejected)],
          ['Orders short at release / still short',num(s.shortAtRelease)+' / '+num(s.short)],['Batches',num(s.batches)],
          ['Walking distance',num(Math.round(s.metres))+' m'],['Picker / packer activity',pct(s.pickerUtilization)+' / '+pct(s.packerUtilization)],
          ['Total picker time blocked by packing',span(s.pickerHoldMs)],['Peak waiting for packing',num(s.peakPackQueue)],
          ['Mean / 95th percentile time to pack',duration(s.meanFlowMs)+' / '+duration(s.p95Ms)]
        ])+'<p class="fine">Flow time covers packed orders only. A deadline here means packed and ready for a carrier. Departures are a separate calculation. Activity excludes breaks and time blocked.</p>'+
        btn('whLateList','Inspect missed deadlines','dark')+btn('whExport','Export all order outcomes · CSV'),true);
      on('whLateList',()=>orders('miss'));on('whExport',outcomes);
    }
    const outcomes=()=>download('order-outcomes.csv',F.csv(result));
    function orders(filter='all',query='',page=0){
      dialog('Orders & stock','<div class="line netSub"><button id="whToStock">View inventory</button><button id="whToCsv">Export outcomes</button></div>'+
        '<div class="netChoice"><label>Find order or SKU<input id="whSearch" type="search" value="'+esc(query)+'" placeholder="Order ID or SKU"></label><label>At shift end<select id="whFilter">'+
        [['all','All orders'],['miss','Missed deadlines'],['short','Short at release'],['unfinished','Unfinished'],['onTime','On time']].map(([k,v])=>opt(k,v,filter)).join('')+'</select></label></div><div id="whRows"></div>',true);
      on('whToStock',()=>stock());on('whToCsv',outcomes);
      function rows(){
        const q=query.toUpperCase();
        const data=result.orders.filter(o=>(o.id.toUpperCase().includes(q)||o.lines.some(l=>l.sku.toUpperCase().includes(q)))&&
          (filter==='all'||(filter==='miss'?late(o):filter==='short'?o.shortages.length:filter==='unfinished'?o.end===null:o.status==='onTime')));
        if(filter==='miss')data.sort((a,b)=>a.due-b.due);
        const set=data.slice(page*10,page*10+10);
        html('whRows',table(['Order','Units','Released','Due','Packed','Outcome'],set.map((o,i)=>[link('whRow'+i,o.id+' ↗'),num(o.units),time(o.at),time(o.due),o.end===null?'—':time(o.end),'<span class="'+(late(o)?'bad':o.end!==null?'good':'')+'">'+states[o.status]+'</span>']))+
          '<div class="line"><button id="whPrev">Previous</button><span class="sub">'+(set.length?(page*10+1)+'–'+(page*10+set.length)+' of '+num(data.length):'No matching orders')+'</span><button id="whMore">Next</button></div>');
        set.forEach((o,i)=>on('whRow'+i,()=>trace(o.id,()=>orders(filter,query,page))));
        disable('whPrev',page===0);disable('whMore',10*(page+1)>=data.length);
        on('whPrev',()=>{page--;rows();});on('whMore',()=>{page++;rows();});
      }
      $('whSearch').oninput=()=>{query=$('whSearch').value.trim();page=0;rows();};
      change('whFilter',()=>{filter=$('whFilter').value;page=0;rows();});rows();
    }
    function trace(id,back=()=>orders('miss')){
      const {order:o,events:list}=F.trace(result,id),short=R.receipt(result,o)>=0;
      const state=o.end===null?(o.due<=result.end?'Overdue at cutoff':'Open at cutoff'):o.end>o.due?span(o.end-o.due)+' late':span(o.due-o.end)+' early';
      const detail=e=>e.type==='pick'?e.sku+' · '+e.orderUnits+' of '+e.batchUnits+' for this order':
        e.type==='walk'?Number(e.metres.toFixed(2))+' m':e.picker?'Picker '+e.picker+' · Batch '+e.batch:e.packer?'Packer '+e.packer:e.type==='short'?reason(o):e.status?states[e.status]:'';
      dialog('Order '+esc(o.id),'<div class="line netSub">'+link('whTraceBack','← Orders')+link('whTraceJson','Save trace ↗')+'</div>'+
        grid([['Units',o.units],['Due',time(o.due)],['Packed',o.end===null?'—':time(o.end)],['Outcome',state]])+
        '<p>'+o.lines.map((l,i)=>link('whItem'+i,l.sku+' × '+l.units)).join(' &nbsp; ')+'</p>'+
        (o.shortages.length?'<div class="tip warn">'+reason(o)+'. '+(o.reservedAt===null?'Stock was never reserved.':'The order waited '+span(o.reservedAt-o.at)+' for stock.')+'</div>':'')+
        '<div class="line netSub"><button id="whWatch">Show on floor</button>'+(short?'<button class="orange" id="whFixStock">Test earlier stock ↗</button>':'')+'</div>'+
        '<h3>Work history</h3><p class="fine">Select a time to inspect the floor at that instant. Walking and picking include work shared with the rest of this cart.</p>'+
        table(['Elapsed','Event','Details','Duration'],list.map((e,i)=>[link('whAt'+i,moment(e.at)),events[e.type],detail(e),e.until==null?'—':duration(e.until-e.at)])),true);
      on('whTraceBack',back);on('whTraceJson',()=>save('order-trace',{order:o,events:list}));
      function watch(at){
        close();worker=null;sku=null;seek(at);
        if(o.pickStart!==null&&at>=o.pickStart&&(o.packReady===null||at<o.packReady))focus(o.picker);
        else look();
      }
      on('whWatch',()=>watch(o.pickStart??o.at));list.forEach((e,i)=>on('whAt'+i,()=>watch(e.at)));
      o.lines.forEach((l,i)=>on('whItem'+i,()=>bin(l.sku)));
      if(short)on('whFixStock',()=>rescue(o));
    }
    function stock(){
      const data=snap.bins;
      const sum=k=>num(data.reduce((n,b)=>n+b[k],0));
      dialog('Inventory at '+time(now),'<div class="line netSub">'+link('whToOrders','← Orders')+link('whExportStock','Opening stock CSV')+'</div>'+
        grid([['Available',sum('available')],['Reserved',sum('reserved')],['Off shelf',sum('inProcess')],['Packed',sum('shipped')]])+
        '<p class="fine">Opening stock + accepted receipts = available + reserved + off shelf awaiting packing + packed. Select a SKU to edit its bin or bring a receipt forward.</p>'+
        table(['SKU','Opening','Accepted','Rejected','Available','Reserved','Off shelf','Packed'],data.map((b,i)=>[link('whBin'+i,b.sku+' ↗'),...[b.initial,b.received,b.rejected,b.available,b.reserved,b.inProcess,b.shipped].map(num)])),true);
      data.forEach((b,i)=>on('whBin'+i,()=>bin(b.sku)));on('whToOrders',()=>orders());
      on('whExportStock',()=>download('opening-stock.csv',W.stock(c)));
    }
    function bin(code){
      const b=snap.bins.find(x=>x.sku===code);
      const receipts=c.receipts.map((r,i)=>({...r,i})).filter(x=>x.sku===code);
      const demand=c.orders.reduce((n,o)=>n+(o.lines.find(l=>l.sku===code)?.units||0),0);
      dialog('Bin '+code+' · '+time(now),'<div class="line netSub">'+link('whToBins','← All inventory')+link('whLocate','Show on floor ↗')+'</div>'+
        grid([['Available',num(b.available)],['Reserved',num(b.reserved)],['Picked',num(b.picked)],['Full shift demand',num(demand)]])+
        '<h3>Location and stock</h3><div class="fields">'+
        number('whX','Column · starts at 0',b.x,0,c.width-1)+number('whY','Row · starts at 0',b.y,0,c.depth-1)+
        number('whInitial','Opening units',b.initial,0,10000000)+number('whCap','Capacity',b.capacity,1,10000000)+'</div>'+
        (receipts.length?'<h3>Planned receipts</h3><p class="fine">Use zero units to remove a receipt. For more than 50 arrivals, use the JSON editor for the remaining rows.</p>'+receipts.slice(0,50).map(r=>'<div class="fields">'+
          number('whReceipt'+r.i,'Arrival · minute',r.at/60000,0,c.minutes,'any')+number('whQty'+r.i,'Units',r.units,0,10000000)+'</div>').join(''):'')+
        '<h3>Additional receipt</h3><div class="fields">'+number('whAddMin','Minute',0,0,c.minutes,'any')+number('whAddQty','Units · 0 to skip',0,0,10000000)+'</div>'+
        btn('whChangeBin','Compare with current shift','dark'),true);
      on('whToBins',stock);on('whLocate',()=>{close();worker=null;sku=code;draw();scene.focusSku(code);});
      on('whChangeBin',()=>attempt(()=>{
        const next=structuredClone(c);
        Object.assign(next.bins.find(x=>x.sku===code),{x:numeric('whX'),y:numeric('whY'),stock:numeric('whInitial'),capacity:numeric('whCap')});
        for(const r of receipts.slice(0,50))Object.assign(next.receipts[r.i],{at:Math.round(numeric('whReceipt'+r.i)*60000),units:numeric('whQty'+r.i)});
        next.receipts=next.receipts.filter(r=>r.units!==0);
        if(numeric('whAddQty'))next.receipts.push({sku:code,at:Math.round(numeric('whAddMin')*60000),units:numeric('whAddQty')});
        compare(next,'Bin '+code,()=>bin(code));
      }));
    }
    function settings(){
      const fields=[['pickers','Pickers',1,32],['packers','Packers',1,32],['batch','Orders per cart',1,16],['cartUnits','Units per cart',1,10000],
        ['speed','Walking speed · m/s',.1,5,.1],['pickSeconds','Pick · seconds per unit',.1,3600,.1],['packSeconds','Pack · seconds per order',.1,3600,.1],['packCapacity','Pack spaces incl. active',1,10000],
        ['width','Width · m',4,64],['depth','Depth · m',4,64]];
      dialog('Shift settings','<p>Run a comparison on all '+num(c.orders.length)+' orders. Smaller packing areas can hold up loaded carts. Each order must fit in one cart.</p>'+
        '<div class="fields">'+fields.map(([k,n,a,b,s])=>number('wh-'+k,n,c[k],a,b,s)).join('')+
        number('wh-dx','Depot column',c.depot.x,0,63)+number('wh-dy','Depot row',c.depot.y,0,63)+'</div>'+
        '<p class="fine">The clock runs for '+c.minutes+' minutes. '+c.breaks.length+' breaks and '+c.receipts.length+' receipts are scheduled. Use the project editor for schedules, barriers and order lines.</p>'+
        btn('whCompare','Compare shift','dark')+btn('whEditFull','Edit project JSON'),true);
      on('whEditFull',editor);
      on('whCompare',()=>attempt(()=>{
        const next={...c,depot:{x:numeric('wh-dx'),y:numeric('wh-dy')}};
        for(const [k] of fields)next[k]=numeric('wh-'+k);
        compare(next,'Shift settings',settings);
      }));
    }
    function comparison(a,b,p){
      const fmt=(v,k)=>v==null?'—':k==='p95Ms'||k==='pickerHoldMs'?span(v):num(Math.round(v*100)/100);
      const keys=[['onTime','On time'],['late','Late'],['unfinished','Unfinished'],['unitsShipped','Packed units'],['unitsRejected','Rejected units'],['metres','Walking · m'],['p95Ms','95th percentile flow time'],['peakPackQueue','Peak pack queue'],['pickerHoldMs','Picker time blocked']];
      if('estimatedCost' in a)keys.push(['estimatedCost','Misses + moves · cost'],['walkValue','Walking time · value']);
      return grid([['On time',num(a.onTime)+' → '+num(b.onTime)],['Newly on time',num(p.gained.length)],['New misses',num(p.lost.length)],['Walking · m',sign(Math.round(b.metres-a.metres))]])+
        table(['Measure','Current','Proposal'],keys.map(([k,v])=>[v,fmt(a[k],k),fmt(b[k],k)]))+
        (p.worst?'<p>Largest slowdown among orders completed in both shifts · <b>'+esc(p.worst.id)+'</b> took '+span(p.worst.delayMs)+' longer.</p>':'')+
        (p.lost.length?'<div class="tip warn">Previously on time · '+p.lost.slice(0,20).map(esc).join(', ')+(p.lost.length>20?' and '+(p.lost.length-20)+' more':'')+'</div>':'');
    }
    function compare(candidate,title,back){
      const next=F.run(candidate),p=R.paired(result,next);
      dialog(title+' · same orders','<p>Team size '+(c.pickers+c.packers)+' → '+(next.config.pickers+next.config.packers)+' people. Deadlines and order quantities stay fixed.</p>'+
        comparison(result.summary,next.summary,p)+'<div class="line netActions"><button id="whBack">Back</button><button id="whPair">Save comparison</button><button id="whAdopt" class="dark">Use proposal</button></div>',true);
      on('whBack',back);on('whAdopt',()=>changeRun(next.config,'Edited simulation'));
      on('whPair',()=>save('shift-comparison',{reference:c,proposal:next.config,...p}));
    }
    function compute(title,iter,done){
      dialog(title,'<p id="whProgress" role="status">Preparing the reference shift…</p><div class="bar"><i id="whBar"></i></div><p>Close to cancel. Your current floor stays unchanged.</p>');
      const token=$('whProgress');
      function step(){
        if(!$('modal').open||$('whProgress')!==token)return;
        attempt(()=>{
          const x=iter.next();
          if(x.done){done(x.value);return;}
          const s=x.value;
          txt('whProgress',s.done+' of '+s.total+' · '+s.label);
          $('whBar').style.width=pct(s.done/s.total);setTimeout(step,0);
        });
      }
      setTimeout(step,0);
    }
    function rescue(o){
      compute('Testing earlier replenishment',R.steps(c,o.id),s=>{
        const x=s.receipt,b=s.best,mins=Number(((x.at-b.at)/60000).toFixed(2));
        const heading=mins?'Bring '+x.sku+' forward by '+mins+' min':'Keep the current receipt';
        const nearby=s.trials.filter(t=>t.at>b.at).at(-1);
        dialog(heading,'<p>Order <b>'+o.id+'</b> started short. Its proposed outcome is <b>'+states[b.targetStatus]+'</b>. The test moves the same '+units(x.units)+' from '+time(x.at)+' to '+time(b.at)+'. Staffing, carts and demand stay fixed.</p>'+
          '<div class="tip">'+s.trials.length+' schedules tested · '+s.gained.length+' gained · '+s.lost.length+' lost. '+(nearby?'At '+time(nearby.at)+', '+num(nearby.onTime)+' orders would finish on time. ':'')+'Check whether the supplier or replenishment team can meet this time.</div>'+
          comparison(s.reference,s.proposal,s)+
          '<div class="line netActions"><button id="whRescueTrace">Order '+o.id+'</button><button id="whRescueCsv">Trials CSV</button><button id="whRescueApply" class="dark">Use proposed time</button></div>'+
          btn('whCrossCheck','Test this receipt on other shifts')+
          '<details><summary>All tested times and selection rule</summary><p>Start at the planned time and test up to 30 minutes earlier in one-minute steps, ending at zero if needed. Keep the most on-time orders, breaking ties with the latest receipt. Exclude any plan losing an on-time order, packing fewer units, increasing unfinished orders or rejecting more units. This is a retrospective test on one shift.</p>'+
          table(['Receipt','On time','Lost','Rejected units',o.id],s.trials.map(t=>[time(t.at),num(t.onTime),num(t.lost),num(t.unitsRejected),states[t.targetStatus]]))+'</details>',true);
        on('whCrossCheck',()=>deliveryFiles(o.id));
        on('whRescueTrace',()=>trace(o.id));on('whRescueCsv',()=>download('receipt-trials.csv',R.csv(s)));
        disable('whRescueApply',!mins);on('whRescueApply',()=>changeRun(s.project,'Replenishment trial',b.at));
      });
    }
    function study(){
      const defaults={limit:18,maxBatch:8,maxSwaps:3,missCost:0,swapCost:0,hourly:0};
      const same=JSON.stringify(c)===JSON.stringify(F.normalize(start));
      let second=same?F.demo(1703):null;
      dialog('Optimize the picking layout','<p>Rank batches and bin swaps on this shift. Lock the first choice, then check it on a second shift with different orders. The same people, floor, equipment and breaks apply to both plans.</p>'+
        '<div class="tip" id="whDay">'+(same?'Two synthetic days ready · 270 orders per shift.':'Select a second fulfillment project with different orders and matching floor settings.')+'</div>'+
        '<label>Second shift · project JSON<input type="file" id="whDayFile" accept=".json"></label>'+
        '<div class="fields">'+number('wh-limit','Alternative designs',18,1,64)+number('wh-maxBatch','Max orders per batch',8,1,16)+number('wh-maxSwaps','Max bin swaps',3,0,16)+
        number('wh-hourly','Hourly walking value',0,0,1000000,.01)+number('wh-missCost','Cost per missed deadline',0,0,1000000,.01)+number('wh-swapCost','Cost per bin swap',0,0,1000000,.01)+'</div>'+
        '<p class="fine">Use one currency throughout. Costs are for reporting. The search prioritizes on-time orders. Walking value is separate from missed deadlines and moving costs.</p>'+
        btn('whRunStudy','Compare on day two','dark')+btn('whSampleStudy','Run the two-day example')+btn('whStudyDays','Test one layout over 30 synthetic shifts'),true);
      disable('whRunStudy',!second);
      readFile('whDayFile',16000000,s=>{
        second=null;disable('whRunStudy',true);
        second=F.normalize(JSON.parse(s));txt('whDay',second.name+' · '+num(second.orders.length)+' evaluation orders');
        txt('error','');disable('whRunStudy',false);
      });
      const dayReader=$('whDayFile').onchange;
      $('whDayFile').onchange=async()=>{
        second=null;disable('whRunStudy',true);txt('whDay','Select a valid second shift to continue.');
        await dayReader();
      };
      on('whRunStudy',()=>attempt(()=>compute('Checking a second shift',S.steps(c,second,Object.fromEntries(Object.keys(defaults).map(k=>[k,numeric('wh-'+k)]))),studyReport)));
      on('whSampleStudy',sampleStudy);on('whStudyDays',manyDays);
    }
    function sampleStudy(){compute('Checking a second shift',S.demoSteps(),studyReport);}
    function studyReport(s,day=0,back=null){
      const remarks=s.flags.length?s.flags.map(esc).join(' · '):s.changed?'Inspect the order results before changing a real floor.':'The current design won on the training shift.';
      const swaps=s.action.swaps.map(x=>[esc(x.a)+' ↔ '+esc(x.b),x.from.join(', '),x.to.join(', ')]);
      dialog((day?'Shift '+day:'Day two')+' · '+({tradeoff:'Tradeoff found',keep:'Keep current design',review:'Review the proposal'}[s.decision]),
        '<p><b>'+esc(s.label)+'</b> · '+s.ranking.length+' designs on day one · '+s.proposal.people+' people · '+num(s.proposal.orders)+ ' separate orders in this evaluation.</p>'+
        '<div class="tip '+(s.flags.length?'warn':'')+'">'+remarks+'</div>'+
        comparison(s.reference,s.proposal,s)+
        '<div class="line netActions"><button id="whStudyCsv">Order changes CSV</button><button id="whRef">Open reference</button><button id="whAlt" class="dark">Open proposed layout</button></div>'+
        (back?btn('whStudyDays','← All 30 shifts'):btn('whStudyDays','Test the example across 30 synthetic shifts'))+
        (swaps.length?'<h3>Swap these bins</h3>'+table(['Products','Location A','Location B'],swaps):'')+
        '<details><summary>Day one ranking</summary>'+table(['Design','On time','Walked','Packed'],s.ranking.map(row=>[esc(row.label),num(row.onTime),num(Math.round(row.metres))+' m',num(row.handed)]))+'</details>',true);
      on('whStudyDays',back||manyDays);
      on('whStudyCsv',()=>download('layout-orders.csv',S.csv(s)));
      on('whRef',()=>changeRun(s.holdout,'Evaluation shift',0));on('whAlt',()=>changeRun(s.project,'Evaluation proposal',0));
    }
    function deliveryDemo(){
      const days=Array.from({length:30},(_,i)=>F.demo(1703+i));
      runDelivery(F.demo(1702),days,{},true);
    }
    function runDelivery(training,days,params,demo){
      const T=ShiftReceiptStudy,D=ShiftDispatch;
      compute('Checking packing and arrival deadlines',T.steps(training,days,params),s=>{
        const worst=s.shifts.slice().sort((a,b)=>(a.gained-a.lost)-(b.gained-b.lost)||b.lost-a.lost)[0];
        const train=F.run(training),index=R.receipt(train,train.orders.find(o=>o.id===s.id));
        const where=demo?'Synthetic example':'Imported shifts';
        const dayCount=days.length;
        function showStudy(){
          dialog('Does earlier stock protect deliveries?',
            '<p>'+where+' · '+dayCount+' evaluation '+(dayCount===1?'shift':'shifts')+'. One training shift selected the receipt time for '+esc(s.sku)+'. Each pair uses the same orders, vehicles and deadlines.</p>'+
            grid([['Orders checked',num(s.orders)],['Newly on time',num(s.gained)],['New misses',num(s.lost)],['Net on time',sign(s.gained-s.lost)]])+
            table(['Measure',time(s.previous),time(s.at)],[['Packed on time',num(s.before.packed),num(s.after.packed)],['Arrived on time',num(s.before.onTime),num(s.after.onTime)],['Packed without transport',num(s.before.stranded),num(s.after.stranded)]])+
            '<div class="tip '+(s.lost?'warn':'')+'">'+s.shifts.filter(d=>d.lost).length+' of '+dayCount+' shifts lost at least one previously on-time arrival. '+s.worse+' of '+dayCount+' finished with fewer on-time arrivals overall.</div>'+
            '<div class="line netActions"><button id="whDWatch" class="dark">Inspect shift '+worst.day+' · '+sign(worst.gained-worst.lost)+' arrivals</button><button id="whDDaily">Daily CSV</button><button id="whDInputs">Use my shifts</button></div>'+
            '<h3>On-time arrivals</h3>'+table(['Shift','Orders','Before','After','Gained','Lost','Net'],s.shifts.map(t=>[link('whD'+t.day,'Shift '+t.day+' ↗'),num(t.orders),num(t.before.onTime),num(t.after.onTime),t.gained,'<span class="'+(t.lost?'bad':'')+'">'+t.lost+'</span>',sign(t.gained-t.lost)])),true);
          on('whDDaily',()=>download('arrival-comparison.csv',T.csv(s)));on('whDInputs',()=>deliveryFiles());
          on('whDWatch',()=>inspect(worst));
          for(const t of s.shifts)on('whD'+t.day,()=>inspect(t));
        }
        function inspect(row){
          const day=days[row.day-1],a=F.run(day),b=F.run(R.move(day,index,s.at));
          const before=D.run(a,s.plan).orders,after=D.run(b,s.plan).orders;
          const diffs=before.map((o,i)=>[o,after[i]]).filter(([x,y])=>(x.status==='onTime')!==(y.status==='onTime'))
            .sort((a,b)=>Number(b[0].status==='onTime')-Number(a[0].status==='onTime'));
          const arrival=o=>o.arrival===null?(o.ready===null?'Unfinished':'Stranded'):moment(o.arrival);
          const cause=o=>o.leg==='primary'?'First trip':o.ready===null?'Unfinished':o.relief==='slots'?'Relief full':o.primary==='slots'?'First trip full':o.leg==='relief'?'Missed first cutoff':'No departure';
          dialog('Shift '+row.day+' · delivery changes',
            '<div class="line netActions">'+link('whDBack','← All shifts')+link('whDSave','Save paired records ↗')+'</div>'+
            '<p>'+row.gained+' gained · '+row.lost+' lost. First loading closes at '+time((s.plan.depart-s.plan.cutoff)*60000)+'. The receipt moves from '+time(s.previous)+' to '+time(s.at)+'.</p>'+
            (diffs.length?table(['Order','Packed before','Packed after','Arrival before','Arrival after','Due','After change'],diffs.slice(0,100).map(([x,y])=>[
              '<b class="'+(x.status==='onTime'?'bad':'good')+'">'+esc(x.id)+'</b>',moment(x.ready),moment(y.ready),arrival(x),arrival(y),moment(x.promise),cause(y)])):'<div class="tip">No arrival changed its on-time status.</div>')+
            '<p class="fine">Showing up to 100 changed outcomes, losses first. Download the full comparison to inspect all orders. Opening a floor loads its warehouse settings. This study’s transport plan is included in the download.</p>'+
            '<div class="line netActions"><button id="whDBase">Open original floor</button><button id="whDNew" class="dark">Open proposed floor</button></div>',true);
          on('whDSave',()=>save('paired-shift-'+row.day,{plan:s.plan,original:a.config,proposed:b.config,before,after}));
          on('whDBack',showStudy);
          on('whDBase',()=>changeRun(a.config,where+' · original '+row.day,s.previous));
          on('whDNew',()=>changeRun(b.config,where+' · proposed '+row.day,s.at));
        }
        showStudy();
      });
    }
    function deliveryFiles(id){
      const target=id?result.orders.find(o=>o.id===id):first;
      const p=ShiftDispatch.normalize(result);
      const fields=[['depart','First departure · min'],['cutoff','Cutoff lead · min'],['capacity','First trip slots'],['minutes','Travel · min'],['reliefDepart','Relief departure · min'],['reliefCapacity','Relief slots · 0 to disable'],['promiseMinutes','Minutes after packing due']];
      dialog('Test a receipt on other shifts','<p>The current floor is your training shift. Select a training order that was short at release and has a later receipt. The proposed time is chosen from this shift alone.</p>'+
        '<label>Training order ID<input id="whDId" maxlength="24" value="'+esc(target?.id||'')+'"></label>'+
        '<label class="gap">1–32 other fulfillment projects · JSON<input type="file" id="whDFiles" accept=".json" multiple></label>'+
        '<p class="fine">Use different orders and matching layout, breaks, receipts and shift settings. Opening stock may vary. Each file starts fresh. The trip plan below stays fixed across all shifts.</p>'+
        '<div class="fields">'+fields.map(([k,name])=>number('whD-'+k,name,p[k],0,100000)).join('')+number('whDFlex','Earlier by up to · min',30,1,120)+'</div>'+
        btn('whDRun','Test packing and delivery','dark')+btn('whDExample','Run 30 synthetic shifts'),true);
      on('whDExample',deliveryDemo);
      const token=$('whDRun');
      on('whDRun',async()=>{
        token.disabled=true;
        try{
          const files=Array.from($('whDFiles').files);
          if(!files.length||files.length>32||files.reduce((n,f)=>n+f.size,0)>32000000)
            throw Error('Choose 1–32 projects totaling at most 32 MB.');
          const options={id:$('whDId').value.trim(),minutes:numeric('whDFlex'),plan:Object.fromEntries(fields.map(([k])=>[k,numeric('whD-'+k)]))};
          const days=[];
          for(const f of files){
            const raw=await f.text();
            if(!$('modal').open||$('whDRun')!==token)return;
            days.push(F.normalize(JSON.parse(raw)));
          }
          runDelivery(c,days,options,false);
        }catch(e){if(token===$('whDRun'))txt('error',e.message);}
        finally{token.disabled=false;}
      });
    }
    function manyDays(){
      const training=F.demo(1702),days=Array.from({length:30},(_,i)=>F.demo(1703+i));
      compute('Testing one layout for 30 shifts',S.seriesSteps(training,days),s=>{
        const longest=Math.max(1,...s.shifts.map(t=>Math.abs(t.delta.onTime)));
        const percent=(100-100*s.proposal.metres/s.reference.metres).toFixed(1);
        function overview(){
          dialog('One layout, 30 new shifts',
            '<p>'+esc(s.label)+'. The search used one synthetic training day. The same five people then processed the same orders in each pair of simulated shifts. Each day starts with fresh stock.</p>'+
            grid([['Orders tested',num(s.reference.orders)],['Newly on time',num(s.gained)],['New misses',num(s.lost)],['Walking saved',percent+'%']])+
            '<h3>Change in on-time orders by shift</h3><div class="whBars">'+
            s.shifts.map(t=>{
              const v=t.delta.onTime,sz=Math.abs(v)*41/longest;
              return '<button id="whDay'+t.day+'" aria-label="Shift '+t.day+', change '+sign(v)+' orders"><span>'+sign(v)+'</span><i style="height:'+Math.max(2,sz)+'px;top:'+(62-(v>0?sz:0))+'px;background:'+(v>0?'#008474':v<0?'#e4652e':'#9aafba')+'"></i><span>'+t.day+'</span></button>';
            }).join('')+'</div>'+
            '<div class="tip warn">'+s.wins+' better · '+s.ties+' unchanged · '+s.losses+' worse. The 95th percentile of order time increased on '+s.shifts.filter(x=>x.delta.p95Ms>0).length+' shifts. Select a bar to see that day’s orders.</div>'+
            '<div class="line netActions"><button class="dark" id="whWorst">Inspect shift '+s.worstDay.day+' · '+sign(s.worstDay.deltaOnTime)+' orders</button><button id="whManyCsv">Daily results CSV</button></div>'+
            table(['30-shift total','Current','Proposed'],[['On time',num(s.reference.onTime),num(s.proposal.onTime)],['Walking · m',num(s.reference.metres),num(s.proposal.metres)],['Packed units',num(s.reference.unitsShipped),num(s.proposal.unitsShipped)]])+
            '<p class="fine">Generated orders from seeds 1703–1732. Training used seed 1702. Compare different order histories with the series API or load a second shift in Optimize layout.</p>',true);
          function inspect(day){
            // Recompute the detailed ledger only for the selected pair, with
            // identical training inputs. Refuse any change to the locked plan.
            const pair=S.run(training,days[day-1]);
            if(JSON.stringify(pair.action)!==JSON.stringify(s.action))throw Error('The chosen layout changed.');
            studyReport(pair,day,overview);
          }
          s.shifts.forEach(t=>on('whDay'+t.day,()=>attempt(()=>inspect(t.day))));
          on('whWorst',()=>attempt(()=>inspect(s.worstDay.day)));
          on('whManyCsv',()=>download('layout-shifts.csv',['day,seed,orders,on_time_before,on_time_after,gained,lost,m_before,m_after,p95_ms_before,p95_ms_after',
            ...s.shifts.map(t=>[t.day,1702+t.day,t.reference.orders,t.reference.onTime,t.proposal.onTime,t.gained,t.lost,t.reference.metres,t.proposal.metres,t.reference.p95Ms,t.proposal.p95Ms].join(','))].join('\n')+'\n'));
        }
        overview();
      });
    }
    function actuals(){
      dialog('Check against actual packing times',
        '<p>Use independent scan records for the exact orders in this shift. Include one row per order, including verified unfinished work. A blank timestamp means confirmed unfinished at closing. Never substitute blanks for missing evidence.</p>'+
        '<pre>id,packed_ms\nO001,107644\nO002,</pre>'+
        '<p>Use elapsed milliseconds from opening. The example download contains the model’s predictions. Replace them with independent observations before judging accuracy.</p>'+
        btn('whTemplate','Download simulated times · CSV')+
        '<label class="gap">Observed pack completions · CSV<input id="whObserved" type="file" accept=".csv"></label>');
      on('whTemplate',()=>download('simulated-times.csv',ShiftActuals.template(result)));
      readFile('whObserved',1500000,data=>{
        const out=ShiftActuals.compare(result,data),s=out.summary;
        const disagreements=out.rows.filter(r=>r.disagree||(r.modeled===null)!==(r.observed===null));
        dialog('Predicted and observed orders',grid([['Orders',num(s.orders)],['Deadline mismatches',num(s.disagreements)],['Completion mismatches',num(s.completionDisagreements)],['Mean absolute error',duration(s.maeMs)]])+
          (s.exact===s.bothPacked&&s.completionDisagreements===0?'<div class="tip warn">Every recorded outcome matches the model. Check that the observations came from an independent source.</div>':'')+
          table(['Outcome','Orders'],[['Model on time',s.modelOnTime],['Observed on time',s.observedOnTime],['Predicted on time, actually missed',s.falsePositive],['Predicted miss, actually on time',s.falseNegative],['Unscored deadlines',s.unscored],['Only model packed',s.modelOnly],['Only observed packed',s.observedOnly]])+
          '<p>Among '+num(s.bothPacked)+' orders packed in both records, median absolute error was '+duration(s.p50Ms)+' and the 95th percentile was '+duration(s.p95Ms)+'. Mean bias (predicted minus observed) · '+(s.biasMs==null?'—':sign(Math.round(s.biasMs))+' ms')+'.</p>'+
          (disagreements.length?'<h3>First '+Math.min(20,disagreements.length)+' mismatches</h3>'+table(['Order','Predicted','Observed'],disagreements.slice(0,20).map(r=>[esc(r.id),moment(r.modeled),moment(r.observed)])):'')+
          btn('whActualsOut','Export every matched order · CSV','dark'),true);
        on('whActualsOut',()=>download('prediction-check.csv',ShiftActuals.csv(out)));
      });
    }
    on('whValidate',actuals);
    function files(){
      dialog('Fulfillment files','<p>Save before leaving. Changes live in this tab. Use anonymous order IDs and keep exported rows private.</p>'+
        '<label>Open fulfillment project · JSON<input type="file" id="whRead" accept=".json"></label>'+
        btn('whSave','Save fulfillment project · JSON','dark')+btn('whDownload','Order outcomes · CSV')+btn('whWaves','Import order lines and stock · CSV')+btn('whCheck','Check observed packing times')+btn('whJson','Edit project JSON')+
        btn('whDemo','Load example shift')+'<p class="fine">Use Parcel floor to open older floor projects. Network, Cargo and Scan audit have separate files.</p>');
      readFile('whRead',16000000,s=>changeRun(JSON.parse(s),'Imported simulation',0));
      on('whSave',()=>save('fulfillment',c));on('whDownload',outcomes);on('whWaves',importRows);on('whCheck',actuals);on('whJson',editor);
      on('whDemo',()=>changeRun(start,sample,1525500));
    }
    function editor(){
      dialog('Edit fulfillment project','<p>Times for releases, receipts, breaks and deadlines are elapsed milliseconds. Coordinates start at zero. Only validated changes replace this shift.</p><label>Project JSON<textarea id="whCode" spellcheck="false"></textarea></label>'+
        btn('whReadCode','Validate and open','dark'),true);
      $('whCode').value=JSON.stringify(c,null,2);
      on('whReadCode',()=>attempt(()=>changeRun(JSON.parse($('whCode').value),'Edited simulation',0)));
    }
    function importRows(){
      let ordersFile,stockFile;
      dialog('Import order lines and stock','<p>Download the current files as templates. Use anonymous IDs, elapsed milliseconds and an existing bin for each SKU. An order may span several rows. Keep the release time and deadline identical across its rows.</p>'+
        '<label>Replace all order lines · id,at_ms,due_ms,sku,units<input type="file" id="whOrderIn" accept=".csv"></label>'+link('whOrderOut','Download current order lines ↗')+
        '<label class="gap">Update opening quantities · sku,stock<input type="file" id="whStockIn" accept=".csv"></label>'+link('whStockOut','Download opening stock ↗')+
        '<p>Upload either file or both. Existing receipts, breaks, floor and unlisted stock stay in place.</p>'+btn('whImportRows','Review import','dark'));
      on('whOrderOut',()=>download('order-lines.csv',W.orders(c)));on('whStockOut',()=>download('opening-stock.csv',W.stock(c)));
      const pending=new Set(),invalid=new Set(),button=$('whImportRows');
      const reader=(id,size,set)=>{
        readFile(id,size,s=>{set(s);invalid.delete(id);if(!invalid.size)txt('error','');});
        const field=$(id),handler=field.onchange;
        let version=0;
        field.onchange=async()=>{
          const revision=++version;
          set(undefined);pending.add(id);button.disabled=true;
          if(field.files?.[0])invalid.add(id);else invalid.delete(id);
          await handler();
          if(revision!==version||$('whImportRows')!==button)return;
          pending.delete(id);button.disabled=Boolean(pending.size||invalid.size);
        };
      };
      reader('whOrderIn',6000000,s=>ordersFile=s);reader('whStockIn',64000,s=>stockFile=s);
      on('whImportRows',()=>attempt(()=>{
        const next=F.run(W.read(c,ordersFile,stockFile));
        dialog('Review import',grid([['Orders',num(next.summary.orders)],['Units',num(next.summary.units)],['On time',num(next.summary.onTime)],['Unfinished',num(next.summary.unfinished)]])+
          '<p>These are projections for the selected input rows. Opening this shift resets the clock.</p>'+btn('whLoadRows','Open imported shift','dark'),true);
        on('whLoadRows',()=>changeRun(next.config,'CSV simulation',0));
      }));
    }
    on('whGuide',()=>dialog('From shelf to delivery',
      '<h3>1 · Inspect the work</h3><p>Pause or drag the clock. Select a picker to follow a cart. Select any bin to inspect reserved stock, adjust its coordinates, or schedule a receipt. Fit shows the whole room again.</p>'+
      '<h3>2 · Start with the first miss</h3><p>Open the missed deadline below the forecast. Jump to any event or test an earlier receipt. Preview the orders gained and lost, then try the proposed time. Undo restores the prior project.</p>'+
      '<h3>3 · Test the whole trip</h3><p>Plan departures uses each order’s actual simulated packing time. Check for orders that miss a departure or arrive late. Network and Cargo use separate sample manifests for multi-hub and vehicle studies.</p>'+
      '<h3>4 · Use your data</h3><p>Open / save downloads the project, order lines or stock. Edit the example or load a second day in Optimize layout. Save your files before closing this tab.</p>'+
      '<h3>Scope</h3><p>Pickers follow timed routes around obstacles and bins. Carts and packing space are limited. Workers can pass each other, receipts arrive directly at bins and handling times are assumptions. The scene illustrates activity, without collision or ergonomic validation. Test predictions against independent site records.</p>'));
    on('whLicense',()=>{
      dialog('Developer tools','<p>Warehouse cases run offline from the same code as the command line.</p><pre>node kit/cli.js fulfillment @demo\nnode kit/cli.js rescue @demo --project | node kit/cli.js dispatch -\nnode kit/cli.js slotting @demo</pre><h3>License</h3><pre id="whLegal"></pre>');
      txt('whLegal',$('notice').textContent.trim());
    });
    on('whDetail',detail);on('whOrders',()=>orders());on('whStock',stock);on('whFiles',files);
    on('whSeries',manyDays);
    on('whDelivery',deliveryDemo);
    on('whSetup',settings);on('whStudy',study);on('whSample',sampleStudy);
    on('whMiss',()=>first?trace(first.id):orders());
    on('whTry',()=>R.receipt(result,first)>=0?rescue(first):settings());
    on('whDispatch',()=>attempt(()=>ShiftDispatchUI.open(api,result)));
    for(const [id,other] of [['whCargo','cargoTab'],['whScale','scaleStudy']])on(id,()=>$(other).click());
    setup();requestAnimationFrame(frame);
    return {visible(value){seen=value;last=null;if(seen)draw();}};
  }
  root.ShiftWarehouse=Object.freeze({create});
})(globalThis);
