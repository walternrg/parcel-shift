/* Cross-dock cutaway. Model units are metres. The scene samples a dock pose
 * tied to the selected shipment’s trace. Switching plans never moves the camera.
 * The composition illustrates a transfer, not a surveyed building. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(root);
  else root.ShiftHubScene=make(root);
})(globalThis,function(root){
  'use strict';
  const {cos,sin,sqrt,hypot,max,min,PI}=Math;
  const TAU=PI*2,clamp=(a,l=0,h=1)=>min(h,max(l,a)),mix=(a,b,f)=>f>=1?b:a+(b-a)*f;
  const plus=(a,b,s=1)=>[a[0]+b[0]*s,a[1]+b[1]*s,a[2]+b[2]*s];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function unit(a){const k=hypot(...a)||1;return a.map(x=>x/k);}
  const light=unit([-.54,-.47,1]),rim=unit([.77,.33,.7]);
  const white=0xf9fcfc,ivory=0xf3f5f1,blue=0x264658,dark=0x132c3c,sea=0x008a89,mint=0x39d3bd,
    steel=0x98aab4,zinc=0xc6d2d8,silver=0xe0e9eb,lead=0x536a7a,orange=0xff611c,
    rubber=0x263442,yellow=0xffb332,teal=0x087575,ink=0x1a2e37;
  // Vertex buffer of independent triangles with one lit RGB triple per face.
  function geometry(){
    const a=[];
    let ox=0,oy=0,oz=0,ux=1,uy=0;
    function local(x,y,z,angle,fn){
      const X=ox,Y=oy,Z=oz,U=ux,V=uy;
      ox+=x*U-y*V;oy+=x*V+y*U;oz+=z;
      ux=U*cos(angle)-V*sin(angle);uy=U*sin(angle)+V*cos(angle);
      fn();ox=X;oy=Y;oz=Z;ux=U;uy=V;
    }
    const pt=(x,y,z)=>[ox+x*ux-y*uy,oy+x*uy+y*ux,oz+z];
    function material(t,n){
      const direct=max(dot(n,light),0),edge=max(dot(n,rim),0),up=n[2];
      const k=.674+.087*up+.322*direct+.054*edge;
      return [min(1,(t>>16)*k/255),min(1,((t>>8)&255)*(k+.024*(1-up))/255),min(1,(t&255)*(k+.065*(1-up))/255)];
    }
    const put=(A,B,C,m)=>a.push(...A,...m,...B,...m,...C,...m);
    function face(A,B,C,D,t){
      const n=unit(cross(plus(B,A,-1),plus(C,A,-1)));
      const m=material(t,n);
      put(A,B,C,m);if(D)put(A,C,D,m);
    }
    function box(x,y,z,w,d,h,t){
      const l=x-w/2,r=x+w/2,f=y-d/2,b=y+d/2,lo=z-h/2,hi=z+h/2;
      const A=pt(l,f,hi),B=pt(r,f,hi),C=pt(r,b,hi),D=pt(l,b,hi);
      face(A,B,C,D,t);
      if(!h)return;
      const e=pt(l,f,lo),g=pt(r,f,lo),j=pt(r,b,lo),k=pt(l,b,lo);
      face(e,g,B,A,t);face(g,j,C,B,t);face(j,k,D,C,t);face(k,e,A,D,t);
      face(k,j,g,e,t);
    }
    const tile=(x,y,z,w,d,t)=>box(x,y,z,w,d,0,t);
    // Prism in the X/Z plane. Outline vertices run counter-clockwise.
    function extrude(points,y,d,t){
      const f=points.map(([x,z])=>pt(x,y-d/2,z)),b=points.map(([x,z])=>pt(x,y+d/2,z));
      for(let i=0;i<f.length;i++){
        const j=(i+1)%f.length;
        face(f[i],b[i],b[j],f[j],t);
        if(i>0&&i+1<f.length){
          face(f[0],f[i],f[i+1],null,t);
          face(b[0],b[i+1],b[i],null,t);
        }
      }
    }
    function tube(p,q,r,t,n=10,R=r,cap=true){
      const A=pt(...p),B=pt(...q),z=unit(plus(B,A,-1));
      const x=unit(cross(z,Math.abs(z[2])<.9?[0,0,1]:[0,1,0])),y=cross(z,x);
      let l=plus(A,x,r),h=plus(B,x,R);
      for(let i=1;i<=n;i++){
        const a=TAU*i/n,dir=plus(x.map(k=>k*cos(a)),y,sin(a));
        const L=plus(A,dir,r),H=plus(B,dir,R);
        face(l,L,H,h,t);
        if(cap){face(A,L,l,null,t);face(B,h,H,null,t);}
        l=L;h=H;
      }
    }
    function disc(x,y,z,rx,ry,t,n=20){
      const o=pt(x,y,z);
      let l=pt(x+rx,y,z);
      for(let i=1;i<=n;i++){
        const b=pt(x+rx*cos(i*TAU/n),y+ry*sin(i*TAU/n),z);
        face(o,l,b,null,t);l=b;
      }
    }
    const upright=(x,y,z,h,r,t,n=12)=>tube([x,y,z],[x,y,z+h],r,t,n);
    function pipe(path,r,t){
      for(let i=1;i<path.length;i++)tube(path[i-1],path[i],r,t,8);
    }
    function stripes(x,y,z,w,d,n,t){
      for(let i=0;i<n;i++)tile(x+w*((i+.5)/n-.5),y,z,.045,d,t);
    }
    return {a,local,box,tile,pt,face,tube,upright,disc,extrude,pipe,stripes};
  }
  const sides=[-1,1];
  function parcel(g,x,y,z,w=.58,d=.45,h=.36,i=0){
    const {box,tile}=g;
    const color=i<0?orange:[0xbf8753,0xe5ae70,0xc69157,0xd69b58,0xd7b07e,0xae7648][i%6];
    box(x,y,z+h/2,w,d,h,color);
    const tape=i<0?0xffaf67:0xf7d596;
    tile(x,y,z+h+.003,w*.13,d,tape);
    box(x,y-d/2-.001,z+h*.85,w*.13,.004,h*.3,tape);
    tile(x+w*.245,y+.05*d,z+h+.005,w*.29,d*.45,white);
    if(i<0){
      box(x,y-d/2-.002,z+h*.45,w*.56,.01,h*.45,white);
      for(let k=0;k<9;k++)box(x+w*(k-4)*.05,y-d/2-.009,z+h*.45,.011*(1+k%2),.005,h*.25,dark);
      for(let k=0;k<5;k++)tile(x+w*(.14+.05*k),y,z+h+.008,.015,d*.2,dark);
    }
  }
  function pallet(g,x,y,rows=3){
    const {local,box,tile}=g;
    local(x,y,0,0,()=>{
      for(const b of [-.41,0,.41])box(0,b,.058,1.22,.099,.11,0xb58150);
      for(let i=0;i<6;i++)box(i*.21-.525,0,.132,.183,.96,.045,0xdfae72);
      for(let j=0;j<rows;j++)for(const i of sides)for(const b of sides)
        parcel(g,i*.298,b*.232,.157+j*.354,.578,.451,.352,j*3+(i===b?1:0));
      for(const i of sides){
        box(i*.398,-.462,.08+rows*.177,.034,.011,rows*.354+.119,blue);
        tile(i*.398,0,.168+rows*.354,.034,.925,blue);
        box(i*.398,.462,.08+rows*.177,.034,.011,rows*.354+.119,blue);
      }
    });
  }
  function worker(g,x,y,angle,skin,shirt=0xd4dc37){
    const {local,box,tube,upright,disc}=g;
    local(x,y,0,angle,()=>{
      disc(0,0,.008,.28,.185,0x879ba8);
      for(const s of sides){
        const dx=s*.126,dy=s*.075;
        box(dx,dy+.04,.067,.124,.276,.112,rubber);
        tube([dx,dy,.122],[dx,dy+.035,.516],.071,blue,9,.095);
        tube([dx,dy+.035,.516],[dx*.72,0,.91],.092,dark,9,.119);
      }
      tube([0,0,.867],[0,0,1.06],.194,blue,12,.175);
      tube([0,0,.991],[0,.032,1.415],.192,shirt,12,.216);
      for(const h of [1.092,1.185])tube([0,.011,h],[0,.014,h+.044],.207,ivory,12,.211);
      for(const s of sides){
        const shoulder=[s*.189,.038,1.359],elbow=[s*.285,.159,1.102],palm=[s*.142,.394,1.208];
        tube(shoulder,elbow,.081,blue,9,.064);
        tube(elbow,palm,.066,skin,9,.037);
        tube(palm,[s*.1,.43,1.26],.054,rubber);
        tube([s*.091,-.169,1.228],[s*.139,-.132,1.407],.032,white,6);
      }
      box(0,.447,1.263,.203,.049,.166,dark);
      upright(0,.025,1.389,.163,.078,skin);
      tube([0,.055,1.494],[0,.028,1.684],.092,skin,14,.126);
      upright(0,.035,1.644,.04,.16,ivory,14);
      tube([0,.026,1.677],[0,.026,1.783],.139,white,14,.094);
    });
  }

  function truck(g,x,y,open,rear){
    const {box,tile,tube,extrude,local,pt,face,disc}=g;
    local(x,y,-1.055,0,()=>{
      const paint=rear?0x126a75:0x00878c,trim=0x00445a;
      tile(3.34,0,.006,6.55,2.09,0x788b97);
      box(3.25,0,.71,6.5,1.6,.312,dark);
      box(2.49,0,.943,5,2.42,.22,lead);
      box(2.49,0,1.051,5,2.36,.032,steel);
      for(const s of sides){
        box(2.489,s*1.183,1.12,4.97,.06,.12,zinc);
        box(2.48,s*1.2,1.077,4.97,.031,.055,yellow);
        box(3.55,s*1.023,.648,1.244,.2,.36,steel);
        for(const u of [.45,.72])box(3.48,s*1.065,u,1.96,.097,.061,zinc);
        for(const u of [2.57,4.43])box(u,s*1.055,.614,.07,.11,.478,lead);
        for(const a of [1.66,5.95]){
          local(a,s*.997,.429,0,()=>{
            tube([0,-.167,0],[0,.167,0],.431,0x172934,22);
            tube([0,s*.161,0],[0,s*.181,0],.308,rubber,22);
            tube([0,s*.181,0],[0,s*.196,0],.25,steel,20);
            tube([0,s*.195,0],[0,s*.203,0],.188,lead,16);
            tube([0,s*.204,0],[0,s*.215,0],.094,zinc,14);
            for(let j=0;j<8;j++){
              const x=.162*sin(j*PI/4),z=.145*cos(j*PI/4);
              tube([x,s*.206,z],[x,s*.215,z],.022,silver,6);
            }
          });
          disc(a,s*.975,.009,.493,.237,0x425362);
          extrude([[a-.52,.64],[a-.364,.905],[a+.364,.905],[a+.52,.64],[a+.416,.92],[a-.417,.92]],s*1.122,.133,rubber);
        }
      }
      box(4.911,0,2.29,.089,2.364,2.45,ivory);
      if(open){
        // Drop-in roller table aligns the box with the dock extension.
        box(1.36,0,1.465,2.38,1.022,.796,steel);
        box(1.36,0,1.894,2.417,1.102,.048,lead);
        for(const s of sides)box(1.36,s*.512,1.955,2.417,.054,.073,silver);
        for(let i=0;i<3;i++)box(.64+i*.706,-.516,1.486,.591,.033,.56,zinc);
        box(2.51,1.16,2.28,4.87,.064,2.43,0xb7c7d0);
        for(let j=0;j<9;j++)box(.211+.536*j,1.111,2.29,.044,.062,2.391,steel);
        for(const h of [1.5,2.25,3.02])box(2.5,1.05,h,4.8,.046,.058,lead);
        box(4.191,-1.165,2.29,1.45,.09,2.45,silver);
        box(4.17,0,3.523,1.51,2.4,.092,ivory);
        box(3.424,0,3.512,.08,2.4,.104,steel);
        for(let i=0;i<2;i++)for(const s of sides)for(let j=0;j<3;j++)
          parcel(g,4.36-i*.914,s*.536,1.07+j*.521,.89,1.01,.515,i+j*3);
      }else{
        box(2.49,0,2.299,4.94,2.36,2.432,0xe7eff2);
        box(2.5,0,3.555,5,2.39,.093,0xe2e9eb);
        for(let i=0;i<15;i++)box(.1+i*.332,0,3.607,.029,2.21,.017,silver);
        box(2.49,-1.191,1.427,4.937,.033,.284,paint);
        box(2.49,-1.194,1.672,4.937,.012,.111,mint);
        for(let i=0;i<3;i++){
          const x=2.78+i*.421;
          extrude([[x,2.02],[x+.29,2.02],[x+.59,2.43],[x+.296,2.43]],-1.192,.031,i===0?orange:paint);
          extrude([[x+.296,2.43],[x+.59,2.43],[x+.29,2.85],[x,2.85]],-1.192,.031,i===0?orange:paint);
        }
        for(const s of sides)for(const x of [.034,4.94])box(x,s*1.19,2.373,.076,.071,2.449,zinc);
      }
      box(.052,0,.876,.111,2.283,.127,dark);
      for(const s of sides)box(-.026,s*.95,.879,.033,.353,.109,0xfa5247);
      // Cab profile, wraparound windows, wheel wells and running boards.
      const body=[[5.06,.97],[6.908,.97],[6.923,1.89],[6.687,2.726],[6.521,2.831],[5.06,2.831]];
      extrude(body,0,2.187,paint);
      extrude([[5.063,2.81],[6.67,2.81],[6.418,3.013],[5.198,3.471],[5.063,3.471]],0,2.013,paint);
      box(6.936,0,.696,.19,2.253,.516,trim);
      box(6.94,0,.438,.23,2.234,.123,steel);
      box(7.034,0,.859,.046,1.434,.795,dark);
      for(let i=0;i<5;i++)box(7.072,0,.568+i*.13,.031,1.389,.032,lead);
      box(6.948,0,1.477,.058,1.601,.385,ink);
      box(6.996,0,1.497,.057,1.624,.056,zinc);
      face(pt(6.959,-1.032,1.814),pt(6.959,1.032,1.814),pt(6.712,1.019,2.709),pt(6.712,-1.019,2.709),0x193941);
      box(6.723,0,2.723,.198,2.21,.105,trim);
      for(const s of sides){
        box(6.668,s*.997,.624,.435,.204,.627,trim);
        box(5.245,s*1.018,.666,.313,.189,.581,trim);
        const glass=[[5.401,1.763],[6.865,1.763],[6.635,2.651],[5.401,2.651]];
        extrude(glass,s*1.096,.032,0x213c49);
        extrude([[5.456,1.819],[6.794,1.819],[6.589,2.575],[5.456,2.575]],s*1.121,.013,0x4a7584);
        extrude([[5.456,1.819],[6.203,1.819],[5.773,2.575],[5.456,2.575]],s*1.133,.014,0x375964);
        box(5.485,s*1.133,1.551,.167,.039,.069,dark);
        box(5.17,s*1.135,1.35,.029,.024,1.663,trim);
        box(6.86,s*1.199,2.37,.062,.29,.059,dark);
        box(6.858,s*1.32,2.175,.169,.129,.475,rubber);
        box(7.042,s*.943,.859,.063,.311,.158,white);
        box(7.043,s*.948,1,.064,.311,.055,orange);
        box(6.883,s*1.071,1.449,.134,.128,.098,yellow);
      }
    });
  }

  // Floor markings, edge protection, concrete, apertures and clerestory.
  function shell(g){
    const {box,tile,local,pipe,tube,upright,pt,face}=g;
    box(1.55,0,-1.209,20.03,10.373,.286,0x556775);
    box(1.55,0,-1.113,20.15,10.464,.114,0x95a6af);
    box(-2.4,0,-.531,12,10.428,1.039,0xa7b7c1);
    box(-2.4,0,-.067,12.003,10.434,.121,0xdfe7ed);
    box(-2.388,-5.195,-.323,11.928,.046,.293,steel);
    for(let j=0;j<7;j++)box(-8.167+j*1.895,-5.203,-.576,.052,.033,.836,lead);
    for(let i=0;i<6;i++)for(let j=0;j<5;j++)
      tile(-7.4+2*i,2.074*(j-2),0,1.984,2.058,0xc8d2d5+(i*17+j*31)%4*0x010101);
    for(const s of sides){
      for(const y of [.69,3.997])tile(7.504,s*y,-1.051,7.682,.067,white);
      for(let i=0;i<9;i++)tile(3.92+i*.902,s*4.59,-1.046,.534,.079,yellow);
    }
    for(let i=0;i<11;i++)local(4.048+i*.662,0,-1.049,-.46,()=>tile(0,0,0,.128,1.11,ivory));
    for(const y of [-4.33,0,4.33]){
      box(3.69,y,-.484,.198,.265,.969,rubber);
      for(let i=0;i<3;i++)box(3.791,y,-.186-i*.294,.023,.274,.172,yellow);
    }
    // Bay walls frame the cutaway, including bolted I beams and glazing.
    box(-2.44,5.018,2.209,11.822,.139,4.429,0xbed1dc);
    for(let i=0;i<47;i++){
      const x=-8.28+i*.25;
      box(x,4.945,2.263,.04,.025,4.283,0xd5dfe4);
    }
    box(-2.453,4.875,.411,11.88,.117,.8,lead);
    box(-2.453,4.819,.916,11.86,.031,.094,sea);
    for(let i=0;i<4;i++){
      const x=-8.326+i*3.933;
      box(x,4.824,2.227,.156,.281,4.444,lead);
      box(x,4.672,2.227,.231,.057,4.444,blue);
      box(x,4.712,.399,.255,.169,.793,yellow);
      if(i===3)break;
      const u=x+1.96;
      box(u,4.874,3.525,3.596,.105,.968,blue);
      for(let j=0;j<4;j++){
        const X=u-.431*3+.862*j;
        box(X,4.812,3.519,.818,.047,.842,0xa9dcea);
        box(X,4.781,3.31,.82,.012,.402,0x8bb8cf);
      }
      box(u,4.739,3.021,3.604,.214,.056,steel);
    }
    box(-2.463,4.907,4.41,12.084,.328,.194,lead);
    box(-2.463,4.926,4.513,12.141,.368,.064,zinc);
    for(const h of [2.736,2.869])tube([-8.27,4.613,h],[3.366,4.613,h],.047,h>2.8?orange:steel,8);
    box(-6.31,4.771,1.318,3.087,.17,2.647,blue);
    box(-6.31,4.656,1.22,2.721,.098,2.451,0xb5c4cc);
    for(let j=0;j<13;j++)box(-6.31,4.587,.103+j*.19,2.668,.049,.029,steel);
    box(-6.31,4.54,2.535,3.063,.201,.185,zinc);
    for(let i=0;i<6;i++){
      const y=-4.487+i*1.681;
      box(-8.289,y,.692,.134,1.711,1.399,0xb5c5cf);
      box(-8.289,y,1.4,.244,1.699,.062,lead);
      box(-8.193,y-.818,.702,.143,.15,1.405,blue);
      box(-8.19,y,.403,.128,1.669,.134,sea);
    }
    // Floor clearance lines and pedestrian lane.
    for(const y of [-4.14,-4.881])tile(-2.248,y,.005,11.39,.061,0xf9b346);
    for(let j=0;j<16;j++)tile(-7.667+.685*j,-4.521,.005,.346,.069,ivory);
    for(const x of [-1.316,1.037,3.116]){
      tile(x,2.143,.004,.053,4.301,white);
      for(const y of [.199,4.293])tile(x-.234,y,.004,.452,.072,white);
    }
    for(const side of sides){
      for(const y of [side*.801,side*3.881]){
        const x=3.301;
        box(x,y,.061,.29,.273,.123,lead);
        upright(x,y,.117,.798,.089,yellow);
        upright(x,y,.583,.141,.094,rubber);
      }
    }
    pipe([[-7.922,-4.883,.02],[-7.922,-4.883,.894],[-5.607,-4.883,.894],[-5.607,-4.883,.02]],.039,yellow);
    tube([-7.922,-4.883,.473],[-5.607,-4.883,.473],.033,yellow,8);
    // Walkway crossings over the yard end beside the truck.
    for(let i=0;i<6;i++)tile(2.88-i*.426,-.114,.008,.21,.908,white);
    for(let i=0;i<4;i++)tile(-7.64+i*.39,1.34,.008,.195,.783,white);
    for(let i=0;i<2;i++){
      const x=.164+i*1.255;
      box(x,4.598,1.137,.979,.167,2.269,i?sea:lead);
      box(x,4.509,1.683,.67,.049,.679,0x375364);
      box(x+.354,4.454,1.097,.075,.134,.044,steel);
    }
  }

  function belt(g,X,Y,len,angle,roller=false,feed=0){
    const {local,box,tile,tube}=g;
    local(X,Y,0,angle,()=>{
      box(0,0,.738,len,1.107,.12,dark);
      if(roller){
        const count=Math.floor(len/.135);
        for(let i=0;i<count;i++){
          const x=(i+.5)/count*len-len*.5;
          tube([x,-.504,.803],[x,.504,.803],.059,i%5?zinc:steel,8,.059,false);
        }
      }else{
        box(0,0,.825,len,1.012,.066,0x354e59);
        for(let i=.12;i<len-.06;i+=.363)tile(i-len/2,0,.859,.012,1.003,lead);
      }
      for(const s of sides){
        // Keep a clear slot in the upstream rail at a side-feed merge.
        const gap=s>0?feed:0;
        box(gap/2,s*.536,.796,len-gap,.086,.227,steel);
        box(gap/2,s*.537,.717,len-gap,.09,.063,sea);
        tube([gap-len/2,s*.554,.997],[len/2,s*.554,.997],.029,zinc,8);
        const k=Math.ceil(len/1.687);
        for(let j=0;j<=k;j++){
          const x=.155-len/2+(len-.31)*j/k;
          box(x,s*.539,.429,.103,.073,.765,blue);
          box(x,s*.539,.049,.212,.152,.083,lead);
          if(x>gap-len/2)box(x,s*.539,.904,.062,.123,.238,zinc);
          if(s===1)box(x,0,.297,.069,1.039,.076,steel);
        }
      }
    });
  }
  function sorter(g){
    const {box,local,tile,tube,pipe,disc,extrude}=g;
    belt(g,-6.4,1.566,5.972,-PI/2);
    belt(g,-4.361,-2.1,5.166,0,true,1.146);
    tube([-6.91,-1.479,.797],[-5.89,-1.479,.797],.065,steel,12);
    belt(g,-.003,-2.1,3.542,0);
    belt(g,2.712,-2.1,1.859,0,true);
    belt(g,-2.179,1.748,4.281,-PI/2,true);
    belt(g,1.462,2.094,4.151,0);
    // A rear cantilever leaves the operator side and tracking view clear.
    {
      const s=1,y=-2.1+s*.794;
      box(-3.534,y,.084,.62,.615,.169,blue);
      box(-3.534,y,1.17,.362,.321,2.245,blue);
      box(-3.534,y-.269,2.092,.386,.492,.229,lead);
      box(-3.532,y,1.452,.379,.262,1.142,teal);
      box(-3.528,y-s*.156,1.456,.329,.054,.979,0x74ffda);
      box(-3.535,y+s*.137,1.241,.267,.034,.134,mint);
    }
    box(-3.537,-2.1,2.182,.537,1.978,.332,0x134859);
    box(-3.537,-2.1,2.37,.578,2.012,.047,steel);
    box(-3.537,-2.1,2.005,.218,1.34,.073,0x6bead5);
    box(-3.537,-3.104,2.181,.372,.046,.102,mint);
    for(let i=0;i<7;i++)box(-3.43,-1.817-i*.131,2.407,.21,.065,.022,lead);
    // Guarded induction cabinet and display with keyed buttons.
    box(-4.442,-2.884,.58,.618,.469,1.16,0xb7c9d0);
    box(-4.443,-3.119,.55,.55,.034,.92,silver);
    for(let i=0;i<5;i++)box(-4.44,-3.144,.278+i*.051,.391,.016,.019,lead);
    box(-4.439,-2.882,1.189,.697,.52,.083,blue);
    box(-4.439,-2.715,1.392,.058,.084,.376,lead);
    box(-4.439,-2.769,1.592,.612,.079,.379,dark);
    box(-4.439,-2.817,1.592,.548,.031,.312,0x184b56);
    for(let i=0;i<3;i++)box(-4.554,-2.84,1.524+i*.079,.24,.021,.026,i===2?mint:silver);
    disc(-4.22,-2.994,1.237,.064,.064,0xed422c);
    for(let i=0;i<3;i++){
      box(.95+i*.71,2.102,1.053,.576,.572,.389,i===1?ivory:steel);
      box(.95+i*.71,2.102,1.27,.609,.629,.061,lead);
      box(.95+i*.71,1.812,1.076,.193,.011,.104,white);
    }
    parcel(g,-2.183,3.073,.863,.54,.493,.325,2);
    parcel(g,-2.183,.632,.863,.611,.673,.45,4);
    pallet(g,-4.385,3.744,3);
    pallet(g,-4.385,2.535,2);
    pallet(g,-4.385,1.322,3);
    pallet(g,-4.385,.146,2);
    pallet(g,2.533,3.526,3);
    pallet(g,1.681,-3.432,1);
    // Wheel cages for outbound sorting.
    for(const x of [-.766,-.016]){
      for(const side of sides)for(const t of sides){
        const u=x+side*.29,v=3.616+t*.414;
        tube([u-.041,v,.102],[u+.041,v,.102],.087,rubber,8);
        box(u,v,.988,.041,.04,1.652,steel);
      }
      box(x,3.616,.214,.621,.956,.086,teal);
      for(let j=0;j<4;j++)parcel(g,x,3.551,.269+j*.339,.536,.595,.329,j);
      for(let i=0;i<7;i++)box(x,3.201,.354+i*.227,.626,.024,.023,zinc);
    }
    worker(g,-.833,.562,.927,0x86533a,0xfbb544);
    worker(g,2.967,-1.055,2.403,0xd2986c);
    for(const x of [-1.48,.026]){
      pipe([[x,-3.255,0],[x,-3.255,.414],[x+.1,-3.255,.517],[x+1.17,-3.255,.517],[x+1.271,-3.255,.414],[x+1.271,-3.255,0]],.04,yellow);
    }
    // Transfer aperture on the cutaway side.
    for(const s of sides){
      const y=s*2.11;
      for(const b of sides){
        box(3.424,y+1.339*b,1.386,.192,.179,2.758,blue);
        box(3.424,y+1.339*b,.42,.23,.2,.853,yellow);
      }
      box(3.424,y,2.781,.291,2.919,.269,blue);
      box(3.424,y,2.961,.312,2.988,.105,sea);
      for(const b of sides)box(3.269,y+b*1.257,2.774,.036,.164,.124,mint);
    }
  }
  function staticMesh(){
    const g=geometry();
    shell(g);sorter(g);truck(g,3.788,2.11,false,true);
    return Float32Array.from(g.a);
  }
  function offsetOf({stage,progress,pose}){
    if(pose)return pose.truck;
    return stage==='arrival'?1.44*progress:0;
  }
  function cargoPoint({stage,progress:t,loaded,pose}){
    if(pose)return [pose.x,-2.11,1.115];
    if(stage==='arrival')return loaded?[5.735+offsetOf({stage,progress:t}),-2.11,1.115]:[2.844,-2.11,1.115];
    if(stage==='gate'){
      if(loaded&&t>.54){
        const f=(t-.54)/(1-.54);
        return [mix(2.844,5.735,f),-2.11,1.115];
      }
      return [mix(.05,2.844,loaded?t/.54:t),-2.11,1.115];
    }
    if(stage==='sort')return [mix(-6.4,.05,t),-2.11,1.115];
    return [-6.4,mix(4.07,-2.11,t),1.115];
  }
  // The scanner and operator share the same event fraction, even when seeking.
  function dockDetail(g,state,x,y,z){
    const {local,box,tube,disc,upright,tile}=g;
    const t=state.present!==false&&Number.isFinite(state.scan)?clamp(state.scan):0;
    const lift=t===1?0:sin(PI*t)**2,skin=0xc28963;
    // Two fixed lenses on the gate lintel. Only the active signal changes.
    box(3.424,-3.204,3.071,.213,.476,.119,dark);
    box(3.424,-3.313,3.139,.173,.16,.088,state.sealed?0xff533c:0x532f30);
    box(3.424,-3.095,3.139,.173,.16,.088,state.sealed?0x214a45:0x62ffb5);
    if(t>0&&t<1){
      // A line of reflected light crosses the top and front labels. Taper
      // the width at both ends so it never spills off the carton.
      const u=x-.35*cos(PI*t),w=.042*min(1,lift*6);
      tile(u,y,z+.262,w,.703,0x87fffa);
      box(u,y-.365,z,w,.002,.504,0x87fffa);
    }
    local(-5.193,-3.355,0,-.724,()=>{
      disc(0,0,.008,.28,.185,0x879ba8);
      tube([0,0,.867],[0,0,1.06],.194,blue,10,.175);
      tube([0,0,.991],[0,.032,1.415],.192,0xd4dc37,10,.216);
      for(const h of [1.092,1.185])tube([0,.011,h],[0,.014,h+.044],.207,ivory,10,.211);
      const reach=.351+.121*lift,height=1.179+.195*lift;
      for(const s of sides){
        const dx=s*.126,dy=s*.075;
        box(dx,dy+.04,.067,.124,.276,.112,rubber);
        tube([dx,dy,.122],[dx,dy+.035,.516],.071,blue,8,.095);
        tube([dx,dy+.035,.516],[dx*.72,0,.91],.092,dark,8,.119);
        tube([s*.091,-.169,1.228],[s*.139,-.132,1.407],.032,white,6);
        // The wrists follow the reader. Solve each elbow with constant
        // upper arm and forearm lengths and an outward bend direction.
        const shoulder=[s*.189,.038,1.359],wrist=[s*.126,reach,height];
        const axis=plus(wrist,shoulder,-1),len=hypot(...axis),dir=unit(axis);
        const pole=[s*.49,0,-1],bend=unit(plus(pole,dir,-dot(pole,dir)));
        const along=(.305**2-.29**2+len*len)/(2*len);
        const elbow=plus(plus(shoulder,dir,along),bend,sqrt(max(0,.305**2-along*along)));
        tube(shoulder,elbow,.081,blue,8,.064);
        tube(elbow,wrist,.066,skin,8,.037);
        tube(wrist,[s*.097,reach+.043,height+.043],.051,rubber,8);
      }
      box(0,reach+.055,height+.054,.203,.049,.166,dark);
      box(0,reach+.029,height+.059,.168,.006,.114,teal);
      box(-.069*(1-lift),reach+.025,height+.058,.013+.138*lift,.003,.038,mint);
      upright(0,.025,1.389,.163,.078,skin,10);
      tube([0,.055,1.494],[0,.028,1.684],.092,skin,10,.126);
      upright(0,.035,1.644,.04,.16,ivory,12);
      tube([0,.026,1.677],[0,.026,1.783],.139,white,12,.094);
    });
  }

  function movingMesh(state,vehicle){
    const g=geometry(),[x,y,z]=cargoPoint(state);
    dockDetail(g,state,x,y,z);
    // The plate slides out of the belt housing. Its upper face is flush
    // with the belt and truck table. A single vehicle stays cut away throughout.
    const extension=state.pose?.bridge??(state.loaded&&state.stage==='gate'?clamp((state.progress-.44)*10):0);
    g.box(3.295+.4*extension,-2.11,.792,.696,1.004,.142,zinc);
    for(const s of sides)g.box(3.295+.4*extension,-2.11+s*.466,.867,.695,.035,.014,yellow);
    // The inlet queue waits upstream of the merge. These props do not
    // flicker in or out of existence when the selected box changes stage.
    for(let i=0;i<4;i++){
      const Y=state.pose?-1+i*1.201:(state.stage==='inbound'?y:-2.11)+1.15+i*1.203;
      if(Y<4.105)parcel(g,-6.4,Y,.863,.61,.612,.324+i*.033,i);
    }
    if(state.present){
      parcel(g,x,y,z-.252,.749,.703,.504,-1);
      // A locator attached to the carton stays in world space as the camera turns.
      g.tube([x,y,z+.365],[x,y,z+.653],.012,orange,16,.224);
      g.upright(x,y,z+.653,.053,.22,ivory,16);
      g.tube([x,y,z+.706],[x,y,z+.782],.218,orange,16,.144);
      g.upright(x,y,z+.782,.004,.144,orange,16);
    }
    const body=vehicle,dx=offsetOf(state);
    const data=new Float32Array(body.length+g.a.length);
    data.set(body);
    if(dx){
      const turn=dx/.431,c=cos(turn),s=sin(turn);
      for(let i=0;i<body.length;i+=6){
        const u=body[i]-3.817,v=body[i+2]+1.055-.429;
        const axle=u>3.8?5.95:1.66,rx=u-axle;
        if(rx*rx+v*v<.31*.31&&Math.abs(body[i+1]+2.11)>1.155){
          data[i]=3.817+axle+rx*c+v*s;
          data[i+2]=-.626+v*c-rx*s;
        }
        data[i]+=dx;
      }
    }
    data.set(g.a,body.length);
    return data;
  }
  function vehicle(open){
    const g=geometry();
    truck(g,3.817,-2.11,open,false);
    return Float32Array.from(g.a);
  }

  // Bake a directional light-depth map in a fixed orthogonal basis. The
  // stationary dock is rasterized once. Only the vehicle and selected box
  // cast new shadows as an incident is inspected.
  const SW=1024,SH=640,texels=38;
  function cast(data,atlas){
    for(let i=0;i<data.length;i+=18){
      const z=data[i+2],dz=data[i+8]-z,ez=data[i+14]-z;
      const x=(data[i]+.54*z+10)*texels,y=(data[i+1]+.47*z+7)*texels;
      const u=(data[i+6]-data[i]+.54*dz)*texels,v=(data[i+7]-data[i+1]+.47*dz)*texels;
      const p=(data[i+12]-data[i]+.54*ez)*texels,q=(data[i+13]-data[i+1]+.47*ez)*texels;
      const area=u*q-v*p;
      if(area<.0001)continue;
      const left=max(0,Math.floor(x+min(0,u,p))),right=min(SW,Math.ceil(x+max(0,u,p)));
      const top=max(0,Math.floor(y+min(0,v,q))),bottom=min(SH,Math.ceil(y+max(0,v,q)));
      const a=q/area,b=-v/area,c=-p/area,d=u/area;
      for(let j=top;j<bottom;j++){
        let A=a*(left+.5-x)+c*(j+.5-y),B=b*(left+.5-x)+d*(j+.5-y);
        let k=SW*j+left;
        for(let X=left;X<right;X++,k++,A+=a,B+=b){
          if(A<0||B<0||A+B>1)continue;
          const height=Math.round((z+A*dz+B*ez)*38+60);
          if(height>atlas[k])atlas[k]=height;
        }
      }
    }
  }
  const cameras={
    track:{yaw:-.22,pitch:.486,distance:6.8,target:[0,-2.11,1.13],scale:1.3},
    overview:{yaw:-.295,pitch:.578,distance:23.6,target:[1.515,-.613,-.02],scale:1.577},
    sort:{yaw:-.718,pitch:.503,distance:7.32,target:[-3.514,-1.924,1.148],scale:1.167},
    gate:{yaw:-.673,pitch:.414,distance:8.526,target:[3.121,-2.054,1.141],scale:1.122},
    low:{yaw:-.715,pitch:.176,distance:10.638,target:[-.72,-2.668,1.399],scale:1.173},
    top:{yaw:0,pitch:PI/2,distance:35.063,target:[1.43,.01,.51],scale:2.513}
  };
  function camera({yaw,pitch,distance,target,scale,mag},w,h){
    const R=[cos(yaw),sin(yaw),0],N=[sin(yaw)*cos(pitch),-cos(yaw)*cos(pitch),sin(pitch)],U=cross(N,R);
    const focal=scale*min(w*.578,h)*mag;
    return {R,U,N,focal,target,distance,w,h};
  }
  function project({R,U,N,focal,target,distance,w,h},p){
    const d=plus(p,target,-1),depth=distance-dot(N,d);
    return {x:w*.5+focal*dot(R,d)/depth,y:h*.5-focal*dot(U,d)/depth,depth};
  }
  function gpu(gl,base){
    const program=gl.createProgram();
    function attach(type,source){
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);gl.deleteShader(s);
    }
    attach(gl.VERTEX_SHADER,
      'attribute vec3 point, pigment; uniform vec3 target,R,U,N; uniform vec2 scale; uniform float distanceTo;'+
      'varying highp vec3 lightSpace; varying lowp vec3 tint;'+
      'void main(){vec3 q=point-target;float d=distanceTo-dot(q,N);'+
      'gl_Position=vec4(scale*vec2(dot(q,R),dot(q,U)),d*1.004008-.400802,d);'+
      'lightSpace=vec3((point.xy+vec2(.54,.47)*point.z+vec2(10.,7.))*38.,point.z*38.+64.2); tint=pigment;}');
    attach(gl.FRAGMENT_SHADER,
      'precision highp float;varying highp vec3 lightSpace;varying lowp vec3 tint;uniform sampler2D atlas;'+
      'float sun(vec2 q){return step(lightSpace.z,255.*texture2D(atlas,(lightSpace.xy+q)/vec2(1024.,640.)).r);}'+
      'void main(){float s=.26*sun(vec2(.0))+.185*(sun(vec2(-1.,-1.))+sun(vec2(1.,-1.))+sun(vec2(-1.,1.))+sun(vec2(1.,1.)));'+
      'gl_FragColor=vec4(tint*(vec3(1.)-s*vec3(.203,.183,.162)),1.);}');
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const attr=k=>gl.getAttribLocation(program,k),point=attr('point'),pigment=attr('pigment');
    gl.enableVertexAttribArray(point);gl.enableVertexAttribArray(pigment);
    const texture=gl.createTexture(),fixed=gl.createBuffer(),mobile=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,fixed);gl.bufferData(gl.ARRAY_BUFFER,base,gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
    const param=(k,v)=>gl.texParameteri(gl.TEXTURE_2D,k,v);
    param(gl.TEXTURE_MIN_FILTER,gl.NEAREST);param(gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    param(gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);param(gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    const uniform=k=>gl.getUniformLocation(program,k);
    const R=uniform('R'),U=uniform('U'),N=uniform('N'),target=uniform('target'),scale=uniform('scale'),distance=uniform('distanceTo');
    let previous;
    function draw(buf,length){
      gl.bindBuffer(gl.ARRAY_BUFFER,buf);
      gl.vertexAttribPointer(point,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(pigment,3,gl.FLOAT,false,24,12);
      gl.drawArrays(gl.TRIANGLES,0,length/6);
    }
    function render(c,part,map){
      gl.viewport(0,0,c.w,c.h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      if(previous!==part){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,SW,SH,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,map);
        gl.bindBuffer(gl.ARRAY_BUFFER,mobile);gl.bufferData(gl.ARRAY_BUFFER,part,gl.STREAM_DRAW);previous=part;
      }
      gl.uniform3fv(R,c.R);gl.uniform3fv(U,c.U);gl.uniform3fv(N,c.N);gl.uniform3fv(target,c.target);
      gl.uniform2f(scale,2*c.focal/c.w,2*c.focal/c.h);gl.uniform1f(distance,c.distance);
      draw(fixed,base.length);draw(mobile,part.length);
    }
    function dispose(){
      gl.deleteTexture(texture);gl.deleteBuffer(fixed);gl.deleteBuffer(mobile);gl.deleteProgram(program);
    }
    return {render,dispose};
  }
  // Software renderer. Depth and shadow coordinates use reciprocal depth
  // interpolation, so oblique floor slabs agree with the WebGL projection.
  function cpu(ctx,base){
    let image,depth;
    const X=new Float64Array(3),Y=X.slice(),Z=X.slice(),S=X.slice(),T=X.slice(),L=X.slice();
    function raster({w,h,target:[tx,ty,tz],R,U,N,distance,focal},data,map){
      const out=image.data;
      for(let i=0;i<data.length;i+=18){
        for(let k=0,j=i;k<3;k++,j+=6){
          const x=data[j]-tx,y=data[j+1]-ty,z=data[j+2]-tz;
          const d=distance-x*N[0]-y*N[1]-z*N[2];
          Z[k]=1/d;X[k]=w/2+(x*R[0]+y*R[1])*focal/d;
          Y[k]=h/2-(x*U[0]+y*U[1]+z*U[2])*focal/d;
          S[k]=(data[j]+.54*data[j+2]+10)*texels/d;
          T[k]=(data[j+1]+.47*data[j+2]+7)*texels/d;
          L[k]=(data[j+2]*38+64.2)/d;
        }
        if(min(Z[0],Z[1],Z[2])<=0)continue;
        const left=max(0,Math.floor(min(X[0],X[1],X[2]))),right=min(w,Math.ceil(max(X[0],X[1],X[2])));
        if(left>=right)continue;
        const top=max(0,Math.floor(min(Y[0],Y[1],Y[2]))),bottom=min(h,Math.ceil(max(Y[0],Y[1],Y[2])));
        if(top>=bottom)continue;
        const u=X[1]-X[0],v=Y[1]-Y[0],p=X[2]-X[0],q=Y[2]-Y[0],area=u*q-v*p;
        if(Math.abs(area)<1e-7)continue;
        const a=q/area,b=-v/area,c=-p/area,d=u/area;
        const r=data[i+3]*255,g=data[i+4]*255,bl=data[i+5]*255;
        for(let j=top;j<bottom;j++){
          let A=a*(left+.5-X[0])+c*(j+.5-Y[0]),B=b*(left+.5-X[0])+d*(j+.5-Y[0]);
          let k=w*j+left;
          for(let x=left;x<right;x++,k++,A+=a,B+=b){
            if(A<0||B<0||A+B>1)continue;
            const C=1-A-B,inv=C*Z[0]+A*Z[1]+B*Z[2];
            if(inv<depth[k])continue;
            depth[k]=inv;
            const t=Math.floor((C*S[0]+A*S[1]+B*S[2])/inv)+SW*Math.floor((C*T[0]+A*T[1]+B*T[2])/inv);
            const z=(C*L[0]+A*L[1]+B*L[2])/inv;
            const s=(map[t]>=z?.26:0)+.185*((map[t-SW-1]>=z)+(map[t-SW+1]>=z)+(map[t+SW-1]>=z)+(map[t+SW+1]>=z));
            const pixel=4*k;
            out[pixel]=r*(1-.203*s);out[pixel+1]=g*(1-.183*s);out[pixel+2]=bl*(1-.162*s);out[pixel+3]=255;
          }
        }
      }
    }
    function render(c,part,map){
      if(!image||image.width!==c.w||image.height!==c.h){
        image=ctx.createImageData(c.w,c.h);depth=new Float64Array(c.w*c.h);
      }
      image.data.fill(0);depth.fill(0);
      raster(c,base,map);raster(c,part,map);ctx.putImageData(image,0,0);
    }
    return {render,dispose(){image=depth=null;}};
  }

  let shared;
  function resources(){
    if(shared)return shared;
    const base=staticMesh(),vehicles=vehicle(true);
    const baked=new Uint8Array(SW*SH);
    cast(base,baked);return shared={base,vehicles,baked};
  }
  function createCustom(canvas,spec){
    const g=geometry();
    spec.base(g);
    const base=Float32Array.from(g.a),baked=new Uint8Array(SW*SH);
    cast(base,baked);
    return create(canvas,{base,baked,cameras:spec.cameras,moving:spec.moving});
  }
  function create(canvas,custom){
    const {base,vehicles,baked}=custom||resources(),atlas=baked.slice();
    const views=custom?.cameras||cameras;
    const gl=canvas.getContext('webgl',{alpha:true,antialias:true,depth:true,powerPreference:'low-power'});
    let renderer=gl?gpu(gl,base):cpu(canvas.getContext('2d'),base);
    let tracking=false,settings={...views.overview,mag:1},state,part,destroyed=false;
    const pointers=new Map(),events=[];
    function listen(key,fn,options){
      canvas.addEventListener(key,fn,options);events.push([key,fn,options]);
    }
    function paint(){
      const w=canvas.clientWidth,h=canvas.clientHeight;
      if(!w||!h||!part||destroyed||gl?.isContextLost())return;
      const dpr=min(root.devicePixelRatio||1,gl?3:custom?1.5:2,sqrt((gl?4800000:custom?420000:2350000)/(w*h)));
      const W=max(1,Math.round(w*dpr)),H=max(1,Math.round(h*dpr));
      if(canvas.width!==W)canvas.width=W;
      if(canvas.height!==H)canvas.height=H;
      if(tracking&&state.present)settings.target=[cargoPoint(state)[0],-2.11,1.13];
      renderer.render(camera(settings,W,H),part,atlas);
    }
    // A missing event has no known parcel location. Keep the dock visible.
    function draw({pose=null,stage='gate',progress=1,loaded=false,variant=false,present=true}={}){
      if(destroyed)return;
      const t=Number.isFinite(progress)?clamp(progress):1;
      if(pose){
        const same=state?.pose&&['x','truck','scan','present','sealed','bridge'].every(k=>state.pose[k]===pose[k]);
        if(same)return state.present?cargoPoint(state):null;
        state={pose:{...pose},present:pose.present,scan:pose.scan,sealed:pose.sealed};
        part=movingMesh(state,vehicles);atlas.set(baked);cast(part,atlas);paint();
      }else if(!state||state.pose||stage!==state.stage||t!==state.progress||loaded!==state.loaded||present!==state.present){
        state={stage,progress:t,loaded,variant,present};part=movingMesh(state,vehicles);
        atlas.set(baked);cast(part,atlas);paint();
      }else paint();
      return state.present?cargoPoint(state):null;
    }
    function view(key='overview'){
      if(!Object.hasOwn(views,key))throw RangeError('Unknown hub camera.');
      tracking=key==='track';settings={...views[key],mag:1};paint();
    }
    function zoom(k){
      if(!(k>0&&Number.isFinite(k)))return;
      settings.mag=clamp(settings.mag*k,.61,4.3);paint();
    }
    function turn(yaw,pitch){
      settings.yaw+=yaw;settings.pitch=clamp(settings.pitch+pitch,.075,PI/2);paint();
    }
    listen('webglcontextlost',e=>e.preventDefault());
    listen('webglcontextrestored',()=>{if(gl&&!destroyed){renderer=gpu(gl,base);paint();}});
    listen('pointerdown',e=>{
      if(e.button>0)return;
      canvas.setPointerCapture?.(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);
    });
    listen('pointermove',e=>{
      const p=pointers.get(e.pointerId);if(!p)return;
      pointers.delete(e.pointerId);
      const x=e.clientX,y=e.clientY;
      if(!pointers.size)turn((p[0]-x)*.009,(y-p[1])*.008);
      else{
        const [a,b]=pointers.values().next().value;
        zoom(hypot(x-a,y-b)/max(1,hypot(p[0]-a,p[1]-b)));
      }
      pointers.set(e.pointerId,[x,y]);
    });
    for(const key of ['pointerup','pointercancel','lostpointercapture'])listen(key,e=>pointers.delete(e.pointerId));
    listen('wheel',e=>{e.preventDefault();zoom(Math.exp(clamp(-.0016*e.deltaY,-.32,.32)));},{passive:false});
    listen('keydown',e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      const map={ArrowLeft:()=>turn(-.12,0),ArrowRight:()=>turn(.12,0),ArrowUp:()=>turn(0,.093),
        ArrowDown:()=>turn(0,-.093),Home:()=>view(),'+':()=>zoom(1.2),'=':()=>zoom(1.2),'-':()=>zoom(1/1.2)};
      if(Object.hasOwn(map,e.key)){e.preventDefault();map[e.key]();}
    });
    const observer=root.ResizeObserver?new root.ResizeObserver(paint):null;
    observer?.observe(canvas);
    function destroy(){
      if(destroyed)return;
      destroyed=true;
      observer?.disconnect?.();renderer.dispose();
      for(const args of events)canvas.removeEventListener?.(...args);
      pointers.clear();part=null;
    }
    function drawCustom(pose){
      if(destroyed)return;
      const g=geometry();
      custom.moving(g,pose);
      part=Float32Array.from(g.a);
      atlas.set(baked);cast(part,atlas);paint();
    }
    return {draw:custom?drawCustom:draw,refresh:paint,view,zoom,turn,destroy,project:p=>project(camera(settings,canvas.clientWidth,canvas.clientHeight),p)};
  }
  return Object.freeze({create,createCustom});
});
