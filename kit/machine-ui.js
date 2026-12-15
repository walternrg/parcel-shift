(function(root){
  'use strict';
  const M=ShiftMachine;
  const presets={Normal:{},Heavy:{mass:45},Jam:{jam:true},Slip:{mu:.07,resistance:.025,speed:1,accel:2,delay:120},
    Over:{mass:58},Torque:{mass:45,gear:30}};
  const views={Overview:'4 × 1.2 m  /  Flow left to right',Drive:'Zone 03  /  Motor roller + PolyVee belts',
    Sensor:'Zone 03  /  Photoeye + pivot stop',Side:'Roller surface  /  800 mm above floor',Top:'Usable lane  /  600 mm wide'};
  const label={complete:'Cycle complete',blocked:'Line stopped',stall:'Insufficient force',timeout:'Time limit',overrun:'Stop overrun',
    unstable:'Support lost',collision:'Cartons touched',load:'Load limit',width:'Too wide',support:'Base too short',overload:'Overload'};
  const mode={speed:'Cruise',torque:'Torque limit',slip:'Slipping',ramp:'Ramp',braking:'Braking',obstruction:'Blocked',
    interlock:'Interlock',hold:'Parked',inhibited:'Inhibited'};
  const sec=ms=>(ms/1000).toFixed(3)+' s',mm=m=>Math.round(m*1000)+' mm';
  const table=(headers,rows)=>'<div class="overflow"><table class="ledger"><thead><tr>'+headers.map(t=>'<th>'+t+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function create(api){
    const {$,on,html,txt,change,press,disable,makeClock,dialog,close,attempt,numeric,download,number,btn,num}=api;
    const visual=ShiftMachineScene.create($('mcWorld'));
    let active=false,playing=false,ms=0,run,lab=null,prior=null;
    const clock=makeClock('mcRate',()=>active&&playing,dt=>{
      ms=Math.min(ms+dt,run.summary.duration);
      if(ms===run.summary.duration)playing=false;
      paint();
    });
    function view(key){
      visual.view(key.toLowerCase());txt('mcPart',views[key]);
      for(const k in views)press('mc'+k,key===k);
    }
    function paint(){
      const f=run.sample(ms),a=f.boxes[0],end=run.summary.duration;
      visual.draw(f);
      if(run.pair)lab.frame(f);
      txt('mcV',a.v.toFixed(2)+' m/s');
      txt('mcForce',Math.max(...f.zones.map(z=>Math.abs(z.force))).toFixed(1)+' N');
      txt('mcSupport',a.rollers+' rollers');
      txt('mcMode',!ms&&end?'Ready':mode[f.limit]);
      txt('mcNow',run.events.findLast(e=>e.ms<=f.ms)?.text||'Ready');
      txt('mcPlay',playing?'Pause':!ms?'▶ Run':ms===end?'Replay':'Resume');
      txt('mcTime',sec(f.ms));$('mcSeek').value=ms;$('mcSeek').setAttribute('aria-valuetext',sec(f.ms));
      $('mcCursor').style.left=(end?100*f.ms/end:0)+'%';
      f.zones.forEach((z,i)=>{
        $('mcZ'+i).className=z.mode;
        txt('mcZa'+i,'0'+(i+1)+' · '+z.mode.toUpperCase());
        txt('mcZb'+i,z.v.toFixed(2)+' m/s · '+z.load.toFixed(1)+' kg');
      });
    }
    function pause(t=ms){playing=false;ms=t;clock(true);paint();}
    function plot(){
      const {frames,summary:s}=run;
      const w=1200,h=100;
      html('mcGraph','<svg viewBox="0 0 1200 100" preserveAspectRatio="none" role="img" aria-label="Carton speeds from zero to one metre per second">'+
        ['#e96b29','#007c74'].map((color,k)=>{
          const points=frames.map(f=>(w*f.ms/(s.duration||1)).toFixed(1)+','+(h*(1-f.boxes[k].v)).toFixed(2)).join(' ');
          return '<polyline fill="none" stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" points="'+points+'"/>';
        }).join('')+'</svg>');
      txt('mcEnd',sec(s.duration));txt('mcPlotNote','0–1 m/s · Peak '+s.peakSpeed.toFixed(2)+' m/s');
    }
    const field=(name,val)=>name+'<b>'+val+'</b>';
    function load(c){
      mount(M.simulate(c));
    }
    function mount(next){
      run=next;
      const {summary:s,config:q,drive:d}=run;
      $('mcSeek').max=String(s.duration||1);
      for(const id of ['mcPlay','mcBack','mcSeek'])disable(id,!s.duration);
      if(run.pair){plot();pause(0);return;}
      for(const [key,values] of Object.entries(presets)){
        const preset={...M.defaults,...values};
        press('mc'+key,Object.keys(preset).every(k=>q[k]===preset[k]));
      }
      $('mcGear').value=q.gear;$('mcMass').value=q.mass;$('mcSpeed').value=Math.round(100*q.speed);
      txt('mcKilos',q.mass+' kg');txt('mcMps',q.speed.toFixed(2)+' m/s');
      txt('mcCaps',d.cap.toFixed(2)+' m/s max · '+d.force.toFixed(1)+' N');
      const ok=s.end==='complete';
      $('mcResult').classList.toggle('fail',!ok);
      txt('mcState',label[s.end]);txt('mcTotal',sec(s.duration));
      txt('mcReason',ok&&q.speed>d.cap?'Gearing limits the line to '+d.cap.toFixed(2)+' m/s. Both cartons stopped in their zones.':
        s.end==='overrun'?'The carton reached its boundary while moving. The run ends at that crossing.':s.message);
      html('mcKeyA',ok?field('Lead stop margin',mm(s.margin)):s.impact?field('Impact energy',s.impact.toFixed(2)+' J'):
        field('Carton mass',q.mass+' kg'));
      html('mcKeyB',s.impact?field('Impulse',s.impulse.toFixed(2)+' N·s'):!s.duration?field('Zone limit','50 kg'):
        field('Peak per roller',s.peakNormal.toFixed(1)+' N'));
      plot();pause(0);
    }
    function setup(){
      pause();
      const c=run.config;
      dialog('Load and control settings','<p>Both cartons have the same mass and a rigid, flat base. The obstruction is in place before release. Change a value to recompute the entire test.</p>'+
        '<div id="mcSetup">'+number('mcL','Length (mm)',Math.round(c.length*1000),240,720)+number('mcW','Width (mm)',Math.round(c.width*1000),150,800)+
        number('mcH','Height (mm)',Math.round(c.height*1000),100,700)+number('mcLag','Sensor delay (ms)',c.delay,0,500)+
        number('mcMu','Grip coefficient',c.mu,.01,.9,.01)+number('mcRoll','Rolling resistance coefficient',c.resistance,.005,.12,.005)+
        number('mcRamp','Drive ramp (m/s²)',c.accel,.2,3,.1)+'<label>Zone 3 obstruction<select id="mcBlock"><option value="0">Clear</option><option value="1"'+(c.jam?' selected':'')+'>Blocked</option></select></label></div>'+
        btn('mcApply','Recalculate test','dark')+'<p class="fine">A 600 mm minimum length and 580 mm maximum width are screening assumptions for this line. A high center of gravity can require additional checks.</p>',true);
      on('mcApply',()=>attempt(()=>{
        load({...c,length:numeric('mcL')/1000,width:numeric('mcW')/1000,height:numeric('mcH')/1000,
          delay:numeric('mcLag'),mu:numeric('mcMu'),resistance:numeric('mcRoll'),accel:numeric('mcRamp'),jam:$('mcBlock').value==='1'});
        close();
      }));
    }
    function log(){
      pause();
      const s=run.summary;
      dialog('Cycle events','<p>Choose a time to inspect that instant. The run stops at a failed boundary or after the drives settle.</p>'+
        table(['Time','Controller and cartons'],run.events.map((e,i)=>['<button class="link" id="mcAt'+i+'">'+sec(e.ms)+'</button>',e.text]))+
        '<p>Peak drive effort '+s.peakForce.toFixed(2)+' N · peak shaft power after losses '+s.peakPower.toFixed(2)+' W · peak roller reaction '+s.peakNormal.toFixed(1)+' N.</p>'+
        (s.stopping!==null?'<p>The lead carton traveled '+mm(s.stopping)+' beyond the final sensor, including response delay.</p>':'')+
        (s.followerOnlyMs?'<p>The lead carton traveled on belt-driven followers alone for '+sec(s.followerOnlyMs)+'. The drive supplier recommends direct motor-roller support. Verify these spans under load.</p>':'')+
        '<p class="fine">Positions are sampled at most 8 ms apart. Contact integration uses '+(run.stepMs||2)+' ms steps. Impact energy assumes a rigid, inelastic stop.</p>',true);
      run.events.forEach((e,i)=>on('mcAt'+i,()=>{close();pause(e.ms);}));
    }
    function compare(){
      pause();
      const all=[18,21,30].map(gear=>M.simulate({...run.config,gear}));
      const trials=[.06,.08].map(resistance=>all.map(r=>resistance===r.config.resistance?r.summary:
        M.simulate({...r.config,resistance}).summary));
      const cell=s=>s.end==='complete'?sec(s.duration):label[s.end];
      dialog('Same cartons, three drives','<p>Both cartons weigh '+run.config.mass+' kg each. Only the gearbox changes. Each test uses the same requested speed, grip, load and controller.</p>'+
        table(['Gear','Line cap','Force cap','Outcome','Two cartons','Lead margin'],all.map((r,i)=>{
          const {summary:s,config:c,drive:d}=r,ok=s.end==='complete';
          return ['<button class="link" id="mcUse'+i+'">'+c.gear+':1 ↗</button>',d.cap.toFixed(2)+' m/s',d.force.toFixed(1)+' N',label[s.end],ok?sec(s.duration):'—',ok?mm(s.margin):'—'];
        }))+'<p>Click a gear ratio to inspect its replay. Higher torque can shorten the initial ramp on a heavy load, even when the speed ceiling drops.</p>'+
        '<h3>What if the cartons roll differently?</h3><p>Repeat the same test using two resistance assumptions for cardboard on steel. Grip is unchanged at '+run.config.mu+'. The fastest cycle can change with the base material.</p>'+
        table(['Rolling resistance','18:1','21:1','30:1'],trials.map((row,i)=>[i?'0.08':'0.06',...row.map(cell)]))+
        '<p class="fine">These are two-carton stop tests. Sustained capacity and thermal duty require separate checks.</p>',true);
      all.forEach((r,i)=>on('mcUse'+i,()=>{close();load(r.config);}));
    }
    function network(){
      pause();const n=ShiftMachineNetwork.compare(run.config);
      if(!n.available){
        dialog('No usable transfer speed','<p>'+n.reason+'</p><p>The Madrid study requires a complete cycle and an effective speed of at least 0.20 m/s. No deadline counts were generated.</p>');return;
      }
      dialog('Madrid transfer sensitivity','<p>The lead carton moves '+n.distance.toFixed(3)+' m in '+sec(n.elapsed)+' including acceleration and braking. Applying its mean speed of <b>'+n.speed.toFixed(3)+' m/s</b> to Madrid’s three 3 m links replaces the example’s '+n.prior+' m/s assumption.</p>'+
        '<p>Parcel 764 misses the original cutoff by <b>'+sec(n.lateAfter)+'</b>, previously '+sec(n.lateBefore)+'. The network recalculates queues, trips and cutoffs for all '+num(n.offered)+' original parcels.</p>'+
        table(['Schedule','Original on time','Revised on time','Gained','Lost'],n.rows.map(r=>[r.label,num(r.before),num(r.after),r.gained.length,r.lost.length]))+
        '<p class="fine">Each row compares the same schedule and parcel IDs. This is a synthetic speed sensitivity test. It assumes uniform transfers at Madrid, without modeling lane capacity, loading or individual parcel masses there. The Recovery workspace is unchanged.</p>'+
        btn('mcIds','Download results and affected parcel IDs','dark'),true);
      on('mcIds',()=>download('madrid-transfer.json',JSON.stringify(n,null,2)));
    }
    function specs(){
      pause();
      const c=run.config,d=run.drive;
      dialog('Parts and operating limits','<div class="mcDocs"><p>Proposed line based on the <a href="https://www.interroll.com/fileadmin/products/product_data/RM-8310/RM8310_EN.pdf" target="_blank" rel="noopener noreferrer">Interroll RM 8310</a>. Two 2.4 m frames carry four independently powered zones. Each carton rides directly on rollers. During handoffs it can be supported entirely by belt-driven followers, outside the direct motor support guidance. See the event log for exposure time.</p>'+
        table(['Part','Qty','Reference or design choice'],[
          ['EC5000 drive','4','24 V · 50 W · '+c.gear+':1 · '+d.torque.toFixed(2)+' N·m rated'],
          ['Series 3500 follower','36','50 mm OD · 120 mm pitch · 350 N static screen'],
          ['PolyVee transmission','36','Two ribs · adjacent pairs within each zone'],
          ['Photoelectric sensor','4','One per zone · '+c.delay+' ms assumed response'],
          ['Frame','2','700 mm overall · 600 mm clear · 800 mm surface height'],
          ['Carton','2',mm(c.length)+' × '+mm(c.width)+' × '+mm(c.height)+' · '+c.mass+' kg each']
        ])+'<h3>Drive force</h3><p>At a 25 mm radius the <a href="https://www.interroll.com/fileadmin/Downloads/User_Manuals/RollerDrive/User_Manual_EC5000_UL.pdf#page=32" target="_blank" rel="noopener noreferrer">rated torque</a> gives '+(d.torque/.025).toFixed(1)+' N before losses. The example assumes 82% transmission efficiency, leaving '+d.force.toFixed(1)+' N per drive before the power cap. Rolling resistance requires '+d.rolling.toFixed(1)+' N per carton.</p>'+
        '<h3>What is estimated</h3><p>Grip '+c.mu+', rolling resistance '+c.resistance+', ramp '+c.accel+' m/s² and 10 kg of equivalent rotary inertia per zone are model inputs. The controller, pivot stop and frame details are illustrative. Manufacturer maxima may not hold simultaneously.</p>'+
        '<p>Only longitudinal motion is solved. Rotation, frame stress, belt fatigue, crushing, motor temperature and human safety are outside the model. Check the loaded line before using its timings for planning.</p></div>',true);
    }
    function help(){
      pause();dialog('Inspect a transfer','<p>Choose <b>Heavy</b>, then <b>Run</b>. Watch the teal zone indicators and orange lead carton. Compare drives to test the same mass with different gear ratios.</p>'+
        '<h3>Catch a jam</h3><p>Choose <b>Jam → Sensor</b>. Run at ¼× or open Event log and select the impact time. The carton stops against the blade. The rollers can still turn underneath it until the controller responds.</p>'+
        '<h3>Test a missed stop</h3><p><b>Low grip</b> combines a fast request, low traction and delayed braking. Try a slower speed and check the margin again. <b>Overload</b> stages cartons off the line.</p>'+
        '<h3>Check the network</h3><p>Test Madrid network reruns a separate synthetic example with the lead carton’s average speed. Compare the lost and gained deadlines, including when the total stays the same.</p>'+
        '<p class="fine">Drag to orbit, pinch or scroll to zoom, and use Home to reset the camera. Export includes the complete run and its inputs. Changing presets resets the clock.</p>',true);
    }
    function save(){download('roller-line.json',JSON.stringify({version:run.pair?2:1,stepMs:2,...run}));}
    function physics(force){
      pause();
      const enter=force===true||!run.pair;
      for(const id of ['mcPanel','mcNetwork','mcShift','mcSpecs','mcHelp','mcAssumptions'])api.show(id,!enter);
      api.show('phPanel',enter);api.show('phGauge',enter);
      txt('mcPhysics',enter?'Standard setup':'Mixed loads ↗');
      txt('mcTitle',enter?'Mixed carton test':'Powered roller conveyor');
      txt('mcSubtitle',enter?'4.8 m powered line · 40 rollers · Crosses mark the centers of mass':'4.8 m line · 4 independent drives · 40 rollers · 2 cartons');
      if(enter){
        if(!run.pair)prior=run;
        lab??=ShiftPhysicsUI.create(api,{mount,pause,get:()=>run,view});
        lab.open();
      }else{mount(prior);prior=null;view('Overview');}
    }
    on('mcPhysics',physics);
    html('mcZones',Array.from({length:4},(_,i)=>'<div id="mcZ'+i+'"><b id="mcZa'+i+'"></b><span id="mcZb'+i+'"></span></div>').join(''));
    for(const k in views)on('mc'+k,()=>view(k));
    for(const k in presets)on('mc'+k,()=>load(presets[k]));
    on('mcPlus',()=>visual.zoom(1.2));on('mcMinus',()=>visual.zoom(1/1.2));on('mcFit',()=>view('Overview'));
    on('mcReset',()=>{load({});view('Overview');});
    on('mcPlay',()=>{
      if(ms===run.summary.duration)ms=0;
      playing=!playing;clock(true);paint();
    });
    on('mcBack',()=>pause(0));
    $('mcSeek').oninput=()=>pause(Number($('mcSeek').value));
    $('mcMass').oninput=()=>txt('mcKilos',$('mcMass').value+' kg');
    $('mcSpeed').oninput=()=>txt('mcMps',(Number($('mcSpeed').value)/100).toFixed(2)+' m/s');
    for(const id of ['mcMass','mcSpeed','mcGear'])change(id,()=>load({...run.config,
      mass:numeric('mcMass'),speed:numeric('mcSpeed')/100,gear:numeric('mcGear')}));
    on('mcEdit',setup);on('mcLog',log);on('mcSave',save);on('mcExport',save);
    on('mcCompare',compare);on('mcNetwork',network);on('mcSpecs',specs);on('mcAssumptions',specs);on('mcHelp',help);
    $('mcWorld').addEventListener('keyup',e=>{if(e.key==='Home')view('Overview');});
    load({});view('Overview');
    return {physics,capacity:unload=>lab.capacity(unload),settings:()=>({...run.config}),visible(value){active=value;if(!value)playing=false;clock();if(value)paint();}};
  }
  root.ShiftMachineUI=Object.freeze({create});
})(globalThis);
