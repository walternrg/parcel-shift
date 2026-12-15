// Orthographic plan. Both axes use one metre scale. The boxes, mass markers
// and the live distance witness are driven by the same sampled displacement.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftUnloadView=make();
})(globalThis,function(){
  'use strict';
  const ink='#183a49',muted='#506a73',sea='#007366',orange='#dc5a1e';
  const n=x=>+x.toFixed(3);
  const rect=(x,y,w,h,fill,extra='')=>`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra}/>`;
  const line=(x,y,u,v,color,width=1,extra='')=>`<path d="M${n(x)} ${n(y)}L${n(u)} ${n(v)}" fill="none" stroke="${color}" stroke-width="${n(width)}"${extra}/>`;
  const text=(x,y,label,size,color=ink,weight=500,anchor='start')=>`<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" fill="${color}" font-size="${size}" font-weight="${weight}">${label}</text>`;
  const mm=m=>Math.round(m*1000)+' mm';

  function carton(b,x,y,s){
    const w=b.length*s,h=b.width*s,mark=(b.offset??0)*s,key=b.key==='A'?'A':'B';
    const left=mark+w/2-9,right=w/2-mark-9,flip=left>right;
    const id=flip?w/2-14:-w/2+14,mass=Number(b.mass)+' kg';
    const label=flip?-w/2+6:w/2-6,room=Math.max(left,right),small=Math.min(left,right);
    const tint=key==='A'?'#9d3f13':sea;
    let g=`<g transform="translate(${n(x)} ${n(y)})"><title>${key} · ${mass}</title>`;
    g+=rect(-w/2,-h/2+3,w,h,'#0e273b',' rx="3" opacity=".18"');
    g+=rect(-w/2,-h/2,w,h,'#f3cd91',' rx="3" stroke="#865725" stroke-width="1.3"');
    g+=rect(-w/2,-h/2,w,h,'#fff4de',' rx="3" opacity=".19"');
    g+=rect(-w/2,-Math.min(12,h/4),w,Math.min(24,h/2),'#ffe5bc');
    // Put the code on the roomier side if the mass center is near an edge.
    const badge=small>=24?id:-id;
    g+=rect(badge-10,-9,20,18,tint,' rx="4"')+text(badge,5,key,14,'white',700,'middle');
    if(room>(mass.length*7.5+5)+(small>=24?0:23)){
      g+=text(label+(small>=24?0:flip?23:-23),4.5,mass,13,ink,650,flip?'start':'end');
    }
    g+=`<g transform="translate(${n(mark)} 0)"><circle r="5.5" fill="white" stroke="${ink}" stroke-width="1.3"/><path d="M-8 0H8M0-8V8" stroke="${ink}" stroke-width="1.5"/></g>`;
    return g+'</g>';
  }

  function svg({distance,gap,blades,boxes},{y,lift}){
    const s=Math.min(212,278/(distance+.62)),left=400-1.2*s,right=800-left,start=160-distance*s/2;
    const top=start-.31*s,end=start+distance*s,seam=start+.31*s,receive=seam+gap*s,bottom=end+.31*s;
    const current=start+y*s,rail=right+29,belt=lift>=1?'Belts raised':lift<=0?'Belts down':'Lifting stage';
    let g=`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Top view of both cartons at ${mm(y)} of ${mm(distance)} travel. Crosshairs mark mass centers." width="100%" viewBox="0 0 800 320">`;
    g+=rect(0,0,800,320,'#f2f6f6',' rx="12"');
    // Matching source and receiving surfaces, separated by the actual seam.
    g+=rect(left,top,right-left,seam-top,'#354f5e');
    g+=rect(left,seam,right-left,receive-seam,'#152a35');
    g+=rect(left,receive,right-left,bottom-receive,'#bdd4d5');
    for(const origin of [left,400]){
      for(let i=0;i<10;i++){
        const x=origin+(.06+.12*i)*s;
        g+=rect(x-.025*s,top,.05*s,seam-top,'#a4b8c3',' rx="1.5"');
        g+=line(x-.008*s,top+1,x-.008*s,seam-1,'#e8eff2',.017*s);
      }
      for(const blade of blades){
        const x=origin+blade*s;
        g+=rect(x-.02*s,top,.04*s,seam-top,'#1a2f3c');
        g+=rect(x-.02*s,top,.04*s,seam-top,'#0cb49b',` opacity="${n(lift)}"`);
        g+=line(x,top,x,seam,'white',1.5,` opacity=".57" stroke-dasharray="2 12" stroke-dashoffset="${n(-s*y)}"`);
      }
      g+=rect(origin+3,receive,1.2*s-6,bottom-receive,'#d9e8e8');
      for(const side of [.13,1.07]){
        const x=origin+side*s;
        g+=`<path d="M${n(x-6)} ${n(end-24)}l6 6 6-6m-12 8 6 6 6-6" fill="none" stroke="#79a3a6" stroke-width="2"/>`;
      }
    }
    g+=line(left,end,right,end,sea,1.5,' stroke-dasharray="6 5"');
    for(const x of [left,400,right])g+=line(x,top,x,bottom,ink,2);
    g+=line(left,top-2,right,top-2,ink,4)+line(left,bottom+2,right,bottom+2,ink,4);
    for(const box of boxes)g+=carton(box,left+box.x*s,current,s);

    for(const [v,label,sub] of [[start,'Rollers',belt],[end,'Receiver','Two lanes']]){
      g+=text(17,v-3,label,17,ink,650)+text(17,v+17,sub,14,muted);
      g+=line(115,v,left-7,v,'#8ea9b1')+line(right+6,v,rail+7,v,muted);
    }
    g+=line(rail,start,rail,end,'#96adb5',2);
    g+=line(rail,start,rail,current,sea,3);
    g+=`<circle cx="${n(rail)}" cy="${n(current)}" r="5.5" fill="${orange}" stroke="white" stroke-width="2"/>`;
    g+=text(rail+16,156,'Travel',14,muted)+text(rail+16,177,mm(distance),17,ink,670);
    return g+'</svg>';
  }
  return Object.freeze({svg});
});
