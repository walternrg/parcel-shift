/* Interactive report for paired simulations. Keep drafts and live runs intact
 * until the user explicitly opens a proposal in the editor. */
(function(root){
  'use strict';
  function open(api,config,proposal=null,demo=false){
    const {dialog,close,on,change,$,txt,html,show,esc,opt,number,num,span,pct,sign,numeric,download,attempt,load}=api;
    const T=root.ShiftTrials,D=root.ShiftDesign;
    const paired=proposal&&D.sameInput(config,proposal);
    const base=proposal||config;
    const prefs={compare:!!paired,runs:12,extra:0,train:3,limit:12,goal:base.volume,rate:0};
    const title=demo?'Can 10 people finish 4,500 orders?':'Plan a shift';
    const round=x=>Math.round(x*100)/100;
    const metric=x=>num(round(x));
    const describe=c=>esc(c.name)+' · '+num(c.volume)+' arrivals · '+num(D.totals(c).people)+' staff · '+c.minutes+' min';
    const options=(k,label,value,list)=>'<label>'+label+'<select id="'+k+'">'+
      list.map(([v,s])=>opt(v,s,value)).join('')+'</select></label>';
    const actions=body=>'<div class="line actions gap" style="flex-wrap:wrap">'+body+'</div>';
    function setup(){
      dialog(title,'<div class="sub">'+describe(base)+'</div>'+
        (paired?options('trialMode','Run type',prefs.compare?'compare':'search',[
          ['compare','Compare the current shift design with my draft'],['search','Search for changes to my draft']]):
          proposal?'<div class="tip warn">The draft has different arrivals, seed or shift length. Search uses the draft as its baseline. Match these settings to compare it with the live design.</div>':'')+
        '<div class="tip" id="trialMethod"></div>'+
        '<div class="fields three">'+number('trialRuns','Evaluation shifts',prefs.runs,2,128)+
        number('trialGoal','Handoff goal',prefs.goal,1,base.volume)+number('trialRate','USD per staff hour',prefs.rate,0,100000,'any')+'</div>'+
        '<div id="trialSearchFields" class="fields three">'+
        number('trialExtra','Max extra staff',prefs.extra,0,8)+number('trialTrain','Training shifts',prefs.train,1,16)+
        number('trialLimit','Max alternatives',prefs.limit,1,64)+'</div>'+
        '<div class="sub">Each pair shares the same arrivals and starts at zero without outages. '+
        (base.feed?'Every shift reuses your imported arrivals. Timing and routing can still vary.':'Synthetic demand varies by seed.')+
        ' Your goal and optional hourly rate only affect the report.</div>'+
        actions('<span class="fine">First seed '+base.seed+' · Runs locally</span><button id="trialRun" class="orange"></button>'),true);
      function mode(){
        prefs.compare=!!paired&&$('trialMode').value==='compare';
        show('trialSearchFields',!prefs.compare);
        txt('trialMethod',prefs.compare?
          'Test both designs on matched shifts. See how many parcels reach an exit by cutoff and which ones miss it under each design.':
          'Try worker transfers, routing splits and optional hires. Choose a plan on training shifts, then test it on fresh seeds. The current design can win.');
        txt('trialRun',prefs.compare?'Compare designs':'Search and evaluate');
      }
      if(paired)change('trialMode',mode);
      mode();
      on('trialRun',()=>attempt(()=>{
        const goal=numeric('trialGoal'),rate=numeric('trialRate');
        if(!Number.isInteger(goal)||goal<1||goal>base.volume)throw Error('Set a whole handoff goal from 1 to '+num(base.volume)+'.');
        if(rate<0||rate>100000)throw Error('Set an hourly cost from 0 to 100,000. Leave it at zero to skip labor costs.');
        const next={goal,rate,runs:numeric('trialRuns')};
        if(!prefs.compare)Object.assign(next,{extra:numeric('trialExtra'),train:numeric('trialTrain'),limit:numeric('trialLimit')});
        start(next);
      }));
    }
    function start(values){
      const options={...prefs,...values};
      const {compare,runs,extra,train,limit}=options;
      const iterator=compare?T.compare(config,proposal,{runs}):T.search(base,{runs,extra,train,limit});
      // Validate on the first step while the form is still available.
      const first=iterator.next();
      Object.assign(prefs,values);
      dialog(title,'<div class="sub">'+describe(base)+'</div><h3 id="trialPhase"></h3>'+
        '<div class="line"><div class="bar"><i id="trialProgress"></i></div><b id="trialCount"></b></div>'+
        '<p class="sub" id="trialCandidate"></p>'+actions('<span class="fine">Your live shift is unchanged.</span><button id="trialCancel">Cancel</button>'),true);
      const bar=$('trialProgress');
      function step(state){
        if(!$('modal').open||$('trialProgress')!==bar){iterator.return();return;}
        if(state.done){report(state.value);return;}
        const {phase,label,done,total}=state.value;
        txt('trialPhase',phase==='train'?'Testing designs':phase==='holdout'?'Checking the selected design on fresh shifts':'Comparing matched shifts');
        bar.style.width=pct(done/total);
        txt('trialCount',done+' / '+total);
        txt('trialCandidate',label);
        setTimeout(()=>{
          if(!$('modal').open||$('trialProgress')!==bar){iterator.return();return;}
          try{step(iterator.next());}
          catch(e){setup();txt('error',e.message);}
        },0);
      }
      on('trialCancel',()=>{iterator.return();setup();});
      step(first);
    }

    function chart(r){
      // The full-volume axis keeps close results visually close. The change
      // view reveals small differences and has its own marked zero baseline.
      const n=r.rows.length,w=744/n,h=95,zero=103;
      const y=value=>zero-h*value/base.volume;
      const low=Math.min(0,r.interval[0]),high=Math.max(0,r.interval[1]);
      const changeY=v=>high===low?55.5:zero-h*(v-low)/(high-low);
      const worst=r.rows.findIndex(row=>row.delta.handed===r.interval[0]);
      let changes=false;
      html('trialChart','<div class="line" style="flex-wrap:wrap"><b id="trialAxis"></b>'+
        '<div class="line compact"><button id="trialAbsolute">Handoffs</button><button id="trialDelta">Change</button></div></div>'+
        '<div id="trialLegend" class="fine"></div><div id="trialBars"></div>'+
        '<input type="range" id="trialCursor" aria-label="Inspect paired shift" min="0" max="'+(n-1)+'" value="'+worst+
          '" style="height:18px;margin:0;padding:0;accent-color:#00786d">'+
        '<div id="trialReadout" class="fine" aria-live="polite"></div>');
      function draw(){
        const index=Number($('trialCursor').value),selected=r.rows[index];
        $('trialAbsolute').setAttribute('aria-pressed',String(!changes));
        $('trialDelta').setAttribute('aria-pressed',String(changes));
        txt('trialAxis',changes?'Handoff change · '+sign(low)+' to '+sign(high):'Handoffs by shift · 0 to '+num(base.volume));
        html('trialLegend',changes?'Change from baseline · dashed line at zero':
          '<span style="color:#476476">■ Baseline</span> &nbsp; <span class="good">■ Proposal</span>'+
          (r.losses?' &nbsp; <span class="bad">■ Below baseline</span>':'')+' &nbsp; Goal '+num(prefs.goal)+' · dashed');
        const bars=r.rows.map(({seed,reference,proposal,delta},i)=>{
          const x=i*w+w*.13,fill=delta.handed<0?'#ce5d2c':'#087e70';
          const rect=(left,width,top,bottom,color)=>'<rect x="'+left+'" y="'+Math.min(top,bottom)+'" width="'+width+
            '" height="'+Math.abs(bottom-top)+'" rx="'+Math.min(2,width/6)+'" fill="'+color+'"/>';
          return '<g><title>Seed '+seed+' · '+num(reference.handed)+' → '+num(proposal.handed)+' ('+sign(delta.handed)+')</title>'+
            (index===i?rect(i*w,w,2,107,'#e0efeb'):'')+
            (changes?rect(x,w*.74,changeY(delta.handed),changeY(0),fill):
              rect(x,w*.34,y(reference.handed),zero,'#88a1b0')+rect(x+w*.40,w*.34,y(proposal.handed),zero,fill))+'</g>';
        }).join('');
        const guide=changes?changeY(0):y(prefs.goal);
        html('trialBars','<svg aria-hidden="true" style="display:block;width:100%" viewBox="0 0 744 107">'+
          '<path d="M0 55.5H744M0 103H744" stroke="#dbe3e3"/>'+bars+
          '<path d="M0 '+guide+'H744" stroke="#233d48" stroke-width="1.25" stroke-dasharray="4 4"/></svg>');
        const line='Seed '+selected.seed+' · '+num(selected.reference.handed)+' → '+num(selected.proposal.handed)+
          ' handoffs ('+sign(selected.delta.handed)+') · '+num(selected.gained)+' gained · '+num(selected.lost)+' lost';
        txt('trialReadout',line);
        $('trialCursor').setAttribute('aria-valuetext',line);
      }
      on('trialAbsolute',()=>{changes=false;draw();});
      on('trialDelta',()=>{changes=true;draw();});
      $('trialCursor').oninput=draw;
      change('trialCursor',draw);
      draw();
    }
    function resultName(r){
      if(!r.ranking.length)return 'Your draft against the live design';
      const changed=base.stations.filter(s=>D.locate(r.project,s.id).servers!==s.servers);
      if(changed.length){
        return changed.map(s=>s.name+' '+s.servers+' → '+D.locate(r.project,s.id).servers).join('   ·   ');
      }
      return r.label;
    }
    function breakdown(r){
      const row=(label,a,b,delta)=>'<tr><td>'+label+'</td><td>'+a+'</td><td>'+b+'</td><td>'+delta+'</td></tr>';
      const score=(key,label)=>row(label,metric(r.reference[key]),metric(r.proposal[key]),sign(round(r.delta[key])));
      const flow=x=>x===null?'—':span(x);
      const cost=people=>people*base.minutes/60*prefs.rate;
      const labor=prefs.rate?row('Labor · USD',metric(cost(r.reference.people)),metric(cost(r.proposal.people)),sign(round(cost(r.delta.people)))):'';
      const table=(header,rows)=>'<div style="overflow-x:auto"><table><thead><tr>'+header.map(s=>'<th>'+s+'</th>').join('')+
        '</tr></thead><tbody>'+rows+'</tbody></table></div>';
      const detail=(heading,body)=>'<details><summary>'+heading+'</summary>'+body+'</details>';
      return table(['Shift averages','Baseline','Proposal','Change'],
        score('handed','Handed off')+score('refused','Refused')+score('unfinished','Unfinished')+
        row('P95 flow',flow(r.reference.p95Ms),flow(r.proposal.p95Ms),r.delta.p95Ms===null?'—':
          (r.delta.p95Ms<0?'−':r.delta.p95Ms>0?'+':'')+span(Math.abs(r.delta.p95Ms)))+
        score('people','Workers')+score('machines','Machines')+labor)+
        '<p class="fine">P95 is the 95th percentile of time from arrival to exit for completed parcels, averaged across shifts. A dash means at least one shift had no handoffs.'+
        (prefs.rate?' Labor assumes every worker is paid for the full shift at the same rate.':'')+'</p>'+
        detail('Which parcels changed outcome?',table(['Class','Arrivals','Baseline','Proposal','Gained','Lost'],
          Object.entries(r.byKind).map(([kind,g])=>'<tr><td>'+({regular:'Regular',flag:'Flagged',heavy:'Heavy'})[kind]+'</td>'+
            [g.offered,g.reference,g.proposal,g.gained,g.lost].map(v=>'<td>'+num(v)+'</td>').join('')+'</tr>').join(''))+
          '<p class="fine">Totals across all evaluation shifts. Gained and lost count individual parcels that reached an exit in only one design.</p>')+
        detail('All '+r.rows.length+' matched shifts',table(['Seed','Baseline','Proposal','Change'],r.rows.map(x=>
          row(x.seed,num(x.reference.handed),num(x.proposal.handed),sign(x.delta.handed))).join(''))+
          '<p class="fine">Observed handoff changes ranged from '+sign(r.interval[0])+' to '+sign(r.interval[1])+
          '. Sample standard deviation '+metric(r.sd)+'. These results describe the simulated shifts only.</p>')+
        (r.ranking.length?detail('Training results · '+(r.ranking.length-1)+' alternatives',
          '<p class="fine">Ranked first by worst handoffs across training shifts, then mean handoffs, fewer refusals, fewer workers and faster P95. Testing used different seeds. Confirm that skills and alternative routes are interchangeable at your site.</p>'+
          table(['Design','Worst','Mean','Staff','P95'],r.ranking.map(x=>'<tr><td>'+esc(x.label)+'</td><td>'+num(x.worst)+'</td><td>'+metric(x.handed)+
            '</td><td>'+x.people+'</td><td>'+flow(x.p95Ms)+'</td></tr>').join(''))):'');
    }
    function report(r){
      const n=r.rows.length,goalHits=k=>r.rows.filter(row=>row[k].handed>=prefs.goal).length;
      const card=(name,value)=>'<div>'+name+'<b>'+value+'</b></div>';
      const subtitle=r.trainSeeds.length?r.trainSeeds.length+' training shifts · '+n+' fresh pairs':n+' matched pairs';
      const unsupported=r.ranking.length===1;
      const caution=unsupported?'No eligible change within these limits. Both sides use the same design.':
        r.ranking[0]?.index===0?'The baseline ranked first in training. Both sides use the same design.':
        r.losses?'The proposal finished fewer parcels in '+r.losses+' of '+n+' shifts. Review those losses before choosing a design.':
        r.lost?num(r.lost)+' previously completed parcels missed cutoff in the proposal. Check the outcomes by class.':'';
      dialog(demo?title:'Shift trial results',
        '<div class="sub">'+esc(base.name)+' · '+subtitle+' · '+(r.fixedFeed?'Same imported rows every shift':'Synthetic arrivals')+'</div>'+
        '<h3 style="overflow-wrap:anywhere">'+esc(resultName(r))+'</h3>'+
        '<div class="scorecards">'+card('Handoffs / shift',sign(round(r.delta.handed)))+
        card('Met goal · shifts',goalHits('reference')+' → '+goalHits('proposal'))+
        card('Staff change',sign(r.delta.people))+card('Worst change',sign(r.interval[0]))+'</div>'+
        (caution?'<div class="tip warn">'+caution+'</div>':'')+
        '<div id="trialChart"></div><div class="line fine gap" style="flex-wrap:wrap"><span>'+r.wins+' wins · '+r.ties+' ties · '+r.losses+' losses</span>'+
        '<span>'+num(r.gained)+' gained · '+num(r.lost)+' lost across all shifts</span></div>'+
        actions('<button id="trialSetup">Adjust trial</button><button id="trialCsv">Export CSV</button>'+
          '<button id="trialEdit" class="dark">Open in Build</button>')+
        breakdown(r),true);
      chart(r);
      on('trialSetup',setup);
      on('trialCsv',()=>download('parcel-trials.csv',T.csv(r)));
      on('trialEdit',()=>{close();load(r.project);});
    }
    if(demo)start({});
    else setup();
  }
  root.ShiftTrialsUI=Object.freeze({open});
})(globalThis);
