/* Cutaway of a staffed workcell, metres. Each occupied bench illustrates one
 * service interval. Only the roller line samples continuous mechanical motion. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./hub-scene.js'),require('./machine-scene.js'));
  else root.ShiftCellScene=make(root.ShiftHubScene,root.ShiftMachineScene);
})(globalThis,function(scene,machine){
  'use strict';
  const {min,max,PI,cos,sin,hypot,sqrt}=Math,sides=[-1,1];
  const white=0xf9fcfc,ivory=0xf3f5f1,blue=0x264658,dark=0x132c3c,sea=0x008a89,mint=0x48f5bd,
    steel=0x98aab4,zinc=0xc6d2d8,silver=0xe0e9eb,lead=0x536a7a,orange=0xff7229,
    rubber=0x263442,yellow=0xffb332,teal=0x087575,red=0xff4932,azure=0x3179bf,green=0x209779;
  const positions=[
    {x:-4.6,y:0,step:1.1,order:[3,2,1,0],trim:azure,vest:0xfcb237},
    {x:0,y:0,step:1.2,order:[1,2,0,3],trim:sea,vest:0xd5e747},
    {x:0,y:2.56,step:1.1,order:[1,2,0,3],trim:0xef8346,vest:0x4baadd},
    {x:4.6,y:0,step:1.1,order:[0,1,2,3],trim:green,vest:0xc8da33}
  ];
  const idle={boxes:[],zones:Array.from({length:4},()=>({eye:false,travel:0,mode:'idle'}))};
  const clamp=t=>min(1,max(0,t));
  const ease=t=>.5-.5*cos(PI*clamp(t));
  function floor(g){
    const {tile,box,local}=g;
    tile(0,1.32,0,14.76,6.28,0xc7d2d7);
    const rim=[[7.38,-1.82],[7.38,4.46],[-7.38,4.46],[-7.38,-1.82]];
    rim.forEach((p,i)=>{
      const q=rim[(i+1)%4];
      g.face([...p,-.061],[...q,-.061],[...q,0],[...p,0],0xc7d2d7);
      g.face([...p,-.202],[...q,-.202],[...q,-.061],[...p,-.061],0x839ba9);
    });
    for(let i=-3;i<=3;i++)tile(i*2.2,1.32,.001,.007,6.27,0xaabdc3);
    for(const y of [-1.4,.48,2.86])tile(0,y,.001,14.75,.007,0xaabdc3);
    tile(0,-.88,.002,14.05,.047,white);
    for(let i=-25;i<=25;i++)tile(i*.271,-.88,.003,.125,.049,yellow);
    for(const x of [-6.28,-4.17,-2.07,0,2.07,4.17,6.28]){
      tile(x,-1.36,.003,.52,.066,white);
      for(const s of sides)local(x+.263,-1.36,0,-s*.62,()=>tile(-.13,0,.003,.26,.061,white));
    }
    // Keep a clear cross-aisle between the manual lanes.
    for(const y of [1.103,2.044])tile(0,y,.002,14.05,.035,white);
    for(let i=-9;i<=9;i++)tile(i*.74,1.58,.001,.39,.029,white);
    for(const s of sides){
      tile(s*7.01,.114,.002,.04,2.02,white);
      tile(s*5.13,3.05,.002,3.69,1.75,0xb5c6cd);
      for(const x of [3.27,6.98])tile(s*x,3.05,.003,.036,1.77,white);
      for(const y of [2.17,3.93])tile(s*5.125,y,.003,3.74,.037,white);
    }
    // Rear wall, continuous upper glazing and two dock doors.
    box(0,4.377,1.387,14.68,.107,2.774,0xc8d6de);
    box(0,4.297,.203,14.65,.078,.405,steel);
    box(0,4.294,2.723,14.69,.182,.134,blue);
    for(let i=-12;i<=12;i++)box(i*.58,4.308,1.503,.029,.054,2.24,0xb3c4cb);
    for(const x of [-7.24,-3.29,3.29,7.24]){
      box(x,4.231,1.357,.181,.21,2.7,blue);
      box(x,4.124,1.387,.085,.023,2.644,lead);
      box(x,4.206,.318,.216,.286,.636,yellow);
    }
    box(0,4.226,2.21,6.44,.135,.707,blue);
    for(let i=-4;i<=4;i++){
      box(i*.703,4.15,2.21,.665,.027,.586,0x98bfd0);
      box(i*.703,4.136,2.044,.665,.009,.225,0x80acbe);
    }
    box(0,4.162,1.874,6.417,.193,.048,white);
    box(0,4.244,1.71,6.43,.078,.087,orange);
    for(const s of sides){
      const x=s*5.264;
      box(x,4.169,1.22,3.132,.146,2.44,lead);
      box(x,4.092,1.202,2.918,.049,2.312,zinc);
      for(let i=1;i<13;i++)box(x,4.061,.174*i,2.9,.018,.018,steel);
      for(const d of sides){
        box(x+d*1.48,4.04,1.191,.104,.144,2.383,blue);
        box(x+d*.757,4.017,1.565,.786,.084,.272,lead);
        box(x+d*.757,3.97,1.565,.71,.017,.195,0x83afbf);
        const u=x+d*1.66;
        g.upright(u,3.829,.02,.74,.079,yellow,10);
        g.upright(u,3.829,.516,.08,.08,rubber,10);
        box(u,3.829,.021,.252,.238,.042,lead);
      }
      box(x,4.068,2.42,3.22,.28,.219,blue);
      box(x,3.921,2.421,3.057,.023,.065,s<0?azure:green);
      box(x,4.019,.067,2.978,.134,.105,dark);
    }
  }
  // Empty carts and nesting totes stay on their marked pads. None represents
  // a waiting parcel or contributes to the service counts.
  function equipment(g){
    const {local,box,tube,tile}=g;
    for(const x of [-6.299,-5.29,-4.281]){
      local(x,2.996,0,(x+5.29)*.061,()=>{
        for(const a of sides)for(const b of sides){
          const u=a*.324,v=b*.41;
          tube([u-.032,v,.081],[u+.032,v,.081],.079,rubber,9);
          box(u,v,.166,.066,.054,.11,steel);
          box(u,v,.936,.031,.032,1.468,lead);
        }
        box(0,0,.233,.731,.901,.079,azure);
        box(0,0,.267,.689,.869,.027,zinc);
        box(0,.41,1.651,.68,.034,.045,lead);
        for(const s of sides){
          box(s*.324,0,1.651,.036,.844,.045,lead);
          for(let i=1;i<5;i++)box(s*.324,(i-2.5)*.159,.93,.012,.012,1.396,steel);
          for(let i=0;i<6;i++)box(s*.324,0,.396+i*.225,.016,.824,.014,steel);
        }
        for(let i=0;i<5;i++)box(0,.416,.522+i*.236,.658,.026,.034,steel);
        box(0,0,.902,.679,.861,.044,zinc);
        tile(0,0,.925,.649,.832,white);
        box(0,-.422,.916,.667,.036,.051,azure);
      });
    }
    for(const x of [4.406,5.819]){
      for(const y of [2.542,2.969,3.397])box(x,y,.061,1.183,.114,.119,0xb68556);
      for(let i=-3;i<=3;i++)box(x+.166*i,2.969,.14,.148,1.01,.04,0xeac087);
      for(const s of sides)for(let j=0;j<(x>5?4:3);j++){
        const u=x+s*.288,z=.16+j*.294;
        const c=j%2?0x0c9686:0x26a995;
        box(u,2.973,z+.036,.496,.821,.072,c);
        for(const b of sides){
          box(u+b*.235,2.973,z+.162,.033,.82,.261,c);
          box(u,2.973+b*.393,z+.162,.497,.033,.261,c);
          box(u,2.973+b*.41,z+.272,.522,.052,.044,teal);
          box(u+b*.249,2.973,z+.272,.038,.844,.044,teal);
        }
        box(u,2.56,z+.183,.176,.015,.064,dark);
        box(u,2.554,z+.097,.228,.011,.056,ivory);
      }
    }
  }
  function desk(g,station,j){
    const {box,tile,tube}=g,{step,trim}=positions[station];
    const L=step-.005;
    for(const s of sides){
      const x=s*(step/2-.061);
      for(const d of sides){
        const y=d*.274;
        box(x,y,.357,.054,.061,.688,blue);
        box(x,y,.024,.097,.094,.048,lead);
      }
      box(x,0,.202,.047,.581,.066,blue);
    }
    box(0,.253,.211,L-.052,.055,.071,steel);
    box(0,0,.697,L,.632,.099,lead);
    box(0,-.321,.685,L,.037,.129,trim);
    box(0,0,.756,L,.712,.062,zinc);
    box(0,0,.7935,L,.695,.013,station===0?lead:station===1?0x8295a4:ivory);
    box(0,-.339,.712,L,.022,.013,white);
    box(-.32,-.344,.667,.205,.016,.044,blue);
    if(station===0){
      // Flush scale head with recessed display and a fixed reader mast.
      tile(0,0,.8001,.965,.681,silver);
      box(.244,-.358,.647,.274,.072,.123,dark);
      box(.227,-.399,.647,.184,.011,.065,teal);
      for(let i=0;i<4;i++)box(.179+.033*i,-.406,.647,.019,.006,.029,mint);
      box(.341,-.397,.643,.03,.009,.031,yellow);
      box(-.511,.256,1.119,.047,.057,.639,blue);
      box(-.483,.132,1.452,.098,.355,.077,blue);
      box(-.455,-.003,1.41,.145,.114,.102,teal);
      box(-.453,-.005,1.354,.106,.089,.017,mint);
    }else if(station===2){
      // Terminal on an offset support. The screen faces the operator.
      box(-.507,.128,1.082,.039,.061,.564,lead);
      box(-.426,.13,1.419,.201,.056,.21,blue);
      box(-.426,.165,1.419,.179,.018,.186,teal);
      for(let i=0;i<3;i++)box(-.436,.175,1.474-i*.055,.123,.006,.021,mint);
      for(let i=0;i<5;i++)box(-.424,.097,1.448-i*.018,.109,.01,.008,lead);
      box(.502,-.097,.868,.068,.256,.136,lead);
      box(.502,-.097,.943,.066,.24,.027,zinc);
      tile(.502,-.072,.958,.05,.133,white);
    }else if(station===3){
      box(.501,.179,.854,.065,.207,.108,green);
      tube([.472,.155,.951],[.529,.155,.951],.082,0xe4bc72,12);
      tube([.466,.155,.951],[.536,.155,.951],.031,steel,10);
      box(.501,.232,.927,.059,.037,.141,green);
      box(.501,-.133,.829,.067,.221,.058,lead);
      tile(.501,-.133,.859,.048,.192,white);
    }else{
      for(const s of sides)box(0,s*.35,.816,L,.028,.032,steel);
      for(let i=0;i<7;i++)tile(-.45+.15*i,0,.8001,.016,.604,silver);
    }
    if(j===0||j===3)box((j===0?-.425:.425),-.344,.678,.081,.016,.087,yellow);
  }
  const complexions=[0xb87a51,0xf1b689,0x875032,0xd7925f];
  const tone=(st,j)=>complexions[(j+st*3)%4];
  function body(g,st,j){
    const {box,disc,tube,upright}=g;
    const shirt=positions[st].vest,skin=tone(st,j);
    // Feet stay planted on the mat. The shoulders pitch toward the work.
    disc(0,.659,.007,.235,.192,0x314e5b,12);
    for(const s of sides){
      const y=.657+s*.048,x=.129*s;
      box(x,y-.034,.069,.124,.249,.112,rubber);
      box(x,y-.036,.022,.128,.255,.032,dark);
      tube([x,y,.107],[x*.93,y-.041,.498],.071,blue,8,.085);
      tube([x*.93,y-.041,.498],[x*.79,.665,.922],.093,dark,8,.113);
      tube([x,y,.162],[x,y-.005,.2],.078,steel,8);
    }
    tube([0,.666,.87],[0,.658,1.028],.184,blue,10,.176);
    tube([0,.657,.984],[0,.594,1.407],.185,shirt,12,.205);
    for(const z of [1.07,1.166]){
      const y=.657-(z-.984)*.148;
      tube([0,y,z],[0,y-.006,z+.037],.199,ivory,12,.199);
    }
    for(const s of sides)tube([s*.088,.486,1.206],[s*.12,.442,1.408],.029,ivory,6);
    box(0,.409,1.334,.018,.015,.141,blue);
    box(.093,.427,1.287,.074,.021,.069,blue);
    box(.093,.413,1.287,.053,.009,.038,silver);
    upright(0,.566,1.385,.148,.077,skin,9);
    tube([0,.517,1.459],[0,.542,1.655],.093,skin,10,.128);
    box(0,.429,1.569,.209,.063,.052,dark);
    box(0,.392,1.566,.151,.013,.029,0x558f9d);
    upright(0,.521,1.634,.031,.159,white,12);
    tube([0,.541,1.657],[0,.553,1.754],.14,ivory,12,.101);
    box(0,.554,1.751,.055,.174,.016,white);
  }
  function arm(g,s,skin,palm){
    const shoulder=[s*.182,.591,1.371];
    const wrist=[palm[0]+.018*s,palm[1]+.081,palm[2]+.026];
    // Two-link solution with an outward pole so the elbows clear the parcel.
    const d=wrist.map((v,i)=>v-shoulder[i]),len=hypot(...d),axis=d.map(v=>v/len);
    const pole=[s,.36,-.38+.59*clamp((palm[2]-1.15)/.25)],along=(.306**2-.291**2+len*len)/(2*len);
    const dot=pole.reduce((sum,v,i)=>sum+v*axis[i],0);
    const perp=pole.map((v,i)=>v-dot*axis[i]),k=sqrt(max(0,.306**2-along**2))/hypot(...perp);
    const elbow=shoulder.map((v,i)=>v+perp[i]*k+along*axis[i]);
    g.tube(shoulder,elbow,.082,blue,7,.063);
    g.tube(elbow,wrist,.065,skin,7,.039);
    g.tube(wrist,palm,.044,rubber,7,.05);
  }
  function task(g,st,j,progress,piece){
    const skin=tone(st,j);
    if(progress==null){
      for(const s of sides)arm(g,s,skin,[s*.142,.291,1.041]);
      return;
    }
    // Preserve dimensions where a box, label and hands can all fit this rig.
    // Tiny mailers and loads beyond the drawing envelope use a proxy.
    const fits=piece&&piece.length>=.24&&piece.length<=.92&&piece.width>=.15&&
      piece.width<=.66&&piece.height>=.10&&piece.height<=.48;
    const {length:l,width:w,height:h}=fits?piece:{length:.6,width:.38,height:.32};
    const t=clamp(progress),sweep=ease((t-.17)/.66),press=sin(PI*t)**2;
    const stroke=min(.202,.558-l/2,.12+.19*l);
    const x=st===1?stroke*(2*sweep-1):0,y=max(0,.255-w/2),top=.8+h;
    g.local(0,y,0,0,()=>machine.carton(g,{id:2+(st+j)%2,x,l,w,h}));
    const grip=[min(.21,l*.316),y+w*.5+.05,top-min(.05,.22*h)];
    if(st===1){
      // Both gloves contact the rear face, sliding the box along the table.
      for(const s of sides)arm(g,s,skin,[x+s*min(.147,.27*l),grip[1],grip[2]]);
    }else{
      arm(g,1,skin,grip);
      if(st===0){
        const u=l*(-.31+.22*sweep),v=y+.236*w,z=top+.201-.083*press;
        arm(g,-1,skin,[u,v+.059,z]);
        g.box(u,v+.034,z+.021,.092,.125,.064,dark);
        g.box(u,v-.033,z+.009,.078,.017,.044,teal);
        g.box(u,v-.043,z+.009,.056,.006,.023,mint);
        if(t>.21&&t<.8)g.tile(u,v,top+.003,.009,min(.138,w*.35),0x48ffe1);
      }else if(st===2){
        const u=l*(-.176+.098*sin(PI*2*t)),z=top+.169-.071*press;
        arm(g,-1,skin,[u,y+.128,z]);
        g.box(u,y+.084,z+.012,.144,.147,.031,blue);
        g.tile(u,y+.084,z+.029,.124,.124,mint);
      }else{
        // Touch down before the stroke, release after reaching the far end.
        const lift=1-ease(t/.17)*ease((1-t)/.17);
        const u=min(l,.67)*(-.316+.516*sweep),z=top+.054+.106*lift;
        arm(g,-1,skin,[u,y+.134,z+.048]);
        g.box(u,y+.062,z,.134,.087,.044,blue);
        g.tube([u,y-.031,z],[u,y+.035,z],.053,orange,12);
        g.tube([u,y-.035,z],[u,y+.038,z],.022,zinc,10);
      }
    }
  }
  function beacon(g,state,index,build){
    const {x,y,step}=positions[index],side=index===3?1:-1;
    const u=x+side*(step*2-.047),v=y+.457;
    if(build){
      g.box(u,y+.38,.698,.076,.206,.108,blue);
      g.upright(u,v,.734,.078,.059,lead,8);
      g.upright(u,v,.801,.736,.021,zinc,8);
      g.upright(u,v,1.517,.324,.055,dark,10);
      return;
    }
    // A single signal per area. A stopped area always overrides demand.
    const lit=state.down?2:state.waiting>0?1:state.active>0?0:-1;
    const colors=[mint,yellow,red],dim=[0x286863,0x986128,0x873f38];
    for(let k=0;k<3;k++){
      g.upright(u,v,1.539+.096*k,.086,.062,lit===k?colors[k]:dim[k],10);
      if(lit===k)g.upright(u,v,1.563+.096*k,.038,.064,[0xb5ffed,0xffef98,0xff9984][k],10);
    }
  }
  function station(g,pose,index,build){
    const {step,x,y,order}=positions[index],state=pose.stations[index];
    const n=min(4,state.servers);
    beacon(g,state,index,build);
    if(index===1&&pose.automated){
      if(build)machine.line(g);
      else machine.moving(g,pose.machine||idle);
      return;
    }
    for(let j=0;j<4;j++){
      const slot=order.indexOf(j),dx=x+(j-1.5)*step;
      g.local(dx,y,0,0,()=>{
        if(build){
          desk(g,index,j);
          g.tile(0,.666,.004,step-.102,.603,lead);
          if(slot<n)body(g,index,j);
        }else{
          const t=slot<n?state.progress[slot]:null;
          g.box(-.32,-.354,.667,.169,.006,.027,state.down?red:t!=null?mint:slot<n?yellow:steel);
          if(slot<n)task(g,index,j,t,state.pieces?.[slot]);
        }
      });
    }
  }
  function presets(canvas){
    const aspect=canvas.clientWidth/(canvas.clientHeight||1)||2;
    const wide=aspect>1.78;
    // Fit both ends of the cell at phone widths, then use the wider desktop
    // field of view to gain scale without cropping the front of the pad.
    const ratio=min(2.45,max(1/.578,aspect));
    return {
      overview:{yaw:wide?-.124:-.245,pitch:wide?.508:.626,distance:25.9,
        target:[-.203,1.145,.789],scale:ratio*25.9/16.974},
      intake:{yaw:-.444,pitch:.453,distance:7.93,target:[-4.74,.132,.97],scale:2.384},
      transfer:{yaw:-.282,pitch:.479,distance:7.8,target:[-.189,.024,.815],scale:2.339},
      exceptions:{yaw:.248,pitch:.412,distance:7.55,target:[.141,2.699,.954],scale:2.454},
      dispatch:{yaw:.448,pitch:.44,distance:7.9,target:[4.761,.143,.964],scale:2.416}
    };
  }
  function create(canvas){
    let layout,renderer,selected='overview',destroyed=false;
    const cameras=presets(canvas);
    function resize(){
      const p=presets(canvas);
      if(Math.abs(p.overview.scale-cameras.overview.scale)>.025||
        p.overview.pitch!==cameras.overview.pitch){
        Object.assign(cameras,p);
        if(selected==='overview')renderer?.view(selected);
      }
    }
    const watcher=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
    watcher?.observe(canvas);
    function draw(pose){
      if(destroyed)return;
      resize();
      const key=[pose.automated,...pose.stations.map(s=>min(4,s.servers))].join('/');
      if(key!==layout){
        // Bake shelves, desks, operators and the line once per layout.
        renderer?.destroy();
        renderer=scene.createCustom(canvas,{
          cameras,
          base(g){
            floor(g);equipment(g);
            for(let i=0;i<4;i++)station(g,pose,i,true);
          },
          moving(g,frame){
            for(let i=0;i<4;i++)station(g,frame,i,false);
          }
        });
        renderer.view(selected);layout=key;
      }
      renderer.draw(pose);
    }
    function view(key='overview'){
      if(!Object.hasOwn(presets(canvas),key))throw RangeError('Unknown workcell camera.');
      selected=key;renderer?.view(key);
    }
    function destroy(){destroyed=true;watcher?.disconnect?.();renderer?.destroy();renderer=null;}
    return {draw,view,zoom:k=>renderer?.zoom(k),turn:(x,y)=>renderer?.turn(x,y),
      refresh:()=>{resize();renderer?.refresh();},destroy};
  }
  return Object.freeze({create});
});
