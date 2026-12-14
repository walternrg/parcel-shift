// Parcel Shift · configurable floor. Geometry is in metres. Grid positions
// are cell centres. Values for operating equipment come from a single live
// model snapshot. Earlier studio geometry supplies the dock and workbench kit.
(function (root) {
  'use strict';
  const { cos, sin, PI: pi } = Math;
  let mesh=[];
  function rect(a, b, c, d, color) {
    mesh.push([a, b, c, color], [a, c, d, color]);
  }
  function box(x, y, z, w, d, h, c) {
    const l = x - w / 2,
      r = x + w / 2,
      f = y - d / 2,
      b = y + d / 2,
      m = z - h / 2,
      t = z + h / 2;
    let p = [l, f, m],
      q = [r, f, m],
      u = [r, b, m],
      v = [l, b, m],
      A = [l, f, t],
      B = [r, f, t],
      C = [r, b, t],
      D = [l, b, t];
    rect(A, B, C, D, c);
    rect(q, p, v, u, c);
    rect(p, q, B, A, c);
    rect(q, u, C, B, c);
    rect(u, v, D, C, c);
    rect(v, p, A, D, c);
  }
  // In-plane floor markings and ambient contact patches.
  function tile(x, y, z, w, d, c) {
    rect(
      [x - w / 2, y - d / 2, z],
      [x + w / 2, y - d / 2, z],
      [x + w / 2, y + d / 2, z],
      [x - w / 2, y + d / 2, z],
      c,
    );
  }
  function ring(x, y, z, w, d, c, n = 16) {
    for (let i = 0; i < n; i++) {
      const a = (i * 2 * pi) / n,
        b = ((i + 1) * 2 * pi) / n;
      mesh.push([[x, y, z], [x + cos(a) * w, y + sin(a) * d, z], [x + cos(b) * w, y + sin(b) * d, z], c]);
    }
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => {
    const n = Math.hypot(...a);
    return a.map((x) => x / n);
  };
  function rod(p, q, r, c, rr = r, n = 8) {
    const dir = unit(q.map((x, i) => x - p[i])),
      u = unit(cross(dir, Math.abs(dir[2]) < 0.8 ? [0, 0, 1] : [0, 1, 0])),
      v = cross(dir, u);
    const a = [],
      b = [];
    for (let i = 0; i < n; i++) {
      const ang = (i * 2 * pi) / n,
        off = u.map((x, j) => x * cos(ang) + v[j] * sin(ang));
      a.push(p.map((x, j) => x + off[j] * r));
      b.push(q.map((x, j) => x + off[j] * rr));
    }
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n;
      rect(a[i], a[k], b[k], b[i], c);
      if (i > 0 && i + 1 < n) mesh.push([a[0], a[k], a[i], c], [b[0], b[i], b[k], c]);
    }
  }
  function at(x, y, angle, action) {
    const start = mesh.length,
      c = cos(angle),
      s = sin(angle);
    action();
    const points = new Set();
    for (let j = start; j < mesh.length; j++) for (let i = 0; i < 3; i++) points.add(mesh[j][i]);
    for (const p of points) {
      const [a, b] = p;
      p[0] = x + a * c - b * s;
      p[1] = y + a * s + b * c;
    }
  }
  const coal = '#2b404e',
    navy = '#364d60',
    metal = '#93a9b4',
    yellow = '#ffbe1d',
    white = '#eff5f7',
    light = '#d4e0e5';
  function shade(w = 1, d = 1) {
    for (let i = 0; i < 4; i++) {
      const f = (3 - i) * 0.068;
      tile(
        0.03 + f * 0.4,
        -0.035 - f * 0.16,
        0.008 + i * 0.002,
        w + f,
        d + f,
        ['#c0cdd4', '#b6c5ce', '#a7b8c2', '#95a9b5'][i],
      );
    }
  }
  function leg(x, y) {
    box(x, y, 0.022, 0.175, 0.16, 0.044, dark);
    box(x, y, 0.093, 0.056, 0.056, 0.112, metal);
    box(x, y, 0.42, 0.087, 0.085, 0.57, metal);
    box(x, y, 0.631, 0.104, 0.11, 0.122, navy);
  }

  const dark = '#172d3e', signs = [-1, 1];
  const amber = '#ffac18!', red = '#ff402b!', green = '#49ffb8!';
  const clamp = n => Math.max(0, Math.min(n, 1));
  const smooth = n => clamp(n) ** 2 * (3 - 2 * clamp(n));
  function chevron(x, y, angle, w, color, z = 0.022) {
    at(x, y, angle, () => {
      for (const s of signs) rect([-w*.8,s*w,z], [w*.17,0,z], [w,0,z], [0,s*w,z], color);
    });
  }
  const paint = '#f8fcff!', steel = '#627c8b';

  function color(it){
    if(it.type==='source')return '#1375db';
    if(it.type==='sink')return '#008576';
    return it.machine?'#714ec1':'#c75e21';
  }
  // Transform a complete mesh section once per shared vertex.
  function transform(start,move){
    const seen=new Set();
    for(let i=start;i<mesh.length;i++)for(let j=0;j<3;j++){
      const p=mesh[i][j];
      if(!seen.has(p)){seen.add(p);move(p);}
    }
  }
  // Render in world metres centred around the room origin. Sites refer to
  // cell centres, while the scene API accepts unshifted grid coordinates.
  function room(config) {
    const w=config.width,d=config.depth;
    return {w,d,x:(w-1)/2,y:(d-1)/2,span:Math.hypot(w,d)};
  }
  function floor(r,edit,detail) {
    const {w,d}=r;
    box(0,0,-.174,w+.32,d+.32,.322,metal);
    box(0,0,-.047,w+.34,d+.34,.092,edit?'#a0b6bc':'#b9cbd3');
    if(w*d<=1600){
      const width=edit?.963:.98;
      for(let x=0;x<w;x++)for(let y=0;y<d;y++){
        const c=['#d1dde3','#d4dfe4','#d4e0e3','#d0dce1'][(x*43+y*13)%4];
        tile(x-r.x,y-r.y,0,width,width,c);
        if(edit&&detail>1){
          tile(x-r.x,y-r.y,.002,.075,.016,steel);
          tile(x-r.x,y-r.y,.002,.016,.075,steel);
        }
      }
    }else{
      tile(0,0,0,w,d,'#d2dfe5');
      const step=!detail&&!edit?5:1;
      for(let x=step;x<w;x+=step)tile(x-w/2,0,.001,x%5===0?.064:.021,d,edit?metal:'#bdcdd3');
      for(let y=step;y<d;y+=step)tile(0,y-d/2,.001,w,y%5===0?.064:.021,edit?metal:'#bdcdd3');
    }
    for(let k=0;k<4;k++)at(0,0,k*pi/2,()=>{
      const half=(k%2?d:w)/2,f=-(k%2?w:d)/2;
      tile(0,f+.037,.004,2*half-.05,.042,white);
      box(0,f-.163,-.214,2*half+.324,.024,.059,coal);
      box(0,f-.167,-.057,2*half+.31,.022,.035,light);
      for(const s of signs){
        box(s*(half-.48),f-.172,-.128,.85,.018,.105,yellow);
        box(s*(half+.05),f-.17,-.128,.18,.021,.116,navy);
      }
      for(let i=0;i<=half*2;i++)tile(i-half,f-.071,.003,i%5===0?.048:.022,.127,coal);
      if(detail>0)for(let i=0;i<half*2;i++)tile(i-half+.5,f-.106,.003,.01,.058,steel);
    });
  }

  function door(x, number) {
    box(x,5.104,1.185,2.782,.12,2.37,coal);
    box(x,5.025,1.109,2.52,.047,2.21,'#829ba9');
    for(let i=0;i<12;i++) box(x,4.991,.113+.186*i,2.51,.035,.162,'#b4c4cb');
    for(const k of [-1,0,1]) {
      box(x+k*.712,4.966,1.589,.518,.042,.248,navy);
      box(x+k*.712,4.94,1.589,.457,.024,.193,'#709eb0!');
      box(x+k*.712,4.926,1.655,.455,.007,.023,'#9bc9d7!');
    }
    box(x,4.962,2.35,2.886,.195,.172,metal);
    box(x,5.054,2.672,.74,.103,.258,navy);
    for(let i=0;i<number;i++) box(x+.16*i-(number-1)*.08,4.995,2.675,.068,.023,.162,paint);
    for(const s of signs) {
      const p=x+s*1.367;
      box(p,4.981,1.14,.122,.12,2.28,navy);
      box(p,4.957,.472,.133,.122,.944,yellow);
      for(const h of [.26,.662])box(p,4.888,h,.132,.021,.133,coal);
      box(p,4.957,2.132,.066,.144,.098,green);
    }
  }

  function walls({w,d},back,side,detail){
    if(back)at(0,d/2-5,0,()=>{
      box(0,5.19,1.44,w+.39,.12,2.88,'#c8d5db');
      box(0,5.086,.32,w+.37,.104,.64,'#8da1ad');
      box(0,5.033,.68,w+.37,.044,.086,'#ff741b');
      box(0,5.127,2.923,w+.42,.25,.113,navy);
      box(0,5.047,.101,w+.37,.125,.2,navy);
      if(detail>=2&&w<=40)for(let x=-w/2+.09;x<w/2;x+=.175)
        box(x,5.125,1.75,.013,.016,2.26,light);
      const count=Math.max(1,Math.floor(w/3.25));
      for(let j=0;j<=count;j++) {
        const x=-w/2+j*w/count;
        box(x,5.067,1.452,.136,.16,2.902,navy);
        box(x,4.981,.482,.143,.043,.964,yellow);
      }
      for(let i=0;i<count;i++){
        const x=-w/2+(i+.5)*w/count;
        // Alternate dock doors and light wells along modular wall bays.
        if(i===0||i===count-1||i%3===0) {
          if(detail>0&&count<=12)door(x,i%4+1);
          else {
            box(x,5.028,1.2,2.8,.12,2.4,navy);
            box(x,4.996,1.1,2.51,.09,2.2,metal);
            tile(x,5.018,2.401,2.8,.18,steel);
          }
        }else at(x,0,0,()=>{
          box(0,5.06,1.696,2.534,.11,1.535,navy);
          for(let j=0;j<2;j++)box(0,4.992,1.326+j*.737,2.379,.034,.689,['#7cb4cd!','#a2cfe1!'][j]);
          if(detail>0){
            for(const s of signs)box(s*.405,4.973,1.694,.034,.044,1.456,navy);
            box(0,4.997,.939,2.646,.27,.09,metal);
            box(0,5.009,2.654,1.216,.223,.102,metal);
            box(0,4.974,2.613,1.048,.166,.064,'#faffec!');
            for(let k=0;k<3;k++)box(-.066+k*.066,5.035,.66,.024,.044,.461,navy);
          }
        });
      }
    });
    if(side)at(5-w/2,0,0,()=>{
      box(-5.119,0,.676,.156,d+.386,1.352,light);
      box(-5.055,0,.26,.097,d+.373,.516,metal);
      box(-5.006,0,.574,.048,d+.369,.066,'#ff741b');
      box(-5.112,0,1.374,.21,d+.422,.082,navy);
      const count=Math.ceil(d/2.15);
      for(let k=0;k<=count;k++){
        const y=(k/count-.5)*d;
        box(-5.058,y,.687,.157,.098,1.374,navy);
        box(-4.982,y,.347,.096,.121,.694,yellow);
        if(detail>1&&k<count&&k%2===0){
          box(-5.014,y+.85,.967,.156,.601,.433,metal);
          for(let i=0;i<4;i++)box(-4.928,y+.85,.86+.07*i,.045,.504,.034,navy);
        }
      }
    });
  }

  function stand(accent) {
    shade(.907,.895);
    for(const s of signs) {
      for(const f of signs)leg(.38*s,.353*f);
      box(.38*s,0,.225,.056,.772,.074,navy);
    }
    box(0,.357,.225,.755,.055,.072,navy);
    box(0,0,.739,.944,.962,.138,coal);
    box(0,-.476,.762,.957,.036,.091,accent);
    box(.248,-.491,.766,.204,.012,.046,dark);
    for(let k=0;k<3;k++)box(.19+.041*k,-.496,.766,.024,.014,.023,k===0?green:metal);
  }
  function scanner(accent) {
    stand(accent);
    box(0,0,.843,.966,.955,.071,metal);
    box(0,0,.888,.822,.796,.024,'#718c9a');
    for(const s of signs) {
      for(const f of signs) {
        tile(s*.334,f*.339,.902,.086,.022,paint);
        tile(s*.366,f*.31,.902,.022,.065,paint);
      }
      // Corner posts and cantilever leave both axes of the line open.
      box(.449*s,.412,1.207,.081,.128,.798,navy);
      box(.449*s,.409,.973,.095,.126,.144,accent);
      box(.449*s,.407,1.266,.086,.099,.411,dark);
      box(.404*s,.409,1.266,.013,.043,.376,'#a9efe6!');
      box(.439*s,.339,1.282,.027,.018,.244,metal);
      box(.449*s,.267,1.578,.085,.377,.074,navy);
    }
    box(0,.116,1.664,.986,.364,.17,dark);
    box(0,.113,1.765,.989,.361,.057,accent);
    for(const s of signs) {
      tile(.416*s,.111,1.796,.038,.253,paint);
      box(.274*s,.104,1.556,.166,.175,.052,'#f5ffed!');
      box(.487*s,.106,1.66,.024,.208,.054,metal);
    }
    box(0,.111,1.552,.247,.208,.067,metal);
    rod([0,.109,1.458],[0,.109,1.533],.066,coal,.076,12);
    rod([0,.109,1.445],[0,.109,1.46],.044,green,.044,12);
    box(0,-.076,1.667,.662,.035,.045,'#a9e1ef!');
    // The monitor sits above the tallest visual carton.
    box(-.363,.419,1.55,.199,.068,.222,dark);
    box(-.363,.379,1.55,.176,.015,.192,'#0b3344!');
    for(let k=0;k<3;k++)box(-.374,.368,1.599-k*.044,.131-k*.021,.012,.017,k?light:green);
    box(.35,.225,1.824,.084,.081,.076,navy);
    box(.35,.225,1.897,.071,.073,.076,green);
  }
  const timber = ['#c88b50','#dda661','#ce9457','#e4aa68','#d89d5e'];
  function pallet(variant) {
    shade(.97,.97);
    for(const x of [-.393,0,.393]) {
      box(x,0,.021,.131,.974,.042,'#b58150');
      for(const y of [-.391,0,.391])box(x,y,.085,.128,.128,.09,'#946440');
    }
    for(let j=0;j<7;j++)box(0,-.418+j*.14,.143,.967,.123,.037,'#d4a373');
    const tiers=variant % 3 === 0 ? 3 : 4;
    for(let k=0;k<tiers;k++)for(const s of signs) for(const f of signs) {
      const x=s*.223,y=f*.223,h=.54+k*.38;
      box(x,y,h-.19,.435,.436,.376,timber[(s+f+2+2*k+variant)%5]);
      if(f<0) {
        box(x,-.444,h-.046,.043,.009,.081,'#efba80');
        box(x-.111,-.446,h-.092,.086,.007,.093,white);
        box(x-.111,-.451,h-.098,.053,.007,.024,coal);
      }
      if(s>0) {
        box(.444,y,h-.046,.009,.056,.087,'#aa703e');
        box(.446,y+.106,h-.091,.009,.075,.084,white);
      }
      if(k===tiers-1) {
        tile(x,y,h,.047,.437,'#fac785');
        tile(x-.116,y+.038,h,.108,.122,paint);
        for(let i=0;i<5;i++) tile(x-.152+.018*i,y+.012,h+.003,i%2?.008:.012,.041,coal);
      }
    }
    const top=.166+tiers*.38;
    for(const s of signs) {
      tile(.308*s,0,top,.033,.898,navy);
      tile(0,.27*s,top+.003,.898,.032,navy);
      for(const f of signs) {
        box(.308*s,.45*f,(top+.149)/2,.033,.014,top-.144,navy);
        box(.449*f,.27*s,(top+.149)/2,.014,.032,top-.145,navy);
      }
      box(.308*s,-.458,top-.111,.048,.013,.062,metal);
    }
  }

  const kraft = ['#cb863f', '#d89951', '#dfaa6f', '#e7af65', '#d1975e'];
  function parcelMesh({parcel, z}) {
    const {length:l, width:w, height:h} = parcel.body;
    const x=0,y=0,top = z + h, f = y - w / 2, r = x + l / 2;
    const tape = parcel.kind === 'flag' ? '#ff7e25' : '#f4c582';
    const label = Math.min(0.144, l * 0.345, w * 0.68, h * 0.8);
    box(x, y, z + h / 2, l, w, h, kraft[parcel.id % kraft.length]);
    tile(x, y, top + 0.002, 0.055, w, tape);
    tile(x, y, top + 0.003, 0.009, w, '#bf8745');
    const fold = Math.min(0.068, h * 0.78);
    box(x, f, top - fold / 2, 0.054, 0.006, fold, tape);
    box(r, y, top - fold / 2, 0.006, Math.min(w, 0.065), fold, '#aa7341');
    if (parcel.kind === 'heavy') {
      for (const s of signs) {
        const u = x + l * 0.4 * s;
        tile(u, y, top + 0.004, 0.028, w, coal);
        box(u, f, z + h / 2, 0.029, 0.007, h, coal);
      }
    }
    const cx = x - l * 0.231;
    tile(cx, y, top + 0.005, label, label * 1.29, '#fffdf7!');
    box(x + 0.23 * l, f - 0.002, top - label * 0.646, label, 0.006, label * 0.986, '#fffdf7');
    box(x + 0.24 * l, f - 0.006, top - label * 0.792, label * 0.638, 0.004, label * 0.237, coal);
    for (let i = -3; i <= 3; i++) {
      tile(cx + i * label * 0.117, y - 0.171 * label, top + 0.007,
        label * ((parcel.id >> (i + 3)) & 1 ? 0.09 : 0.049), label * 0.467, dark);
    }
    tile(cx - 0.079 * label, y + 0.269 * label, top + 0.007, label * 0.642, 0.11 * label, coal);
  }

  // Camera-facing tags use geometry so both WebGL and the offline exporter
  // resolve the same pixels and tags act as part of each equipment hit area.
  const glyphs = {
    A:[2,5,7,5,5],B:[6,5,6,5,6],O:[7,5,5,5,7],
    0:[7,5,5,5,7],1:[2,6,2,2,7],2:[7,1,7,4,7],3:[7,1,7,1,7],
    4:[5,5,7,1,1],5:[7,4,7,1,7],6:[7,4,7,5,7],
    7:[7,1,1,1,1],8:[7,5,7,5,7],9:[7,5,7,1,7],
  };
  // A worktable, terminal, lamp, and roller build a human-operated station.
  function table(accent){
    stand(accent);
    box(0,0,.842,.978,.943,.07,metal);
    box(0,-.04,.891,.741,.71,.018,steel);
    for(const s of signs){
      tile(s*.306,.196,.904,.076,.018,paint);
      tile(s*.34,.16,.904,.018,.09,paint);
      box(.452*s,.401,1.204,.054,.061,.655,navy);
      box(.452*s,.401,1.374,.069,.083,.096,accent);
    }
    box(0,.401,1.536,.976,.109,.079,navy);
    box(0,.389,1.495,.743,.128,.035,'#feffce!');
    box(-.242,.389,1.561,.336,.065,.246,dark);
    box(-.242,.35,1.561,.304,.02,.208,'#14425a');
    for(let j=0;j<3;j++)box(-.244,.331,1.605-j*.044,.219-j*.032,.029,.013,j?white:green);
    box(.403,.401,.956,.106,.119,.094,coal);
    box(.403,.401,1.01,.075,.082,.036,white);
    box(.419,-.346,1.181,.056,.056,.616,navy);
    box(.419,-.346,1.492,.109,.11,.128,dark);
  }

  function simpleUnit(it,accent,detail){
    if(detail){
      for(const f of signs)for(const s of signs)box(s*.39,.399*f,.39,.091,.091,.78,metal);
      box(0,0,.737,.975,.94,.109,navy);
    }else box(0,0,.398,.918,.901,.796,navy);
    box(0,0,.85,.974,.948,.1,accent);
    for(const s of signs)box(.439*s,.406,1.291,.088,.112,.782,navy);
    box(0,.394,1.685,.96,.172,.119,accent);
  }

  function block(o,i,detail){
    const w=o.w,h=o.h;
    if(w*h<=4&&detail>=2){
      for(let x=0;x<w;x++)for(let y=0;y<h;y++)at(x-(w-1)/2,y-(h-1)/2,0,()=>pallet(i+x+y));
      return;
    }
    // A single exclusion zone replaces individual stacks for large footprints.
    shade(w,h);
    box(0,0,.118,w-.052,h-.052,.236,coal);
    box(0,0,.806,w-.101,h-.101,1.137,'#c18b52');
    tile(0,0,1.378,w-.089,h-.089,'#e6ac70');
    const rows=Math.max(1,Math.min(h,8)),cols=Math.max(1,Math.min(w,8));
    for(let k=0;k<cols;k++){
      const x=((k+.5)/cols-.5)*w;
      tile(x,0,1.379,.084,h-.094,'#f6c88d');
      if(!k)continue;
      tile(x-w/(2*cols),0,1.381,.023,h-.087,'#855835');
    }
    for(let k=1;k<rows;k++)tile(0,(k/rows-.5)*h,1.381,w-.086,.024,'#855835');
    for(const s of signs){
      tile(0,s*(h/2-.277),1.383,w-.074,.065,navy);
      tile(s*(w/2-.277),0,1.384,.065,h-.069,navy);
      for(const a of signs){
        box(s*(w/2-.277),a*(h/2-.048),.808,.066,.022,1.145,navy);
        box(a*(w/2-.048),s*(h/2-.277),.808,.022,.066,1.145,navy);
      }
    }
  }
  const span=(spans,id,action)=>{
    const start=mesh.length;
    action();
    if(mesh.length>start)spans.push({start,end:mesh.length,id});
  };
  const key=(x,y)=>x+256*y;
  // Count full trips, not sampled vehicles. The same aisle can be shared
  // by several routes, including routes using it in opposite directions.
  const levels=['#91ded5!','#32a9ae!','#fbac39!','#eb4a31!'];
  const emptyPeak=Object.freeze({peak:0,x:null,y:null});
  function tileTraffic(view,r,previous){
    const paths=view.plan?.paths||[],flows=view.transfers||[];
    if(!paths.length||!flows.length)return null;
    // Stable room geometry and unchanged completion counters are common
    // between frames, especially at 1x playback. Ignore open reservations.
    if(previous && previous.w===r.w && previous.d===r.d &&
      previous.paths===paths && previous.rows.length===flows.length &&
      flows.every((t,i)=>{
        const e=previous.rows[i];
        return e.from===t.from && e.to===t.to && e.count===t.departed-t.incoming;
      }))return previous;
    const rows=flows.map(t=>({from:t.from,to:t.to,count:t.departed-t.incoming}));
    const trips=new Map(rows.map(e=>[e.from+':'+e.to,e.count]));
    const visits=new Map();
    for(const p of paths){
      const count=trips.get(p.from+':'+p.to);
      if(!(count>0))continue;
      // The first and last coordinates are station footprints, not aisles.
      for(let i=1;i<p.points.length-1;i++){
        const {x,y}=p.points[i],k=key(x,y);
        visits.set(k,(visits.get(k)||0)+count);
      }
    }
    let peak=0,hotspot=Infinity;
    for(const [k,n] of visits){
      if(n>peak||n===peak&&k<hotspot){peak=n;hotspot=k;}
    }
    const summary=peak?Object.freeze({peak,x:hotspot%256,y:hotspot>>8}):emptyPeak;
    const previousMesh=mesh;
    mesh=[];
    for(const [k,n] of visits){
      const x=k%256-r.x,y=(k>>8)-r.y;
      tile(x,y,.006,.942,.942,levels[Math.ceil(4*n/peak)-1]);
      // Brackets key the legend to one precise tile, even in pixel mode.
      if(k===hotspot)for(const s of signs)for(const f of signs){
        tile(x+s*.348,y+f*.422,.009,.225,.063,'#142e3e!');
        tile(x+s*.422,y+f*.348,.009,.063,.225,'#142e3e!');
      }
    }
    const scale=divisorFor(r);
    if(scale>1)transform(0,p=>{p[0]/=scale;p[1]/=scale;p[2]/=scale;});
    const tiles=mesh;
    mesh=previousMesh;
    return {summary,visits,paths,rows,tiles,w:r.w,d:r.d};
  }
  function arrange(view,r,detail) {
    const {config,plan}=view;
    const obstacles=(config.obstacles||[]).map((o,i)=>({
      id:'@'+i,index:i,type:'obstacle',w:o.w,h:o.h,
      x:o.x+(o.w-1)/2-r.x,y:o.y+(o.h-1)/2-r.y
    }));
    // Staff glyphs prefer unused floor space. The node model may have
    // more simultaneous servers than a single illustrative worktable.
    const occupied=new Set(config.stations.map(it=>key(it.x,it.y))),used=new Set();
    for(const p of plan?.paths||[])for(const q of p.points)used.add(key(q.x,q.y));
    for(const o of config.obstacles||[])for(let y=o.y;y<o.y+o.h;y++)
      for(let x=o.x;x<o.x+o.w;x++)occupied.add(key(x,y));
    const dirs=[[0,-1],[1,0],[0,1],[-1,0],[-1,-1],[1,-1],[-1,1],[1,1]];
    function free(it,order){
      for(const i of order){
        const [dx,dy]=dirs[i],x=it.x+dx,y=it.y+dy,k=key(x,y);
        if(x>=0&&y>=0&&x<r.w&&y<r.d&&!occupied.has(k)&&!used.has(k)){
          occupied.add(k);
          return {x,y,i,dx,dy};
        }
      }
    }
    const stations=config.stations.map((it,index)=>{
      const site={...it,index,x:it.x-r.x,y:it.y-r.y,angle:0,worker:false,accent:color(it)+'!'};
      if(it.type!=='process'||it.machine)return site;
      const chosen=free(it,[0,1,3,2]);
      if(chosen){
        site.angle=chosen.i*pi/2;
        site.worker={x:site.x+.816*chosen.dx,y:site.y+.816*chosen.dy,heading:site.angle+pi/2};
      }
      return site;
    });
    // Assign representative queue carts only after all staff positions.
    // They must never spill into a live aisle, wall, workstation or worker.
    for(const site of stations){
      if(site.type!=='process')continue;
      const spot=free(config.stations[site.index],site.machine?[3,1,2,0,4,5,6,7]:[3,1,2,0]);
      if(spot)site.cart={x:spot.x-r.x,y:spot.y-r.y,angle:spot.i*pi/2};
    }
    // A second bank holds the next three FIFO positions. Allocate it only
    // after each station has had a chance to claim its primary shelf.
    for(const site of stations){
      if(!site.cart||site.capacity<=4)continue;
      const source=config.stations[site.index];
      const spot=free(source,[3,1,2,0,4,5,6,7]);
      if(spot)site.reserve={x:spot.x-r.x,y:spot.y-r.y};
    }
    return {obstacles,stations};
  }
  function routes(view,r,detail,selected,traffic){
    const list=view.plan?.paths||[],byId=new Map(view.config.stations.map(q=>[q.id,q]));
    const segments=new Map();
    // Shared segments are drawn once. Connections to the selected station
    // take priority. Suppress tiny per-tile arrows on long routes.
    const related=p=>selected&&(p.from===selected||p.to===selected);
    for(const p of list){
      const highlight=related(p),station=byId.get(p.from);
      if(!station)continue;
      const accent=traffic?(highlight?'#142e3e!':'#456271!'):highlight?'#f27427!':color(station)+'!';
      for(let i=1;i<p.points.length;i++){
        const a=p.points[i-1],b=p.points[i],k=a.x+b.x+512*(a.y+b.y);
        if(!segments.has(k)||highlight)segments.set(k,{a,b,accent,highlight});
      }
    }
    const stripe=(detail===0?.31:detail===1?.194:.093)*(traffic?.72:1),step=detail>=2?2:detail===1?4:8;
    let serial=0;
    for(const {a,b,accent,highlight} of segments.values()){
      const x=(a.x+b.x)*.5-r.x,y=(a.y+b.y)*.5-r.y,horizontal=a.x!==b.x;
      const wide=stripe*(highlight?1.5:1);
      const z=highlight?.024:.019;
      tile(x,y,z-.002,horizontal?1.14:wide+.073,horizontal?wide+.073:1.14,paint);
      tile(x,y,z,horizontal?1+wide:wide,horizontal?wide:1+wide,accent);
      if((serial++%step===0||highlight&&detail)&&segments.size<3000){
        const angle=Math.atan2(b.y-a.y,b.x-a.x);
        chevron(x,y,angle,wide+.065,paint,z+.001);
        chevron(x,y,angle,wide+.036,accent,z+.002);
      }
    }
  }
  function surround(it,status){
    const w=it.w||1,h=it.h||1;
    for(const s of signs){
      tile(s*w*.5,0,.037,.088,h+.11,status);
      tile(0,s*h*.5,.037,w+.11,.088,status);
      for(const f of signs) {
        tile(s*(w*.5+.025),f*(h*.5-.097),.038,.117,.32,status);
        tile(f*(w*.5-.097),s*(h*.5+.025),.038,.32,.117,status);
      }
    }
  }
  function architecture(view,r,detail,back,side,options) {
    const spans=[],items=arrange(view,r,detail);
    const {edit,paths,invalid,dragging,selected}=options;
    mesh=[];
    floor(r,edit,detail);
    walls(r,back,side,detail);
    if(paths!==false)routes(view,r,detail,selected,options.traffic);
    if(!edit&&!options.traffic)belts(view,r,detail,selected,paths!==false);
    for(const it of items.stations)if(it.cart)span(spans,it.id,()=>{
      bufferCart(it,detail);
      if(it.reserve)bufferCart({...it,cart:it.reserve},detail);
    });
    const status=invalid?red:dragging?green:amber;
    const lots=items.obstacles.reduce((n,o)=>n+o.h*o.w,0);
    for(const o of items.obstacles)span(spans,o.id,()=>at(o.x,o.y,0,()=>{
      block(o,o.index,lots<=26?detail:1);
      if(o.id===selected)surround(o,status);
    }));
    for(const it of items.stations)span(spans,it.id,()=>at(it.x,it.y,it.angle,()=>{
      if(it.type!=='process')port(it,detail);
      else if(detail>1){
        if(it.machine)scanner(it.accent);
        else table(it.accent);
      }else simpleUnit(it,it.accent,detail);
      if(it.id===selected)surround(it,status);
    }));
    return {items,spans,base:mesh};
  }

  function pick(renderer, frame, x, y) {
    const {camera, faces, spans} = frame;
    const samples = [[0,0],[3,0],[-3,0],[0,3],[0,-3],[3,3],[-3,3],[3,-3],[-3,-3]]
      .map(([dx,dy]) => ({x:x+dx, y:y+dy, z:-Infinity, id:null}));
    const cache = new Map();
    function project(v) {
      if (!cache.has(v)) cache.set(v, renderer.project(v, camera));
      return cache.get(v);
    }
    let index = 0;
    for (let i = 0; i < faces.length; i++) {
      const offset = i;
      while (index < spans.length && offset >= spans[index].end) index++;
      const span = spans[index];
      const id = span && offset >= span.start ? span.id : null;
      const face = faces[i];
      const a = project(face[0]), b = project(face[1]), c = project(face[2]);
      if (x + 3 < Math.min(a[0],b[0],c[0]) || x - 3 > Math.max(a[0],b[0],c[0]) ||
          y + 3 < Math.min(a[1],b[1],c[1]) || y - 3 > Math.max(a[1],b[1],c[1])) continue;
      const bx = b[0]-a[0], by = b[1]-a[1], cx = c[0]-a[0], cy = c[1]-a[1];
      const area = bx*cy - by*cx;
      if (Math.abs(area) < 1e-8) continue;
      for (const pixel of samples) {
        const dx = pixel.x-a[0], dy = pixel.y-a[1];
        const u = (dx*cy - dy*cx)/area, v = (dy*bx - dx*by)/area;
        if (u < 0 || v < 0 || u+v > 1) continue;
        const z = (1-u-v)*a[2] + u*b[2] + v*c[2];
        if (z >= pixel.z) { pixel.z = z; pixel.id = id; }
      }
    }
    return samples.find(pixel => pixel.id != null)?.id ?? null;
  }

  const mix = (a,b,t) => a+(b-a)*t;
  const between = (a,b,t) => a.map((x,k)=>mix(x,b[k],t));
  // Equal-length two-link chain. Project the bend pole into the end plane.
  function joint(a,b,length,pole) {
    const dir=b.map((x,i)=>x-a[i]);
    const axis=unit(dir);
    const dot=axis.reduce((d,v,i)=>d+v*pole[i],0);
    const bend=unit(pole.map((x,i)=>x-axis[i]*dot));
    const radius=Math.sqrt(Math.max(0,length**2-(Math.hypot(...dir)/2)**2));
    return between(a,b,.5).map((x,i)=>x+bend[i]*radius);
  }

  // The articulated operator represents the visible service position.
  // Work progress freezes with the station clock, including on an outage.
  function operator(site,job,kind,drawIn){
    const w=site.worker;
    const yaw=w.heading+pi/2;
    const accent=site.accent,vest='#d6ee44',boots='#1b2c3a';
    const clothes='#294052',skin=site.index%2?'#a66846':'#d8996d';
    const fraction=job.working?clamp(job.progress||0):0;
    const reach=job.working?job.reach:0;
    const feet=[{y:.056,z:0},{y:-.056,z:0}];
    const hip=.935-.48*Math.max(...feet.map(p=>p.y*p.y))-.102*reach;
    const sway=(feet[0].y-feet[1].y)*.023;
    const lean=-.021-.098*reach;
    const shoulder=hip+.47;

    at(w.x,w.y,yaw,()=>{
      ring(.073,-.034,.026,.383,.282,'#bac8d0');
      ring(.058,-.022,.027,.32,.241,'#9aaeb9');
      ring(0,.009,.029,.256,.159,'#8096a3');
      for(const k of [0,1]) {
        const f=feet[k],x=signs[k]*.112,y=f.y,z=f.z+.016;
        if(z<.045) ring(x+.023,y-.033,.031,.096,.159,'#748c9a');
        const ankle=[x,y,z+.109],pelvis=[x+sway,0,hip];
        const knee=joint(ankle,pelvis,.427,[0,-1,0]);
        box(x,y-.044,z+.025,.128,.272,.051,dark);
        box(x,y-.031,z+.069,.128,.245,.061,boots);
        box(x,y+.012,z+.104,.128,.148,.079,coal);
        rod(ankle,knee,.064,clothes,.08);
        rod(knee,pelvis,.083,navy,.099);
        rod([x,y,z+.15],[x,y,z+.19],.067,metal,.073);
      }
      const trunk=(z,r,h,top,c)=>rod(
        [sway,lean*z/.47,hip+z],[sway,lean*(z+h)/.47,hip+z+h],r,c,top,12);
      trunk(-.061,.161,.535,.205,clothes);
      trunk(-.024,.174,.061,.181,boots);
      trunk(.061,.181,.412,.208,vest);
      trunk(.137,.192,.041,.197,white);
      trunk(.209,.198,.037,.20,white);
      for(const s of signs) for(const f of signs) {
        rod([sway+s*.113,lean*.42+f*.144,hip+.204],
          [sway+s*.125,lean+f*.152,shoulder],.023,white,.025,5);
      }
      // Helmet, peak, reflective patch, face shield and ear guards.
      const hx=sway,hy=lean-.018-.042*reach;
      rod([sway,lean,shoulder-.026],[hx,hy,shoulder+.119],.08,skin,.081);
      rod([hx,hy-.029,shoulder+.082],[hx,hy,shoulder+.284],.092,skin,.121,12);
      box(hx,hy-.106,shoulder+.198,.165,.033,.042,boots);
      rod([hx,hy,shoulder+.239],[hx,hy,shoulder+.324],.134,accent,.098,12);
      rod([hx,hy,shoulder+.322],[hx,hy,shoulder+.341],.102,accent,.055,12);
      box(hx,hy-.126,shoulder+.246,.215,.15,.021,accent);
      box(hx,hy-.132,shoulder+.288,.069,.015,.029,white);
      for(const s of signs) {
        box(hx+s*.12,hy,shoulder+.225,.037,.081,.096,boots);
        box(hx+s*.136,hy,shoulder+.225,.024,.062,.078,accent);
        const upper=[sway+.197*s,lean,shoulder-.029];

        const resting=[s*.252,lean-.095,shoulder-.569];
        const sweep=sin(fraction*4*pi),heavy=kind==='heavy';
        const task=[s*(heavy?.357:.26),-.598+drawIn-.044*s*sweep,(heavy?1.179:1.119)+.032*s*sweep];
        const hand=between(resting,task,reach);
        const elbow=joint(upper,hand,.331,[s*.62,.85,-.93]);
        rod(upper,elbow,.086,clothes,.063);
        rod(elbow,hand,.066,navy,.043);
        rod(between(upper,elbow,.42),between(upper,elbow,.52),.08,accent,.079);
        const tip=[hand[0],hand[1]-.035-.061*reach,hand[2]-.071+.043*reach];
        rod(hand,tip,.049,'#98aab1',.043);
      }
    });
  }
  function carton(id,kind,z,detail){
    const heavy=kind==='heavy';
    const body=heavy?{length:.66,width:.56,height:.46}:{length:.455,width:.391,height:.34};
    if(detail>=2)parcelMesh({parcel:{body,id,kind},z});
    else{
      box(0,0,z+body.height/2,body.length,body.width,body.height,kraft[id%5]);
      tile(0,0,z+body.height+.01,.105,body.width,kind==='flag'?amber:paint);
    }
  }
  // Waiting hardware is part of the room. Only the parcels move.
  function bufferCart(it,detail){
    const {x,y}=it.cart;
    at(x,y,0,()=>{
      shade(.82,.74);
      for(const s of signs)for(const f of signs){
        box(s*.344,f*.29,.104,.077,.116,.16,dark);
        box(s*.366,f*.32,.98,.041,.042,1.65,steel);
        if(detail>1)box(s*.368,f*.322,1.71,.045,.046,.138,it.accent);
      }
      for(const z of [.28,.902,1.524]){
        box(0,0,z-.037,.755,.677,.07,navy);
        box(0,0,z-.009,.75,.672,.018,metal);
        box(0,-.336,z-.032,.758,.023,.048,it.accent);
      }
    });
  }

  // The intake and handoff events are instantaneous in the model. Show
  // the corresponding crossing through a covered port using spatial
  // clipping. There is no synthetic grace interval after final handoff.
  function port(it,detail){
    stand(it.accent);
    box(0,0,.854,.974,.977,.092,metal);
    for(const s of signs){
      for(const f of signs)box(s*.439,f*.439,1.166,.082,.082,.56,navy);
      for(const turn of [0,pi/2])at(0,0,turn,()=>{
        box(0,s*.367,1.171,.789,.017,.538,dark);
        if(detail>1)for(let k=-3;k<=3;k++)box(k*.1,s*.379,1.171,.006,.008,.528,navy);
        box(0,s*.47,1.456,.858,.021,.045,it.accent);
      });
    }
    box(0,0,1.473,.99,.99,.108,navy);
    box(0,0,1.553,.95,.95,.071,it.accent);
    if(detail>1){
      tile(0,0,1.59,.73,.73,metal);
      tile(0,0,1.593,.639,.63,it.accent);
      chevron(0,0,it.type==='source'?0:pi,.225,white,1.597);
    }
  }

  // A low-profile, fixed conveying surface replaces illustrative vehicles
  // that formerly vanished a fraction of a tile before every workstation.
  // Merge duplicate cells and leave traffic maps unobstructed.
  function belts(view,r,detail,selected,paths){
    const cells=new Map();
    for(const path of view.plan?.paths||[]){
      const focus=selected===path.from||selected===path.to;
      for(let i=1;i<path.points.length-1;i++){
        const a=path.points[i-1],b=path.points[i],c=path.points[i+1],k=key(b.x,b.y);
        const flags=(a.x<b.x||c.x<b.x?1:0)|(a.x>b.x||c.x>b.x?2:0)|
          (a.y<b.y||c.y<b.y?4:0)|(a.y>b.y||c.y>b.y?8:0);
        const cell=cells.get(k);
        if(cell){cell.flags|=flags;cell.focus||=focus;}
        else cells.set(k,{x:b.x-r.x,y:b.y-r.y,flags,angle:Math.atan2(c.y-b.y,c.x-b.x),focus});
      }
    }
    for(const {x,y,flags,angle,focus} of cells.values()){
      const l=flags&1?.5:.397,h=flags&2?.5:.397,b=flags&4?.5:.397,t=flags&8?.5:.397;
      const cx=x+(h-l)/2,cy=y+(t-b)/2;
      if(!detail||cells.size>800){
        tile(cx,cy,.9,l+h,t+b,focus&&paths?'#ce7940':'#688298');
        continue;
      }
      const stripe=focus&&paths?amber:metal;
      box(cx,cy,.833,l+h,t+b,.134,navy);
      tile(cx,cy,.901,l+h-.018,t+b-.018,'#506879');
      if(detail>=2&&cells.size<=160){
        const straight=flags===3||flags===12;
        if(straight)at(x,y,flags===12?pi/2:0,()=>{
          for(let k=-3;k<=3;k++)tile(k/7,0,.902,.022,.702,'#7591a1');
          for(const s of signs)box(0,s*.39,.85,.977,.034,.06,stripe);
        });
        if((x+y+r.x+r.y)%2===0){
          box(x,y,.393,.133,.175,.754,steel);
          box(x,y,.051,.346,.331,.052,navy);
        }
      }
      if(paths)chevron(x,y,angle,.13,focus?amber:light,.903);
    }
  }

  function zone(view,items,r){
    const byId=new Map(items.stations.map(s=>[s.id,s]));
    const active=new Map((view.active||[]).map(p=>[p.station,p]));
    const states=new Map((view.stations||[]).map(s=>[s.id,s]));
    const out=[],gestures=new Map();
    const Z=.905;
    function pose(p,mode,x,y,z,more={}){
      out.push({id:p.id,kind:p.kind,mode,x,y,z,...more});
    }
    // Brake on the final inbound tile. A queued item enters the empty
    // edge of the table and does not materialize inside the worker's box.
    function offset(it,p,t){
      const dx=(p.inX||0)*(p.lip||0),dy=(p.inY||0)*(p.lip||0);
      if(!it.cart||!t)return [dx,dy,0];
      const shelf=(p.slot>=3&&it.reserve)||it.cart;
      return [dx+(shelf.x-it.x-dx)*t,dy+(shelf.y-it.y-dy)*t,([.902,.28,1.524][p.slot%3]-Z)*t];
    }
    function queued(it,q){
      if(!it||!states.get(q.station)?.waiting)return;
      const [x,y,z]=offset(it,q,smooth(q.waitedMs/910));
      pose(q,'waiting',it.x+r.x+x,it.y+r.y+y,Z+z,{station:it.id,compact:!it.cart});
    }
    for(const q of view.motion?.queue||[])queued(byId.get(q.station),q);
    const jobs=view.motion?.jobs||[...active.values()].map(p=>({...p,bench:0,
      duration:1,workedMs:states.get(p.station)?.progress||0,waitedMs:0,
      blocked:!states.get(p.station)?.working}));
    for(const job of jobs){
      const it=byId.get(job.station);
      if(!it||job.bench>=9)continue;
      const primary=active.get(it.id);
      const p=primary?.id===job.id?primary:job;
      const phase=clamp(job.workedMs/job.duration);
      const initial=it.cart?smooth(job.waitedMs/910):0;
      const release=job.inX||job.inY?Math.min(.43,(initial?910:530)/job.duration):0;
      const returned=release?smooth(phase/release):1;
      const [dx,dy,dz]=offset(it,job,initial).map(v=>v*(1-returned));
      const work=clamp((phase-release)/(1-release));
      const reach=smooth(work/.17)*smooth((1-work)/.17);
      const lead=job.bench===0;
      // Parallel processing shares one visual workstation. Stable miniature
      // positions show up to nine server slots, never a substituted ID.
      const side=Math.min(3,Math.ceil(Math.sqrt(it.servers||1)));
      const spread=side>1?returned*smooth(phase/.15)*smooth((1-phase)/.15):0;
      const size=1-spread*(1-1/side);
      const u=(job.bench%side-(side-1)/2)*.74*spread/side;
      const v=(Math.floor(job.bench/side)-(side-1)/2)*.68*spread/side;
      const drawIn=it.worker&&lead&&side===1?.091*reach:0;
      const x=it.x+r.x+dx+cos(it.angle)*u-sin(it.angle)*(v-drawIn);
      const y=it.y+r.y+dy+sin(it.angle)*u+cos(it.angle)*(v-drawIn);
      pose(p,job.blocked?'blocked':'service',x,y,Z+dz,{station:it.id,size});
      if(lead)gestures.set(it.id,{reach,drawIn,work,kind:p.kind,working:!job.blocked});
    }
    const trips=new Map((view.motion?.trips||[]).map(t=>[t.id,t]));
    for(const p of view.parcels||[]){
      const t=trips.get(p.id),cuts=[];
      if(t){
        for(const [boundary,dist,id] of [[t.entry,t.moved,t.from],[t.exit,t.remaining,t.to]]){
          if(!boundary||dist>=.74)continue;
          const port=byId.get(id);
          if(!port)continue;
          const dx=p.x-port.x-r.x,dy=p.y-port.y-r.y;
          cuts.push({axis:Math.abs(dx)>Math.abs(dy)?0:1,sign:Math.sign(dx||dy)||1,limit:.375-dist});
        }
      }
      // Staging at a process station uses the shelf below its bench. The
      // tray descends and returns within the exact booked waiting interval.
      const drop=p.laneWaiting&&t&&!t.entry?.68*smooth(t.stagedMs/750):0;
      const brake=t&&!t.exit?t.lip*clamp(1-t.remaining)**1.5:0;
      pose(p,p.laneWaiting?'staged':'travel',p.x+brake*(t?.inX||0),p.y+brake*(t?.inY||0),Z-drop,{cuts});
    }
    return {out,gestures,states};
  }
  function sampleMotion(view){
    const r=room(view.config);
    return zone(view,arrange(view,r,2),r).out;
  }

  function jobState(it,state,detail,gesture){
    const status=state.stopped?red:state.blocked?amber:state.working?green:metal;
    const {drawIn=0,work=0,kind='regular',reach=0}=gesture||{};
    at(it.x,it.y,it.angle,()=>{
      if(it.type!=='process'){
        box(0,-.49,1.465,.37,.021,.045,status);
      }else if(it.machine){
        box(.35,.225,1.897,.076,.077,.083,status);
        box(0,-.079,1.667,.654,.035,.042,status);
        if(gesture?.working&&reach>0&&it.servers===1){
          const heavy=kind==='heavy',y=(heavy?.255:.186)*cos(work*8*pi);
          tile(0,y,heavy?1.376:1.256,(heavy?.661:.46)*reach,.024,green);
        }
      }else box(.419,-.346,1.514,.114,.12,.084,status);
      const total=it.capacity||1,fill=clamp((state.waiting||0)/total);
      if(fill>0){
        box(0,-.505,.73,.967,.041,.097,dark);
        box(-.46+.46*fill,-.531,.73,.92*fill,.023,.063,fill===1?red:amber);
      }
      if(state.stopped||state.blocked)surround(it,status);
    });
    if(it.worker){
      if(detail>=2)operator(it,{working:gesture?.working,progress:work,reach},kind,drawIn);
      else at(it.worker.x,it.worker.y,it.angle,()=>{
        box(0,0,.488,.328,.275,.915,navy);
        box(0,0,1.196,.429,.33,.541,'#d6ee44');
        box(0,0,1.31,.452,.365,.062,white);
        box(0,0,1.582,.238,.238,.228,'#ab6c4c');
        box(0,0,1.703,.284,.29,.132,it.accent);
      });
    }
  }

  function clip(start,cut){
    const {axis,sign,limit}=cut;
    const faces=mesh.splice(start);
    const distance=p=>p[axis]*sign-limit;
    for(const face of faces){
      const poly=[];
      let a=face[2],u=distance(a);
      for(let k=0;k<3;k++){
        const b=face[k],v=distance(b);
        if((u>0)!==(v>0))poly.push(between(a,b,u/(u-v)));
        if(v>0)poly.push(b);
        a=b;u=v;
      }
      for(let i=2;i<poly.length;i++)mesh.push([poly[0],poly[i-1],poly[i],face[3]]);
    }
  }
  function foreground(view,shell,r,detail,spans){
    const {out,gestures,states}=zone(view,shell.items,r);
    const held=new Set();
    for(const t of view.transfers||[])if(t.laneWaiting>0)held.add(t.from);
    for(const it of shell.items.stations)span(spans,it.id,()=>{
      jobState(it,states.get(it.id)||{},detail,gestures.get(it.id));
      if(held.has(it.id)){
        states.set(it.id,{...states.get(it.id),laneHeld:true});
        at(it.x,it.y,it.angle,()=>{
          const h=assetHeight(it)+.039;
          box(0,0,h,.489,.404,.061,dark);
          for(const s of signs)tile(.093*s,0,h+.036,.096,.259,amber);
          for(const s of signs)box(.092*s,-.21,h,.092,.026,.057,amber);
        });
      }
    });
    for(const p of out){
      const faceStart=mesh.length;
      at(p.x-r.x,p.y-r.y,0,()=>{
        const start=mesh.length;
        if(p.mode==='travel'||p.mode==='staged'){
          tile(0,0,p.z-.005,.68,.582,p.kind==='flag'?amber:steel);
        }
        carton(p.id,p.kind,p.z,p.compact?0:detail);
        if(p.size&&p.size!==1)transform(start,v=>{
          v[0]*=p.size;v[1]*=p.size;v[2]=p.z+(v[2]-p.z)*p.size;
        });
        for(const c of p.cuts||[])clip(start,c);
      });
      if(p.station)spans.push({id:p.station,start:faceStart,end:mesh.length});
    }
    return states;
  }


  const assetHeight=it=>it.type==='source'||it.type==='sink'?1.63:it.type==='obstacle'?1.76:it.machine?1.93:1.72;
  // Keep labels aligned to the viewport in both the WebGL and the CPU renderer.
  // A fixed pixel size makes tiny stations addressable on a large site.
  function labels(items,state,camera,options,spans,r,canvas){
    const {yaw,pitch,scale}=camera;
    const c=cos(yaw),s=sin(yaw),p=cos(pitch),t=sin(pitch);
    const u=(scale>14?2:1.79)/scale;
    const occupied=[];
    const labels=items.stations.concat(items.obstacles).filter(it=>options.selected===it.id||
      (options.labels!==false&&it.type!=='obstacle'));
    labels.sort((a,b)=>Number(b.id===options.selected)-Number(a.id===options.selected));
    for(const it of labels){
      const focus=it.id===options.selected;
      const job=state.get(it.id);
      const id=(it.type==='obstacle'?'O':'')+String(it.index+1).padStart(2,'0');
      const hold=job?.laneHeld?2.5*u:0;
      const w=(id.length*4+4)*u/2+hold;
      const x=it.x,y=it.y,h=assetHeight(it);
      const a=x*c+y*s,b=(y*c-x*s)*t+h*p;
      const px=canvas.clientWidth/2+camera.offsetX+a*scale;
      const py=canvas.clientHeight/2+camera.offsetY-b*scale;
      const boundary=5.4*u*scale;
      if(px<0||px>canvas.clientWidth||py<-1||py>canvas.clientHeight+32)continue;
      let lift=p*(.145+6*u);
      let visible=false,dx=0;
      const top=pitch>1.56;
      for(const [offset,extra] of (top?[[0,0]]:[[0,0],[0,11],[-13,5],[13,5],[0,22]])){
        const dy=Math.min(py-boundary-2,(lift+extra*u)*scale);
        const left=Math.max(w*scale+1,Math.min(px+offset*u*scale,canvas.clientWidth-w*scale-1));
        if(!occupied.some(q=>Math.abs(q.x-left)<q.w+(w+u)*scale&&Math.abs(q.y-py+dy)<11*u*scale)){
          lift=dy/scale;dx=(left-px)/scale;visible=true;
          break;
        }
      }
      if(!visible)continue;
      const accent=options.invalid&&focus?red:focus?amber:job?.stopped?red:job?.blocked?amber:it.accent;
      occupied.push({x:px+dx*scale,y:py-lift*scale,w:w*scale});
      function pt(x,y,d){
        const horizontal=a+dx+x,vertical=b+lift+y,z=r.span/2+5+d;
        return [c*horizontal+s*(p*z-t*vertical),s*horizontal-c*(p*z-t*vertical),p*vertical+t*z];
      }
      function patch(x,y,width,height,col,z){
        const l=x-width/2,f=x+width/2,m=y-height/2,n=y+height/2;
        rect(pt(l,m,z),pt(f,m,z),pt(f,n,z),pt(l,n,z),col);
      }
      span(spans,it.id,()=>{
        if(lift>4*u)
          rect(pt(-u*.35,0,.001),pt(u*.35,0,.001),pt(-dx+u*.35,-lift,.001),pt(-dx-u*.35,-lift,.001),accent);
        patch(0,-u*.5,w*2+u*.76,10*u,paint,.003);
        patch(0,-u*.5,w*2,9.37*u,accent,.006);
        patch(0,0,w*2,7.92*u,focus?'#152a36!':job?.stopped?'#c7271e!':job?.blocked?'#994408!':it.accent,.008);
        if(hold){
          patch(w-hold,0,2*hold,7.92*u,'#142e3e!',.01);
          for(const side of signs)patch(w-hold+side*u,0,u,4*u,amber,.011);
        }
        if(it.type==='process'&&job&&job.waiting){
          const ratio=clamp(job.waiting/Math.max(1,it.capacity));
          patch(0,-4.54*u,w*2,1.48*u,dark,.01);
          patch(-w*(1-ratio),-4.54*u,2*w*ratio,1.48*u,ratio>.8?red:amber,.011);
        }
        for(let i=0;i<id.length;i++)glyphs[id[i]].forEach((bits,j)=>{
          for(let k=0;k<3;k++)if(bits&(4>>k)){
            const col=i*4+k-(id.length*4-2)/2;
            patch(col*u-hold,(2-j)*u,1.016*u,1.016*u,paint,.011);
          }
        });
      });
    }
  }

  function cameraFor(canvas,r,yaw,pitch,zoom,panX,panY){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const width=Math.abs(cos(yaw))*(r.w+.58)+Math.abs(sin(yaw))*(r.d+.58);
    const depth=Math.abs(sin(yaw))*(r.w+.58)+Math.abs(cos(yaw))*(r.d+.58);
    const vertical=sin(pitch)*depth+cos(pitch)*3.55;
    const gutter=Math.min(18,w*.08,h*.08);
    const scale=zoom*Math.min((w-gutter*2)/width,(h-gutter*2)/vertical);
    return {yaw,pitch,scale,center:[0,0,0],offsetX:panX,offsetY:panY+scale*cos(pitch)*1.36};
  }

  const divisorFor=r=>Math.max(1,(r.span/2+6)/58);
  function create(canvas){
    const renderer=root.createRenderer(canvas);
    let last,frame,current,shell,heat;
    const startYaw=.225,startPitch=.565;
    let yaw=startYaw,pitch=startPitch,magnify=1,panX=0,panY=0,overview=true;
    function draw(view,options={}){
      last=[view,options];
      if(canvas.clientWidth<20||canvas.clientHeight<20)return;
      const config=view.config,r=room(config);
      if(overview){
        // Show the long dimension across wide viewports. Rectangular
        // facilities get a steeper default view without altering top mode.
        const rotate=r.d>r.w*1.45&&canvas.clientWidth>canvas.clientHeight;
        yaw=rotate?pi/2-startYaw:startYaw;
        const stretch=rotate?r.d/r.w:r.w/r.d;
        pitch=Math.min(.81,startPitch+Math.max(0,stretch-1.46)*.54);
      }
      const back=cos(yaw)>.08&&pitch<1.45,side=sin(yaw)>.09&&pitch<1.45;
      const real=cameraFor(canvas,r,yaw,pitch,magnify,panX,panY);
      const detail=real.scale>19&&config.stations.length<=16?2:real.scale>=6?1:0;
      const {edit,paths,selected,invalid,dragging,traffic}=options;
      const signature=JSON.stringify([r,back,side,detail,edit,paths,selected,invalid,dragging,traffic,
        config.stations,config.obstacles,view.plan?.ok]);
      // The fixed-function renderer clips at ±64 depth units. Fit structures
      // and label planes inside this range, preserving all metric ratios.
      const divisor=divisorFor(r);
      const shrink=p=>{p[0]/=divisor;p[1]/=divisor;p[2]/=divisor;};
      if(signature!==current){
        shell=architecture(view,r,detail,back,side,options);
        if(divisor>1)transform(0,shrink);
        current=signature;
      }
      const spans=shell.spans.slice();
      heat=traffic?tileTraffic(view,r,heat):null;
      mesh=heat?shell.base.concat(heat.tiles):shell.base.slice();
      const dynamic=mesh.length;
      const states=foreground(view,shell,r,detail,spans);
      labels(shell.items,states,real,options,spans,r,canvas);
      if(divisor>1)transform(dynamic,shrink);
      const camera={...real,scale:real.scale*divisor};
      frame={camera,faces:mesh,spans,divisor,real,r};
      renderer.draw(mesh,camera);
    }
    function repaint(){if(last)draw(...last);}
    function project(x,y,z=0){
      if(!frame)return null;
      const {r,divisor:d,camera}=frame;
      const p=renderer.project([(x-r.x)/d,(y-r.y)/d,z/d],camera);
      return {x:p[0],y:p[1]};
    }
    function unproject(px,py,z=0){
      if(!frame)return null;
      const {real:{scale,yaw,pitch},r}=frame;
      const zero=project(r.x,r.y,z);
      const u=(px-zero.x)/scale,v=(zero.y-py)/(scale*sin(pitch));
      return {x:r.x+u*cos(yaw)-v*sin(yaw),y:r.y+u*sin(yaw)+v*cos(yaw)};
    }
    const maxZoom=()=>frame?Math.max(5,frame.r.span/6):5;
    function zoom(factor,px=canvas.clientWidth/2,py=canvas.clientHeight/2){
      overview=false;
      const next=Math.max(.55,Math.min(maxZoom(),magnify*factor));
      const k=next/magnify;
      panX=k*panX+(1-k)*(px-canvas.clientWidth/2);
      panY=k*panY+(1-k)*(py-canvas.clientHeight/2);
      magnify=next;repaint();
    }
    function focus(id){
      if(!frame)return;
      const it=shell.items.stations.concat(shell.items.obstacles).find(p=>p.id===id);
      if(!it)return;
      overview=false;
      const {r,real}=frame;
      const scale=Math.min(canvas.clientWidth/(6+(it.w||1)),canvas.clientHeight/(5+(it.h||1)));
      magnify=Math.min(maxZoom(),Math.max(1,scale*magnify/real.scale));
      const size=cameraFor(canvas,r,yaw,pitch,magnify,0,0).scale;
      panX=-(it.x*cos(yaw)+it.y*sin(yaw))*size;
      panY=((it.y*cos(yaw)-it.x*sin(yaw))*sin(pitch)-.36*cos(pitch))*size;
      repaint();
    }
    return {
      draw,project,unproject,zoom,focus,
      traffic:()=>heat?.summary||emptyPeak,
      trafficAt(x,y){
        if(!heat||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||
          x>=frame.r.w||y>=frame.r.d)return 0;
        return heat.visits.get(key(x,y))||0;
      },
      focusTile(x,y){
        if(!frame||!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||
          x>=frame.r.w||y>=frame.r.d)return;
        overview=false;
        const {r,real}=frame;
        const scale=Math.min(canvas.clientWidth/7,canvas.clientHeight/5);
        magnify=Math.min(maxZoom(),Math.max(1,scale*magnify/real.scale));
        const size=cameraFor(canvas,r,yaw,pitch,magnify,0,0).scale;
        panX=-((x-r.x)*cos(yaw)+(y-r.y)*sin(yaw))*size;
        panY=(((y-r.y)*cos(yaw)-(x-r.x)*sin(yaw))*sin(pitch)-1.36*cos(pitch))*size;
        repaint();
      },
      pick(px,py){
        if(!frame)return null;
        if(pitch===pi/2){
          // A far-away overhead label can cover several tiles. Prefer the
          // exact tile under the pointer, including a moving carton above it.
          const p=unproject(px,py),x=Math.round(p.x)-frame.r.x,y=Math.round(p.y)-frame.r.y;
          const {stations,obstacles}=shell.items;
          const hits=stations.filter(it=>it.x===x&&it.y===y).concat(
            obstacles.filter(it=>Math.abs(it.x-x)<it.w/2&&Math.abs(it.y-y)<it.h/2));
          const hit=hits.find(it=>it.id===last[1].selected)||hits[0];
          if(hit)return hit.id;
          // A nearby tag or illustrative worker must not occupy an empty
          // tile during editing, particularly on crowded overview maps.
          if(last[1].edit)return null;
        }
        return pick(renderer,frame,px,py);
      },
      reset(){overview=true;yaw=startYaw;pitch=startPitch;magnify=1;panX=panY=0;repaint();},
      top(){overview=false;yaw=0;pitch=pi/2;magnify=1;panX=panY=0;repaint();},
      turn(a=0,b=0,d=1){
        overview=false;
        // Preserve the centre of interest after a pan or focus command.
        const anchor=frame&&unproject(canvas.clientWidth/2,canvas.clientHeight/2,1.36);
        yaw+=a;pitch=Math.max(.2,Math.min(pi/2,pitch+b));
        magnify=Math.max(.55,Math.min(maxZoom(),magnify*d));
        if(anchor){
          const {r}=frame,x=anchor.x-r.x,y=anchor.y-r.y;
          const size=cameraFor(canvas,r,yaw,pitch,magnify,0,0).scale;
          panX=-(x*cos(yaw)+y*sin(yaw))*size;
          panY=(y*cos(yaw)-x*sin(yaw))*sin(pitch)*size;
        }
        repaint();
      },
      pan(dx,dy){overview=false;panX+=dx;panY+=dy;repaint();},
      retro(enabled){renderer.setRetro(enabled);repaint();}
    };
  }
  const api=Object.freeze({create,color,sampleMotion});
  root.ShiftScene=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);

