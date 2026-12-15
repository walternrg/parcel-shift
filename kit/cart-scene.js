// A rigid deck, two transfer tables and one operator. All dimensions in metres.
// Every frame, including the walk-around, derives from the requested instant.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./hub-scene.js'));
  else root.ShiftCartScene=make(root.ShiftHubScene);
})(globalThis,function(scene){
  'use strict';
  const {PI,sin,cos,abs,min,max,round,sqrt,hypot}=Math;
  const sides=[-1,1],tau=2*PI;
  const white=0xf6faf9,steel=0x9badb7,alloy=0xd1dae0,silver=0xe6eef1,iron=0x577080,
    navy=0x233f54,ink=0x162d3d,black=0x202c38,teal=0x00827c,sea=0x05aba1,
    mint=0x72ffdb,gold=0xffba31,orange=0xff721b,sky=0x3687bd;
  const clamp=t=>max(0,min(1,t)),ease=t=>.5-.5*cos(PI*clamp(t));
  const deck=.705,handle=.836,grip=1.033,tyre=.106,reach=1.322;
  const turnRadius=.495,bend=PI/2*turnRadius,inset=.456,flat=2*(reach-turnRadius);
  const walkAround=2*inset+2*bend+flat;
  // Travel a rounded U around the free side of the cart. Arc length, not a
  // Bezier parameter, controls the pace and the positions of planted boots.
  function arc(s){
    if(s<inset)return [-reach,-s,-PI/2];
    s-=inset;
    if(s<bend){
      const a=s/turnRadius;
      return [-flat/2-turnRadius*cos(a),-inset-turnRadius*sin(a),a-PI/2];
    }
    s-=bend;
    if(s<flat)return [s-flat/2,-inset-turnRadius,0];
    s-=flat;
    if(s<bend){
      const a=s/turnRadius;
      return [flat/2+turnRadius*sin(a),-inset-turnRadius*cos(a),a];
    }
    return [reach,s-bend-inset,PI/2];
  }
  function route(p){
    const back=p.phase==='return'||p.phase==='turnOrigin';
    const turn=p.phase==='turnDock'||p.phase==='turnOrigin';
    if(!turn){
      const sign=back?-1:1;
      return {n:p.distance,s:back?p.distance-p.x:p.x,touch:1,
        path:t=>[(back?p.distance:0)+sign*(t-reach),0,back?PI:0]};
    }
    const t=clamp(p.progress);
    const touch=1-ease(t/.065)*ease((1-t)/.065);
    const yaw=PI/2*(1-ease((t-.045)/.117))+PI/2*(1-ease((1-t-.045)/.117));
    // Ease over the first and last 10% of the walking interval.
    const u=clamp((t-.145)/.71);
    const distance=u<.1?5*u*u:u>.9?.9-5*(1-u)**2:u-.05;
    return {n:walkAround,s:walkAround*distance/.9,touch,
      path:q=>{
        const [x,y,a]=arc(q);
        return [p.x+(back?-x:x),y,back?PI-a-yaw:a+yaw];
      }};
  }
  // Solve two rigid links given a preferred bending direction.
  function joint(a,b,upper,lower,pole){
    const d=b.map((v,i)=>v-a[i]),r=hypot(...d),u=d.map(v=>v/r);
    const h=(r*r+upper*upper-lower*lower)/(2*r);
    const dot=u[0]*pole[0]+u[1]*pole[1]+u[2]*pole[2];
    const v=pole.map((x,i)=>x-dot*u[i]);
    const m=sqrt(max(0,upper*upper-h*h))/hypot(...v);
    return a.map((x,i)=>x+u[i]*h+v[i]*m);
  }
  // Alternate support legs. The ankle on the ground has fixed world
  // coordinates until toe-off. First and final steps use half a stride.
  function rig(p){
    const {n,s,path,touch}=route(p),count=round(n/.574),step=n/count;
    const [x,y,a]=path(s),j=round(s/step),k=s/step;
    const u=clamp((k-max(j-.5,0))/(j===0||j===count?.5:1));
    const swing=ease(u);
    const lift=sin(PI*u)**2;
    const feet=sides.map((side,i)=>{
      const moving=j%2===i;
      function foot(q){
        const [X,Y,A]=path(min(n,max(0,q*step)));
        const dx=X-side*.107*sin(A)-x,dy=Y+side*.107*cos(A)-y;
        return [cos(a)*dx+sin(a)*dy,-sin(a)*dx+cos(a)*dy,A-a];
      }
      const r=moving?foot(j-1):foot(j),v=moving?foot(j+1):r;
      const [dx,dy,angle]=r.map((d,i)=>d+(v[i]-d)*swing);
      return {dx,dy,angle,h:moving?.099*lift:0};
    });
    const lean=touch*(.045+min(1,abs(p.v||0))*.048);
    const hips=.888+.028*lift*(j===0||j===count?.45:1)-.012*max(...feet.map(f=>abs(f.dx)/.3));
    const arms=[],legs=[];
    sides.forEach((side,i)=>{
      const f=feet[i],ankle=[f.dx,f.dy,f.h+.106],hip=[0,.095*side,hips];
      const knee=joint(hip,ankle,.428,.438,[1,side*.06,0]);
      legs.push({ankle,knee,hip});
      const shoulder=[lean,side*.194,hips+.47];
      const free=.077-.46*f.dx;
      const hand=[free*(1-touch)+(reach-handle)*touch,side*(.242-.046*touch),
        (hips-.067+.10*abs(f.dx))*(1-touch)+grip*touch];
      const wrist=[hand[0]-.066*touch,hand[1]+side*.013,hand[2]+.086-.054*touch];
      const elbow=joint(shoulder,wrist,.314,.282,[-.64,side*.59,-1]);
      arms.push({shoulder,elbow,wrist,hand});
    });
    return {x,y,a,feet,arms,legs,hips,lean};
  }
  // Oval cross-sections preserve the front-to-back proportions of a torso.
  function loft(g,rings,n=12){
    let last;
    for(const [z,x,y,w,d,color] of rings){
      const rim=Array.from({length:n},(_,i)=>g.pt(x+w*cos(tau*i/n),y+d*sin(tau*i/n),z));
      if(last)for(let i=0;i<n;i++)g.face(last[i],last[(i+1)%n],rim[(i+1)%n],rim[i],color);
      last=rim;
    }
    const [z,x,y,,,color]=rings.at(-1),c=g.pt(x,y,z);
    for(let i=0;i<n;i++)g.face(c,last[i],last[(i+1)%n],null,color);
  }
  function operator(g,p){
    const {box,tube,local,upright,disc}=g,{x,y,a,feet,arms,legs,hips,lean}=rig(p);
    const skin=0xc78b62,shirt=0x315a76,boot=0x604638,hi=0xfe8c2c;
    local(x,y,0,a,()=>{
      disc(.012,0,.009,.221,.163,0x91a2ac);
      feet.forEach(({dx,dy,angle,h},i)=>{
        local(dx,dy,h,angle,()=>{
          box(.048,0,.019,.268,.118,.038,black);
          box(.047,0,.062,.25,.114,.061,boot);
          box(-.009,0,.1,.141,.112,.069,boot);
          box(.145,0,.058,.074,.12,.052,ink);
          for(let m=0;m<3;m++)box(.06+.02*m,0,.093,.007,.082,.007,iron);
        });
        const {ankle,knee,hip}=legs[i];
        tube(hip,knee,.106,navy,8,.083);
        tube(knee,ankle,.081,navy,8,.064);
        const along=k=>ankle.map((v,i)=>v+(knee[i]-v)*k);
        tube(along(.17),along(.24),.073,alloy,8,.074);
        tube(along(.035),along(.085),.071,ink,8);
        const thigh=hip.map((v,i)=>v+(knee[i]-v)*.45);
        box(thigh[0],thigh[1]+sides[i]*.075,thigh[2],.11,.058,.125,shirt);
      });
      local(0,0,hips,0,()=>{
        loft(g,[[-.06,0,0,.119,.174],[.067,0,0,.13,.175,navy],[.105,.008,0,.136,.18,black],
          [.117,.01,0,.14,.187,hi],[.175,lean*.28,0,.142,.189,hi],
          [.209,lean*.35,0,.143,.19,white],[.264,lean*.52,0,.146,.192,hi],
          [.293,lean*.56,0,.147,.193,white],[.426,lean*.87,0,.143,.206,hi],
          [.483,lean,0,.124,.197,hi],[.512,lean,0,.083,.117,shirt]]);
        for(const sign of sides){
          g.pipe([[lean*.5+.126,.093*sign,.288],[lean+.089,.124*sign,.466],
            [lean,.113*sign,.502],[lean-.089,.124*sign,.466],[lean*.5-.126,.093*sign,.288]],.023,white);
        }
        box(lean+.117,-.063,.354,.014,.067,.067,navy);
        box(lean+.126,-.063,.358,.005,.058,.044,silver);
        local(lean+.036,0,0,-.08,()=>{
          upright(-.028,0,.472,.104,.07,skin,9);
          loft(g,[[.535,.044,0,.067,.067],[.566,.021,0,.094,.085,skin],
            [.651,0,0,.126,.098,skin],[.707,-.004,0,.131,.106,skin],
            [.758,-.016,0,.113,.093,boot]]);
          box(-.086,0,.651,.071,.162,.147,boot);
          box(.125,0,.625,.034,.032,.036,skin);
          box(.108,0,.664,.047,.181,.05,ink);
          box(.135,0,.667,.011,.148,.029,0x548998);
          for(const sign of sides){
            box(.045,sign*.096,.663,.144,.015,.023,ink);
            box(-.011,sign*.101,.63,.041,.025,.051,skin);
          }
          loft(g,[[.708,.023,0,.176,.14],[.729,.023,0,.176,.14,white],
            [.739,-.006,0,.15,.137,silver],[.816,-.012,0,.125,.107,white],
            [.834,-.012,0,.087,.08,white]]);
          box(0,0,.831,.191,.052,.018,silver);
          box(.12,0,.775,.018,.047,.04,teal);
        });
      });
      for(const {shoulder,elbow,wrist,hand} of arms){
        tube(shoulder,elbow,.076,shirt,8,.064);
        tube(elbow,wrist,.059,skin,8,.035);
        tube(wrist,hand,.044,ink,8,.052);
        box(...hand,.083,.091,.074,black);
        box(hand[0]+.012,hand[1],hand[2]+.033,.047,.073,.016,steel);
      }
    });
  }
  function wheel(g,x,y,angle){
    const {tube,disc,box,upright}=g,sign=Math.sign(y);
    function ring(y0,y1,r,c,n=14){tube([x,y+y0,tyre],[x,y+y1,tyre],r,c,n);}
    disc(x,y,.008,.116,.056,0x778d9c,14);
    ring(-.044,.044,tyre,black,18);
    ring(-.045,.045,.08,silver);
    ring(sign*.045,sign*.047,.066,teal);
    for(let i=0;i<5;i++){
      const t=angle+i*tau/5;
      const P=k=>[x+k*sin(t),y+sign*.048,tyre+k*cos(t)];
      tube(P(.019),P(.059),.008,alloy,5);
    }
    box(x,y,.238,.131,.143,.031,iron);
    upright(x,y,.252,.029,.056,steel,10);
    for(const s of sides){
      const u=y+s*.055;
      g.extrude([[x-.036,.098],[x+.036,.098],[x+.049,.228],[x-.049,.228]],u,.012,iron);
    }
    ring(-.069,.069,.022,alloy,8);
    ring(sign*.069,sign*.076,.014,navy,6);
    box(x+.096*Math.sign(x),y,.211,.084,.068,.014,orange);
  }
  function platform(g,p){
    const {box,local,tube,tile}=g;
    local(p.x,0,0,0,()=>{
      // Double-ended handrails and a welded underframe. Rollers run
      // perpendicular to the assisted side-loading direction.
      const angle=p.x/tyre;
      for(const s of sides){
        for(const t of sides){
          wheel(g,s*.639,t*.273,angle);
          box(s*.645,t*.278,.422,.057,.057,.284,iron);
          tube([s*.642,t*.281,.311],[s*.289,t*.281,.551],.021,steel,6);
          box(s*.641,t*.284,.53,.077,.074,.061,teal);
          box(s*.635,t*.282,.289,.162,.147,.021,alloy);
          tube([s*.776,t*.287,.546],[s*handle,t*.287,.767],.018,iron,8);
          tube([s*handle,t*.287,.767],[s*handle,t*.287,grip],.018,steel,8);
          box(s*.758,t*.337,.596,.078,.056,.079,ink);
        }
        box(0,s*.279,.308,1.41,.071,.041,teal);
        box(s*.648,0,.307,.07,.55,.042,teal);
        box(s*.775,0,.599,.049,.704,.113,teal);
        box(0,s*.328,.599,1.52,.061,.118,sea);
        box(0,s*.361,.568,1.491,.006,.018,teal);
        box(0,s*.361,.641,1.491,.006,.012,alloy);
        for(let i=-1;i<=1;i++){
          box(i*.55,s*.363,.608,.124,.008,.031,i?gold:white);
          box(i*.55,s*.369,.608,.061,.006,.02,i?orange:ink);
        }
        tube([s*handle,-.292,grip],[s*handle,.292,grip],.019,steel,9);
        for(const t of sides){
          tube([s*handle,t*.115,grip],[s*handle,t*.274,grip],.026,ink,9);
          tube([s*handle,t*.105,grip],[s*handle,t*.117,grip],.026,orange,9);
        }
      }
      box(0,0,.659,1.6,.72,.026,navy);
      for(let i=-4;i<=4;i++){
        const y=.08*i;
        tube([-.791,y,deck-.034],[.791,y,deck-.034],.034,i%2?alloy:steel,8,.034,false);
      }
      for(const s of sides){
        box(s*.793,0,.677,.014,.719,.046,teal);
        tile(s*.793,0,.701,.014,.719,sea);
      }
    });
  }
  function parcels(g,p){
    const {box,tile,local}=g;
    const y=p.phase==='loading'?2*(1-ease(p.progress)):p.phase==='unloading'?2*ease(p.progress):0;
    if(!['loading','outbound','unloading'].includes(p.phase))return;
    p.pieces.forEach(({length:l,width:w,height:h},i)=>{
      const x=p.x+(p.pieces.length===1?0:i?.4:-.4);
      local(x,y,deck,0,()=>{
        const strip=.096*w,L=min(.168,l*.43),D=min(.112,w*.33,h*.51);
        box(0,0,h/2,l,w,h,i?0xd8a56d:0xef8c39);
        tile(0,0,h+.0007,l,strip,0xffc579);
        tile(0,0,h+.001,l,strip*.041,0xaa6b48);
        for(const s of sides){
          box(s*(l/2+.0003),0,h*.864,.0005,strip,h*.271,0xf7c587);
          tile(0,s*w*.488,h+.0003,l,w*.003,0xa15e36);
        }
        const u=-.217*l,v=.246*w,z=.54*h;
        tile(u,v,h+.001,L,D,white);
        box(u,-w/2-.0005,z,L,.001,D,white);
        for(let k=0;k<13;k++){
          const d=(.012+.009*(k*3%5))*L,b=u+L*(k-6)*.06;
          tile(b,v,h+.0015,d,D*.521,ink);
          box(b,-w/2-.0014,z,d,.001,D*.521,ink);
        }
        tile(l*.334,w*.289,h+.001,L*.36,D*.65,teal);
        for(const a of [-.01,.01])box(l*(.294+a*6),-w/2-.0006,h*.53,l*.027,.001,h*.231,0x976549);
      });
    });
  }
  // Recessed loading portals with enclosed rear feeds. A unit crosses
  // through the portal mouth rather than appearing on an unattended cart.
  function port(g,x,color,num){
    const {box,local,tube,tile,upright}=g;
    local(x,0,0,0,()=>{
      box(0,1.673,.559,1.661,2.536,.136,navy);
      for(let i=0;i<23;i++){
        const y=.431+i*.09;
        tube([-.802,y,deck-.04],[.802,y,deck-.04],.04,i%3?alloy:steel,8,.04,false);
      }
      for(const s of sides){
        for(const y of [.52,1.427,2.698]){
          box(s*.715,y,.265,.086,.095,.526,iron);
          box(s*.715,y,.037,.16,.15,.074,navy);
        }
        box(s*.734,1.58,.184,.06,2.26,.068,steel);
        box(s*.821,1.47,.625,.035,2.21,.154,color);
        box(s*.953,2.042,1.026,.187,1.53,2.052,alloy);
        box(s*.946,1.282,1.037,.218,.109,2.074,navy);
        box(s*.946,1.194,.476,.256,.18,.909,gold);
        box(s*.946,1.175,.094,.278,.234,.188,ink);
        box(s*.946,1.187,.68,.261,.188,.13,navy);
        box(s*.946,1.212,1.169,.166,.078,.283,iron);
        box(s*.946,1.168,1.211,.132,.012,.103,ink);
        box(s*.946,1.157,1.211,.097,.012,.044,mint);
        box(s*.946,1.164,1.092,.069,.015,.06,orange);
        box(s*.871,1.493,1.148,.082,.089,.876,ink);
      }
      box(0,2.665,1.149,1.794,.06,.91,black);
      // Flexible strip curtain. Even the widest carton starts and finishes
      // behind the curtain, out of sight on the enclosed conveyor.
      for(let i=0;i<14;i++)box((i-6.5)*.119,1.577,1.13,.12,.013,.85,i%2?ink:black);
      box(0,2.038,1.827,1.95,1.489,.469,steel);
      box(0,1.708,1.614,1.678,.62,.131,iron);
      box(0,1.276,1.825,2.121,.167,.493,navy);
      box(0,1.183,1.608,1.824,.041,.068,color);
      box(0,1.153,1.582,1.594,.027,.013,white);
      box(0,1.182,1.834,1.984,.051,.344,color);
      // Large geometric 01 and 02 numerals, with direction chevrons.
      function glyph(x,v){
        const segments=[[0,1],[1,.5],[1,-.5],[0,-1],[-1,-.5],[-1,.5],[0,0]];
        segments.forEach(([i,j],k)=>{
          if(['1111110','0110000','1101101'][v][k]==='1')
            box(x+i*.058,1.151,1.837+j*.114,i?.027:.131,.018,i?.132:.028,white);
        });
      }
      glyph(-.105,0);glyph(.085,num);
      for(const s of sides)for(let i=0;i<3;i++){
        const u=s*(.42+i*.13);
        for(const t of sides)
          tube([u-.037,1.141,1.837+t*.062],[u+.037,1.141,1.837],.015,white,5);
      }
      box(0,.42,.587,1.646,.064,.135,color);
      box(0,.398,.682,1.599,.075,.044,steel);
      for(const s of sides){
        box(s*.645,.389,.591,.196,.02,.056,gold);
        for(let i=-1;i<2;i++)box(s*.645+.056*i,.378,.591,.022,.01,.055,ink);
        box(s*.649,.451,.332,.092,.071,.217,iron);
      }
      upright(.939,1.387,2.069,.221,.029,alloy,10);
      upright(.939,1.387,2.284,.224,.066,ink,10);
    });
  }
  function room(g,d){
    const {tile,box,local}=g,w=d+4.6,n=Math.ceil(w/2.15),panel=w/n;
    box(d/2,.345,-.145,w,5.57,.29,steel);
    tile(d/2,.345,0,w,5.57,0xc1cdd3);
    tile(d/2,0,.001,w,2.92,0xd7e0e3);
    for(let i=1;i<n;i++)tile(-2.3+panel*i,.345,.002,.009,5.57,0xadbcc4);
    for(const y of [-1.87,1.45])tile(d/2,y,.002,w,.009,0x9aaeb8);
    for(const y of [-1.46,.394])tile(d/2,y,.003,w-.23,.038,white);
    const steps=Math.ceil(w/.44);
    for(let i=0;i<steps;i++)tile(-2.3+(i+.5)*w/steps,-1.46,.004,.215,.046,gold);
    for(const [x,c] of [[0,sky],[d,teal]]){
      tile(x,0,.003,1.748,.76,c);
      tile(x,0,.004,1.651,.658,0xd3dfe3);
      for(const s of sides)tile(x+.784*s,-.521,.004,.052,.206,c);
    }
    // Discrete ruler marks and arrows stay fixed under the follow camera.
    for(let i=0;i<d-.05;i++){
      const b=i%5===0;
      tile(i,-1.289,.004,b?.071:.031,b?.276:.135,b?navy:iron);
    }
    tile(d,-1.289,.004,.071,.276,navy);
    for(let i=0;i<Math.ceil(d/2);i++){
      const x=(i+.5)*d/Math.ceil(d/2);
      tile(x,-1.941,.003,.72,.077,white);
      for(const s of sides)local(x+.369,-1.941,0,.673*s,()=>tile(-.174,0,.004,.353,.079,white));
    }
    // Structural bays, raised glazing, utilities and guarded wall lights.
    box(d/2,3.009,1.33,w,.149,2.66,alloy);
    box(d/2,2.859,.248,w,.158,.496,steel);
    box(d/2,2.861,2.601,w,.25,.146,navy);
    for(let i=0;i<n;i++){
      const x=-2.3+(i+.5)*panel;
      for(let k=-2;k<=2;k++)box(x+k*.193*panel,2.924,1.104,.025,.033,1.242,0xb7c7d0);
      box(x,2.908,2.092,panel-.076,.082,.718,iron);
      for(const s of sides){
        box(x+s*panel*.23,2.854,2.082,panel*.431,.056,.642,0x9fc6d2);
        box(x+s*panel*.23,2.819,1.871,panel*.431,.027,.212,0x86b4c3);
      }
      box(x,2.857,1.672,panel,.193,.086,white);
      box(x,2.759,1.592,panel,.097,.057,orange);
      box(x,2.618,2.506,panel*.667,.263,.086,iron);
      box(x,2.609,2.464,panel*.635,.218,.039,white);
      box(x,2.463,2.48,panel*.635,.034,.045,white);
      for(const s of sides)box(x+s*panel*.25,2.735,2.566,.04,.297,.06,navy);
    }
    for(let i=0;i<=n;i++){
      const x=-2.24+(w-.12)*i/n;
      box(x,2.904,1.318,.125,.143,2.636,iron);
      if(min(abs(x),abs(x-d))>1.2){
        box(x,2.781,1.314,.172,.174,2.628,navy);
        box(x,2.671,.343,.212,.166,.686,gold);
      }
    }
    if(d>=6.8){
      const L=d-3.012,h=round(L/2.39);
      for(let i=0;i<h;i++){
        const x=1.506+(i+.5)*L/h;
        const len=L/h-.069;
        box(x,2.015,.56,len,.685,1.114,steel);
        box(x,2.016,1.114,len+.033,.754,.072,silver);
        for(const s of sides){
          box(x+s*len*.242,1.664,.55,len*.467,.046,.922,alloy);
          box(x+s*.084,1.632,.652,.04,.023,.169,iron);
          box(x+s*len*.38,1.632,.234,len*.139,.021,.052,iron);
        }
        box(x,1.659,.092,len,.101,.142,navy);
        // Empty material bins, recessed panels and warning strip.
        for(const s of sides){
          const u=x+s*.367;
          box(u,2,1.164,.624,.519,.033,teal);
          for(const t of sides){
            box(u+t*.301,2,1.28,.022,.515,.232,sea);
            box(u,2+t*.243,1.28,.602,.029,.232,teal);
          }
          box(u,1.734,1.284,.183,.018,.075,white);
          box(u,1.711,1.287,.131,.019,.025,iron);
        }
      }
      for(const z of [.313,.633])g.tube([1.51,1.268,z],[d-1.51,1.268,z],.036,gold,8);
      for(let i=0;i<=h;i++){
        const x=1.506+i*L/h;
        box(x,1.268,.362,.084,.086,.724,gold);
        box(x,1.268,.072,.138,.142,.144,navy);
      }
    }
    port(g,0,sky,1);port(g,d,teal,2);
  }
  function beacons(g,p){
    for(const i of [0,1]){
      const x=(i?p.distance:0)+.939;
      const signal=i?p.phase==='unloading':p.phase==='loading';
      g.upright(x,1.387,2.296,.084,.068,signal?mint:teal,10);
      g.upright(x,1.387,2.404,.084,.068,!i&&p.waiting>0?gold:iron,10);
    }
  }
  // Scale positions and camera together for long aisles so the 38 texel/m
  // fixed light atlas covers both distant portals at all configured lengths.
  const factor=d=>min(1,24/(d+4.6));
  function fit(g,d){
    const k=factor(d);
    for(let i=0;i<g.a.length;i+=6){
      g.a[i]=2.4+k*(g.a[i]-d/2);g.a[i+1]*=k;g.a[i+2]*=k;
    }
  }
  function presets(canvas,d){
    const k=factor(d),aspect=canvas.clientWidth/(canvas.clientHeight||1)||2;
    const ratio=max(1/.578,aspect);
    const pos=(x,y,z)=>[2.4+k*(x-d/2),k*y,k*z];
    const W=d+4.6,D=1.825*W;
    return {
      overview:{target:pos(d/2-.154,.112,.659),distance:k*D,yaw:-.209,pitch:.529,
        scale:min(ratio*D/(W*1.138),D*min(1,aspect*.578)/5.716)},
      follow:{target:pos(0,0,.857),distance:k*5.88,yaw:.413,pitch:.312,scale:min(2.45,ratio*1.39)},
      origin:{target:pos(-.115,.524,.926),distance:k*7.51,yaw:.443,pitch:.493,scale:2.206},
      dock:{target:pos(d+.062,.531,.938),distance:k*7.51,yaw:-.437,pitch:.493,scale:2.192}
    };
  }
  function create(canvas){
    let renderer,d,selected='overview',destroyed=false,aspect,x=0,y=0;
    const cameras={};
    function focus(){
      // The renderer retains this target array. Move it in place so orbit
      // and zoom persist as the deck moves through the aisle.
      cameras.follow.target[0]=2.4+factor(d)*(x-d/2);
      cameras.follow.target[1]=factor(d)*y;
    }
    function resize(){
      if(!renderer||destroyed)return;
      const a=canvas.clientWidth/(canvas.clientHeight||1);
      if(abs(a-aspect)>.003){
        aspect=a;Object.assign(cameras,presets(canvas,d));
        focus();renderer.view(selected);
      }
    }
    function draw(p){
      if(destroyed)return;
      x=p.x;
      // Give the operator room in the foreground during a walk-around.
      const turning=p.phase==='turnOrigin'||p.phase==='turnDock';
      y=turning?-.76*ease(3*min(p.progress,1-p.progress)):0;
      if(!renderer||p.distance!==d){
        d=p.distance;aspect=canvas.clientWidth/(canvas.clientHeight||1);
        renderer?.destroy();Object.assign(cameras,presets(canvas,d));
        renderer=scene.createCustom(canvas,{
          cameras,
          base(g){room(g,d);fit(g,d);},
          moving(g,frame){
            beacons(g,frame);platform(g,frame);parcels(g,frame);operator(g,frame);fit(g,d);
          }
        });
        renderer.view(selected);
      }
      resize();focus();renderer.draw(p);
    }
    function view(key='overview'){
      if(!['overview','follow','origin','dock'].includes(key))throw RangeError('Unknown cart view.');
      selected=key;renderer?.view(key);
    }
    const watcher=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;
    watcher?.observe(canvas);
    return {draw,view,zoom:k=>renderer?.zoom(k),turn:(yaw,pitch)=>renderer?.turn(yaw,pitch),
      refresh(){resize();renderer?.refresh();},
      destroy(){destroyed=true;watcher?.disconnect?.();renderer?.destroy();renderer=null;}};
  }
  return Object.freeze({create});
});
