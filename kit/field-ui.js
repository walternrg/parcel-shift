/* Local observation import and held-out validation. No file is uploaded. */
(function(root) {
  'use strict';

  function open(api,config,demo=false) {
    const {dialog,close,on,change,$,txt,html,disable,esc,opt,number,num,time,sign,numeric,download,attempt,load} = api;
    const F=root.ShiftField;
    const button=(id,label,cls='')=>'<button id="'+id+'" class="'+cls+'">'+label+'</button>';
    const controls='class="actions line" style="flex-wrap:wrap"';
    const seconds=ms=>ms===null ? '—' : (ms/1000).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})+' s';
    const file=(id,label)=>'<label>'+label+'<input id="'+id+'" type="file" accept=".csv,text/csv"></label>';
    const clock=ms=>time(ms).slice(0,5);
    const range=bin=>clock(bin.startMs)+'–'+clock(bin.endMs);

    function setup() {
      const posts=config.stations.filter(s=>s.type==='process');
      const sample='arrival_s,kind,status,end_s\n0,regular,handoff,48.27\n15.5,flag,refuse,15.5\n45,heavy,unfinished,\n';
      dialog('Validate a shift',
        '<p>Compare simulated handoffs with a completed shift. The model uses each arrival time and parcel class. Only the comparison sees the recorded outcomes.</p>'+
        '<button class="template" id="fieldDemo"><span class="line"><b>Try two synthetic shifts ↗</b><span class="good">Parcel hub</span></span>'+
        '<span class="sub">Fit the outbound sorter on day one. See how closely it predicts 2,000 parcels on day two.</span></button>'+
        '<h3>Check your own shift</h3><div class="sub">'+esc(config.name)+' · '+num(config.minutes)+' min · Seed '+config.seed+' · Starts with an empty floor and no stops</div>'+
        '<div class="fields">'+file('fieldObserved','Shift to check · CSV')+number('fieldInterval','Chart interval · minutes',Math.min(15,config.minutes),1,1440)+'</div>'+
        (posts.length ? '<div class="fields"><label>Fit time per parcel<select id="fieldStation">'+
          opt('@none','Keep current settings','@none')+posts.map(s=>opt(s.id,s.name+' · '+s.seconds+' s','')).join('')+'</select></label>'+
          file('fieldTraining','Separate training shift · CSV')+'</div>' : '')+
        '<div '+controls+'>'+button('fieldRun','Check shift','dark')+button('fieldSample','Download sample CSV','link')+'</div>'+
        '<div class="sub" id="fieldProgress" role="status"></div>'+
        '<p class="fine">Use anonymous rows sorted by arrival. Times are seconds since shift start. An intake refusal ends immediately. Leave the end time blank for unfinished work. Files stay on this device.</p>'+
        '<pre>'+sample.trim()+'</pre>',true);
      on('fieldDemo',()=>attempt(example));
      on('fieldSample',()=>download('observations-example.csv',sample));
      const station=()=>posts.length && $('fieldStation').value!=='@none' ? $('fieldStation').value : '';
      function mode() {
        if (posts.length) disable('fieldTraining',!station());
        txt('fieldRun',station() ? 'Fit and check shift' : 'Check shift');
      }
      mode();
      if (posts.length) change('fieldStation',mode);
      for (const k of posts.length ? ['fieldObserved','fieldTraining'] : ['fieldObserved'])
        change(k,()=>txt('error',''));
      function selected(id,missing) {
        const f=$(id).files?.[0];
        if (!f) throw Error(missing);
        if (f.size>8000000) throw Error('Each CSV must be no larger than 8 MB.');
        return f;
      }
      on('fieldRun',async()=>{
        const node=$('fieldRun');
        const active=()=>$('modal').open && $('fieldRun')===node;
        const ids=['fieldRun','fieldInterval','fieldObserved','fieldDemo',...(posts.length ? ['fieldStation','fieldTraining']:[])];
        try {
          txt('error','');
          const intervalMinutes=numeric('fieldInterval');
          const id=station();
          const observed=selected('fieldObserved','Choose a CSV for the shift to check.');
          const training=id ? selected('fieldTraining','Choose a separate CSV for training.') : null;
          ids.forEach(k=>disable(k,true));
          txt('fieldRun',training ? 'Testing service times…' : 'Checking shift…');
          const [csv,train]=await Promise.all([observed.text(),training?.text()]);
          if (!active()) return;
          let fitted;
          if (training) {
            const iterator=F.calibrationSteps(config,train,csv,id,{intervalMinutes});
            while (active()) {
              const step=iterator.next();
              if (step.done) { fitted=step.value; break; }
              const status=step.value;
              txt('fieldProgress',status.stage==='fit' ?
                'Tested '+status.tested+' service time'+(status.tested===1?'':'s')+'. Close to cancel.' :
                status.stage==='baseline' ? 'Checking the original settings…' : 'Checking the fitted settings…');
              await new Promise(resolve=>setTimeout(resolve,0));
            }
            if (!active()) return;
          }
          result(config,csv,train,id,intervalMinutes,false,fitted);
        } catch(e) {
          if (!active()) return;
          ids.forEach(k=>disable(k,false));
          mode();
          txt('fieldProgress','');
          txt('error',e.message);
        }
      });
    }
    function example() {
      result(root.ShiftConfig.preset('parcel'),F.demo(),F.trainingDemo(),'sort',15,true);
    }

    // Plot one point per bin, at its centre for counts or its right edge for
    // cumulative totals. The range control also supports keyboard inspection.
    function chart(report,before) {
      const bins=report.intervals;
      const total=report.minutes*60000;
      const series=[
        {name:'Observed',color:'#00786d',key:'observed'},
        ...(before ? [{name:'Original',color:'#b65021',key:'original',dash:'6 4'}] : []),
        {name:before ? 'Fitted' : 'Predicted',color:'#244f9a',key:'predicted',dash:before?'3 3':'7 4'}
      ];
      const initial=before?.peakDrift || report.peakDrift;
      const index=initial ? Math.floor(initial.startMs/(report.intervalMinutes*60000)) : bins.length-1;
      const small=matchMedia('(max-width: 600px)').matches;
      const w=small?380:760, h=small?165:178, left=54, right=w-12, top=13, base=h-27;
      let cumulative=false;
      const colors=series.map(s=>'<b style="white-space:nowrap;color:'+s.color+'"><span style="display:inline-block;width:17px;vertical-align:middle;border-top:3px '+(s.dash ? 'dashed' : 'solid')+' currentColor"></span> '+s.name+'</b>').join('　');
      html('fieldChart','<div class="line" style="flex-wrap:wrap;margin:12px 0 5px"><b>Handoffs</b>'+
        '<div class="line compact">'+button('fieldBins',report.intervalMinutes+' min')+button('fieldTotal','Cumulative')+'</div></div>'+
        '<div class="fine">'+colors+'</div><div id="fieldPlot"></div>'+
        '<input aria-label="Inspect a time interval" id="fieldCursor" type="range" min="0" max="'+(bins.length-1)+'" step="1" value="'+index+'" style="height:18px;margin:0;padding:0;accent-color:#00786d">'+
        '<div class="fine" id="fieldReadout" aria-live="polite"></div>');
      disable('fieldCursor',bins.length===1);
      function draw() {
        $('fieldBins').setAttribute('aria-pressed',String(!cumulative));
        $('fieldTotal').setAttribute('aria-pressed',String(cumulative));
        const i=Number($('fieldCursor').value);
        const suffix=cumulative?'Total':'';
        const value=(s,j)=>s.key==='original' ? before.intervals[j]['predicted'+suffix] : bins[j][s.key+suffix];
        let max=1;
        for (const s of series) for (let j=0;j<bins.length;j++) max=Math.max(max,value(s,j));
        const step=Math.ceil(max/4), scale=step*4;
        const x=ms=>left+(right-left)*ms/total;
        const center=b=>x(cumulative ? b.endMs : (b.endMs+b.startMs)/2);
        const y=v=>base-(base-top)*v/scale;
        const axis=(x,y,text,anchor)=>'<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" fill="#566971" font-size="12">'+text+'</text>';
        let plot='<svg viewBox="0 0 '+w+' '+h+'" style="display:block;width:100%" role="img" aria-label="Observed and predicted handoffs '+(cumulative?'through each interval':'within each interval')+' over '+report.minutes+' minutes">';
        for (let k=0;k<=4;k++) {
          const yy=y(k*step);
          plot+='<path d="M'+left+' '+yy+' H'+right+'" stroke="#dde7e4"/>'+axis(left-8,yy+4,num(k*step),'end');
        }
        const ticks=Math.min(small?2:4,report.minutes);
        for (let k=0;k<=ticks;k++) {
          const ms=Math.round(k*report.minutes/ticks)*60000;
          plot+=axis(x(ms),base+19,clock(ms),k===ticks?'end':k===0?'start':'middle');
        }
        plot+='<path stroke="#92a9b2" stroke-dasharray="3 3" d="M'+center(bins[i])+' '+top+' V'+base+'"/>';
        for (const s of series) {
          const points=bins.map((b,j)=>center(b).toFixed(2)+','+y(value(s,j)).toFixed(2)).join(' ');
          plot+='<polyline fill="none" stroke="'+s.color+'" stroke-width="2.5" stroke-linejoin="round"'+
            (s.dash?' stroke-dasharray="'+s.dash+'"':'')+' points="'+(cumulative ? left+','+base+' ' : '')+points+'"/>'+
            '<circle cx="'+center(bins[i])+'" cy="'+y(value(s,i))+'" r="4" stroke="white" stroke-width="1.5" fill="'+s.color+'"/>';
        }
        html('fieldPlot',plot+'</svg>');
        const at=cumulative ? 'Through '+clock(bins[i].endMs) : range(bins[i]);
        const readout=at+' · '+series.map(s=>s.name+' '+num(value(s,i))).join(' · ');
        txt('fieldReadout',readout);
        $('fieldCursor').setAttribute('aria-valuetext',readout);
      }
      on('fieldBins',()=>{cumulative=false;draw();});
      on('fieldTotal',()=>{cumulative=true;draw();});
      $('fieldCursor').oninput=draw;
      change('fieldCursor',draw);
      draw();
    }

    function result(c,csv,training,stationId,intervalMinutes,synthetic,fitted) {
      const fit=fitted || (stationId ? F.calibrate(c,training,csv,stationId,{intervalMinutes}) : null);
      const r=fit ? fit.holdout : F.validate(c,csv,{intervalMinutes});
      const before=fit?.baseline, m=r.matched;
      const card=(label,value)=>'<div>'+label+'<b>'+value+'</b></div>';
      const difference=r.predicted.handed-r.observed.handed;
      const heading=(synthetic ? 'Synthetic example · ' : 'Imported CSV · ')+esc(c.name)+' · '+num(r.volume)+' arrivals · '+num(r.minutes)+' min';
      const timing=fit ? esc(c.stations.find(s=>s.id===stationId).name)+' · '+fit.beforeSeconds+' → '+fit.afterSeconds+' s per parcel' : '';
      const decision=fit ? fit.improved ? 'Lower error on the separate shift' :
        m.score===before.matched.score ? 'No improvement on the separate shift' : 'Higher error on the separate shift' : '';
      const drift=r.firstDrift ? 'First gap in '+range(r.firstDrift)+'. Largest cumulative gap '+sign(r.peakDrift.deltaTotal)+' at '+clock(r.peakDrift.endMs)+'.' :
        'Cumulative handoffs agree at every interval boundary.';
      const row=(name,values)=>'<tr><td>'+esc(name)+'</td>'+values.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
      const summary=[r.observed,...(fit?[before.predicted]:[]),r.predicted];
      const label=fit?'Fitted':'Predicted';
      const count=(name,key)=>row(name,summary.map(x=>num(x[key])));
      const err=(name,fn)=>row(name,[...(fit?[fn(before)]:[]),fn(r)]);
      dialog(fit ? 'Check a fitted model' : 'Compare with observations',
        '<div class="line" style="flex-wrap:wrap"><span class="sub">'+heading+'</span>'+button('fieldAgain',synthetic?'Use my data':'Check another shift','link')+'</div>'+
        (fit ? '<div class="tip'+(fit.improved?'':' warn')+'"><b>'+decision+'</b> · '+timing+'<br>Mean absolute timing error changed from '+
          seconds(before.matched.maeMs)+' to '+seconds(m.maeMs)+' on '+num(before.matched.bothHanded)+' and '+num(m.bothHanded)+' paired handoffs.</div>' : '')+
        '<div class="scorecards">'+card('Observed handoffs',num(r.observed.handed))+card(label+' handoffs',num(r.predicted.handed))+
        card('Status mismatches',num(r.volume-m.sameStatus))+card('Mean absolute error',seconds(m.maeMs))+'</div>'+
        '<div id="fieldChart"></div>'+
        '<p class="fine">'+drift+' '+(difference===0 && m.sameStatus<r.volume ? 'Totals agree, but '+num(r.volume-m.sameStatus)+' parcels have a different outcome.' : '')+'</p>'+
        '<div '+controls+'>'+(fit?button('fieldApply','Edit fitted floor',fit.improved?'dark':''):'')+button('fieldReplay','Load arrivals as draft',fit?'':'dark')+
        button('fieldExport','Export report')+'</div>'+
        '<p class="fine">Loading arrivals adds anonymous times and classes to the '+(fit?'fitted':'current')+' draft. The report contains aggregate results only.</p>'+
        '<h3>Shift outcomes</h3><table><tr><th>Measure</th><th>Observed</th>'+(fit?'<th>Original</th>':'')+'<th>'+label+'</th></tr>'+
          count('Handoffs','handed')+count('Refused','refused')+count('Unfinished','unfinished')+
          row('Mean flow',summary.map(x=>seconds(x.meanFlowMs)))+row('95th percentile flow',summary.map(x=>seconds(x.p95FlowMs)))+'</table>'+
        '<h3>Matched by arrival order</h3><table><tr><th>Measure</th>'+(fit?'<th>Original</th>':'')+'<th>'+label+'</th></tr>'+
          err('Different outcomes',x=>num(x.volume-x.matched.sameStatus))+
          err('Paired handoffs',x=>num(x.matched.bothHanded))+
          err('Mean absolute error',x=>seconds(x.matched.maeMs))+
          err('Mean signed error',x=>seconds(x.matched.biasMs))+
          err('95th percentile error · absolute',x=>seconds(x.matched.p95AbsMs))+
          err('Average loss',x=>x.matched.score.toFixed(4))+'</table>'+
        '<p class="fine">Positive timing errors mean later predictions. Timing errors cover only parcels handed off in both records. A different status costs one point. For paired handoffs, loss is the absolute timing error in seconds divided by that error plus 300.</p>'+
        '<h3>Handoffs by parcel class</h3><table><tr><th>Class</th><th>Observed</th><th>'+label+'</th><th>Mean error · absolute</th></tr>'+
          r.byKind.filter(k=>k.volume).map(k=>row(({flag:'Flagged',regular:'Regular',heavy:'Heavy'})[k.kind],
            [num(k.observed.handed),num(k.predicted.handed),seconds(k.matched.maeMs)])).join('')+'</table>'+
        (fit?'<p class="fine">Only the training shift ('+num(fit.training.volume)+' parcels) was used to choose among '+fit.training.candidates.length+' service times. The numbers shown above are from a second shift. A fit can compensate for other errors in the model. Confirm station times independently.</p>':'')+
        (synthetic?'<div '+controls+'>'+button('fieldTrainingSample','Training CSV')+button('fieldObservedSample','Validation CSV')+'</div>':''),true);
      chart(r,before);
      on('fieldAgain',setup);
      if (fit) on('fieldApply',()=>{close();load(fit.project);});
      on('fieldReplay',()=>attempt(()=>{
        const project=F.project(fit?fit.project:c,csv);
        close();load(project);
      }));
      on('fieldExport',()=>{
        const output={source:synthetic?'synthetic':'imported',seed:c.seed};
        if (fit) {
          const {project,...aggregates}=fit;
          output.calibration=aggregates;
        } else output.validation=r;
        download('parcel-validation.json',JSON.stringify(output,null,2));
      });
      if (synthetic) {
        on('fieldTrainingSample',()=>download('synthetic-training.csv',training));
        on('fieldObservedSample',()=>download('synthetic-observations.csv',csv));
      }
    }

    if (demo) attempt(example);
    else setup();
  }
  root.ShiftFieldUI=Object.freeze({open});
})(globalThis);
