/* Camera-space courier routes. This scene has no event loop or simulated
 * clock. It redraws only on input, data changes or viewport resize. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(root);
  else root.ShiftGlobe=make(root);
})(globalThis,function(root){
  'use strict';
  const {PI,sqrt,cos,sin,atan2,asin,acos,abs,min,max,floor,hypot}=Math,rad=PI/180;
  const clamp=(v,a,b)=>max(a,min(b,v));
  // Original schematic land silhouettes in degrees, longitude first. A
  // negative ring removes inland water. These are display artwork only.
  const shapes=[
    // North and Central America, Canadian Arctic, Greenland.
    '-168 65 -165 68 -157 71 -152 71 -145 70 -141 69 -136 69 -133 70 -130 69 -127 70 -125 69 -124 72 -119 69 -116 68 -110 68 -109 66 -106 67 -106 69 -101 68 -96 68 -96 71 -93 72 -93 68 -89 70 -87 68 -90 64 -93 62 -95 59 -94 57 -90 57 -86 55 -82 55 -82 52 -79 51 -78 53 -79 56 -77 57 -78 60 -77 62 -74 62 -71 61 -70 59 -67 58 -64 61 -62 58 -61 56 -57 54 -56 52 -59 51 -60 50 -66 50 -68 49 -71 47 -66 48 -64 49 -64 47 -61 46 -60 46 -62 45 -66 44 -64 45 -65 46 -67 45 -68 44 -70 44 -71 42 -70 42 -72 41 -74 41 -74 40 -75 39 -75 37 -76 37 -75 35 -78 34 -80 32 -81 31 -81 29 -80 26 -81 25 -82 27 -83 29 -85 30 -87 30 -89 29 -90 30 -91 29 -94 30 -96 29 -97 27 -98 23 -97 21 -96 19 -93 18 -91 19 -90 21 -87 21 -88 18 -88 16 -85 16 -83 15 -84 11 -82 9 -80 9 -79 10 -77 9 -77 7 -79 9 -81 7 -84 9 -86 11 -88 13 -91 14 -94 16 -96 16 -99 17 -102 18 -105 20 -106 23 -109 26 -111 28 -113 31 -115 32 -113 29 -111 26 -109 23 -111 23 -113 26 -115 28 -117 32 -120 34 -122 37 -124 40 -124 43 -124 46 -125 48 -123 49 -127 51 -128 53 -131 55 -134 57 -136 58 -139 60 -144 60 -149 61 -152 59 -151 61 -154 59 -157 57 -161 55 -166 54 -161 57 -158 59 -163 59 -165 61 -164 63 -161 64 -166 64',
    '-165 54 -169 53 -175 52 -179 52 -177 51 -170 52',
    '-128 51 -124 50 -123 48 -125 49', '-133 54 -131 54 -132 52',
    '-59 48 -58 51 -56 49 -55 50 -52 47 -55 47 -56 48 -57 47',
    '-82 72 -80 74 -74 73 -66 70 -62 68 -62 66 -65 66 -64 63 -67 64 -65 62 -70 63 -74 65 -77 64 -80 65 -75 68 -71 69 -77 70 -79 69 -86 71 -88 73',
    '-120 73 -115 76 -109 75 -104 73 -102 70 -107 69 -111 71 -116 71 -117 69 -120 70',
    '-125 74 -124 75 -118 76 -122 71 -125 72','-114 77 -107 78 -105 76 -111 75',
    '-102 76 -95 76 -96 74 -99 74 -102 73','-96 68 -92 66 -88 67 -86 65 -83 65 -82 63 -86 64',
    '-96 80 -86 82 -78 83 -63 83 -61 82 -73 80 -76 78 -79 76 -89 77 -93 79',
    '-97 76 -93 77 -90 76 -80 76 -79 75 -89 75 -93 74',
    '-73 78 -67 80 -58 82 -46 83 -25 84 -14 82 -18 79 -20 76 -20 74 -24 73 -22 71 -25 69 -30 68 -36 66 -40 65 -43 60 -46 60 -48 61 -51 64 -54 67 -51 69 -55 71 -56 74 -60 76 -68 76',
    '!-92 47 -90 49 -86 49 -84 47 -88 46', '!-88 45 -86 46 -86 42 -87 42',
    '!-84 46 -82 46 -80 44 -82 43 -84 45','!-83 42 -79 43 -82 42','!-79 44 -76 44 -77 43',
    '-85 22 -82 23 -79 22 -75 20 -78 20 -81 22', '-74 19 -71 20 -68 19 -70 18 -73 18',
    '-78 18.6 -76 18.2 -78 17.8', '-67.3 18.5 -65 18.4 -66.8 17.8',
    // South America.
    '-78 8 -76 9 -75 11 -72 12 -72 10 -70 11 -67 10 -62 10 -60 8 -58 7 -55 6 -52 5 -50 2 -49 0 -51 -1 -48 -1 -45 -2 -43 -3 -40 -3 -36 -5 -35 -8 -37 -11 -39 -13 -39 -17 -41 -21 -42 -23 -46 -24 -49 -27 -49 -29 -52 -32 -54 -35 -58 -35 -57 -36 -57 -38 -61 -39 -63 -39 -62 -41 -65 -41 -65 -43 -66 -45 -68 -46 -66 -48 -68 -50 -69 -52 -65 -55 -69 -55 -72 -54 -75 -51 -74 -48 -75 -46 -73 -42 -73 -38 -72 -34 -71 -31 -71 -27 -70 -23 -70 -19 -72 -17 -76 -14 -78 -10 -80 -6 -81 -5 -80 -2 -81 0 -79 2 -77 4',
    // Europe and Asia. Split the Bering strait at the date line.
    '-10 36 -9 39 -9 43 -2 43 -1 46 -5 48 -3 49 1 50 4 51 5 53 8 54 8 57 11 57 10 54 14 55 19 54 21 56 24 57 24 59 29 60 23 60 21 62 25 65 21 66 18 63 17 60 15 56 13 56 11 59 7 58 5 60 6 63 11 65 14 68 19 70 24 71 30 70 34 70 41 67 40 66 35 66 33 64 37 64 40 65 42 66 47 67 51 69 56 68 62 69 66 68 69 69 67 72 69 73 72 72 72 69 74 68 73 72 76 72 79 73 82 73 85 74 88 76 95 76 102 77 107 77 111 74 115 73 121 73 128 72 132 71 138 72 142 72 149 72 154 71 160 70 167 70 170 69 177 69 180 68 180 65 174 64 179 62 174 61 167 59 164 56 161 54 158 51 156 51 156 56 161 60 159 61 153 59 150 59 146 60 142 59 138 55 141 53 140 49 136 44 130 42 128 40 129 38 129 35 126 34 126 37 125 39 124 40 122 39 121 41 118 39 118 37 122 37 120 35 122 31 121 28 118 24 114 22 110 21 109 19 108 22 106 20 109 16 109 12 106 9 105 10 103 11 101 13 100 11 101 7 103 4 104 1 102 2 99 6 98 8 99 12 98 15 97 17 94 16 93 19 91 22 89 22 86 21 84 18 81 16 80 12 77 8 75 11 73 16 72 20 70 21 68 23 66 25 62 25 57 26 56 27 53 26 50 28 48 30 49 26 51 24 54 24 56 26 57 24 60 22 57 18 53 16 48 14 44 13 42 16 40 20 38 23 35 28 34 28 33 30 35 32 35 36 31 36 28 37 26 39 27 41 24 41 23 40 24 38 22 37 20 40 18 42 15 43 13 45 12 44 15 42 18 40 16 40 16 38 14 40 12 42 10 44 8 44 6 43 3 43 1 41 -1 39 -2 37 -6 36',
    '-180 68 -175 67 -170 66 -172 65 -176 65 -180 65',
    '!28 42 30 45 33 46 35 45 38 47 41 44 41 42 36 41 31 42',
    '!48 47 52 47 53 44 52 42 54 40 53 37 50 37 49 40 47 43',
    '!104 52 109 56 110 55 106 52',
    '-6 50 -4 51 -5 52 -4 53 -3 54 -5 55 -6 57 -5 59 -3 58 -2 57 -2 55 0 53 2 52 1 51 -2 51',
    '-10 52 -10 54 -8 55 -6 55 -6 53 -8 52','-25 65 -21 67 -15 66 -14 65 -17 63 -22 64',
    '10 79 15 80 21 80 25 79 19 77 14 77','54 71 56 74 65 77 69 76 60 74 56 71',
    '8 41 9 41 10 39 9 38 8 39','8 43 10 43 9 41','12 38 15.5 38 15 36','23 36 26 35 24 35',
    // Africa.
    '-17 21 -16 24 -13 28 -10 30 -9 33 -5 36 0 36 7 37 11 37 10 34 12 33 16 31 19 30 20 32 23 33 25 32 29 31 32 31 34 28 35 24 37 21 39 16 43 12 45 11 51 12 50 8 48 5 44 2 42 -1 40 -6 40 -10 41 -13 40 -16 36 -19 35 -22 35 -24 33 -26 32 -28 29 -31 26 -34 20 -35 18 -34 16 -29 14 -25 12 -19 12 -15 14 -12 13 -9 12 -6 9 -3 9 0 10 3 8 5 6 4 4 6 1 6 -5 5 -8 4 -11 6 -13 9 -16 12 -17 15 -16 18',
    '43 -21 44 -17 47 -14 49 -12 50 -16 48 -22 46 -25 44 -24',
    '!31 0 32 0 34 -1 33 -3 31 -2',
    // Pacific rim, Australasia.
    '142 46 143 49 142 52 143 54 144 51 143 46',
    '140 42 142 45 145 44 145 43 143 42 141 43 140 41',
    '130 33 133 35 136 36 139 38 140 41 142 40 141 36 139 35 136 35 134 34 132 34 131 31 130 32',
    '121 25 122 25 121 22 120 23','109 20 111 20 110 18 109 18',
    '80 10 82 7 81 6 80 6','120 18 122 18 123 14 122 13 120 14','123 12 125 12 125 9 123 9',
    '122 8 124 9 126 8 125 6 122 7',
    '95 6 99 4 101 2 104 -1 106 -5 104 -6 101 -3 98 1',
    '105 -6 110 -7 114 -7 114 -9 109 -8 106 -7',
    '109 2 113 3 117 7 119 5 117 2 116 -3 113 -3 110 -2',
    '119 1 122 1 125 2 124 0 121 0 123 -2 122 -5 121 -4 119 -5',
    '131 0 135 -1 136 -3 141 -2 145 -4 147 -6 151 -10 148 -10 145 -8 142 -9 138 -7 137 -5 134 -3',
    '113 -23 115 -21 120 -19 123 -17 126 -14 129 -15 130 -12 133 -11 136 -12 137 -14 139 -17 141 -17 142 -11 145 -15 146 -18 149 -21 153 -26 153 -30 151 -34 148 -37 146 -39 143 -38 140 -37 138 -35 136 -35 133 -32 129 -31 124 -33 120 -34 116 -35 114 -33 115 -29',
    '145 -41 148 -41 147 -44 145 -43',
    '166 -46 169 -44 172 -41 174 -41 173 -43 170 -46 168 -47',
    '173 -41 175 -38 173 -35 175 -36 178 -38 176 -40',
    // Antarctic rim.
    '-180 -78 -166 -76 -155 -77 -145 -75 -126 -74 -111 -75 -102 -73 -90 -74 -75 -71 -63 -63 -60 -65 -64 -70 -55 -77 -36 -78 -26 -75 -17 -72 -7 -71 15 -70 33 -69 51 -66 66 -67 81 -68 98 -66 117 -67 139 -66 155 -70 169 -73 180 -77 180 -90 -180 -90'
  ];

  function vector(lon,lat){
    const l=lon*rad,t=lat*rad;
    return [sin(l)*cos(t),sin(t),cos(l)*cos(t)];
  }
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function normalized(q){
    const r=hypot(...q);
    return r>1e-9?q.map(n=>n/r):[0,0,1];
  }
  // Constant angular distance, including deterministic antipodal routes.
  function arc(a,b,steps=100){
    const angle=acos(clamp(dot(a,b),-1,1));
    if(angle<1e-7)return [a,b];
    const tangent=angle<PI-1e-7?normalized(b.map((n,i)=>n-a[i]*cos(angle))):
      normalized(abs(a[1])<.7?[-a[2],0,a[0]]:[0,a[2],-a[1]]);
    return Array.from({length:steps+1},(_,i)=>{
      if(i===0)return a;if(i===steps)return b;
      const t=i/steps,h=1+min(.235,.20*angle)*sin(PI*t);
      return a.map((n,k)=>h*(n*cos(angle*t)+tangent[k]*sin(angle*t)));
    });
  }
  let map;
  function continents(){
    if(map)return map;
    const polys=shapes.map(s=>{
      const water=s[0]==='!',nums=(water?s.slice(1):s).split(' ').map(Number);
      const pts=[];
      for(let i=0;i<nums.length;i+=2)pts.push(nums.slice(i,i+2));
      return {pts,water};
    });
    const dots=[],coasts=[];
    for(const {pts} of polys){
      const outline=[];
      for(let i=0;i<pts.length;i++){
        const [x,y]=pts[i],[u,v]=pts[(i+1)%pts.length];
        if(abs(x-u)>180)continue;
        const n=Math.ceil(hypot(u-x,v-y)*1.4);
        for(let j=0;j<n;j++)outline.push(vector(x+(u-x)*j/n,y+(v-y)*j/n));
      }
      coasts.push(outline);
    }
    for(let row=-79;row<=79;row++){
      const y=1.125*row,dx=360/Math.round(320*cos(y*rad));
      const edges=[];
      for(const {pts,water} of polys){
        const crosses=[];
        for(let j=0;j<pts.length;j++){
          const [x,u]=pts[j],[z,v]=pts[(j+1)%pts.length];
          if((u<=y)!==(v<=y))crosses.push(x+(z-x)*(y-u)/(v-u));
        }
        crosses.sort((a,b)=>a-b);
        for(let i=0;i+1<crosses.length;i+=2)edges.push([crosses[i],crosses[i+1],water]);
      }
      for(let x=-180+(row%2===0?0:.5)*dx;x<180;x+=dx){
        let land=false;
        for(const [left,right,water] of edges)if(x>=left&&x<right)land=!water;
        if(land)dots.push(vector(x,y));
      }
    }
    const grid=[];
    for(let lon=-180;lon<180;lon+=15)grid.push(Array.from({length:91},(_,i)=>vector(lon,i*2-90)));
    for(let lat=-75;lat<=75;lat+=15)grid.push(Array.from({length:181},(_,i)=>vector(i*2-180,lat)));
    map={dots,coasts,grid};
    return map;
  }
  // Camera-independent raster, packed RGBA. Alpha is always opaque. Soft
  // boundaries are coverage estimates in device pixels, even at 1x.
  function background(image,cx,cy,r){
    const {width:w,height:h,data}=image;
    const radius=1/r;
    for(let y=0,k=0;y<h;y++)for(let x=0;x<w;x++,k+=4){
      const u=(x-cx)*radius,v=(cy-y)*radius,rsq=u*u+v*v;
      const z=sqrt(max(0,1-rsq)),d=sqrt(rsq);
      const edge=(d-1)*r;
      const sky=clamp(.45+.24*v-.12*u,0,1);
      const halo=max(0,1-max(0,d-1)*2.25)**3;
      const shade=max(0,1-((u-.06)**2*.8+(v+1.00)**2*14))**2;
      const outside=.19*halo+.16*shade;
      let red=(232+14*sky)*(1-outside),green=(240+10*sky)*(1-outside*.73),blue=(244+8*sky)*(1-outside*.55);
      if(edge<1){
        const light=clamp(-.63*u+.58*v+.42*z,-1,1);
        const sunset=clamp(.5+light*3.3,0,1);
        const rim=(1-z)**3;
        const lit=.39*sunset+.49*max(0,light)+.12*max(0,v);
        const ocean=[5+lit*9+rim*62,18+lit*40+rim*105,35+lit*56+rim*130];
        const mix=clamp(.5-edge,0,1);
        red+=(ocean[0]-red)*mix;green+=(ocean[1]-green)*mix;blue+=(ocean[2]-blue)*mix;
      }
      data[k]=red;data[k+1]=green;data[k+2]=blue;data[k+3]=255;
    }
  }
  const ink=[13,36,54],blue=[134,210,223],white=[248,255,255];
  const good=[57,236,199],warn=[255,140,60],green=[0,98,89],orange=[166,64,16];
  function pen(image){
    const {width:w,height:h,data}=image;
    function pixel(i,c,a){
      data[i]+=a*(c[0]-data[i]);data[i+1]+=a*(c[1]-data[i+1]);data[i+2]+=a*(c[2]-data[i+2]);
    }
    function circle(x,y,r,c,a=1){
      const left=max(0,Math.ceil(x-r-.5)),right=min(w-1,floor(x+r+.5));
      const top=max(0,Math.ceil(y-r-.5)),bottom=min(h-1,floor(y+r+.5));
      for(let j=top;j<=bottom;j++){
        const q=(j-y)*(j-y);
        for(let i=left;i<=right;i++){
          const st=r+.5-sqrt((i-x)*(i-x)+q);
          if(st>0)pixel((j*w+i)*4,c,a*min(1,st));
        }
      }
    }
    function line(x,y,X,Y,thick,c,a=1){
      const dx=X-x,dy=Y-y,n=dx*dx+dy*dy;
      if(!n)return;
      // Traverse perpendicular to the shorter axis for long leader lines.
      const r=thick*.5+.5;
      const steep=abs(dy)>abs(dx);
      const p=steep?y:x,q=steep?x:y,u=steep?dy:dx,v=steep?dx:dy;
      const from=max(0,Math.ceil(min(p,p+u)-r)),to=min((steep?h:w)-1,floor(max(p,p+u)+r));
      for(let i=from;i<=to;i++){
        const t=i-p,b=q+v*t/u;
        const start=max(0,Math.ceil(b-r*1.42)),end=min((steep?w:h)-1,floor(b+r*1.42));
        for(let j=start;j<=end;j++){
          const m=j-q,k=clamp((t*u+m*v)/n,0,1);
          const dist=r-sqrt((t-k*u)**2+(m-k*v)**2);
          if(dist>0)pixel((steep?i*w+j:j*w+i)*4,c,a*min(1,dist));
        }
      }
    }
    function rect(x,y,width,height,r,c,a=1){
      const minX=x+r,maxX=x+width-r,minY=y+r,maxY=y+height-r;
      for(let j=max(0,floor(y));j<min(h,y+height+1);j++){
        const v=max(0,minY-j,j-maxY);
        for(let i=max(0,floor(x));i<min(w,x+width+1);i++){
          const u=max(0,minX-i,i-maxX),dist=r+.5-sqrt(u*u+v*v);
          if(dist>0)pixel((j*w+i)*4,c,min(1,dist)*a);
        }
      }
    }
    return {line,circle,rect};
  }
  // Tiny vector alphabet for deterministic previews and browser labels.
  const type={
    A:'082048 1535',B:'08003041433404 3445473808',C:'4130100107183847',
    D:'08002041472808',E:'40000848 0434',F:'400008 0434',G:'41301001071838474424',
    H:'0008 4048 0444',I:'0040 2028 0848',J:'10404738180706',K:'0008 400448',
    L:'000848',M:'0800244048',N:'08004840',O:'011030414738180701',P:'08003041433404',
    Q:'011030414637180701 2648',R:'08003041433404 2448',S:'413010010314344547381807',
    T:'0040 2028',U:'000718384740',V:'002840',W:'0018243840',X:'0048 4008',
    Y:'002440 2428',Z:'00400848',0:'011030414738180701 0741',1:'022028 0848',
    2:'0110304143050848',3:'004023344547381807',4:'4036043646 4048',5:'400003334447381807',
    6:'4130100107183847453404',7:'004018',8:'011030414334140301 143445473818070514',
    9:'07384841301001031444','-':'0444','_':'0848'
  };
  function code(pen,text,x,y,s){
    x-=(text.length*7-3)*s/2;
    for(const ch of text.toUpperCase()){
      for(const line of (type[ch]||'-').split(' ')){
        for(let i=2;i<line.length;i+=2)
          pen.line(x+line[i-2]*s,y+(line[i-1]-4)*s,x+line[i]*s,y+(line[i+1]-4)*s,s*1.38,white);
      }
      x+=7*s;
    }
  }

  function prepare(model){
    const hubs=(model.hubs||[]).filter(h=>h&&typeof h.id==='string'&&
      Number.isFinite(h.lat)&&Number.isFinite(h.lon)&&abs(h.lat)<=90&&abs(h.lon)<=180)
      .map(h=>({...h,pos:vector(h.lon,h.lat)}));
    const byId=new Map(hubs.map(h=>[h.id,h]));
    const links=new Map();
    for(const t of model.legs||[]){
      const start=byId.get(t.from),end=byId.get(t.to);
      if(!start||!end||start.id===end.id)continue;
      const key=JSON.stringify([t.from,t.to]);
      if(!links.has(key))links.set(key,{start,end,points:arc(start.pos,end.pos),volume:0,disrupted:false});
      const link=links.get(key);
      link.volume+=Number.isFinite(t.volume)?max(0,t.volume):0;
      if(t.id===model.disrupted)link.disrupted=true;
    }
    const lanes=[...links.values()].sort((a,b)=>Number(a.disrupted)-Number(b.disrupted));
    const delay=lanes.find(t=>t.disrupted);
    const selected=byId.get(model.selected);
    const center=normalized((delay?[delay.start,delay.end,delay.end,delay.end]:selected?[selected]:hubs).reduce((a,b)=>a.map((n,i)=>n+b.pos[i]),[0,0,0]));
    return {hubs,byId,lanes,delay,selected,
      lon:atan2(center[0],center[2])/rad,lat:clamp(asin(center[1])/rad*.59,-65,65)};
  }
  function camera(cx,cy,r,lon,lat){
    const yaw=lon*rad,pitch=lat*rad;
    const u=sin(yaw),v=cos(yaw),s=sin(pitch),t=cos(pitch);
    return ([x,y,z])=>{
      const q=x*u+z*v;
      const a=x*v-z*u,b=y*t-q*s,depth=y*s+q*t;
      return {x:cx+a*r,y:cy-b*r,depth,visible:depth>=-1e-8||a*a+b*b>1.000001};
    };
  }
  function paintMap(pen,view,r,dpr){
    const data=continents();
    function curve(line,alpha,closed){
      let a=closed?view(line[line.length-1]):null;
      for(const p of line){
        const b=view(p);
        if(a&&a.visible&&b.visible)pen.line(a.x,a.y,b.x,b.y,.50*dpr,blue,alpha);
        a=b;
      }
    }
    for(const row of data.grid)curve(row,.205,false);
    for(const row of data.coasts)curve(row,.43,true);
    const radius=r*.0058;
    for(const p of data.dots){
      const pt=view(p);
      if(pt.depth<0)continue;
      const lum=clamp(.48+.27*pt.depth+.17*(1-pt.y/(2*r)),.42,.92);
      pen.circle(pt.x,pt.y,max(.66*dpr,radius*sqrt(pt.depth)),blue,lum);
    }
  }
  function paintLane(pen,points,c,t,dpr){
    function stroke(w,c,a){
      for(let i=1;i<points.length;i++){
        const p=points[i-1],q=points[i];
        if(p.visible&&q.visible)pen.line(p.x,p.y,q.x,q.y,w,c,a);
      }
    }
    stroke(t+dpr*3.0,ink,.5);stroke(t,c,1);
    const length=points.reduce((l,p,i)=>i?l+hypot(p.x-points[i-1].x,p.y-points[i-1].y):0,0);
    if(length<35*dpr)return;
    const index=floor(points.length*.54),p=points[index],q=points[index+1];
    if(!p?.visible||!q?.visible)return;
    const angle=atan2(q.y-p.y,q.x-p.x),v=sin(angle),u=cos(angle);
    for(const sign of [-1,1]){
      pen.line(p.x+u*3*dpr,p.y+v*3*dpr,p.x+(-u*3.8+sign*v*4.5)*dpr,p.y+(-v*3.8-sign*u*4.5)*dpr,2.7*dpr,c);
    }
  }
  // Attach labels to their own hemisphere. Sorting by screen y keeps
  // leader lines apart over clusters of nearby airports. Near labels get
  // priority when a viewport cannot accommodate every stop.
  function labels(nodes,w,h,dpr,r){
    const slim=w/dpr<430;
    const s=(slim?1.01:1.24)*dpr,high=20*s,pad=7*dpr,step=high+5*dpr,cx=w/2;
    const out=[];
    for(const side of [-1,1]){
      const sorted=nodes.filter(n=>n.visible&&n.side===side)
        .sort((a,b)=>b.priority-a.priority||b.depth-a.depth)
        .slice(0,max(0,floor((h-2*pad)/step))).sort((a,b)=>a.y-b.y);
      const low=pad+high/2,top=h-low;
      // Where a short local route and a through route meet, two pins can
      // occupy almost the same latitude. Keep the through pins' leaders
      // away from their neighbours by testing a few nearby row placements.
      const candidates=[];
      const middle=sorted.reduce((a,b)=>a+b.y,0)/max(sorted.length,1);
      const rows=sorted.map(n=>n.y);
      const count=sorted.length;
      function fit(order,offset){
        let score=0,prev=low-step;
        const result=[];
        const mid=clamp(middle+offset,low+step*(count-1)/2,top-step*(count-1)/2);
        for(let i=0;i<count;i++){
          const n=order[i],width=(min(n.id.length,6)*7+14)*s;
          const aim=mid+(i-(count-1)/2)*step;
          const y=clamp(rows[i]<middle?min(aim,rows[i]):max(aim,rows[i]),prev+step,top-step*(count-i-1));
          prev=y;
          const x=clamp(cx+side*min(w*.5-width*.5-pad,1.26*r+width*.5),pad+width*.5,w-pad-width*.5);
          const dx=x-side*(width/2+8*dpr)-n.x,dy=y-n.y;
          const len=max(1,dx*dx+dy*dy);
          score+=(dy/step)**2;
          for(const other of sorted)if(other!==n){
            const ax=other.x-n.x,ay=other.y-n.y;
            const f=clamp((ax*dx+ay*dy)/len,0,1);
            const separation=hypot(ax-f*dx,ay-f*dy)/dpr;
            if(separation<12)score+=(12-separation)**2*.42;
          }
          result.push({x,y,high,width,side,s,node:n});
        }
        candidates.push({score,result});
      }
      for(let j=-5;j<=5;j++)fit(sorted,j*step/4);
      for(let i=1;i<count;i++)if(rows[i]-rows[i-1]<step){
        const swapped=sorted.slice();
        [swapped[i-1],swapped[i]]=[swapped[i],swapped[i-1]];
        for(let j=-4;j<=4;j+=2)fit(swapped,j*step/4);
      }
      candidates.sort((a,b)=>a.score-b.score);
      out.push(...candidates[0].result);
    }
    return out;
  }
  function labelsAndPins(pen,boxes,nodes,dpr){
    for(const {x,y,width,side,node:n} of boxes){
      const X=x-side*width/2,Y=y;
      const d=side*8*dpr;
      pen.line(n.x,n.y,X-d,Y,1.45*dpr,ink,.72);
      pen.line(n.x,n.y,X-d,Y,.85*dpr,n.disrupted?warn:white,.52);
      pen.line(X-d,Y,X,Y,1*dpr,ink,.72);
    }
    for(const n of nodes.filter(n=>n.visible).sort((a,b)=>a.priority-b.priority)){
      const c=n.disrupted?warn:good,r=dpr*(n.selected?5.45:n.disrupted?5.7:3.5);
      if(n.selected||n.disrupted){
        pen.circle(n.x,n.y,r*2.3,c,.16);
        pen.circle(n.x,n.y,r*1.65,c,.25);
      }
      pen.circle(n.x,n.y,r+2*dpr,ink);
      pen.circle(n.x,n.y,r+1*dpr,white);
      pen.circle(n.x,n.y,r,n.disrupted?warn:n.selected?[0,171,146]:c);
      pen.circle(n.x,n.y,r*.45,ink);
    }
    for(const {x,y,high,width,s,node:n} of boxes){
      const c=n.disrupted?orange:n.selected?green:ink;
      const q=x-width/2,r=y-high/2;
      pen.rect(q,r+1.5*dpr,width,high,4*dpr,ink,.16);
      pen.rect(q-1,r-1,width+2,high+2,4*dpr,white,.68);
      pen.rect(q,r,width,high,4*dpr,c);
      code(pen,n.id.slice(0,6),x,y,s);
    }
  }
  function create(canvas){
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('The network globe requires a 2D canvas.');
    const bindings=[],fingers=new Map();
    let lon=0,lat=0,mag=1,atlas,callback,frame,nodes=[],boxes=[],dpr=1;
    let moved=false,dead=false,scheduled=false,started=null;
    function paint(){
      if(dead||!atlas||!canvas.clientWidth||!canvas.clientHeight)return;
      const W=canvas.clientWidth,H=canvas.clientHeight;
      dpr=min(2,max(1,root.devicePixelRatio||1),sqrt(2200000/(W*H)));
      const w=Math.round(W*dpr),h=Math.round(H*dpr),cx=w/2,cy=h/2;
      const r=min(w*.443,max(w*.31,w*.50-54*dpr),h*.464)*mag;
      if(canvas.width!==w)canvas.width=w;
      if(canvas.height!==h)canvas.height=h;
      if(!frame||frame.width!==w||frame.height!==h||frame.r!==r){
        const base=ctx.createImageData(w,h);
        background(base,cx,cy,r);
        frame={base,width:w,height:h,r,image:ctx.createImageData(w,h)};
      }
      const image=frame.image;
      image.data.set(frame.base.data);
      const brush=pen(image),view=camera(cx,cy,r,lon,lat);
      paintMap(brush,view,r,dpr);
      const maxWeight=max(1,...atlas.lanes.map(l=>l.volume));
      for(const lane of atlas.lanes){
        const width=lane.disrupted?3.4:(1.65+sqrt(lane.volume/maxWeight)*.8);
        paintLane(brush,lane.points.map(view),lane.disrupted?warn:good,width*dpr,dpr);
      }
      nodes=atlas.hubs.map(hub=>{
        const p=view(hub.pos);
        const disrupted=hub===atlas.delay?.start,selected=hub===atlas.selected;
        const visible=p.visible&&p.x>=0&&p.y>=0&&p.x<w&&p.y<h;
        return {...p,id:hub.id,disrupted,selected,visible,priority:selected?3:disrupted?2:1,side:p.x<cx?-1:1};
      });
      boxes=labels(nodes,w,h,dpr,r);labelsAndPins(brush,boxes,nodes,dpr);
      ctx.putImageData(image,0,0);
    }
    function queue(){
      if(scheduled||dead)return;
      if(!root.requestAnimationFrame)return paint();
      scheduled=true;root.requestAnimationFrame(()=>{scheduled=false;paint();});
    }
    function project(id){
      const n=nodes.find(n=>n.id===id);
      return n?{x:n.x/dpr,y:n.y/dpr,visible:n.visible}:null;
    }
    function pick(x,y){
      x*=dpr;y*=dpr;
      for(const b of boxes)
        if(abs(x-b.x)<=b.width/2&&abs(y-b.y)<=b.high/2)return b.node.id;
      let best=null,d=13*dpr;
      for(const n of nodes)if(n.visible){
        const len=hypot(x-n.x,y-n.y);
        if(len<d){d=len;best=n.id;}
      }
      return best;
    }
    function reset(){
      if(!atlas)return;
      mag=1;lon=atlas.lon;lat=atlas.lat;paint();
    }
    function draw(model){
      const first=!atlas;
      atlas=prepare(model);callback=model.onPick;
      if(first)reset();else paint();
    }
    function focus(id){
      const h=atlas?.byId.get(id);
      if(!h)return false;
      lon=h.lon;lat=h.lat;mag=max(1,mag);paint();return true;
    }
    function zoom(factor){
      if(!(factor>0&&Number.isFinite(factor)))return;
      mag=clamp(mag*factor,.66,4.5);paint();
    }
    function rotate(x,y){
      lon=((lon+x+180)%360+360)%360-180;lat=clamp(lat+y,-90,90);
    }
    function handle(name,fn,opts){
      canvas.addEventListener(name,fn,opts);
      bindings.push([name,fn,opts]);
    }
    const local=e=>{
      const b=canvas.getBoundingClientRect();
      return {x:e.clientX-b.left,y:e.clientY-b.top};
    };
    const pinch=()=>{
      const [a,b]=[...fingers.values()];return b?hypot(a.x-b.x,a.y-b.y):0;
    };
    handle('pointerdown',e=>{
      if(e.button!==0||dead)return;
      const p=local(e);
      if(fingers.size)moved=true;else{started=p;moved=false;}
      fingers.set(e.pointerId,p);canvas.setPointerCapture?.(e.pointerId);
    });
    handle('pointermove',e=>{
      const p=local(e),last=fingers.get(e.pointerId);
      if(!last){
        if(canvas.style)canvas.style.cursor=pick(p.x,p.y)?'pointer':'grab';
        return;
      }
      const prev=pinch();
      fingers.set(e.pointerId,p);
      if(fingers.size>1){
        if(prev>0)mag=clamp(mag*pinch()/prev,.66,4.5);
      }else{
        moved=moved||hypot(p.x-started.x,p.y-started.y)>4;
        if(!moved)return;
        const k=115/max(1,min(canvas.clientWidth,canvas.clientHeight)*mag);
        rotate((last.x-p.x)*k,(p.y-last.y)*k);
      }
      queue();
    });
    handle('pointerup',e=>{
      if(!fingers.delete(e.pointerId)||moved)return;
      const p=local(e),id=pick(p.x,p.y);
      if(id)callback?.(id);
    });
    for(const ev of ['pointercancel','lostpointercapture'])handle(ev,e=>fingers.delete(e.pointerId));
    handle('wheel',e=>{
      e.preventDefault();
      mag=clamp(mag*Math.exp(clamp(-e.deltaY*.0013,-.3,.3)),.66,4.5);
      queue();
    },{passive:false});
    handle('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey)return;
      const moves={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,9],ArrowDown:[0,-9]};
      const delta=moves[e.key];
      if(delta){rotate(delta[0]/mag,delta[1]/mag);paint();}
      else if(e.key==='+'||e.key==='=')zoom(1.2);
      else if(e.key==='-')zoom(1/1.2);
      else if(e.key==='Home')reset();
      else if(e.key==='Enter'){
        const center=nodes.filter(n=>n.visible).sort((a,b)=>b.depth-a.depth)[0];
        if(center)callback?.(center.id);
      }else return;
      e.preventDefault();
    });
    const resize=root.ResizeObserver?new root.ResizeObserver(queue):null;
    resize?.observe(canvas);
    function destroy(){
      dead=true;resize?.disconnect?.();fingers.clear();
      for(const args of bindings)canvas.removeEventListener?.(...args);
      frame=atlas=callback=null;boxes=[];nodes=[];
    }
    return {draw,focus,reset,zoom,project,pick,destroy};
  }
  return Object.freeze({create,arc,vector});
});

