/* A two-module roller line, drawn in metres. The front guide and belt
 * cover are cut away to expose the transmission. All rotating witnesses
 * follow the integrated zone travel, even when a carton slips or stops. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./hub-scene.js'));
  else root.ShiftMachineScene=make(root.ShiftHubScene);
})(globalThis,function(scene){
  'use strict';
  const {sin,cos,PI,min}=Math;
  const steel=0x98aab4,zinc=0xc6d2d8,silver=0xe0e9eb,lead=0x536a7a,
    dark=0x132c3c,blue=0x264658,sea=0x008a89,mint=0x39e6bd,teal=0x087575,
    rubber=0x222e38,white=0xf9fcfc,yellow=0xffb332,orange=0xff611c,red=0xf74b31;
  const sides=[-1,1],pitch=.12,radius=.025,axle=.8-radius,head=.0215;
  const stations=[-2.4,-1.2,0,1.2],middle=i=>pitch*(i+.5);
  const cameras={
    overview:{yaw:-.382,pitch:.48,distance:7.58,target:[-.13,-.175,.279],scale:2.011},
    drive:{yaw:-.58,pitch:.65,distance:2.2,target:[.54,-.242,.784],scale:4.05},
    sensor:{yaw:.51,pitch:.49,distance:2.7,target:[.89,-.035,.855],scale:2.97},
    side:{yaw:0,pitch:.133,distance:6.55,target:[0,0,.61],scale:2.04},
    top:{yaw:0,pitch:PI/2,distance:6.5,target:[0,0,.49],scale:1.94}
  };
  function pad(g){
    const {tile}=g;
    // The pitch limit always keeps the camera above the pad. Draw its
    // top once without a second hidden full-screen underside.
    tile(0,-.1425,0,5.63,2.445,0xc6d1d6);
    const rim=[[2.815,-1.365],[2.815,1.08],[-2.815,1.08],[-2.815,-1.365]];
    rim.forEach((p,i)=>{
      const q=rim[(i+1)%4];
      g.face([...p,-.025],[...q,-.025],[...q,0],[...p,0],0xc6d1d6);
      g.face([...p,-.108],[...q,-.108],[...q,-.025],[...p,-.025],0x8499a5);
    });
    for(const x of [-1.8,0,1.8])tile(x,-.1425,.0003,.003,2.443,0xa3b4bc);
    tile(0,0,.0003,5.626,.004,0xa3b4bc);
    // Maintenance boundary, expansion joints and anchor shadows.
    for(const s of sides){
      const y=s*.744;
      tile(0,y,.0005,5.262,.025,white);
      tile(s*2.619,0,.0005,.025,1.473,white);
      for(let i=-13;i<=13;i++)tile(.188*i,y,.001,.088,.026,yellow);
    }
    for(const x of [-1.8,-.6,.6,1.8]){
      const y=-1.038;
      tile(x-.027,y,.001,.23,.026,white);
      for(const s of sides)g.local(x+.092,y,0,-s*.61,()=>tile(-.049,0,.001,.099,.027,white));
    }
  }
  function stand(g,x){
    const {box,tube,upright,extrude,disc}=g;
    box(x,0,.243,.051,.625,.048,blue);
    box(x,0,.251,.052,.621,.006,steel);
    box(x,0,.651,.066,.633,.043,lead);
    for(const s of sides){
      const y=.316*s;
      disc(x,y,.001,.135,.118,0xa3b5bd);
      disc(x,y,.0015,.115,.103,0x889ba7);
      box(x,y,.009,.18,.13,.016,rubber);
      box(x,y,.02,.18,.13,.008,steel);
      for(const d of sides)upright(x+.065*d,y,.024,.012,.013,lead,6);
      upright(x,y,.024,.085,.015,zinc);
      for(const h of [.024,.069])upright(x,y,h,.015,.026,lead,6);
      box(x,y,.096,.087,.084,.028,dark);
      box(x,y,.37,.069,.066,.523,blue);
      box(x,y+s*.033,.37,.042,.003,.518,lead);
      box(x,y+s*.035,.37,.014,.002,.518,dark);
      box(x,y,.641,.098,.076,.081,teal);
      for(const d of sides){
        const q=x+d*.034;
        extrude([[q,.541],[q+d*.103,.638],[q,.638]],y,.017,blue);
      }
      for(const z of [.222,.263,.625])tube([x,y+s*.035,z],[x,y+s*.045,z],.011,zinc,6);
    }
  }
  function frame(g){
    const {box,tube,pipe}=g;
    for(const x of [-2.221,-1.2,0,1.2,2.221])stand(g,x);
    // Two 2.4 m modules with a bolted splice where they meet.
    for(const side of sides){
      for(const d of sides){
        const x=1.2*d;
        box(x,side*.34,.734,2.396,.019,.108,blue);
        box(x,side*.336,.672,2.394,.028,.016,dark);
        box(x,side*.34,.791,2.398,.02,.008,steel);
        box(x,side*.343,.688,2.393,.015,.012,sea);
        box(x,side*.312,.657,2.39,.056,.016,lead);
        box(x,side*.312,.625,2.391,.045,.048,dark);
        box(x,side*.336,.624,2.388,.003,.012,lead);
        box(2.394*d,side*.34,.729,.014,.027,.133,rubber);
        // Back guide, 300 mm off axis. Lens openings break the rail.
        if(side>0){
          for(const d of [-1.084,-.55,-.102,.15,.635,1.083]){
            const u=x+d;
            box(u,.326,.822,.024,.051,.083,zinc);
            tube([u,.35,.811],[u,.357,.811],.007,blue,6);
          }
          for(const [u,w] of [[-.825,.75],[.2,1.1],[1.025,.35]]){
            box(x+u,.307,.844,w,.014,.038,lead);
            box(x+u,.308,.865,w,.016,.006,silver);
          }
        }
      }
      // Short exposed bundle at the connector between cable trays.
      for(let i=0;i<3;i++){
        const y=side*(.297+.014*i);
        pipe([[-.089,y,.612],[-.063,y,.581],[-.02,y,.575],[.06,y,.581],[.089,y,.612]],.005,i===0?orange:dark);
      }
      box(0,side*.355,.72,.19,.011,.071,steel);
      for(const d of sides)for(const h of [.703,.736])
        tube([.068*d,side*.36,h],[.068*d,side*.368,h],.009,blue,6);
    }
    // Brackets for the auxiliary pivot stop, entirely outside the lane.
    box(1.167,.364,.81,.089,.039,.148,blue);
    box(1.167,.362,.907,.074,.042,.046,teal);
    g.upright(1.167,.356,.921,.05,.021,zinc,14);
    g.upright(1.167,.356,.966,.011,.016,lead,6);
  }
  function cabinet(g){
    const {box,tube,pipe}=g;
    // Rail-hung control cabinet, e-stop bezel and two cable glands.
    for(const x of [-.884,-.519]){
      box(x,-.32,.528,.049,.038,.191,lead);
      tube([x,-.338,.587],[x,-.357,.587],.009,zinc,6);
      pipe([[x,-.327,.561],[x,-.327,.609],[x+.05,-.305,.626]],.007,rubber);
    }
    box(-.701,-.267,.385,.488,.209,.379,steel);
    box(-.701,-.374,.385,.478,.016,.362,dark);
    box(-.701,-.385,.385,.474,.016,.356,silver);
    for(const z of [.274,.503])box(-.932,-.397,z,.014,.023,.059,lead);
    box(-.501,-.401,.363,.018,.022,.076,lead);
    for(let i=0;i<5;i++)box(-.81,-.395,.239+.013*i,.131,.008,.006,lead);
    box(-.807,-.398,.456,.165,.012,.106,blue);
    box(-.807,-.405,.456,.145,.003,.085,teal);
    for(let i=0;i<4;i++){
      box(-.856,-.407,.432+.015*i,.016,.003,.006,silver);
      box(-.808,-.407,.432+.015*i,.056,.003,.006,mint);
    }
    const hub=(x,z,y,len,r,c)=>tube([x,-y,z],[x,-y-len,z],r,c,16);
    hub(-.61,.452,.394,.011,.052,yellow);
    hub(-.61,.452,.405,.023,.021,rubber);
    hub(-.61,.452,.428,.024,.032,red);
    hub(-.61,.452,.452,.003,.025,0xff7557);
    for(const x of [-.649,-.572]){
      hub(x,.303,.393,.014,.019,dark);
      hub(x,.303,.407,.006,.013,x<-.6?sea:silver);
    }
  }
  function faceplate(g,x,i){
    const {box}=g;
    // Zone addresses are placed on physical plaques, visible on close inspection.
    box(x,-.354,.727,.135,.008,.065,teal);
    const digits=['abcdef','bc','abged','abgcd','fgbc'];
    for(const n of [0,1]){
      const u=x-.037+.031*n;
      for(const k of digits[n?i+1:0]){
        if('adg'.includes(k))box(u,-.359,k==='a'?.746:k==='g'?.727:.708,.021,.003,.004,white);
        else box(u+('bc'.includes(k)?.01:-.01),-.359,.727+('bf'.includes(k)?.01:-.01),.004,.003,.019,white);
      }
    }
    for(const d of sides)g.extrude([[x+.022,.727+d*.016],[x+.042,.727],[x+.022,.727]],-.359,.003,mint);
  }
  function sensor(g,x){
    const {box,tube,pipe}=g;
    for(const s of sides){
      box(x,s*.343,.813,.038,.018,.094,zinc);
      box(x,s*.327,.824,.044,.048,.007,lead);
      box(x,s*.324,.851,.038,.036,.049,dark);
      box(x,s*.324,.875,.036,.035,.004,sea);
      tube([x,s*.306,.85],[x,s*.301,.85],.012,lead,12);
      tube([x,s*.302,.85],[x,s*.3005,.85],.008,s<0?red:mint,10);
      pipe([[x+.01,s*.341,.847],[x+.025,s*.358,.827],[x+.025,s*.365,.73],
        [x+.042,s*.365,.708],[x+.083,s*.365,.701],[x+.096,s*.339,.701]],.004,rubber);
    }
  }
  function roller(g,x,motor){
    const {tube,box}=g;
    const spindle=(a,b,r,c,n,cap=false)=>tube([x,a,axle],[x,b,axle],r,c,n,r,cap);
    // A zinc shell spans the usable bed. Its polygon includes the top tangent.
    const pt=(k,y)=>[x+radius*sin(k*PI/12),y,axle+radius*cos(k*PI/12)];
    const left=motor?-.248:-.285,right=motor?.26:.299;
    for(let k=0;k<24;k++){
      // Distinct facets of the galvanized tube catch the overhead light.
      const c=k===22?0xdfe8eb:k===2?0xf2f7f9:k===3?0xd3e1e7:motor?0xa0b8c6:0xbecdd6;
      g.face(pt(k,left),pt(k+1,left),pt(k+1,right),pt(k,right),c);
      g.face(pt(k,-.285),[x,-.285,axle],pt(k+1,-.285),null,steel);
      g.face(pt(k,.299),pt(k+1,.299),[x,.299,axle],null,steel);
    }
    spindle(-.316,-.285,head,lead,12,true);
    spindle(-.331,-.316,.009,zinc,8);
    spindle(.299,.309,.022,dark,12,true);
    spindle(.309,.331,.007,zinc,8);
    for(const s of sides)spindle(s*.35,s*.355,.009,zinc,6,true);
    if(motor){
      spindle(-.285,-.248,radius,sea,24);
      spindle(.26,.299,radius,sea,24);
      spindle(-.355,-.366,.014,teal,12,true);
      spindle(-.366,-.382,.008,zinc,6,true);
      g.pipe([[x,-.382,axle],[x,-.392,.769],[x,-.398,.753],
        [x,-.398,.698],[x+.02,-.398,.674],[x+.045,-.389,.655],[x+.045,-.361,.655]],.005,dark);
      box(x+.044,-.35,.645,.156,.029,.07,rubber);
      box(x+.044,-.366,.645,.145,.006,.058,lead);
      for(let k=0;k<3;k++)spindle(-.29-k*.01,-.291-k*.01,head+.0002,dark,10);
      for(let k=0;k<4;k++){
        const u=x+.013+.03*k;
        tube([u,-.369,.643],[u,-.378,.643],.01,dark,8);
        tube([u,-.378,.643],[u,-.38,.643],.006,zinc,8);
      }
    }
  }
  const channel=j=>j%2?-.308:-.293;
  // Alternating PolyVee tracks couple adjacent heads within a single zone.
  // The rib profile is hidden on the inside. The smooth back wraps both ends.
  function belt(g,x,y){
    const r=head+.0028,w=.008;
    for(const s of sides){
      g.box(x+pitch/2,y,axle+s*(head+.0014),pitch,w,.0028,rubber);
      const u=s<0?x:x+pitch;
      let a=s<0?PI:0;
      for(let i=0;i<6;i++){
        const b=a+PI/6;
        const p=(v,d)=>[u+r*sin(v),y+d*w/2,axle+r*cos(v)];
        g.face(p(a,-1),p(b,-1),p(b,1),p(a,1),rubber);a=b;
      }
    }
  }
  function base(g){pad(g);line(g);}
  function line(g){
    frame(g);cabinet(g);
    stations.forEach((start,i)=>{
      for(let j=0;j<10;j++){
        const x=start+middle(j);
        roller(g,x,j===4);
        if(j<9)belt(g,x,channel(j));
      }
      faceplate(g,start+.222,i);
      sensor(g,start+.8);
    });
  }
  function carton(g,{x,l,w,h,id,cg,offset}){
    const {box,tile}=g,z=.8+h;
    const accent=id===1,coat=accent?0xf87329:cg!==undefined?0x19887c:id%2?0xc79059:0xe3ac70;
    const seam=accent?0xc6531d:0x996236,tape=accent?0xffaa65:0xf0c78a;
    const t=min(.05,l*.15,w*.22),lip=min(.052,h*.31);
    box(x,0,.8+h/2,l,w,h,coat);
    if(cg!==undefined){
      // Project each center of mass onto both side faces, in body coordinates.
      const r=min(.028,cg,h-cg,l/2-Math.abs(offset));
      for(const s of sides){
        const y=s*(w/2+.002),u=x+offset,v=.8+cg;
        box(u,y,v,r*2,.0008,r*.31,dark);
        box(u,y,v,r*.31,.0008,r*2,dark);
        box(u,y+s*.0007,v,r*1.85,.0004,r*.14,white);
        box(u,y+s*.0007,v,r*.14,.0004,r*1.85,white);
      }
    }
    for(const s of sides){
      tile(x,s*(w/2-.004),z+.0004,l,.0017,seam);
      box(x+s*(l/2+.0003),0,z-lip/2,.0008,t,lip,tape);
      box(x+s*(l/2+.0007),0,z-lip/2,.0005,.001,lip,seam);
    }
    tile(x,0,z+.0006,l,t,tape);
    tile(x,0,z+.0009,l,.001,seam);
    // The top and front labels share one print pattern for the same id.
    const a=min(.145,l*.42),b=min(.094,w*.34,h*.6);
    const u=x-l*.201,v=w*.236,H=.8+h*.515;
    tile(u,v,z+.001,a,b,white);
    box(u,-w/2-.0004,H,a,.001,b,white);
    for(let i=0;i<15;i++){
      const k=(i*7+id)%5;
      const left=u+a*(i-7)*.052,d=a*(.011+.008*k);
      tile(left,v+b*.172,z+.0015,d,b*.35,dark);
      box(left,-w/2-.001,H-b*.172,d,.0008,b*.35,dark);
    }
    for(let i=0;i<3;i++){
      const q=a*(.51-.105*i);
      tile(u-a*.414+q/2,v-b*(.12+.097*i),z+.0015,q,b*.048,lead);
      box(u-a*.414+q/2,-w/2-.001,H+b*(.12+.097*i),q,.0008,b*.048,lead);
    }
    tile(u+a*.306,v-b*.204,z+.0015,a*.202,b*.305,blue);
    box(u+a*.306,-w/2-.001,H+b*.204,a*.202,.001,b*.305,blue);
    for(const s of sides){
      const y=-w/2-.0008,X=x+l*.308+s*.016;
      box(X,y,H,.007,.001,b*.48,seam);
      g.extrude([[X-.012,H+b*.2],[X+.012,H+b*.2],[X,H+b*.355]],y,.001,seam);
    }
    box(x+l*.308,-w/2-.0007,H-b*.314,.061,.001,.005,seam);
  }
  function stop(g,jam){
    // The blade pivots outside the 600 mm clear channel. When deployed,
    // the leading face is at 1.167 − .017 = 1.150 m.
    g.local(1.167,.356,0,jam?0:PI/2,()=>{
      // The stripes and steel face share the same contact plane.
      g.box(0,-.00925,.899,.034,.0375,.056,yellow);
      for(let k=0;k<11;k++){
        const y=-.039-.056*k;
        g.box(0,y,.899,.034,.022,.056,dark);
        g.box(0,y-.028,.899,.034,.034,.056,yellow);
      }
      g.box(0,-.64075,.899,.034,.0135,.056,yellow);
    });
  }
  function witnesses(g,start,travel){
    const a=travel/radius;
    const span=2*(pitch+PI*head),arc=PI*head;
    for(let j=0;j<10;j++){
      const x=start+middle(j);
      // Two short painted index lines at opposite angles on each shell.
      // Cylinder centres never move, only the azimuth changes.
      const phase0=a+(j-4)*.46;
      for(const f of [phase0,phase0+PI]){
        const p=(b,y)=>[x+.02526*sin(b),y,axle+.02526*cos(b)];
        const y=-.281;
        const c=j===4?orange:0x698392;
        g.face(p(f-.115,y),p(f+.115,y),p(f+.115,-.203),p(f-.115,-.203),c);
        g.face(p(f-.115,.208),p(f+.115,.208),p(f+.115,.291),p(f-.115,.291),c);
      }
      if(j===9)continue;
      // Track the belt splice along both straight runs and around the pulleys.
      const y=channel(j),phase=travel*head/radius+j*.049;
      function point(offset,side){
        const t=((phase+offset)%span+span)%span;
        let dx,dz;
        if(t<pitch){dx=t;dz=.0245;}
        else if(t<pitch+arc){dx=pitch+.0245*sin((t-pitch)/head);dz=.0245*cos((t-pitch)/head);}
        else if(t<2*pitch+arc){dx=2*pitch+arc-t;dz=-.0245;}
        else {dx=-.0245*sin((t-2*pitch-arc)/head);dz=-.0245*cos((t-2*pitch-arc)/head);}
        return [x+dx,y+side*.004,axle+dz];
      }
      g.face(point(0,-1),point(.005,-1),point(.005,1),point(0,1),yellow);
    }
  }
  function moving(g,pose){
    stop(g,pose.jam);
    const colors={run:mint,hold:yellow,brake:orange,fault:red,idle:steel};
    pose.zones.forEach(({travel,eye,mode},i)=>{
      const start=stations[i],x=start+.8;
      witnesses(g,start,travel);
      g.box(start+.589,-.37,.662,.103,.004,.011,colors[mode]||steel);
      g.box(start+.362,-.351,.722,.092,.005,.022,colors[mode]||steel);
      for(const s of sides)g.box(x,s*.324,.879,.026,.022,.005,eye?yellow:mint);
    });
    if(pose.followLimit!==undefined&&!pose.staged){
      // A clearance ruler outside the front rail, never a collision surface.
      const o=pose.boxes[1],x=pose.followLimit,gap=x-o.x-o.l/2;
      const color=gap<=0?red:yellow;
      g.box(x,-.381,.754,.017,.012,.134,color);
      for(let j=1;j<=10;j++){
        const tick=j%5===0?.042:.019;
        g.box(x-.02*j,-.381,.798-tick/2,.005,.009,tick,white);
      }
      g.box(o.x+o.l/2,-.389,.754,.014,.014,.113,teal);
    }
    for(const b of pose.boxes){
      // Rejected pieces have not been inducted. The staging strip clears
      // the cabinet even for the widest permitted 800 mm carton.
      if(pose.staged)g.local(0,-.899,-.799,0,()=>carton(g,b));
      else carton(g,b);
    }
  }
  function create(canvas){return scene.createCustom(canvas,{base,moving,cameras});}
  return Object.freeze({create,line,moving,carton});
});
